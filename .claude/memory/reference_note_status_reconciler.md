---
name: reference_note_status_reconciler
description: "note の照合系の罠。noteStatus draftドリフト(verify-note-status)・書き換え系は実差分の件数を数える・本文/タグ再公開ドリフト(check-note-republish・baselineは未反映を消す)・タグ入力できない文字と一括読み取りの403"
metadata:
  type: reference
---

## noteStatus が公開後も draft のまま
予約の go-live は note 側で後刻に起きる。機能は noteUrl で動くので嘘が赤くならない。`npm run verify-note-status`（`-- --fix` は既存の noteStatus 行だけ直す。行の無い記事には足さない）。
- **偽成功（2026-09-19）**: LF 専用の正規表現で CRLF 記事を 1 バイトも変えず「是正済み」と数えた。**書き換え系は対象件数でなく実際に差分が出た件数を報告させる**。

## 再公開ドリフト `npm run check-note-republish`
公開記事のソースのハッシュと公開時の記録を突合する。公開・本文更新の成功時に自動で in-sync になる。`note-update-body` はタグを適用しない（タグは `note-sync-tags`）。
- **`--baseline` は「現ソース=live」と仮定し、未反映の記事の drift を消す**（2026-08-03 に 176 本）。新しいトラックの追加は `--baseline-meta-asset`、部分的な初期化は `--since <ref>`。
- note 上の直接編集は捕捉できない。CTA のライブ反映は `audit-note-funnel --live`。
- **pre-commit ゲートにしない**（修正と公開の間の drift は正常・全記事走査で重い）。

## タグ（2026-09-23 に約 900 本を一括同期した実測）
上限は [[reference_note_hashtag_cap_30]]。
- `-` `.` `/` を含むタグは chip にならない（`_` は可）。`check-note-hashtags` が止める。
- 大文字小文字は区別されない（`GX` を足してもライブは `gx` のまま）。
- 会員限定記事は未ログインの公開 API がタグを空で返す。
- **403**: 公開 API を 0.25 秒間隔で約 900 回読むと note.com 全体が CloudFront 403（約 1 分で解除）。一括は 1 秒間隔、続くなら止める。

関連: [[reference_note_update_body_gotchas]]・[[feedback_platform_only_artifacts_destroyed_by_bulk_ops]]・[[feedback_session_start_git_sync]]・[[reference_shared_worktree_autostash_hazard]]
