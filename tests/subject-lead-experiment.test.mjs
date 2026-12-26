// tests/subject-lead-experiment.test.mjs — DN-1437（道路・土質の冒頭案内）。全員に案内を出し、別科目が混ざらないことを固定する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import vm from 'node:vm';
import { SUBJECT_LEAD_ENABLED, SUBJECT_LEAD_KEY, assignSubjectLeadArm, isSameSubjectProduct, parseSubjectLeadLabel, subjectLeadLabel, subjectLeadScript, subjectLeadTargets, subjectOfLeadPage } from '../src/lib/subject-lead-experiment.mjs';
import { judgeSubjectLead, summarizeSubjectLead } from '../scripts/lib/subject-lead-report.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

test('全員に案内を出し、端末に何も保存しない。無効にすれば処理も部品も消える', () => {
  assert.equal(SUBJECT_LEAD_ENABLED, true);
  const attrs = {};
  vm.runInNewContext(subjectLeadScript(), { document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } } });
  assert.deepEqual(attrs, { 'data-subject-lead': 'lead' });
  assert.equal(subjectLeadScript(false), '');
  const [off, on, other] = JSON.parse(execFileSync(globalThis.process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; import L from './src/components/docs/SubjectLead.tsx';
    globalThis.React = React; const r = (p) => renderToStaticMarkup(React.createElement(L, p));
    globalThis.process.stdout.write(JSON.stringify([r({slug:'pe-construction-r08-road',enabled:false}), r({slug:'pe-construction-r08-road'}), r({slug:'pe-construction-r08-river-coast'})]));`], { cwd: ROOT, encoding: 'utf8' }));
  assert.equal(off, '');
  assert.equal(other, '');
  assert.match(on, /data-subject-lead-page="road"/);
  assert.match(on, /past-exams\/r07-road/);
  assert.match(on, /道路の答案例/);
});

test('半々に割り当てて固定し、保存できなくても案が決まる。描画前の処理も同じ判定をする', () => {
  assert.equal(assignSubjectLeadArm(memory({ [SUBJECT_LEAD_KEY]: 'lead' }), () => 0), 'lead');
  assert.equal(assignSubjectLeadArm(memory(), () => 0.49), 'control');
  assert.equal(assignSubjectLeadArm({ getItem() { throw new Error(); }, setItem() { throw new Error(); } }, () => 0.5), 'lead');
  for (const [stored, random, want] of [['control', 0.9, 'control'], [null, 0.49, 'control'], [null, 0.5, 'lead']]) {
    const attrs = {};
    vm.runInNewContext(subjectLeadScript(true, null), { localStorage: memory(stored ? { [SUBJECT_LEAD_KEY]: stored } : {}), Math: { random: () => random }, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } } });
    assert.equal(attrs['data-subject-lead'], want);
  }
});

test('対象は道路と土質だけ。案内先は同じ科目の別年度で、記事が実在する', () => {
  for (const slug of ['pe-construction-r08-road', 'pe-construction-r07-geotechnical-ii-1-3', 'pe-construction-road-exam-themes', 'pe-construction-soil-foundation-ronbun-keyword']) {
    const t = subjectLeadTargets(slug);
    assert.notEqual(t.pastExamSlug, slug);
    assert.ok(existsSync(join(ROOT, 'content/site/pe-construction', t.pastExamSlug.replace('pe-construction-', ''), 'article.mdx')), t.pastExamSlug);
  }
  for (const slug of ['pe-construction-r08-required', 'pe-construction-r08-river-coast', 'pe-construction-secondary-study-method', 'civil-construction-1-road']) assert.equal(subjectOfLeadPage(slug), null, slug);
  assert.equal(isSameSubjectProduct('road', 'pe-construction-road-pack'), true);
  assert.equal(isSameSubjectProduct('road', 'pe-construction-geotechnical-pack'), false);
  assert.equal(isSameSubjectProduct('road', 'pe-construction-required-magazine'), false);
});

test('集計と判定: ラベルは往復し、件数・期間・割当・次問の落ち込みのどれかが欠ければ保留', () => {
  assert.deepEqual(parseSubjectLeadLabel(subjectLeadLabel('lead', 'road', 'page')), { arm: 'lead', subject: 'road', what: 'page' });
  assert.equal(parseSubjectLeadLabel('DN-1437|lead|river|page'), null);
  const rows = (lead, control) => [['lead', lead], ['control', control]].flatMap(([arm, [v, p, n]]) => [
    { label: subjectLeadLabel(arm, 'road', 'page'), eventName: 'subject_lead_view', eventCount: v },
    { label: subjectLeadLabel(arm, 'road', 'x'), eventName: 'subject_lead_product_click', eventCount: p },
    { label: subjectLeadLabel(arm, 'road', 'nav'), eventName: 'subject_lead_nav_click', eventCount: n }]);
  const judge = (l, c, days = 28) => judgeSubjectLead(summarizeSubjectLead(rows(l, c)), days);
  assert.equal(judge([1000, 36, 91], [1000, 30, 100]).verdict, 'expand-after-revenue-check');
  assert.equal(judge([1000, 35, 100], [1000, 30, 100]).verdict, 'hold');
  assert.equal(judge([1000, 36, 90], [1000, 30, 100]).verdict, 'hold');
  assert.equal(judge([1000, 36, 100], [1000, 29, 100]).verdict, 'hold');
  assert.equal(judge([1000, 36, 100], [1000, 30, 100], 27).verdict, 'hold');
  assert.equal(judge([1000, 36, 100], [1300, 39, 130]).verdict, 'hold');
  assert.equal(judgeSubjectLead(summarizeSubjectLead([]), 28).verdict, 'hold');
});
