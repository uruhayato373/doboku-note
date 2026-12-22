---
name: project_content_taxonomy
description: "コンテンツ分類（領域×資格×記事型×テーマ×タグ）の正本。タグは日本語が正規・英語slugは別名・構造タグは group と矛盾させない。exams: は廃止"
metadata:
  type: project
---

2026-09-11 に分類語彙を `.claude/knowledge/reference/content-taxonomy.md`（規則）と `src/config/{content-taxonomy,categories,tags,topics}.json`（値）に集約した。

- **Why:** 分類が doc 無しで実装に散り、タグが系統ごとに分裂して横断（/topics/）が効かなかった。
- **How to apply:** 新記事は日本語タグ＋`topics:` 任意宣言、`exams:` は書かない。語彙を変えるときは content-taxonomy.md → JSON → `npm test`。検査 `npm run check-content-taxonomy`（別名綴り・未登録・構造タグ不整合を止める）。別名の一括移行は `scripts/maint/migrate-tag-aliases.mjs`。
- 領域は `categories.json` の `area` で宣言する。`安全管理` は safety-management-cem（資格横断ハブ）、safety-laws は関係法令。
- 残（2026-09-11 時点）: 総監 5 管理の practice/standards と tunnels・maintenance の practice が 0 件（WARN）。civil-practice の `part-XX` リンクの章記事化が未着手。
