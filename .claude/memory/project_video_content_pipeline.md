---
name: project_video_content_pipeline
description: "YouTube 通常動画を核とする動画パック基盤（DN-0110）。承認は運営者だけ。ショートは pop-poster-v3（2026-11-06 決定）"
metadata:
  type: project
---

## 正本
- 契約 `config/video-content.json`・ゲート `check-video-content`・方針 `video-content-policy.md`・量産 `video-factory.md`
- 状態はコンテンツ台帳 `content/registry/`（YouTube は 2026-10-09 から。読み手は `loadVideoState`・`content-registry.md`）。実査 `verify-video-publication`
- 企画は `content/sns/video-packs/{exam}/{slug}/video-pack.json`。確認は管理画面 `/content/items`。年間の枠は `config/channel-annual-plan.json`
- 成果は `utm_campaign = packId` で GA4 と join

## 決定
- **`approved` はユーザーだけが設定できる**。承認は運営者の `npm run registry -- approve`（Claude からは実行不可）。
- 2026-11-06 運営者決定: ショートは全面生成の `pop-poster-v3`（`npm run shorts-factory`）。定型カードの本番描画は停止。手の指定は `shorts-design.json` の pose に具体的に書く。
- 公開後 6 週間で継続/停止を判断する（DN-0110）。
- 通常動画の総監の戦略は 5 ピラー・記述式思考系が note 送客の主力・登録者数は主 KPI にしない（送客器評価）・顔出しなし TTS。

## 注意
- mp4/wav は Git に置かない。別 PC で作った動画は pull しても来ない（公開はレンダリングした側か R2 経由）。
- 会社 PC には VOICEVOX・ffmpeg が無い。`npm run render-longform` は Mac で（VOICEVOX :50021）。
- A8 リンクを概要欄に置く件は、YouTube が A8 の掲載サイトに未登録なので DN-0110 の注記を読む。

関連: [[feedback_metrics_cicd_supplied]] [[feedback_gate_zero_coverage_false_pass]] [[project_admin_app_consolidation]] [[feedback_youtube_cover_teacher_pop]]
