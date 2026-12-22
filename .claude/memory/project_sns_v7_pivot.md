---
name: project_sns_v7_pivot
description: "2026年前半の SNS 戦略 v7 の履歴。旧 Instagram パック・一括予約は 2026-11-01 に終了、ブラウザ投稿経路は 2026-12-18 に削除。現行は Muse 投稿キュー"
metadata:
  type: project
---

## 現行（この記憶より新しい正本）
- `content/sns/instagram/README.md`（公開状態は `content/registry/`、投稿は運営者の承認後に Muse、スキル `ig-muse-queue`）。
- 旧 `publish-ig-bs`・`verify-ig-status`・Business Suite のブラウザ操作は 2026-12-18 に削除。旧パック・旧キャンペーンから投稿を再開しない。
- 2026-09-23 運営者決定: Meta の制限が解けても **Graph API は使わない**（インサイトは欠測のまま扱う）。

## v7（2026-05-28）で決めて今も参照する判断
- 収益の本体は note 内の回遊で、サイト・X・SNS の寄与は小さい。[[project_revenue_diagnosis_2026_06]]
- IG から note の有料商品へ直接リンクしない（無料記事を経由）。
- YouTube Shorts は Reels の派生（MDX 直結の生成は廃止）。
- 過去問パックとハイライトの意匠は別系統で統一しない。単一 brand `#1858B5`。

## 凍結を避ける
- 一括の自動予約は凍結リスクが大きい（X の凍結歴）。[[feedback_x_suspension_guardrail]]
- reels の mp4/wav は git に持たない再生成物（`video.mp4` が無いのは正常）。音声・動画の退避先は Drive。[[project_asset_audience_routing]]

## 旧生成系を触るときの罠
- カバー PNG だけ更新すると reel 動画の 1 枚目とずれる。
- 1級・2級土木の論点分類は Kindle A 系と同じ源（`scripts/build/build-takuitsu-reconstruct.mjs` の `THEMES`）。`src/config/civil-{1,2}-exam-questions.json` は現行 MDX より古くなるので再生成してから使う。
- TTS の読み: 「過去問」→かこもん、「全問」→ぜんもん。

関連: [[project_x_account_reboot_2026_06]] [[feedback_ig_pack_posted_json]] [[project_channel_annual_plan]]
