---
name: project-channel-annual-plan
description: 2026-11-06 YouTube の年間の枠を X・Instagram へ広げ、台帳を channel-annual-plan.json に一本化した。保留の解除は別判断
metadata:
  type: project
---

2026-11-06、運営者の依頼で `config/youtube-longform-plan.json` を `config/channel-annual-plan.json` へ改名し、X・Instagram の年間の枠と型を `channels` に入れた。1 本ずつの管理は X が月次計画（`content/sns/x/campaigns`）、Instagram がコンテンツ台帳（`planSlot`）のまま。

**Why:** 試験の暦が需要を決めるのは全チャネル共通で、別々に計画すると同じ山場で送り先の商品がずれ、負荷も合算できないため。X の本文まで年間で決めないのは時事性と凍結リスク（near-dup）のため。

**How to apply:** X・Instagram の投稿を企画するときは先に枠を確かめる。2026-12-01 以降は枠の無い投稿を `x-schedule-guard` と Instagram の予約の関門が止める。枠を作っただけで保留は解けていない（`channels.*.operation` と DN-1007）。[[feedback-existing-decision-before-strategy-answer]] [[project_x_account_reboot_2026_06]] [[project-sns-v7-pivot]]

2026-11-06: 枠に `stance`（立ち位置）と `materials`（材料）を追加し、運営者が全枠の材料を採用した。`materials` は `entries` と `primaryCta` の写しを持たない。競合の結論の正本は `config/competitor-positions.json`。

2026-12-27: 運営者が「年間計画の日付にこだわらない」「作る作業と予約の作業は分ける」と決めた。通常動画の企画は日付を持たず（時期を外せない企画だけ `deadline`）、全チャネルで完成品は保管で止める。出す日は週次レビューの「保管と予約」で運営者が決め、決めた作品だけに日時を付ける。運営者の言葉が無いまま `release.packs`・`release.shorts`・X の月次計画の行・Instagram の `queued` を書かない。正本は `.claude/knowledge/reference/make-and-schedule.md`、本数は `npm run stock`。
