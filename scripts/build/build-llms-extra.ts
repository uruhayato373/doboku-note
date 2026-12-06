/**
 * build-llms-extra.ts — llms-full.txt に載せる「記事以外のページ」（無料ツール・基準書の章）の一覧を作る。
 *
 * なぜ要るか: llms-full.txt は記事（doc-meta-index）だけを載せていて、AI アシスタントからの着地が多い
 * 基準書の章と過去問の演習ツールが 0 件だった（2026-12-06）。ツールの一覧（src/lib/tools.ts）と章の
 * 索引可否（src/lib/standards-articles.ts）はサイトの TS が正本なので、同じ関数で一覧を作って JSON に出し、
 * build-llms-txt.mjs が読む。判定をスクリプト側に複製しない。
 *
 * 出力: src/config/llms-extra.json（生成物・Git 管理外）。
 * 章は「自分の章ページを持ち、検索に載せる章」だけ（noindex の章は載せない）。
 *
 * 使い方: npm run build-llms-txt が先にこれを回す。
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from '@/lib/tools';
import { getStandardDocuments } from '@/lib/standards';
import { getStandardChapters, hasOwnStandardChapterPage, isStandardChapterIndexable, isStandardChapterMerged } from '@/lib/standards-articles';

const OUT = join(process.cwd(), 'src/config/llms-extra.json');

const tools = TOOLS.map((t) => ({ path: t.href, title: t.title, description: t.desc }));

const standards: { path: string; title: string; description: string }[] = [];
let chaptersSeen = 0;
for (const document of getStandardDocuments()) {
  if (isStandardChapterMerged(document.agencyId, document.documentId)) continue;
  for (const chapter of getStandardChapters(document.agencyId, document.documentId)) {
    chaptersSeen += 1;
    if (!hasOwnStandardChapterPage(document, chapter) || !isStandardChapterIndexable(document, chapter)) continue;
    standards.push({
      path: `/standards/${document.agencyId}/${document.documentId}/${chapter.chapterId}`,
      title: `${document.title} ${chapter.title}`,
      description: `${document.title}（${document.agencyName}）の「${chapter.title}」の本文と解説。`,
    });
  }
}
standards.sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));

if (tools.length === 0 || standards.length === 0) {
  console.error(`[build-llms-extra] ツール ${tools.length} 件・基準書の章 ${standards.length} 件（見た章 ${chaptersSeen}）。検査不成立`);
  process.exit(2);
}
writeFileSync(OUT, `${JSON.stringify({ tools, standards }, null, 2)}\n`);
console.log(`[build-llms-extra] ツール ${tools.length} 件・基準書の章 ${standards.length} 件（見た章 ${chaptersSeen}・索引に載せない章は除く）`);
