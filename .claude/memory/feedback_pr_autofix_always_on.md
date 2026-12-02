---
name: feedback_pr_autofix_always_on
description: PR を作ったら確認なしで Auto-fix（ccd_pr set_monitor auto_fix）を有効にする
metadata:
  node_type: memory
  type: feedback
  originSessionId: e01165d7-49e8-4d4c-9088-b719c538db83
  modified: 2026-12-02T08:25:30.903Z
---

PR を作成したら、運営者に聞かずに Auto-fix を有効にする（`mcp__ccd_pr__set_monitor` に PR の url と `auto_fix: true`・`address_comments: true`）。報告では「Auto-fix を有効にした」と 1 行書き、「有効にしますか」とは聞かない。

**Why:** 2026-12-02、PR を作るたびに「Auto-fix を有効にしますか」と聞かれ、毎回「有効にする」と答えていた。アプリの設定には既定でオンにする項目が無い（Code タブの設定を確認済み）。

**How to apply:** `gh pr create` の後に `get_status` で bind を確かめ、続けて set_monitor を呼ぶ。auto-merge は有効にしない（別の判断。[[feedback_deploy_discipline]]）。
