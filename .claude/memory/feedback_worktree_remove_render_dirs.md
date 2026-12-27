---
name: feedback_worktree_remove_render_dirs
description: worktree を --force で消すと .tmp の成果物（動画の作業場・報告した比較画像）も消える。消す前に渡す先へ写す
metadata:
  node_type: memory
  type: feedback
  originSessionId: 21d3a960-a330-4e12-8f29-619f50a66ab4
  modified: 2026-12-21T03:20:00.000Z
---

2026-12-07、通常動画 4 本を worktree（.claude/worktrees/video-longform-4）で video-factory に回し、在庫にしたあと `git worktree remove --force` した。完成動画・画像は Drive（content-media）に照合済みだったが、描画の作業場 `.tmp/video-render/<作品>`（wav・場面画像・render-manifest.json）は worktree の中にしか無く、一緒に消えた。

**Why:** 予約の関門「完成動画の照合」（media verify-render）は作業場を読む。毎日の予約（youtube-daily-release.mjs）は**メインの作業ツリーの** `.tmp/video-render` からしか写さないので、作業場が無い在庫は予約へ進めない。別の Mac で描いた動画の作業場は Drive の `制作物/動画レンダー`（group video-render-artifact）にある。

**How to apply:** 動画を worktree で描いたら、消す前に `.tmp/video-render/<作品>` をメインの `/Users/mini/doboku-note/.tmp/video-render/` へ写し、`drive-vault-sync --group video-render-artifact --commit` で Drive へ退避する。worktree の `.tmp/video-render` はメインへの symlink にしておくと消える心配が無い。消してしまったら `video-factory render --pack`（VOICEVOX が要る）で描き直す。関連: [[feedback_session_start_git_sync]]・[[reference_shared_worktree_autostash_hazard]]


**2026-12-21 の再発（画像）**: 表示監査のカード A・B（PR #2055）で、運営者へ「変更前後の画像 46 組は worktree の `.tmp/card-ui-shots/pairs/` にある」と報告したあと、マージ後の後始末で `git worktree remove --force` して画像ごと消した。運営者に場所を伝えた成果物は、消す前に `~/Documents/ChatGPT/doboku-note/<案件>/` などの worktree の外へ写し、報告の場所もそちらにする。**How to apply（共通）:** `git worktree remove --force` の前に `ls <worktree>/.tmp` を見て、報告・予約・関門が読むものを外へ写してから消す。

**2026-12-26 の再発（動画）**: 「80人の合格体験記」を worktree で描き、素材が Drive（content-media）にあるのを確かめて worktree を消したが、作業場 `.tmp/video-render/<作品>` を写し忘れ、翌工程の予約で「完成動画の照合」が落ちて描き直した。素材の保管と作業場の保管は別物。**How to apply:** 描画の直後に作業場をメインへ写し、`drive-vault-sync --group video-render-artifact --commit` まで済ませてから画面確認へ進む。
あわせて、未マージの読み辞書で描いた動画は、develop の辞書では音声入力の照合に落ちる。辞書を先に develop へ入れるか、該当場面の `storyboard.json` に `speech`（読み上げ用の表記）を書いて描く（`speech` を足すと内容QAは採点し直しになる）。
