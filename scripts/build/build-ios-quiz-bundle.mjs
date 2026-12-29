#!/usr/bin/env node
/**
 * build-ios-quiz-bundle — iOS 択一アプリに同梱する問題データを書き出す（docs/products/02_iOS択一アプリ試作方針.md §4.2）。
 *
 *   node scripts/build/build-ios-quiz-bundle.mjs --app pe [--out <dir>] [--allow-removed <ID,...>]
 *
 * 1. scripts/build/build-quiz-data.mjs と同じ正規化で、アプリに入れる試験のデータセットを作る（Web の public/quiz は書かない）
 * 2. 本文・選択肢・解説の HTML（Markdown しか無い問題は変換した HTML）が参照する記事画像（/posts/...）を、リポジトリの記事の img/ から
 *    （無ければ R2 の公開ホストから）取り、images/ に置いて参照を書き換える。書き出した HTML の参照先がすべて images/ にあるかを確かめる
 * 3. KaTeX の CSS と woff2 フォントを katex/ に置く（描画済みの数式 HTML を JavaScript なしで表示するため）。
 *    問題文・解説の見た目（src/styles/quiz-content.css）と、その色（globals.css のトークンの写し quiz-tokens.css）も置く
 *    （サイトの演習と同じ CSS をアプリが読む。scripts/lib/quiz-style.mjs）
 * 4. 問題 ID を検査する。試験の中で重複していれば止める。前回の manifest.json から消えた ID があれば止める
 *    （アプリの学習履歴は「試験 + 問題 ID」に紐づくので、ID が消えると履歴が消える。意図して消すときだけ --allow-removed に並べる）
 * 5. 問題台帳（data/pastexams/questions・DN-0647）で、転記を原典と照合していない問題・正答が公式と違う問題があれば止める。
 *    開発中の試し書き出しだけ --allow-unverified で通す（正答の不一致は通さない）
 *
 * 出力（既定 .tmp/ios-bundle/<app>/。iOS リポジトリの Resources を --out に渡す）:
 *   manifest.json・<試験>.json・images/・katex/・quiz-content.css・quiz-tokens.css
 * exit 0 = 書き出し成功 / exit 1 = ID 検査・画像取得の失敗、または対象 0 件
 *
 * npm run build-ios-quiz-bundle -- --app pe|doboku [--out <iOS リポジトリの Resources>] — iOS 択一アプリ（pe＝技術士 第一次・総監／doboku＝土木施工管理技士 1級・2級）に同梱する問題 JSON・記事画像・KaTeX・問題文と解説の見た目（src/styles/quiz-content.css と、globals.css の色トークンの写し quiz-tokens.css。サイトの演習と同じ CSS）を書き出す（既定 .tmp/ios-bundle/<app>/。docs/products/02）。前回の manifest.json から問題 ID が消えると止まる（学習履歴が消えるため。意図したときだけ --allow-removed 試験/ID）。問題台帳（data/pastexams/questions）で転記の照合が済んでいない問題・公式正答と違う問題があっても止まる（npm run check-past-exam-ledger で確かめる。試しの書き出しだけ --allow-unverified・正答の不一致は通らない）。アプリが並べられない年度コード（APP_YEAR_CODE 以外。足すときは iOS の QuizEngine の yearRank と同時に）でも止まる。画像は書き出す HTML（Markdown しか無い土木の問題は変換した HTML）の参照から集め、記事の img/ にあればそれを使い、無ければ R2 から取る（R2 にも無ければ失敗）。参照先が images/ に揃わなければ止まる。色トークン（scripts/lib/quiz-style.mjs の QUIZ_TOKENS）が globals.css から消えると止まる。読むのは iOS リポジトリのビルド（このリポジトリの CI には載せない）
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { R2_PUBLIC_ORIGIN } from '../lib/site-identity.mjs';
import { renderQuizMarkdown } from '../lib/quiz-markdown.mjs';
import { QUIZ_CONTENT_CSS, quizTokensCss } from '../lib/quiz-style.mjs';
import { SOURCES, buildDataset } from './build-quiz-data.mjs';
import { qualificationOfQuizExam, readLedger, unreadyForApp } from '../lib/past-exam-ledger.mjs';
import { withUnits } from '../lib/ios-quiz-units.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const NAME = 'build-ios-quiz-bundle';

/** アプリ（系統）ごとに収める試験 */
export const APPS = {
  pe: { label: '技術士 過去問', exams: ['pe-first-stage', 'cem'] },
  doboku: { label: '土木施工管理技士 過去問', exams: ['civil-1', 'civil-2'] },
};

const IMG_SRC = /(<img\b[^>]*?\ssrc=")(\/posts\/[^"]+)(")/g;
const BUNDLED_SRC = /<img\b[^>]*?\ssrc="images\/([^"]+)"/g;

/** HTML 中の記事画像の参照（/posts/...）を集める */
export function collectImageSrcs(html) {
  return [...String(html || '').matchAll(IMG_SRC)].map((m) => m[2]);
}

/** 記事画像の参照をアプリ内の相対パス（images/...）へ書き換える */
export function rewriteImageSrcs(html) {
  return String(html || '').replace(IMG_SRC, (_, a, src, b) => `${a}images/${src.slice('/posts/'.length)}${b}`);
}

/** 画像の参照のうち、同梱できない形（外部 URL など）を返す */
export function unsupportedImageSrcs(html) {
  return [...String(html || '').matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((src) => !src.startsWith('/posts/'));
}

/**
 * 問題 ID の検査（純関数）。datasets は [{ exam, questions: [{ id }] }]、previous は前回の manifest（無ければ null）。
 * 返り値: { duplicates: [{exam,id}], removed: [{exam,id}] }。allowRemoved に入っている「試験/ID」は removed から外す
 */
export function checkIds(datasets, previous, allowRemoved = []) {
  const duplicates = [];
  const removed = [];
  const allow = new Set(allowRemoved);
  for (const ds of datasets) {
    const seen = new Set();
    for (const q of ds.questions) {
      if (seen.has(q.id)) duplicates.push({ exam: ds.exam, id: q.id });
      seen.add(q.id);
    }
    const prev = previous?.exams?.find((e) => e.exam === ds.exam);
    for (const id of prev?.ids || []) {
      if (!seen.has(id) && !allow.has(`${ds.exam}/${id}`)) removed.push({ exam: ds.exam, id });
    }
  }
  for (const prev of previous?.exams || []) {
    if (datasets.some((ds) => ds.exam === prev.exam)) continue;
    for (const id of prev.ids || []) if (!allow.has(`${prev.exam}/${id}`)) removed.push({ exam: prev.exam, id });
  }
  return { duplicates, removed };
}

/** アプリ（QuizEngine の yearRank）が読める年度コード: h26・r07・r01-retry・2級土木の r07z（前期）・r07k（後期） */
export const APP_YEAR_CODE = /^[hr]\d{2}(?:-retry|z|k)?$/;

/** 1 問の表示用 HTML をそろえる（無ければ Markdown から作る）。画像の参照はアプリ内へ書き換える */
export function toBundleQuestion(q) {
  // 解説の正誤の印（絵文字）は、アプリの正答の印（緑）と紛れない ○× にする
  const html = (h, text, options) => rewriteImageSrcs(h ?? (text ? renderQuizMarkdown(text, options) : '')).replaceAll('✅', '○').replaceAll('❌', '×');
  return {
    ...q,
    bodyHtml: html(q.bodyHtml, q.body, { blanks: true }),
    options: q.options.map((o) => ({ ...o, html: html(o.html, o.text) })),
    explanations: q.explanations.map((e) => ({ ...e, html: html(e.html, e.text) })),
    // 記述ごとの解説（①〜・ア〜）。本文の HTML の画像もアプリ内へ書き換える
    ...(q.statements?.length ? { statements: q.statements.map((s) => ({ ...s, html: html(s.html, s.text) })), statementsHtml: rewriteImageSrcs(q.statementsHtml).replaceAll('✅', '○').replaceAll('❌', '×') } : {}),
  };
}

/** 1 問の表示用 HTML（アプリ内への書き換え前。Markdown しか無い項目は変換する） */
function rawHtmlOf(q) {
  const h = (html, text, options) => html ?? (text ? renderQuizMarkdown(text, options) : '');
  return [h(q.bodyHtml, q.body, { blanks: true }), ...q.options.map((o) => h(o.html, o.text)), ...q.explanations.map((e) => h(e.html, e.text)), q.statementsHtml ?? ''].join('\n');
}

/** 書き出した問題の HTML が参照するアプリ内の画像（images/ からの相対パス）。Markdown から作った HTML の画像も含む */
export function bundledImageRels(q) {
  const html = [q.bodyHtml, ...q.options.map((o) => o.html), ...q.explanations.map((e) => e.html), q.statementsHtml ?? ''].join('\n');
  return [...html.matchAll(BUNDLED_SRC)].map((m) => m[1]);
}

function fetchImage(src, dest) {
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  const r = spawnSync('curl', ['-sSL', '--ssl-no-revoke', '--max-time', '60', '-o', tmp, '-w', '%{http_code}', `${R2_PUBLIC_ORIGIN}${src}`], { encoding: 'utf8' });
  const code = (r.stdout || '').trim();
  const ok = r.status === 0 && code === '200' && existsSync(tmp) && readFileSync(tmp).length > 0;
  if (ok) copyFileSync(tmp, dest);
  rmSync(tmp, { force: true });
  return ok ? null : `http=${code} rc=${r.status}`;
}

function gitHead() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function main() {
  const appId = argValue('--app');
  const app = APPS[appId];
  if (!app) {
    console.error(`[${NAME}] --app に ${Object.keys(APPS).join(' / ')} のどれかを渡す`);
    process.exit(1);
  }
  const out = resolve(argValue('--out') || join(REPO_ROOT, '.tmp', 'ios-bundle', appId));
  const allowRemoved = (argValue('--allow-removed') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const cacheDir = join(REPO_ROOT, '.tmp', 'ios-bundle-cache');

  // 単元（単元別の演習）と解答枠（模試の解答数）を付ける。並びが表と違う年度があれば止める
  const unitProblems = [];
  const datasets = app.exams.map((exam) => {
    const source = SOURCES.find((s) => s.exam === exam);
    if (!source) throw new Error(`build-quiz-data の SOURCES に ${exam} が無い`);
    const { dataset, problems } = withUnits(buildDataset(source));
    unitProblems.push(...problems.map((p) => `${exam}/${p}`));
    return dataset;
  });
  if (unitProblems.length) {
    for (const p of unitProblems.slice(0, 10)) console.error(`  単元を割り当てられない ${p}`);
    console.error(`[${NAME}] 単元を割り当てられない問題・年度 ${unitProblems.length} 件（scripts/lib/ios-quiz-units.mjs の表を直す）。書き出さない`);
    process.exit(1);
  }
  const total = datasets.reduce((n, ds) => n + ds.questions.length, 0);
  if (total === 0) {
    console.error(`[${NAME}] 対象 0 問（書き出し不成立）`);
    process.exit(1);
  }

  const manifestPath = join(out, 'manifest.json');
  const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  const { duplicates, removed } = checkIds(datasets, previous, allowRemoved);
  const unsupported = datasets.flatMap((ds) => ds.questions.flatMap((q) => unsupportedImageSrcs(rawHtmlOf(q)).map((src) => `${ds.exam}/${q.id}: ${src}`)));
  if (duplicates.length || removed.length || unsupported.length) {
    for (const d of duplicates.slice(0, 10)) console.error(`  重複 ${d.exam}/${d.id}`);
    for (const d of removed.slice(0, 10)) console.error(`  前回から消えた ${d.exam}/${d.id}`);
    for (const u of unsupported.slice(0, 10)) console.error(`  同梱できない画像 ${u}`);
    console.error(`[${NAME}] 重複 ${duplicates.length} / 消えた ID ${removed.length} / 同梱できない画像 ${unsupported.length}。書き出さない`);
    process.exit(1);
  }

  // 年度コード: アプリは年度コードから新しい順に並べ、最新年度を無料で開放する（QuizEngine の yearRank）。読めない年度があると無料版が古い年度を開く
  const unreadableYears = datasets.flatMap((ds) => ds.years.map((y) => y.year).filter((y) => !APP_YEAR_CODE.test(y)).map((y) => `${ds.exam}/${y}`));
  if (unreadableYears.length) {
    console.error(`[${NAME}] アプリが並べられない年度コード: ${unreadableYears.join(', ')}（読める形は ${APP_YEAR_CODE}。QuizEngine の yearRank と合わせて足す）`);
    process.exit(1);
  }

  // 問題台帳: 未照合の問題・公式正答と違う問題を出さない（DN-0647）
  const allowUnverified = process.argv.includes('--allow-unverified');
  let blocked = 0;
  for (const ds of datasets) {
    const qualification = qualificationOfQuizExam(ds.exam);
    const ledger = qualification ? readLedger(qualification) : null;
    const { unverified, mismatch } = unreadyForApp(ledger, ds.questions);
    console.log(`[${NAME}] ${ds.exam}: ${ds.questions.length} 問中 転記の照合が未了 ${unverified.length}・公式正答と不一致 ${mismatch.length}${ledger ? '' : '（問題台帳なし）'}`);
    for (const id of mismatch.slice(0, 10)) console.error(`  公式正答と不一致 ${ds.exam}/${id}`);
    blocked += mismatch.length + (allowUnverified ? 0 : unverified.length);
  }
  if (blocked) {
    console.error(`[${NAME}] 照合が済んでいない問題があるので書き出さない（npm run check-past-exam-ledger。試し書き出しは --allow-unverified）`);
    process.exit(1);
  }
  if (allowUnverified) console.warn(`[${NAME}] --allow-unverified: 未照合の問題を含めて書き出す（提出用には使わない）`);

  // 画像: 書き出す HTML（Markdown しか無い問題は変換した HTML）が参照するものを集める。
  // リポジトリの記事の img/ にあればそれを使い（未 deploy で R2 に無い新しい図も入る）、無ければキャッシュか R2 から取る
  const bundles = datasets.map((ds) => ({ ds, questions: ds.questions.map(toBundleQuestion) }));
  const rels = [...new Set(bundles.flatMap((b) => b.questions.flatMap(bundledImageRels)))].sort();
  const failures = [];
  let fetched = 0;
  let local = 0;
  const sourceOf = new Map();
  for (const rel of rels) {
    const inRepo = join(SITE_CONTENT_ROOT, rel);
    if (existsSync(inRepo)) { sourceOf.set(rel, inRepo); local += 1; continue; }
    const cached = join(cacheDir, rel);
    sourceOf.set(rel, cached);
    if (existsSync(cached)) continue;
    const err = fetchImage(`/posts/${rel}`, cached);
    if (err) failures.push(`/posts/${rel}: ${err}`);
    else fetched += 1;
  }
  if (failures.length) {
    for (const f of failures.slice(0, 10)) console.error(`  画像を取れない ${f}`);
    console.error(`[${NAME}] 画像 ${rels.length} 件中 ${failures.length} 件を取れない。書き出さない`);
    process.exit(1);
  }

  // 書き出し（images/ と katex/ は作り直す）
  rmSync(join(out, 'images'), { recursive: true, force: true });
  rmSync(join(out, 'katex'), { recursive: true, force: true });
  for (const rel of rels) {
    mkdirSync(dirname(join(out, 'images', rel)), { recursive: true });
    copyFileSync(sourceOf.get(rel), join(out, 'images', rel));
  }
  const require = createRequire(import.meta.url);
  const katexDist = join(dirname(require.resolve('katex/package.json')), 'dist');
  mkdirSync(join(out, 'katex', 'fonts'), { recursive: true });
  copyFileSync(join(katexDist, 'katex.min.css'), join(out, 'katex', 'katex.min.css'));
  const fonts = readdirSync(join(katexDist, 'fonts')).filter((f) => f.endsWith('.woff2'));
  for (const f of fonts) copyFileSync(join(katexDist, 'fonts', f), join(out, 'katex', 'fonts', f));
  copyFileSync(QUIZ_CONTENT_CSS, join(out, 'quiz-content.css'));
  writeFileSync(join(out, 'quiz-tokens.css'), quizTokensCss(), 'utf8');

  const exams = [];
  for (const { ds, questions } of bundles) {
    const file = `${ds.exam}.json`;
    writeFileSync(join(out, file), JSON.stringify({ ...ds, questions }) + '\n', 'utf8');
    exams.push({ exam: ds.exam, examLabel: ds.examLabel, file, questions: ds.questions.length, years: ds.years.length, ids: ds.questions.map((q) => q.id) });
  }
  const manifest = {
    schemaVersion: 1,
    app: appId,
    appLabel: app.label,
    generatedAt: new Date().toISOString(),
    sourceCommit: gitHead(),
    katexVersion: require('katex/package.json').version,
    images: rels.length,
    exams,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 書き出した HTML の画像の参照先が images/ にすべてあるか（無いとアプリで画像が欠ける）
  const missing = rels.filter((rel) => !existsSync(join(out, 'images', rel)));
  if (missing.length) {
    for (const m of missing.slice(0, 10)) console.error(`  同梱されていない画像 images/${m}`);
    console.error(`[${NAME}] HTML が参照する画像 ${rels.length} 件中 ${missing.length} 件が images/ に無い`);
    process.exit(1);
  }

  for (const e of exams) console.log(`[${NAME}] ${e.exam}: ${e.questions} 問 / ${e.years} 年度`);
  console.log(`[${NAME}] 画像 ${rels.length} 件（リポジトリ ${local}・R2 から新規取得 ${fetched}・参照先の欠け 0）・KaTeX フォント ${fonts.length} 件・ID 検査 ${total} 問（前回 manifest ${previous ? 'あり' : 'なし'}）-> ${out}`);
}

if (isCliEntry(import.meta.url)) main();
