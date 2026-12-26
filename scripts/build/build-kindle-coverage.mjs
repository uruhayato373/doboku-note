#!/usr/bin/env node
/**
 * build-kindle-coverage.mjs — Kindle の本ごとに、収録している note の原稿の一覧を src/config/kindle-coverage.json に書く。
 * 画面は非公開の原稿の置き場を読まないので、手持ちの重なりの判定（src/lib/owned-materials-data.ts）はこの一覧を使う。
 * npm run refresh-indexes が呼ぶ。古いままだと tests/kindle-coverage.test.mjs が落ちる。
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kindleCoverage } from '../lib/kindle-coverage.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const books = kindleCoverage(REPO_ROOT);
if (!Object.keys(books).length) { console.error('[build-kindle-coverage] 本が 1 冊も読めない'); process.exit(2); }
writeFileSync(resolve(REPO_ROOT, 'src/config/kindle-coverage.json'), `${JSON.stringify(books, null, 2)}\n`);
console.log(`[build-kindle-coverage] ${Object.keys(books).length} 冊`);
