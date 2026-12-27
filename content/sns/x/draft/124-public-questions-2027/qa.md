# 124 の質問3組（短答・誤解例・確認問題・根拠・Threads の見本・FAQ の反映案）

検索語は `data/gsc/reports/2026-12-25.json`（query・2026-11-24〜12-21 のウェブ検索）の公開集計。個人の相談や顧客の発言は使っていない。

| 組 | 検索語（表示回数） | 短答 | 誤解しやすい例 | 確認問題 → 答え | 根拠 |
|---|---|---|---|---|---|
| 1 | 供用開始とは（628） | 完成した道路などを一般の人が使えるようにすること。道路は道路管理者の公示で行う | 完成検査に合格したから供用開始 | 検査と引継ぎは済んだが公示前。供用開始か → 違う | `content/site/civil-practice/service-commencement/article.mdx`（道路法18条2項） |
| 2 | 河川法 24条 26条 違い（86）・河川法24条 26条 違い（43） | 24条は土地の占用、26条は工作物の新築・改築・除却 | 26条の許可があれば土地も使える | 河川管理者の土地に工作物を置く。必要な許可は → 24条と26条。施工のための掘削は26条に含まれ、27条は別に要らない | `content/site/laws/river-act/article.mdx`・`content/site/civil-construction-1/textbook-river-act/article.mdx` |
| 3 | 既済検査とは（156）・既済部分検査とは（104） | 完成前に代価の一部を払うため、出来上がった部分を確認する検査 | 資料の「今回」欄に累計をそのまま入れる | 累計260m3・前回まで150m3。今回は → 110m3 | `content/site/civil-practice/partial-payment-cumulative-quantity-check/article.mdx`（地方自治法234条の2、標準約款38条） |

## Threads の見本（会話形式・3本）

Threads は始めると決めている（DN-1050・2026-11-12 運営者）。アカウントを運営者が開いてから、下の3本を承認を得て投稿する。

### T1
> Q. 道路の工事が終わったら、もう「供用開始」ですか？
> A. いいえ。道路管理者が区間と期日を公示して、はじめて供用開始です。完成検査と引継ぎだけでは足りません。
> 条文と流れ: https://doboku-note.com/practice/service-commencement?utm_source=threads&utm_medium=social&utm_campaign=threads-qa-2027&utm_content=post

### T2
> Q. 河川の土地に工作物を置きます。26条の許可を取れば大丈夫？
> A. 土地の占用は24条の許可で、別に要ります。ただし、その工作物のための掘削は26条に含まれます。
> https://doboku-note.com/exam/civil-construction-1/textbook/river-act?utm_source=threads&utm_medium=social&utm_campaign=threads-qa-2027&utm_content=post

### T3
> Q. 部分払の資料の「今回」欄、累計と同じ数字でした。
> A. 2回目以降なら、前回分が入っていないか確かめます。今回の数量は、累計から前回までを引いた値です。
> https://doboku-note.com/practice/partial-payment-cumulative-quantity-check?utm_source=threads&utm_medium=social&utm_campaign=threads-qa-2027&utm_content=post

## サイトの FAQ への反映案（供用開始・部分払の記事は frontmatter に faqs が無い。河川法の教科書は FAQ 5 問あり）

記事の MDX は未編集。追加するなら次の各1問（本文にある内容だけ）。

- service-commencement: 「工事の完成検査が済めば供用開始ですか」→ 組1の短答と確認問題の答え
- textbook-river-act（FAQ 5 問あり。3 問目が占用許可の対象）: 「河川法の24条と26条の違いは何ですか」→ 組2の短答と、両方が要る場合。24条と26条の違いの 1 問を足す
- partial-payment-cumulative-quantity-check: 「既済部分検査の今回の数量はどう読みますか」→ 今回の累計から前回までの累計を引く

## 重複の確認（2026-12-26）

X の下書きと Instagram の原稿に「供用開始」「既済部分」「河川法」を含むものは無かった。常設6本（123）とも題材が重ならない。月次計画の日時は未割り当てなので、予約との日時の重なりは割り当て時に `check-x-campaign-plan` で見る。
