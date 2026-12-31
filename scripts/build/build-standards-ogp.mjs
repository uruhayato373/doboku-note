#!/usr/bin/env node
/**
 * build-standards-ogp.mjs — MDX 記事でないページ（公的基準の章と、資格・領域の入口）の OGP 画像を生成する。
 *
 * 章記事は MDX 記事系（content/site/{category}/{slug}/article.mdx）ではないので、
 * frontmatter を前提にした `npm run ogp` の探索には引っかからない。そのため章記事は
 * サイト既定の og-default.png のままで、SNS へ貼っても中身が分からないカードになっていた。
 *
 * 意匠は記事と同じ photo-scrim。写真は config/ogp/settings.json の sharedPhotos（章は章名と編名で選ぶ）と hubs（入口ごとの指定）。
 * 入口の画像は content/site/hubs/<id>/ogp.png（R2 の posts/hubs/<id>/ogp.png）で、表示側は src/lib/hub-og-image.ts。
 *
 * 描画はサイト共通の実装をそのまま使う（ogp-create の lib を import）。ここで satori の
 * 呼び出しを書き直すと、フォント・テンプレ・余白が独自進化して見た目がサイトから外れる。
 *
 * 出力先: content/site/standards-articles/{agency}/{document}/chapters/{chapterId}/ogp.png
 *   このパスは config/asset-storage.json の site-ogp-png グループ
 *   （`^content/site/.+/ogp\.png$` → `posts/` prefix）に自動で一致するため、
 *   R2 退避・CI 供給・公開 URL の導出が既存の仕組みにそのまま乗る。
 *
 * 使い方:
 *   node scripts/build/build-standards-ogp.mjs                 # 未生成のみ
 *   node scripts/build/build-standards-ogp.mjs --force         # 全件上書き
 *   node scripts/build/build-standards-ogp.mjs --only chubu/common
 *   node scripts/build/build-standards-ogp.mjs --only hubs      # 入口だけ
 *   node scripts/build/build-standards-ogp.mjs --limit 300     # 1 回に作る上限（残りは次回）
 *   node scripts/build/build-standards-ogp.mjs --pending       # 作り直しの要る件数だけを出す
 *   node scripts/build/build-standards-ogp.mjs --list          # 生成せず対象を数える
 *   node scripts/build/build-standards-ogp.mjs --write-srchash # 章の srcHash を退避台帳（asset-storage の manifest）へ書く
 *
 * スキップの判定（2026-10-11）: ローカルに ogp.png があるか、退避台帳の entry に現在の入力から計算した
 * srcHash が載っていれば生成しない。CI の checkout には ogp.png が無いので前者だけでは毎 run 全 344 章を
 * 再生成・再 upload していた（develop の bot commit の 64%・DN-0683）。
 *
 * npm run build-standards-ogp — 章記事ごとの OGP 画像を生成（章は MDX でないため `npm run ogp` の射程外。描画は ogp-create の lib を再利用し見た目をサイトと揃える。R2 供給は ogp-supply.yml が代行） `--write-srchash` は章の srcHash を退避台帳へ書く。CI は実体の有無でなく台帳の srcHash 一致で再生成を飛ばす（2026-10-11・DN-0683）
 */

import fs from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { createRequire } from 'node:module';
import { renderTemplate, LAYOUT_CONSTANTS, PHOTO_TITLE_WIDTH } from '../ogp-create/lib/ogp-templates.mjs';
import { wrapTitle, pickFontSize } from '../ogp-create/lib/ogp-text.mjs';
import { MAIN_FONT_TABLE, EXPLICIT_WRAP, wrapAutoMain } from '../ogp-create/lib/ogp-title.mjs';
import { CATEGORY_TO_EXAM_KEY } from '../ogp-create/lib/category-exam-key.mjs';
import { createHash } from 'node:crypto';
import { REPO_ROOT, FONTS_ROOT, DESIGN_TOKENS_ROOT } from '../lib/repository-paths.mjs';
import { loadManifest, loadManifestRaw, writeManifestAtomic, toPosix } from '../lib/asset-storage.mjs';
import { loadOverrides } from '../lib/standards-structure.mjs';
import { photoDataUrl, photoOfPage, sharedPhotoFor } from '../lib/site-photo.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const require = createRequire(import.meta.url);
const coverTokens = require(path.join(DESIGN_TOKENS_ROOT, 'note-cover-tokens.json'));

const HUBS_ROOT = path.join(REPO_ROOT, 'content', 'site', 'hubs');
const { hubs, text: textConfig } = require(path.join(REPO_ROOT, datasetPath('config.ogp-settings')));
const categoryLabels = new Map(require(path.join(REPO_ROOT, 'src/config/categories.json')).map((c) => [c.slug, c.label]));

const ARTICLES_ROOT = path.join(REPO_ROOT, 'content', 'site', 'standards-articles');
const FONTS_DIR = FONTS_ROOT;

// 章記事は資格ではなく「土木・建設 共通」の領域。外枠色は共通トークンの bronze を使う
// （資格別テーマ色と取り違えないため、資格の色は借りない）。
const ACCENT = coverTokens.exams?.common?.base ?? '#9A6B1E';
const CONTENT_TYPE = { label: '共通仕様書', icon: 'layers' };
// 共通仕様書以外の文書（特記仕様書・地方独自）は右上の札を設定 documents.*.ogpLabel に替える
const STRUCTURE = loadOverrides();
const contentTypeOf = (target) => {
  const label = STRUCTURE.documents?.[target]?.ogpLabel;
  return label ? { ...CONTENT_TYPE, label } : CONTENT_TYPE;
};
const TEMPLATE_ID = 'photo-scrim';

function loadFonts() {
  const noto = path.join(FONTS_DIR, 'NotoSansJP-Bold.ttf');
  const inter = path.join(FONTS_DIR, 'Inter-Bold.ttf');
  for (const file of [noto, inter]) {
    if (!fs.existsSync(file)) throw new Error(`フォント未配置: ${file}`);
  }
  return [
    { name: 'Noto Sans JP', data: fs.readFileSync(noto), weight: 700, style: 'normal' },
    { name: 'Inter', data: fs.readFileSync(inter), weight: 700, style: 'normal' },
  ];
}

/** 生成対象を manifest から集める。manifest が唯一の真実源で、ここでファイル名から推測しない。 */
export function collectChapters() {
  if (!fs.existsSync(ARTICLES_ROOT)) return [];
  const out = [];
  for (const agency of fs.readdirSync(ARTICLES_ROOT)) {
    const agencyDir = path.join(ARTICLES_ROOT, agency);
    if (!fs.statSync(agencyDir).isDirectory()) continue;
    for (const documentId of fs.readdirSync(agencyDir)) {
      const manifestPath = path.join(agencyDir, documentId, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      for (const chapter of manifest.chapters) {
        out.push({
          target: `${agency}/${documentId}`,
          agencyId: agency,
          documentId,
          agencyName: manifest.agencyName,
          documentTitle: manifest.documentTitle,
          chapter,
          outputPath: path.join(
            ARTICLES_ROOT, agency, documentId, 'chapters', chapter.chapterId, 'ogp.png',
          ),
        });
      }
    }
  }
  return out;
}

/** 入口ページ（資格・領域・サイト既定）。正本は config/ogp/settings.json の hubs */
export function collectHubs() {
  return hubs.pages.map((hub) => ({ target: 'hubs', hub, outputPath: path.join(HUBS_ROOT, hub.id, 'ogp.png') }));
}

/**
 * カードに載せる 3 要素を決める。
 * kicker=発行機関（どこの仕様書か）/ 主題=第M章 章名（何の章か）/ サブ=第N編 編名（どの編か）。
 * 文書名まで入れると 4 行になり字が潰れるので、文書名は kicker 側に寄せない。
 */
function composeText(entry) {
  if (entry.hub) return { kicker: entry.hub.kicker, main: entry.hub.title ?? categoryLabels.get(entry.hub.category), sub: entry.hub.subtitle };
  const { chapter, agencyName } = entry;
  // 目次（outline）で切った文書は manifest の表示の語（章の番号が `Ⅰ．`・編が `土木工事編`）を使う
  const main = [chapter.chapterLabel ?? `第${chapter.chapterNumber}章`, chapter.chapterTitle].filter(Boolean).join(' ').replace(/^(\S{1,3}．)\s+/, '$1');
  const sub = chapter.bookLabel ?? `第${chapter.bookNumber}編 ${chapter.bookTitle}`;
  // 編が 1 章だけの文書は章名と編名が同じになる。同じ語を 2 回出さない
  return { kicker: agencyName, main, sub: main.includes(sub) ? '' : sub };
}

/** 背景の写真・外枠の色・右上の札。章は章名と編名で共通写真を選び、入口は hubs の指定を使う */
function styleOf(entry) {
  if (entry.hub) {
    const key = CATEGORY_TO_EXAM_KEY[entry.hub.category];
    return { photo: photoOfPage(entry.hub.photo), accent: coverTokens.exams?.[key]?.base ?? ACCENT, contentType: null };
  }
  return {
    photo: sharedPhotoFor('standards-articles', `${entry.documentId}/${entry.chapter.chapterId}`, [entry.chapter.chapterTitle ?? '', entry.chapter.bookTitle ?? ''], { partial: true }),
    accent: ACCENT,
    contentType: contentTypeOf(entry.target),
  };
}

/**
 * 章 OGP の見た目を左右する入力だけから作る短いハッシュ（記事 OGP の srcHash と同じ役割・同じ 16 桁。
 * 桁を切る理由は scripts/maint/update-ogp-srchash.mjs の冒頭）。テンプレ・写真・色・札・3 要素の文言のどれかが変われば変わる。
 */
export function chapterSrcHash(entry) {
  const { kicker, main, sub } = composeText(entry);
  const { photo, accent, contentType } = styleOf(entry);
  const input = JSON.stringify({ v: 2, template: TEMPLATE_ID, photo: photo.version, accent, label: contentType?.label ?? null, kicker, main, sub });
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

/** 退避台帳（manifest.entries）のキー＝リポジトリ相対の posix パス。 */
export function chapterManifestKey(entry) {
  return toPosix(path.relative(REPO_ROOT, entry.outputPath));
}

/**
 * 生成を飛ばす理由を返す。'local'＝ローカルに実体がある / 'manifest'＝台帳の srcHash が現在の入力と一致
 * （R2 の実体は現在の入力から作ったもの）/ null＝生成する。--force は常に生成。
 */
export function skipReason(entry, manifestEntries, { force = false, exists = fs.existsSync } = {}) {
  if (force) return null;
  if (exists(entry.outputPath)) return 'local';
  const recorded = manifestEntries?.[chapterManifestKey(entry)];
  if (recorded && recorded.group === 'site-ogp-png' && recorded.srcHash === chapterSrcHash(entry)) return 'manifest';
  return null;
}

async function renderEntry(entry, fonts) {
  const { photo, accent, contentType } = styleOf(entry);
  const { kicker, main, sub } = composeText(entry);
  // 設定に書いた入口の題は改行どおり、資格名と章名は長さがまちまちなので意味の切れ目で折る（〜 では折らない。「様式-1〜5」が分かれる）
  const mainLines = entry.hub?.title ? await wrapTitle(main, EXPLICIT_WRAP) : await wrapAutoMain(main, { ...textConfig, breakBefore: ['（', '('] });
  const subLines = sub ? await wrapTitle(sub, EXPLICIT_WRAP) : [];
  const mainFont = pickFontSize(mainLines, { fontSizeTable: MAIN_FONT_TABLE, safetyWidth: PHOTO_TITLE_WIDTH });

  const element = renderTemplate(TEMPLATE_ID, {
    examLabel: kicker,
    accentColor: accent,
    contentType,
    photoImage: await photoDataUrl(photo.path),
    mainLines,
    subLines,
    mainFont,
  });

  const svg = await satori(element, {
    width: LAYOUT_CONSTANTS.WIDTH,
    height: LAYOUT_CONSTANTS.HEIGHT,
    fonts,
  });
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const argv = process.argv.slice(2);
  const force = argv.includes('--force');
  const list = argv.includes('--list');
  const writeSrcHash = argv.includes('--write-srchash');
  const onlyIndex = argv.indexOf('--only');
  const only = onlyIndex >= 0 ? argv[onlyIndex + 1] : null;

  const limitIndex = argv.indexOf('--limit');
  const limit = limitIndex >= 0 ? Number(argv[limitIndex + 1]) : Infinity;
  if (!(limit > 0)) { console.error('--limit は 1 以上の数'); process.exitCode = 2; return; }

  let entries = [...collectHubs(), ...collectChapters()];
  if (only) entries = entries.filter((e) => e.target === only);

  if (entries.length === 0) {
    console.error('対象の章が 0 件。content/site/standards-articles の manifest を確認する。');
    process.exitCode = 2;
    return;
  }
  if (list) {
    const byTarget = entries.reduce((acc, e) => ({ ...acc, [e.target]: (acc[e.target] ?? 0) + 1 }), {});
    console.log(`対象 ${entries.length} 章`);
    for (const [target, count] of Object.entries(byTarget)) console.log(`  ${target}: ${count}`);
    return;
  }

  if (argv.includes('--pending')) {
    const known = loadManifest().entries ?? {};
    console.log(entries.filter((e) => !skipReason(e, known, { force })).length);
    return;
  }

  if (writeSrcHash) {
    // 台帳に行がある章（＝R2 へ供給済み）だけに書く。行が無い章は供給前なので、ここでは作らない
    // （行を作るのは asset-offload の検証通過だけ）。
    // loadManifest は lean な行を読み時に展開する（logicalPath・mime・generator・requiredBy を補う）ので、
    // それをそのまま書き戻すと 344 行の srcHash 追加が 3,400 行の差分になる（2026-10-11 実測）。
    // ここは展開しない台帳（loadManifestRaw）を読んで srcHash だけ足す。
    const manifest = loadManifestRaw();
    let updated = 0;
    let unchanged = 0;
    let missing = 0;
    let notMade = 0;
    for (const entry of entries) {
      // この回に作った分（実体が手元にある）だけに書く。持ち越しや失敗の章に新しい値を書くと、旧い画像が「最新」に見える。
      // 作らずに基線だけ書き直すときは --force
      if (!force && !fs.existsSync(entry.outputPath)) { notMade += 1; continue; }
      const recorded = manifest.entries?.[chapterManifestKey(entry)];
      if (!recorded || recorded.group !== 'site-ogp-png') { missing += 1; continue; }
      const h = chapterSrcHash(entry);
      if (recorded.srcHash === h) { unchanged += 1; continue; }
      recorded.srcHash = h;
      updated += 1;
    }
    if (updated > 0) writeManifestAtomic(manifest);
    console.log(`srcHash: 対象 ${entries.length} 章 / 更新 ${updated} / 一致 ${unchanged} / 台帳未登録 ${missing} / 今回作っていない ${notMade}`);
    if (updated + unchanged === 0) process.exitCode = 1; // 1 件も書けない＝供給前か台帳が読めていない
    return;
  }

  const fonts = loadFonts();
  const manifestEntries = loadManifest().entries ?? {};
  let generated = 0;
  let skipped = 0;
  let skippedByManifest = 0;
  let carried = 0;
  const failed = [];

  for (const entry of entries) {
    const reason = skipReason(entry, manifestEntries, { force });
    if (reason === 'local') { skipped += 1; continue; }
    if (reason === 'manifest') { skippedByManifest += 1; continue; }
    if (generated + failed.length >= limit) { carried += 1; continue; }
    try {
      const png = await renderEntry(entry, fonts);
      fs.mkdirSync(path.dirname(entry.outputPath), { recursive: true });
      fs.writeFileSync(entry.outputPath, png);
      generated += 1;
      if (generated % 50 === 0) console.log(`  ...${generated} 件生成`);
    } catch (error) {
      failed.push(`${entry.target}/${entry.hub?.id ?? entry.chapter.chapterId}: ${error.message}`);
    }
  }

  console.log(`対象 ${entries.length} 章 / 生成 ${generated} / 既存スキップ ${skipped} / 台帳一致スキップ ${skippedByManifest} / 持ち越し ${carried} / 失敗 ${failed.length}`);
  for (const line of failed.slice(0, 10)) console.log(`  ✗ ${line}`);
  if (failed.length > 0) process.exitCode = 1;
}

if (isCliEntry(import.meta.url)) main();
