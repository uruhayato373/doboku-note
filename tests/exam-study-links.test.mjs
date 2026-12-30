import { readFileSync } from 'node:fs';
import { collectPublishedDocs } from '../scripts/lib/published-docs.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStudyLinks, studyRefs } from '../src/lib/exam-study-links.mjs';
import { generateHeadingId } from '../src/lib/heading-id.mjs';

const link = (label, exam, n) => `[${label}](/exam/administrative-scrivener/primary/${exam}#問題${n})`;

test('studyRefs collects links per H2 and ignores the rest', () => {
  const md = [
    link('令和7年 問1', 'r07-kiso', 1),
    '## 行政手続法',
    `${link('令和7年 問11', 'r07-houreitou', 11)} / ${link('令和6年 問3', 'r06-tashi-kijutsu', 3)}`,
    '[外部](https://example.com/exam/administrative-scrivener/primary/r07-kiso#問題2)',
    '[他資格](/exam/social-insurance/primary/r07-kiso#問題5)',
    '### 小見出し',
    '## 民法',
    link('令和7年 問30', 'r07-kiso', 30),
  ].join('\r\n');
  const h = '行政手続法';
  assert.deepEqual(studyRefs(md), [
    { exam: 'r07-houreitou', number: 11, heading: h, anchor: generateHeadingId(h) },
    { exam: 'r06-tashi-kijutsu', number: 3, heading: h, anchor: generateHeadingId(h) },
    { exam: 'r07-kiso', number: 30, heading: '民法', anchor: generateHeadingId('民法') },
  ]);
});

const href = '/exam/administrative-scrivener/textbook/example#節';
const text = '[復習「節」](' + href + ')';
const doc = (eol, extra = []) =>
  ['## 問題1', '<details>', '解説1', '</details>', '', '## 問題11', '<details>', '解説11', ...extra, '</details>', '', '## 問題12', '解説なし'].join(eol);

test('adds one link before </details> of the matching question only', () => {
  const refs = [{ number: 11, heading: '節', href }, { number: 11, heading: '節', href }];
  assert.equal(addStudyLinks(doc('\n'), refs), doc('\n', ['', text, '']));
});

test('handles CRLF', () => {
  const refs = [{ number: 11, heading: '節', href }];
  assert.equal(addStudyLinks(doc('\r\n'), refs), doc('\r\n', ['', text, '']));
});

test('does not confuse question 1 with 11', () => {
  const out = addStudyLinks(doc('\n'), [{ number: 1, heading: '節', href }]);
  assert.equal(out, doc('\n').replace('解説1\n</details>', `解説1\n\n${text}\n\n</details>`));
});

test('skips questions without </details>, empty refs, and existing links', () => {
  const md = doc('\n');
  assert.equal(addStudyLinks(md, [{ number: 12, heading: '節', href }]), md);
  assert.equal(addStudyLinks(md, []), md);
  const done = doc('\n', ['', text, '']);
  assert.equal(addStudyLinks(done, [{ number: 11, heading: '節', href }]), done);
});

test('rejects unsafe hrefs and escapes MDX in headings', () => {
  const bad = [
    'https://evil.example/x',
    '//evil.example/x',
    'javascript:alert(1)',
    '/exam/administrative-scrivener/textbook/../x',
    '/exam/administrative-scrivener/textbook/a b',
  ];
  for (const h of bad) {
    const md = doc('\n');
    assert.equal(addStudyLinks(md, [{ number: 11, heading: '節', href: h }]), md);
  }
  const out = addStudyLinks(doc('\n'), [{ number: 11, heading: '<b>{x}</b>', href }]);
  assert.ok(out.includes('「\\<b\\>\\{x\\}\\</b\\>」'));
});

test('同じ見出しと同じ問番号でも、年と節の位置を取り違えない', () => {
  const md = [
    '## 申請', link('問11', 'r06-houreitou', 11),
    '## 申請', link('問11', 'r07-houreitou', 11),
  ].join('\n');
  const refs = studyRefs(md);
  assert.deepEqual(refs.map(r => [r.exam, r.anchor]), [['r06-houreitou', '申請'], ['r07-houreitou', '申請-1']]);
});

test('複数の復習先を残し、同じURLだけを除く', () => {
  const other = { number: 11, heading: '関連論点', href: href + '題' };
  const refs = [{ number: 11, heading: '節', href }, other, other];
  const once = addStudyLinks(doc('\n'), refs);
  assert.equal(once.split('復習').length - 1, 2);
  assert.equal(addStudyLinks(once, refs), once);
});

test('行政書士のテキストと解説のある過去問の往復を、全見出しで照合する', () => {
  const category = 'administrative-scrivener';
  const root = '/exam/' + category;
  const published = collectPublishedDocs(REPO_ROOT).docs.filter(d => d.data.category === category);
  const links = new Map();
  const expected = new Set();
  for (const { slug, filePath, data } of published) {
    if (data.group !== 'textbook') continue;
    const chapter = slug.slice((category + '-textbook-').length);
    for (const ref of studyRefs(readFileSync(filePath, 'utf8'))) {
      const href = root + '/textbook/' + chapter + '#' + ref.anchor;
      const list = links.get(ref.exam) ?? [];
      list.push({ ...ref, href });
      links.set(ref.exam, list);
      expected.add(ref.exam + '#' + ref.number);
    }
  }
  const checked = new Set();
  for (const { slug, filePath, data } of published) {
    if (data.group !== 'primary') continue;
    const exam = slug.slice((category + '-primary-').length);
    const refs = links.get(exam) ?? [];
    const md = addStudyLinks(readFileSync(filePath, 'utf8'), refs);
    for (const section of md.split(/^## 問題/m).slice(1)) {
      const number = Number(section.match(/^\d+/)?.[0]);
      const key = exam + '#' + number;
      if (!section.includes('<details>')) {
        assert.ok(!expected.has(key), '非掲載の問へのリンク ' + key);
        continue;
      }
      checked.add(key);
      const targets = refs.filter(r => r.number === number);
      assert.ok(targets.length, '復習先がない ' + key);
      const answer = section.split('<details>')[1].split('</details>')[0];
      for (const { href } of targets) assert.ok(answer.includes('](' + href + ')'), key + ' → ' + href);
    }
  }
  assert.ok(checked.size > 0);
  assert.deepEqual(checked, expected);
});

test('行政書士の令和2年度3記事に全60問が順番どおり並び、公表55問にだけ解説がある', () => {
  const category = 'administrative-scrivener';
  const prefix = category + '-primary-';
  const plan = [
    { exam: 'r02-houreitou', from: 1, to: 40 },
    { exam: 'r02-tashi-kijutsu', from: 41, to: 46 },
    { exam: 'r02-kiso', from: 47, to: 60 },
  ];
  const noDetails = new Set([1, 5, 58, 59, 60]);
  const targets = new Set(plan.map(p => prefix + p.exam));
  const docs = collectPublishedDocs(REPO_ROOT).docs.filter(
    d => d.data.category === category && d.data.group === 'primary' && targets.has(d.slug)
  );
  for (const { exam, from, to } of plan) {
    const matched = docs.filter(d => d.slug === prefix + exam);
    assert.equal(matched.length, 1, exam + ' の公開記事数');
    const md = readFileSync(matched[0].filePath, 'utf8');
    const sections = md.split(/^## 問題/m).slice(1);
    const numbers = sections.map(s => Number(s.match(/^\d+/)?.[0]));
    const expected = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    assert.deepEqual(numbers, expected, exam + ' の問の順番・欠番・重複');
    sections.forEach((s, i) => {
      assert.equal(
        s.includes('<details>'),
        !noDetails.has(numbers[i]),
        exam + ' 問' + numbers[i] + ' の解説有無'
      );
    });
  }
});

test('行政書士の令和元年度3記事に全60問が順番どおり並び、公表55問にだけ解説がある', () => {
  const category = 'administrative-scrivener';
  const prefix = category + '-primary-';
  const plan = [
    { exam: 'r01-houreitou', from: 1, to: 40 },
    { exam: 'r01-tashi-kijutsu', from: 41, to: 46 },
    { exam: 'r01-kiso', from: 47, to: 60 },
  ];
  const noDetails = new Set([1, 20, 58, 59, 60]);
  const targets = new Set(plan.map(p => prefix + p.exam));
  const docs = collectPublishedDocs(REPO_ROOT).docs.filter(
    d => d.data.category === category && d.data.group === 'primary' && targets.has(d.slug)
  );
  for (const { exam, from, to } of plan) {
    const matched = docs.filter(d => d.slug === prefix + exam);
    assert.equal(matched.length, 1, exam + ' の公開記事数');
    const md = readFileSync(matched[0].filePath, 'utf8');
    const sections = md.split(/^## 問題/m).slice(1);
    const numbers = sections.map(s => Number(s.match(/^\d+/)?.[0]));
    const expected = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    assert.deepEqual(numbers, expected, exam + ' の問の順番・欠番・重複');
    sections.forEach((s, i) => {
      assert.equal(
        s.includes('<details>'),
        !noDetails.has(numbers[i]),
        exam + ' 問' + numbers[i] + ' の解説有無'
      );
    });
  }
});
