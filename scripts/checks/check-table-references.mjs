/**
 * 宙に浮いた「表N.M」参照ガード — 本文が指す表が実在しないと検知する。
 *
 * 背景: 印刷教材から転記した記事には `（表2.1）` のような参照だけが残り、対応する表も
 *   キャプションも本文に無いものが混じる。読者は存在しない表を探すことになる。
 *   図版側（`図N.M`）は 2026-08-03 に 19 件を解消し、表側は 2026-08-18 に 19 件を解消した。
 *   転記由来の記事を追加すると同型が復活するため機械で止める。
 *
 * 判定:
 *   - 参照 = 本文中の `表N.M`（`表 6.4` のように**空白が入る形**も拾う。図版側で2件見落とした実績あり）
 *   - 解決済み = 同一記事に**キャプション行**が実在する
 *       `**表N.M　…**` / `表N.M：…` など、行頭（太字可）＋区切り（全角空白・空白・コロン）
 *   - 表の中身が markdown 表か箇条書きかは**問わない**。モバイル可読性のため箇条書きへ
 *     変換済みの表があり、`|` の有無で測ると誤検知する（2026-08-18 に実測で確認）
 *   - alt="..." 内の言及と、`図表N.M`（外部テキストの引用形）は本文参照ではないので無視する
 *
 * Usage:
 *   node scripts/checks/check-table-references.mjs            全記事
 *   node scripts/checks/check-table-references.mjs --staged   staged された記事のみ（pre-commit）
 *   node scripts/checks/check-table-references.mjs --list     一覧を出すだけ（exit 0）
 */
import { readFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { REPO_ROOT as ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { toPosix } from '../lib/posix-path.mjs';

/**
 * staged のパス（リポジトリ相対・/ 区切り）が、この検査の対象の記事か。対象の決め方は全量の listArticles と同じ。
 * 2026-11-13 まで正規表現の先頭が「バックスラッシュ＋content」（バックスラッシュ＋c＋o は制御文字）で実在のパスに
 * 一度も一致せず、commit 時は毎回 0 件の検査で通っていた。
 */
export function isStagedArticlePath(path) {
  return /^content\/site\/.+\/[^/]+\.(mdx|md)$/.test(path) && !path.includes("/img/") && !path.startsWith("content/site/standards-library/") && !path.startsWith("content/site/standards-articles/");
}

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const POSTS = SITE_CONTENT_ROOT;
const staged = __argv.includes("--staged");
const listOnly = __argv.includes("--list");

// 「図表N.M（社会環境管理 標準テキスト）」は**外部テキストの引用**であって本文内の表を指さない。
// 直前の「図」を除外しないと総監キーワードページで誤検知する（2026-08-18 実測 2 件）。
// 「付表N.M」も別冊（北海道開発局の道路・河川工事仕様書「6 付表」）の表を指す原文の参照で、記事内の表ではない
// （北海道開発局独自 2-2 の「付表5.5-2、5-3 及び 5-4 によることとする」。2026-10-19）。
const REF_RE = /(?<![図付])表[ 　]*(\d+\.\d+)/g;
// キャプション行: 行頭（太字可）に 表N.M があり、直後が区切り文字
const capRe = (n) =>
  new RegExp(`^\\s*(\\*\\*)?表[ 　]*${n.replace(".", "\\.")}(?!\\d)[ 　\\t:：]`, "m");

function listArticles() {
  return listFiles(POSTS, { ext: [".mdx", ".md"], allowMissing: true }).filter((full) => {
    const p = toPosix(relative(POSTS, full));
    // standards-library は原本の逐語文字起こし。別分冊の「表N.M」参照も原文どおり保持するため、
    // 編集記事向けの「同一記事内にキャプション必須」規則を適用しない。そこから生成した章記事（standards-articles）も
    // 本文は原文のままで、「舗装施工便覧 表3.3.17」のような他の図書の表への参照を含むので同じく対象外。
    return /\/[^/]+\.(mdx|md)$/.test(p) && !p.includes("/img/") && !p.startsWith("standards-library/") && !p.startsWith("standards-articles/");
  });
}

function stagedArticles() {
  let out = "";
  try {
    out = execFileSync("git", ["-c", "core.quotepath=false", "diff", "--cached", "--name-only", "--diff-filter=ACM"], {
      cwd: ROOT,
      encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  } catch {
    return null;
  }
  return out
    .split("\n")
    .map((l) => l.trim().replace(/\\/g, "/"))
    .filter(isStagedArticlePath)
    .map((l) => join(ROOT, l));
}

// staged のときは staged の記事だけを読む。先に content/site の全ファイル（6,000 超）を列挙しない（DN-1141）
let articles;
if (staged) {
  const s = stagedArticles();
  if (s === null) {
    console.log("[check-table-references] staged 取得不可のためスキップ");
    __exit(0);
  }
  articles = s.filter((p) => existsSync(p));
} else {
  articles = listArticles();
}

const dangling = [];
let refTotal = 0;
let checked = 0;

for (const file of articles) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  checked += 1;
  const body = text.replace(/alt="[^"]*"/g, "");
  const refs = new Set();
  for (const m of body.matchAll(REF_RE)) refs.add(m[1]);
  if (refs.size === 0) continue;
  refTotal += refs.size;
  for (const n of [...refs].sort()) {
    if (!capRe(n).test(body)) {
      // 先に区切りを正規化してから ROOT を剥がす。逆順だと Windows で ROOT+'/' が
      // 当たらず、出力が絶対パスのままになる（判定には影響しないが読みにくい）。
      dangling.push({ file: file.replace(/\\/g, "/").replace(ROOT.replace(/\\/g, "/") + "/", ""), ref: n });
    }
  }
}

// 検査ゼロを無言の PASS にしない（CLAUDE.md §9）。対象数と実検査数を必ず出す。
console.log(
  `[check-table-references] 記事 ${checked} 件を実検査 / 表参照 ${refTotal} 件 / 未解決 ${dangling.length} 件`,
);

if (dangling.length === 0) {
  console.log("[check-table-references] ✓ すべての「表N.M」参照にキャプションが実在");
  __exit(0);
}

for (const d of dangling) console.error(`  ${d.file}  表${d.ref} を指すキャプションが無い`);
console.error(
  "\n対処は 3 択: ①実体があるならキャプション `**表N.M　見出し**` を与える" +
    " ②中身が本文に散文/箇条書きであるならポインタ `（表N.M）` を外す" +
    " ③表そのものに価値があるなら起こす（CLAUDE.md §2「2軸比較のみ・4列以上禁止」に従う）\n",
);
__exit(listOnly ? 0 : 1);
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
