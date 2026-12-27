// 学習の入口の全件検査（DN-1563 A2）が、欠け・重複・別資格への誤配線・公開停止・0 件を見つけること。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const run = (code) => JSON.parse(execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', `
  import * as m from './src/lib/learning-entry-audit.ts';
  import * as local from './src/lib/local-post-reader.ts';
  import * as ms from './src/lib/material-samples.ts';
  import goals from './src/config/study-goals.json' with { type: 'json' };
  const lib = m.default ?? m, posts = local.default ?? local, { materialSample } = ms.default ?? ms;
  const files = new Map(posts.findLocalMdxFiles().map((f) => [f.slug, f.relativePath]));
  const docs = lib.loadDocMetas(process.cwd());
  const body = (slug) => (files.has(slug) ? posts.readLocalPost(files.get(slug)) : null);
  const ng = (input) => lib.auditLearningEntry({ docs, body, ...input }).filter((r) => r.state === 'ng').map((r) => r.unit + ' ' + r.id + ' ' + r.detail);
  ${code}`], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

test('正常な全件は直すものが 0 で、わざと壊した 1 件ずつは必ず見つかる', () => {
  const got = run(`
    const g = structuredClone(goals.goals); delete g['civil-construction-1'].review;
    const g2 = structuredClone(goals.goals); g2['civil-construction-1'].first.href = '/exam/civil-construction-1/guide/no-such-page';
    const g3 = structuredClone(goals.goals); g3['civil-construction-1'].past.href = '/exam/no-such-exam';
    const both = structuredClone(goals.na); both['civil-construction-1'] = { first: '理由' };
    const stopped = docs.map((d) => (d.slug === 'pe-construction-koutou-shiken' ? { ...d, published: false } : d));
    const rows = lib.auditLearningEntry({ docs, body });
    process.stdout.write(JSON.stringify({
      clean: ng({}), total: rows.length, units: Object.fromEntries(['goal','url','next','thumbnail','resume','material','sample'].map((u) => [u, rows.filter((r) => r.unit === u && r.state === 'ok').length])),
      goalMissing: ng({ goals: g }), goalDead: ng({ goals: g2 }), goalWrongExam: ng({ goals: g3 }), goalBoth: ng({ goalsNa: both }),
      duplicate: ng({ docs: [...docs, { ...docs.find((d) => d.slug === 'civil-construction-1-primary-r08-a') }] }),
      stopped: ng({ docs: stopped }),
      noSample: ng({ sampleOf: (id) => (id === 'tankan-oral-complete' ? null : materialSample(id)) }),
      deadHash: ng({ sampleOf: (id) => { const s = materialSample(id); return id === 'gyosei-kijutsu-12' ? { ...s, hash: 'なし' } : s; } }),
      lostPractice: ng({ body: (slug) => (body(slug) ?? '').replaceAll('<PracticeSample id="pe-oral"', '') || null }),
      lostHeading: ng({ body: (slug) => (body(slug) ?? '').replaceAll(/^## 問題/gm, '## 設問') || null }),
    }));`);
  assert.deepEqual(got.clean, []);
  for (const [unit, n] of Object.entries(got.units)) assert.ok(n > 50, `${unit} の実検査が少ない: ${n}`);
  assert.match(got.goalMissing.join('\n'), /goal civil-construction-1:review 入口も「無い理由」も無い/);
  assert.match(got.goalDead.join('\n'), /goal civil-construction-1:first 行き先が無い/);
  assert.match(got.goalBoth.join('\n'), /goal civil-construction-1:first 入口と「無い理由」の両方がある/);
  assert.match(got.duplicate.join('\n'), /url civil-construction-1-primary-r08-a URL が .* と同じ/);
  assert.match(got.stopped.join('\n'), /sample pe-construction-oral-guide 見本の記事が公開されていない/);
  assert.match(got.noSample.join('\n'), /sample tankan-oral-complete 無料の見本の割当てが無い/);
  assert.match(got.deadHash.join('\n'), /sample gyosei-kijutsu-12 見出しが無い/);
  assert.ok(got.lostHeading.filter((r) => /^next civil-construction-1-.* 見出しが無い/.test(r)).length > 20, got.lostHeading.slice(0, 3).join('\n'));
  assert.match(got.goalWrongExam.join('\n'), /goal civil-construction-1:past 行き先が無い/);
  assert.match(got.lostPractice.join('\n'), /sample pe-construction-oral-guide 記事に練習が無い/);
});

test('/links の開閉一覧: 同じ資格の中で見本の名前が重ならず、行き先は無料のサイト内だけ', () => {
  const got = run(`
    const lc = await import('./src/lib/learning-catalog.ts');
    const { sampleGroups } = ms.default ?? ms;
    process.stdout.write(JSON.stringify((lc.default ?? lc).buildLearningCatalog().map((e) => ({ id: e.id, n: e.materials.length + e.support.length, groups: sampleGroups([...e.materials, ...e.support]) }))));`);
  assert.ok(got.length >= 18);
  for (const exam of got) {
    assert.equal(new Set(exam.groups.map((g) => g.label)).size, exam.groups.length, `${exam.id}: 同じ名前の見本がある`);
    assert.equal(exam.groups.reduce((n, g) => n + g.products.length, 0), exam.n, `${exam.id}: 見本の無い教材がある`);
    for (const g of exam.groups) assert.match(g.href, /^\/exam\//, exam.id);
  }
});
