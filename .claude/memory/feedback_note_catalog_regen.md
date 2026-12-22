---
name: feedback_note_catalog_regen
description: "note の原稿（H1・公開状態・新規下書き）を変えたら build-note-catalog で .claude/state/note-published.json を作り直して同じ commit に入れる（他の未 commit 下書きがある tree で作らない）／git のパス列挙は日本語パスを引用符+8進エスケープで返し、JS フィルタに不一致で記事が全ゲート素通り"
metadata:
  type: feedback
---

note の原稿を変えたら（H1・下書き追加・公開状態）、`npm run build-note-catalog`（`refresh-indexes` に含まれる）で `.claude/state/note-published.json` を作り直し、同じ commit に入れる。題名は本文の H1 から取る。

**Why:** 2026-10-06、「MDX の変更だけ」と思い込んで note の `.md` で忘れ、develop の CI を 2 回赤くした。
**How to apply:** pre-commit（generated-indexes）が止めたら作り直して stage する。

## 未 commit の下書きがある作業ツリーで作らない（2026-11-10）
作業ツリーの全記事を読むので、未 commit の下書き 12 本が台帳に入り CI が赤になった。作る前に `git status --short content/note`。あれば同じ commit に入れるか、`origin/develop` から作った一時 worktree で作る。

## 日本語パスは staged 検査を素通りする（2026-07-04）
`git diff --cached --name-only` は非 ASCII パスを引用符＋8進で返し、`startsWith('content/note/')` に不一致。note-lint が一度も発火せず、表のある 9 記事が本番公開された。
- **How to apply:** `git -c core.quotepath=false`（または `-z`）。`tests/git-exec-maxbuffer.test.mjs` が止める。新しい staged 検査は日本語パスのダミーで発火を実証する。ゲートが配線されている＝効いている、ではない。
- note は markdown の表に非対応（箇条書きにする・[[feedback_note_cta_no_price_linkcard]]）。[[project_civil_niji_gakka_line]]

同じ「黙って何もしない」型: tar の `--force-local` は GNU 専用で macOS では失敗する。退避済みアセットの実在は「ローカル実体 **または** 退避台帳」で見る（ローカルだけだと CI で直せない赤になる・[[reference_quality_audit_system]]）。
