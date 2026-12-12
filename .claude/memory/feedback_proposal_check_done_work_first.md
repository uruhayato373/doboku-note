---
name: feedback-proposal-check-done-work-first
description: "改善の提案やカードの着手の前に、同じ対象が直近の commit・実験台帳・公開済みの記事で済んでいないかを確かめる（GSC の窓は 1〜5 週前で、その後の修正を映さない）"
metadata:
  type: feedback
---

2026-12-10、「アクセス向上の提案」で GSC（11/05〜12/02）の数字だけから 5 件を提案したが、裏を取ると 4 件は対応済みか進行中だった（題名の修正は 11/12〜12/8 に実施済み、解答速報の導線は 12/5 反映、固定 URL は DN-1163 で決定済み）。続けて頼まれた DN-1415〜1418（設問ページ 64 本）も、11/10 に DN-1074 で公開済みの重複カードだった。

**Why:** GSC の記録は 1〜5 週前の窓で、その後に入った修正を映さない。数字が悪いページほど、すでに誰かが手を入れている。確かめずに出すと、運営者に済んだ判断を読ませ、重複の作業を頼ませる。カード自体も実体を確かめずに起票されていることがある。

**How to apply:** 対象のページ・資格が決まったら、提案や着手の前に 3 つを引く。(1) `git log --oneline -5 -- <記事や設定のパス>` で窓より後の変更、(2) `data/business/experiments.json` に対象の URL・slug があるか、(3) 作ると書かれたものは `ls content/site/<資格>/` と `published:` で実在。済んでいたら提案から外し、「済み」と書く。関連: [[feedback-existing-decision-before-strategy-answer]]・[[feedback-verify-your-excuses]]
