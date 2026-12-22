---
name: reference_youtube_schedule
description: "YouTube予約投稿は実装+認証済。upload.js --schedule で private+publishAt。ログ「unlisted」は表示バグ→videos.listで実査"
metadata:
  type: reference
---
- `node scripts/youtube/upload.js <mp4> … --schedule <ISO8601>`（dir 方式は `post.js`）。認証は設定済みで、OAuth 公開ステータスは本番環境（2026-06-05 に Console で確認＝refresh token はテスト中アプリの 7 日失効の対象外）。GCP project `doboku-note-492906`、再取得は `oauth-setup.js`。
- **ログの「公開設定: unlisted」は表示バグ**（指定値を出すだけ）。`--schedule` 時は private＋publishAt になる。`videos.list(part=status)` で実査する（[[feedback_x_suspension_guardrail]] と同じ）。
- publishAt が発火するのは private だけ（unlisted では自動公開されない）。
- アップロード割当は別枠 100 本/日（`video-factory.md`）。超過は結果不明で再送できないので、100 本近くを一度に流さない。
- Shorts の尺・画角は `yt-shorts-publisher-policy.md`。
- 動画を結合して作ったら `ffprobe` で全本の尺を実査する（固定枚数の連結は解説が長いと尺を超える）。

関連: [[feedback_deploy_discipline]]
