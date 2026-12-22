---
name: project_rccm_launch_2026_09
description: "RCCM 全チャネル展開（2026-09-15 着手）。試験事実の正本、過去問は転載しない、writer→qa の型とカバー・エージェントの罠"
metadata:
  type: project
---

2026-09-15、`docs/strategy/05_多資格展開戦略.md` の RCCM 不採用を撤回して全チャネル展開に着手。根拠は note の流入元実測と市場規模。

## 正本と制約
- 試験事実の正本は `content/note/RCCM/magazines/RCCM問題III-2026模範論文集/_facts-2026.md`（協会 PDF から一次転記）。**過去問は事務局非公開なので問題文は転載しない。**
- 企画・台帳は `content/note/RCCM/noteコンテンツ計画.md`・`config/products.json`。サイトは `/exam/rccm`（ガイドは `/exam/rccm/guide/<slug>`）。実験 EXP-009/010。
- 運営者は RCCM 保有者・採点者ではないと明記する（`coconala-listings.json`）。
- 2027 サイクル: 3/1 合格発表→5 月申込→公開テーマ発表で更新する。

## 型と罠
- writer → qa の 2 段（essay-writer / essay-qa の資格 rccm・`npm run check-rccm-essay`）。writer には「ですます・1 文≒1 段落」を明示（解説節が「である調」になる）。
- 新しい agentType はそのセッションでは解決されない。`general-purpose` に定義を Read させる。
- カバーの headline は 8 字程度でないとフィット検証で落ちる。
- 単発商品の frontmatter は `noteSeries`（`noteMagazine` にすると未分類で赤）。
- 択一の inline LaTeX は note 非対応なので平文にする。
- Kindle h-01 は KDP Select の扱いと固定の出典文を `creditBody` で上書きする点に注意（状態は台帳）。

関連: [[project_revenue_diagnosis_2026_06]]
