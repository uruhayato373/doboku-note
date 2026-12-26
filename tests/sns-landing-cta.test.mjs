import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasStaticToolNoteCta, judgeArticleCards } from '../scripts/lib/sns-landing-cta.mjs';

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
