#!/usr/bin/env node
// 土曜の収集で保存された集計だけを読む。ASPへのアクセスや記事の編集はしない。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { getPerformance } from '../../tools/admin-app/src/lib/affiliate-performance.ts';
import { articleCard, chooseArticle, rankArticles } from '../lib/affiliate-priority.mjs';
import { commitFileToRemoteBranch } from '../lib/git-direct-commit.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT as root } from '../lib/repository-paths.mjs';
import { BACKLOG, addCard } from './todo-add.mjs';

const today = todayJst();
const commit = process.argv.includes('--commit');
if (process.argv.slice(2).some(arg => arg !== '--commit')) throw new Error('指定できるのは --commit のみです');
const data = getPerformance();
const { observed, articles, ranked, ready } = rankArticles(data, today);
console.log('[affiliate] ' + data.period.startDate + '〜' + data.period.endDate +
  ' 記録あり ' + observed + '/' + articles + ' 記事、候補 ' + ranked.length + '。' +
  (ready ? 'A8の帰属を確認' : 'A8の判定は保留') + '。もしもの成果は記事に配分しません');
for (const p of ranked.slice(0, 10)) console.log(p.score, p.path, p.estimate,
  p.modified >= data.period.startDate ? '変更後の観測待ち' : '');

const skip = new Error('同じ記事の対応中・観測待ち・件数上限、または候補なし');
function assemble(current) {
  // push が競合した場合も最新の台帳と完了済みの起票履歴で選び直す。
  const history = execFileSync('git', ['log', commit ? 'origin/develop' : 'HEAD', '--since=32 days ago',
    '--format=', '--unified=0', '-G', '記事別広告点検 ', '--', BACKLOG],
  { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 60_000 });
  const pick = chooseArticle(ranked, current, history, today, data.period);
  if (!pick) throw skip;
  const card = articleCard(pick, today, data.period);
  const { text, id, cardLines } = addCard(current, card, { root, today });
  return { text, message: 'todo: ' + id + ' ' + card.title, result: cardLines };
}

try {
  const out = commit
    ? commitFileToRemoteBranch({ root, path: BACKLOG, transform: assemble })
    : assemble(readFileSync(BACKLOG, 'utf8'));
  console.log(commit ? '起票済み ' + out.commit.slice(0, 9) : '試行のみ（未登録）');
  console.log(out.result.join('\n'));
} catch (error) {
  if (error !== skip) throw error;
  console.log('起票なし。' + skip.message);
}
