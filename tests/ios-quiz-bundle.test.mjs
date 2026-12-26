import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkIds,
  collectImageSrcs,
  rewriteImageSrcs,
  unsupportedImageSrcs,
  toBundleQuestion,
  bundledImageRels,
} from '../scripts/build/build-ios-quiz-bundle.mjs';
import { SOURCES, buildDataset, optionsFromTable, toYearLabel } from '../scripts/build/build-quiz-data.mjs';
import { APPS, APP_YEAR_CODE } from '../scripts/build/build-ios-quiz-bundle.mjs';
import { renderQuizMarkdown } from '../scripts/lib/quiz-markdown.mjs';

const ds = (exam, ids) => ({ exam, questions: ids.map((id) => ({ id })) });

test('前回の manifest から消えた問題 ID を拾う（学習履歴は ID に紐づくので、消えたら書き出しを止める）', () => {
  const previous = { exams: [{ exam: 'cem', ids: ['h21-01', 'h21-02'] }] };
  assert.deepEqual(checkIds([ds('cem', ['h21-01'])], previous).removed, [{ exam: 'cem', id: 'h21-02' }]);
  assert.deepEqual(checkIds([ds('cem', ['h21-01', 'h21-02', 'h21-03'])], previous).removed, []);
});

test('意図して消す ID だけは --allow-removed で通す', () => {
  const previous = { exams: [{ exam: 'cem', ids: ['h21-01', 'h21-02'] }] };
  assert.deepEqual(checkIds([ds('cem', ['h21-01'])], previous, ['cem/h21-02']).removed, []);
});

test('アプリから試験ごと外したときも、その試験の ID を消えたものとして数える', () => {
  const previous = { exams: [{ exam: 'pe-first-stage', ids: ['a'] }, { exam: 'cem', ids: ['b'] }] };
  assert.deepEqual(checkIds([ds('pe-first-stage', ['a'])], previous).removed, [{ exam: 'cem', id: 'b' }]);
});

test('試験の中で ID が重複していれば拾う。初回（前回 manifest なし）は消えた ID を数えない', () => {
  const r = checkIds([ds('cem', ['x', 'y', 'x'])], null);
  assert.deepEqual(r.duplicates, [{ exam: 'cem', id: 'x' }]);
  assert.deepEqual(r.removed, []);
});

test('記事画像の参照を集め、アプリ内の images/ へ書き換える。外部 URL は同梱できないものとして返す', () => {
  const html = '<p>図</p><img src="/posts/pe-first-stage/r07-basic/img/q33-fig.webp" alt="図"><img alt="x" src="https://example.com/a.png">';
  assert.deepEqual(collectImageSrcs(html), ['/posts/pe-first-stage/r07-basic/img/q33-fig.webp']);
  assert.match(rewriteImageSrcs(html), /src="images\/pe-first-stage\/r07-basic\/img\/q33-fig\.webp"/);
  assert.deepEqual(unsupportedImageSrcs(html), ['https://example.com/a.png']);
});

test('HTML の無い選択肢・解説は Markdown から作り、画像の参照も書き換える', () => {
  const q = toBundleQuestion({
    id: 'x',
    body: '本文',
    bodyHtml: '<img src="/posts/a/b.webp">',
    options: [{ num: 1, text: '$x$ の値' }],
    explanations: [{ num: 1, text: '', correct: true }],
  });
  assert.equal(q.bodyHtml, '<img src="images/a/b.webp">');
  assert.match(q.options[0].html, /katex/);
  assert.equal(q.explanations[0].html, '');
});

test('本文の表から組合せ問題の選択肢を取り出す（行が番号・列の見出しが ①〜⑤ の両方）', () => {
  const rows = '式\n\n|  | ア | イ |\n|---|---|---|\n| 1. | 労働分配率 | 労務比率 |\n| 2. | 付加価値額 | 労務比率 |';
  assert.deepEqual(optionsFromTable(rows), [
    { num: 1, text: '労働分配率 ／ 労務比率' },
    { num: 2, text: '付加価値額 ／ 労務比率' },
  ]);
  const cols = '表\n\n|  | ① | ② | ③ |\n|:---:|:---:|:---:|:---:|\n| 固定電話 | 37.0 | 65.4 | 65.4 |';
  assert.deepEqual(optionsFromTable(cols).map((o) => o.text), ['表の①', '表の②', '表の③']);
  assert.deepEqual(optionsFromTable('表の無い本文'), []);
});

test('番号と 1 列目の語が同じセルにある表（2級土木）からも選択肢を取り出す', () => {
  const body = '組合せ\n\n| 土工作業の種類 | 使用機械 |\n|---|---|\n| (1) 掘削・積込み | バックホウ |\n| (2) 溝掘り | ランマ |';
  assert.deepEqual(optionsFromTable(body), [
    { num: 1, text: '掘削・積込み ／ バックホウ' },
    { num: 2, text: '溝掘り ／ ランマ' },
  ]);
});

test('2級土木の前期・後期を年度の表示名に出す', () => {
  assert.equal(toYearLabel('r03z'), '令和3年度（前期）');
  assert.equal(toYearLabel('r05k'), '令和5年度（後期）');
  assert.equal(toYearLabel('r01-retry'), '令和元年度（再試験）');
  assert.equal(toYearLabel('h26'), '平成26年度');
});

test('土木施工管理技士アプリは 1級・2級の全問を出題できる（選択肢が表にしか無い組合せ問題も落とさない）', () => {
  assert.deepEqual(APPS.doboku.exams, ['civil-1', 'civil-2']);
  for (const exam of APPS.doboku.exams) {
    const source = SOURCES.find((s) => s.exam === exam);
    assert.ok(source, exam);
    const ds = buildDataset(source);
    assert.ok(ds.questions.length > 500, `${exam}: ${ds.questions.length} 問`);
    assert.ok(ds.questions.every((q) => q.options.length >= 2), `${exam}: 選択肢の無い問題がある`);
  }
});

test('公式正答が複数の問題（2級 令和5年度（後期）No.12・正答 3 と 4）は落とさず、正答をすべて持つ', () => {
  const ds = buildDataset(SOURCES.find((s) => s.exam === 'civil-2'));
  const q = ds.questions.find((x) => x.id === 'r05k-12');
  assert.ok(q, 'r05k-12 が演習データに無い');
  assert.equal(q.correct, 3);
  assert.deepEqual(q.correctAll, [3, 4]);
  assert.ok(ds.questions.filter((x) => x.correctAll).every((x) => x.correctAll.includes(x.correct)));
});

test('問題文の空欄に枠の印を付ける（括弧の中・矢印の並び・表の見出しには付けない）', () => {
  const blanks = (md) => [...renderQuizMarkdown(md, { blanks: true }).matchAll(/<span class="quiz-blank">(.)<\/span>/gu)].map((m) => m[1]);
  assert.deepEqual(blanks('より ア な構造体の築造。その　イ　を満たす'), ['ア', 'イ']);
  assert.deepEqual(blanks('信頼性工学とともに ア の概念が出現した。\n\nイ　は、一定期間'), ['ア', 'イ']);
  assert.deepEqual(blanks('次の（ ア ）～（ エ ）の記述について'), []);
  assert.deepEqual(blanks('並べたもの ア → イ → ウ'), []);
  assert.deepEqual(blanks('| | ア | イ |\n|---|---|---|\n| 1. | x | y |'), []);
  assert.deepEqual(blanks('次の記述の、\u3000\u3000\u3000\u3000に入る語句'), ['\u3000']);
  assert.deepEqual(blanks('次の記述の、（\u3000\u3000\u3000）に入る語句'), []);
  // 選択肢・解説（blanks なし）には付けない
  assert.equal(renderQuizMarkdown('より ア な構造体').includes('quiz-blank'), false);
});

test('アプリが並べられる年度コードだけを書き出す（読めない年度があると無料版が古い年度を開く）', () => {
  for (const y of ['h26', 'r07', 'r01-retry', 'r07z', 'r07k']) assert.ok(APP_YEAR_CODE.test(y), y);
  for (const y of ['r07x', '2025', 'r7']) assert.ok(!APP_YEAR_CODE.test(y), y);
  for (const exam of [...APPS.pe.exams, ...APPS.doboku.exams]) {
    const ds = buildDataset(SOURCES.find((s) => s.exam === exam));
    for (const y of ds.years) assert.ok(APP_YEAR_CODE.test(y.year), `${exam}/${y.year}`);
  }
});

test('Markdown しか無い問題（1級・2級土木）の図も同梱する画像に数える', () => {
  const q = toBundleQuestion({
    id: 'h26-05',
    body: '下図のように区分される。\n\n<ArticleImage src="/posts/civil-construction-2/primary-h26/img/q05-fig.webp" alt="骨材の含水状態" width={1775} height={622} />',
    options: [{ num: 1, text: 'a' }, { num: 2, text: 'b' }],
    explanations: [],
  });
  assert.match(q.bodyHtml, /src="images\/civil-construction-2\/primary-h26\/img\/q05-fig\.webp"/);
  assert.deepEqual(bundledImageRels(q), ['civil-construction-2/primary-h26/img/q05-fig.webp']);
});

/** 画面に出る文字だけを、タグの間から拾う。annotation は数式の元の記法で、画面には出ない */
const visibleText = (html) => {
  const shown = html.split('<annotation').map((part, i) => (i ? part.split('</annotation>').at(-1) : part)).join('');
  return [...`>${shown}`.matchAll(/>([^<]*)/g)].map((m) => m[1]).join('');
};

test('選択肢に数式の生の記号を出さない（表から作った選択肢も組版する）', () => {
  let checked = 0;
  for (const source of SOURCES) {
    for (const q of buildDataset(source).questions) {
      for (const o of q.options) {
        checked += 1;
        const seen = o.html ? visibleText(o.html) : o.text;
        assert.doesNotMatch(seen, /\\[a-zA-Z]+|\$/, `${source.exam} ${q.id} の選択肢 ${o.num}`);
      }
    }
  }
  assert.ok(checked > 10000, `検査した選択肢 ${checked}`);
});
