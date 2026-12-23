// 購入前の読者が辿れる note 内リンクの判定（note-reader-links.mjs）。原稿・行き先は合成データ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { backPath, loadNoteDirectory, reconcilePending, ANY_QUALIFICATION } from '../scripts/lib/note-reader-links.mjs';

const url = (id, kind = 'n') => `https://note.com/dobokunote/${kind}/${id}`;
const OWN = 'n0000aa';
const MOKUJI = 'n1111bb';
const PRODUCT = 'm2222cc';
const OTHER_EXAM = 'n3333dd';
const COMMON = 'n4444ee';
const DRAFT = 'n5555ff';
const targets = new Map([
  [OWN, ['q1']], [MOKUJI, ['q1']], [PRODUCT, ['q1', 'q2']], [OTHER_EXAM, ['q9']], [COMMON, ANY_QUALIFICATION],
]);
const article = (free, { paid = '有料の本文', front = '', eol = '\n' } = {}) => [
  '---', 'notePricing: paid', 'noteStatus: published', `noteId: "${OWN}"`, `noteUrl: "${url(OWN)}"`, 'paidBoundary: "模範答案"',
  ...(front ? [front] : []), '---', '', '# 題名', '', free, '', '## 模範答案', '', paid, '',
].join(eol);
const judge = (raw, require = null) => backPath(raw, { sourceQuals: ['q1'], targets, require });

const REJECTED = {
  '管理欄の自分の URL だけ': article('本文だけ。'),
  '管理欄の別の欄だけ': article('本文だけ。', { front: `mokujiUrl: "${url(MOKUJI)}"` }),
  '自分の URL だけ': article(url(OWN)),
  'クエリ付きの自己参照': article(`[この記事](${url(OWN)}?utm_source=note)`),
  'アンカー付きの自己参照': article(`${url(OWN)}#section`),
  'コメントの中だけ': article(`<!-- ${url(MOKUJI)} -->\n\n本文 <!-- ${url(PRODUCT, 'm')} --> の続き`),
  'コードの中だけ': article(`\`\`\`\n${url(MOKUJI)}\n\`\`\`\n\n\`${url(PRODUCT, 'm')}\``),
  '有料部分の中だけ': article('本文だけ。', { paid: url(MOKUJI) }),
  '非公開の行き先': article(url(DRAFT)),
  '別の資格の行き先': article(url(OTHER_EXAM)),
  'note 以外だけ': article('[無料の演習](https://doboku-note.com/tools/kakomon-quiz)'),
  '有料境界が本文に無い': article(url(MOKUJI)).replace('## 模範答案', '## 別の見出し'),
  'frontmatter が壊れている': `---\nnoteId: [\n---\n\n${url(MOKUJI)}\n`,
};

const ACCEPTED = {
  '同じ資格のもくじの単独行': article(url(MOKUJI)),
  'Markdown リンク': article(`ほかは[もくじ](${url(MOKUJI)}?utm_source=note)から。`),
  '参照記法': article(`[もくじ][m]\n\n[m]: ${url(MOKUJI)}`),
  '別の商品': article(url(PRODUCT, 'm')),
  '共通の行き先': article(url(COMMON)),
  CRLF: article(url(MOKUJI), { eol: '\r\n' }),
  '引用の中のリンク': article(`> [マガジン](${url(PRODUCT, 'm')})`),
};

test('戻り先に数えないもの', () => {
  for (const [name, raw] of Object.entries(REJECTED)) assert.equal(judge(raw).ok, false, name);
});

test('戻り先に数えるもの', () => {
  for (const [name, raw] of Object.entries(ACCEPTED)) assert.equal(judge(raw).ok, true, `${name}: ${judge(raw).reason}`);
});

test('もくじのある資格は、別の商品だけでは足りない', () => {
  assert.equal(judge(article(url(PRODUCT, 'm')), MOKUJI).ok, false);
  assert.equal(judge(article(url(MOKUJI)), MOKUJI).ok, true);
});

test('原稿の置き場の資格が分からなければ合格にしない', () => {
  assert.equal(backPath(article(url(MOKUJI)), { sourceQuals: null, targets }).ok, false);
});

test('実データ: 行き先の一覧は、公開した記事・商品・もくじを持ち、置き場の資格を引ける', () => {
  const dir = loadNoteDirectory();
  assert.ok(dir.products.length > 0 && dir.targets.size > dir.products.length);
  for (const exam of Object.values(dir.funnel.exams)) assert.ok(dir.targets.has(exam.L2.noteId), exam.L2.title);
  for (const folder of Object.keys(dir.funnel.noteFolders)) assert.ok(dir.qualsOfPath(`content/note/${folder}/a/article.md`), folder);
  assert.equal(dir.qualsOfPath('content/note/未登録/article.md'), null);
});

test('承認待ちの一覧は、新しい不合格と、直ったのに残る行と、欠けた行を分けて返す', () => {
  const row = (noteId) => ({ noteId, reason: '理由', condition: '条件' });
  const r = reconcilePending([{ id: 'n1' }, { id: 'n2' }], [row('n1'), row('n9'), row('n1'), { noteId: 'n2' }]);
  assert.deepEqual([r.waiting.map((f) => f.id), r.fresh.map((f) => f.id), r.stale, r.invalid.length], [['n1'], ['n2'], ['n9'], 2]);
});

test('承認待ちの一覧は 9 本以下で、どの行も理由と確認の条件を持つ（増やさない）', () => {
  const { pending } = JSON.parse(readFileSync(new URL('../.claude/config/note-paid-cta-pending.json', import.meta.url), 'utf8'));
  assert.ok(pending.length <= 9, `${pending.length} 本`);
  assert.deepEqual(reconcilePending(pending.map((p) => ({ id: p.noteId })), pending).invalid, []);
});
