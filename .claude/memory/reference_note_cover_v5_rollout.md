---
name: reference_note_cover_v5_rollout
description: "note カバー関連。反映は記事単位の同期（note-sync-routine）。editor のカバー削除先行・偽成功・API 照合・マガジン同定・長時間実行の罠"
metadata:
  type: reference
---

> **現行の仕組み**（2026-09-29〜）: 一括差し替えツール・CI 供給・`note-update-cover` は廃止。カバーは記事単位の同期の一部で、Mac の週次（`scripts/note/note-sync-routine.mjs`）が反映する（[[project_note_write_automation]]）。デザインを変えたら `note-cover-tokens.json` の `designVersion` を上げないと再登録されない。下は今も効く罠。

## editor と API の罠
- **note editor はカバー削除を「更新する」より前に live へ書く**。「新カバー未確認→中断」は coverless を防げない（dry-run も同様）。API の eyecatch を必ず突合し、coverless は単発で再実行（measurement-incidents 2026-09-18）。
- 公開反映の完了は CLI の ok でなく、前後の公開 API（status/price/eyecatch/公開範囲、マガジンは creators contents の cover）で「カバーは変化・価格と公開範囲は不変」を見る。
- マガジン内の ¥100 記事は有料エリア設定が無く「更新する」が見つからず fail になるが、カバーは先に書かれる。eyecatch の変化＋price/status 不変で完了と判定。
- paid かは frontmatter でなく API `price`。メンバーシップ連携は API v3 `is_public_membership_connected`（free×連携の記事は設定ページ構造が特殊）。
- **マガジン**: crop 確定直後に「更新」するとアップロード未完のまま画像なし保存の偽成功。プレビューの実体出現を待ち、保存後に API を確認。
- `creators/{u}/contents?kind=magazine` はページングされる。isLastPage まで読まないと成功でも未発見になる。
- マガジン dir → live key は `note掲載文.txt` の説明文先頭一致。一致しないものは `note-magazines.ts` の noteUrl で同定。
- `_cover.png` はメンバーシップ特典マガジンのように `magazines/` 直下以外にもある（対象は `content/note/**/_cover.png`）。`civil-1-anki`/`civil-2-anki` は単発記事の名残でマガジンは無い。

## 長時間の一括実行
- 8GB Mac は `playwright-launch.mjs` の空きメモリガードに当たる。`DOBOKU_PW_MIN_FREE_MB` で下げる（`SKIP_GUARD` で並行ブラウザ検知まで外さない）。
- 共有プロファイルなので並列不可。チャンク＋進捗 state＋1件失敗で停止が有効。一過性エラーは個別リトライ。
- AC 給電＋`caffeinate`。`/private/tmp` の scratch は再起動で消えるので手順は repo に置く。
- 長時間ジョブはハーネスの `run_in_background` が既定。`nohup` なら `& disown` まで付ける（付けず親シェル終了で道連れ）。`launchctl submit` は終了後に自動再起動するので、完了を確認したら即 `launchctl remove`（二重実行しかけた・[[reference_mac_disk_reclaim]]）。
- 共有 `.git/hooks` が別 worktree の新しい版だと pre-commit が「古い」で止まる。install し直すと相手のゲートを剥がすので `node scripts/pre-commit-dispatch.mjs` で手で全通し（[[reference_shared_worktree_autostash_hazard]]）。

関連: [[reference_note_status_reconciler]] [[reference_note_update_body_gotchas]] [[reference_note_publish_price_field]]
