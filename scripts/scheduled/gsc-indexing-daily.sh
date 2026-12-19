#!/bin/bash
# launchd から毎日呼ばれるラッパー（com.doboku-note.gsc-indexing）。
# 登録リクエストを 1 日 10 件送る。土曜の収集と同じ gsc-local-routine を使い、20 時間以内の二重送信はそちらが止める。
# 導入・状態確認・解除: npm run gsc-indexing:install [-- --status|--uninstall|--run-now]

set -euo pipefail

export PATH="$HOME/.local/bin:/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export LANG="ja_JP.UTF-8"
export LC_ALL="ja_JP.UTF-8"

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# 土曜の収集（weekly-review.sh）と同じ自動実行用の worktree を使う（常設の worktree を 1 本にする・2026-11-08）
WT="$REPO/.claude/worktrees/weekly-collect"
LOG_DIR="$HOME/Library/Logs/doboku-note"
LOG_FILE="$LOG_DIR/gsc-indexing.log"
WEEKLY_LOCK="$LOG_DIR/weekly-review.lock"
mkdir -p "$LOG_DIR"

echo "=== $(date -Iseconds) [gsc-indexing] start ===" >> "$LOG_FILE"

# 土曜の収集が同じ worktree を使っている間は譲る（収集も gsc-local-routine を回すので、その日の登録は欠けない）
yield_to_weekly() {
  [ -f "$WEEKLY_LOCK/pid" ] && kill -0 "$(cat "$WEEKLY_LOCK/pid")" 2>/dev/null || return 0
  echo "=== $(date -Iseconds) [gsc-indexing] skip: 土曜の収集が実行中 ===" >> "$LOG_FILE"
  exit 0
}
yield_to_weekly

# 毎日の note の同期（予定タスク doboku-daily）も同じ worktree とブラウザを使い、終わるまで台帳を commit しない。
# その途中で checkout すると記録が消え、ブラウザも開けない（2026-12-17・DN-1467）。空くまで待ち、空かなければ何も触らずに失敗で知らせる。
WAIT_MAX="${DOBOKU_GSC_WAIT_MAX_SEC:-18000}"
WAIT_STEP="${DOBOKU_GSC_WAIT_STEP_SEC:-300}"
BUSY_PATTERN="${DOBOKU_GSC_BUSY_PATTERN:-user-data-dir=.*doboku-note/playwright-auth/profiles/|note-sync-routine\.mjs|note-update-body\.mjs}"
busy_reason() {
  if [ -e "$WT/.git" ]; then
    local changes
    changes="$(git -C "$WT" status --porcelain --untracked-files=no)" || { echo "作業用コピーの状態を読めない"; return; }
    if [ -n "$changes" ]; then echo "作業用コピーに未 commit の変更が $(printf '%s\n' "$changes" | wc -l | tr -d ' ') 件ある"; return; fi
    if [ -n "$(git -C "$WT" log --oneline origin/develop..HEAD)" ]; then echo "作業用コピーに未 push の commit がある"; return; fi
  fi
  if pgrep -f -- "$BUSY_PATTERN" > /dev/null 2>&1; then echo "note の同期かログイン済みプロファイルのブラウザが稼働中"; fi
}
report_failure() { # body
  (cd "$REPO" && node scripts/reports/report-automation-failure.mjs --channel gsc-indexing-local --title "GSC の登録リクエストが失敗した" --body "$1") >> "$LOG_FILE" 2>&1 || true
}

# 人が作業する checkout には触らない。ブランチに乗らない worktree を毎回 origin/develop に合わせる。
git -C "$REPO" fetch -q origin develop >> "$LOG_FILE" 2>&1
waited=0
while reason="$(busy_reason)"; [ -n "$reason" ]; do
  if [ "$waited" -ge "$WAIT_MAX" ]; then
    echo "=== $(date -Iseconds) [gsc-indexing] FAILED: ${reason}（${waited} 秒待った。何も変更していない） ===" >> "$LOG_FILE"
    report_failure "${waited} 秒待っても空かなかった: ${reason}。作業用コピーは変更していない。ログ: $LOG_FILE"
    exit 1
  fi
  [ "$waited" -gt 0 ] || echo "=== $(date -Iseconds) [gsc-indexing] 待機: ${reason} ===" >> "$LOG_FILE"
  sleep "$WAIT_STEP"
  waited=$((waited + WAIT_STEP))
  yield_to_weekly
done
git -C "$REPO" fetch -q origin develop >> "$LOG_FILE" 2>&1
if [ -e "$WT/.git" ]; then
  git -C "$WT" checkout -q --detach origin/develop >> "$LOG_FILE" 2>&1
  git -C "$WT" clean -fdq -e node_modules >> "$LOG_FILE" 2>&1
else
  git -C "$REPO" worktree prune >> "$LOG_FILE" 2>&1
  git -C "$REPO" worktree add -q --detach "$WT" origin/develop >> "$LOG_FILE" 2>&1
  git -C "$REPO" worktree lock --reason "weekly-collect launchd routine" "$WT" >> "$LOG_FILE" 2>&1
fi
[ -e "$WT/node_modules" ] || ln -s "$REPO/node_modules" "$WT/node_modules"

if (cd "$WT" && node scripts/search/gsc-local-routine.mjs) >> "$LOG_FILE" 2>&1; then
  echo "=== $(date -Iseconds) [gsc-indexing] ok ===" >> "$LOG_FILE"
  # 失敗で立てた Issue（channel gsc-indexing-local）を、次の成功で閉じる（開いていなければ何もしない・DN-1191）
  (cd "$REPO" && node scripts/reports/report-automation-failure.mjs --resolve --channel gsc-indexing-local --body "復旧: 朝の GSC の登録リクエストが成功した") >> "$LOG_FILE" 2>&1 || true
else
  rc=$?
  echo "=== $(date -Iseconds) [gsc-indexing] FAILED rc=${rc} ===" >> "$LOG_FILE"
  report_failure "ログ: $LOG_FILE"
  exit $rc
fi
