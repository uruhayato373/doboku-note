---
name: reference_ci_quality_gate_fixes
description: "CI・workflow の罠。quality:audit:ci 赤の直し方(content-quality-ratchet/note-funnel)・WASM actionlint のクラッシュ・scheduled workflow は main 版・dispatch の緑は cron の実績でない・npm ci しないジョブは npm パッケージを間接にも読めない・素の npm ci の ERESOLVE(.npmrc)・rclone の不在キー exit 0。CI はログインしない・IG は Graph API 不使用。Obsidian 日次記録の実体(obsidian repo の Actions)"
metadata:
  type: reference
---

`build` が赤い時、多くは `npm run quality:audit:ci` の個別チェック失敗。個別の npm script 名は `scripts/ops/quality-audit.mjs` の `npm:` で引いて直接実行する。

**content-quality-ratchet**（`check-content-quality:ci`）: 新年度の過去問が新規違反（4列表・入れ子リスト・300字超段落）を出す。過去問のデータ表・模範解答の散文は全年度が baseline 受容済みなので、崩さず `node scripts/checks/lint-mdx-mobile.mjs --all --update-baseline` で同様に受容する（差分が当該記事の数件だけなのを確かめる）。

**note-funnel**（`check-note-funnel`）: 公開記事の冒頭/末尾 CTA 欠落は `npm run wire-note-funnel-cta -- --exam <key> --apply`（先に dry-run）。
- **罠**: 既存の手書き「〜もくじ」ブロックを検知せず重複追記する → 目視で 1 本化する。
- `<!-- cta:pack-top -->` / `cta:pack-top-light` ブロックは `check-note-magazine-cta` が md リンクを免除する（この衝突を理由に止めない・[[project_kettei2026_r8_evergreen]]）。ただし同一行に ¥ を書くと落ちる（価格の正本は `src/lib/note-magazines.ts`）。
- 模範解答の段落200字超（note-lint）で止まるときは、散文答案は仕様なので `SKIP_NOTE_PARA=1`（[[feedback_essay_char_limit]]）。
- CTA の変更は `check-note-republish` が drift に数えない。公開済みへの反映は記事の次回 republish（note-update-body）に載せる（`note-append-cta` は単一 URL カードの追記だけで多リンク blockquote は再現できない）。

**asset-hydrate が private R2 の復元で数件だけ「R2 取得に失敗」**: R2 へ上げた後の `.claude/state/assets/manifest.json` の未コミットを先に疑う（2026-11-10 に別セッションの作業ツリーに残っていた）。実物・manifest の差分・products/catalog の SHA が一致すれば manifest だけ pathspec でコミット。`asset-offload --skip-existing` は dry-run ではスキップ判定しない。

関連: [[reference_note_status_reconciler]] / [[reference_quality_audit_system]]

## actionlint(WASM) がクラッシュする
`check-workflow-hygiene` が違反を出さず「actionlint が X.yml の検査中に停止」（`unreachable` / `memory access out of bounds`）になる。行は出ない。
- **見分け方**: `git show origin/develop:<file>` を同じ linter に通して 0 件なら自分の挿入分が原因。
- 単一行 `run:` の中の `: ` は YAML 不正 → `run: |` にする（2026-09-18）。
- block scalar 内でも `echo` の文中の `~/…` と `[…]` を外したら通った例がある（2026-10-25・どちらが引き金かは未確認）。

## scheduled workflow は main 版で走る
- cron は `main` の版を実行する。develop へのマージだけでは反映されず、deploy まで本番の失敗も続く。`on: push/pull_request` はブランチ版。
- 新規 workflow は main に無いと `gh workflow run --ref develop` も 404。main へマージしてから初めて検証できるので、直後の手動実行を backlog に残す。
- `workflow_dispatch` の緑は cron が動いた証拠ではない。`event=schedule` の実績で判定する（2026-09-22 に取り違えた）。

関連: [[feedback_deploy_discipline]] / [[feedback_metrics_cicd_supplied]]

## npm ci しないジョブは npm パッケージを間接にも読めない
2026-10-02、多数が読む台帳 `scripts/lib/datasets.mjs` に zod の import を足し、依存ゼロのジョブ（indexnow）がデプロイのたびに `ERR_MODULE_NOT_FOUND` で落ちた。台帳は依存ゼロに保つ（検査は `dataset-validate.mjs`）。`tests/workflow-zero-dependency.test.mjs` が止める。広く読まれる lib に import を足す前に、読むワークフローが依存を入れているかを見る。

## 素の npm ci の ERESOLVE
eslint@10 と eslint-plugin-react の peer 衝突。`.npmrc` の `legacy-peer-deps=true` で解消（消えると再発・古いブランチは `--legacy-peer-deps`）。
- 同期の後は `npm run refresh-indexes` も回す（gitignore の doc-meta-index.json が古いと pre-commit の check-category-curriculum が新規ガイドを「slug 不在」で落とす）。タイムスタンプだけ変わった追跡ファイルは自分のコミットに含めない。

## ログインを伴う収集を CI に置かない（2026-09〜10 の実測）
CI はログインしない（役割分担の正本は `playwright-auth-profiles.md`、廃止は DN-0817）。CI に戻す提案をする前に: hosted runner では google・Instagram(Business Suite) が 1 回使うと Mac 側のセッションまで失効し、KDP は再認証要求、X はボット確認になった。「CI で authenticated が 1 回出た」は成功ではなく、実行後に Mac 側も authenticated かまで見る。

**2026-09-23 ユーザー決定: Instagram は Graph API を使わない**（Meta の制限が解けても戻さない）。`fetch-ig-insights` は使わず、インサイトは欠測のまま扱う。

## 「緑だが別のものを検査していた」型
- `rclone cat` / `lsjson` は存在しないキーでも exit 0（空出力 / `[]`）。不在は出力の中身で判定する。
- zsh は `env $VAR cmd` の `$VAR` を単語分割しない。「CI 模擬」のつもりがローカル profile で動いていた。env は直書きする（または `${=VAR}`）。
- 共有のセッション lib は import 時に profile を解決しない（launch の瞬間に解決）。CI の offline 検査が落ちる。`tests/playwright-auth-ci-gate.test.mjs`。
- worktree で `npm install` すると node_modules の symlink が実体コピー（約 1GB）に化ける（[[feedback_knip_grep_scope_and_worktree_npm]]）。

## Obsidian 活動記録の実体（2026-08-05 実測）
commit 進捗を Obsidian vault（`uruhayato373/obsidian`・private）へ日次記録する実体は **obsidian リポジトリ側の GitHub Actions**（`github-activity-log.yml`・`weekly-progress.yml`）で、doboku-note 側に何も無いのが正常。認証は obsidian repo の `secrets.GH_PAT`、対象は `fetch.js` の `REPOS`。旧 Claude Schedule routine は消滅済みなので、新規 routine を足さない。
- **罠**: commits API は `sha` 無しだと main だけ返す → ブランチ `main`・`develop` を別々に取りフル SHA で dedupe。「記録されていない」と言われたら cron 遅延とブランチの取りこぼしを疑う。確認 `gh api repos/uruhayato373/obsidian/contents/dairy/$(date +%F).md --jq .content | base64 -d`、手動発火 `gh workflow run github-activity-log.yml --repo uruhayato373/obsidian`。
