// 技術士一次・コンクリート主任技士の CTA が、本試験日（config/exam-calendar.json）で切り替わることを固定する。
//   - 試験の前日・当日までは直前向けの商品、翌日からは来年にも使える商品（合格発表後も同じ）
//   - ココナラ添削の「受付の締め」は試験日の 4 日前。締めの日が過ぎたら文言を出さない
// 実 resolvePlacement を esbuild でトランスパイルして呼ぶ（cce-placement.test.mjs と同じ方式）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { loadTsModule } from './lib/load-ts.mjs';

async function loadPlacement() {
  const ts = readFileSync(join(ROOT, 'src/lib/magazine-placement.ts'), 'utf8');
  const js = buildSync({
    stdin: { contents: ts, loader: 'ts', resolveDir: join(ROOT, 'src/lib') },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  }).outputFiles[0].text;
  return import('data:text/javascript,' + encodeURIComponent(js));
}

const calendar = JSON.parse(readFileSync(join(ROOT, 'config/exam-calendar.json'), 'utf8'));
const cceExam = calendar.exams['concrete-chief-engineer'].events.exam.date;
const cceResult = calendar.exams['concrete-chief-engineer'].events.result.date;
const pe1Exam = calendar.exams['pe-first-stage'].events.exam.date;
const peConstructionResult = calendar.exams['pe-construction'].events.writtenResult.date;

const jst = (date, clock) => Date.parse(`${date}T${clock}+09:00`);
const shiftDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function topIdAt(resolvePlacement, slug, group, nowMs) {
  const orig = Date.now;
  Date.now = () => nowMs;
  try {
    return resolvePlacement(slug, group).top?.magazineId;
  } finally {
    Date.now = orig;
  }
}

// [前日, 当日の終わり直前, 翌日の始め, 合格発表の日]
const cceTimes = [jst(shiftDays(cceExam, -1), '12:00:00'), jst(cceExam, '23:59:00'), jst(shiftDays(cceExam, 1), '00:00:00'), jst(cceResult, '12:00:00')];
const pe1Times = [jst(shiftDays(pe1Exam, -1), '12:00:00'), jst(pe1Exam, '23:59:00'), jst(shiftDays(pe1Exam, 1), '00:00:00'), jst(shiftDays(pe1Exam, 90), '12:00:00')];

test('主任技士 概要・傾向: 試験日まで択一 直前パック、翌日から小論文 令和形式（合格発表後も同じ）', async () => {
  const { resolvePlacement } = await loadPlacement();
  const expected = ['cce-takuitsu-chokuzen-pack', 'cce-takuitsu-chokuzen-pack', 'cce-essay-reiwa-pack', 'cce-essay-reiwa-pack'];
  for (const slug of ['concrete-chief-engineer-guide-overview', 'concrete-chief-engineer-guide-trends']) {
    assert.deepEqual(cceTimes.map((t) => topIdAt(resolvePlacement, slug, 'guide', t)), expected, slug);
  }
});

test('主任技士 分野別の過去問・テキスト: 試験日まで予想50問・暗記ノート、翌日から配合計算12問', async () => {
  const { resolvePlacement } = await loadPlacement();
  const primary = cceTimes.map((t) => topIdAt(resolvePlacement, 'concrete-chief-engineer-primary-durability', 'primary', t));
  assert.deepEqual(primary, ['cce-r8-mc-50', 'cce-r8-mc-50', 'cce-mix-calculation-practice', 'cce-mix-calculation-practice']);
  const textbook = cceTimes.map((t) => topIdAt(resolvePlacement, 'concrete-chief-engineer-textbook-materials', 'textbook', t));
  assert.deepEqual(textbook, ['cce-anki-note', 'cce-anki-note', 'cce-mix-calculation-practice', 'cce-mix-calculation-practice']);
});

test('主任技士 配合設計・小論文ガイドは試験日で変わらない', async () => {
  const { resolvePlacement } = await loadPlacement();
  for (const t of cceTimes) {
    assert.equal(topIdAt(resolvePlacement, 'concrete-chief-engineer-primary-mix-design', 'primary', t), 'cce-mix-calculation-practice');
    assert.equal(topIdAt(resolvePlacement, 'concrete-chief-engineer-guide-essay', 'guide', t), 'cce-essay-mokuji');
  }
});

test('技術士一次 概要・学習計画・解答速報: 試験日まで直前パック、翌日から過去問 PDF', async () => {
  const { resolvePlacement } = await loadPlacement();
  const expected = ['pe1-chokuzen-pack', 'pe1-chokuzen-pack', 'pe1-takuitsu-pdf', 'pe1-takuitsu-pdf'];
  for (const name of ['guide-overview', 'guide-study-plan', 'guide-r08-answers']) {
    assert.deepEqual(pe1Times.map((t) => topIdAt(resolvePlacement, `pe-first-stage-${name}`, 'guide', t)), expected, name);
  }
});

test('/links の技術士一次カード: 試験日まで直前パック、翌日から過去問 PDF（どちらも短い名前を持つ）', async () => {
  const { categoryLeadMagazineId } = await loadPlacement();
  // /links の資格カードは learning-catalog.ts が組む。先頭の教材は categoryLeadMagazineId（技術士一次は pe1LeadMagazineId）で切り替える
  const catalog = readFileSync(join(ROOT, 'src/lib/learning-catalog.ts'), 'utf8');
  assert.match(catalog, /categoryLeadMagazineId\(exam\.id\)/);
  assert.doesNotMatch(catalog, /['"]pe1-chokuzen-pack['"]/);
  assert.deepEqual(pe1Times.map((t) => categoryLeadMagazineId('pe-first-stage', t)), ['pe1-chokuzen-pack', 'pe1-chokuzen-pack', 'pe1-takuitsu-pdf', 'pe1-takuitsu-pdf']);
  const products = JSON.parse(readFileSync(join(ROOT, 'config/products.json'), 'utf8')).products;
  for (const id of ['pe1-chokuzen-pack', 'pe1-takuitsu-pdf']) {
    assert.ok(products.find((p) => p.id === id)?.catalog?.shortTitle, `${id} の shortTitle`);
  }
});

test('/links の主任技士 添削カード: 受付締めの一文を題名の下の 1 行に出す（説明文の折り返しに埋もれない）', () => {
  const catalog = readFileSync(join(ROOT, 'src/lib/learning-catalog.ts'), 'utf8');
  assert.match(catalog, /deadline: service\.examScope\.includes\('concrete-chief-engineer'\)\s*\?\s*withTensakuDeadline\('concrete-chief-engineer', 'exam', ''\)/);
  const page = readFileSync(join(ROOT, 'src/app/links/page.tsx'), 'utf8');
  assert.match(page, /\{product\.deadline && <span[^>]*>\{product\.deadline\}<\/span>\}/);
});

test('技術士一次 合格後ページは試験の前後どちらも二次（建設部門）の入口、過去問は過去問 PDF のまま', async () => {
  const { resolvePlacement } = await loadPlacement();
  for (const t of pe1Times) {
    assert.equal(topIdAt(resolvePlacement, 'pe-first-stage-guide-after-pass', 'guide', t), 'pe-construction-required-magazine');
    assert.equal(topIdAt(resolvePlacement, 'pe-first-stage-r07-basic', 'primary', t), 'pe1-takuitsu-pdf');
  }
});

test('解答速報の末尾の本文カードは二次の入口（試験の前後で変わらない固定）', () => {
  const body = readFileSync(join(ROOT, 'content/site/pe-first-stage/guide-r08-answers/article.mdx'), 'utf8');
  assert.match(body, /<MagazineCard id="pe-construction-required-magazine" utmContent="guide-r08-answers" \/>/);
  assert.doesNotMatch(body, /pe1-chokuzen-pack/);
});

test('isAfterExamDay: 試験日の終わり（JST）を過ぎた瞬間から true', async () => {
  const dates = await loadTsModule('src/lib/exam-dates.ts');
  assert.equal(dates.isAfterExamDay('pe-first-stage', 'exam', jst(pe1Exam, '23:59:59')), false);
  assert.equal(dates.isAfterExamDay('pe-first-stage', 'exam', jst(shiftDays(pe1Exam, 1), '00:00:00')), true);
});

test('添削の受付の締め: 試験日の 4 日前（11/29 なら 11/25 水）まで。過ぎたら出さない', async () => {
  const dates = await loadTsModule('src/lib/exam-dates.ts');
  const close = shiftDays(cceExam, -4);
  const [, cm, cd] = close.split('-').map(Number);
  const [, em, ed] = cceExam.split('-').map(Number);
  const weekday = '日月火水木金土'[new Date(`${close}T00:00:00Z`).getUTCDay()];
  const catchText = (now) => dates.withTensakuDeadline('concrete-chief-engineer', 'exam', '本文。', now);
  const withDeadline = `本文。${cm}/${cd}（${weekday}）までの受付なら、${em}/${ed}の本試験に間に合います。`;
  assert.equal(catchText(jst(shiftDays(close, -10), '12:00:00')), withDeadline);
  assert.equal(catchText(jst(close, '23:59:00')), withDeadline);
  assert.equal(catchText(jst(shiftDays(close, 1), '00:00:00')), '本文。');
  assert.equal(catchText(jst(cceExam, '12:00:00')), '本文。');
  assert.equal(catchText(jst(shiftDays(cceExam, 1), '00:00:00')), '本文。');
  assert.equal(catchText(jst(cceResult, '12:00:00')), '本文。');
  // 2026 年度の本試験 11/29 なら 11/25（水）
  if (cceExam === '2026-11-29') assert.match(withDeadline, /11\/25（水）/);
});

test('offsite-cta: 主任技士の添削の文言に、締めの日の前だけ最終受付日が入る', () => {
  const cli = join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  const catchAt = (nowMs) => execFileSync(process.execPath, [cli, '-e', `
    Date.now = () => ${nowMs};
    import('./src/lib/offsite-cta.ts').then((m) => {
      const out = ['concrete-chief-engineer', 'concrete-chief-engineer-guide-essay', 'concrete-chief-engineer-guide-trends']
        .map((slug) => (m.resolveOffsiteCta ? m : m.default).resolveOffsiteCta(slug).map((i) => i.catch));
      process.stdout.write(JSON.stringify(out));
    });
  `], { cwd: ROOT, encoding: 'utf8' });
  const before = JSON.parse(catchAt(jst(shiftDays(cceExam, -10), '12:00:00')));
  const after = JSON.parse(catchAt(jst(shiftDays(cceExam, 1), '00:00:00')));
  // 資格トップと小論文・概要のガイドは添削と診断の 2 枚、傾向のガイドは添削の 1 枚（DN-1222）
  assert.deepEqual(before.map((items) => items.length), [2, 2, 1]);
  for (const items of before) {
    for (const text of items) assert.match(text, /までの受付なら、\d+\/\d+の本試験に間に合います。$/);
  }
  assert.deepEqual(after.map((items) => items.length), [2, 2, 1]);
  for (const items of after) {
    for (const text of items) assert.doesNotMatch(text, /受付/);
  }
});

test('資格トップの商品: 技術士一次と主任技士は試験日まで直前パック、翌日から通年の商品（ほかの資格は切り替えない）', async () => {
  const { categoryLeadMagazineId } = await loadPlacement();
  assert.deepEqual(pe1Times.map((t) => categoryLeadMagazineId('pe-first-stage', t)),
    ['pe1-chokuzen-pack', 'pe1-chokuzen-pack', 'pe1-takuitsu-pdf', 'pe1-takuitsu-pdf']);
  // 主任技士は試験後に undefined を返し、sidebar-discovery の固定（まるごとパック）へ戻る
  assert.deepEqual(cceTimes.map((t) => categoryLeadMagazineId('concrete-chief-engineer', t)),
    ['cce-takuitsu-chokuzen-pack', 'cce-takuitsu-chokuzen-pack', undefined, undefined]);
  assert.equal(categoryLeadMagazineId('rccm', cceTimes[0]), undefined);
});

// 建設部門の口頭試験の教材（DN-0902・EXP-047）: [発表の前日の終わり, 発表の日の始め, 89 日目の終わり（11/4 なら 1/31）, 90 日目の始め]
const oralTimes = [
  jst(shiftDays(peConstructionResult, -1), '23:59:59'),
  jst(peConstructionResult, '00:00:00'),
  jst(shiftDays(peConstructionResult, 88), '23:59:59'),
  jst(shiftDays(peConstructionResult, 89), '00:00:00'),
];

test('建設部門の口頭試験の時期: 筆記合格発表の日の 0 時から 1 月末まで（期間は台帳 site-cta-surfaces.json の after-event）', async () => {
  const { activeSeason } = await loadTsModule('src/lib/cta-surfaces.ts');
  assert.deepEqual(oralTimes.map((t) => activeSeason('pe-construction', t, 'after-event') !== null), [false, true, true, false]);
  if (peConstructionResult === '2026-11-04') assert.equal(shiftDays(peConstructionResult, 88), '2027-01-31');
});

function endIdAt(resolvePlacement, resolveEndNoteSlot, slug, nowMs) {
  const orig = Date.now;
  Date.now = () => nowMs;
  try {
    return resolveEndNoteSlot(resolvePlacement(slug, 'pastExam'), '')?.magazineId;
  } finally {
    Date.now = orig;
  }
}

test('建設部門の過去問（必須I・選択科目）: 口頭試験の時期だけ冒頭が口頭試験の教材、前後と末尾は科目の模範解答集', async () => {
  const { resolvePlacement, resolveEndNoteSlot } = await loadPlacement();
  // 設問ページ（年度×科目の slug に設問番号を足したもの）も同じ科目の模範解答集へ送る（DN-1061）
  for (const [slug, subject] of [['pe-construction-r07-required', 'pe-construction-required-magazine'], ['pe-construction-r07-road', 'pe-construction-road-magazine'], ['pe-construction-r07-road-iii-1', 'pe-construction-road-magazine'], ['pe-construction-r08-road-ii-1-3', 'pe-construction-road-magazine']]) {
    assert.deepEqual(oralTimes.map((t) => topIdAt(resolvePlacement, slug, 'pastExam', t)),
      [subject, 'pe-construction-oral-guide', 'pe-construction-oral-guide', subject], slug);
    assert.equal(resolvePlacement(slug, 'pastExam').inline[0]?.magazineId, subject, slug);
    // 末尾の画像カードは時期によらず科目の模範解答集（冒頭だけ口頭試験へ替える）
    assert.deepEqual(oralTimes.map((t) => endIdAt(resolvePlacement, resolveEndNoteSlot, slug, t)), [subject, subject, subject, subject], `${slug} の末尾`);
  }
  // 設問番号でない接尾辞は拾わない（例: 出題テーマ分析・論文キーワードの記事）
  assert.notEqual(resolvePlacement('pe-construction-r07-road-exam', 'pastExam').inline[0]?.magazineId, 'pe-construction-road-magazine');
  // 口頭試験の入口のガイドは、時期によらず口頭試験の教材へ（DN-1081）
  for (const t of oralTimes) assert.equal(topIdAt(resolvePlacement, 'pe-construction-koutou-shiken', 'guide', t), 'pe-construction-oral-guide');
  // 論文の書き方ガイドは来年の受験者向けなので、口頭試験の時期も必須科目I の模範解答集のまま
  assert.equal(topIdAt(resolvePlacement, 'pe-construction-guide-required-essay', 'guide', oralTimes[1]), 'pe-construction-required-magazine');
});

test('建設部門の資格トップ・記事の枠（hub-cta）: 口頭試験の時期は口頭試験の教材、前後はもくじ', () => {
  const cli = join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  const tileAt = (nowMs) => JSON.parse(execFileSync(process.execPath, [cli, '-e', `
    Date.now = () => ${nowMs};
    import('./src/lib/hub-cta.ts').then((m) => {
      // Windows の tsx は default の下に名前付き export を入れる
      const c = (m.resolveHubCta ? m : m.default).resolveHubCta('pe-construction', { utmSuffix: 'sb' });
      process.stdout.write(JSON.stringify(c && { mode: c.mode, productId: c.productId ?? null, trackLabel: c.trackLabel }));
    });
  `], { cwd: ROOT, encoding: 'utf8' }));
  assert.deepEqual(oralTimes.map(tileAt), [
    { mode: 'mokuji', productId: null, trackLabel: 'category-pe-construction-hub-mokuji-sb' },
    { mode: 'product', productId: 'pe-construction-oral-guide', trackLabel: 'category-pe-construction-hub-after-result-sb' },
    { mode: 'product', productId: 'pe-construction-oral-guide', trackLabel: 'category-pe-construction-hub-after-result-sb' },
    { mode: 'mokuji', productId: null, trackLabel: 'category-pe-construction-hub-mokuji-sb' },
  ]);
});

// 総監・上下水道の口頭試験の教材（2026-11-15）: 建設部門と同じ決め方（筆記合格発表の日から 89 日）
const tankanResult = calendar.exams['pe-comprehensive-management'].events.writtenResult.date;
const waterResult = calendar.exams['pe-water-supply'].events.writtenResult.date;
const seasonTimes = (result) => [
  jst(shiftDays(result, -1), '23:59:59'),
  jst(result, '00:00:00'),
  jst(shiftDays(result, 88), '23:59:59'),
  jst(shiftDays(result, 89), '00:00:00'),
];

test('総監の過去問（令和の記述式）: 口頭試験の時期だけ冒頭が口頭試験の教材、末尾は記述式の教材のまま。平成は替えない', async () => {
  const { resolvePlacement, resolveEndNoteSlot } = await loadPlacement();
  const times = seasonTimes(tankanResult);
  const slug = 'pe-comprehensive-management-r06-secondary';
  const tops = times.map((t) => topIdAt(resolvePlacement, slug, 'pastExam', t));
  assert.deepEqual(tops.map((id) => id === 'tankan-oral-complete'), [false, true, true, false]);
  const ends = times.map((t) => endIdAt(resolvePlacement, resolveEndNoteSlot, slug, t));
  assert.ok(ends.every((id) => id && id === tops[0]), `末尾は時期によらず記述式の教材: ${ends.join(',')}`);
  for (const t of times) assert.notEqual(topIdAt(resolvePlacement, 'pe-comprehensive-management-h30-secondary', 'pastExam', t), 'tankan-oral-complete');
});

test('上下水道の資格トップの商品: 口頭試験の時期だけ全部門共通の口頭試験対策', async () => {
  const { categoryLeadMagazineId } = await loadPlacement();
  assert.deepEqual(seasonTimes(waterResult).map((t) => categoryLeadMagazineId('pe-water-supply', t)),
    [undefined, 'pe-oral-general-guide', 'pe-oral-general-guide', undefined]);
});

test('総監の資格トップ（hub-cta）とココナラ: 口頭試験の時期だけ口頭試験の教材と想定質問のサービス', () => {
  const cli = join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  const at = (nowMs) => JSON.parse(execFileSync(process.execPath, [cli, '-e', `
    Date.now = () => ${nowMs};
    Promise.all([import('./src/lib/hub-cta.ts'), import('./src/lib/offsite-cta.ts')]).then(([h, o]) => {
      const c = (h.resolveHubCta ? h : h.default).resolveHubCta('pe-comprehensive-management', { utmSuffix: 'sb' });
      const resolve = (o.resolveOffsiteCta ? o : o.default).resolveOffsiteCta;
      process.stdout.write(JSON.stringify({
        productId: c?.productId ?? null,
        hub: resolve('pe-comprehensive-management', ${nowMs}).map((i) => i.trackLabel).length,
        water: resolve('pe-water-supply', ${nowMs}).length,
      }));
    });
  `], { cwd: ROOT, encoding: 'utf8' }));
  const got = seasonTimes(tankanResult).map(at);
  assert.deepEqual(got.map((g) => g.productId === 'tankan-oral-complete'), [false, true, true, false]);
  assert.deepEqual(got.map((g) => g.hub), [0, 1, 1, 0]);
  if (waterResult === tankanResult) assert.deepEqual(got.map((g) => g.water), [0, 1, 1, 0]);
});

test('技士の速報は試験翌日から冒頭を空け、復習教材を末尾で案内する', async (t) => {
  const { resolvePlacement } = await loadPlacement();
  const exam = calendar.exams['concrete-engineer'].events.exam.date;
  const slug = 'concrete-engineer-guide-r08-answers';
  assert.equal(topIdAt(resolvePlacement, slug, 'guide', jst(exam, '23:59:59')), 'ce-chokuzen-pack');
  t.mock.method(Date, 'now', () => jst(shiftDays(exam, 1), '00:00:00'));
  const placement = resolvePlacement(slug, 'guide');
  assert.equal(placement.top, undefined);
  assert.equal(placement.end?.magazineId, 'ce-anki-note');
});

test('技士の書籍・主任技士との違い・受験資格のガイドは試験日まで直前パック、翌日から全部パック（DN-1492）', async () => {
  const { resolvePlacement } = await loadPlacement();
  const exam = calendar.exams['concrete-engineer'].events.exam.date;
  const slugs = ['concrete-engineer-guide-books', 'concrete-engineer-guide-difference-chief', 'concrete-engineer-guide-eligibility-2026'];
  for (const slug of slugs) {
    assert.equal(topIdAt(resolvePlacement, slug, 'guide', jst(exam, '23:59:59')), 'ce-chokuzen-pack', slug);
    assert.equal(topIdAt(resolvePlacement, slug, 'guide', jst(shiftDays(exam, 1), '00:00:00')), 'ce-marugoto-pack', slug);
  }
  assert.equal(slugs.length, 3);
});

test('建設部門の出題テーマは本文の科目別教材を使い、総監の精読ガイドを重ねない', async () => {
  const { resolvePlacement } = await loadPlacement();
  for (const subject of ['road', 'required', 'river-coast']) {
    const placement = resolvePlacement('pe-construction-' + subject + '-exam-themes', 'keyword');
    assert.equal(placement.top, undefined);
    assert.deepEqual(placement.inline, []);
    assert.equal(placement.end, undefined);
  }
  assert.equal(resolvePlacement('pe-comprehensive-management-keyword-2026', 'keyword').inline[0]?.magazineId, 'tankan-reading-guide');
  assert.equal(resolvePlacement('pe-comprehensive-management-keyword-2027', 'keyword').inline[0]?.magazineId, 'tankan-reading-guide');
});
