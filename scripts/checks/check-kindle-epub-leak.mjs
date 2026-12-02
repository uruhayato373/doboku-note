#!/usr/bin/env node
/**
 * check-kindle-epub-leak.mjs — 配布 EPUB に「原稿の素」が漏れていないか検査する
 * ---------------------------------------------------------------------------
 * なぜ要るか（2026-08-12 実際に発生）:
 *   scripts/kindle-dist/ の 3 冊（e-02 / g-01 / g-02）で、章タイトルが `article.mdx` のまま出力され、
 *   本文冒頭に YAML frontmatter（title:/seoTitle:/tags: …）がそのまま印字されていた。
 *   e-02 は **その状態で Amazon の審査に出ていた**（status: in_review）。
 *
 *   真因は**ソース MDX の BOM**。先頭に U+FEFF があると frontmatter の `^---` が外れ、
 *   ビルダは title を拾えずファイル名へフォールバックし、frontmatter を本文として流し込む。
 *   BOM は目視できず、`file` コマンドでしか気づけないため、機械で止める必要がある。
 *
 * 検査:
 *   1. dist の全 EPUB を展開し、OEBPS/*.xhtml に `article.mdx` / `seoTitle:` が出ないこと
 *   2. ソース MDX（content/site/**）に BOM が無いこと（上流での再発を止める）
 *   検査対象が 0 件なら「検査不成立」として exit 1（緑と区別する）
 *
 * 使い方:
 *   node scripts/checks/check-kindle-epub-leak.mjs            # EPUB + ソース BOM
 *   node scripts/checks/check-kindle-epub-leak.mjs --bom-only # BOM だけ（展開しないので速い）
 *   node scripts/checks/check-kindle-epub-leak.mjs --bom-only --staged # staged の .mdx の BOM だけ（pre-commit 用）
 * exit: 0=健全 / 1=漏れ or BOM or 検査不成立
 * ---------------------------------------------------------------------------
 */
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { listFiles } from '../lib/fs-walk.mjs';
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const BOM_ONLY = __argv.includes('--bom-only');
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const LEAKS = [
  { re: /article\.mdx/, why: '章タイトルがソースのファイル名のまま（frontmatter の title を拾えていない）' },
  { re: /seoTitle:/, why: 'YAML frontmatter が本文として印字されている' },
  // 2026-11-29: 2級一次の年度の巻で、本文中の import 行がそのまま印字された
  { re: /\bimport \w+ from [^<]*@\//, why: 'MDX の import 行が本文として印字されている' },
  // 2026-09-23: note 原稿の記入例 `〇〇` がレンダラ未対応で記号のまま印字されていた（i-01 554・i-11 848 箇所）
  // 対象はインラインの `x` だけ（``` のフェンスは d-00/d-01/e-02 に既存の別欠陥があり、別タスクで扱う）
  { re: /`[^`<\n]+`/, why: 'markdown のインライン code（`x`）が記号のまま印字されている（kindle-md の inlineMd を確認）' },
];

const errors = [];

// --- 1. ソース MDX の BOM ---
// --staged（pre-commit）は staged の .mdx だけを読む。全 MDX（1,600 本超）を毎回開かない（DN-1141）。全量は CI が見る。
// staged に .mdx が無い commit（図だけの変更など）は 0 件で、検査不成立ではない。
const STAGED = __argv.includes('--staged');
const mdx = STAGED
  ? execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR', '--', 'content/site'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter((f) => f.endsWith('.mdx') && existsSync(f))
  : listFiles('content/site', { ext: '.mdx', allowMissing: true });
if (!STAGED && mdx.length === 0) errors.push('MDX 走査が 0 件（検査不成立）');
const bom = mdx.filter((f) => readFileSync(f).subarray(0, 3).equals(BOM));
for (const f of bom) errors.push(`BOM 付き MDX（frontmatter が壊れる）: ${f}`);
console.log(`[check-kindle-epub-leak] MDX ${mdx.length} 件を実検査${STAGED ? '（staged）' : ''} / BOM ${bom.length} 件`);

// --- 2. 配布 EPUB の漏れ ---
let notHydrated = false;
if (!BOM_ONLY) {
  const dist = 'scripts/kindle-dist';
  const epubs = existsSync(dist) ? readdirSync(dist).filter((f) => f.endsWith('.epub')) : [];
  // 配布 EPUB は private R2 に退避してあり git に無い（DN-0562）。0 冊は「手元へ取り戻していない」で、壊れではないが合格でもない
  notHydrated = epubs.length === 0;
  if (notHydrated) errors.push('EPUB 走査が 0 件（検査不成立）');
  let scanned = 0;
  for (const name of epubs) {
    const tmp = mkdtempSync(join(tmpdir(), 'epubleak-'));
    try {
      execFileSync('unzip', ['-qo', join(dist, name), '-d', tmp], { stdio: 'ignore' });
      const oebps = join(tmp, 'OEBPS');
      if (!existsSync(oebps)) { errors.push(`${name}: OEBPS が無い`); continue; }
      const pages = readdirSync(oebps).filter((f) => f.endsWith('.xhtml'));
      if (pages.length === 0) { errors.push(`${name}: xhtml が 0 件（検査不成立）`); continue; }
      scanned++;
      for (const p of pages) {
        const html = readFileSync(join(oebps, p), 'utf8');
        for (const { re, why } of LEAKS) {
          if (re.test(html)) errors.push(`${name}/${p}: ${why}`);
        }
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  console.log(`[check-kindle-epub-leak] EPUB ${scanned}/${epubs.length} 冊を実検査`);
}

if (errors.length) {
  console.error('[check-kindle-epub-leak] NG');
  for (const e of errors.slice(0, 40)) console.error(`- ${e}`);
  if (errors.length > 40) console.error(`- ほか ${errors.length - 40} 件`);
  if (notHydrated && errors.length === 1) {
    // 「worktree だから」「以前から」で素通りさせない: 取り戻して検査を成立させる（CI は ci.yml が取り戻す）
    console.error('  手元に配布 EPUB が無い: npm run asset-hydrate -- --group kindle-dist で private R2 から取り戻してから再実行する');
    console.error('  （asset-hydrate が空き容量不足で止まるときは npm run check-disk-hygiene で空きを作る）');
  } else {
    console.error('  修正: BOM を除去 → 該当 spec を再ビルド → node scripts/kindle/sync-kindle-dist.mjs <id>');
  }
  __exit(1);
}
console.log('[check-kindle-epub-leak] ✓ 原稿の素の漏れ・BOM ともに無し');
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
