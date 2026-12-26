import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { AD_TRIALS, AD_TRIAL_KEYS, examGroupEndPosition, isLiveAnswerPage, previewTrial, usesAdPlacement } from '../src/lib/ad-placement-trials.mjs';
import { loadTsModule } from './lib/load-ts.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const run = (code) => JSON.parse(execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', code], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const pages = run(`
  import { getAllDocsMeta } from './src/lib/docs.ts';
  import { classifyDoc, isCareerDoc } from './src/lib/doc-classifier.ts';
  process.stdout.write(JSON.stringify(getAllDocsMeta().filter(d => d.published !== false).map(d => ({ slug: d.slug, category: d.category, docGroup: classifyDoc(d), career: isCareerDoc(d) }))));
`);
// 見出しと字数は、どの案も対象にする値で当てる（重なりを多めに見つける側）
const all = [...pages.map((p) => ({ ...p, h2Count: 6, bodyLength: 20000 })), { slug: 'category:civil-construction-1' }, { slug: 'category:civil-construction-2' }];
const placed = (key, options = {}) => all.filter((p) => usesAdPlacement(key, p, { preview: null, ...options }));

test('4 案とも有効で、対象があり、戻す目安を持つ', () => {
  assert.ok(all.length > 1500, `記事を読めていない: ${all.length}`);
  for (const key of AD_TRIAL_KEYS) {
    const { id, title, stop, enabled } = AD_TRIALS[key];
    assert.ok(id && title && stop && enabled, key);
    assert.ok(placed(key).length, `${key} の対象が 0 件`);
  }
});

test('C1 と C3 が重なるページは C3 だけを出す。対象の全ページがどちらか 1 つになる', () => {
  const both = all.filter((p) => AD_TRIALS['rail-first'].includes(p) && AD_TRIALS['guide-end'].includes(p));
  assert.ok(both.length, '重なるページが無い');
  for (const p of both) assert.deepEqual(AD_TRIAL_KEYS.filter((key) => usesAdPlacement(key, p, { preview: null })), ['guide-end'], p.slug);
  for (const p of all) {
    const eligible = AD_TRIAL_KEYS.filter((key) => AD_TRIALS[key].includes(p)).length;
    assert.equal(AD_TRIAL_KEYS.filter((key) => usesAdPlacement(key, p, { preview: null })).length, Math.min(eligible, 1), p.slug);
  }
});

test('1 案ずつ戻せて、ほかの案は変わらない。C3 を戻すと重なるページは C1 になる。全部戻すと 0 件', () => {
  for (const off of AD_TRIAL_KEYS) {
    const enabled = AD_TRIAL_KEYS.filter((k) => k !== off);
    assert.equal(placed(off, { enabled }).length, 0, off);
    for (const key of enabled.filter((k) => AD_TRIALS[k].yieldsTo !== off)) assert.equal(placed(key, { enabled }).length, placed(key).length, `${off} を戻して ${key} が変わった`);
  }
  const enabled = AD_TRIAL_KEYS.filter((k) => k !== 'guide-end');
  assert.equal(placed('rail-first', { enabled }).length, all.filter((p) => AD_TRIALS['rail-first'].includes(p)).length);
  for (const key of AD_TRIAL_KEYS) assert.equal(placed(key, { enabled: [] }).length, 0);
});

test('速報・転職・過去問・実務の並びは C1・C3 の対象から外す。C2・C4 は決めたページだけ', () => {
  const live = pages.filter((p) => isLiveAnswerPage(p.slug)).map((p) => p.slug);
  for (const slug of ['civil-construction-2-guide-r08-secondary-answers', 'concrete-chief-engineer-guide-r08-answers', 'concrete-engineer-guide-r08-answers', 'pe-first-stage-guide-r08-answers']) assert.ok(live.includes(slug), slug);
  for (const key of ['rail-first', 'guide-end']) {
    assert.equal(placed(key).filter((p) => p.career || isLiveAnswerPage(p.slug) || ['primary', 'secondary', 'pastExam'].includes(p.docGroup)).length, 0, key);
  }
  assert.equal(placed('guide-end').filter((p) => p.category === 'civil-practice').length, 0);
  assert.deepEqual(placed('exam-group-end').map((p) => p.slug).sort(), ['pe-comprehensive-management-r05-primary', 'pe-comprehensive-management-r06-primary']);
  assert.deepEqual(placed('category-feed').map((p) => p.slug), ['category:civil-construction-1']);
});

test('案の見比べは開発サーバーだけ。知らない名前は無視する。見比べ中はほかの案を出さない', () => {
  assert.equal(previewTrial({ NODE_ENV: 'production', DN_AD_TRIAL_PREVIEW: 'rail-first' }), null);
  assert.equal(previewTrial({ NODE_ENV: 'development', DN_AD_TRIAL_PREVIEW: 'rail-first' }), 'rail-first');
  assert.equal(previewTrial({ NODE_ENV: 'development', DN_AD_TRIAL_PREVIEW: 'x' }), null);
  assert.equal(previewTrial({}), null);
  const guide = { slug: 'x', docGroup: 'guide', category: 'pe-first-stage', h2Count: 6, bodyLength: 20000 };
  assert.deepEqual(AD_TRIAL_KEYS.filter((key) => usesAdPlacement(key, guide, { preview: 'rail-first' })), ['rail-first']);
});

test('択一の区切り: 8 問ごとの解説の後だけ。隣に枠があれば次の区切り、番号が崩れていれば置かない', () => {
  const h = Array.from({ length: 40 }, (_, i) => ({ level: 2, text: `Ⅰ-1-${i + 1}` }));
  assert.equal(examGroupEndPosition(h), 15);
  assert.equal(examGroupEndPosition(h, [16]), 23);
  assert.equal(examGroupEndPosition(h, [15, 23, 7]), null);
  assert.equal(examGroupEndPosition([{ level: 2, text: 'はじめに' }, ...h]), null);
  assert.equal(examGroupEndPosition(h.slice(0, 8)), null, '最後の問題の後には置かない');
});

test('右の欄の位置別ユニット: 3 つそろうまで今のユニットのまま、見分けられないと示す', () => {
  const r = run(`
    import { adUnitOf, ADSENSE_SLOTS } from './src/config/adsense.ts';
    const all = { 'rail-1': '1', 'rail-3': '3', 'rail-follow': '9' };
    process.stdout.write(JSON.stringify({ rail: ADSENSE_SLOTS.rail, now: adUnitOf('rail', 'rail-1'), partial: adUnitOf('rail', 'rail-1', { ...all, 'rail-3': null }), same: adUnitOf('rail', 'rail-1', { ...all, 'rail-3': '1' }), ready: adUnitOf('rail', 'rail-3', all), other: adUnitOf('endMultiplex', undefined, all) }));`);
  for (const key of ['now', 'partial', 'same']) assert.deepEqual(r[key], { id: r.rail, identified: false }, key);
  assert.deepEqual(r.ready, { id: '3', identified: true });
  assert.equal(r.other.identified, true);
});

test('操作のリンクには、全画面広告を出さない公式の属性が付く。戻すと消える', async () => {
  const { operationLinkProps } = await loadTsModule('src/config/adsense.ts');
  assert.deepEqual(operationLinkProps(), { 'data-google-vignette': 'false' });
  assert.deepEqual(operationLinkProps(false), {});
});
