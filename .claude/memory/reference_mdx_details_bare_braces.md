---
name: reference-mdx-details-bare-braces
description: details の中の裸の波括弧は式として実行され、ビルド失敗か表示欠けになる
metadata:
  type: reference
---

`src/lib/docs.ts` の preprocessMDX は `<details>`（JSX ブロック）の中の波括弧をエスケープしない。解説に `{Red, Green, Blue}` や `{0，1}` を裸で書くと式として実行され、ReferenceError でビルドが落ちるか、カンマ式の最後の値だけが表示される（2026-12-11・PR 1920 の build/e2e 失敗と、本番の ITパスポート 1 ページの表示欠け）。`\{` も前処理で `\\{` になり効かない。

**How to apply:** 過去問・解説の本文で集合や配列の波括弧を書くときはバッククォートで囲む。書き手への指示書に入れ、commit 前にコード・数式・JSX 属性の外の裸の波括弧を走査する。全資格の走査は DN-1426。note 配布 PDF（`build-takuitsu-pdf.mjs`）はフェンス付きコードとバッククォートを 2026-12-11 から扱う。
