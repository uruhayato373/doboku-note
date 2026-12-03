---
name: feedback-ui-change-live-preview
description: 画面の変更は内部ブラウザで運営者に見せながら進め、見終わるまで変更ブランチから離れない
metadata:
  node_type: memory
  type: feedback
  originSessionId: e01165d7-49e8-4d4c-9088-b719c538db83
  modified: 2026-12-03T02:42:36.433Z
---

画面（UI）の変更は、内部ブラウザの dev プレビューで運営者が見ながら進める。着手前に対象ページを開いて今の画面を撮り、変更ごとに同じタブで再表示、完成時は変更前後を並べる。PR 後も運営者が見終わる（マージか「戻してよい」）まで作業ツリーを変更ブランチのまま置く。

**Why:** 2026-12-03、基準書一覧の機関カードを直して PR を作った直後に develop へ戻したため、プレビューが旧表示に戻り、運営者が新しい表示を見られなかった。「UI の改善なのだから表示を見ながら開発しなければ意味がない」との指摘。

**How to apply:** 規約は `.claude/rules/code.md` の UI 節（src/** を開くと載る）。PR を作ったあとの `git switch develop` を習慣でしない。やむを得ず戻すときは「今の画面は旧表示」とブランチ名を先に言う。関連 [[feedback-verify-your-excuses]]
