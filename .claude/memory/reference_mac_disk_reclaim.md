---
name: reference_mac_disk_reclaim
description: "容量・速度と長時間ジョブの罠。Mac の掃除は check-disk-hygiene・消してよい物／いけない物・会社PCのビルドはファイル数律速・nohup はセッション終了で死ぬ→launchctl submit（自動再起動に注意）・Codex 自動化はスリープ中に発火しない"
metadata:
  type: reference
---

## Mac の容量
**手で消す前に `npm run check-disk-hygiene`**。日次の launchd が再生成可能なものを消す。正本 `.claude/knowledge/reference/disk-hygiene.md`。主な生成元は worktree（1 本 4〜5GB）、Workflow の子 transcript（OCR 1 回で 3GB）、Turbo キャッシュ、Codex の Sparkle 残骸。**生成元を止めないと戻る**（[[feedback_verify_your_excuses]]）。

- Playwright プロファイルはログインを残して縮められる。消してよい: `Default/{Cache,Code Cache,GPUCache,DawnWebGPUCache,DawnGraphiteCache}`・`Default/Service Worker/CacheStorage`・`GraphiteDawnCache`・`{Sh,GrSh}aderCache`。残す: `Cookies`・`Login Data`・`Local Storage`・`IndexedDB`・`Preferences`・`Sessions`。
- **消してはいけない**: `~/Library/Application Support/Google`（実プロファイル）、`~/voicevox_engine`（エンジン実体）、`.local/cache/`（R2 hydrate のキャッシュ・プロキシ不調時の頼り）。
- R2 退避アセットを手で消すときは、`asset-offload --group X --include-untracked --verify` で 3 者一致を確認 → `--out` の一覧だけ消す（追跡下は除外）→ **1 件を `asset-hydrate --path` で往復させ sha256 一致を確かめてから**残りを消す。verify が FAIL のグループは消さない。
- **プロセス名だけで「使用中」を判定しない**（別リポの next dev・常駐 MCP を稼働中と読んで掃除が恒久停止した）。pid の `ps` フルコマンドと `lsof -a -d cwd` で「そのパスで動いているか」を見る。

## 会社 PC（Windows）のビルドはファイル数で決まる
EDR と Defender の実時間スキャンで 1 ファイルの書込 約20ms・削除 約45ms。Next の自己申告時間は実時間の 1 割未満しか説明しない。遅ければ `out/` と `public/` のファイル数を数える（`out/` は 15,000 程度が正常。2026-07-30 は `public/pagefind/` の再帰入れ子で 108,408 になり 32.5 分→掃除後 8 分）。`public/` は毎ビルド `out/` へ全コピーされるので生成物を置かない。大量削除は PowerShell `Remove-Item -Recurse -Force`。ビルド前に `next dev` を止める。CI は無関係。

## 長時間ジョブ
`nohup ... &` は Claude Code セッションの終了で死ぬ（2026-09-19）。
- 1 時間超は `launchctl submit -l <label> -o <out> -e <err> -- /usr/bin/caffeinate -i -s /abs/wrapper.sh`。
- wrapper は絶対パス・先頭で `export PATH=/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/usr/bin:/bin`（無いと exit 127）・`DOBOKU_PW_MIN_FREE_MB`・`cd` を明示。
- **終了後も自動再起動する**。完了を確認したら `launchctl remove <label>`。冪等でない後続を chain するときは特に注意。
- **すぐ失敗すると数秒おきに再起動し続ける**（別の Chrome 稼働中の起動ガード等）。wrapper は (1) DONE・FAILED・STOP の印を見て長く眠ってから抜ける (2) 起動ガード・メモリ不足は失敗にせず待つ (3) 止めるときは STOP を置いてから remove。並行させるなら空きメモリを確かめて `DOBOKU_PW_ALLOW_PARALLEL=1`。
- Bash の `run_in_background` はセッション内で結果を受ける用途だけ。

## Codex のローカル自動化
Mac のスリープ中は発火せず起床時にまとめて走るので、公開の時刻窓を外れる。
- 発火は `~/.codex/automations/<id>/memory.md` で確認。
- 起床時刻（05:30 前後）から 2 時間以内に置くと窓に収まる。
- **`automation.toml` の `rrule` を直接書き換えても読まれない**。時刻はアプリの Automations 画面で変え、台帳（`article-drafts.json`/`status.json` の `scheduled_at`）も合わせる。
- auto mode は X への公開（`x-article:publish --publish`）を拒否する。手動復旧は人が起動する（DN-0257）。

関連: [[reference_quality_audit_system]] [[project_asset_audience_routing]] [[reference_note_cover_v5_rollout]] [[reference_shared_worktree_autostash_hazard]]
