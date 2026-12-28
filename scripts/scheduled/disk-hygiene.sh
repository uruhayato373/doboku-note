#!/bin/bash
# launchd から日次で呼ばれるラッパー（com.doboku-note.disk-hygiene）。
# Claude Code と Codex のどちらのフックにも依存せず掃除を回すのが目的。
# 導入・状態確認・解除: npm run disk-hygiene:install [-- --status|--uninstall|--run-now]

set -euo pipefail

# launchd の PATH は最小なので node を明示的に通す。
export PATH="$HOME/.local/bin:/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export LANG="ja_JP.UTF-8"
export LC_ALL="ja_JP.UTF-8"

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOG_DIR="$HOME/Library/Logs/doboku-note"
LOG_FILE="$LOG_DIR/disk-hygiene.log"
mkdir -p "$LOG_DIR"

cd "$PROJECT_DIR"
{
  echo ""
  echo "=== $(date -Iseconds) [disk-hygiene] start ==="
} >> "$LOG_FILE"

# 消す前に、手元にしか無い素材を Drive へ保存する（2026-12-28）。失敗しても掃除は回す: 掃除は Drive に無い素材のある worktree を残す。
backup_rc=0
if node scripts/storage/drive-vault-backup.mjs --commit >> "$LOG_FILE" 2>&1; then
  node scripts/reports/report-automation-failure.mjs --resolve --channel drive-vault-backup --body "復旧: 素材の Drive への自動保存が成功した" >> "$LOG_FILE" 2>&1 || true
else
  backup_rc=$?
  echo "=== $(date -Iseconds) [drive-vault-backup] FAILED rc=${backup_rc} ===" >> "$LOG_FILE"
  node scripts/reports/report-automation-failure.mjs --channel drive-vault-backup --title "素材の Drive への自動保存が失敗した" \
    --body "$(grep -F '[drive-vault-backup] ✗' "$LOG_FILE" | tail -5)
ログ: ~/Library/Logs/doboku-note/disk-hygiene.log ／ 計画だけ見る: npm run drive-vault-backup" >> "$LOG_FILE" 2>&1 || true
fi

if node scripts/local/disk-hygiene.mjs --fix >> "$LOG_FILE" 2>&1; then
  echo "=== $(date -Iseconds) [disk-hygiene] ok ===" >> "$LOG_FILE"
else
  rc=$?
  # 完走できなかったときは stamp が更新されないので、次のセッション開始で
  # 「日次掃除が止まっている」と警告が出る（沈黙で溜まるのを防ぐ）。
  echo "=== $(date -Iseconds) [disk-hygiene] FAILED rc=${rc} ===" >> "$LOG_FILE"
  exit $rc
fi
exit "$backup_rc"
