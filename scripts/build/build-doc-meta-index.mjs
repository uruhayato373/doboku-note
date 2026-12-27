#!/usr/bin/env node
/**
 * Doc Meta Index Builder
 *
 * 全 MDX の frontmatter を走査し、静的メタデータインデックスを
 * src/config/doc-meta-index.json に出力する。
 *
 * ランタイムの getDocMeta() / getDocsMetaByCategory() はこの JSON を
 * 直接 import して使用する（ファイル I/O ゼロ）。
 *
 * Usage:
 *   node scripts/build/build-doc-meta-index.mjs
 *   node scripts/build/build-doc-meta-index.mjs --ci   # git 日付フォールバックが1件でも
 *                                                          # 発生したら案内を出して exit 1
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { loadGitDates, lookupGitDates } from '../lib/git-dates.mjs';
import { buildAliasMap, normalizeTags } from '../lib/content-taxonomy.mjs';
import { collectPublishedDocs } from '../lib/published-docs.mjs';
import { writeJsonIfChanged } from '../lib/write-generated.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { studyRefs } from '../../src/lib/exam-study-links.mjs';
import { articleLaws } from '../../src/lib/egov-links.mjs';

const TAG_ALIASES = buildAliasMap(JSON.parse(readFileSync(join(ROOT, 'src/config/tags.json'), 'utf8')));
const OUT_PATH = join(ROOT, 'src/config/doc-meta-index.json');
const CI_MODE = process.argv.includes('--ci');
// 記事が引く法令（本文の e-Gov へのリンク）。記事末の「同じ法令を扱う記事」が読む（content-taxonomy.md §6-3）
const EGOV_LAWS = readDataset(ROOT, 'config.egov-laws').laws;

// MDX の列挙・slug 規則（Convention A/B）・published: false の除外は
// scripts/lib/published-docs.mjs が唯一の実装（テストも同じ関数で MDX を直接読む）。

// ── メイン処理 ─────────────────────────────────────────────────

function main() {
  const { total, unpublished, docs: publishedDocs } = collectPublishedDocs(ROOT);
  console.log(`[doc-meta] ${total} MDX を走査`);

  // git log 全体走査で created / dateModified を上書き（frontmatter の値より優先）
  // git は frontmatter が欠けたときだけの保険。呼ばれなければ履歴に触れない。
  let _gitDates = null;
  let gitFallbackCount = 0;
  const gitFallbackFiles = [];
  const gitDatesLazy = () => {
    if (!_gitDates) {
      console.log('[doc-meta] frontmatter に日付が無いファイルがあるため git-dates を読み込む');
      _gitDates = loadGitDates();
    }
    return _gitDates;
  };

  const docs = {};
  const byCategory = {};
  const reviewLinks = [];

  for (const { slug, filePath, data } of publishedDocs) {
    // frontmatter を正規化して格納（slug はキーなので含めない）
    const meta = {
      title: data.title || '',
      description: data.description || '',
      ...data,
      published: data.published !== false,
    };

    // タグは正規表記（tags.json の canonical）へ揃える（content-taxonomy.md §5）。
    // 別名（英語 slug・表記揺れ）で書かれた記事は raw を tagsRaw に残し、runtime は canonical だけを見る。
    if (Array.isArray(data.tags)) {
      const n = normalizeTags(data.tags, TAG_ALIASES);
      if (n.aliased.length || n.tags.length !== data.tags.length) meta.tagsRaw = data.tags;
      meta.tags = n.tags;
    }

    // Date オブジェクトを文字列に変換（JSON シリアライズ対応）。
    // 日付フィールドは **YYYY-MM-DD** に揃える——gray-matter は YAML の裸の日付を
    // Date にパースするので、そのまま toISOString() すると
    // `2026-06-02` が `2026-06-02T00:00:00.000Z` になり、sitemap lastmod と
    // JSON-LD datePublished の書式が全ページで変わってしまう（2026-08-22 実測）。
    const DATE_ONLY_KEYS = new Set(['created', 'dateModified', 'publishedAt', 'updatedAt', 'lastRewrittenAt']);
    for (const [key, value] of Object.entries(meta)) {
      if (value instanceof Date) {
        meta[key] = DATE_ONLY_KEYS.has(key) ? value.toISOString().slice(0, 10) : value.toISOString();
      }
    }

    // 日付は **frontmatter が真実源**（2026-08-22 に反転）。
    //
    // 以前は git log の値で無条件に上書きしていた。frontmatter が誰にも更新されず
    // 実測 1,117 件中 1,040 件が古びていたためで、診断としては正しかった。だが
    // **公開 SEO 信号（sitemap lastmod / JSON-LD datePublished）がリポジトリ基盤に依存する**
    // 副作用が大きすぎた——リネーム・移行・履歴書換えのたびに 1,117 ページの日付が黙って動き
    // （2026-08-18 の情報アーキテクチャ移行で全 1,084 記事が created まで巻き戻った）、
    // ビルドが全履歴を要求するので shallow clone も履歴の切り詰めもできなかった。
    //
    // 正しい形は「commit 時に frontmatter へ書き、ビルドは frontmatter だけを読む」。
    // git は **frontmatter が欠けているときだけの保険**で、通常のビルドでは一切呼ばない
    // （loadGitDates は遅延ロード。呼ばれた件数は最後にサマリへ出す）。
    const relPath = relative(ROOT, filePath);
    if (!meta.created) meta.created = meta.publishedAt || null;
    if (!meta.dateModified) meta.dateModified = meta.updatedAt || null;
    if (!meta.created || !meta.dateModified) {
      const gd = lookupGitDates(gitDatesLazy(), relPath);
      if (gd) {
        if (!meta.created) meta.created = gd.created;
        if (!meta.dateModified) meta.dateModified = gd.dateModified;
        gitFallbackCount += 1;
        gitFallbackFiles.push({ slug, relPath });
      }
    }

    // 法令の ID（e-Gov の写しにある法令だけ・本文に初めて出た順）。法令はタグにしない（04_情報アーキテクチャ.md「法令ページ」）
    const raw = readFileSync(filePath, 'utf8');
    const laws = articleLaws(raw, EGOV_LAWS);
    // 公開テキスト本文のリンクを正本にする。逆引き用の対応を手で二重管理しない。
    if (data.category === 'administrative-scrivener' && data.group === 'textbook') {
      for (const { exam, ...ref } of studyRefs(raw)) {
        reviewLinks.push({ target: `${data.category}-primary-${exam}`, ref: { ...ref, slug } });
      }
    }
    // 法令の解説を兼ねる記事（explainsLaw）は、本文がリンクしていなくてもその法令を引く記事に数える（先頭に置く）
    const lawIds = [...new Set([...(meta.explainsLaw && EGOV_LAWS[meta.explainsLaw] ? [meta.explainsLaw] : []), ...laws.map((law) => law.lawId)])];
    if (lawIds.length) {
      meta.lawIds = lawIds;
      // 条の番号（法令ページの「よく引かれる条」が数える）。条を引いていない法令は入れない
      const lawArticles = Object.fromEntries(laws.filter((law) => law.articles.length).map((law) => [law.lawId, law.articles.map((a) => a.article)]));
      if (Object.keys(lawArticles).length) meta.lawArticles = lawArticles;
    }

    docs[slug] = meta;

    // カテゴリ別カウント
    const cat = data.category || '_uncategorized';
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }

  // 全記事の走査後に解決する。相手側も公開されている組だけを残す。
  for (const { target, ref } of reviewLinks) {
    const exam = docs[target];
    if (exam?.group === 'primary') (exam.studyLinks ??= []).push(ref);
  }

  const published = Object.keys(docs).length;

  // 「git を一度も呼ばずに済んだ」ことを可視化する。件数が増えていたら
  // frontmatter への書き込み（pre-commit）が効いていない合図。
  if (gitFallbackCount === 0) {
    console.log('[doc-meta] 日付はすべて frontmatter から解決（git 履歴に触れていない）');
  } else {
    console.warn(`[doc-meta] frontmatter に日付が無く git へフォールバックした: ${gitFallbackCount} 件`);
    for (const f of gitFallbackFiles.slice(0, 10)) console.warn(`    ${f.relPath}`);
    console.warn('    → node scripts/maint/backfill-mdx-dates.mjs で frontmatter へ書き込むこと');

    // --ci: git フォールバックは「ビルドが git 履歴に依存している」証拠そのもの
    // （shallow clone・履歴書換え・リネームで公開 SEO 信号が黙って動く。§113-124 のコメント参照）。
    // CI ではこれを許容せず、frontmatter を backfill させてから再実行させる。
    if (CI_MODE) {
      console.error('');
      console.error(`[doc-meta] --ci: git フォールバックが ${gitFallbackCount} 件発生したため中断します`);
      console.error('  対象 slug:');
      for (const f of gitFallbackFiles) console.error(`    ${f.slug}`);
      console.error('  → node scripts/maint/backfill-mdx-dates.mjs を実行してから再試行してください');
      process.exit(1);
    }
  }

  // slug 順でソート（決定論的出力）
  const sorted = {};
  for (const key of Object.keys(docs).sort()) {
    sorted[key] = docs[key];
  }

  const output = {
    version: 1,
    generated_at: new Date().toISOString(),
    summary: {
      total,
      published,
      unpublished,
      by_category: byCategory,
    },
    docs: sorted,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeJsonIfChanged(OUT_PATH, output);

  console.log(`[doc-meta] ✓ ${relative(ROOT, OUT_PATH)} に出力`);
  console.log(`  published: ${published}`);
  console.log(`  unpublished (skipped): ${unpublished}`);
  for (const [cat, count] of Object.entries(byCategory).sort()) {
    console.log(`  ${cat}: ${count}`);
  }
}

main();
