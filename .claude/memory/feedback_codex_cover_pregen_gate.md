---
name: feedback_codex_cover_pregen_gate
description: Codex で画像を作る前に、描く文字を正本（台帳の書名）と機械で照合し、縦横比の外れは生成直後に捨てる
metadata:
  type: feedback
---

Codex の画像生成は枠（トークン）を使うので、作り直しの原因は頼む前に機械で止める。Kindle の表紙は `npm run kindle-pop-cover` が、Codex を呼ぶ前に `pop` の文字を台帳の書名・副題と照合し（`popCatalogErrors`）、5:8 でない候補は生成の直後に `.rejected.png` にして照合へ回さない。

**Why:** 2026-11-29、年度の巻の `pop` を元の本から写したため「令和 合本」「基礎科目」が残り、2:3（1024×1536）の候補も採用の段まで気づかず、作り直しで Codex の枠を使い切った。運営者から「画像の生成間違いはトークンの無駄。プロンプトを渡す前のルールを」と指示された。

**How to apply:** 元の本の `pop` を写したら、年度・科目・問題数・合本・上下巻を全部書き換えてから生成する。照合で止まったら `pop` か台帳の書名を直す（照合を外さない）。Kindle 以外の Codex 画像（note・ココナラ・動画）を新しく量産するときも、描く文字の正本との照合と出力サイズの検査を生成の前後に置く。関連 [[project_svg_figure_governance]]・[[reference_kdp_price_change_gotchas]]
