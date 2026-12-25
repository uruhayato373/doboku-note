/**
 * frontmatter 必須フィールド漏れ検出スクリプト
 * Monitor tool用: stdoutの各行がイベント通知になる
 *
 * Usage:
 *   node scripts/monitor/check-frontmatter.mjs [interval_sec]
 */

import { readFileSync } from "fs";
import { relative } from "path";
import matter from "gray-matter";
import { REPO_ROOT, SITE_CONTENT_ROOT } from "../lib/repository-paths.mjs";
import { listFiles } from '../lib/fs-walk.mjs';

const CONTENT_DIR = SITE_CONTENT_ROOT;
const REQUIRED_FIELDS = ["title", "description", "category", "tags", "published"];
const INTERVAL = (parseInt(process.argv[2]) || 60) * 1000;

function scanMdxFiles(dir) {
  return listFiles(dir, { ext: ".mdx", allowMissing: true, followLinks: true });
}

function checkFrontmatter() {
  const files = scanMdxFiles(CONTENT_DIR);
  const issues = [];

  for (const file of files) {
    try {
      const raw = readFileSync(file, "utf-8");
      const { data } = matter(raw);
      const missing = REQUIRED_FIELDS.filter((k) => data[k] === undefined);
      if (missing.length > 0) {
        issues.push({ file, missing });
      }
    } catch {
      issues.push({ file, missing: ["PARSE_ERROR"] });
    }
  }

  if (issues.length > 0) {
    console.log(`FRONTMATTER ISSUES: ${issues.length} file(s)`);
    for (const { file, missing } of issues.slice(0, 15)) {
      console.log(`  ${relative(REPO_ROOT, file).split("\\").join("/")}: missing ${missing.join(", ")}`);
    }
    if (issues.length > 15) {
      console.log(`  ... and ${issues.length - 15} more`);
    }
  }
}

console.log(
  `Monitoring frontmatter (${REQUIRED_FIELDS.join(", ")}) every ${INTERVAL / 1000}s...`
);

// 初回即実行
checkFrontmatter();

setInterval(checkFrontmatter, INTERVAL);
