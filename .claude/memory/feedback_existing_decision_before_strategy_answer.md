---
name: feedback-existing-decision-before-strategy-answer
description: "方針・価格・導線の問いに答える前に、同じ論点の決定がバックログと判断記録にすでに無いか確かめる／SNS（Instagram・X・YouTube の新規投稿・予約）のカードを提案・着手する前に、保留指示が出ていないか週次レビューとバックログで確かめる"
metadata:
  type: feedback
---

2026-11-10、運営者の「サイトは過去問の解答だけにして note・KDP へ導線をつくるか」という問いに、2 回続けて「今は勧めない」「半分で試す」と答えた。ところが運営者は 2026-11-08 の週次レビューで「過去問の解説を全面的に有料側へ移し、サイトは正答だけにする」と決めており、カード（DN-1044）と判断記録（`data/business/records/review-2026-11-07…json`）に残っていた。起票を頼まれて重複を調べるまで気づかず、運営者に「すべての資格試験でそうだから」と言わせた。

**Why:** 決定済みの方針に反対の助言をすると、運営者に同じ判断をやり直させる。販売と計測のデータだけを読んでも、決定は出てこない。

**How to apply:** 方針・価格・導線・商品の扱いを問われたら、データを読む前に論点の語で `git grep -n "<論点の語>" -- .claude/todo data/business/records docs/reviews` を引き、決定とカード番号を確かめる。決定があれば、答えは「その決定を進めるうえで分かったこと」として書き、是非の議論に戻さない。起票を頼まれたときは既存カードに足す。関連: [[feedback-existing-decision-before-strategy-answer]]、[[feedback-review-tasks-to-backlog]]

## SNS保留の確認（旧 feedback_sns_hold_check_before_proposing）

2026-10-17 にユーザーが SNS の新規展開・追加予約を保留にした（W42 週次レビュー冒頭・backlog の保留条件に記録）。2026-10-20、期日だけを見て DN-0537（Instagram の予約補充）を「次にやること」に挙げ、Facebook ログインの復旧まで頼んでしまい、「インスタは一旦休止ではなかったのか」と指摘された。カード本文に保留が書かれていなかったのが原因の一つ（DN-0537 には追記済み）。

**Why:** 保留中の作業を勧めると、ユーザーに不要な操作（ログイン復旧など）を頼むことになり、方針への信頼を損なう。

**How to apply:** SNS 系のカード（領域:SNS・Instagram・X・YouTube の公開・予約）を候補に出す前に、最新の週次レビュー冒頭と `git grep -n "SNS.\{0,10\}保留" -- .claude/todo docs/reviews` で保留中かを確かめる。保留中なら候補から外し、外したことを一言添える。[[project-sns-v7-pivot]]

2026-10-25、ユーザーは「SNS の CI は全部削除し、必要になったら作ればいい」と判断した。保留の印（paused）で残す案は退けられた。YouTube・Instagram・X の workflow（registry-reconcile・youtube-unschedule・sync-yt-descriptions・note-public-view の YouTube 段）と quality-audit の SNS 検査 15 本を CI から外した（スクリプトは手元に残す）。SNS 系の自動化を足す・戻す提案は、再開の指示が出るまでしない。

**更新（2026-11-04）**: YouTube の保留は運営者の指示で解除した。X・Instagram の扱いは別に確認する。

**更新（2026-11-12）**: X も再開した（本数は年間の枠の案どおり・解答速報を採る）。X の月次計画（check-x-campaign-plan）とコンテンツ台帳（check-content-registry）の検査を CI に戻し、土曜の収集の DOBOKU_SNS_PAUSED を外した（DN-1159）。Instagram は保留を続ける。
