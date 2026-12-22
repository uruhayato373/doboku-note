// agent-hooks（純粋ロジック）— Claude Code / Codex の hook（scripts/hooks/agent-hook.mjs）が使う判定。I/O を持たない。
//
// 2026-09-14 まで hook は .claude/hooks/*.sh と .codex/hooks/*.sh の二重実体で、Codex 側は Mac の絶対パスを
// 指していて Windows では一度も発火していなかった。check-mojibake.sh は存在しない env（$TOOL_INPUT_FILE_PATH）を
// 読んで常に no-op だった。判定をここへ集め、両ツールから `node scripts/hooks/agent-hook.mjs <name>` で呼ぶ。

import { resolve as pathResolve } from 'node:path';

/** hook の stdin JSON（Claude Code / Codex 共通の形）と env フォールバックから必要な値を取り出す */
export function parseHookInput(raw, env = {}) {
  let json = null;
  if (raw && raw.trim()) {
    try {
      json = JSON.parse(raw);
    } catch {
      json = null;
    }
  }
  const toolInput = json?.tool_input ?? {};
  const command = typeof toolInput.command === 'string' ? toolInput.command : typeof env.CLAUDE_TOOL_INPUT === 'string' ? env.CLAUDE_TOOL_INPUT : raw && !json ? raw : '';
  const filePath = typeof toolInput.file_path === 'string' ? toolInput.file_path : typeof env.TOOL_INPUT_FILE_PATH === 'string' ? env.TOOL_INPUT_FILE_PATH : '';
  return { json, command, filePath, cwd: typeof json?.cwd === 'string' ? json.cwd : '', event: json?.hook_event_name ?? '', toolName: json?.tool_name ?? '' };
}

// ---- check-mojibake ----------------------------------------------------------------------------

export function isMdxPath(p) {
  return typeof p === 'string' && /\.mdx$/i.test(p);
}

/** U+FFFD（置換文字）を含むか */
export function hasReplacementChar(text) {
  return typeof text === 'string' && text.includes('�');
}

// ---- check-stray-files -------------------------------------------------------------------------

export const STRAY_GLOBS = ['*.png', '*.jpg', '*.jpeg', '*.gif', '*.webp', '*.svg', '*.tmp', '*.bak'];

/** git ls-files の出力行からリポジトリ直下（`/` を含まない）のものだけを重複なく返す */
export function strayAtRoot(lines) {
  const out = new Set();
  for (const l of lines) {
    const p = l.trim();
    if (p && !p.includes('/') && !p.includes('\\')) out.add(p);
  }
  return [...out].sort();
}

// ---- check-doc-sync（git commit 前）-------------------------------------------------------------

const RE_SKILLS = /^\.claude\/(skills|agents)\//;
const RE_REGISTRY = /^\.claude\/knowledge\/reference\/(skills-guide|agents-registry)\.md$/;
const RE_DECISION = /決定.*\.md$|ADR.*\.md$|^\.claude\/knowledge\/reference\/|noteコンテンツ計画\.md$|^\.claude\/skills\/.*\/SKILL\.md$/;
const RE_NEW_TOOL = /^scripts\/.*\.(mjs|mts|js|ts|cjs)$/;

/** 「git commit」を含むコマンドか（PreToolUse(Bash) で doc-sync 検査を走らせる条件） */
export function isGitCommitCommand(command) {
  return typeof command === 'string' && /\bgit\s+commit\b/.test(command);
}

/**
 * @param {Array<{status:string,path:string}>} staged `git diff --cached --name-status` の行
 * @returns {{ skillsChanged: string[], registryChanged: string[], decisionChanged: string[], newTools: string[] }}
 */
export function classifyStaged(staged) {
  const paths = staged.map((s) => s.path);
  return {
    skillsChanged: paths.filter((p) => RE_SKILLS.test(p)),
    registryChanged: paths.filter((p) => RE_REGISTRY.test(p)),
    decisionChanged: paths.filter((p) => RE_DECISION.test(p)),
    newTools: staged.filter((s) => s.status.startsWith('A') && RE_NEW_TOOL.test(s.path)).map((s) => s.path),
  };
}

/** `git diff --cached --name-status` の生テキストを {status,path}[] に */
export function parseNameStatus(text) {
  return String(text)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [status, ...rest] = line.split('\t');
      return { status: status.trim(), path: rest[rest.length - 1]?.trim() ?? '' };
    })
    .filter((s) => s.path);
}

/** doc-sync の advisory 文を組み立てる（空なら何も言わない） */
export function docSyncMessages({ skillsChanged, registryChanged, decisionChanged, newTools }, activeHandoffs = 0) {
  const out = [];
  if (skillsChanged.length && !registryChanged.length) {
    out.push(
      'WARNING: .claude/skills/ or .claude/agents/ が変更されましたが docs が未更新です。',
      '  npm run build-capability-index を回し、書き換わった skills-guide.md / agents-registry.md を同一 commit に含めてください（一覧は生成物）。',
      '変更されたファイル:',
      ...skillsChanged.map((p) => `  ${p}`),
    );
  }
  if (decisionChanged.length) {
    out.push(
      'NOTE: 決定/ポリシー文書を変更しています。同じ決定を載せる並行SoT（ADR/skill/checklist/戦略SoT）の',
      '  横断更新を確認し、必要なら /doc-sync を回してください。',
      ...decisionChanged.map((p) => `  ${p}`),
    );
  }
  if (newTools.length) {
    out.push(
      'NOTE: 新しいスクリプト/ツールを追加しています。次を確認してください（情報構造 規律7）:',
      '  1) 既存の該当 skill SKILL.md / reference policy から参照を張る（discoverability・新旧の棲み分けも明記）',
      "  2) /doc-sync を回し『既存の案内が旧/別ツールを指したまま』の routing drift を点検",
      ...newTools.map((p) => `  ${p}`),
    );
  }
  if (activeHandoffs >= 6) {
    out.push(
      `NOTE: active handoff が ${activeHandoffs} 本あります。完了済みの退避・古い行の trim・重複の統廃合は`,
      '  /doc-declutter（機械 surfacer: npm run check-doc-lifecycle → doc-curator が処分判定）で。',
    );
  }
  return out;
}

// ---- decision-doc-checkpoint（PreCompact / SessionEnd）------------------------------------------

const RE_CHECKPOINT = /決定.*\.md$|ADR.*\.md$|^\.claude\/knowledge\/reference\/|noteコンテンツ計画\.md$|^\.claude\/(skills|agents)\/|note-magazines\.ts$/;

/** `git status --porcelain` の行から、決定/ポリシー文書の未コミット変更だけを返す */
export function decisionDocsChanged(porcelainText) {
  return String(porcelainText)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.slice(3).trim())
    .map((p) => (p.includes(' -> ') ? p.split(' -> ').pop() : p))
    .filter((p) => RE_CHECKPOINT.test(p));
}

// ---- check-capture（Stop）----------------------------------------------------------------------
//
// 「その場で直さない不具合・未確認は同じセッションで起票し、報告はカード番号で書く」（CLAUDE.md §12）を、
// 最後の報告の文面で確かめる。未確認・未対応・別途などを書いたのに DN-#### が 1 つも無ければ、
// 1 セッションに 1 回だけ終了を止めて起票を促す（2026-10-07: 未確認を報告しながら起票を忘れ、ユーザーに指摘された）。
// 言葉で判定するので誤検知はありうる。止めるのは 1 回だけで、「起票不要: 理由」を書けば通る。

/** 先送り・未確認を表す言い回し。報告に残ったら起票先（DN-####）が要る */
const CAPTURE_MARKERS = [
  /未確認/, /未検証/, /確かめていない/, /確認できていない/, /原因(?:は)?(?:まだ)?(?:不明|分かっていない|わかっていない|分からない|わからない)/,
  /未対応/, /直していない/, /手を付けていない/, /対応していない/, /別途/, /後日/, /今後の課題/, /残課題/, /スコープ外/, /範囲外/,
  /別の\s*PR\s*で/, /起票(?:していない|せず|が必要|すべき)/, /\bTODO\b/,
];

/** 文中の先送りの言い回し（重複なし・出現順） */
export function captureMarkers(text) {
  const out = [];
  for (const re of CAPTURE_MARKERS) {
    const m = String(text ?? '').match(re);
    if (m && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/** 起票を促すべきか: 先送りの言い回しがあり、カード番号も「起票不要」も無い */
export function needsCapture(text) {
  const t = String(text ?? '');
  if (!t.trim() || /DN-\d{4}/.test(t) || /起票不要/.test(t)) return false;
  return captureMarkers(t).length > 0;
}

/**
 * transcript（JSONL）から最後のターンの assistant の文章を取り出す。最後の利用者の発言（文字列の user。
 * tool_result は除く）より後の assistant の text を連結する。Claude Code と Codex（response_item）の両方を読む。
 */
export function finalAssistantText(jsonl) {
  let parts = [];
  for (const line of String(jsonl ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if (j.isSidechain) continue;
    // Codex: { type: 'response_item', payload: { type: 'message', role, content: [{ type: 'output_text'|'input_text', text }] } }
    const msg = j.type === 'response_item' && j.payload?.type === 'message' ? j.payload : j.message;
    const role = msg?.role ?? j.type;
    const content = msg?.content;
    if (role === 'user') {
      const isToolResult = Array.isArray(content) && content.some((c) => c?.type === 'tool_result');
      if (!isToolResult) parts = [];
      continue;
    }
    if (role !== 'assistant') continue;
    if (typeof content === 'string') parts.push(content);
    else if (Array.isArray(content)) for (const c of content) if ((c?.type === 'text' || c?.type === 'output_text') && c.text) parts.push(c.text);
  }
  return parts.join('\n');
}

/** Stop で返す block の理由（モデルへ渡る） */
export function captureReason(markers) {
  return [
    `最後の報告に「${markers.slice(0, 3).join('」「')}」とありますが、カード番号（DN-####）がありません。`,
    '順に選んでください: (1) 今このセッションで直す・確かめる (2) 関連するカードへ `npm run backlog -- observe DN-####` で足す (3) 不具合か期日ものだけを `npm run backlog -- file` で起票する（todo-standards.md §1-3）。報告にはカード番号を書きます。',
    '改善の案や、待てば分かることは起票しません。起票が要らないなら「起票不要: 理由」を 1 行書いて終えてください。このセッションで止めるのはこの 1 回だけです。',
  ].join('\n');
}

// ---- check-cd-scope（PreToolUse Bash・DN-0622）-------------------------------------------------
// Claude Code の Bash は、括弧の外の `cd` がセッションの作業ディレクトリをそのまま移す。worktree や
// リポジトリの下の階層へ移ると、以後の相対パス・起動したサブエージェントの書き込み先がそこへずれる
// （2026-10-08 に実害。memory に書いた後も 1 セッションで 6 回以上再発し、記録では止まらなかった）。
// 括弧の中の cd（サブシェル）・`git -C`・`bash -c '…'` の中は作業ディレクトリを移さないので通す。

const COMMAND_START = new Set(['&&', '||', ';', '|', '\n']);

/** 括弧と引用符の外にある `cd <dir>` の行き先を、書かれたとおりに返す（`cd` だけ・`cd -` は除く）。 */
export function topLevelCdTargets(command) {
  const s = String(command ?? '');
  const tokens = [];
  let depth = 0;
  let quote = '';
  let word = '';
  let wordDepth = 0;
  const flush = () => {
    if (word) tokens.push({ text: word, depth: wordDepth });
    word = '';
  };
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && i + 1 < s.length) word += s[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { if (!word) wordDepth = depth; quote = c; continue; }
    if (c === '\\' && i + 1 < s.length) { if (!word) wordDepth = depth; word += s[++i]; continue; }
    if (c === '(' || c === ')') { flush(); depth += c === '(' ? 1 : -1; tokens.push({ text: c, depth }); continue; }
    if (c === ' ' || c === '\t') { flush(); continue; }
    if (c === '\n' || c === ';') { flush(); tokens.push({ text: c === '\n' ? '\n' : ';', depth }); continue; }
    if ((c === '&' || c === '|') && s[i + 1] === c) { flush(); tokens.push({ text: c + c, depth }); i += 1; continue; }
    if (c === '|' || c === '&') { flush(); tokens.push({ text: c === '|' ? '|' : ';', depth }); continue; }
    if (!word) wordDepth = depth;
    word += c;
  }
  flush();
  const targets = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.text !== 'cd' || t.depth !== 0) continue;
    const prev = tokens[i - 1];
    if (prev && !COMMAND_START.has(prev.text)) continue;
    const next = tokens[i + 1];
    if (!next || COMMAND_START.has(next.text) || next.text === '-' || next.text === '(' || next.text === ')') continue;
    targets.push(next.text);
  }
  return targets;
}

const WORKTREE_DIR_RE = /[\\/]\.(?:claude|codex)[\\/]worktrees[\\/]/;
/**
 * 比較用のパス: 区切りを / にそろえ、末尾の / を落とし、Windows のドライブ文字を大文字にする。
 * Windows では path.resolve が \ 区切りを返すので、そのまま `startsWith(project + '/')` で比べると「プロジェクトの下の階層」が
 * 一度も成立しなかった（2026-11-11 まで Windows ではこの判定が効いておらず、テストも Windows でだけ落ちていた・DN-1132）。
 */
const comparablePath = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').replace(/^([a-z]):/, (m, d) => `${d.toUpperCase()}:`);
/** Git Bash の /c/Users/… を C:/Users/… に読み替える（Windows だけ。ほかの OS では /c は普通のディレクトリ） */
const fromMsysPath = (p, platform = process.platform) => (platform === 'win32' ? p.replace(/^\/([A-Za-z])(?=\/|$)/, (m, d) => `${d.toUpperCase()}:`) : p);

/**
 * cd の行き先がセッションの作業ディレクトリを移してはいけない場所なら理由を返す（通すなら null）。
 *   - worktree（.claude/worktrees/・.codex/worktrees/）の中。セッション自身がその worktree なら直下は通す
 *   - プロジェクト（CLAUDE_PROJECT_DIR）の下の階層
 * プロジェクトの直下へ戻る cd と、リポジトリの外（一時置き場など）は対象外。
 */
export function cdScopeViolation(target, { cwd, projectDir, home = '', vars = {} }) {
  if (!projectDir || !target) return null;
  const substituted = target.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (m, name) => (name in vars ? vars[name] : m));
  if (/[$`*?]/.test(substituted)) return null;      // 解決できない変数・展開は判定しない
  const expanded = substituted === '~' ? home : substituted.startsWith('~/') ? home + substituted.slice(1) : substituted;
  if (!expanded) return null;
  const abs = comparablePath(pathResolve(fromMsysPath(cwd || projectDir), fromMsysPath(expanded)));
  const project = comparablePath(pathResolve(fromMsysPath(projectDir)));
  if (abs === project) return null;
  if (WORKTREE_DIR_RE.test(abs + '/') && !(abs + '/').startsWith(project + '/')) return `worktree の中（${abs}）`;
  if ((abs + '/').startsWith(project + '/')) return `プロジェクトの下の階層（${abs}）`;
  return null;
}

/** 引用符で守られた部分と、引用符付き heredoc の本文を落とした、シェルが解釈する部分だけの文字列。 */
function shellActiveText(command) {
  return String(command ?? '')
    .replace(/<<-?\s*(['"])(\w+)\1[\s\S]*?\n\2(?=\n|$)/g, '')
    .replace(/'[^'\n]*'/g, "''");
}

/** zsh は `$C:refs` の `:r` を修飾子として読み、値を黙って壊す（2026-11-05 に main への push が失敗）。 */
export function zshModifierTrap(command) {
  const hit = /\$[A-Za-z_]\w*:[A-Za-z]/.exec(shellActiveText(command));
  return hit ? hit[0] : '';
}

/** main への直接 push。昇格は npm run deploy:main だけが行う。 */
export function directMainPush(command) {
  const text = shellActiveText(command);
  return text.split(/&&|\|\||;|\n/).some((part) => /\bgit\b.*\bpush\b/.test(part) && /(?:^|[\s:/])(?:refs\/heads\/)?main(?:\s|$)/.test(part));
}

/** シェルが解釈する部分を、コマンドの区切り（&& || ; | 改行）で分ける。 */
const shellParts = (command) => shellActiveText(command).split(/&&|\|\||[;|\n]/);
/** `git` の後ろの大域オプション（-C <dir>・-c k=v・--no-pager など）を読み飛ばして、サブコマンドの手前までに一致する。 */
const GIT_HEAD = String.raw`\bgit\b(?:\s+-[cC]\s+\S+|\s+--?[A-Za-z][\w-]*(?:=\S+)?)*\s+`;

/**
 * 共有チェックアウトで禁止している git の操作（CLAUDE.md §3・§10）。並行セッションが同じ作業ツリーと stash を使うので、
 * 散文の規則だけでは 2026-06-11 の事故（他セッションの未 push コミットを壊した）を防げなかった。
 *   stash  … 共有の stash を他セッションが pop する。list / show は読むだけなので通す
 *   addAll … git add -A / --all / . は並行セッションの変更を巻き込む
 */
export function forbiddenGitOps(command) {
  // commit メッセージなど二重引用符の中の「git stash」は操作ではないので、中身を落としてから見る
  const parts = shellParts(String(command ?? '').replace(/"(?:[^"\\]|\\.)*"/g, '""'));
  return {
    stash: parts.some((p) => new RegExp(`${GIT_HEAD}stash\\b(?!\\s+(?:list|show)\\b)`).test(p)),
    addAll: parts.some((p) => new RegExp(`${GIT_HEAD}add\\b(?:\\s+\\S+)*\\s+(?:-A|--all|\\.)(?=\\s|$)`).test(p)),
  };
}

/**
 * `gh pr merge --auto`。develop・main に必須チェックが無いので「緑になったらマージ」の予約にならず、CI の完了前にその場でマージされる
 * （2026-11-07 の PR #1443・2026-11-19 の PR #1666 で 2 回。メモに書いても繰り返したのでフックで止める）。
 */
export function ghAutoMerge(command) {
  return shellParts(String(command ?? '').replace(/"(?:[^"\\]|\\.)*"/g, '""')).some((p) => /\bgh\s+pr\s+merge\b/.test(p) && /\s--auto\b/.test(p));
}

/** develop への push（main への push は directMainPush が止める）。 */
export function pushesToDevelop(command) {
  return shellParts(command).some((p) => new RegExp(`${GIT_HEAD}push\\b`).test(p) && /(?:^|[\s:/])(?:refs\/heads\/)?develop(?:\s|$)/.test(p));
}

/** モデルへ返す止めた理由と、代わりの書き方。 */
export function shellTrapMessage({ trap, mainPush, stash, addAll, autoMerge }) {
  const lines = [];
  if (trap) lines.push(`BLOCK: ${trap} は zsh の修飾子として読まれ、値が壊れる。\${変数} と波括弧で書く。`);
  if (mainPush) lines.push('BLOCK: main へは直接 push しない。npm run deploy:main を使う（検査待ち・push の実体確認・デプロイ待ち・本番確認まで、失敗で止まる）。');
  if (stash) lines.push('BLOCK: git stash は使わない（stash は全セッション共有で、他のセッションが pop して変更を失う）。変更前の版を見るなら git show origin/develop:<path>、退避するならブランチを切って commit する（git switch -c <名前>）。git stash list / show は通す。');
  if (addAll) lines.push('BLOCK: git add -A / --all / . は使わない（並行セッションの変更を巻き込む）。変更したファイルを明示する（git add -- <path> …）。件数が多いときは git add --pathspec-from-file=<一覧>。');
  if (autoMerge) lines.push('BLOCK: gh pr merge --auto は使わない（必須チェックが無いので CI を待たずにその場でマージされる）。自動マージは mcp__ccd_pr__set_auto_merge で予約し、断られたら CI の完了を gh pr checks で確かめてから gh pr merge --squash を実行する。');
  return lines;
}

/** 同じコマンドの中で先に代入した変数（`W=/abs/dir; cd $W`）。値の引用符は外す。 */
export function shellAssignments(command) {
  const vars = {};
  for (const m of String(command ?? '').matchAll(/(?:^|[;&|\n(]\s*)([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s;&|()]+)/g)) {
    vars[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return vars;
}

/** モデルへ返す止めた理由と、代わりの書き方。 */
export function cdScopeMessage(target, reason, projectDir) {
  return [
    `BLOCK: 括弧の外の cd ${target} は、セッションの作業ディレクトリを ${reason} へ移す（DN-0622）。`,
    '以後の相対パスと、起動したサブエージェントの書き込み先がそこへずれる。代わりに次のどれかで書く:',
    '  - 絶対パスで指す（cat /abs/path/file、node /abs/path/script.mjs）',
    '  - git は git -C <dir> …',
    '  - その場所で実行が要るならサブシェル: ( cd <dir> && … )',
    `プロジェクトの直下（${projectDir}）へ戻る cd は通す。`,
  ].join('\n');
}

// ---- check-agent-network（PreToolUse Bash・DN-0558）--------------------------------------------
// ネットから取得してはいけないサブエージェント（運営者の了解なしにファイルを持ち込む）の Bash を止める。
// 2026-10-06 に figure-crop-worker が白書の PDF を curl で無断取得した。agent 定義の一文では守られる保証が無い。
// 種別は hook 入力の agent_type（サブエージェントの中でだけ来る）。親（agent_type 無し）の curl は止めない。

export const NO_NETWORK_AGENTS = new Set(['figure-crop-worker']);

const FETCH_COMMAND = /(?:^|[\s;&|(`$])(curl|wget|aria2c|yt-dlp|Invoke-WebRequest|iwr)(?=\s|$)/;
const FETCH_LIBRARY = /\b(urllib|urlretrieve|requests\.(?:get|post)|httpx|https?\.get)\b|(?:^|[^\w.])fetch\s*\(/;
const REMOTE_URL = /\b(?:https?|ftp):\/\/(?!(?:localhost|127\.0\.0\.1|\[::1\])(?:[:/]|$))/i;

/** コマンドがネットから取得しうるなら理由、無ければ '' */
export function networkFetchReason(command) {
  if (typeof command !== 'string' || !command) return '';
  const tool = command.match(FETCH_COMMAND);
  if (tool) return `取得コマンド ${tool[1]}`;
  const lib = command.match(FETCH_LIBRARY);
  if (lib) return `取得ライブラリ ${(lib[1] || 'fetch(').trim()}`;
  if (REMOTE_URL.test(command)) return '外部 URL';
  return '';
}

/** 禁止対象のサブエージェントがネットから取得しようとしているなら理由、無ければ '' */
export function agentNetworkViolation({ agentType, command }) {
  if (!agentType || !NO_NETWORK_AGENTS.has(agentType)) return '';
  return networkFetchReason(command);
}

export function agentNetworkMessage(agentType, reason) {
  return [
    `BLOCK: ${agentType} はネットからファイルを取得しない（${reason}・DN-0558）。`,
    'ファイルのダウンロードは運営者の了解が要る。手元（sourceCandidates・sourceRoots）に無ければ source-unavailable にし、',
    '公開元の URL が分かれば reason に書いて親へ返す。',
  ].join('\n');
}

// ---- record-usage（DN-0789・4 週間の期限付きの計測） ----------------------------------------------
// Skill・Agent の呼び出しと、人が打ったスラッシュコマンドを 1 行ずつ記録する。DN-0798 で使われていない
// エージェント・スキルを選ぶ根拠にし、判断が済んだら hook ごと外す。プロンプトの本文は残さない（コマンド名だけ）。

/**
 * hook の入力から記録する 1 行を作る。記録しないイベントは null。
 * @param {object|null} json hook の stdin JSON
 * @param {Date} now
 */
export function usageRecord(json, now = new Date()) {
  if (!json || typeof json !== 'object') return null;
  const event = json.hook_event_name ?? '';
  const base = {
    at: now.toISOString(),
    session: typeof json.session_id === 'string' ? json.session_id : null,
    fromAgent: typeof json.agent_type === 'string' ? json.agent_type : null,
  };
  if (event === 'PreToolUse') {
    const input = json.tool_input ?? {};
    if (json.tool_name === 'Skill' && typeof input.skill === 'string' && input.skill) {
      return { ...base, kind: 'skill', name: input.skill };
    }
    if (json.tool_name === 'Agent' || json.tool_name === 'Task') {
      const typed = typeof input.subagent_type === 'string' && input.subagent_type !== '';
      const name = typed ? input.subagent_type : 'general-purpose';
      // 呼び出しで明示した model・effort（無ければ null＝定義の frontmatter か既定 CLAUDE_CODE_SUBAGENT_MODEL が効く）。
      // 型なしの委任の割合と、明示の内訳を DN-1246 の比較で読む（scripts/reports/report-agent-usage.mjs）
      const model = typeof input.model === 'string' && input.model ? input.model : null;
      const effort = typeof input.effort === 'string' && input.effort ? input.effort : null;
      return { ...base, kind: 'agent', name, typed, model, effort };
    }
    return null;
  }
  if (event === 'UserPromptSubmit') {
    const m = /^\/([A-Za-z0-9][\w:.-]*)/.exec(typeof json.prompt === 'string' ? json.prompt.trimStart() : '');
    return m ? { ...base, kind: 'command', name: m[1] } : null;
  }
  return null;
}

/** 記録先のファイル（月ごと）。dir は既定 ~/.claude/usage-log（リポジトリの外。git に出さない） */
export function usageLogPath(dir, now = new Date()) {
  return `${dir}/doboku-note-${now.toISOString().slice(0, 7)}.jsonl`;
}
