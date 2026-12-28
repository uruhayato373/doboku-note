import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectSnsLinks, publicationState } from '../scripts/lib/sns-landing-links.mjs';
import { hasStaticToolNoteCta, judgeArticleCards, TOOLS_WITHOUT_NOTE_CTA } from '../scripts/lib/sns-landing-cta.mjs';

const pop = `import Promo from '@/components/ui/NoteImageCta/NoteImageCta';
export default function Page() { return <Promo href={url} trackLabel={label} placement="tool-footer" />; }`;

test('SNSの着地ページは完成画像CTAと従来の静的noteリンクを認識する', () => {
  assert.equal(hasStaticToolNoteCta(pop), true);
  assert.equal(hasStaticToolNoteCta('export default function Page(){ return <a href="https://note.com/a" data-cta="note">教材</a>; }'), true);
});

test('コメント・別部品・計測欠落・client-onlyは静的note導線に数えない', () => {
  assert.equal(hasStaticToolNoteCta('/* <a data-cta="note"> */ export default function Page(){ return <div/>; }'), false);
  assert.equal(hasStaticToolNoteCta(pop.replace('@/components/ui/NoteImageCta/NoteImageCta', '@/other')), false);
  assert.equal(hasStaticToolNoteCta(pop.replace('trackLabel={label}', '')), false);
  assert.equal(hasStaticToolNoteCta(`'use client';\n${pop}`), false);
});

test('過去問演習の商品カード部品（QuizNoteProducts）も、商品と面を渡していれば静的note導線に数える', () => {
  const quiz = `import QuizNoteProducts from "./QuizNoteProducts";
export default function Page() { return <QuizNoteProducts products={NOTE_PRODUCTS} placement="tools-kakomon-quiz" />; }`;
  assert.equal(hasStaticToolNoteCta(quiz), true);
  assert.equal(hasStaticToolNoteCta(quiz.replace(' placement="tools-kakomon-quiz"', '')), false);
  assert.equal(hasStaticToolNoteCta(quiz.replace('./QuizNoteProducts', './OtherProducts')), false);
});

test('実際の3ツールにはSSR用の共通note導線がある', () => {
  for (const file of ['src/app/tools/kakomon-quiz/page.tsx', 'src/app/tools/kakomon-quiz/pe-first-stage/page.tsx', 'src/app/tools/keiken-charcount/page.tsx']) {
    assert.equal(hasStaticToolNoteCta(readFileSync(file, 'utf8')), true, file);
  }
});

test('note 導線を置かないツールは理由つきの2ページだけで、業務内容ワークは静的導線を持つ', () => {
  assert.deepEqual([...TOOLS_WITHOUT_NOTE_CTA.keys()], ['/tools/study-plan', '/tools/trench-legal-check']);
  assert.ok([...TOOLS_WITHOUT_NOTE_CTA.values()].every(Boolean));
  assert.equal(hasStaticToolNoteCta(readFileSync('src/app/tools/gyoumu-worksheet/page.tsx', 'utf8')), true);
});

const pad = '本文。'.repeat(200);
const card = '<MagazineCard id="a" utmContent="x" />';
const guide = (link = '') => `導入\n\n## 答え\n\n${pad}\n\n${link}\n\n## 途中\n\n${pad}${pad}\n\n## 選択肢\n\n### 教材\n\n${card}\n`;

test('前半のカード、またはカードの節へのページ内リンクがあれば着ける', () => {
  assert.equal(judgeArticleCards(`${card}\n\n## 答え\n${pad}`).ok, true);
  assert.equal(judgeArticleCards(guide('[教材](#選択肢)')).ok, true, '上位の見出しでも、下位の節にカードがあればよい');
  assert.equal(judgeArticleCards(guide('[教材](#教材)')).ok, true);
});

test('リンクなし・別の節へのリンク・存在しない見出し・後半のリンク・コメント内のリンクは着けない', () => {
  assert.equal(judgeArticleCards(guide()).ok, false);
  assert.equal(judgeArticleCards(guide('[途中](#途中)')).ok, false);
  assert.equal(judgeArticleCards(guide('[教材](#無い見出し)')).ok, false);
  assert.equal(judgeArticleCards(guide('{/* [教材](#選択肢) */}')).ok, false);
  assert.equal(judgeArticleCards(guide().replace('## 選択肢', '[教材](#選択肢)\n\n## 選択肢')).ok, false);
});

test('公開していない商品はカードに数えない', () => {
  assert.equal(judgeArticleCards(guide('[教材](#選択肢)'), { isLive: () => false }).ok, false);
});

test('過去問は全設問の後ろのカードを認め、設問の間のカードと過去問以外には認めない', () => {
  const q = (n, i) => `## 問題 No.${i + 1}\n\n${pad}\n\n`;
  const exam = Array.from({ length: 6 }, q).join('');
  assert.equal(judgeArticleCards(exam + card, { isPastExam: true }).ok, true);
  assert.equal(judgeArticleCards((exam + card).replace(/問題 No\./g, 'Ⅰ-1-'), { isPastExam: true }).ok, true);
  assert.equal(judgeArticleCards(exam + card).ok, false);
  assert.equal(judgeArticleCards(`${exam}${card}\n\n## 問題 No.7\n\n${pad}`, { isPastExam: true }).ok, false);
  assert.equal(judgeArticleCards(guide(), { isPastExam: true }).ok, false, '設問が無いページは過去問の例外にしない');
});

test('同じ実体のファイルは 1 回だけ数え、投稿の状態ごとに分ける', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sns-links-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const url = (p) => `https://doboku-note.com${p}`;
  mkdirSync(join(dir, 'x/campaigns'), { recursive: true });
  writeFileSync(join(dir, 'x/campaigns/a.json'), JSON.stringify({ posts: [{ date: '2026-12-01', time: '07:00', target: url('/a') }, { date: '2027-12-01', time: '07:00', target: url('/b') }] }));
  symlinkSync(join(dir, 'x/campaigns'), join(dir, 'campaigns-link'), 'dir');
  mkdirSync(join(dir, 'video-packs/e/s'), { recursive: true });
  writeFileSync(join(dir, 'video-packs/e/s/youtube.json'), JSON.stringify({ longform: { description: url('/c') }, shorts: [{ key: 'k', description: url('/d') }] }));
  const publications = [{ id: 'e/s/youtube.longform', status: 'published', channel: 'youtube' }, { id: 'e/s/youtube.short.k', status: 'stopped', channel: 'youtube' }];
  const r = collectSnsLinks(dir, { publications, now: Date.parse('2026-12-26T00:00:00+09:00') });
  assert.deepEqual(r.links.map((l) => [l.path, l.state]).sort(), [['/a', '過去の予約'], ['/b', '予約（未公開）'], ['/c', '公開中'], ['/d', '非公開・停止']]);
});

test('台帳の状態の区分: 予約の時刻が過ぎたもの・非公開の公開済みを分ける', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  assert.equal(publicationState({ status: 'scheduled', publishAt: '2026-12-25T00:00:00Z' }, now), '過去の予約');
  assert.equal(publicationState({ status: 'published', platform: { privacy: 'private' } }, now), '非公開・停止');
  assert.equal(publicationState({ status: 'qa_passed' }, now), '下書き');
});
