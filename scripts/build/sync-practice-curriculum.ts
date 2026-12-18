#!/usr/bin/env tsx
// 土木公務員の実務テキストで公開した記事を実務カテゴリに補う。先に記事索引を更新する。
// 既存の分類は移動・削除しない。追加時は category-curriculum.json の差分も記事と一緒に確認する。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DocMeta } from '../../src/lib/docs';
import { municipalTextbook } from '../../src/lib/practice-textbook';
import { addPracticeLessons } from '../lib/practice-curriculum';
import { readDocMetaIndex } from '../lib/doc-meta-index.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const path = join(REPO_ROOT, 'src/config/category-curriculum.json');
const curriculum = JSON.parse(readFileSync(path, 'utf8'));
const index: Record<string, Pick<DocMeta, 'title' | 'category' | 'published' | 'hideFromCategory'>> = readDocMetaIndex(REPO_ROOT).docs;
const docs = Object.entries(index).filter(([, doc]) => doc.category === 'civil-practice')
  .map(([slug, doc]) => ({ ...doc, slug }));
const book = municipalTextbook(docs);
if (!book) throw new Error('自治体の土木担当の入口記事が見つかりません');
const added = addPracticeLessons(curriculum['civil-practice'].fields.blocks, book.chapters);
if (added.length) writeFileSync(path, JSON.stringify(curriculum, null, 2) + '\n');
console.log(`[sync-practice-curriculum] ${book.lessons.length} 記事を照合、${added.length} 件追加`, ...added);
