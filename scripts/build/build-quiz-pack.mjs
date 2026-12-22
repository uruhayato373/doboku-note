#!/usr/bin/env node
/**
 * build-quiz-pack.mjs — 一問一答の動画パックを作る（DN-0600）。
 *
 *   node scripts/build/build-quiz-pack.mjs --pack-dir content/sns/video-packs/{exam}/{slug}          # 候補 → quiz.json（無いときだけ）→ storyboard.json・script.md
 *   node scripts/build/build-quiz-pack.mjs --pack-dir ... --check                                   # quiz.json の検査と生成物の一致だけ（書かない）
 *
 * 候補は .tmp/quiz-pack/{packId}/candidates.json に毎回書く。quiz.json は人が編集する正本で、あるときは上書きしない。
 * 抜き出す記事と分野は video-pack.json の quiz（articles・field・match）。
 * quiz.kind='written'（二次の記述問題の模試）は候補を抜き出さず、articles の問題文との丸写し検査（19字まで）と生成だけをする。
 *
 * exit: 0 成功 / 1 候補 0 件・quiz.json の違反・生成物の不一致
 *
 * npm run build-quiz-pack — 過去問記事の解説から一問一答の候補を抜き出し、人が編集した quiz.json から storyboard.json と script.md を作る（--check は書かずに検査）。quiz.json は上書きしない
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  MAX_VERBATIM_RUN, THINK_SEC_RANGE, WRITTEN_MAX_VERBATIM_RUN, extractCandidates, originalTexts, parseQuestions, quizProblems,
  quizScript, quizStoryboard, statementTexts,
} from '../lib/quiz-pack.mjs';
import { readJson, readJsonIf } from '../lib/json-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const { values: args } = parseArgs({ options: { 'pack-dir': { type: 'string' }, check: { type: 'boolean' } } });
if (!args['pack-dir']) {
  console.error('Usage: node scripts/build/build-quiz-pack.mjs --pack-dir content/sns/video-packs/{exam}/{slug} [--check]');
  process.exit(1);
}

const packDir = resolve(ROOT, args['pack-dir']);
const manifest = readJson(packDir, 'video-pack.json');
const spec = manifest.quiz;
// written（二次の記述問題の模試）は候補を抜き出さない。articles は丸写しの照合先で、quiz.json は最初から人が書く
const written = spec?.kind === 'written';
if (!spec?.articles?.length || (!written && !spec.match)) throw new Error('video-pack.json の quiz（field・match・articles）が無い');
const match = new RegExp(spec.match);

const candidates = [];
const originals = [];
let rejected = 0, questionCount = 0;
if (written) {
  for (const articlePath of spec.articles) originals.push(...statementTexts(readFileSync(resolve(ROOT, articlePath), 'utf8')));
  console.log(`記事 ${spec.articles.length} / 照合する問題文 ${originals.length}`);
  if (!originals.length) { console.error('照合する問題文 0 件（articles を確かめる）'); process.exit(1); }
} else {
  for (const articlePath of spec.articles) {
    const questions = parseQuestions(readFileSync(resolve(ROOT, articlePath), 'utf8'));
    originals.push(...originalTexts(questions));
    questionCount += questions.filter((q) => match.test(q.stem)).length;
    const found = extractCandidates(questions, { articlePath, filter: (q) => match.test(q.stem) });
    candidates.push(...found.candidates);
    rejected += found.rejected;
  }
  console.log(`記事 ${spec.articles.length} / 分野の設問 ${questionCount} / 候補 ${candidates.length} / 丸写しで除外 ${rejected}`);
  if (!candidates.length) { console.error('候補 0 件（分野の match か記事の形を確かめる）'); process.exit(1); }

  const quizPath = join(packDir, 'quiz.json');
  if (!args.check) {
    const outDir = join(ROOT, '.tmp', 'quiz-pack', manifest.packId);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
    if (!existsSync(quizPath)) {
      const draft = {
        field: spec.field, thinkSec: THINK_SEC_RANGE.default,
        intro: { heading: `${spec.field}　一問一答`, sub: manifest.title, narration: `${spec.field}の一問一答を始めます。` },
        items: candidates.slice(0, 20).map((c, i) => ({ id: `q${String(i + 1).padStart(2, '0')}`, chapter: spec.field, ...c })),
        outro: { heading: 'おつかれさまでした', items: ['解説はサイトの過去問で確認できます'], narration: '解説は、サイトの過去問で確認できます。' },
      };
      writeFileSync(quizPath, JSON.stringify(draft, null, 2) + '\n', { flag: 'wx' });
      console.log(`下書きを書いた: ${quizPath}（人が直してから使う）`);
    } else {
      console.log('quiz.json は編集済みの正本なので書き換えない');
    }
  }
}

const quiz = readJson(packDir, 'quiz.json');
const problems = quizProblems(quiz, originals, written ? WRITTEN_MAX_VERBATIM_RUN : MAX_VERBATIM_RUN);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`quiz.json: ${quiz.items.length}問を検査（丸写し・必須項目）`);

// imageDesign は画像の採用（video-factory の adopt）が書く欄なので、作り直しても引き継ぐ
const { imageDesign } = readJsonIf(packDir, 'storyboard.json') ?? {};
const storyboard = { ...quizStoryboard(quiz), ...(imageDesign ? { imageDesign } : {}) };
const outputs = {
  'storyboard.json': JSON.stringify(storyboard, null, 2) + '\n',
  'script.md': quizScript(quiz, storyboard, manifest),
};
for (const [name, text] of Object.entries(outputs)) {
  const path = join(packDir, name);
  if (args.check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) {
      console.error(`${name} が quiz.json と一致しない（build-quiz-pack を回し直す）`);
      process.exit(1);
    }
  } else {
    writeFileSync(path, text);
  }
}
console.log(`${args.check ? '生成物は最新' : '✓ storyboard.json・script.md'}（${storyboard.scenes.length}場面・設計尺 ${storyboard.scenes.at(-1).end}秒）`);
