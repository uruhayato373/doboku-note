#!/usr/bin/env node
/**
 * check-tensaku-draft.mjs — 資格をまたぐ添削・診断の下書きを機械検査する（tensaku-qa が最初に実行する）
 * ---------------------------------------------------------------------------
 * 判定の実装は scripts/lib/tensaku-draft-guards.mjs（D1〜D5 の定義もそちら）。土木の顧客返信文は check-tensaku-reply。
 *
 * 使い方:
 *   node scripts/checks/check-tensaku-draft.mjs <下書き> --transcript <答案の書き起こし> --profile cem|pe-construction|cce
 *        [--question <問題文>] [--mode tensaku|shindan] [--json]
 *   --profile は .claude/agents/profiles/tensaku/<名>.md の「観点（機械検査が読む）」行から観点名を読む（D4）
 * exit: 0=問題なし / 1=要修正 / 2=検査不成立（ファイルが読めない・--transcript なし・観点が読めない）
 *
 * npm run check-tensaku-draft -- <下書き> --transcript <書き起こし> --profile cem — 添削・診断の下書きを検査（採点の断定・外部誘導・引用の実在・判定と観点表・組み直し例の数値と注記）。--transcript なしは exit 2。意味の採点は tensaku-qa
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkDraft, readAxesFromProfile } from '../lib/tensaku-draft-guards.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const TAG = '[check-tensaku-draft]';
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const VALUE_FLAGS = ['--transcript', '--profile', '--question', '--mode'];
const draftPath = argv.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(argv[i - 1]));
const transcriptPath = opt('--transcript');
const questionPath = opt('--question');
const profile = opt('--profile');
const mode = opt('--mode') ?? 'tensaku';
const AS_JSON = argv.includes('--json');

const fail2 = (msg) => { console.error(`${TAG} 検査不成立: ${msg}`); process.exitCode = 2; };
const missing = [draftPath, transcriptPath, questionPath].find((p) => p && !existsSync(p));

if (!draftPath) fail2('下書きが未指定');
else if (missing) fail2(`ファイルが見つからない: ${missing}`);
else if (!transcriptPath) fail2('--transcript が無い（引用・数値の出典を見られない）');
else if (!['tensaku', 'shindan'].includes(mode)) fail2(`--mode は tensaku か shindan: ${mode}`);
else {
  let axes = [];
  if (profile) {
    const pPath = join(REPO_ROOT, '.claude/agents/profiles/tensaku', `${profile}.md`);
    if (!existsSync(pPath)) fail2(`プロファイルが無い: ${profile}`);
    else axes = readAxesFromProfile(readFileSync(pPath, 'utf8'));
  }
  if (process.exitCode !== 2 && profile && axes.length === 0) fail2(`プロファイル ${profile} に「観点（機械検査が読む）」行が無い（civil-keiken は check-tensaku-reply を使う）`);
  if (process.exitCode !== 2) {
    const r = checkDraft(readFileSync(draftPath, 'utf8'), {
      transcript: readFileSync(transcriptPath, 'utf8'),
      extraSources: questionPath ? [readFileSync(questionPath, 'utf8')] : [],
      axes, mode,
    });
    if (AS_JSON) process.stdout.write(JSON.stringify({ draftPath, ...r }, null, 2) + '\n');
    else {
      const { quotes, axes: a, example } = r.stats;
      console.log(`${TAG} 引用 ${quotes.inspected} 件を実検査・実在 ${quotes.grounded} 件`);
      console.log(a.checked ? `${TAG} 観点 ${a.expected} 件中 ${a.ok} 件が判定と理由つき` : `${TAG} 観点表は未検査（--profile なし）`);
      console.log(`${TAG} 組み直し例 ${example.blocks} 件・数値 ${example.numbers} 件を実検査・〇〇の空欄 ${example.blanks} 件`);
      if (r.ok) console.log(`${TAG} ✓ 違反なし`);
      else { console.log(`${TAG} ✗ 要修正 ${r.violations.length} 件`); for (const v of r.violations) console.log(`  - [${v.code}] ${v.message}`); }
    }
    if (!profile) process.exitCode = 2;
    else if (!r.ok) process.exitCode = 1;
  }
}
