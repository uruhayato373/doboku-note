import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { execPath } from 'node:process';
import { linkClauseReferences, referenceHint } from '../src/lib/standards-clause-links.mjs';

// 基準書の本文の条文の参照（第1編1-1-1-22 など）を、その条・節・章へのリンクにする（2026-12-03）。
// 原文の文字は変えず、見出し・コード・既存のリンク・HTML の行・自分自身の条・解決できない参照は触らない。

const fake = (ref, hint) => (ref.number === '9-9-9-9' ? null : `/x/${ref.kind}/${ref.number}${hint ? `?${hint}` : ''}`);
const strip = (s) => s.replace(/<StandardClauseLink href="[^"]*">([^<]*)<\/StandardClauseLink>/g, '$1');

test('条・節・章の 3 つの形をリンクにし、原文の文字は変えない', () => {
  const md = '配合は第1編1-3-3-3配合の規定、第3編第2章第10節仮設工、第1編第2章土工による。';
  const out = linkClauseReferences(md, fake);
  assert.equal(out.linked, 3);
  assert.match(out.markdown, /<StandardClauseLink href="\/x\/article\/1-3-3-3">第1編1-3-3-3<\/StandardClauseLink>/);
  assert.match(out.markdown, /href="\/x\/section\/3-2-10">第3編第2章第10節</);
  assert.match(out.markdown, /href="\/x\/chapter\/1-2">第1編第2章</);
  assert.equal(strip(out.markdown), md);
});

test('見出し・コード・既存のリンク・HTML の行・図番号・自分自身の条・食い違う編は触らない', () => {
  const md = [
    '#### 1-3-5-3 配合',
    '自分の 1-3-5-3 と 図3-2-2-1 と 第3編1-2-3-4 は触らない。',
    '`第1編1-1-1-1` [第1編1-1-1-1](/a)',
    '```', '第1編1-1-1-1', '```',
    '<pre>第1編1-1-1-1</pre>',
    '<!-- 第1編1-1-1-1 -->',
  ].join('\n');
  const out = linkClauseReferences(md, fake);
  assert.equal(out.linked, 0);
  assert.equal(out.markdown, md);
});

test('解決できない参照は文字のまま残し、数を返す', () => {
  const out = linkClauseReferences('第9編9-9-9-9の規定', fake);
  assert.equal(out.markdown, '第9編9-9-9-9の規定');
  assert.equal(out.unresolved, 1);
});

test('直前の「共仕」「特仕」で参照先の文書を決める', () => {
  assert.equal(referenceHint('施工は、「共仕」'), 'common');
  assert.equal(referenceHint('舗装は「特仕」'), 'special');
  assert.equal(referenceHint('共通仕様書'), 'common');
  assert.equal(referenceHint('本章の'), null);
});

test('全文書: 置いたリンクはすべて実在の章・節ページの見出しを指し、本文の文字は変わらない', (t) => {
  const script = `
    import { getStandardDocuments } from './src/lib/standards.ts';
    import { getStandardChapters, isStandardChapterMerged, readStandardChapterMarkdown, standardChapterPath } from './src/lib/standards-articles.ts';
    import { standardSectionPath } from './src/lib/standards-section-split.mjs';
    import { generateHeadingId } from './src/lib/heading-id.mjs';
    import { linkStandardClauses } from './src/lib/standards-clause-resolver.ts';
    const targets = new Map();
    const add = (path, id) => { if (!targets.has(path)) targets.set(path, new Set()); if (id) targets.get(path).add(id); };
    const docs = getStandardDocuments().filter(d => !isStandardChapterMerged(d.agencyId, d.documentId));
    for (const d of getStandardDocuments()) for (const c of getStandardChapters(d.agencyId, d.documentId)) {
      const chapterPath = standardChapterPath(d, c);
      add(chapterPath);
      for (const s of c.sections) {
        const page = c.splitBySection ? chapterPath + '/sections/' + s.number : chapterPath;
        add(page, c.splitBySection ? null : generateHeadingId(s.headingText));
        if (c.splitBySection) add(standardSectionPath(d, c, s.number));
        for (const a of s.articles) add(page, generateHeadingId(a.headingText));
      }
    }
    let chapters = 0, links = 0; const broken = [], changed = [];
    const re = /<StandardClauseLink href="([^"]*)">([^<]*)<\\/StandardClauseLink>/g;
    for (const d of docs) for (const c of getStandardChapters(d.agencyId, d.documentId)) {
      const md = readStandardChapterMarkdown(d.agencyId, d.documentId, c);
      const out = linkStandardClauses(d, md);
      chapters += 1;
      if (out.replace(re, '$2') !== md) changed.push(d.agencyId + '/' + d.documentId + '/' + c.chapterId);
      for (const m of out.matchAll(re)) {
        links += 1;
        const [path, hash] = m[1].split('#');
        const ids = targets.get(path);
        if (!ids || (hash && !ids.has(hash))) broken.push(m[1]);
      }
    }
    process.stdout.write(JSON.stringify({ documents: docs.length, chapters, links, broken: broken.slice(0, 10), brokenCount: broken.length, changed: changed.slice(0, 10) }));
  `;
  const r = JSON.parse(execFileSync(execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', script], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  t.diagnostic(`${r.documents} 文書・${r.chapters} 章を検査 / リンク ${r.links} 件・行き先の欠け ${r.brokenCount} 件`);
  assert.ok(r.chapters > 0 && r.links > 0, '検査 0 件（検査が成立しない）');
  assert.deepEqual(r.changed, [], '本文の文字が変わった章');
  assert.equal(r.brokenCount, 0, `行き先の見出しが無いリンク: ${r.broken.join(', ')}`);
});
