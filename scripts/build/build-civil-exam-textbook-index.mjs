#!/usr/bin/env node
// scripts/build/build-civil-exam-textbook-index.mjs
//
// 1級・2級 土木施工管理技士 (civil-construction-1, civil-construction-2) の
// 過去問⇔教材相互リンクインデックスを生成。
//
// 入力:
//   - content/site/civil-construction-{1,2}/primary-*/article.mdx
//   - content/site/civil-construction-{1,2}/secondary-*/article.mdx
//   - content/site/civil-construction-{1,2}/textbook-*/article.mdx
//   - content/site/civil-construction-{1,2}/guide-*/article.mdx
//
// 出力（カテゴリごとに別ファイル、後方互換のため 1級は既存ファイル名を維持）:
//   - src/config/civil-exam-textbook-index.json       (1級)
//   - src/config/civil-exam-textbook-index-2.json     (2級、2級ディレクトリが存在する場合のみ生成)
//
//     {
//       "questionToTextbooks": {
//         "primary-r07-a": {
//           "問題-1": [
//             { "slug": "textbook-leveling", "title": "水準測量", "score": 0.85 }
//           ]
//         }
//       },
//       "textbookToQuestions": {
//         "textbook-leveling": [
//           { "examSlug": "primary-r07-a", "section": "問題-1", "anchor": "問題-no1", "examTitle": "..." }
//         ]
//       },
//       "meta": { ... }
//     }
//
// AdSense 不合格対策プラン P1-1。詳細: /Users/minamidaisuke/.claude/plans/gentle-questing-sketch.md
// 2級対応: 2026-05-28 (Phase 0 一括追加)
//
// Usage:
//   node scripts/build/build-civil-exam-textbook-index.mjs                # 1級・2級 両方
//   node scripts/build/build-civil-exam-textbook-index.mjs --category=civil-construction-1
//   node scripts/build/build-civil-exam-textbook-index.mjs --verbose
//   node scripts/build/build-civil-exam-textbook-index.mjs --dry-run     # 書き出さない

import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import matter from 'gray-matter';
import { writeJsonIfChanged } from '../lib/write-generated.mjs';
import { isUnpublishedMdx } from '../lib/mdx-published.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { generateHeadingId } from '../../src/lib/heading-id.mjs';

const VERBOSE = process.argv.includes('--verbose');
const DRY_RUN = process.argv.includes('--dry-run');
const CATEGORY_ARG = (process.argv.find((a) => a.startsWith('--category=')) || '').replace('--category=', '');

const CATEGORY_CONFIGS = [
  { category: 'civil-construction-1', outFile: 'civil-exam-textbook-index.json' },
  { category: 'civil-construction-2', outFile: 'civil-exam-textbook-index-2.json' },
];

function collectMdx(dir) {
  // 直下のディレクトリの article.mdx だけ（dir 直下のファイルと孫以下は含めない）
  return listFiles(dir, { maxDepth: 1, followLinks: true, match: (path, name) => name === 'article.mdx' && dirname(path) !== join(dir) })
    .map((path) => ({ slug: basename(dirname(path)), path }));
}

function extractKeywords(text) {
  // 日本語の名詞句を雑に抽出（カタカナ連続・漢字連続・カタカナ+漢字）
  // 短すぎる単語（2 字以下）は除外、長すぎるもの（15 字以上）も除外
  const matches = text.matchAll(/[一-龯々ヵヶ]{3,15}|[ァ-ヶー]{3,15}/g);
  const set = new Set();
  for (const m of matches) {
    set.add(m[0]);
  }
  return [...set];
}

function buildTextbookIndex(textbooks) {
  // 各 textbook の「キーワード集合」を作る（タイトル + shortTitle + subtitle + tags + H2/H3）
  const idx = [];
  for (const { slug, path } of textbooks) {
    const raw = readFileSync(path, 'utf-8');
    const { data, content } = matter(raw);
    const titleText = [data.title, data.shortTitle, data.subtitle].filter(Boolean).join(' ');
    const tags = (data.tags || []).filter((t) => typeof t === 'string');
    const headings = [...content.matchAll(/^##+\s+(.+)$/gm)].map((m) => m[1]);

    // キーワード = タイトル系から抽出した名詞句 + tags（textbook など汎用は除外）
    const titleKeywords = extractKeywords(titleText + ' ' + headings.join(' '));
    const tagKeywords = tags.filter((t) => !['textbook', 'guide', 'primary', 'secondary', 'past-questions', 'exam-questions'].includes(t));

    // タイトル本体（クレーン・高所作業車 など）も完全一致照合用に追加
    const titleExact = [data.title, data.shortTitle].filter(Boolean);

    idx.push({
      slug,
      title: data.title || slug,
      keywords: titleKeywords,
      tagKeywords,
      titleExact,
      group: data.group || 'textbook',
    });
  }
  return idx;
}

function scoreMatch(text, textbookEntry) {
  let score = 0;
  const matchedTokens = [];

  // タイトル完全一致（最も強い signal）
  for (const t of textbookEntry.titleExact) {
    if (text.includes(t)) {
      score += 1.0;
      matchedTokens.push(`title:${t}`);
    }
  }

  // tags のキーワード一致
  for (const tk of textbookEntry.tagKeywords) {
    if (text.includes(tk)) {
      score += 0.3;
      matchedTokens.push(`tag:${tk}`);
    }
  }

  // タイトル名詞句の一致（個別キーワード）
  let kwHits = 0;
  for (const kw of textbookEntry.keywords) {
    if (text.includes(kw)) {
      kwHits++;
      score += 0.15;
      matchedTokens.push(`kw:${kw}`);
    }
  }

  // 上限正規化（最大 2.0）
  if (score > 2.0) score = 2.0;

  return { score, matchedTokens, kwHits };
}

function parseExamQuestions(examFile) {
  const raw = readFileSync(examFile.path, 'utf-8');
  const { data, content } = matter(raw);
  // 各 ## 問題 N セクションを抽出
  const sections = [];
  const lines = content.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    // primary: "## 問題 No.1" / secondary: "## 問題 1" 両対応
    const h2Match = line.match(/^##\s+問題\s*(?:No\.?\s*)?([\d.]+)/);
    if (h2Match) {
      if (current) sections.push(current);
      // anchor は記事に実際に出る見出しの ID（用紙ごとに「問題-no11」「問題-11」「問題-no66-共通工学…」と形が違う）
      current = { id: `問題-${h2Match[1]}`, anchor: generateHeadingId(line.replace(/^##\s+/, '')), text: '' };
    } else if (current) {
      current.text += line + '\n';
    }
  }
  if (current) sections.push(current);
  return {
    slug: examFile.slug,
    title: data.title || examFile.slug,
    group: data.group || 'unknown',
    sections,
  };
}

function buildIndex(base, categoryLabel) {
  // 非公開の下書き（公式正答の無い過去問の確定前など）は、教材からの逆リンクも張らない（DN-0866）
  const all = collectMdx(base).filter((f) => !isUnpublishedMdx(readFileSync(f.path, 'utf-8')));
  const textbooks = all.filter((f) => f.slug.startsWith('textbook-') || f.slug.startsWith('guide-'));
  const exams = all.filter((f) => f.slug.startsWith('primary-') || f.slug.startsWith('secondary-'));

  console.log(`[${categoryLabel}] Textbooks/guides: ${textbooks.length}, Exams: ${exams.length}`);

  // textbook side index
  const textbookIdx = buildTextbookIndex(textbooks);

  const questionToTextbooks = {};
  const textbookToQuestions = {};
  let totalMatches = 0;
  let questionsWithMatches = 0;

  // 各 exam の各 question について textbook をマッチング
  for (const examFile of exams) {
    const exam = parseExamQuestions(examFile);
    if (exam.sections.length === 0) continue;

    questionToTextbooks[exam.slug] = {};
    for (const section of exam.sections) {
      const matches = [];
      for (const tb of textbookIdx) {
        const { score, matchedTokens, kwHits } = scoreMatch(section.text, tb);
        // 採用閾値: score >= 0.45 (title-exact 1 hit or kw 3 hits 等)
        if (score >= 0.45) {
          matches.push({
            slug: tb.slug,
            title: tb.title,
            score: Math.round(score * 100) / 100,
            kwHits,
            sampleTokens: matchedTokens.slice(0, 3),
          });
        }
      }
      // score 降順、最大 5 件
      matches.sort((a, b) => b.score - a.score);
      const top = matches.slice(0, 5);
      if (top.length > 0) {
        questionToTextbooks[exam.slug][section.id] = top;
        questionsWithMatches++;
        totalMatches += top.length;

        // 逆引き
        for (const m of top) {
          if (!textbookToQuestions[m.slug]) textbookToQuestions[m.slug] = [];
          textbookToQuestions[m.slug].push({
            examSlug: exam.slug,
            examTitle: exam.title,
            section: section.id,
            anchor: section.anchor,
            score: m.score,
          });
        }
      }
    }
    // empty なら削除
    if (Object.keys(questionToTextbooks[exam.slug]).length === 0) {
      delete questionToTextbooks[exam.slug];
    }
  }

  // 逆引きを score 降順でソート、各 textbook の上位 20 件
  for (const tb of Object.keys(textbookToQuestions)) {
    textbookToQuestions[tb].sort((a, b) => b.score - a.score);
    if (textbookToQuestions[tb].length > 20) {
      textbookToQuestions[tb] = textbookToQuestions[tb].slice(0, 20);
    }
  }

  const result = {
    questionToTextbooks,
    textbookToQuestions,
    meta: {
      generatedAt: new Date().toISOString(),
      textbookCount: textbooks.length,
      examCount: exams.length,
      questionsWithMatches,
      totalMatches,
      threshold: 0.45,
    },
  };

  return result;
}

// 書き出すのは読み手（PastExamBacklinks・RelatedTextbooks）が使う項目だけ（kwHits・sampleTokens は --verbose の確認用）。
// 中身が前と同じなら書かない（refresh-indexes のたびに生成日時 generated_at だけの差分を出さない・DN-0691）
function writeIndex(outPath, { meta: { generatedAt, ...meta }, ...result }) {
  const slim = {
    generated_at: generatedAt,
    ...result,
    meta,
    questionToTextbooks: Object.fromEntries(Object.entries(result.questionToTextbooks).map(([exam, sections]) => [
      exam,
      Object.fromEntries(Object.entries(sections).map(([section, matches]) => [section, matches.map(({ slug, title, score }) => ({ slug, title, score }))])),
    ])),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  return writeJsonIfChanged(outPath, slim);
}

function processCategory({ category, outFile }) {
  const base = resolve(`content/site/${category}`);
  const outPath = resolve(`src/config/${outFile}`);

  if (!existsSync(base)) {
    // ディレクトリ未存在でも空 JSON は維持（PastExamBacklinks 等が import するため）
    const emptyResult = {
      questionToTextbooks: {},
      textbookToQuestions: {},
      meta: {
        generatedAt: new Date().toISOString(),
        textbookCount: 0,
        examCount: 0,
        questionsWithMatches: 0,
        totalMatches: 0,
        threshold: 0.45,
        note: `${category} ディレクトリ未存在のため空。コンテンツ投入後に再生成される`,
      },
    };
    if (!DRY_RUN) writeIndex(outPath, emptyResult);
    console.log(`[${category}] skipped (directory does not exist), wrote empty placeholder: ${outPath}`);
    return;
  }

  const result = buildIndex(base, category);
  console.log(`[${category}] Questions with matches: ${result.meta.questionsWithMatches}`);
  console.log(`[${category}] Total exam→textbook matches: ${result.meta.totalMatches}`);
  console.log(`[${category}] Textbooks referenced: ${Object.keys(result.textbookToQuestions).length}`);

  if (VERBOSE) {
    console.log(`\n--- [${category}] Sample (first exam) ---`);
    const firstExam = Object.keys(result.questionToTextbooks)[0];
    if (firstExam) {
      console.log(`${firstExam}:`);
      const sections = result.questionToTextbooks[firstExam];
      for (const sec of Object.keys(sections).slice(0, 3)) {
        console.log(`  ${sec}:`);
        for (const m of sections[sec]) {
          console.log(`    [${m.score}] ${m.slug} (${m.title}) tokens: ${m.sampleTokens.join(', ')}`);
        }
      }
    }
  }

  if (DRY_RUN) {
    console.log(`[${category}] (--dry-run mode, no file written)`);
    return;
  }
  console.log(`[${category}] ${writeIndex(outPath, result) ? 'Written' : 'Unchanged'}: ${outPath}`);
}

function main() {
  const targets = CATEGORY_ARG
    ? CATEGORY_CONFIGS.filter((c) => c.category === CATEGORY_ARG)
    : CATEGORY_CONFIGS;

  if (targets.length === 0) {
    console.error(`Unknown category: ${CATEGORY_ARG}`);
    process.exit(1);
  }

  for (const config of targets) {
    console.log(`\n${'='.repeat(60)}`);
    processCategory(config);
  }
  console.log(`\n${'='.repeat(60)}\nDone.`);
}

main();
