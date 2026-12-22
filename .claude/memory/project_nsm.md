---
name: project_nsm
description: "NSM=手数料控除後の月の受取額（netReceipts）・目標 月¥100,000（2026-09-27 切替）。実験 pending の確認、8領域モデル、週次レビューの運用"
metadata:
  type: project
---

2026-09-27、運営者が NSM を organicUsers から **手数料控除後の月の受取額（`netReceipts`）・月 ¥100,000** へ切り替えた。理由: organicUsers の大半は Bing で、売上は note の中の検索・回遊で起き、流入を頂点にすると売上と連動しない。正本は `config/business-direction.json` の `northStar`。

- 目標は `target` 記録で持つ（完全な実測 snapshot が前提なので受取額の月次計測を先に残す）。チャネルをまたいで割り算しない。organicUsers は Google と Bing を分けて補助に読む。[[project_revenue_diagnosis_2026_06]]

## 実験の pending
- 正本は `data/business/experiments.json`。NSM・実験・GSC・「昨日の続き」「次何する？」では先に Read し、`running` の `pending_user_actions` を出し、`next_check_date` 到来なら `/weekly-improve` の measure を提案。期限は `npm run check-experiment-due -- --json`（手で計算しない）。

## 領域モデル
- 事業は 8 領域（`config/domains.json`・`docs/strategy/09_領域モデル.md`）。新スキル・エージェントは `domain:`、新 doc は domains.json、backlog カードは `[領域:]` 必須。置き場は作業の種類で決め、領域のためには移さない。annual.md は四半期×領域で日付・受験者数を書かない。

## 週次レビュー
- クラウドルーティンは 2026-09-19 に退役。土曜にローカルの対話セッションで `/weekly-review`（`docs/reviews/weekly/`・PR は base develop）。
- データは CI（`fetch-metrics.yml`）がコミットした `data/` を読む。WoW は 7 日窓の系列で（28 日窓では WoW にならない）。
- X 予約の surfacer は `npm run x-queue-surfacer`。
- `on: schedule` の cron は main のファイルで動く（develop マージだけでは効かない）。`gh pr merge` は手元の develop を進めないので deploy 前に fetch。
- `/schedule` の前に `/routines` で重複を確認する。
