---
name: project_x_account_reboot_2026_06
description: "X 運用（@doboku373）。投稿の状態の正本はコンテンツ台帳、承認は運営者の approve-x-plan。返信は人が1件ずつ承認し1日10件まで・無人送信はしない。偽成功はキュー実体で確かめる"
metadata:
  type: project
---

2026-06-21、前アカウント凍結後に運営者が新アカウント @doboku373 で再開を決定（同一端末・IP で新アカも凍結されうるリスクは承知）。凍結の回避は [[feedback_x_suspension_guardrail]]、規約は `.claude/knowledge/reference/x-post-policy.md`。

## 投稿（台帳）
- 正本 `content/registry/publications/x/{exam}.json`。文面は下書きの `tweets.md`。下書きの `status.json` は無い（2026-11-21 に一本化）。読み書きは `loadXPosts`・`recordX`（`scripts/lib/registry-x-store.mjs`）を通す。
- 状態: draft → approved → scheduled（キューで確かめた時刻は `times.queueVerified`）→ published。
- 流れ: `registry -- import-x` → 月次計画 `content/sns/x/campaigns/` に date/time/slot/frame → 運営者が `approve-x-plan --expect` → `publish-x` → `x-sync-status` → `registry -- reconcile-x --commit`（先に `x-own-metrics`）。片付けは `retire-x`。
- `x-sync-status`・`publish-x`・`approve`・`approve-x-plan --expect`・`stop` はエージェントのセッションでは断られる。運営者に頼むときは worktree・コマンド全文・成功の見分け方を書く。関門を外すのは運営者がその場で明示的に頼んだときだけ。
- 資格別エージェントは作らない（x-post-writer / x-post-qa を `exam` で横断）。
- 記録上の「予約済み」は X 投入を意味しない（90 件が記録だけだった実例）。必ずキュー実体で確かめる。
- 予約時刻の移動は専用スクリプトが無い。予約一覧で本文 needle で自分の投稿を特定し in-place 編集（2026-10-04 実証）。

## 返信（`/x-reply`・`config/x-reply-trial.json`）
- 2026-11-07 開始、11-11 に運営者が「期限なしで続ける」と決定（EXP-059 は running のまま）。
- **無人の定期送信はしない**（X の Automation rules と凍結の前歴。運営者と合意）。毎朝 7 時に承認リストが出るところまで自動（デスクトップの定期タスク・無人の間は X に触れず Git 管理下も書かない）。承認はその実行のセッションへの返信。
- 送信は `x-reply-log --check` を通し、1 件ごとの承認があるものだけ。質問が返ってきたら答えてよい（`--answer`・`--kind answer`）。
- 2026-11-17 に X からスパム判定のタグ（解除済み）。直前は約 5.4 分の等間隔で大量返信していた。→ 間隔は毎回変える（決まった間隔の `/loop` を使わない）。上限は 11-23 に運営者が 1 日 10 件へ（「できるだけ時間をばらつけて」）。現行値は設定。
- 送る直前に相手のプロフィールを見る。見送る型: 落ち込み・失格・趣味アカウント・他人が同じ答えを返して解決済み・自動投稿・合否の投稿が食い違う。
- 内蔵ブラウザは別アカウントと切り替えて使う。送信前に `AppTabBar_Profile_Link` が /doboku373 かを確かめる。
- 定期タスクの本文はリポジトリ外で、上限の記述が古い可能性がある（2026-11-23 時点で「5 件」）。
