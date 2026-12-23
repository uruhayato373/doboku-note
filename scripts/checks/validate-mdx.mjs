/**
 * MDX一括コンパイル検証スクリプト
 *
 * 全MDXファイルを @mdx-js/mdx でコンパイルし、エラーを検出する。
 * npm run build（2-5分）より高速。ファイルを worker に分けて並列にコンパイルする
 * （1 件ずつ順に処理すると CI で 180 秒の上限に達した・DN-1531）。
 * worker の失敗と検査件数の不足は合格にしない（exit 1）。
 *
 * Usage:
 *   npm run validate-mdx              # 全ファイル検証
 *   node scripts/checks/validate-mdx.mjs path/to/file.mdx  # 単一ファイル
 */

import { readdirSync, readFileSync, statSync, existsSync } from "fs";
import { availableParallelism } from "os";
import { join, relative } from "path";
import { isMainThread, parentPort, Worker, workerData } from "worker_threads";
import matter from "gray-matter";
import { compileMDX } from "next-mdx-remote/rsc";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import { checkLineEndings as detectLineEndingIssue } from "../lib/line-endings.mjs";
import { REPO_ROOT, SITE_CONTENT_ROOT } from "../lib/repository-paths.mjs";

const CONTENT_DIR = SITE_CONTENT_ROOT;
const MAX_WORKERS = 4;
const MIN_FILES_PER_WORKER = 50;

// ── File scanner (from generate-search-index.mjs) ──

function scanMdxFiles(dir, files = []) {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      scanMdxFiles(fullPath, files);
    } else if (entry.endsWith(".mdx")) {
      files.push(fullPath);
    }
  }
  return files;
}

// ── Line ending check ──

// 検査ロジックは scripts/lib/line-endings.mjs（単一 SSOT・tests/line-endings.test.mjs で固定）
function checkLineEndings(content, filePath) {
  const issue = detectLineEndingIssue(content);
  return issue ? issue.message : null;
}

// ── MDX compile check (uses next-mdx-remote for parity with actual rendering) ──

async function compileMdx(content) {
  await compileMDX({
    source: content,
    options: {
      mdxOptions: {
        remarkPlugins: [remarkMath, remarkGfm],
        rehypePlugins: [rehypeKatex],
      },
    },
  });
}

// ── Validation ──

async function validateFiles(files) {
  const errors = [];
  let checked = 0;
  for (const file of files) {
    checked++;
    try {
      const raw = readFileSync(file, "utf-8");
      const lineEndingError = checkLineEndings(raw, file);
      if (lineEndingError) {
        errors.push({ file, error: lineEndingError });
        continue; // Skip compile if line endings are broken
      }
      const { content } = matter(raw);
      await compileMdx(content);
    } catch (e) {
      const msg = e.message || "Unknown error";
      // Extract the meaningful part of the error (skip the [next-mdx-remote] prefix)
      const meaningful = msg.replace(/^\[next-mdx-remote\] error compiling MDX:\s*/i, "").split("\n")[0];
      errors.push({ file, error: meaningful || msg.split("\n").slice(0, 3).join(" ") });
    }
  }
  return { checked, errors };
}

function runWorker(files) {
  return new Promise((resolve, reject) => {
    let result = null;
    const worker = new Worker(new URL(import.meta.url), { workerData: { files } });
    worker.on("message", (message) => { result = message; });
    worker.on("error", reject);
    worker.on("exit", (code) => {
      if (code === 0 && result) resolve(result);
      else reject(new Error(`worker が結果を返さずに終了した（exit ${code}）`));
    });
  });
}

// ── Main ──

async function main() {
  const args = process.argv.slice(2);
  const scanAll = args.length === 0;
  let files;

  if (args.length > 0) {
    // Validate specific files
    files = args.filter((f) => existsSync(f));
  } else {
    // Validate all MDX files
    files = scanMdxFiles(CONTENT_DIR);
  }
  if (files.length === 0) {
    console.error(scanAll ? "検査対象の MDX が 0 件（検査不成立）" : "No valid files provided.");
    process.exit(1);
  }

  const workers = Math.max(1, Math.min(MAX_WORKERS, availableParallelism(), Math.ceil(files.length / MIN_FILES_PER_WORKER)));
  console.log(`Validating ${files.length} MDX files (${workers} workers)...\n`);

  // 重い記事は同じフォルダに固まるので、連続した範囲でなく 1 件おきに配る
  const chunks = Array.from({ length: workers }, (_, n) => files.filter((_file, i) => i % workers === n));
  const results = workers === 1 ? [await validateFiles(files)] : await Promise.all(chunks.map(runWorker));
  const errors = results.flatMap((r) => r.errors);
  const checked = results.reduce((sum, r) => sum + r.checked, 0);
  if (checked !== files.length) {
    console.error(`検査件数が合わない: 対象 ${files.length} 件 / 実検査 ${checked} 件（検査不成立）`);
    process.exit(1);
  }

  // ── Results ──

  console.log(`\n${"=".repeat(60)}`);

  if (errors.length === 0) {
    console.log(`✓ All ${checked} MDX files validated successfully.`);
    process.exit(0);
  } else {
    console.error(`✗ ${errors.length} error(s) found:\n`);
    for (const { file, error } of errors) {
      // 全件走査のときは従来どおりリポジトリ相対で出す（引数で渡したファイルはそのまま）
      console.error(`  ${scanAll ? relative(REPO_ROOT, file).split("\\").join("/") : file}`);
      console.error(`    → ${error}\n`);
    }
    process.exit(1);
  }
}

if (isMainThread) {
  main().catch((e) => {
    console.error(`検査を完了できなかった: ${e.message}`);
    process.exit(1);
  });
} else {
  parentPort.postMessage(await validateFiles(workerData.files));
}
