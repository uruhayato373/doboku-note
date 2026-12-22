---
name: feedback_cloud_routines_minimized
description: "自動化の置き場: クラウドルーティンは0本（週次は Mac とデスクトップアプリの定期タスク）・RemoteTrigger update は置換で events が消える・CI赤は Issue（自動クローズ）で拾う・ログインの要る処理の CI 化は auth notes を先に読む（google は hosted 不可）"
metadata:
  type: feedback
---

## クラウドルーティンはできるだけ使わない（稼働 0 本）
- **Why:** 毎回 compute/トークンを消費し、大半は on-demand スキルで代替できる。サンドボックスでは `.claude/` への書き込みが許可で止まり、Playwright/tsx の検査も動かず、数日気づかず欠ける。
- **How to apply:** 週次の収集は Mac の launchd、週次レビュー・計画はデスクトップアプリのスケジュール済みタスク（実行主体の正本は `workflows.md`、[[feedback_weekly_review_late_catchup]]）。停止機能の手動代替は `/plan-weekly`・`/weekly-improve`・`/audit-note-funnel`。新規作成の前に `/routines` で重複確認。

**RemoteTrigger の罠（2026-08-16）:**
- `list` はページ送りできない（cursor/limit は無視）。trigger_id を控えて `get` で引く。
- `update` はネストを丸ごと置換する。`session_context` だけ送ってプロンプト本文（`events`）が消えた。先に `get` で全文を控え、`environment_id`（無いと 400）と `events` を同送。
- delete は無い。完全削除は claude.ai の UI で人手。停止は `update {enabled:false}`（可逆）。
- 「停止」より「発火しているのに成果物ゼロ」が起きる。`git ls-remote` と commit の author で確かめ、失敗時は `report-automation-failure.mjs` で起票させる（`workflows.md`「発火の信頼性」）。

## CI/CD の失敗は GitHub Issue（自動クローズ）で拾う（ユーザー決定 2026-09-18）
`automation-failure` Issue で拾う。投稿・配信・転記の遅れ（ops 区分）も同経路で、repo owner に assign して通知メールで届け、Slack は secret `SLACK_WEBHOOK_URL` を足したときだけ。branch protection は CI bot の develop 直 push を壊すので採らない。
- **How to apply:** 壁時計依存の検査は `ops: true, ci: false`。起票 channel を足すときは同じ workflow の成功経路に `report-automation-failure.mjs --resolve --channel X` を配線（テストが未配線を止める）。通知手段を増やす提案（メール直送・別 SaaS）はしない。正本 `information-architecture.md`。

## ログインが要る処理の CI 化は、提案・起票の前に auth notes を読む
`.claude/config/playwright-auth-profiles.json` の当該サービスの `notes`・`ci` と、`measurement-incidents.md` の 2026-09-21 エントリを読む。
- **Why:** google は hosted runner で復元した直後に Mac 側を含むセッションが全面失効した実測があるのに、hosted の canary を起票した（2026-09-24）。次の self-hosted runner 案も、公開リポでは fork の PR に Mac 上でコードを実行されうるのを見落として勧めた。最終的に Mac の launchd にした。
- **How to apply:** hosted 不可のサービスは Mac のローカル定期実行（launchd）で提示し、hosted の canary は勧めない。self-hosted runner はリポジトリの公開・非公開を確かめてから出す。関連: [[feedback_ssot_no_hand_copies_self_verify]]
