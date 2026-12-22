---
name: reference_competitors_civil
description: "競合調査の置き場と方針(大手の情報系KWと正面勝負しない)・pejp.net(SUKIYAKI塾)の調べ方・競合YouTube映像解析の手順と罠"
metadata:
  type: reference
---
## 置き場
`docs/reviews/competitors/README.md`（資格別の時点記録。1級土木は `2026-05_1級土木.md`、総監は `2026-04_技術士総監.md`、pejp は `2026-11_pejp.md`）。数字は `data/<チャネル>/competitors/`、資格ごとの結論は `config/competitor-positions.json`。ちゃんさと（土木の添削最大手）の動線は `docs/marketing/06b_販売動線分析_ちゃんさと_2026-09.md`。

## 方針
大手スクールが「試験日程」「勉強法」「合格率」の情報系キーワードを独占しているので正面勝負は避け、ロングテール（個別問題解説・分野別横断）に集中する。記述対策の無料 Web 公開が少ないことと、総監との横断が隙間。[[feedback_competitor_ledger_before_claims]]

## pejp.net（SUKIYAKI塾）
全ページは `wp-sitemap.xml` から全 URL を 1 秒間隔で curl すれば足りる。会員向け（保護中）の子ページが鍵なしで読める場合があるが、**中身は読まず**存在だけ記録する。

## 競合 YouTube の映像解析（2026-09-23 に確立）
- 映像 DL が 403: agent-reach の venv の yt-dlp は字幕・メタデータだけ。deno ＋最新 yt-dlp を**別 venv** に入れ `--js-runtimes deno`（agent-reach の venv は触らない）。数%は失敗するので再実行。
- シーン検出は `-skip_frame nokey` だと白背景スライドで 0 件 → `fps=1,scale=320:-2,select='gt(scene,0.08)'`。
- 1本4枚のコンタクトシート（切替・冒頭45秒・最後60秒・販売語の時刻）＋間引き字幕を sonnet 1 体 15 本で読ませる（約28万トークン）。販売語の検出は「購入者」（生コンの JIS 用語）で誤検出するので画像で補正。
- twitter CLI の `search` は 404 になる。**凍結リスクがあるので再試行しない**。`user-posts -n` は 200 件で頭打ち。
- 著作権配慮: 切り出し画像・字幕は分析後に削除し、docs には要旨だけ書く（[[feedback_no_verbatim_book_reflection]]）。
