import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { AD_TRIALS, AD_TRIAL_KEYS, PAGES_CHANGED_WITH_TRIAL, adTrialArm, examGroupEndPosition, isLiveAnswerPage, previewTrial } from '../src/lib/ad-placement-trials.mjs';
import { loadTsModule } from './lib/load-ts.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const run = (code) => JSON.parse(execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', code], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const pages = run(`
  import { getAllDocsMeta } from './src/lib/docs.ts';
  import { classifyDoc, isCareerDoc } from './src/lib/doc-classifier.ts';
  process.stdout.write(JSON.stringify(getAllDocsMeta().filter(d => d.published !== false).map(d => ({ slug: d.slug, category: d.category, docGroup: classifyDoc(d), career: isCareerDoc(d) }))));
`);
// 見出しと字数は、どちらの案も対象にする値で当てる（取り合いを多めに見つける側）
const all = [...pages.map((p) => ({ ...p, h2Count: 6, bodyLength: 20000 })), { slug: 'category:civil-construction-1' }];
const armsOf = (key, enabled = [key]) => all.map((p) => adTrialArm(key, p, { enabled, preview: null }));

test('既定ではどの案も有効でなく、どのページも変わらない', () => {
  assert.ok(all.length > 1500, `記事を読めていない: ${all.length}`);
  for (const key of AD_TRIAL_KEYS) {
    assert.equal(AD_TRIALS[key].enabled, false, `${key} を有効にするなら、実験台帳への登録と運営者の承認を先に`);
    assert.ok(all.every((p) => adTrialArm(key, p, { preview: null }) === null));
  }
});

test('それぞれの案に、対象・始める条件・止める条件・戻し方がある', () => {
  for (const key of AD_TRIAL_KEYS) {
    const trial = AD_TRIALS[key];
    for (const field of ['id', 'title', 'start', 'stop', 'revert']) assert.ok(trial[field], `${key}.${field}`);
    assert.ok(armsOf(key).some(Boolean), `${key} の対象が 0 件`);
  }
});

test('ページで分ける案は、ほぼ半分ずつに分かれ、何度読んでも同じ側になる', () => {
  for (const key of AD_TRIAL_KEYS.filter((k) => AD_TRIALS[k].assignment === 'page')) {
    const arms = armsOf(key).filter(Boolean);
    const change = arms.filter((a) => a === 'change').length / arms.length;
    assert.ok(arms.length >= 100 && change > 0.42 && change < 0.58, `${key}: ${arms.length} 件・変更 ${change}`);
    assert.deepEqual(armsOf(key), armsOf(key));
  }
});

test('同じページを取り合う案を同時に有効にしても、1 ページで 2 つは動かない', () => {
  for (const p of all) {
    assert.ok(AD_TRIAL_KEYS.filter((key) => adTrialArm(key, p, { enabled: AD_TRIAL_KEYS, preview: null })).length <= 1, p.slug);
  }
  const guide = all.find((p) => AD_TRIALS['rail-first'].includes(p) && AD_TRIALS['guide-end'].includes(p));
  assert.ok(guide, 'C1 と C3 が取り合うページが無い');
  assert.equal(adTrialArm('rail-first', guide, { enabled: AD_TRIAL_KEYS, preview: null }), null);
});

test('速報・転職・過去問・実務の並びは C1・C3 の対象から外す', () => {
  const live = pages.filter((p) => isLiveAnswerPage(p.slug)).map((p) => p.slug);
  for (const slug of ['civil-construction-2-guide-r08-secondary-answers', 'concrete-chief-engineer-guide-r08-answers', 'concrete-engineer-guide-r08-answers', 'pe-first-stage-guide-r08-answers']) assert.ok(live.includes(slug), slug);
  for (const key of ['rail-first', 'guide-end']) {
    const hit = all.filter((p) => AD_TRIALS[key].includes(p));
    assert.equal(hit.filter((p) => p.career || isLiveAnswerPage(p.slug) || ['primary', 'secondary', 'pastExam'].includes(p.docGroup)).length, 0, key);
  }
  assert.equal(all.filter((p) => p.category === 'civil-practice' && AD_TRIALS['guide-end'].includes(p)).length, 0);
  assert.deepEqual(all.filter((p) => AD_TRIALS['exam-group-end'].includes(p)).map((p) => p.slug).sort(), ['pe-comprehensive-management-r05-primary', 'pe-comprehensive-management-r06-primary']);
});

test('変更案の見比べは開発サーバーだけ。知らない名前は無視する', () => {
  assert.equal(previewTrial({ NODE_ENV: 'production', DN_AD_TRIAL_PREVIEW: 'rail-first' }), null);
  assert.equal(previewTrial({ NODE_ENV: 'development', DN_AD_TRIAL_PREVIEW: 'rail-first' }), 'rail-first');
  assert.equal(previewTrial({ NODE_ENV: 'development', DN_AD_TRIAL_PREVIEW: 'x' }), null);
  assert.equal(previewTrial({}), null);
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

test('本文を変えたページは実在し、右の欄の比較に入らない。型枠の記事は入る', () => {
  for (const slug of PAGES_CHANGED_WITH_TRIAL) {
    assert.ok(pages.some((p) => p.slug === slug), slug);
    assert.equal(adTrialArm('rail-first', { slug, docGroup: 'guide', h2Count: 6 }, { enabled: ['rail-first'], preview: null }), null);
  }
  assert.ok(adTrialArm('rail-first', { slug: 'civil-practice-formwork-removal-timing', docGroup: 'guide', h2Count: 6 }, { enabled: ['rail-first'], preview: null }));
});

test('操作のリンクの全画面広告の除外は、既定では付けない。有効にすると公式の属性になる', async () => {
  const { operationLinkProps } = await loadTsModule('src/config/adsense.ts');
  assert.deepEqual(operationLinkProps(), {});
  assert.deepEqual(operationLinkProps(true), { 'data-google-vignette': 'false' });
});
