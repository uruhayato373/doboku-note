# Instagram 投稿素材

公開状態の正本は `content/registry/publications/instagram/`。このディレクトリには、これから投稿する作品の原稿と図解を置く。アカウントのプロフィール文面は `profile.md`、固定投稿の現行素材は `profile-pinned/` にある。

2026-11-01 に旧投稿160件・リール33件をInstagramから削除し、旧パックの公開行80件・作品262件・ソースファイル2279件を整理した。旧キャンペーンの一括投稿は終了。新しい作品は投稿すると決めた時点で個別に台帳へ登録する。

同日に Google Drive の旧Instagram素材4569ファイルも削除した。内訳は旧レンダー3290・旧音声動画533・旧R2アーカイブ746。Drive台帳から旧素材3726行を撤去し、予約済み固定投稿の表紙・図解6画像は保持した。

## 新しい投稿の手順

投稿は Muse（Meta の AI エージェント）が運営者の承認後に行う。このリポは素材を [Muse 投稿キュー](muse-queue/README.md) に置くまで（2026-12-18・Issue #1984）。手順はスキル [ig-muse-queue](../../../.claude/skills/ig-muse-queue/SKILL.md)。

1. 資格・作品ごとに新しい素材フォルダを作る。旧パックの `posted.json`・`status.json` をコピーしない。
2. `npm run registry -- import-instagram --folder <content/sns/instagram からの相対パス> --slot <年間の枠>` で対象を dry-run し、`--commit` で台帳に追加する。枠は `config/channel-annual-plan.json` の `channels.instagram.slots`。枠に結ばれていない作品は投稿しない（固定投稿は枠の外）。一括取り込みは受け付けない。
3. 構成・キャプション（Claude Code）と画像・動画（Codex）を作り、`muse-queue/<YYYY-MM-DD>-<slug>/` に `post.json`・`caption.txt`、Google ドライブの `doboku-note/制作物/IGキュー/<slug>/` に完成品を置く。
4. Muse が下書きを見せ、運営者が承認したら投稿する。投稿後は `post.json` を posted にし、`npm run registry -- record-instagram-posted --folder <slug> --commit` で台帳を published に進める。ハイライトへの追加は運営者が Instagram アプリで行う。

ブラウザで Instagram・Facebook・Business Suite を操作する経路（`publish-ig-bs`・`verify-ig-status` など）は 2026-12-18 に削除した。Business Suite で予約済みだった W1〜W5（2026-12-22〜2027-01-14）は Meta 側の予約のまま公開される。台帳の行は `scheduled` のままなので、公開されたら運営者が permalink を確かめ、`npm run registry -- record-instagram-posted --pub <公開ID> --permalink <URL> --publish-at <ISO+09:00> --commit` で記録する。

固定投稿の画像・リンクは `npm run check-instagram-profile-funnel` で検査する。旧パックのフォルダや旧キャンペーン計画から投稿を再開しない。
