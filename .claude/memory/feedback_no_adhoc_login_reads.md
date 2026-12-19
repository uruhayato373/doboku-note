---
name: feedback_no_adhoc_login_reads
description: ログインを要る読み取りは自作の一時スクリプトでもしない（拒否は collectors の名前だけを見るので通ってしまう）
metadata:
  node_type: memory
  type: feedback
  originSessionId: 5d98a424-2d03-43a0-aff1-38f3c9a8bfc8
  modified: 2026-12-13T00:33:25.777Z
---

エージェントのセッションでは、ログインを要る読み取りをしない。`check-note-attachments --live` などは `AUTH_AGENT_COLLECT_REFUSED` で拒まれるが、判定は起動 script が `collectors` に載っているかだけなので、一時スクリプトから `launchNoteContext` を呼ぶと通ってしまう。

**Why:** 2026-12-13 に添付の調査でこれをやった（読み取りだけ・変更なし）。決まり（`.claude/knowledge/reference/playwright-auth-profiles.md`）に反する。

**How to apply:** 公開 API と手元の台帳で調べる。著者画面が要るときは運営者にコマンドを渡す。原因は先に `.claude/state/note-attachment-loss.json` などの台帳を読む（今回はそこに書いてあった）。関連: [[feedback_login_only_via_auth_login]]
