---
name: feedback_x_reply_peer_tone
description: "X の返信は同じ受験者として横に並ぶ言い方。評価（お見事・心強い・良いペース）と指図（〜してください）を書かない／X 返信の候補を「趣味のアカウント」という理由で見送らない。見るのは候補の投稿が本人の受験の話かどうか／X 返信を送る前に、別セッションが同時に送っていないかを自分の返信タブの時刻で確かめる（x-reply-log --check だけでは防げない）／内蔵ブラウザで X に返信を送ると、送信済みでも数十秒は返信タブ・元投稿に出ないことがある。押し直すと二重送信の危険"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 62979ff6-a2bc-4558-a19d-9e97d598d6c7
  modified: 2026-11-08T22:15:20.045Z
---

X の返信の下書きは、相手を評価する言い方（お見事・素晴らしい・心強い・良いペース・強みですね・要点だ）と指図の「〜してください」を使わず、「おめでとうございます」「〜できますように」「〜という手もあります」にする。

**Why:** 2026-11-09 に運営者が「総監を受けた身として…心強く思います」を上から目線すぎると指摘。合格者が受験者を採点しているように読める。過去に送った 45 件のうち 8 件が該当していた。

**How to apply:** 下書きを書くとき・運営者に出す前に自分でも読み直す。機械の止め方は config/x-reply-trial.json の toneWords と x-reply-sheet（PR #1464）。新しい評価語に気づいたら toneWords に足す。関連: [[project_x_reply_trial]]

## X返信は趣味垢でも送る（旧 feedback_x_reply_hobby_account_not_skip）

X 返信（/x-reply）の候補は、アカウントが趣味・日常中心かどうかでは見送らない。候補の投稿が本人の受験の話なら下書きを書いて送る。

**Why:** 2026-11-12、運営者が「趣味のアカウントだからといって除外する理由にはならない」と判断した。11/11 にこの理由で 7 人を外していたため、見送りの記録から戻した（commit 84aa53f3c）。

**How to apply:** 見送るのは、状況の変化・強い落ち込み・講座や教材を出す側・本人の受験でない・資格が topics の外、のときだけ。正本は `.claude/skills/x-reply/SKILL.md` 手順 4 と `.claude/agents/x-reply-drafter.md`。毎朝の定期タスク `x-reply-morning-list-2` の本文も同じにしてある。[[project_x_account_reboot_2026_06]]

## X返信の同時送信（旧 feedback_x_reply_parallel_session_send）

X の返信を送る直前は、`npm run x-reply-log -- --check` に加えて `https://x.com/doboku373/with_replies` の先頭の返信の時刻を読み、5 分以内なら送らない。`.tmp/x-outreach/` の `round.json`・`pending-skips.json`・`screen.json` は読む直前に更新時刻と中身を確かめ、自分が書いたものと違えば使わない。

**Why:** 2026-11-12 朝、定期タスク `x-reply-morning-list` と `x-reply-morning-list-2` が同時に動き、両方で運営者の承認が出た。別セッションが 07:35:55 に送って 07:36:16 に記録するまでの間に、こちらの `--check` が OK を返し、07:36:18 に送って 23 秒差の連投になった（5 分の間隔に違反）。`--check` は記録済みの送信しか見ない。さらに別セッションが `.tmp/x-outreach/pending-skips.json` を上書きしていて、中身を読み直さずに `--skip` を回したため、返信したばかりの相手と、別セッションの見送り案を記録した。「別セッションの残りは 3 件」という見立ても、古い `queue.json` から数えた推測だった。

**How to apply:** 承認を受けて送る手順（x-reply の手順 8）の最初に、返信タブの直近の時刻と `data/x/reply-log.json` の末尾を照らす。直近 10 分に自分以外の送信が続いていれば、別セッションが送信中とみなし、運営者に伝えて止まる（終わる時刻を推測して待たない）。見送りの記録は、自分の見送り一覧を会話の中の内容から作り直して渡す。関連: [[feedback_session_start_git_sync]]・[[feedback_x_suspension_guardrail]]・[[project_x_reply_trial]]

## X返信の表示遅れ（旧 reference_x_reply_send_lag）

2026-11-09 の /x-reply で、返信ボタンを押して 3〜4 秒後に自分の返信タブと元の投稿を見ても出ず「未送信」と誤認し、押し直した。実際は 1 回目で送れていて（36 秒後に表示）、X が同文の再送を受け付けなかったので二重送信にはならなかった。

**How to apply:** 押したら 8 秒以上待ち、入力欄が空（`"\n"`）になったかを先に見る。空なら送れている。欄に文が残っていて返信も見えないときだけ、元の投稿を開き直して確かめてから押し直す。座標は screenshot の 800 幅フレームで取る（innerWidth 1024 の値をそのまま使わない）。関連: [[feedback_x_suspension_guardrail]]
