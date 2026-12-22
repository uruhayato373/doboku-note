import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { join } from 'node:path';

import {
  agentNetworkViolation,
  captureMarkers,
  cdScopeViolation,
  classifyStaged,
  decisionDocsChanged,
  directMainPush,
  forbiddenGitOps,
  ghAutoMerge,
  pushesToDevelop,
  shellTrapMessage,
  docSyncMessages,
  finalAssistantText,
  hasReplacementChar,
  isGitCommitCommand,
  isMdxPath,
  needsCapture,
  networkFetchReason,
  parseHookInput,
  parseNameStatus,
  shellAssignments,
  strayAtRoot,
  topLevelCdTargets,
  zshModifierTrap,
} from '../scripts/lib/agent-hooks.mjs';
import { REPO_ROOT as REPO } from '../scripts/lib/repository-paths.mjs';

const HOOK = join(REPO, 'scripts', 'hooks', 'agent-hook.mjs');

function runHook(name, stdin = '', env = {}) {
  const r = spawnSync(process.execPath, [HOOK, name], { cwd: REPO, input: stdin, encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('parseHookInput: stdin JSON を優先し、env と生テキストへフォールバックする', () => {
  assert.equal(parseHookInput('{"tool_input":{"command":"git commit -m x"}}').command, 'git commit -m x');
  assert.equal(parseHookInput('{"tool_input":{"file_path":"a.mdx"}}').filePath, 'a.mdx');
  assert.equal(parseHookInput('', { CLAUDE_TOOL_INPUT: 'npm run ogp-backgrounds' }).command, 'npm run ogp-backgrounds');
  assert.equal(parseHookInput('not json').command, 'not json');
  assert.equal(parseHookInput('').filePath, '');
});

test('check-mojibake: U+FFFD を含む .mdx は exit 2、正常な .mdx と .md は exit 0', () => {
  assert.equal(isMdxPath('x.mdx'), true);
  assert.equal(isMdxPath('x.md'), false);
  assert.equal(hasReplacementChar('a�b'), true);
  assert.equal(hasReplacementChar('ok'), false);
});

test('parseNameStatus / classifyStaged: skills 変更・registry 未更新・新規 script を分類', () => {
  const staged = parseNameStatus('M\t.claude/agents/x.md\nA\tscripts/new-tool.mjs\nR100\tscripts/a.mjs\tscripts/b.mjs\nM\tdocs/strategy/決定_x.md\n');
  const c = classifyStaged(staged);
  assert.deepEqual(c.skillsChanged, ['.claude/agents/x.md']);
  assert.deepEqual(c.registryChanged, []);
  assert.deepEqual(c.newTools, ['scripts/new-tool.mjs']);
  assert.deepEqual(c.decisionChanged, ['docs/strategy/決定_x.md']);
  const msgs = docSyncMessages(c, 7);
  assert.ok(msgs.some((m) => m.startsWith('WARNING')));
  assert.ok(msgs.some((m) => m.includes('新しいスクリプト')));
  assert.ok(msgs.some((m) => m.includes('active handoff が 7 本')));
  assert.equal(docSyncMessages(classifyStaged([]), 0).length, 0);
  assert.equal(isGitCommitCommand('git add x && git commit -m y'), true);
  assert.equal(isGitCommitCommand('git status'), false);
});

test('strayAtRoot / decisionDocsChanged', () => {
  assert.deepEqual(strayAtRoot(['shot.png', 'docs/a.png', '', 'x.tmp', 'shot.png']), ['shot.png', 'x.tmp']);
  const changed = decisionDocsChanged(' M .claude/knowledge/reference/x.md\n?? scripts/y.mjs\nR  a.md -> content/note/技術士総監/noteコンテンツ計画.md\n');
  assert.deepEqual(changed, ['.claude/knowledge/reference/x.md', 'content/note/技術士総監/noteコンテンツ計画.md']);
});

test('CLI: check-mojibake は .mdx の U+FFFD で exit 2（stderr に BLOCK）、無ければ 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hook-mojibake-'));
  try {
    const bad = join(dir, 'bad.mdx');
    const good = join(dir, 'good.mdx');
    writeFileSync(bad, 'x � y');
    writeFileSync(good, 'fine');
    const r1 = runHook('check-mojibake', JSON.stringify({ tool_input: { file_path: bad } }));
    assert.equal(r1.status, 2);
    assert.match(r1.stderr, /BLOCK: MDXファイルに文字化け/);
    const r2 = runHook('check-mojibake', JSON.stringify({ tool_input: { file_path: good } }));
    assert.equal(r2.status, 0);
    const r3 = runHook('check-mojibake', JSON.stringify({ tool_input: { file_path: bad.replace(/\.mdx$/, '.md') } }));
    assert.equal(r3.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: unknown name は usage を出して exit 1、advisory 系は空入力でも exit 0', () => {
  assert.equal(runHook('nope').status, 1);
  for (const n of ['check-stray-files', 'decision-doc-checkpoint', 'check-doc-sync']) assert.equal(runHook(n, '').status, 0, n);
});

test('needsCapture: 未確認・別途などがあり DN-#### も「起票不要」も無いときだけ促す', () => {
  assert.equal(needsCapture('Mac 側の原因は未確認です。'), true);
  assert.deepEqual(captureMarkers('原因は分かっていない。別途調べる'), ['原因は分かっていない', '別途']);
  assert.equal(needsCapture('原因は未確認です（DN-0567 に起票）。'), false);
  assert.equal(needsCapture('一部は未確認。起票不要: 次の週次で自動的に分かる'), false);
  assert.equal(needsCapture('すべて反映しました。'), false);
  assert.equal(needsCapture(''), false);
});

test('finalAssistantText: 最後の利用者の発言より後の assistant の文章だけを取る（tool_result は区切りにしない）', () => {
  const claude = [
    { type: 'user', message: { role: 'user', content: '前の依頼' } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '古い報告（未確認）' }] } },
    { type: 'user', message: { role: 'user', content: '次の依頼' } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '着手します' }, { type: 'tool_use', name: 'Bash' }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'out' }] } },
    { type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'サブエージェントの文' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: '完了しました' }] } },
  ].map((o) => JSON.stringify(o)).join('\n');
  assert.equal(finalAssistantText(claude), '着手します\n完了しました');
  const codex = [
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '依頼' }] } },
    { type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '原因は未確認' }] } },
  ].map((o) => JSON.stringify(o)).join('\n');
  assert.equal(finalAssistantText(codex), '原因は未確認');
});

test('CLI: check-capture は 1 セッション 1 回だけ decision:block を返し、stop_hook_active では止めない', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hook-capture-'));
  const session = `test-${process.pid}-${Date.now()}`;
  const flag = join(tmpdir(), `doboku-capture-${session}.flag`);
  try {
    const transcript = join(dir, 't.jsonl');
    writeFileSync(transcript, [
      JSON.stringify({ type: 'user', message: { role: 'user', content: '依頼' } }),
      JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Mac 側の原因は未確認です。' }] } }),
    ].join('\n'));
    const input = { session_id: session, transcript_path: transcript, hook_event_name: 'Stop' };
    assert.equal(runHook('check-capture', JSON.stringify({ ...input, stop_hook_active: true })).stdout, '');
    const first = runHook('check-capture', JSON.stringify(input));
    assert.equal(first.status, 0);
    const out = JSON.parse(first.stdout);
    assert.equal(out.decision, 'block');
    assert.match(out.reason, /未確認/);
    assert.match(out.reason, /backlog -- observe/);
    assert.equal(runHook('check-capture', JSON.stringify(input)).stdout, '', '2 回目は止めない');
    const fine = runHook('check-capture', JSON.stringify({ session_id: `${session}-b`, last_assistant_message: '原因は未確認（DN-0567）' }));
    assert.equal(fine.stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(flag, { force: true });
  }
});

// ---- check-cd-scope（DN-0622）----------------------------------------------------------------
const PROJECT = '/Users/me/doboku-note';
const WT = PROJECT + '/.claude/worktrees/dn-0617';

test('topLevelCdTargets: 括弧と引用符の外の cd だけを拾う', () => {
  assert.deepEqual(topLevelCdTargets(`cd ${WT} && git status`), [WT]);
  assert.deepEqual(topLevelCdTargets(`git fetch -q; cd ${WT}`), [WT]);
  assert.deepEqual(topLevelCdTargets(`echo a | cd "${WT}"`), [WT]);
  assert.deepEqual(topLevelCdTargets(`( cd ${WT} && npm test )`), [], 'サブシェルは作業ディレクトリを移さない');
  assert.deepEqual(topLevelCdTargets(`(cd ${WT} && npm test); echo done`), []);
  assert.deepEqual(topLevelCdTargets(`git -C ${WT} log -1`), []);
  assert.deepEqual(topLevelCdTargets(`bash -c 'cd ${WT} && ls'`), [], '引用符の中は別のシェル');
  assert.deepEqual(topLevelCdTargets('echo cd /x'), [], '引数としての cd');
  assert.deepEqual(topLevelCdTargets('cd'), []);
  assert.deepEqual(topLevelCdTargets('cd -'), []);
});

test('cdScopeViolation: worktree とプロジェクトの下の階層は止め、直下とリポジトリの外は通す', () => {
  const ctx = { cwd: PROJECT, projectDir: PROJECT, home: '/Users/me' };
  assert.match(cdScopeViolation(WT, ctx), /worktree/);
  assert.match(cdScopeViolation('.claude/worktrees/dn-0617', ctx), /worktree|下の階層/);
  assert.match(cdScopeViolation(PROJECT + '/content/site/civil-construction-1', ctx), /下の階層/, '2026-10-10 に実際に起きた形');
  assert.match(cdScopeViolation('/Users/me/.codex/worktrees/x', ctx), /worktree/);
  assert.match(cdScopeViolation('~/doboku-note/scripts', ctx), /下の階層/);
  assert.equal(cdScopeViolation(PROJECT, ctx), null, 'プロジェクトの直下へ戻る');
  assert.equal(cdScopeViolation(PROJECT + '/', { ...ctx, cwd: WT }), null, 'worktree から直下へ戻る');
  assert.equal(cdScopeViolation('/private/tmp/scratch', ctx), null, 'リポジトリの外は対象外');
  assert.equal(cdScopeViolation('$UNKNOWN/x', ctx), null, '解決できない変数は判定しない');
  assert.equal(cdScopeViolation(WT, { ...ctx, projectDir: '' }), null, 'CLAUDE_PROJECT_DIR が無い呼び手（Codex）');
  // セッション自身が worktree（アプリが作った worktree のセッション）なら、その直下は通し、下の階層は止める
  assert.equal(cdScopeViolation(WT, { ...ctx, projectDir: WT }), null);
  assert.match(cdScopeViolation(WT + '/scripts', { ...ctx, projectDir: WT }), /下の階層/);
});

test('shellAssignments: 同じコマンドで代入した変数を解決して判定する', () => {
  const command = `W=${WT}; cd $W && ls`;
  const vars = shellAssignments(command);
  assert.equal(vars.W, WT);
  assert.equal(shellAssignments(`D="${WT}" && cd "$D"`).D, WT);
  assert.match(cdScopeViolation(topLevelCdTargets(command)[0], { cwd: PROJECT, projectDir: PROJECT, vars }), /worktree/);
});

test('check-cd-scope hook: 素の cd は exit 2 で止め、サブシェルと git -C は通す', () => {
  const env = { CLAUDE_PROJECT_DIR: PROJECT };
  const input = (command) => JSON.stringify({ tool_name: 'Bash', cwd: PROJECT, tool_input: { command } });
  const blocked = runHook('check-cd-scope', input(`cd ${WT} && python3 x.py`), env);
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /BLOCK: 括弧の外の cd/);
  assert.match(blocked.stderr, /git -C/);
  assert.equal(runHook('check-cd-scope', input(`( cd ${WT} && python3 x.py )`), env).status, 0);
  assert.equal(runHook('check-cd-scope', input(`git -C ${WT} status`), env).status, 0);
  assert.equal(runHook('check-cd-scope', input(`cd ${PROJECT} && git status`), env).status, 0);
  assert.equal(runHook('check-cd-scope', input(`cd ${WT}`), { CLAUDE_PROJECT_DIR: '' }).status, 0, 'Codex では止めない');
});

// ---- check-agent-network（DN-0558）---------------------------------------------------------------

test('networkFetchReason: 取得コマンド・ライブラリ・外部 URL を拾い、ローカルの操作は通す', () => {
  for (const c of [
    'curl -sL -o x.pdf https://www.mlit.go.jp/a.pdf',
    'cd /tmp && wget https://example.com/a.pdf',
    'python3 -c "import urllib.request; urllib.request.urlretrieve(u, p)"',
    `node -e "fetch('https://example.com').then(r=>r.text())"`,
    'python3 x.py --url https://example.com/a.pdf',
  ]) assert.ok(networkFetchReason(c), c);
  for (const c of [
    'pdftoppm -r 200 -f 3 -l 3 src.pdf out',
    'python3 crop.py --in a.png --out b.png',
    'ls content/sources/textbook',
    'curlew_count=3 echo ok',
    'git fetch origin',
    'python3 shot.py --url http://localhost:3020/exam/',
  ]) assert.equal(networkFetchReason(c), '', c);
});

test('agentNetworkViolation: 禁止のサブエージェントだけ止め、親と他のエージェントは通す', () => {
  const command = 'curl -sLO https://www.mlit.go.jp/hakusho.pdf';
  assert.ok(agentNetworkViolation({ agentType: 'figure-crop-worker', command }));
  assert.equal(agentNetworkViolation({ agentType: '', command }), '');
  assert.equal(agentNetworkViolation({ agentType: 'general-purpose', command }), '');
  assert.equal(agentNetworkViolation({ agentType: 'figure-crop-worker', command: 'pdftoppm a.pdf out' }), '');
});

test('check-agent-network hook: figure-crop-worker の curl は exit 2、親の curl は exit 0', () => {
  const command = 'curl -sLO https://www.mlit.go.jp/hakusho.pdf';
  const blocked = runHook('check-agent-network', JSON.stringify({ tool_name: 'Bash', tool_input: { command }, agent_id: 'a1', agent_type: 'figure-crop-worker' }));
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /source-unavailable/);
  assert.equal(runHook('check-agent-network', JSON.stringify({ tool_name: 'Bash', tool_input: { command } })).status, 0);
});

test('zshModifierTrap: 値を壊す $VAR:x だけを見つけ、守られた書き方は通す', () => {
  for (const c of ['git push url $C:refs/heads/main', 'echo "$A:foo"', 'curl http://$HOST:port/']) assert.ok(zshModifierTrap(c), c);
  for (const c of ['git push url "${C}:refs/heads/main"', "echo '$C:refs'", 'echo $A:1', "cat <<'E'\n$C:refs\nE\n", 'echo $A: b']) assert.equal(zshModifierTrap(c), '', c);
});

test('forbiddenGitOps: 共有チェックアウトで禁止の stash と add -A / --all / . を止め、読むだけの操作と明示の add は通す（DN-1133）', () => {
  const stash = (c) => forbiddenGitOps(c).stash;
  for (const c of ['git stash', 'git stash push -m x', 'git stash pop', 'cd a && git stash -u', 'git -C /repo stash apply', 'git -c core.x=y stash drop']) assert.equal(stash(c), true, c);
  for (const c of ['git stash list', 'git stash show -p', 'git log --grep stash', 'git commit -m "git stash を止める"', "echo 'git stash'", 'git show origin/develop:scripts/stash.mjs']) assert.equal(stash(c), false, c);

  const addAll = (c) => forbiddenGitOps(c).addAll;
  for (const c of ['git add -A', 'git add --all', 'git add .', 'git add -- .', 'git -C /repo add -A', 'npm test && git add . && git commit -m x', 'git add -v .']) assert.equal(addAll(c), true, c);
  for (const c of ['git add -- scripts/a.mjs', 'git add .gitignore', 'git add ./scripts/a.mjs', 'git add -u', 'git add --pathspec-from-file=list.txt', 'git commit -m "git add -A を止める"', 'git diff --stat .']) assert.equal(addAll(c), false, c);
});

test('ghAutoMerge: gh pr merge --auto を止め、即時のマージ・文字列の中の言及は通す（必須チェックが無く CI を待たない）', () => {
  for (const c of ['gh pr merge 1666 --auto --squash', 'gh pr merge --squash --auto', 'cd /r && gh pr merge 12 --auto']) assert.equal(ghAutoMerge(c), true, c);
  for (const c of ['gh pr merge 1666 --squash --match-head-commit abc', 'gh pr view 1666 --json autoMergeRequest', 'git commit -m "gh pr merge --auto を止める"', 'gh pr checks 1666']) assert.equal(ghAutoMerge(c), false, c);
  assert.match(shellTrapMessage({ autoMerge: true })[0], /set_auto_merge/);
});

test('pushesToDevelop: develop への push だけ（feature ブランチ・main・読むだけの操作は対象外）', () => {
  for (const c of ['git push origin develop', 'git push origin HEAD:develop', 'git -C /repo push -u origin develop', 'git pull --rebase origin develop && git push origin develop']) assert.equal(pushesToDevelop(c), true, c);
  for (const c of ['git push -u origin feat/develop-tools', 'git push origin feat/x', 'git log origin/develop..HEAD', 'git pull origin develop', 'git push origin main']) assert.equal(pushesToDevelop(c), false, c);
});

test('shellTrapMessage: 止めた操作ごとに、代わりの書き方を 1 行ずつ返す', () => {
  const lines = shellTrapMessage({ stash: true, addAll: true });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /git show origin\/develop:<path>/);
  assert.match(lines[1], /git add -- <path>/);
  assert.deepEqual(shellTrapMessage({}), []);
});

test('directMainPush: main への push だけを止める', () => {
  for (const c of ['git push origin main', 'git -c x=y push url abc:refs/heads/main', 'cd a && git push origin develop:main']) assert.equal(directMainPush(c), true, c);
  for (const c of ['git push origin develop', 'git push -u origin feat/main-menu', 'git log main; npm run deploy:main', 'git push origin feat/x; echo main']) assert.equal(directMainPush(c), false, c);
});

test('CLI: pre-bash は 4 判定を 1 回の起動で回す（止める判定があれば exit 2・無害なら 0）', () => {
  const stash = runHook('pre-bash', JSON.stringify({ tool_input: { command: 'git stash' } }));
  assert.equal(stash.status, 2);
  assert.match(stash.stderr, /BLOCK: git stash/);
  assert.equal(runHook('pre-bash', JSON.stringify({ tool_input: { command: 'ls' } })).status, 0);
  assert.equal(runHook('pre-bash', '').status, 0);
});
