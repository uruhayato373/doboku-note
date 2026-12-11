# 引き継ぎ：情報処理 3 資格と行政書士の展開（2026-12-11）

判断の記録は [05_多資格展開戦略.md](../strategy/05_多資格展開戦略.md)、商品の状態の正本は `config/products.json`。作業場所は worktree `.claude/worktrees/it-legal`。

## 現在の状態

- サイト: ITパスポート 800 問、基本情報 584 問（過去問 26 ページ・ガイド 4 本）、応用情報 午前 480 問（18 ページ・ガイド 3 本）と午後 66 問（1 問 1 ページ）が develop にある。
- note（公開済み）: ITパスポートの過去問PDF（`n806e0bea55fd`・PDF 未添付で冒頭に「12/12 に添付」と書いてある）と直前暗記ノート（`nce22e57bfc19`）。
- note（原稿まで）: 基本情報の過去問PDF（`fe-pdf`・4 分冊）と応用情報の午前 過去問PDF（`ap-pdf`・3 分冊）。原稿・表紙・PDF・商品台帳はそろっていて、公開前レビューと公開はまだ。
- PDF の実体は Drive vault（`note-delivery-pdf`）にある。手元に無ければ `npm run asset-hydrate` ではなく Drive から戻す。

## 次にすること

1. ITパスポート過去問PDF に 3 本を添付する（note の添付は 1 日 10 回まで）。PDF は擬似言語の崩れを直して組み直した版を使う。
   `node scripts/note/note-attach-file.mjs --note n806e0bea55fd --file "content/note/ITパスポート/過去問PDF/pdf/ITパスポート過去問_令和6-8年度.pdf" --commit`（2・3 本目は `--force`）→ 添付数 3 を確かめる → `article.md` 冒頭の「【お知らせ】」の行を消して本文を反映（添付があると `note-update-body` が止まるので順序に注意）→ `npm run verify-note-status`。
2. 基本情報・応用情報の過去問PDF を公開する。添付の残り回数が 7 回ある日に、`/note-prepublish-review` → `note-publish --commit` → PDF 添付 → `verify-note-status` の順で行う。公開したら `config/site-cta-surfaces.json` の 2 資格を `lead: product` にし、`content/site/_shared/pop-image.json` に案内画像を足す（ITパスポートの commit が手本）。
3. ITパスポートの直前パック（`it-passport-chokuzen-pack`）のマガジンと、3 資格のもくじ記事。
4. 応用情報の午後の「解答の組み立て方」ノート、基本情報の科目B ノート、Kindle（出版は 1 冊ずつ運営者の承認）。
5. 行政書士（自作の教材。過去問は試験研究センターの許諾が出るまで載せない）と、4 資格の横断配線。計画は承認済みで、未着手。

## 運営者に確認すること

- develop の本番反映（波ごとに聞く）。
- 行政書士試験研究センターへの許諾の申請（文面は未作成）。
- KDP の再ログインと、Kindle の出版の承認。

## 罠

- 解説の `<details>` の中に裸の波括弧を書くとビルドが落ちる。バッククォートで囲む（全資格の走査は DN-1426）。
- worktree の `quality:audit:ci` は kindle-epub-leak・kindle-format が落ちる（EPUB が無いため）。CI では通る。
- 午後の記事は問題文を転記しない。解答例は IPA の解答例 PDF のページ画像と照合してから載せる。
