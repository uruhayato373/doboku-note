---
name: feedback_sns_docs_url_flat_slug
description: "サイトへのリンクは実在URLで書く。note・SNSの新原稿は新URL（/exam/…）、旧/docs/を使う場合は本番フラットslug(カテゴリ-ディレクトリ)必須。RelatedKeywordsはcivilで接頭辞必須。check-sns-urlsがpre-commitで検証"
metadata:
  type: feedback
---

- **note・SNS の新原稿は新 URL**（`https://doboku-note.com/exam/{資格}/{種別}/{slug}` 等。対応は `public/_redirects`）。2026-08-22 の移行で `/docs/{slug}` は 301。資格以降をハイフンでつなぐ打ち間違いは 404（`check-sns-urls` が正 URL を提案）。note 原稿の旧 `/docs/` は `check-note-site-utm` が止め、`npm run fix-legacy-site-links -- --write` で張り替える。
- MDX 本文の相対 `/docs/{slug}` と既存原稿の `/docs/` は**フラット slug（カテゴリ-ディレクトリ）必須**。ディレクトリ名だけだと 404。同名（`keyword-2026` は総監と1級土木）は文脈で確定。真実源は `src/config/doc-meta-index.json`。
- **Why:** 接頭辞欠落で X 投稿 149 件が全部リンク切れになった（2026-06）。投稿済みは直せないので投稿前に検出する。
- **How to apply:** `node scripts/checks/check-sns-urls.mjs`（`--staged` は pre-commit 組込済・全件は `--mdx`／`--note`）。[[feedback_x_suspension_guardrail]] [[feedback_gate_zero_coverage_false_pass]]

## RelatedKeywords
`<RelatedKeywords>` は接頭辞の無い bare slug だけを総監（`pe-comprehensive-management-`）として補完する。**civil ページは `civil-construction-1-` を必ず明示**（他資格も同じく接頭辞を書く）。
- **Why:** 「bare slug 規約」を根拠に civil 42 ページの接頭辞を機械で剥がし 240 リンクが 404 になった（2026-05-16）。
- **How to apply:** 「総監と同じパターン」を理由に civil 向け自動化を派生させる前にコンポーネントの補完仕様を確認する。
