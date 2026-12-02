---
name: reference_ci_quality_gate_fixes
description: "CI・workflow の罠。quality:audit:ci 赤の修復(content-quality-ratchet/note-funnel)・WASM actionlint の plain scalar クラッシュ・scheduled workflow は main 版・素の npm ci は ERESOLVE(.npmrc 解消済み)・cta:pack-top lint 衝突は解消済み／encrypted-state CI 化で踏んだ罠 — rclone の不在キー exit 0 / worktree で npm install すると symlink が実体化 / import 時の profile 解決が CI オフライン検査を落とす / redact が公開鍵を伏せる / zsh の env $VAR / Business Suite の marker は asset_id／暗号化 storageState の hosted CI は coconala/a8/note(traffic) のみ成立。google/instagram/kdp/afb/x は不可。IGはGraph API不使用。Obsidian日次記録の実体(obsidian repoのActions)を含む"
metadata:
  type: reference
---

`Pre-merge check` の `build` が赤い時、多くは `npm run quality:audit:ci` の個別チェック失敗。個別再現＝各 npm script を直接実行（`quality-audit.mjs` の `npm:` フィールド参照）。2026-07-23 に頻出2ゲートを修復した手順:

**content-quality-ratchet**（`check-content-quality:ci` = `lint-mdx-mobile.mjs --all --baseline --ci`）
- 新年度の過去問（例 r08-primary/secondary）が baseline 比で新規違反（1-3=4列表／3-1=入れ子リスト／15-3=300字超段落）を出す。
- **過去問データ表・模範解答の散文は全年度（h21〜r05）が既に baseline 受容済み**（r04-primary は 1-3:13）。≤3列へ崩すのは他年度と不整合＝**`node scripts/checks/lint-mdx-mobile.mjs --all --update-baseline` で新年度も同様に受容**（差分は当該記事の数エントリのみのはず）。

**note-funnel**（`check-note-funnel` = `audit-note-funnel.mjs --ci`・source のみ）
- 公開記事(noteStatus:published)に冒頭/末尾 CTA 欠落＝D1。修復は `npm run wire-note-funnel-cta -- --exam <key> --apply`（先に `--apply` 無しで dry-run）。
- **罠**: wire-cta は既存の手書き「〜もくじ」ブロックを検知せず**重複追記する**→適用後に重複を目視除去して1本化する。
- checker(`check-note-magazine-cta`)は `<!-- cta:pack-top -->` 域の markdown リンクを**免除済み**なので §14-c は問題にならない。実際に pre-commit を止めるのは**模範解答本文の段落200字超（note-lint B5）**＝散文答案は仕様免除なので `SKIP_NOTE_PARA=1 git commit` で通す（[[feedback_essay_char_limit]]）。

**共有ワークツリーでの安全な実施**: origin/develop に隔離 worktree を切り、`ln -sfn <main>/node_modules` で script を回す→`quality:audit:ci` が pass N/fail 0 を確認→`git push origin HEAD:develop`（FF）。他セッションの未コミット変更を触らない。

**CTA のライブ反映**: `check-note-republish` は**CTA 変更を drift 除外**（本文drift=0のまま）＝ソースCTAは自動再公開されない。既存公開記事へライブ反映するなら `note-append-cta`（単一URLカード追記・別形式）だが、多リンク blockquote CTA は忠実再現できない→**記事側の次回 republish（note-update-body）に載せるのが本筋**。関連: [[reference_note_status_reconciler]] / [[reference_ci_quality_gate_fixes]] / [[reference_quality_audit_system]]

---

## 単一行 run: の「: 」で WASM actionlint がクラッシュ

`run: node x.mjs --body "復旧 run: $URL"` のように **plain scalar の中に `: `** があると YAML として不正で、`check-workflow-hygiene`（npm パッケージ `actionlint` の WASM）は違反を報告せず `unreachable` で落ちる。エラーは「actionlint が X.yml の検査中に停止」で、どの行かは出ない。

**見分け方:** 直前に自分が触った workflow で、`git show origin/develop:<file>` を同じ linter に通すと 0 violations なら自分の挿入分が原因。

**直し方:** `run: |` の block scalar にする（2026-09-18 に seo-rank-watch.yml で実発生）。関連: [[reference_quality_audit_system]]

**block scalar の中でも落ちる例（2026-10-25）:** `run: |` の中の `echo "…Mac の ~/Library/Logs/…/weekly-review.log の [gsc-record] の行を見る"` で `memory access out of bounds` になった（weekly-review-guard.yml）。`~/` と `[…]` を外した短い文にしたら通った。どちらが引き金かは未確認。見分け方は上と同じ（元の内容を通して 0 件なら自分の挿入分）。

---

## scheduled workflow はデフォルトブランチ(main)版で走る

GitHub Actions の **scheduled（cron）workflow はデフォルトブランチ = `main` の版で実行される**。このプロジェクトは develop に蓄積→main へ deploy する運用なので、`.github/workflows/*.yml`（fetch-metrics.yml 等）を develop でマージしても、**main へ deploy するまで週次 scheduled run には反映されない**。

- 例（2026-07-03）: crosswalk 配線（PR #348）を develop にマージしただけでは金曜の `fetch-metrics.yml`（cron `0 21 * * 4`）に載らず、`develop→main` を ff deploy して初めて反映された。
- 判定: `gh repo view --json defaultBranchRef` でデフォルトブランチ確認。main の workflow 内容は blob 経由で確認（`git ls-tree origin/main <path>` → `git cat-file blob <hash>`。Windows Git Bash では `git show origin/main:<path>` の `:` がパス変換で壊れるので blob 経由が確実）。
- 逆に `on: push`/`pull_request` トリガーの workflow はブランチ版で走るので deploy 不要。scheduled/`workflow_dispatch` 既定は main。
- **新規 workflow は develop 段階では手動実行すらできない**（2026-07-28 実測）: ファイルが既定ブランチに無いと `gh workflow run <name>.yml --ref develop` も `HTTP 404: not found on the default branch` になる。`--ref` を付けても既定ブランチにその workflow が存在することが前提。つまり「develop で dispatch して動作確認 → 問題なければ main へ」という順序は取れず、**main へマージしてから初めて検証できる**。未実証の前提（外部 API への到達性など）を含む workflow を入れるときは、マージ直後に手動実行して確認する手順を backlog へ残すこと。

関連: [[feedback_deploy_discipline]]（デプロイ運用の規律）・[[feedback_metrics_cicd_supplied]]（計測は CI/CD 供給）。

---

## 依存ゼロのワークフローは npm パッケージを（間接にも）読めない
`cloudflare-deploy.yml` の indexnow ジョブ（旧 indexnow-submit.yml・2026-10-26 に統合）・`ops-audit.yml` は npm ci をしない（`gsc-auto-review.yml` も同じだったが 2026-10-25 に外した）（依存ゼロの前提）。2026-10-02 に台帳 `scripts/lib/datasets.mjs` が型のため zod を import し、台帳からパスを引くだけのスクリプトまで zod に依存した結果、indexnow-submit がデプロイのたびに `ERR_MODULE_NOT_FOUND` で落ちた（4 回。ops-audit は同日夜の実行で落ちるところだった）。
- **原因**: 200 近いファイルが読む lib に依存を足したとき、依存ゼロの呼び出し元を確かめなかった。自分の手の走査も YAML のコメント「npm ci しない」を「npm ci する」と誤って数えて見逃した
- **対策**: 台帳は依存ゼロ（型は名前で指し、検査は `scripts/lib/dataset-validate.mjs`）。`tests/workflow-zero-dependency.test.mjs` が YAML を解析し、npm ci 前に node で実行するスクリプトの import をたどって npm パッケージに届けば落とす
- **教訓**: 広く読まれる lib に import を足す前に、その lib を読むワークフローが依存を入れているかを見る。scheduled の YAML は main で動くので、直しても deploy まで本番の失敗は続く

## 素の npm ci は ERESOLVE（.npmrc で解消済み）

素の `npm ci` を実行すると ERESOLVE で失敗する。eslint@^10 と eslint-plugin-react@7.37.5（peer は eslint ^9.7 まで）が衝突するため。CI の workflow はすべて `npm ci --legacy-peer-deps` を明示している。

2026-09-24 に `.npmrc` へ `legacy-peer-deps=true` を足す PR #601 を develop にマージした。以降は素の `npm ci` で通る。`.npmrc` が消えていたら再発する。

**Why:** 2026-09-24 の git 同期（478 コミット）の後、素の `npm ci` を案内して失敗した。ERESOLVE は node_modules を消す前に止まるので実害は無いが、手戻りになった。

**How to apply:**
- 依存の入れ直しは素の `npm ci` でよい（main へ deploy される前の古いブランチでは `--legacy-peer-deps` を付ける）。
- 同期の後は `npm run refresh-indexes` も回す。gitignore 済みの doc-meta-index.json が古いと、pre-commit の check-category-curriculum が新規ガイドを「slug 不在」として落とす。
- refresh-indexes はタイムスタンプだけ変わった追跡ファイルを 5〜7 個出す。自分のコミットには含めない。

---

## 【解消済み 2026-09-22】cta:pack-top と note-lint §14-c の衝突

経緯: `note-funnel.json` の `topCta.text`（`cta:pack-top`）が markdown リンク形式で、「マガジン CTA は bare URL 単独行」（content-principles §14-c / `check-note-magazine-cta.mjs`）と衝突し、staged-gate 修正後に 53 本が編集ブロックされた。

**現在は解消**: `scripts/checks/check-note-magazine-cta.mjs:21-26,73-80` が `<!-- cta:pack-top -->` / `<!-- cta:pack-top-light -->` ブロック内を免除（`inPackTop`）。2026-09-22 実測で `cta:pack-top` 224 本・`cta:pack-top-light` 3 本・`cta:*-mokuji` 875 本が check-note-funnel と pre-commit を全通過。

**How to apply:** この衝突を理由に作業を止めない。ただし**同一行に ¥ を書くと今も落ちる**（価格正本は `src/lib/note-magazines.ts`）。`cta:pack-top-light` は config に無い手書き 3 本で `wire-note-funnel-cta --sync-managed` では保守されない（手で直す）。関連 [[project_kettei2026_r8_evergreen]]
- develop の audit が `asset-hydrate --group kindle-dist`（など private R2 の復元）で数件だけ「R2 取得に失敗」になるときは、R2 へ上げた後の `.claude/state/assets/manifest.json` の更新がコミットされていない疑いを先に見る（2026-11-10 d-00〜d-03・別セッションが 08:03 に offload して manifest を作業ツリーに残したまま）。手元の実物・manifest の作業ツリー差分・products/catalog の SHA を照合し、一致すれば manifest だけ pathspec でコミット。asset-offload --skip-existing は dry-run ではスキップ判定しない。

## CI暗号state（旧 reference_ci_encrypted_state_gotchas）

2026-09-21（PR #549/#550）の実測。

- **rclone `cat` / `lsjson` は存在しないキーでも exit 0**（空出力 / `[]`）。S3 互換に見せるアダプタ（`scripts/lib/rclone-s3-adapter.mjs`）は `[]` を NoSuchKey/NotFound に写像しないと `JSON.parse('')` で「Unexpected end of JSON input」になる。CAS（IfMatch）は rclone に無い
- **worktree で `npm install` すると node_modules の symlink が 985MB の実体コピーに化ける**。復元は `rm -rf node_modules && ln -s <main>/node_modules`。未マージの依存は main で `npm install --no-save` して全 worktree に見せる
- **共有セッション lib（note-browser / coconala-session）は import 時に `resolveProfileDir` を呼んではいけない**。CI の quality-audit（ci:true の check-coconala-blog・unit-tests）が browser を開かないのに CI 判定で落ちた。profile は launch の瞬間に解決（`profileDir()`）。回帰テストは `tests/playwright-auth-ci-gate.test.mjs`
- **`redactAuthDiagnostic` は 40 字超の英数字列を全部伏せる**ので age の公開 recipient（`age1…`）まで `[REDACTED]` になり keygen の出力が使えなかった。`keyHint === 'recipient'` で除外
- **zsh は `env $VAR cmd` の `$VAR` を word-split しない**。「CI 模擬で collector を回した」つもりが実はローカル profile で動いていた。env は 1 行に直書きする（または `${=VAR}`）
- **Business Suite（instagram）の `auth:status` は旧 marker（ハンドル/ページ名）だと常に `unknown`**。プランナー本文にアカウント名が出ない（img/aria）。ログイン済みなら URL に `asset_id=<ページ ID>` が付くので、それを marker にする（`ig-account.json businessSuite.assetId`）
- **`verify-ig-status` の exit 2 はドリフト（正常動作）**。慢性（published_UNrecorded 47）なので workflow では収集成功扱いにし、exit 1（ライブ取得失敗）だけ失敗にする
- 既存 write スクリプトの「dry-run」は下書き保存＝それ自体が書き込み。plan hash を dry-run 出力から取る設計は成立しない → repo の inputs ハッシュで決める

**Why:** どれも「緑に見えて実は別のものを検査していた」型。**How to apply:** encrypted-state / ops-write を触るとき、CI 模擬は env を直書きし、offline 検査を `GITHUB_ACTIONS=true` で回して import が通るか見る。

## CI暗号化state（旧 project_ci_encrypted_state_login_collectors）

2026-09-21 に 3 PR を起票（#548 API 経路・#549 encrypted-state 基盤・#550 書き込み。#550 は #549 に積む）。ユーザー決定: self-hosted runner ではなく暗号化 state を hosted CI へ、X は投稿も Playwright で頻度ゲート付き、書き込みも CI（承認は dispatch の plan hash / 承認済みキュー）。**Instagram は Meta の利用制限で Graph API トークンを発行できない**ため、照合（verify-ig-status）も予約投稿（publish-ig-bs）も Business Suite セッションの Playwright で CI 化（Graph API 系コードは dispatch 専用で待機）。

**設計の核**: Mac の `auth:export` が storageState を age 暗号化して private R2 `auth-state/<svc>/{state.age,state.prev.age,manifest.json}` へ（転送は rclone `doboku-r2`・Mac に R2 key を置かない方針を維持）。CI は `auth:ci-restore` で RUNNER_TEMP 配下に復元。resolver が CI を自動検出し、`DOBOKU_AUTH_SESSION_MODE=encrypted-state` + tmp root + allowlist（`ci.readOnlyScripts` / `writeScripts` は `DOBOKU_CI_WRITE_PLAN_SHA256` 必須）以外は拒否。plan hash は**ブラウザを開かず repo の inputs から**決める（ops-write）。X は queue 項目の hash。identity は Mac の auth root `age/identity.txt`（0600）と Secret のみ、公開 recipient はレジストリに commit 済み。

**実 CI の結論（2026-09-21・全サービス export 後に canary）**: hosted runner（datacenter IP・headless Chrome）で成立したのは **coconala（全工程・毎回緑）・a8（3 レポート。period-daily は headless で期間入力欄が見つからず対象外）・note（traffic・添付 live 615 本 67 分・会員限定。売上 note-sales-fetch は購入者一覧のパスワード再確認で ABORT＝ローカル儀式）** の 3 つだけ。**google と instagram（Business Suite）は CI で 1 回使った直後に Google/Meta がセッションを全面失効（Mac も CI 書き戻しも expired）**、kdp は Amazon が再認証要求（Mac も失効）、x は「セキュリティ検証の実行」ボット挑戦、afb は別プロセスへ持ち出せない。これらは `ci.enabled:false`。brain はユーザー決定で撤退（CI 対象外）。残す経路は Mac 自身を self-hosted runner にする以外に無い。cron: a8 月・coconala 火・note 水（06:20 JST）。

**Why:** 計測の欠落（sales/kdp/coconala/A8/GSC UI の freshness 赤）はローカル儀式依存が原因。ログインだけ人が残し、以後の定期取得と承認済み書き込みを機械に渡す。

**How to apply:** 「CI で authenticated が 1 回出た」を成功と呼ばず、**CI 実行後に Mac 側 `auth:status` が authenticated のままか**まで確認する。Google/Meta/Amazon 系は hosted CI に載せない。Mac 側セッションが失効したら `npm run auth:login -- --service <svc>` で回復（google/instagram/kdp は 2026-09-21 に失効中）。書き込み（ops-write / scheduled-publish）は基盤のみで canary 未実施。手順は handoff 2026-09-21。関連 [[reference_ci_quality_gate_fixes]]

**2026-09-22 追記（証拠ベース再監査）**: cron は main に載ったが **event=schedule の実績は 0 件**、緑は全部 `workflow_dispatch`（canary）。「cron 稼働中」は誤り＝正しくは「cron 定義済み・初回 schedule 発火は未実証」。`check-workflow-health` は event を区別せず dispatch 成功が cron 停止を永久にマスクしていた（契約「手動成功による異常隠蔽」）→ PR #569 で `auditSchedule`（event=schedule のみで発火の有無/鮮度を判定）と workflow-health.json の schedule 契約を追加（設定する行が無くなり 2026-10-25 に撤去）。3 サービスは freshness ゲート（a8-report-due/coconala-analytics/sales-freshness 月次照合 ¥71,640 一致）が緑で記録に接続済み。**stats47 は実 schedule で GSC/ココナラ/afb が pass**しており「google は hosted CI 不可」は未確定（disabled は維持）。段階 4（実 schedule 起動）・5（別日連続 2 回）は翌日以降観測＝handoff 2026-09-22。

**2026-09-23 ユーザー決定: Instagram は Graph API を使わない**（Meta の制限が解けても戻さない）。`fetch-ig-insights` / `ig-graph-publish` は使わず、インサイトは欠測のまま扱う。照合・予約投稿は Playwright 経路のみ。

## 統合: Obsidian 活動記録の実体（旧 obsidian_sync_routines・2026-08-05 実測）
doboku-note の commit 進捗を Obsidian vault（`uruhayato373/obsidian`・private）へ日次記録する仕組みの**実体は obsidian リポジトリ側の GitHub Actions**（`github-activity-log.yml` 3時間おき＋日曜バックフィル、`weekly-progress.yml`）で、doboku-note 側には何も無いのが正常。認証は obsidian repo の `secrets.GH_PAT`、対象リポは `fetch.js` の `REPOS`（doboku-note・stats47）。旧 Claude Schedule routine 2本（`trig_015qRPqz…`・`trig_019xPxsZ…`）は消滅済み（404）＝「稼働中」と思って新規 routine を足さない。
- **罠:** GitHub commits API は `sha` 無しだとデフォルトブランチ（main）だけ返す。日々の作業は develop に積むため昇格しない日の活動が静かに0件になる→`REPOS` を `{repo, branches:['main','develop']}` にしてブランチごとに取得しフル SHA で dedupe（obsidian repo `79415aa`）。「記録されていない」と言われたらまず cron 遅延とブランチの取りこぼしを疑う。動作確認 `gh api repos/uruhayato373/obsidian/contents/dairy/$(date +%F).md --jq .content | base64 -d`、手動発火 `gh workflow run github-activity-log.yml --repo uruhayato373/obsidian`。
