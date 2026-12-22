---
name: feedback_x_reply_peer_tone
description: "X の返信は同じ受験者として横に並ぶ言い方（評価と指図を書かない）／趣味のアカウントという理由で見送らない／送信前に別セッションの同時送信を自分の返信タブの時刻で確かめる／送信後の表示は遅れるので押し直さない"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 62979ff6-a2bc-4558-a19d-9e97d598d6c7
  modified: 2026-11-08T22:15:20.045Z
---

X の返信の下書きは、相手を評価する言い方（お見事・素晴らしい・心強い・良いペース・強みですね・要点だ）と指図の「〜してください」を使わず、「おめでとうございます」「〜できますように」「〜という手もあります」にする。

**Why:** 2026-11-09、運営者が「総監を受けた身として…心強く思います」を上から目線すぎると指摘。合格者が受験者を採点しているように読める。

**How to apply:** 下書き時と運営者に出す前に読み直す。機械の止め方は `config/x-reply-trial.json` の toneWords。新しい評価語に気づいたら足す。

## 趣味のアカウントでも送る
趣味・日常中心かどうかでは見送らない。候補の投稿が本人の受験の話なら下書きを書いて送る。

**Why:** 2026-11-12、運営者が「趣味のアカウントだからといって除外する理由にはならない」と判断した。

**How to apply:** 見送るのは、状況の変化・強い落ち込み・講座や教材を出す側・本人の受験でない・資格が topics の外、のときだけ。正本 `.claude/skills/x-reply/SKILL.md` 手順 4 と `.claude/agents/x-reply-drafter.md`。定期タスク `x-reply-morning-list-2` の本文も同じにしてある。[[project_x_account_reboot_2026_06]]

## 同時送信を避ける
送る直前は `npm run x-reply-log -- --check` に加えて `https://x.com/doboku373/with_replies` の先頭の返信の時刻を読み、5 分以内なら送らない。`.tmp/x-outreach/` の `round.json`・`pending-skips.json`・`screen.json` は読む直前に更新時刻と中身を確かめ、自分が書いたものと違えば使わない。

**Why:** 2026-11-12、2 つの定期タスクが同時に動き、`--check`（記録済みの送信しか見ない）が OK を返して 23 秒差の連投になった。上書きされた pending-skips を読み直さず `--skip` して、返信した相手を見送りに記録した。

**How to apply:** 送信の手順（x-reply 手順 8）の最初に、返信タブの直近の時刻と `data/x/reply-log.json` の末尾を照らす。直近 10 分に自分以外の送信が続けば別セッションが送信中とみなし、運営者に伝えて止まる（終わる時刻を推測して待たない）。見送りの記録は会話の内容から自分で作り直して渡す。[[feedback_session_start_git_sync]] [[feedback_x_suspension_guardrail]]

## 送信後の表示遅れ
送れていても数十秒は返信タブ・元投稿に出ないことがある（2026-11-09）。
**How to apply:** 押したら 8 秒以上待ち、入力欄が空（`"\n"`）なら送れている。欄に文が残り返信も見えないときだけ、元の投稿を開き直して確かめてから押し直す。座標は screenshot の 800 幅フレームで取る。
