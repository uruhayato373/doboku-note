import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { execPath } from 'node:process';
import { auditExamLinks, examClauseLinks, repositoryExamLinks, repositorySource } from '../scripts/checks/check-standards-links.mjs';
import { examQuestionAnchor, insertExamLinks, standardArticleItems } from '../src/lib/standards-exam-links.mjs';

// 「この条文を使う過去問」: 条の項 → 設問の対応。誤ったリンクも空の枠も出さず、改定で根拠が変わったら止める。

const CHAPTER = [
  '## 第4節 ダムコンクリート工', '',
  '### 9-1-4-9 コンクリートの打込み', '',
  '#### 6. 打ち上がり速度等', '', '高低差は、上下流方向で4リフト以内とする。', '',
  '<StandardsInlineBanner slot="x" />', '',
  '#### 7. 打込み厚さ', '', '一層の厚さ', '',
  '### 9-1-4-10 締固め', '', '#### 6. 別の条の第6項', '', '本文',
].join('\n');
const MDX = (published = true) => [
  '---', `published: ${published}`, '---', '',
  '## 問題 No.33', '', '2. 問題文の選択肢', '', '<details>', '',
  '2. 記述のとおり。（[国土交通省版](/standards/mlit/common/9-1#9-1-4-9)）', '', '</details>', '',
  '## 問題 No.34', '', '1. 別の設問',
].join('\n');
const ENTRY = { article: '9-1-4-9', item: 6, doc: 'exam-a', question: 33, choice: 2, topic: 'リフト差', evidence: '上下流方向で4リフト' };
const run = ({ entries = [ENTRY], held = [], chapter = CHAPTER, mdx = MDX() } = {}) => auditExamLinks({
  ledger: { document: 'mlit/common', entries, held },
  docs: new Map([['exam-a', mdx]]),
  source: { manifest: () => ({ chapters: [{ chapterId: '9-1' }] }), chapterMarkdown: () => chapter },
}).problems;
const stops = (options, pattern) => assert.match(run(options).join('\n'), pattern);

test('項の本文の直後（広告枠より前）に 1 回だけ差し込み、同じ番号の別の条には置かない', () => {
  const out = insertExamLinks(CHAPTER, new Set(['9-1-4-9/6']));
  assert.equal(out.split('<StandardExamLinks').length, 2);
  assert.match(out, /4リフト以内とする。\n\n<StandardExamLinks number="9-1-4-9" item="6" \/>\n+<StandardsInlineBanner/u);
  assert.equal(out.replace(/<StandardExamLinks[^>]*\/>/u, '').replace(/\n+/gu, '\n'), CHAPTER.replace(/\n+/gu, '\n'));
});

test('対応が無い章・存在しない項には何も足さない', () => {
  assert.equal(insertExamLinks(CHAPTER, new Set()), CHAPTER);
  assert.equal(insertExamLinks(CHAPTER, new Set(['9-1-4-9/99', '1-1-1-1/1'])), CHAPTER);
});

test('コードブロックの中の見出しは項とみなさない', () => {
  const items = standardArticleItems(['### 1-1-1-1 適用', '```', '#### 1. 偽', '```', '#### 2. 本物', '本文'].join('\n'));
  assert.deepEqual(items.map(({ article, item }) => [article, item]), [['1-1-1-1', 2]]);
});

test('変更なしは通し、設問・選択肢・条を読み取る', () => {
  assert.deepEqual(run(), []);
  assert.deepEqual(examClauseLinks(MDX(), 'mlit/common'), [{ question: 33, choice: 2, article: '9-1-4-9' }]);
  assert.equal(examQuestionAnchor(33), '問題-no33');
});

test('改定で内容が変わった項・番号が変わった項・削除された条を分けて止める', () => {
  stops({ chapter: CHAPTER.replace('4リフト', '5リフト') }, /根拠の文言/u);
  stops({ chapter: CHAPTER.replace('#### 6. 打ち上がり', '#### 5. 打ち上がり') }, /第6項が無い/u);
  stops({ chapter: CHAPTER.replace('### 9-1-4-9', '### 9-1-4-11') }, /第6項が無い/u);
});

test('存在しない設問・非公開・戻るリンクの無い選択肢・台帳の漏れを止める', () => {
  stops({ entries: [{ ...ENTRY, question: 99 }] }, /設問の見出しが無い/u);
  stops({ entries: [{ ...ENTRY, doc: 'nope' }] }, /記事が無い/u);
  stops({ mdx: MDX(false) }, /公開中でない/u);
  stops({ entries: [{ ...ENTRY, choice: 1 }] }, /戻るリンクが無い/u);
  stops({ entries: [] }, /台帳に無い/u);
  stops({ entries: [ENTRY, ENTRY] }, /2 回ある/u);
  stops({ entries: [], held: [{ ...ENTRY, reason: '' }] }, /理由（reason）が空/u);
  assert.deepEqual(run({ entries: [], held: [{ ...ENTRY, reason: '版が違う' }] }), []);
});

test('リポジトリの実データ: 台帳の全組が過去問と条の本文に一致する（検査ゼロを PASS にしない）', () => {
  const r = auditExamLinks({ ...repositoryExamLinks(), source: repositorySource() });
  assert.ok(r.checked > 0 && r.examLinks === r.checked + r.held, `台帳 ${r.checked}・保留 ${r.held}・リンク ${r.examLinks}`);
  assert.deepEqual(r.problems, []);
});

test('ページの差し込み: 国交省版にだけ全組を出し、行き先は公開 URL と設問のアンカー', () => {
  const script = `
    import { readFileSync } from 'node:fs';
    import { getStandardChapters, getStandardChapterSection, readStandardChapterMarkdown } from './src/lib/standards-articles.ts';
    import { getStandardExamLinks, withExamLinks } from './src/lib/standards-exam-links-resolver.ts';
    const ledger = JSON.parse(readFileSync('config/standards-exam-links.json', 'utf8'));
    const common = { agencyId: 'mlit', documentId: 'common' };
    let inserted = 0, sectionPages = 0;
    for (const chapter of getStandardChapters('mlit', 'common')) {
      // 節ページに分けた章は、実際に表示する節の本文（見出しが 1 段上がる）で確かめる
      const pages = chapter.splitBySection
        ? chapter.sections.map((s) => getStandardChapterSection('mlit', 'common', chapter.chapterId, s.number).markdown)
        : [readStandardChapterMarkdown('mlit', 'common', chapter)];
      for (const md of pages) {
        const count = withExamLinks(md, common).split('<StandardExamLinks ').length - 1;
        inserted += count;
        if (count && chapter.splitBySection) sectionPages += 1;
        if (withExamLinks(md, { agencyId: 'kinki', documentId: 'common' }) !== md) throw new Error('対象外の文書に差し込んだ');
      }
    }
    const items = new Set(ledger.entries.map((e) => e.article + '/' + e.item));
    const links = [...items].flatMap((key) => { const [a, i] = key.split('/'); return getStandardExamLinks(a, Number(i)); });
    process.stdout.write(JSON.stringify({ inserted, sectionPages, items: items.size, entries: ledger.entries.length, hrefs: links.map((l) => l.href), none: getStandardExamLinks('1-1-1-1', 1) }));
  `;
  const r = JSON.parse(execFileSync(execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', script], { encoding: 'utf8' }));
  assert.ok(r.items > 0);
  assert.equal(r.inserted, r.items);
  assert.ok(r.sectionPages > 0, '節ページの表示形式を検査している');
  assert.equal(r.hrefs.length, r.entries, '全組にリンクがある');
  for (const href of r.hrefs) assert.match(href, /^\/exam\/civil-construction-[12]\/primary\/[hr]\d\d(?:-(?:[ab]|zenki|kouki))?#問題-no\d+$/u);
  assert.deepEqual(r.none, []);
});
