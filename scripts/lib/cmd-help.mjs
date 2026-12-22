/**
 * cmd-help の判定（純関数・依存ゼロ）。package.json の scripts と、各スクリプトの冒頭コメントからコマンドの用途を引く。
 *
 * なぜ要るか: コマンドの用途と罠は `.claude/knowledge/reference/commands.md`（144KB）に手で写していた。スクリプトを足す・直すたびに
 * 文書も直す必要があり、14 日で 62 回変更していた（2026-11-11）。写しを持たず、原本（package.json と冒頭コメント）から引く。
 * check-command-guidance が「script の起動するファイルに冒頭コメントがある」を検査するので、同じ関数をここに置く。
 */

/** npm script のコマンド文字列から、最初に起動するスクリプトのパスを返す（node / tsx / npx tsx）。無ければ null。 */
export function scriptFile(command) {
  const m = /(?:^|&&\s*|\|\|\s*|;\s*|\s)(?:node|tsx|npx tsx)\s+(?:--[\w=-]+\s+)*([.\w/-]+\.(?:mjs|cjs|js|ts|mts))/.exec(String(command ?? ''));
  return m ? m[1] : null;
}

/**
 * ソースの冒頭コメントを返す。shebang と空行を飛ばし、最初の `/* … *\/` か、連続する `//` の行を読む。
 * @returns {{ kind: 'block' | 'line' | 'none', lines: string[], start: number, end: number }}
 *   lines は記号を外した本文。start / end は元の行番号（0 始まり・両端を含む）。none のとき start は差し込む位置、end は start - 1。
 */
export function headerComment(src) {
  const all = String(src).split(/\r?\n/);
  let i = 0;
  if (all[0]?.startsWith('#!')) i = 1;
  while (all[i] !== undefined && all[i].trim() === '') i++;
  const start = i;
  if (/^\s*\/\*/.test(all[i] ?? '')) {
    const lines = [];
    for (; i < all.length; i++) {
      const closed = /\*\//.test(all[i]);
      const text = all[i].replace(/^\s*\/\*+\s?/, '').replace(/\s*\*+\/\s*$/, '').replace(/^\s*\*\s?/, '');
      lines.push(text.trimEnd());
      if (closed) break;
    }
    return { kind: 'block', lines: trimBlank(lines), start, end: Math.min(i, all.length - 1) };
  }
  const lines = [];
  for (; i < all.length && /^\s*\/\//.test(all[i]); i++) lines.push(all[i].replace(/^\s*\/\/\s?/, '').trimEnd());
  if (!lines.length) return { kind: 'none', lines: [], start, end: start - 1 };
  return { kind: 'line', lines: trimBlank(lines), start, end: i - 1 };
}

function trimBlank(lines) {
  const out = [...lines];
  while (out.length && out[0].trim() === '') out.shift();
  while (out.length && out.at(-1).trim() === '') out.pop();
  return out;
}

/**
 * 語（空白区切り・すべて含む・大文字小文字を区別しない）で scripts を検索する。名前に当たったものを先に並べる。
 * @param {{ scripts: Record<string, string>, readFile: (path: string) => string | null, query: string }} input
 * @returns {Array<{ name: string, command: string, file: string | null, header: string[] }>}
 */
export function searchCommands({ scripts, readFile, query }) {
  const terms = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits = [];
  for (const [name, command] of Object.entries(scripts ?? {})) {
    const file = scriptFile(command);
    const src = file ? readFile(file) : null;
    const header = src == null ? [] : headerComment(src).lines;
    const hay = `${name}\n${command}\n${header.join('\n')}`.toLowerCase();
    if (!terms.every((t) => hay.includes(t))) continue;
    hits.push({ name, command, file, header, inName: terms.every((t) => name.toLowerCase().includes(t)) });
  }
  hits.sort((a, b) => Number(b.inName) - Number(a.inName) || a.name.localeCompare(b.name));
  return hits.map(({ inName: _inName, ...rest }) => rest);
}

/**
 * package.json の scripts が起動するファイルのうち、冒頭コメントが無いものを返す（check-command-guidance が使う）。
 * 起動するファイルの無い script（tsc・eslint・npm run の連鎖など）と、リポジトリに無いファイルは数えない。
 * @returns {{ checked: number, missing: Array<{ name: string, file: string }> }}
 */
export function scriptsWithoutHeader({ scripts, readFile }) {
  const missing = [];
  const seen = new Set();
  let checked = 0;
  for (const [name, command] of Object.entries(scripts ?? {})) {
    const file = scriptFile(command);
    if (!file || seen.has(file)) continue;
    const src = readFile(file);
    if (src == null) continue;
    seen.add(file);
    checked += 1;
    if (headerComment(src).kind === 'none') missing.push({ name, file });
  }
  return { checked, missing };
}

/**
 * 「いまどうなっているか」の問い → 答えるコマンド（`npm run cmd -- --state`）。grep や即席の調べで状態を答えて誤る例が続いたので、
 * 問いから 1 つに決まる入口を置く（DN-1353）。語の検索は「状態」だけで 90 件以上当たり、入口にならない。
 * login: 実機（ログイン済みのブラウザ）を開くもの。それ以外は記録・公開情報だけで答える。
 */
export const STATE_COMMANDS = [
  { ask: 'ログインしているか・資格情報があるか', run: 'auth:status -- --all' },
  { ask: '指標は今計測できているか', run: 'metric-status' },
  { ask: '売上の記録は新しいか（note・ココナラ）', run: 'check-sales-freshness' },
  { ask: 'KDP の売上の記録は新しいか', run: 'check-kdp-report-freshness' },
  { ask: '土曜の収集は動いたか', run: 'check-weekly-collect:alive' },
  { ask: 'note の記事は公開中か', run: 'verify-note-status' },
  { ask: 'note の公開中の本文は原稿どおりか', run: 'check-note-sync' },
  { ask: 'note の記事に PDF は付いているか', run: 'check-note-attachments:live' },
  { ask: 'ココナラの出品は正本どおりか', run: 'check-coconala-live' },
  { ask: 'ココナラの受注はどうなっているか', run: 'coconala-orders', login: true },
  { ask: '動画は公開・予約されているか', run: 'verify-video-publication' },
  { ask: 'Instagram は投稿済みか', run: 'ig-status' },
  { ask: 'X の予約は入っているか', run: 'x-sync-status' },
  { ask: 'アフィリエイトは提携中か', run: 'affiliate:status', login: true },
  { ask: '書籍は画像化・文字起こし済みか', run: 'reference-book-status' },
  { ask: '資格の日程・統計は照合済みか', run: 'exam-ssot-status' },
  { ask: '画像・PDF の実体はどこかにあるか', run: 'check-asset-storage' },
  { ask: 'カードは着手中か・待ちか', run: 'backlog -- status' },
  { ask: 'CI は続けて落ちていないか', run: 'ci:stats' },
  { ask: 'ディスクと worktree は片付いているか', run: 'check-disk-hygiene' },
];
