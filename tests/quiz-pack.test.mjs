/** 一問一答（DN-0600）: 候補の抜き出し・丸写しの除外・編集済みの quiz.json を上書きしないこと・考える間と章の時刻。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  MAX_VERBATIM_RUN, WRITTEN_MAX_VERBATIM_RUN, chaptersOf, statementTexts, extractCandidates, padWavSilence, parseQuestions, quizProblems, quizStoryboard,
} from '../scripts/lib/quiz-pack.mjs';
import { buildLongformAss } from '../scripts/lib/longform-render.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const ARTICLE = `## 問題 No.1

労働基準法上、休憩に関する記述のうち、**誤っているもの**はどれか。

1. 使用者は労働時間が六時間を超える場合には休憩を与えなければならないものとする。

2. 別の選択肢である。

<details>
<summary>解答・解説</summary>

**正答：2**

1. 労働時間が6時間を超える日は45分の休憩が要る（同法第34条）。
2. 使用者は労働時間が6時間を超える場合には休憩を与えなければならないものとする。

</details>
`;
const PATH = 'content/site/civil-construction-1/primary-r08-a/article.mdx';

test('解説の数値を問いにし、問題文の丸写しは落とす', () => {
  const questions = parseQuestions(ARTICLE.replace('六時間', '6時間'));
  assert.equal(questions[0].answer, 2);
  const { candidates, rejected } = extractCandidates(questions, { articlePath: PATH });
  assert.equal(rejected, 1);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].answer, '6時間');
  assert.equal(candidates[0].basis, '同法第34条');
  assert.deepEqual(candidates[0].source, {
    article: PATH, no: 1, option: 1, url: 'https://doboku-note.com/exam/civil-construction-1/primary/r08-a',
  });
});

const item = (id, chapter) => ({ id, chapter, question: `${id}の問いですか。`, answer: '5日', basis: '根拠の一行です。', source: { article: PATH, no: 1, url: 'u' } });
const QUIZ = {
  field: '法規', thinkSec: 5, intro: { heading: 'h', sub: 's', narration: 'はじめます。' },
  outro: { heading: 'まとめ', items: ['a'], narration: '終わりです。' },
  items: [item('q01', '労働基準法'), item('q02', '労働基準法'), item('q03', '建設業法')],
};

test('編集後の quiz.json の丸写しと必須欠けを止める', () => {
  assert.deepEqual(quizProblems(QUIZ, []), []);
  const copied = 'あ'.repeat(MAX_VERBATIM_RUN + 1);
  const bad = { ...QUIZ, thinkSec: 0, items: [{ ...item('q01', 'x'), question: copied, basis: '' }] };
  assert.equal(quizProblems(bad, [copied]).length, 3);
});

test('考える間は読み上げの後に取り、残り秒数を数え、章は実尺で刻む', () => {
  const { scenes } = quizStoryboard(QUIZ);
  const asks = scenes.filter((s) => s.thinkSec);
  assert.equal(asks.length, 3);
  assert.ok(asks.every((s) => s.thinkSec === 5));
  scenes.slice(1).forEach((s, i) => assert.equal(s.start, scenes[i].end));
  const ass = buildLongformAss([asks[0]], [12]);
  const events = ass.split('\n').filter((l) => l.startsWith('Dialogue'));
  const countdown = events.filter((l) => l.startsWith('Dialogue: 1,'));
  assert.deepEqual(countdown.map((l) => l.split(',')[1]), ['0:00:07.00', '0:00:08.00', '0:00:09.00', '0:00:10.00', '0:00:11.00']);
  assert.equal(events.filter((l) => l.startsWith('Dialogue: 0,')).at(-1).split(',')[2], '0:00:07.00');
  const durations = scenes.map(() => 10);
  assert.deepEqual(chaptersOf(scenes, durations).map((c) => `${c.at} ${c.title}`), ['0:00 はじめに', '0:10 労働基準法', '0:50 建設業法', '1:10 まとめ']);
});

test('記述の模試は問題文との 20 字一致を止め、問ごとの考える秒数と答えの見出しを使う', () => {
  const statement = 'あいうえおかきくけこさしすせそたちつてと';
  const originals = statementTexts(`## 問題 2\n\n${statement}\n\n<details>\n解答\n</details>\n`);
  const written = { ...QUIZ, kind: 'written', items: [{ ...item('q01', '経験記述'), source: { article: PATH, section: '設問への答え方', url: 'u' }, thinkSec: 15, answerLabel: '観点', answer: '一つ目\n二つ目' }] };
  assert.deepEqual(quizProblems(written, originals, WRITTEN_MAX_VERBATIM_RUN), []);
  const copied = { ...written, items: [{ ...written.items[0], question: statement }] };
  assert.equal(quizProblems(copied, originals, WRITTEN_MAX_VERBATIM_RUN).length, 1);
  const [, ask, reply] = quizStoryboard(written).scenes;
  assert.equal(ask.thinkSec, 15);
  assert.equal(reply.visual.answerLabel, '観点');
  assert.match(reply.narration, /一つ目。二つ目。/);
});

test('無音は指定の秒数だけ WAV の末尾に足す', () => {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + 4, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt32LE(48000, 28); header.writeUInt16LE(2, 32); header.write('data', 36); header.writeUInt32LE(4, 40);
  const padded = padWavSilence(Buffer.concat([header, Buffer.from([1, 2, 3, 4])]), 2);
  assert.equal(padded.readUInt32LE(40), 4 + 96000);
  assert.equal(padded.length, 44 + 4 + 96000);
});

test('生成器は編集済みの quiz.json を上書きしない', () => {
  mkdirSync(join(REPO_ROOT, '.tmp'), { recursive: true });
  const dir = mkdtempSync(join(REPO_ROOT, '.tmp', 'quiz-test-'));
  const packId = relative(join(REPO_ROOT, '.tmp'), dir);
  try {
    writeFileSync(join(dir, 'video-pack.json'), JSON.stringify({
      packId, title: 't', audience: 'a', primaryCta: { kind: 'links-hub' },
      quiz: { field: '法規', match: '労働基準法', articles: ['content/site/civil-construction-1/primary-r08-a/article.mdx'] },
    }));
    const edited = JSON.stringify(QUIZ, null, 4);
    writeFileSync(join(dir, 'quiz.json'), edited);
    execFileSync('node', [join(REPO_ROOT, 'scripts/build/build-quiz-pack.mjs'), '--pack-dir', dir], { stdio: 'pipe' });
    assert.equal(readFileSync(join(dir, 'quiz.json'), 'utf8'), edited);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(join(REPO_ROOT, '.tmp', 'quiz-pack', packId), { recursive: true, force: true });
  }
});
