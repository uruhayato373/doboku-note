---
name: feedback_worktree_remove_render_dirs
description: 動画を描いた worktree を消すと .tmp/video-render が消え、毎日の予約が関門で止まる。消す前にメインへ写すか Drive へ退避
metadata:
  node_type: memory
  type: feedback
  originSessionId: 21d3a960-a330-4e12-8f29-619f50a66ab4
  modified: 2026-12-07T12:38:26.830Z
---

2026-12-07、通常動画 4 本を worktree（.claude/worktrees/video-longform-4）で video-factory に回し、在庫にしたあと `git worktree remove --force` した。完成動画・画像は Drive（content-media）に照合済みだったが、描画の作業場 `.tmp/video-render/<作品>`（wav・場面画像・render-manifest.json）は worktree の中にしか無く、一緒に消えた。

**Why:** 予約の関門「完成動画の照合」（media verify-render）は作業場を読む。毎日の予約（youtube-daily-release.mjs）は**メインの作業ツリーの** `.tmp/video-render` からしか写さないので、作業場が無い在庫は予約へ進めない。別の Mac で描いた動画の作業場は Drive の `制作物/動画レンダー`（group video-render-artifact）にある。

**How to apply:** 動画を worktree で描いたら、消す前に `.tmp/video-render/<作品>` をメインの `/Users/mini/doboku-note/.tmp/video-render/` へ写し、`drive-vault-sync --group video-render-artifact --commit` で Drive へ退避する。worktree の `.tmp/video-render` はメインへの symlink にしておくと消える心配が無い。消してしまったら `video-factory render --pack`（VOICEVOX が要る）で描き直す。関連: [[feedback_session_start_git_sync]]・[[reference_shared_worktree_autostash_hazard]]
