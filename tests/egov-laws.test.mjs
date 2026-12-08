import { strict as assert } from 'node:assert';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyEgovResponse, resolveMissing, egovLinksOf, linkIssues, registryIssues, amendedSince, isLawSource, referencedLawIds, plainLawTitle } from '../scripts/lib/egov-laws.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const laws = {
  '327AC1000000180': { title: '道路法', lawNum: '昭和二十七年法律第百八十号', enforced: '2026-07-23', articles: ['1', '32', '32_2'] },
};

test('egovLinksOf: 法令 ID と条のアンカーを行番号つきで拾う', () => {
  const text = '前文\n[道路法第32条の2](https://laws.e-gov.go.jp/law/327AC1000000180#Mp-At_32_2)と[道路法](https://laws.e-gov.go.jp/law/327AC1000000180)';
  assert.deepEqual(egovLinksOf(text), [
    { lawId: '327AC1000000180', article: '32_2', line: 2 },
    { lawId: '327AC1000000180', article: null, line: 2 },
  ]);
});

test('linkIssues: 写しに無い法令 ID と、無い条を止める（e-Gov の画面は無い ID でも 200 を返す）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'egov-'));
  const f = join(dir, 'a.mdx');
  writeFileSync(f, '[x](https://laws.e-gov.go.jp/law/327AC0000000180#Mp-At_18)\n[y](https://laws.e-gov.go.jp/law/327AC1000000180#Mp-At_99)\n[z](https://laws.e-gov.go.jp/law/327AC1000000180#Mp-At_32)');
  const { issues, links } = linkIssues([{ abs: f, rel: 'a.mdx' }], laws);
  assert.equal(links, 3);
  assert.equal(issues.length, 2);
  assert.match(issues[0], /327AC0000000180 が e-Gov の写しに無い/);
  assert.match(issues[1], /道路法 に条 99 が無い/);
});

test('registryIssues: 法令には e-Gov の法令 ID か、無い理由が要る', () => {
  const sources = [
    { id: 'road-act', title: '道路法', class: 'external-primary', egov: { lawId: '327AC1000000180' } },
    { id: 'river-act', title: '河川法', class: 'external-primary' },
    { id: 'work-style-reform-act', title: '働き方改革関連法', class: 'external-primary', egov: { none: '改正法の通称' } },
    { id: 'x-act', title: 'X', class: 'external-primary', egov: { lawId: '999AC0000000001' } },
    { id: 'jsce-concrete-spec-construction', title: '示方書', class: 'external-primary' },
  ];
  assert.equal(isLawSource(sources[4]), false);
  const { issues, checked } = registryIssues(sources, laws);
  assert.equal(checked, 4);
  assert.deepEqual(issues.map((x) => x.split(' ')[1]), ['river-act（河川法）:', 'x-act（X）:']);
});

test('amendedSince: 写しより後に施行された改正だけを出す（取得失敗は数えない）', () => {
  const fresh = { '327AC1000000180': { title: '道路法', enforced: '2027-04-01' }, '999AC0000000001': { error: 'x' } };
  assert.deepEqual(amendedSince(laws, fresh), [{ lawId: '327AC1000000180', title: '道路法', before: '2026-07-23', now: '2027-04-01' }]);
  assert.deepEqual(amendedSince(laws, { '327AC1000000180': { title: '道路法', enforced: '2026-07-23' } }), []);
});

test('実データ: 参考文献の台帳の法令はすべて e-Gov の法令 ID（か無い理由）を持ち、写しにある', () => {
  const sources = readDataset(REPO_ROOT, 'config.reference-sources').sources;
  const { issues, checked } = registryIssues(sources, readDataset(REPO_ROOT, 'config.egov-laws').laws);
  assert.ok(checked > 0);
  assert.deepEqual(issues, []);
});

test('referencedLawIds: --sync は法令ページの lawId・lawFamily、解説記事の explainsLaw、計画・施策の根拠法令も写しに残す', () => {
  const ids = referencedLawIds({
    docs: [
      { text: '[道路法](https://laws.e-gov.go.jp/law/327AC1000000180)', data: {} },
      { text: '本文にリンクなし', data: { lawId: '324AC0000000193', lawFamily: ['423CO0000000428', '412M50004000044'] } },
      { text: '総監の用語（大気汚染防止法）', data: { explainsLaw: '343AC0000000097' } },
    ],
    sources: [{ egov: { lawId: '339AC0000000167' } }, { egov: { none: '条例' } }],
    policies: [{ basisLaws: ['426AC0000000095'] }, {}],
  });
  assert.deepEqual(ids, ['324AC0000000193', '327AC1000000180', '339AC0000000167', '343AC0000000097', '412M50004000044', '423CO0000000428', '426AC0000000095']);
});

test('referencedLawIds: 実データで、法令ページと計画・施策の台帳が指す法令はすべて --sync の対象に入る', async () => {
  const { listSiteMdx } = await import('../scripts/lib/mdx-files.mjs');
  const { default: matter } = await import('gray-matter');
  const { readFileSync } = await import('node:fs');
  const docs = listSiteMdx({ allowMissing: true }).map((abs) => { const text = readFileSync(abs, 'utf8'); return { text, data: matter(text).data }; });
  const policies = readDataset(REPO_ROOT, 'config.policy-registry').policies;
  const ids = new Set(referencedLawIds({ docs, sources: readDataset(REPO_ROOT, 'config.reference-sources').sources, policies }));
  const pages = docs.filter((d) => d.data.lawId);
  assert.ok(pages.length > 0, '法令ページが 0 本（検査していない）');
  for (const d of pages) for (const id of [d.data.lawId, ...(d.data.lawFamily ?? [])]) assert.ok(ids.has(id), `法令ページの ${id} が --sync で消える`);
  for (const p of policies) for (const id of p.basisLaws ?? []) assert.ok(ids.has(id), `計画・施策 ${p.id} の ${id} が --sync で消える`);
});

test('法令名のルビのタグを外して親文字だけを残す（写しの法令名にタグを残さない）', () => {
  assert.equal(plainLawTitle('激<Ruby>甚<Rt>じん</Rt></Ruby>災害に対処するための特別の財政援助等に関する法律'), '激甚災害に対処するための特別の財政援助等に関する法律');
  const laws = readDataset(REPO_ROOT, 'config.egov-laws').laws;
  assert.deepEqual(Object.values(laws).filter((l) => /</.test(l.title)).map((l) => l.title), []);
});

test('classifyEgovResponse: 無い ID は 404/400 だけ。レート制限・5xx・本文なしの 200 は取得失敗で missing にしない（DN-1299）', () => {
  const ok = JSON.stringify({ law_full_text: { tag: 'Law' }, law_info: {} });
  assert.ok(classifyEgovResponse(200, ok).law);
  assert.deepEqual(classifyEgovResponse(404, JSON.stringify({ message: 'not found' })), { error: 'not found', missing: true });
  assert.equal(classifyEgovResponse(400, JSON.stringify({ message: 'bad id' })).missing, true);
  for (const [status, body] of [[429, JSON.stringify({ message: 'Too Many Requests' })], [503, '<html>maintenance</html>'], [500, JSON.stringify({ message: 'x' })], [200, JSON.stringify({ message: 'busy' })], [0, '']]) {
    const r = classifyEgovResponse(status, body);
    assert.ok(r.error, `${status} は取得失敗`);
    assert.notEqual(r.missing, true, `${status} を missing にしない`);
  }
});

test('resolveMissing: law_data が 404 でも法令の一覧に載っていれば missing にしない（DN-1299）', () => {
  const missing = { error: '指定のパラメータで取得できる法令本文ファイルは存在しません。', missing: true };
  const listed = resolveMissing(missing, 1);
  assert.equal(listed.missing, undefined);
  assert.match(listed.error, /本文ファイルがまだ無い/);
  assert.deepEqual(resolveMissing(missing, 0), missing);
  assert.deepEqual(resolveMissing(missing, null), missing);
  const ok = { law: {} };
  assert.equal(resolveMissing(ok, 0), ok);
});
