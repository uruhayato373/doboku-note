---
title: GSC 管理 SSOT（index coverage / performance / hygiene）
---

# GSC 管理 SSOT

Google Search Console の継続管理（インデックス被覆・検索パフォーマンス・衛生）の**分業・閾値・cadence・判断マトリクス・観測ログ**の真実源。計測は CI/CD 供給が正（ローカル creds 不要・会社 PC はプロキシ遮断＝[measurement-incidents.md](measurement-incidents.md) 2026-06-05）。

> [!note]
> 2026-06-19 のトラフィック減調査で「サイトの約半分が未 index（原因はドメイン権威性）」が真因と判明。だが当時 index coverage を継続追跡する担当が無く、診断は memory の一回限り手順に留まっていた。本 doc + `gsc-index-auditor` + `index-coverage.yml`（月次）+ `/gsc-review` でこれを恒久構造化した。

## 管理対象と定義

| 領域 | 定義 | 主指標 |
|---|---|---|
| **Coverage** | sitemap 申告 URL のうち Google が index した割合 | `indexed_ratio = indexed / sitemap_urls` |
| **Performance** | index 済みページの検索成績 | impressions / clicks / CTR / position |
| **Hygiene** | sitemap の無効・重複申告 | 404 / redirect / canonical 不一致 |

## 分業表（誰が何を担当するか）

| 担当 | 種別 | 責務 | 入力 → 出力 |
|---|---|---|---|
| `index-coverage.yml` | CI（**週次**・水 JST 11:00 に周回を始め、保存済みの未完了 batch は木・金に続ける。水曜の保存失敗で batch が古ければ木・金に新しい周回を始める。2026-09-17 に月次から変更） | 全 sitemap URL の URL Inspection（5 並列・checkpoint・~35 分。1 回 1,900 件までで、超えた分は翌日の回が続きから検査し、全件がそろった回だけを履歴に積む＝周回・`scripts/lib/inspection-cycle.mjs`・DN-0825）+ 履歴追記 + **登録リクエスト順位表**（`data/gsc/indexing-priority.{json,txt}`＝表示実績のある未登録を先頭に、表示 0 は**型ごとの期待値**〔同じ型の登録済み 1 本あたり 28 日表示（最大の 1 本を除く平均）× 型の未登録率。登録済み 3 本未満の型は上位のまとまりの平均で代用・根拠は json の `types`〕の降順、直近 14 日にリクエスト済みは除外）。未完了の回は batch に `partial:true` が立ち、history には積まず翌日の回が続ける。金曜の回でも未完了なら完全性ゲートで赤にする（2026-09-01 の 120 分 cancelled の再発防止） | API/sitemap → `url-inspection/*.json` + `data/gsc/index-coverage.json`（develop） |
| `fetch-metrics.yml` | CI（週次・金 JST 6:00） | GSC query/date/page/page×query + GA4。あわせて本番 robots.txt の sitemap を Search Console API で送信し読み込み状況を記録（`gsc-sitemaps`・ログイン不要）。成長パック（前の完了週×28 日基線の GA4/GSC 全件）・Bing・GA4 Admin API の観測・実験の自動計測・機会ダイジェストも同じ run で作る（[growth-cycle.md](growth-cycle.md)） | API → `data/{gsc,ga4}/・data/analysis/growth/・data/bing/` |
| `gsc-index-auditor` | Evaluator（sonnet） | coverage 分類・indexed_ratio・履歴差分・原因バケット・hygiene URL surface | url-inspection + history → 診断テキスト（audit-only） |
| `metrics-analyzer` | Evaluator（sonnet） | index 済みページの performance 8 パターン（SNS-Source-Shift＋page×query の Cannibalization/Content-Decay 含む） | gsc/ga4（`gsc.page-query` 含む）→ `improvements/*.md` |
| `report-psi-regression`（Script） | PSI の重大度・回帰の判定（旧 performance-auditor・DN-1242） | CWV / PSI | psi → JSON（親が読む） |
| **GSC の記録層（`scripts/scheduled/weekly-review.sh` の run_gsc_record）** | **土曜の Mac（収集の前段と後段の間・2026-10-25〜・DN-0849。旧 CI の `gsc-auto-review.yml`）** | **記録層の自動化**。ヘッドレスの Claude Code が `scripts/scheduled/gsc-record-prompt.md` に沿って断片を `.tmp/claude-out/gsc/` に書き、`scripts/search/apply-gsc-records.mjs` が検査して追記・push する（Claude は `.claude/` に書けない）。毎週 metrics-analyzer を起動し観測ログへ週次エントリを追記。未記録の inspection-batch があれば同一実行で gsc-index-auditor も起動し coverage エントリ（見出し `（coverage・自動レビュー）`・旧称 月次）を追記。異常時のみ `automation-failure` Issue 起票。**重い JSON 走査は sonnet サブエージェント側**（親は生の計測 JSON とログ全文を読まない） | committed state → `gsc-management.md` 観測ログ ＋ `improvements/*.md`（develop へ push） |
| `/gsc-review` | Skill（月次・**手動**） | 土曜の GSC の記録層の応急・深掘り・上書き用。CI データ確認 → gsc-index-auditor 起動 → 観測ログ追記。＋月 1 回の画面の実査 4 項目（メッセージ・生成 AI 機能の表示・外部リンク・クロールの統計情報） | — |
| `/weekly-improve` | Skill（週次・**手動**） | 同上（performance 側）。metrics-analyzer 起動 | — |
| `/google-search-growth` | Skill（月次。**取得と正規化は土曜の Mac 収集（`weekly-collect` の gsc 段）が `check-gsc-ui-due` の DUE で自動実行**・評価と承認はセッション） | GSC 理由別 **UI CSV**（API で取れない例 URL）を Playwright 取得 → 正規化 → URL Inspection/GSC page×query/GA4/sitemap/_redirects/生成HTML と突合 → 修正アクション分類（gsc-csv-auditor/seo-fix-planner）→ approval gate | ブラウザ → `gsc-ui/<run>/`（raw・gitignore）＋ **`gsc-ui/ssot/`（追跡 SSOT）** ＋ `improvements/search-growth-latest.md` |
| `check-gsc-ui-due` | Script（surfacer） | 月次 UI 取得の期限催促。**日数だけでなく完全性も見る**＝`lastComplete` の年齢（30日）／`lastAttempt.complete !== true` のいずれかで DUE。対象は gsc-ui | committed `data/gsc/ui-last-run.json` → weekly-review が DUE を surface |
| `check-gsc-auto-review` | Script（surfacer・オフライン） | **記録層の沈黙検知**。観測ログの見出しを走査し「週次エントリが 8 日超前」「最新 inspection-batch が 8 日超未記録」を DUE 判定。走査 0 件は OK でなく「検査不能」。weekly-review-guard が実行し DUE なら Issue 起票 | `gsc-management.md` 見出し + batch 日付 → DUE 一覧 |
| `check-coverage-thresholds` | Script（ゲート・CI） | 月次データ publish 直後の機械ゲート。**赤=無条件異常のみ**（inspected 0 / 未検査の残る行＝inspected < sitemap_urls / ratio < 60%）。前月比 −5pt・discovered > 20%・hygiene > 0 は warning に留め土曜の GSC の記録層（`weekly-review.sh` の run_gsc_record）の判断へ回す | `data/gsc/index-coverage.json` → exit 0/1 |
| `check-google-ui-ssot` | Script（ゲート） | 追跡 SSOT の整合（marker ↔ history ↔ urls の runId・スキーマ・truncated・**検査ゼロ**）。SSOT が空／直近実行が不完全なら exit 1 | `gsc-ui/ssot/**` → exit 0/1 |
| `ga4-admin-setup` | Script（ローカル手動・Playwright） | GA4 管理画面の設定を desired state と突合し、**不足カスタムディメンションを作成**（既定 dry-run・`--commit` で実行）。データ保持は観測のみ | `config/ga4-admin-desired-state.json` → `metrics/ga4-admin/inventory-latest.json` |
| `check-ga4-dimensions` | Script（ゲート・オフライン） | desired state と最後の実機観測を突合。blocking なカスタムディメンション（`event_label`/`cta_placement`）が未登録なら exit 1 | inventory-latest → exit 0/1 |
| `check-internal-links-vs-gsc` | Script（ゲート・オフライン） | **公開ページ**が GSC の 404/リダイレクト URL を指していないか（SSOT と全 MDX/src を突合）。旧 URL 件数を能動的に減らせる唯一のレバー | `gsc-ui/ssot` + MDX → exit 0/1 |
| `check-gsc-indexing-due` | Script（surfacer・オフライン） | 順位表に表示実績のある未登録が残っているのに、受理された登録リクエストが 7 日以上無ければ DUE。順位表が無いときは検査不能として DUE。weekly-review-guard が毎週 job summary へ | `data/gsc/indexing-{priority,history}.json` → DUE |
| `gsc-request-indexing` | Script（Playwright・**Mac の launchd が毎日 10 件**（`npm run gsc-indexing:install`）・土曜の収集も同じ処理・手動も可） | 未登録 URL を URL 検査で診断し、**インデックス登録をリクエスト**（既定 dry-run・`--commit` gate・上限 10 件/回）。crawled-not-indexed への直接レバー。**discovered-not-indexed（未クロール）には強制クロールとしてより直接に効く**。入力は `--from-ssot` / `--urls` / `--file`（正規パス。旧 `/docs/slug` は `_redirects` の 301 先へ自動変換） | SSOT または URL 一覧 → `data/gsc/indexing-{requests,history}.json` |
| `gsc-local-routine` | 土曜の Mac 収集（`weekly-collect` の gsc 段・`scripts/search/gsc-local-routine.mjs`） | ログインしたブラウザが要る GSC 作業（登録リクエスト 10 件・月次 UI CSV）を Mac 自身で回す。収集用 worktree（`.claude/worktrees/weekly-collect`）で実行し台帳を push。未ログインは段が失敗として記録される。運営者が取り直すなら収集用 worktree の端末で `node scripts/ops/weekly-collect.mjs --only gsc`（登録リクエストは 20 時間ルールで間引かれることがある）。**hosted runner は Google が失効させ、self-hosted runner は公開リポジトリで fork PR に Mac 上のコード実行を許しうるため使わない**（2026-09-24）。毎日の launchd `gsc-local` は 2026-10-24 に廃止（DN-0817） | 順位表・UI → `gsc-indexing/*`・`gsc-ui/last-run.json`・`gsc-ui/ssot/` |
| `check-gsc-sitemaps` | Script（surfacer・オフライン） | `data/gsc/sitemaps.json` を見て、記録が古い・robots.txt の sitemap が GSC に未登録・送信失敗（権限不足）・エラー・14 日以上未読み込みなら DUE。旧 URL sitemap のリダイレクト警告は数えない。weekly-review-guard が毎週 job summary へ | `sitemaps-latest.json` → DUE |
| `search-improvement` | Script（週次レビューが record/triage/close、CI fetch-metrics が sync・28日計測） | 11〜30 位の帯の候補→改善→本番反映起点の前後計測。入口 `/weekly-review`、詳細 [検索キーワード戦略](../../../docs/strategy/11_検索キーワード戦略.md) | `experiments.json`（kind search-strategy）。旧 `data/gsc/rank-watch/<月>.jsonl` は 2026-10-13 廃止後の不変アーカイブ（書き手なし） |
| `check-experiment-due` | Script（surfacer） | 実験台帳の再計測/close 期限（サイクルの最後の輪）。weekly-review が列挙 | `experiments.json` → DUE 一覧 |
| `search-growth:cem-plan` | Script（月次・ローカル手動） | 総監 crawled-not-indexed の 5 分類再分類（下記「総監 CNI 5分類の運用ルール」） | URL Inspection 履歴 → `improvements/cem-index-consolidation-*.{json,md}` |
| 機械履歴 | `data/gsc/index-coverage.json` | indexed_ratio の時系列と、資格別（`/exam/<資格>/` 配下）の検査数・登録数・率（`by_qualification`）。URL 検査のバッチ（`data/gsc/url-inspection/`）は新しい 2 回分しか残さないので、資格別はバッチから数え直さずここを読む | CI が append |
| 人間判断履歴 | 本 doc「観測・判断ログ」 | 何を打ち手にしたかの意思決定記録 | `/gsc-review` がユーザーと追記 |

> [!important]
> Coverage（gsc-index-auditor）と Performance（metrics-analyzer）は**守備範囲が直交**。前者は「載っているか」、後者は「載っているページがどう成績を出すか」。混同しない。

## Bing（IndexNow）

Google は登録リクエストの API を提供しないが、Bing / Yandex / Naver は **IndexNow** で更新 URL を受け付ける。
`cloudflare-deploy.yml` の indexnow ジョブが本番 deploy 成功後に、本番 sitemap の lastmod が直近 7 日の URL を
`https://api.indexnow.org/indexnow` へ送る（状態を持たず再送許容・1 回 10,000 URL まで）。
key は `config/indexnow.json` と `public/<key>.txt` の一致が前提（公開必須の識別子で秘密ではない）。
失敗（非 2xx・sitemap/key が読めない）は `automation-failure` Issue。Google の index には無関係＝本 doc の
coverage 指標は動かない。効果は GA4 の `Organic Search` のうち Bing セッションで見る（GSC には出ない）。

Bing 側のクロールと索引の数は、毎週金曜の `fetch-bing-webmaster` が `data/bing/snapshots/<日付>.json` の
`sections.crawl`（日次の `inIndex`・`crawledPages`・4xx/5xx）と `crawlIssues`・`feeds` に残す。
`/sitemap.xml` が Bing に未登録のときだけ、同じ実行が `SubmitFeed` で送る（`feeds.sitemap.submitted`）。

## 旧 URL の一時 sitemap（2026-09-24〜2026-11-04・DN-0290）

2026-08-22 の URL 移行後も旧 `/docs` が表示の 32%（28 日で 4,487 / 14,183）を取り、新 URL 18 件が「Google が旧 URL を正規に選択」の重複だった（2026-09-23）。
Google の「Move a site with URL changes」（2026-08-20 更新）の手順どおり、旧 URL だけを載せた `sitemap-legacy.xml` を
`scripts/build/generate-sitemap.mjs` が出し、`robots.txt` の `Sitemap:` 行で知らせる（転送先が今の sitemap に載っている旧 URL だけ・lastmod は 301 にした 2026-08-22）。移転日より後に作った記事（frontmatter の created が 2026-08-22 より後）の `/docs/<slug>` は実在したことが無いので出さない（2026-10-11・載せていた 254 件が GSC の「検出 - インデックス未登録」を 173 件水増ししていた）。
`sitemap.xml`（index-coverage・IndexNow・check-seo-build の母集合）には混ぜない。GSC の旧 sitemap に出る「リダイレクト」警告は Google の手順上ふつうなので無視する。
期限 `LEGACY_SITEMAP_UNTIL`（`scripts/lib/legacy-sitemap.mjs`）を過ぎたビルドでは自動で出さなくなる。延長・前倒しは旧 URL の表示比率（`gsc-page` の `/docs/` 行）で判断する。

2026-11-04 に前倒しで止めた。旧 `/docs` の表示は 28 日で 996 / 187,708（0.5%）まで下がり、未クロールの現行ページが 196 件残っていたため、1,145 件の転送先の再クロールを続ける理由が無くなった。

## 閾値

| 指標 | 警戒 | 目標 |
|---|---|---|
| `indexed_ratio` | < 60% | ≥ 80% |
| `discovered_not_indexed` 割合 | > 20% | ≤ 20% |
| hygiene（404 / redirect） | > 0 | 0 |
| 未検査差分（`inspected < sitemap_urls`） | > 0（周回が完了した回だけが履歴に積まれるので、差があれば周回が壊れている） | 0 |

## cadence

- **週次（土曜の Mac・自動）**: 土曜の収集の中の GSC の記録層（`weekly-review.sh` の run_gsc_record・旧 CI の `gsc-auto-review.yml`・DN-0849。金曜の fetch-metrics の翌日）が
  metrics-analyzer を起動 → 観測ログへ週次エントリ。**未記録の inspection-batch があれば同一実行で coverage 診断も行う**
  （水曜の index-coverage.yml の 3 日後＝毎週回る）。よって下の coverage CI → 記録の流れは**人手を介さず閉じる**。
  `/gsc-review`・`/weekly-improve` は応急・深掘り・上書き用として存続
- **週次（CI・自動・coverage）**: `index-coverage.yml`（水 JST 11:00）→ `check-coverage-thresholds` が無条件異常を赤落ち → 順位表 `indexing-priority.*` を commit →
  土曜の GSC の記録層が観測ログへ coverage エントリを記録（手動で先回りするなら `/gsc-review`）。
  **登録リクエスト**: 土曜の Mac 収集（`weekly-collect` の gsc 段）が順位表の先頭から
  10 件送り、台帳を develop へ push する（週 10 件。2026-10-24 までは毎日 10 件）。止まる（Mac の電源断・Google の再ログイン待ち）と月曜の weekly-review-guard が
  `check-gsc-indexing-due` で DUE を出す。手で送るなら `npm run gsc-indexing:request -- --file data/gsc/indexing-priority.txt --stop-at-limit`
- **sitemap（CI・自動）**: `fetch-metrics.yml` の `gsc-sitemaps --submit` が本番 robots.txt の sitemap を送信し、読み込み状況を `data/gsc/sitemaps.json` へ。
  月曜の weekly-review-guard が `check-gsc-sitemaps` で「記録が古い・未登録・送信失敗（権限不足）・エラー・14 日以上未読み込み」を DUE に出す
- **月次（土曜の Mac 収集＋セッション）**: 理由別 UI CSV の取得と正規化は土曜の収集の gsc 段が `check-gsc-ui-due`（30日）の DUE で自動実行し、追跡 SSOT（`gsc-ui/ssot/`）を develop へ push する。突合 → 修正計画 → 観測ログ追記（`/google-search-growth` の validate 以降）はセッションで行う。取得が止まれば `check-gsc-ui-due` を weekly-review が surface。`/gsc-review`（coverage 全体）の深掘り＝理由ごとの例 URL を足す層。
- **週次**: `fetch-metrics.yml`（CI・金 JST 6:00）→ `/weekly-improve`（performance 側）

> [!warning] 何が自動で回り、何が回らないか（2026-09-07 更新）
> **自動（GitHub Actions cron・実績で確認）**: fetch-metrics（週次）/ psi-audit（日次）/
> index-coverage（週次・2026-09-17〜）/ quality-audit（外部リンク・X の生存確認は report 区分）/ r2-sync（main と R2 の画像差分）/ uptime-ping。note の公開状態の照合は土曜の Mac の収集（weekly-collect の note-audit 段・2026-10-25〜・DN-0847）。
> **オフライン surfacer も CI 側で自動**（`weekly-review-guard.yml` が毎週月曜に実行）:
> check-experiment-due / check-gsc-ui-due / **check-gsc-auto-review** / check-google-ui-ssot /
> check-ga4-dimensions を job summary へ出力し、check-internal-links-vs-gsc は hard fail させる。
> **意味判断層**: GSC 記録層と週次レビューは、どちらも土曜の Mac のヘッドレスの Claude Code が回す（GSC は CI の `gsc-auto-review.yml`・claude-code-action から 2026-10-25 に移した・DN-0849）。
> 生存確認は前者が `check-gsc-auto-review`、後者が `check-weekly-review` で、
> どちらも repo 側から沈黙を検知し `automation-failure` Issue になる。
>
> **自動で回っていないもの**:
> 1. **Playwright 経路のうち取得（`fetch-gsc-ui-csv`）は土曜の Mac 収集（gsc 段）が担う**（CI はログインしない）。
>    管理操作系（`ga4-admin:check` / `gsc-indexing:request`）は本人セッション必須のまま月次の手動儀式。放置検知は上の surfacer が担う。
> 2. **`/nsm-experiment measure` の実行も手動**。期限の surface は自動、判断と記録は人（セッション）。
>    実験の start（`running` 遷移）も人の判断＝ルーティンは**推奨までで登録しない**。
>
> **訂正（2026-08-06）**: 本ブロックは 2026-07-30 まで「`/weekly-review` のクラウドルーティンは
> 停止している（W30/W31 手動・guard 2 週連続赤）」と記していたが、**これは誤りだった**。
> 赤の原因は guard の判定方法（保持方針で先週分が削除され構造的に必ず赤くなる偽赤）で、
> ルーティン自体は回っていた（W31・W32 とも自動生成の実績あり）。guard は
> 「現存する最新レビューが先週以降か」判定へ作り替え済み。詳細は
> [measurement-incidents.md](measurement-incidents.md) の 2026-07-30 エントリ。
> **教訓: ゲートが赤いとき、まずゲート自身の欠陥を疑う**（偽赤は偽緑と同じくらい有害）。

- **GA4 管理画面 設定（ローカル手動・随時＋90日で再観測）**: `npm run ga4-admin:check`（観測・dry-run）→ 不足があれば `npm run ga4-admin:apply`（`--commit`）。
  オフラインの `npm run check-ga4-dimensions` が desired state と最後の観測を突合し、blocking な未登録を FAIL にする。

> [!warning] 「取得したつもり」を作らないための不変条件（2026-07-30 制定）
> 1. **失敗は月次サイクルの時計をリセットしない**。マーカーは `lastAttempt`（毎回更新）と `lastComplete`（完全な run のみ更新）を分けて持つ。未ログインで即中断した run が直前の成功記録を消した事故の再発防止。
> 2. **部分成功を `ok` と記録しない**。`row-not-found`（そのスコープに当該理由のページが 0 件＝正常なゼロ）と、`export-button-ambiguous` 等の**失敗**を分けて数え、失敗が 1 件でもあれば `partial`。取得成功 0 件の面は UI 変更の疑いとして `suspiciousScopes` に出す。
> 3. **不完全なら exit 0 にしない**（fetch/normalize ともに）。合成コマンドの `&&` 連鎖がそこで止まる。
> 4. **CSV から得た情報は commit する**。raw CSV は再取得しかできないのに run ディレクトリは gitignore だったため、worktree を捨てた時点で URL 情報が消えていた（2026-07-23 の 1,952 行が実際に消失）。

> [!important] CI 例外＝ブラウザは本人セッションで通る
> 本 doc の原則は「計測は CI/CD 供給が正・ローカル creds 不要（会社 PC はプロキシで外部 API 遮断）」。
> だが `/google-search-growth` は **正当な例外**＝Playwright が**ユーザーの実 Google セッション**で GSC UI を
> 開くため、サービスアカウント API が遮断される環境でも UI CSV を取得できる。初回ログイン/2FA/CAPTCHA は人間、
> 以後の定期取得は土曜の Mac 収集（gsc 段）が担い、失効時だけ人が `npm run auth:login -- --service google` で再ログインする（`check-gsc-ui-due` が催促を続ける）。将来セッションはこれを「ローカルで計測する
> な」ルール違反と誤認して退役させないこと（[measurement-incidents.md](measurement-incidents.md) 2026-06-05 の対象は API）。

## 日次監視（順位と流入の悪化を毎日見る）

- **流れ**: `cloudflare-metrics.yml` の毎日の回（05:23 JST）が `fetch-search-daily` で日別の履歴（台帳 `gsc.daily`・`ga4.daily`）を更新し、同じ判定（`scripts/lib/search-monitor.mjs`）を通知・週次・月次・管理画面 `/metrics/gsc` が読む。止まったときは `ops-audit.yml`（07:45）の `search-daily-freshness` が赤くなる。
- **母集団**: GSC は全地域・Web・確定値・太平洋時間。全体は byProperty、速報とそれ以外は日ごとに見出しリンクを畳んでから足した byPage。週次の「Google クリック」（日本のみ）とは引き算しない。速報の一覧は `config/exam-day-pages.json` から作るので、当日ページを足せば追従し、該当の日は次の回が取り直す。
- **要調査**: 速報以外で、両週 1,000 表示以上・基準週 50 クリック以上のとき、順位が 2 位以上後退し、クリックか表示が 25% 以上減った状態が確定日 2 日続いたら案件にする。発生前の 7 日を固定の基準にし、差が順位 1 位以内・クリック 15% 減以内に 3 確定日続けて戻ったら復旧、季節差などは `npm run record-search-decision -- --close` で根拠を書いて解除する。欠測の日は進めも戻しもしない。
- **しきい値の根拠（2026-12-23・2026-09-14〜12-21 の 99 終端を再生）**: 案件は 2 件。9/16 発生・9/25 復旧（9 月上旬の試験期の反動と見られる）と、12/10 発生（12/11 に 2 日目）。試験直後の 10/11〜10/12・11/1〜11/6 は表示とクリックの減で注意だけが付き、案件にならない。12/6 は全体が +3.47 位でも速報の反動だけなので注意どまり。4 週運用したら見直す。
- **戻し方**: 取得や通知が乱れたら、ワークフローの `Fetch daily search history and judge` の段を外す。履歴のファイルは消さない（`npm run fetch-search-daily -- --full` で作り直せる。GSC は 16 か月まで）。

## 判断マトリクス（原因バケット → 打ち手）

URL Inspection の `coverage_state` と `page_fetch_state` から真因を切り分ける（推測ではなく実データで）。memory `reference_gsc_diagnosis_toolkit` の判定ロジックを本 doc に移植・SSOT 化。

| 観測 | 真因 | 打ち手 |
|---|---|---|
| `検出-未登録` 多 + `page_fetch=SUCCESSFUL` | **ドメイン権威性**（技術問題なし。Google が登録価値を低く判定） | 外部被リンク獲得・独自データ資産・薄いページの統合／**量の抑制**（低権威ドメインへの大量追加は index 率を下げる）。内部リンク追加・title 調整では動かない |
| `page_fetch` が SUCCESSFUL 以外 | **技術**（fetch 失敗 / robots / 5xx / SSR 破壊） | 最優先で修正。SSR は curl で `<main>` + 主要キーワード確認（[measurement-incidents.md](measurement-incidents.md) W16 BAILOUT） |
| `404` / `redirect` / canonical 不一致 | **hygiene**（sitemap が無効/重複を申告） | 該当 URL を sitemap から除外 or 正リダイレクト。`.claude/todo/` に起票 |
| `代替ページ(canonical)` | 重複判定 | canonical 統合の意図と一致するか確認 |
| index 済みなのに 90 日 imp=0 | 戦略資産集中の根拠 | 低価値ロングテールは強化対象外 |

### 総監 CNI 5分類の運用ルール（search-growth:cem-plan）

月次 URL Inspection（上記 CI cadence）後に `npm run search-growth:cem-plan` を実行し、総監
crawled-not-indexed 母集合を `KEEP / IMPROVE / CONSOLIDATE / NOINDEX_REVIEW / MONITOR` へ再分類する。
出力は `.claude/state/improvements/cem-index-consolidation-YYYY-MM-DD.{json,md}`。

- **再分類**: `MONITOR` のうち **2 回連続で未登録**になった URL だけを再分類する（1 回では動かさない）
- **CONSOLIDATE の承認ゲート**: CONSOLIDATE > 0 のときのみ、source / target / 残す固有情報 / 需要を
  **最大 10 件**で提示し、**明示承認後に** pilot する。1 deploy 最大 10 source URL。メタ一括変更・
  類似記事の新規量産・一括 noindex は禁止
- **権威性レバー（独自データ）の効果判定**: 公開から 28 日で impressions / indexed、56 日で参照
  ドメインまたは外部リンク獲得を判定する。量産は成果確認後に決める

### 補助ツール（深掘り時）

- 母集合生成: `node scripts/search/list-sitemap-urls.mjs`（公開 sitemap → 全 URL・creds 不要）
- URL Inspection: `npm run inspect-url -- --file <list>`（2,000 URL/日/property 上限）
- 集計→履歴: `node scripts/search/append-coverage-history.mjs --batch <path> --date <YYYY-MM-DD> --sitemap-count N`
- 既存分析（手順は memory の reference_gsc_diagnosis_toolkit）: `scripts/search/extract-gsc-coverage-urls.mjs`（未登録の理由ごとの URL 一覧 ex0〜ex4）→ `scripts/search/analyze-gsc-coverage.mjs`（Inspection と検索の数字の突き合わせ）・`scripts/search/analyze-hubs.mjs`（hub 強化の優先度）・`scripts/search/build-noindex-candidates.mjs`（noindex 候補）・`scripts/checks/verify-html-links.mjs`（本番 HTML に内部リンクが出ているか）

## データの所在

| 種別 | パス |
|---|---|
| URL Inspection 生データ | `data/gsc/url-inspection/*.json` |
| indexed_ratio 時系列 | `data/gsc/index-coverage.json` |
| GSC query/page/date | `data/gsc/reports/<日付>.json` |
| 改善候補（performance） | `.claude/state/improvements/*.md` |
| GSC UI 理由別 CSV（生・**gitignore**・再取得のみ） | `data/gsc/ui/<run>/`（raw ZIP + manifest + `normalized/*.json`） |
| **GSC UI 情報の SSOT（committed）** | `data/gsc/ui-urls.json（units[<issue>--<scope>]）`（最新 URL 一覧）＋ `ui-history.json`（run 別件数）＋ `ssot/diff/<runId>.json`（URL 増減） |
| GSC UI 取得マーカー（committed） | `data/gsc/ui-last-run.json`（schemaVersion 3＝`lastAttempt`／`lastComplete`／`legacy`。`check-gsc-ui-due` が参照） |
| GA4 管理画面 設定の期待値 | `config/ga4-admin-desired-state.json` |
| GA4 管理画面 設定の観測（committed） | `data/ga4/admin-inventory.json` ＋ `history.json` |
| インデックス登録リクエストの記録（committed・**SSOT**） | `data/gsc/indexing-requests.json` ＋ `history.json`（診断 state / reason / crawl・index 許可 / 送信結果）|
| 実験台帳（committed） | `data/business/experiments.json`（`/nsm-experiment` が管理・`check-experiment-due` が期限判定）|
| 検索流入 修正計画 | `.claude/state/improvements/search-growth-latest.md`（run JSON は gitignore） |
| 総監 CNI 5分類の実行結果（committed） | `.claude/state/improvements/cem-index-consolidation-YYYY-MM-DD.{json,md}` |

## 観測・判断ログ（append-only・人間の意思決定記録）

> 数値は `data/gsc/index-coverage.json` を正とする。ここには「何を観測し、何を打ち手に決めたか」を記す。

書き手は 5 系統（自動 2 + 手動 3）。見出しに区別を付けて同じ時系列に積む:

- `### YYYY-MM-DD（coverage・自動レビュー）`（旧称 月次）/ `### YYYY-MM-DD（週次・自動レビュー）` —
  土曜の GSC の記録層（weekly-review.sh・旧 `gsc-auto-review.yml`）の自動記録。**人間の上書き・追記は歓迎**（後から
  同日付で手動エントリを足しても良い）。エントリ長は週次 20 行 / 月次 25 行以内に収める。
  沈黙検知は `check-gsc-auto-review`（weekly-review-guard が毎週実行し DUE なら Issue 起票）
- `### YYYY-MM-DD（月次・/gsc-review）` — coverage の観測と打ち手（手動。応急・深掘り・上書き用）
- `### YYYY-MM-DD（月次・画面の実査）` — API と CI の記録で取れない 4 項目（メッセージ・生成 AI 機能の表示・外部リンク＝note.com・x.com 以外のリンク元サイト数・クロールの統計情報）。手順は /gsc-review の「月次の画面の実査」
- `### YYYY-MM-DD（週次・/weekly-improve）` — performance 候補の裁定（採用→EXP-ID / 見送り→理由 /
  保留→**再浮上の条件**）。`improvements/{date}.md` は候補の生データ、ここはそれが**どう裁定されたか**の記録

> [!important] 自動エントリは「裁定済み」を上書きしない
> GSC の記録層は追記前に直近 2 エントリを読み、**再浮上の条件**を満たさない候補を再提案しない。
> 既存エントリの編集・削除もしない（append-only）。同じ候補が毎週蒸し返される状態は
> 「保留に条件が書かれていない」サインなので、人間側が条件を明記して解消する。

### 2026-08-04（performance・High-Impr-Low-CTR 4 本の裁定 → 全部見送り）

**候補**（`gsc-page-2026-07-30`・窓 6/29〜7/27）: 表示は多いのにクリックが付かない 4 URL。
当初はメタ（title / description）改善の 28 日実験にする想定だった。

| URL | 表示 | CTR | 平均順位 | 主クエリ（`gsc-page-query`） |
|---|--:|--:|--:|---|
| civil-1-textbook-scraper | 244 | 0.82% | 9.7 | スクレーパとは（112） |
| civil-1-textbook-network-schedule | 131 | 0.76% | 32.5 | ネットワーク工程表（31・**順位 63.7**） |
| pe-comprehensive-management-break-even-point | 85 | 1.18% | 8.2 | 優劣分岐点(とは)（61） |
| civil-1-primary-r07-b | 78 | 1.28% | 6.7 | **クエリ行なし**（全て閾値未満） |

**裁定: 4 本とも見送り。メタ改善の余地が無い。**

本番の `<title>` を実機で確認したところ、**既に主クエリと完全に一致**していた:

- scraper: `スクレーパとは｜3種類の違いと運搬距離を図解【1級土木】`
- break-even-point: `優劣分岐点とは｜計算式・損益分岐点との違い・CVP分析【技術士総監 経済性管理】`
- network-schedule: `ネットワーク式工程表とは｜EST・LFT・クリティカルパス・フロート【1級土木施工管理技士】`

そのうえで、これは **CTR の異常ですらない**。平均 8〜10 位の期待 CTR は 1〜2% 程度で、
表示 112 なら期待クリックは 1〜2 本。0 本の観測はポアソンで珍しくない（P(0|1.7)≈18%）。
「High-Impr-Low-CTR」として拾われたのは**表示の絶対数が小さいまま比を取った**ため。

- network-schedule は主クエリの順位が **63.7**＝メタを変えても表示すら増えない。順位の問題。
- primary-r07-b はクエリが 1 行も閾値を超えず、**何に向けて直すのかを決められない**。

**再浮上の条件**: 同一 URL が「順位 ≤ 10 かつ表示 ≥ 300/28日 かつ CTR < 2%」を 2 期間連続で満たしたとき。
それ未満でメタ実験を起こさない（分母不足で効果を読めず、実験台帳だけが埋まる）。

**学び**: 「表示が多いのに CTR が低い」を機械が surface した候補は、**実験を起こす前に
①本番の title/description を実機で見る ②主クエリの順位を見る ③期待クリック数を出す**
の 3 点を通す。今回は 4 本中 4 本がこの 3 点で落ちた。

### 2026-08-04（EXP-006 中間読み・偶然の対照群つき）

**観測**（URL 検査 20 本を再診断・7/30 リクエストから 5 日後）

7/30 の run は送信上限 10 件で打ち止めになり、対象 20 本が**リクエスト群 10 / 未リクエスト群 10**に
割れていた（`data/gsc/indexing-requests.json` の `accepted` と `limit-reached`）。意図した実験ではないが、
同じ日に同じ基準で選ばれた 20 本なので、そのまま対照群として使える。

| 群 | 5 日後に登録された本数 |
|---|--:|
| リクエストした 10 本 | **5**（road-act / port-regulations / leveling / explosives-act / loader） |
| 上限で送れなかった 10 本 | **2**（grader-compaction / river-act） |

> [!warning] URL 検査の 1 回読みは信用しない（この run で判明）
> 同じ 20 本を **30 分あけて 2 回**読んだところ（dry-run 05:04 → commit 05:35）、
> **4 本で判定が食い違った**（一致 16/20＝**不一致率 20%**）。
> 内訳: leveling / explosives-act / river-act は「未登録 → 登録済み」、
> demolition は逆に「登録済み → 未登録」。30 分で実際に index 状態がこう動くとは考えにくく、
> **パネルの読み取りが不安定**（描画完了前に判定している疑い）と見るのが妥当。
> 上表は新しい方（05:35）の読みを採用しているが、**±2 本程度はぶれる前提**で扱う。
> 登録本数の権威は URL 検査の単発読みではなく **GSC のカバレッジレポート**（月次 CI）に置く。

**判断**: 「crawled-not-indexed へのインデックス登録リクエストは効く」と**まだ断定しない**。
5/10 vs 2/10 は方向としては支持的で、古い読み（4/10 vs 1/10）とも向きは一致するが、
n=10+10 では偶然と区別できず（Fisher の正確検定で p≈0.35）、しかも上のとおり**測定器自体が 20% ぶれる**。
EXP-006 の本判定は予定どおり next_check 2026-08-27 に、カバレッジレポートで行う。

**打ち手**: 残る未登録へ 2 回目のリクエストを送信 → **受理 10 / 送信失敗 3**。
これで civil-1 textbook はリクエスト済み 20 に近づき、次回の読みでは対照群が消える。
**対照群を潰す前に今回の差を記録として残す**のがこのエントリの目的。

**副産物（スクリプトの偽成功を 1 件修正）**: この run で 3 本が `button-not-found`
（labor-standards / work-scheduling / management-subplans）だったのに、コンソールのサマリーは
「リクエスト受理 10 件」としか出さず**失敗に一切触れず exit 0** だった。
受理数だけを出す設計は「全部送れた」と誤読させる。失敗の内訳を必ず出し、
1 件でも送れなければ exit 2 にするよう `gsc-request-indexing.mjs` を修正した
（CLAUDE.md §9「検査ゼロを PASS と呼ばない・実行系も同じ」）。
この 3 本は次回 run に持ち越す。
判定は `scripts/lib/report-honesty.mjs` の `collectFailedRequests` へ切り出し、
`tests/report-honesty.test.mjs` で固定した（同じ形のバグが同日に A8 側でも 2 件出たため共通化）。
要点は **未知の status を成功側へ倒さない**こと＝新しい失敗理由が増えても静かに通らない。

### 2026-07-30（月次・UI CSV 全量取得 → 未登録の切り分け）

**観測**（GSC UI CSV 1,964 行を全量取得・truncation なし・`complete=true`）

| GSC の理由 | 件数 | サイトマップの URL そのもの | 実体 |
|---|--:|--:|---|
| ページにリダイレクトがあります | 856 | **0** | 旧階層 URL ＋ `http://`・`www.` バリアント。301 が正しく効いている |
| 見つかりませんでした(404) | 297 | **0** | 全部サイトマップ外＝過去に存在した URL |
| 代替ページ(canonical) | 157 | **0** | 全 157 件が `?tag=` 付きのタグ絞り込みページ。canonical が正しく効いている |
| アクセス禁止(403) | 5 | **0** | サイトマップ外 |
| クロール済み - インデックス未登録 | 350 | **300** | ← 唯一の実質的な未登録 |

> [!important] 1,315 件は正常な除外＝触らない（この判断を再調査しないこと）
> redirect 856 / 404 297 / canonical 157 / 403 5 は **サイトマップに 1 件も入っていない**。
> 直近 28 日の表示は redirect で 1・404 で 0。内部リンクからの参照も 0（公開ページからは 0 件。
> 未公開ページ同士のリンク 3 件のみ）。**ここを直しても登録ページは 1 件も増えない。**
> 旧 URL 自体を GSC から消す方法は無く、Google が再クロールをやめるまで数ヶ月〜年単位で残る。
> 301 を 410 に変えれば「リダイレクト」バケットからは早く外れるが「404」バケットへ移るだけで、
> 外部被リンクの評価を捨てるリスクがあるため**推奨しない**。
> 能動的に減らせるレバーは「内部リンクが旧 URL を指さないこと」だけ → `check-internal-links-vs-gsc` で機械化した。

**判断**: 登録ページ数を KPI にしない。理由は期待値。

- 総監キーワードページは **登録済み 471 本の 28 日実績が表示 447・クリック 2**（表示>0 は 36 本＝7.6%）。
  未登録 190 本を全部登録できても期待は表示 +180・クリック +0〜1。
- サイト全体 1,073 本で表示 1,141・クリック 25。**うちクリック 21（84%）が `keyword-2026` 1 ページ**
  （表示 242・平均 7.8 位・CTR 18.7%）。指名検索に完全一致する束ねページが効いている。
- 未登録 300 件を group 別に期待値化すると **civil-1 textbook 20 本（13.2 表示/本 → 期待 +264）が最大**で、
  190 本のキーワードページ（+180）を上回る。工数は 1/10。

**打ち手**: EXP-006（civil-1 textbook 20 本のインデックス登録リクエスト）を start。next_check 2026-08-27。
20 本すべて robots ALLOWED・canonical 一致・カテゴリページから直リンク有＝技術的阻害ゼロを URL 検査で確認済み。
効果が出なければ「リクエストは crawled-not-indexed に効かない」を学びとして記録し、施策候補から外す。

**未解決**: 190/661 が未登録な理由は特定できなかった。本文長（未登録の方が長い: 中央値 3,474 vs 2,819 字）・
公開月（両群ほぼ 2026-04）・内部被リンク数（両群とも中央値 4）のどれでも登録済みと分離しない。
ページ単位の属性では説明がつかず、サイト全体の選別と見ている。期待値が低いため原因究明は保留。
### 2026-04-27（初回計測）

- batch: `inspection-batch-2026-04-27*.json`（756 件）
- 送信して登録 **407（54%）** / 検出-未登録 **219（29%）** / クロール済み未登録 17 / redirect 48 / 404 20 / other 45
- 診断: `page_fetch=SUCCESSFUL` 多数 → 技術問題なし＝**ドメイン権威性**が主因
- 判断: 内部施策は天井（2026-04 GSC pivot）。独自データ + 外部被リンクへ集中。noindex 判断は受験期ピーク後（2026-08 以降）

### 2026-06-19（トラフィック減の再調査）

- published 1,012 / sitemap 1,030。GSC clicks ≈ 5/日（横ばい）、impressions 3 週で約 −30%、平均順位 約23→37（ブレンド悪化）。GA4 organic 760/週は GSC クリックの約20倍＝大半 Bing/Yahoo
- 診断: 4 月以降 +256 ページ追加。**低権威ドメインへの量追加は index 率を下げる方向**（discovered-not-indexed を増やす仮説）。スクレープドーザ等の定義ロングテール個別 SEO は換金性ゼロで誤差
- 判断: ①量の追加を止める（`no-new-keyword-pages` と整合）②独自データ + 被リンクで権威性 ③hygiene 即修正。本管理システム（gsc-index-auditor + 月次 CI + /gsc-review）を新設して継続追跡へ
- 残課題: 「+256 ページで index 率が実際に下がったか」は最新 URL Inspection で確定予定（`index-coverage.yml` 実行後に `/gsc-review`）→ **2026-06-22 に決着。No（下がっていない）**

### 2026-06-22（残課題の決着 + 流入減の再診断）

- batch: `inspection-batch-2026-06-19T13-26-17.json`（1,030 件）を `append-coverage-history.mjs` で履歴へ反映（4/27 以降止まっていた履歴を是正）
- 送信して登録 **840（index_ratio 81.6%）** / クロール済み-未登録 144 / 検出-未登録 39 / redirect **0** / 404 **0** / other 7。page_fetch は 986 SUCCESSFUL（43 は UNSPECIFIED＝直近追加の新規ページで本登録待ち）
- 決着: +256 ページ後も index 率は **54% → 82%** に改善。**「ドメイン権威性の壁で半分未 index」という 4/27〜6/19 の前提は失効**。`indexed_ratio` は目標 80% を達成、hygiene は 0
- 流入減（impr 3 週で −30% / 平均順位 23→37）の真因再診断: ①順位悪化の大半は新規ページ（pos 80-90）による **blended 平均の希釈アーティファクト**で、価値ページ（scraper pos 9.1 / keyword-2026 pos 7.2）は安定 ②本損失は **CTR 欠落**（上位表示なのに near-zero click。break-even-point pos 5.4 で CTR 0.5%、primary-r07-a pos 7.1 で 0 click 等）
- 追検証（同日・現物照合）: ①空 description 仮説は**外れ**（YAML 折りたたみで本文あり）。pos 7-10 の CTR 1.4-2.5% はその順位帯で標準値＝スニペット書換の上積みは数クリック。タイトルは 5/17 リライトで実クエリ整合済 ②過去問 56 本中 **23 本が crawled-not-indexed** だが、robots=ALLOWED / indexing=ALLOWED / canonical 一致 / fetch=SUCCESSFUL ＝**技術バグ無し**。本文も 8-13 万字で薄くない。旧年度（h26-r05）中心の低需要ページを Google が価値判断で未登録にしているだけで、on-page で強制 index 不可。在庫高需要の r07 は index 済
- 判断（確定）: 在庫下の技術・on-page SEO レバーは**全数健全/最適化済み**。GSC 流入を実質的に動かせるのは**ドメイン権威性（独自データ + 外部被リンク）のみ**で、これは code 編集でなく継続プログラム。個別ページの seoTitle/description 微修正の量産はしない（換金性ゼロ・上積み誤差）。実行タスクは `.claude/todo/backlog.md`「SEO 権威性トラック」へ起票。GSC 数値悪化を見ても on-page を増やさない（[[hub-strengthening-approach]]・2026-04 pivot と整合）

### 2026-07-02（月次・/gsc-review — index 率の揺り戻し）

- batch: `inspection-batch-2026-07-01T05-04-05.json`（1,051 件）
- 送信して登録 **784（index_ratio 74.6%）** / クロール済み-未登録 240 / 検出-未登録 25 / 代替canonical 2 / redirect **0** / 404 **0**
- 前回差分（6/19→7/1）: indexed 840→784（**−56**）、index_ratio 81.6%→**74.6%**、クロール済み-未登録 144→240。**駆動要因＝既存 indexed 126 本が「クロール済み-未登録」へ回帰**（新規 URL の登録待ちは僅か 8 本＝登録待ちバックログではない）
- 回帰の分布: **総監キーワード 97 / civil-1 guide・過去問 21 / civil-2 3 / concrete 3 / pe-construction 1 / category 1**（サンプル: guide-career-salary / guide-four-management / primary-h30-a / secondary-*-past-problems ほか）
- 診断: hygiene 0（404/redirect ゼロ・page_fetch 健全）＝技術問題なし。原因バケット＝**ドメイン権威性/index selection**（Google が既存ページの登録価値を再評価し demote）。6/22 の「82% 達成・権威性の壁失効」は**部分的に揺り戻し**＝index 選択は低権威ドメインで volatile。6/22 で観測した「低需要ページの未登録」が総監キーワード群にも広がった形
- 判断（推奨・様子見＋権威性トラック継続）: ①on-page 微修正はしない（マトリクス：権威性バケットは title/内部リンクで動かない・6/22 確定判断を踏襲）②hygiene タスクなし（404/redirect=0）③打ち手は独自データ + 外部被リンク（`.claude/todo/backlog.md`「SEO 権威性トラック」）④**7月は受験期の需要変動が交絡＝単月で結論しない。8月 再測定で回帰が継続・拡大するなら総監キーワード薄ページの統合を検討**（[[no-new-keyword-pages]] と整合＝新規作成でなく既存の統合）

### 2026-07-10（5/17 前後の急落の遡及 root cause 診断）

- 発端: ユーザーが GSC UI で「5/17 あたりからパフォーマンスが極端に下がった（それまでは順調に成長）」を観測。当時 W20 の週次レビューが欠落しており即時 RCA が無かったため遡及診断
- 突合方法: `gsc-page-2026-05-16`（4/15-5/13）と `gsc-page-2026-06-19`（5/19-6/16）の**同一 URL 集合**（before top200）を追跡（新規ページ混入による blended 希釈を排除）。中間窓 `gsc-page-2026-05-29`（4/28-5/26）で消失時期を挟み撃ち
- 観測（下落はサイト全面でなく**総監キーワード群に集中**）:
  - 総監キーワード（n=110）: clicks **103→38（−63%）**・impressions −15%・**24 本が検索結果から完全消失**・ほか 10 本が順位 5 以上悪化（human-error-probability 5.9→15.1 / digital-rights 8.9→28.3 / process-safety-mgmt 10.8→68 等）
  - 対照群は無傷〜改善: civil その他 clicks +47%・civil primary（5/16 ExamPoint 1,144 件削除の対象）clicks 2→7・impressions +27% ＝ **ExamPoint 削除は原因から除外**
  - GA4 週次はサイト全体で**一貫成長**（W20 673 → W26 1,801 sessions）＝下落は Google 検索のみ。W21 レビューの「セッション −51.7%」は取得窓欠損の**計算アーティファクト**（正: W20→W21 は 673→907 と増加）
  - 消失 24 本は 4/28-5/26 窓では表示あり（うち複数が pos 44〜79 に崩落済み）→ 5/19-6/16 窓でゼロ ＝ 消失時期は **5月中旬〜下旬**。7/2 の「クロール済み-未登録 回帰 126 本（総監 97）」の前段
- 外因の確定: **Google May 2026 core update が 5/21〜6/2 にロールアウト**（3月 update 完了 4/8 からわずか 6 週の異例の短間隔・ロールアウト前週から volatility 報告あり）。消失・順位崩落の時期と正確に一致。既存ログ（6/19・6/22・7/2）はこの外因に言及がなく「権威性 volatile」とだけ診断していた＝**demote の引き金はコアアップデートによる品質再評価**と特定
- 副因: 5/11 deploy（0e2acbdad）の **seoTitle 723 件一括変更**。旧「{title} ｜ 総合技術監理 キーワード集 2026」→新「{title} ｜ 技術士 総合技術監理部門 キーワード集」で **「2026」トークンを全ページから削除** → 「総監キーワード2026」（pos 6.6）等の年度系クエリがクエリレポートから消失。またコアアップデート直前に最大コーパスの全面書き換え＝再クロール churn を最大化。robots.txt AI ブロック（5/16）は Googlebot 非対象で無関係
- 診断（確定）: **主因＝May 2026 コアアップデート（5/21-6/2）が総監キーワード薄ページ群を品質再評価で demote**（順位崩落→index selection 除外の連鎖）。副因＝直前の 723 件 title 一括変更（年度クエリ喪失＋churn）。時期・対象の集中・対照群の無傷がすべて整合。この demote が 7月の AdSense「非インデックス 265 本」問題の源流
- 判断: ①打ち手は既に正しい方向で進行中（薄層 112 本フルリライト完遂＝コアアップデート demote への正攻法。次のコアアップデートで再評価される）② title の再変更はしない（年度クエリは hub keyword-2026 が捕捉・一括改変の反復はリスク）③**教訓: 大規模一括改変（数百件単位の title/本文）はコアアップデート時期と重なると被害を増幅する＝分割デプロイし、改変直後 2 週間は GSC 日次を監視**④GSC 日次データの 5/4-5/24 欠損と W20 レビュー欠落が RCA を 2 ヶ月遅らせた＝週次 PDCA の継続で再発防止

### 2026-08-06（週次・自動レビュー）

- 観測: GSC 07/01-07/29（page 453行・完全）＋ query 06/29-07/27、GA4 28日比 07/23→07/30。候補: High-Impr-Low-CTR 33 / Rank-Stuck 17 / Traffic-Drop 9 / Hidden-Winner 27 / SNS-Source-Shift 2。Cannibalization・Content-Decay・Orphan-Query は ✓（0件）
- 上位候補と推奨:
  1. **SNS-Source-Shift**: note/referral 427→91 sessions（−78.7%）・x/social 152→16（−89.5%）。推奨=投稿停止/UTM欠落/リンク切れの現物照合
  2. **Traffic-Drop**: `/docs/civil-construction-1-guide-strategy` sessions 641→421（−34.3%）。engagement 悪化なし＝流入元側の変化を疑う
  3. **CTR実験候補**: `/docs/civil-construction-1-textbook-scraper` impr 236・clicks 2-3・pos 9.6（「スクレーパとは」impr 112・clicks 0・pos 8.7）。CEM demote バケット外
  - 他 5 件（Hidden-Winner 非総監群の実需要 27 件・network-schedule pos 63.7 等）→ improvements/2026-08-06.md
- 自動裁定:
  - SNS 急落 → 推奨=現物照合タスク化（実験でなく運用確認。note/X の投稿状況と UTM を実体で確認）
  - guide-strategy 減 → 保留（再浮上条件: 8月再測定でも −20% 超継続なら要診断。単月ローリング比のため）
  - scraper CTR → 推奨=実験化候補（メタ実験・最大 5 URL・14〜28 日の形で /nsm-experiment propose へ）
  - CEM 権威性バケットの減（whitepaper-study-map 等）→ 保留（裁定済み方針どおり on-page 修正せず。再浮上条件: 8月再測定で回帰継続・拡大なら薄ページ統合を検討）
- 注記: 自動生成（metrics-analyzer・人間の上書き歓迎）。GA4 は limit=100 打切りアーティファクト 8 件を Traffic-Drop から除外済み

### 2026-08-06（月次・自動レビュー）

- batch: `inspection-batch-2026-08-01T05-03-32.json`（1,109 件・history 8/1 エントリと完全一致）
- 観測: inspected 1,109 / sitemap 1,109 / indexed **795（index_ratio 71.7%）**・前回比 **−2.9pt**（74.6%→71.7%）/ クロール済み-未登録 **292**（240→292・net +52）/ 検出-未登録 4 / redirect 0 / 404 0 / other 18
- 増分内訳（URL 単位遷移の直接比較）: 新規に未登録へ落ちた 126 件＝**総監 89** / pe-construction 12 / civil-1 12 / civil-2 10 / concrete 3。逆に未登録→indexed 回復 74 件（うち総監 66）＝閾値近傍で thrashing しつつ**正味は悪化方向**
- **総監回帰の判定: 継続・拡大**。総監の未登録件数 182→205（net +23）・母数比 25.1%→28.2%（母数 724→728 でほぼ一定）。**7/2 裁定の再浮上条件「8月再測定で回帰が継続・拡大」に該当** → 総監薄ページの統合（[[no-new-keyword-pages]] と整合）＋被リンク等の権威性トラックを検討開始する材料が揃った
- 新規 URL +58（sitemap 1,051→1,109）: indexed 37（64%）/ other 18 / discovered 2 / 未登録 1。新規は速やかに登録されており健全
- 原因バケット:
  - 権威性: 未登録 292 件は全件 page_fetch SUCCESSFUL＝クロール正常で index 価値の低評価。総監が支配的（主因）
  - 技術: 該当なし（fetch 失敗・robots・5xx ゼロ）
  - hygiene: 404/redirect 0。canonical 不一致 2 件（/about・/category/civil-construction-2）は indexed 済みで軽微
- other 18 の中身: 全件 concrete-diagnostician 系の 8月新規ページで「URL 未認識」＝単純な未クロール。9月測定で残留有無のみ確認（放置で可）
- 推奨アクション: ①再浮上条件成立につき、次の対話セッションで総監薄ページ統合の対象選定を検討（実行判断は人間）②hygiene タスクなし ③メタ一括変更は不可（実験形式のみ）
- 異常フラグ: なし（ratio≥60%・低下<5pt・discovered 4・hygiene 0・inspected=sitemap・results 整合）
- 注記: 自動生成（gsc-index-auditor 診断・最終決定は人間）

### 2026-08-14（週次・自動レビュー）

- 観測: GSC page/query 07/13-08/10（各100行・truncated）＋ page×query 176行（完全）、GA4 28日比 07/16-08/12。候補: High-Impr-Low-CTR 4 / Rank-Stuck 13 / Traffic-Drop 37 / Hidden-Winner 32。Orphan-Query・SNS-Source-Shift・Cannibalization・Content-Decay は ✓（0件）
- 上位候補と推奨:
  1. **サイト全体流入減**: GA4 週次 sessions 3335→1577→1458→1053（4週で−68%・直近週も−27.8%）。GSC clicks は 259→221 と緩やか＝GA4 減の主因は SNS/リファラル側の疑い。推奨=検索/SNS の切り分け診断（現物照合）
  2. **guide-strategy 再浮上**: `/docs/civil-construction-1-guide-strategy` sessions 641→421→64→45 と加速崩壊・−20% 超継続で 8/6 保留の再浮上条件成立。engagement 0.58 不変＝流入元側。推奨=要診断（severe 格上げ）
  3. **Hidden-Winner**: `/docs/civil-construction-2-secondary-experience-writing-guide` sessions 386・eng 0.62（`-secondary-r07` も 377・0.74）。戦略外 civil-2 が最大の稼ぎ頭。推奨=導線強化の検討
  - 他 7 件（pe-comprehensive keyword-2026 −172 sessions・network-schedule pos 60 等）→ improvements/2026-08-14.md
- 自動裁定:
  - サイト全体減 → 推奨=切り分け診断タスク化（実験でなく運用確認。Traffic-Drop 37 件の大半は全体トレンド反映疑いのため個別対処より先）
  - guide-strategy → 推奨=要診断（8/6 保留→再浮上条件成立。on-page でなく流入元調査から）
  - civil-2 経験記述 Hidden-Winner → 保留（再浮上条件: 次回計測でも sessions 300 超維持なら導線強化を実験化）
  - SNS 急落（8/6 裁定済み）→ note/referral は回復基調（56→78）・x/social は下げ止まらず（16→11→8）。裁定維持（現物照合タスクの完了確認待ち）
  - scraper CTR（8/6 実験化候補）→ 裁定維持（pos 9.6→8.0 と改善するも CTR 1% 前後で張り付き＝タイトル実験の妥当性むしろ強まる）
- 注記: 自動生成（metrics-analyzer・人間の上書き歓迎）。GSC page/query が limit=100 truncated で前週（453行・完全）よりカバレッジ低下——High-Impr-Low-CTR 33→4 件の急減は実態でなくカバレッジ差の可能性大。GA4 Traffic-Drop から打切りアーティファクト 8 件除外済み

### 2026-08-21（週次・自動レビュー）

- 観測: **最新計測ファイルが前回 8/14 レビューと同一の観測窓**（2026-08-13T21-36 取得・fetch-metrics のその後の更新なし。鮮度ゲートは 8 日で閾値内＝中止条件非該当）。GSC page/query 07/13-08/10（page×query 176行・完全）＋ GA4 28日比。候補: High-Impr-Low-CTR 4（+境界1）/ Rank-Stuck 51 / Traffic-Drop 37 / Hidden-Winner 32。Orphan-Query・SNS-Source-Shift・Cannibalization・Content-Decay は ✓（0件）
- 上位候補と推奨:
  1. **データ窓の停滞**: 本週の新規シグナルなし＝全候補が前回データの再掲。推奨=次回対話セッションで `gh workflow run fetch-metrics.yml` の実行状況を確認（鮮度ゲートが 9 日以上になれば自動で【要確認】化する）
  2. **scraper CTR**: `/docs/civil-construction-1-textbook-scraper` impr 184 / CTR 1.09% / pos 7.9（前週比 pos 9.3→7.9 改善も CTR 横ばい）。推奨=8/6 実験化候補の裁定維持・新規データ確認後に title 実験（最大 5 URL・14〜28 日形式）
  3. **Rank-Stuck 上位**: `pe-comprehensive-management-r8-essay-keyword-forecast` impr 315 / CTR 9.5% / pos 8.6。推奨=新規データ確認後にコンテンツ追記候補として検討
  - 他（keyword-2026 / break-even-point / guide-strategy 等）→ improvements/2026-08-21.md
- 自動裁定:
  - サイト全体流入減（8/14 裁定=切り分け診断タスク化）→ 裁定維持（同一データにつき進展なし・現物照合タスクの完了確認待ち）
  - guide-strategy 要診断（8/14 格上げ）→ 裁定維持（64→45 は前回と同値・流入元調査から）
  - civil-2 経験記述 Hidden-Winner → **保留継続**（386 / 377 sessions は再浮上条件「次回計測で 300 超」を数値上満たすが、同一データの再掲であり新規計測と見なさない）
  - scraper CTR 実験化候補 → 裁定維持（上記 2）
- 注記: 自動生成（metrics-analyzer・人間の上書き歓迎）。GSC page/query 単体は limit=100 truncated、GA4 page も丁度 100 件で上位カットの疑い（meta にフラグなし）。GA4 Traffic-Drop は 4 週ローリング窓の代理指標であり厳密な週次 WoW ではない

### 2026-08-22（GSC UI完全取得・EXP-006終了・総監5分類）

- 観測: GSC UI run `2026-08-22T07-46-59Z` は16ユニット・失敗0・truncated 0・reject 0。allKnownはcrawled-not-indexed 353 / redirect 857 / 404 297 / canonical 160 / 403 5 / noindex 2 / discovered 3、allSubmittedのcrawled-not-indexedは302
- 8/1 URL Inspectionとの比較: 現行sitemap相当のCNIは292→302（+10）、総監は205→209（+4）。総監は追加21・離脱17で、固定障害ではなくindex selectionの入れ替わりが継続
- EXP-006: civil-1 textbook 20本のうちCNI残存13・離脱7（indexed一覧では未確認）。事前基準により`partial`で終了し、同一URLへの登録リクエスト反復を中止。2026-09-01の月次Inspectionで事後確認する
- 総監209本: `KEEP 31 / IMPROVE 19 / CONSOLIDATE 0 / NOINDEX_REVIEW 0 / MONITOR 159`。159本は更新60日未満または直近2回連続未登録を未確認であり、統合不要ではなく判定保留
- 判断: 技術修正候補0。2026-09-01までは総監MDX・title・301・noindexを変更しない。次回全件performanceデータと月次Inspection後に再分類し、統合候補が出ても本文差分を確認した最大5〜10クラスタだけを承認対象にする

### 2026-08-26（DN-0106 Phase 2・アクセス停滞RCA）

- 観測: GSC `date`（10回分・137日・重複排除）とGA4 `channel`（28日移動窓×8時点）を時系列化し、
  `page`完全取得（`truncated:false`）2時点（06-29〜07-27 / 07-25〜08-22）をfamily別に比較
- 結論: **直近1ヶ月の減少は季節性が支配的**。GSC clicks減少-201の82%は総監(-115)・建設部門(-51)の
  2資格に集中し、両資格ともimpressionsも比例減（技術士総監筆記07-19〜20直後に一致）。GA4の
  Organic Search(-37%)・Organic Social(-83%)・Referral(-56%)が全チャネル同時に急減しており、
  検索順位固有の問題ではなくサイト全体への関心の季節的な細り。技術エラーは0件で維持
- 対照: civil-construction-1（次の試験10/4）はimpressions +57%と伸びており季節性の裏付けが取れた
- 実験化: `civil-1-textbook-network-schedule`のクエリ「インターフェアリングフロートとは」
  （278 impr・position 9.17・clicks 0＝期待5〜8本に対し統計的に低い）を`seoTitle`実験の対象に
  1件追加。同URLの主クエリ（ネットワーク工程表・position 64-75）は2026-08-04ログの見送り判定を維持
  （別クエリでの独立した新規候補であり、見送り済み候補の再提案ではない）
- 詳細: `.claude/state/improvements/2026-08-26-gsc-access-rca.md`
- 次回: 2026-09-01月次Inspectionで再分類（DN-0107）。28日後の2026-09-23に実験効果を判定

### 2026-08-28（DN-0107 撤収・civil 版ランキングは見送り）

- 総監 5 分類の再分類ルール・CONSOLIDATE 承認ゲート・28/56 日判定を本 doc の判断マトリクス節へ
  SSOT 化し、backlog DN-0107 を削除した。月次実行は cadence 節の月次 CI が既定どおり駆動する
- **civil 版頻出論点ランキング（権威性レバー2）は見送り**: `exam-keyword-map.json` に civil エントリ
  0 件・`civil-1-exam-questions.json` 1,162 問すべて論点タグなし・`build-exam-backlinks.mjs` の
  civil パス（`primary/` 固定）が実体（`primary-h26-a` 形式）と不一致で常時スキップ。機械集計の
  根拠が作れない。再浮上の条件＝civil 過去問の per-question 論点タグ付けとビルダーのパス修正が
  揃ったとき
- 権威性レバー1/3 実施: frequent-topics の CSV 全量公開（562 論点。`public/data/pe-cem-frequent-topics.csv`）
  ＋方法論強化（カバー率85.4%・分類率99.6%を明記）、内部配線（hub=exam-index・過去問18本・
  カテゴリ配置修正=examGuideへ移動・R8行の補完）。アウトリーチキットを
  `docs/marketing/03_被リンク獲得アウトリーチ.md` に起案（送信はユーザー担当）
- 効果判定は 28 日後 2026-09-25、56 日後 2026-10-23

### 2026-08-28（週次・自動レビュー）

- 観測: GSC 2026-07-28〜08-25（truncated:false）／GA4 28日窓 07-31〜08-27。High-Impr-Low-CTR 10件・Rank-Stuck 約30件・Orphan-Query 1件、Traffic-Drop / SNS-Source-Shift / Cannibalization / Content-Decay ✓ なし
- 上位候補と推奨:
  1. `/docs/civil-construction-1-secondary-r07` — impr45・clicks0・position4.82（4週間）。1ページ目上位でクリック0＝seoTitle/スニペット実験の最有力
  2. `/docs/pe-comprehensive-management-capacity-management` — impr21・clicks0・position3.76。同型（総監キーワードページに同傾向が計10件、〜5URL の実験群候補）
  3. `/docs/civil-construction-1-textbook-scraper` — 「モータースクレーパー」impr136・clicks2・position7.28。Rank-Stuck 中最大 impr。内部リンク・追記で上位進出余地
- 他 7 件 → improvements/2026-08-28.md（Orphan-Query「供用開始」impr19・pos44、Hidden-Winner pe-construction/コンクリート系ほか）
- 自動裁定:
  - 候補1: 推奨=実験化候補（seoTitle 実験・単独 or 候補2と同バッチ・14〜28日）
  - 候補2: 推奨=実験化候補（総監 High-Impr-Low-CTR 群から最大5URL・14〜28日のメタ実験。一括変更はしない）
  - 候補3: 保留（再浮上条件＝内部リンク網点検の実施後もposition 7前後で停滞していたら実験化。メタでなく構造リンク施策のため実験枠外で着手可）
  - Orphan-Query「供用開始」: 見送り（impr19・pos44と規模小。再浮上条件＝impr 50超 or 関連クエリ群の出現）
- 注記: 自動生成（人間の上書き歓迎）。GA4 は28日ローリング窓で厳密な週次比較不可。network-schedule 主クエリ（08-04見送り）・インターフェアリングフロート（08-26実験化済・判定09-23）は除外済み

### 2026-08-30（月次・/google-search-growth — 情報設計移行後）

- run: `search-growth-2026-08-29T23-52-08Z`。GSC UI は 2026-08-22 の完全取得（11ユニット・1,982行・失敗0・truncated 0）を使用
- 公開後突合: sitemap は live/local ともに **1,421 URL**、旧 `/docs`・`/category` は `_redirects` **1,194 静的 + 8 動的**へ移行。preview deployment で静的301全1,194件の status/location 完全一致を確認
- GSC UI 理由別: alternate canonical 160 / crawled-not-indexed 353（submitted 302）/ discovered-not-indexed 3 / forbidden 5 / noindex 2 / notFound 297 / redirect 857。いずれもCSV上限未到達
- action: `FIX_TECHNICAL 0 / REDIRECT_LEGACY 0 / KEEP_MONITOR 4 / EXPECTED_EXCLUSION 2,191 / UNKNOWN_REVIEW 282`。sitemap掲載URLの技術不良・追加301候補はゼロ
- 判断: 今回の `/exam`・`/practice`・`/standards`・`/topics` への移行に追加のredirect/noindex/統合は行わない。旧URLは301でGoogleの再クロールを待つ
- `UNKNOWN_REVIEW` は過去404・旧URL・RSS/フォント等の観測残が中心。impressionsを持つのは `/links` の1件のみ（1 impression / position 73）で、公開阻害ではない
- 外部状態変更（URL検査開始・インデックス登録リクエスト・GSC設定保存）は実行していない。次回は 2026-09-01 の月次 URL Inspection で新sitemap 1,417件のcoverage推移を観測する

### 2026-09-04（週次・自動レビュー）

- 観測: GSC 2026-08-03〜08-31（truncated:false）／GA4 28日窓 08-06〜09-02。High-Impr-Low-CTR 34件・Rank-Stuck 11件・Hidden-Winner 43件・SNS-Source-Shift 1件。Traffic-Drop 13件は窓重複の参考値、Orphan-Query / Cannibalization / Content-Decay ✓ なし
- 上位候補と推奨:
  1. civil-construction-2 系 Hidden-Winner — 経験記述ガイド（sessions 435+113）・secondary-r07（366+95）ほか計8URLで sessions 1,000超（新旧URL合算・engagement 0.55〜0.92）。対策外の2級土木が最大流入源。戦略棚卸しで2級の扱いを検討
  2. `/docs/civil-construction-2-secondary-r07` — impr26・CTR0%・pos4.3。同型の pe-construction-construction-planning-exam-themes（impr19・pos13.2）・pe-comprehensive-management-nonconformity-rate（impr20・pos10.3）と合わせ3URLのメタ実験候補
  3. `/docs/pe-comprehensive-management-keyword-2026` — Rank-Stuck（pos8.2〜9.0）＋GA4 sessions 327→249（-23.9%・参考値）。内部リンク・追記の構造施策候補
- 他 7 件 → improvements/2026-09-04.md（r08-primary 流入減、専用ページ実在なのに pos70超のクエリ群、x/social -42% ほか）
- 自動裁定:
  - 候補1: 保留（実験枠外＝戦略判断。2級土木の位置づけは人間が棚卸しで決定）
  - 候補2: 推奨=実験化候補（3URL・14〜28日のメタ実験。一括変更はしない）
  - 候補3: 推奨=実験化候補（内部リンク＋追記の構造施策・メタ変更なし・実験枠外で着手可）
  - x/social sessions 19→11（-42.1%）: 保留（再浮上条件＝次週も継続減 or sessions 10未満。原因は現物未照合）
- 注記: 自動生成（人間の上書き歓迎）。前週裁定済みの civil-construction-1-secondary-r07（impr59・CTR0%・pos5.2）・capacity-management（impr19・pos3.7）は継続観測、インターフェアリングフロート実験は判定09-23。08月末の /docs→/exam 等 URL 移行で GA4 集計が新旧 URL に分裂しており単一 URL の件数は過小評価

### 2026-09-04（search-growth UNKNOWN の発生源裁定）

- 最新の完全取得（全 GSC UI バケット `truncated:false`）では `UNKNOWN_REVIEW` は 1,280 件から 282 件へ縮小した
- 282 件の内訳は、旧 `/docs/*` 244 件を旧 URL 404 の判断へ統合、非 `/docs` のフォント・feed・誤抽出 URL 33 件を `EXPECTED_EXCLUSION`、`/contact`・`/links`・`/terms`・`/tools` 系 5 件を `KEEP_MONITOR` と裁定する
- 別バケットの GSC 既知 404 は 297 件中、既存転送 8 件に加え、対応先が一意な接頭辞欠落 URL 30 件を正規ページへ 301。二重接頭辞・本文断片・数値など残る 259 件は誤転送を避けて 404 のまま自然消滅させる
- noindex・統合は適用しない。再浮上条件は、上記 KEEP_MONITOR 5 URL に継続的な impressions が発生するか、既知バケット外の UNKNOWN が新規に出ること

### 2026-09-11（週次・自動レビュー）

- 観測: GSC 2026-08-10〜09-07（truncated:false）／GA4 28日窓 08-13〜09-09。High-Impr-Low-CTR 71件・Rank-Stuck 36件・Hidden-Winner 49件・Cannibalization 4件（全て URL 移行の新旧併存）・Traffic-Drop 3件（緩衝窓の参考値）・Orphan-Query 1件・SNS-Source-Shift / Content-Decay ✓ なし
- 上位候補と推奨:
  1. `/exam/civil-construction-1/textbook/schedule-overview` — Rank-Stuck（「採算速度とは」impr51・pos9.1、ページ全体 impr141・CTR1.42%）。追記＋内部リンクの構造施策で1桁上位へ（メタ変更なし）
  2. `/exam/civil-construction-1/secondary/r07` — Rank-Stuck（「2次試験解答例 令和7年」impr29・pos11.1、ページ全体 impr63・CTR1.59%）。解答例コンテンツ強化候補
  3. GA4 bot/テスト混入疑い — `/standards/chubu/**` 3URL（sessions 189 ほか・engagement 0.01〜0.07）＋`/__e2e_not_found__`（sessions28・engagement 0）。Hidden-Winner の実需要から除外して読む必要
- 他 5 件 → improvements/2026-09-11.md（keyword-2026 継続・practice 実務クラスタ約500 sessions・リスクマトリックス Orphan ほか）
- 自動裁定:
  - 候補1: 推奨=実験化候補（構造施策＝追記・内部リンク。メタ一括変更はしない）
  - 候補2: 推奨=実験化候補（コンテンツ強化・メタ変更なしのため実験枠外で着手可）
  - 候補3: 保留（人間確認事項＝GA4 の bot/内部トラフィック除外設定。再浮上条件＝次週も engagement≈0 の流入が継続）
  - x/social（前回保留）: sessions 24→23（-4.2%）で再浮上条件（継続減 or 10未満）未達 → 保留解除・通常観測へ
  - Cannibalization 4件: 見送り（実体は /docs→/exam 移行の 301/canonical 伝播待ち。次回解消を確認）
- 注記: 自動生成（人間の上書き歓迎）。civil-construction-2 Hidden-Winner（sessions 合算 2,261 へ拡大）は前回裁定どおり保留＝戦略棚卸し待ち。keyword-2026 メタ実験は推奨済み継続。GSC page-query でも新旧 URL 分裂を確認（前回は GA4 のみ）。インターフェアリングフロート実験は判定 09-23

### 2026-09-11（月次・自動レビュー）

- 観測（history 2026-09-07 エントリ・batch inspection-batch-2026-09-07T00-54-52.json）: inspected 1,516 / sitemap 1,516（未検査差分 0）・indexed 634・**ratio 41.8%（前回 08-01 の 71.7% から −29.9pt）**・discovered_not_indexed 723（sitemap の 47.7%）・crawled_not_indexed 11（前回 292）・hygiene（404+redirect）0
- 文脈: 08 月末の /docs→/exam・practice・standards・topics 大規模 URL 移行＋standards 章記事追加で sitemap +407。indexed 634 は**全て新 URL 体系**（旧 /docs は batch 中 0 件＝sitemap から除外済み）。/exam/pe-comprehensive-management は 350 件が既に indexed で先行回復中
- discovered 723 の内訳: /exam/ 485（うち pe-comprehensive-management 299）・/standards/ 188（kyushu 75・kinki 40）・/practice/ 29・/topics/ 13・/tools/ 8。全件 fetch 未試行（FAILED/5xx/robots 拒否は 0 件）
- other 148 の内訳: 「URL が Google に認識されていません」116 件・canonical 不一致 32 件（google_canonical が旧 /docs・/category のまま＝301 シグナル反映待ち）
- 原因バケット:
  - 権威性: 支配的仮説＝**URL 移行直後の再クロール待ち（一時的な谷）**。旧 URL のクロール実績・index シグナルが新 URL に未継承でゼロから再評価中。恒久的な権威性不足かは 10 月計測まで判定保留
  - 技術: 該当なし（fetch エラー・robots 拒否 0 件）
  - hygiene: 軽微（404/redirect 0 維持。canonical 不一致 32 件は自然解消待ちの部類）
- 推奨アクション: ①10 月計測で /standards/kyushu・/exam/pe-comprehensive-management の discovered→indexed 移行速度を追跡し、改善が無ければ恒久的権威性不足へ評価切替 ②canonical 不一致 32 URL に絞った gsc-indexing:request（上限 10 件/回）を検討 ③/standards/ 章記事の量と検索価値密度の要否は人間の戦略判断へ
- 異常フラグ: **ratio 41.8% < 60%**・**前回比 −29.9pt（>5pt）**・**discovered 723 > sitemap 20%**（3 件該当。crawled_not_indexed 激減・inspected=sitemap・batch 非空は正常）
- 注記: 自動生成・最終決定は人間。異常 3 件はいずれも URL 移行の再クロール待ちで説明可能だが、機械判定に従い【要確認】として Issue 起票。10 月月次が回復判定の期限
### 2026-09-17（URL 移行後の中間読み・登録リクエスト 10 件・クロール枠の漏れを修正）

- 観測（本番 1,556 URL を全クロールして内部リンクを実測 × 9/7 batch）: 検出-未登録 723 件の被リンク中央値 26 本（索引済み 33 本）・被リンク 0 は 0 件・fetch/robots 異常 0 ＝**リンク不足でも技術問題でもなく、8/22 移行後の再クロール待ち**。Google 側 `referring_urls` は 672 件で空＝新 URL 体系のリンクグラフ自体が未クロール
- 中間読み（GSC URL 検査・表示実績のある未登録 188 URL の上位 42 本・`data/gsc/indexing-requests.json`）: **28 本（67%）が 9/7→9/17 の 10 日で登録済みへ移行**。残 14 本のうち検出-未登録 11・重複（旧 /docs を正規と判定）3。「数週間で収束」の Google 公式見込みどおりに進んでいる
- 打ち手 1（PR #517）: pre-commit が frontmatter だけの一括 commit（tags 付与・sources 結線）でも `dateModified` を更新し、**2 週間で sitemap 1,556 件中 1,209 件の lastmod が「更新」扱い**になっていた。本文・title・seoTitle・description が変わらない diff では据え置く。lastmod を信用できる信号に戻し、再クロール枠を未クロール側へ回す
- 打ち手 2（同 PR）: `gsc-request-indexing` を正規パス対応にし、検出-未登録 10 本へ登録リクエスト送信（受理 10 / button-not-found 1 = law-compliance の重複判定ページ / 上限持ち越し 2）。EXP-006（crawled-not-indexed 対象）と違い、今回の対象は**未クロール**なので「強制クロール」として直接効く前提。効果は 9/24 の中間 Inspection と 10/1 月次で読む
- 打ち手 3（同 PR）: R8 予想問題テーマ 6 本の `hideFromCategory` を外す（被リンク 1 本＝sitemap 中で最弱・6 本とも未登録）
- 打ち手 4（ユーザー承認・同 PR）: `/standards/` の逐語分冊 `part-N` **133 件を sitemap から一時除外**（1,556→1,423）。実測は被リンク中央値 4 本・4 週で表示 104・クリック 3。近畿 `chapters/N` 43 件は IA 設計（04_情報アーキテクチャ.md）で検索の主導線なので残す。noindex ではなくページ・内部リンク・index 済み 25 件はそのまま。**復帰条件**: `/exam/` の索引率が 70% へ戻る、または 10/1 月次で再判断（`generate-sitemap.mjs` の除外 1 行を消すだけ）
- 触らない: インターフェアリングフロート seoTitle 実験（8/26 開始・判定 9/23）
- 次回: 9/24 頃に `index-coverage.yml` を workflow_dispatch で中間計測（quota 1,516/2,000）→ 10/1 月次で本判定。残る優先 URL（`.tmp/gsc-priority-urls.txt` の 43 件目以降）は日次上限 10 件で継続

### 2026-09-18（週次・自動レビュー）

- 観測: GSC 2026-08-18〜09-14（truncated:false・前週窓と約75%重複）／GA4 28日窓 08-20〜09-16。High-Impr-Low-CTR 138件・Rank-Stuck 57件・Hidden-Winner 66件・**Cannibalization 8件（前週4→倍増）**・Traffic-Drop 18件（/docs 旧 URL 主体・緩衝窓）・Orphan-Query 実質1〜2件・SNS-Source-Shift 1件・Content-Decay ✓ なし
- 上位候補と推奨:
  1. Cannibalization 悪化 — 前回「次回解消を確認」→ 未解消・4→8件へ倍増。`/docs/civil-construction-1-textbook-network-schedule`（impr 1114+316・clicks 3）が301先 `/exam/.../network-schedule`（impr 42+18）を上回り続ける。`public/_redirects` の301は正常＝Google 再クロール未反映
  2. `/exam/civil-construction-1/textbook/pile-foundation-precast` — High-Impr-Low-CTR（新規・impr119・CTR0%・pos5.8）。5位台で0クリック、メタ実験（≤5URL・14〜28日）の有力候補
  3. 「リスクマトリックス/マトリクス」Orphan-Query 拡大 — impr 計7→33・pos30台。専用キーワードページなし（risk-treatment 等の周辺のみ）。新設候補
- 他 5 件 → improvements/2026-09-18.md（river-act 新規 High-Impr-Low-CTR・keyword-2026 実験は impr 倍増も CTR0% 継続・civil-construction-2 Hidden-Winner 2,976 へ拡大・x/social 23→3・youtube 0→8）
- 自動裁定:
  - 候補1: 保留（301 伝播待ち継続。再浮上条件＝次週も新旧併存が継続 → URL Inspection での現物確認へ切替を推奨）
  - 候補2: 推奨=実験化候補（メタ実験枠 ≤5URL・14〜28日。一括変更はしない）
  - 候補3: 推奨=実験化候補（コンテンツ新設＝メタ変更なしのため実験枠外で着手可）
  - GA4 bot/テスト混入疑い（前回保留）: 4URL とも前週と完全一致＝窓内の静止残存で「継続流入」の再浮上条件未達 → 保留継続
  - schedule-overview / secondary/r07（前回実験化候補）: 窓75%重複で数値変化なし → 推奨維持・新規動きなし
- 注記: 自動生成（人間の上書き歓迎）。窓の75%重複により週次差分の解像度が低い点に留意。インターフェアリングフロート実験の判定期日 09-23 は次回確認

### 2026-09-24（part-N の sitemap 復帰）

- 判断: 2026-09-17 に外した `/standards/` の逐語分冊 part-N（当時 133 件）を sitemap へ戻す。復帰条件「`/exam/` の索引率 70%」は 9/23 の batch で `/exam/` 1,015 / 1,207＝84.1% になり満たした（サイト全体 79.9%・#485 は同日自動クローズ）
- 変更: `scripts/build/generate-sitemap.mjs` の除外と `scripts/checks/check-seo-build.mjs` の `SITEMAP_OPTIONAL_PATTERNS` を同時に外す（片方だけだと逆方向ゲートが偽赤になる）。sitemap は約 1,435 → 1,568 URL（URL Inspection の上限 1,900 以内）
- 読み方の注意: 戻した翌週の batch では part-N（9/7 時点で登録済み 25 / 133）の分だけ検出-未登録が増え、indexed_ratio が数 pt 下がる見込み。**part-N を除いた `/exam/` の索引率で比較する**。自動レビューはこの増加を異常と扱わない

### 2026-09-24（旧 URL 一時 sitemap の採用）

- 判断: 旧 `/docs` URL だけを載せた `sitemap-legacy.xml`（1,312 件・robots.txt に掲載・2026-11-30 を過ぎたビルドで自動終了）を採用（PR #600 をユーザーがマージ）。本番に出るのは次の deploy から
- 根拠: 旧 `/docs` が 28 日の表示の 32%（4,487 / 14,183）を取り、新 URL 18 件が「Google が旧 URL を正規に選択」の重複。Google の「Move a site with URL changes」（2026-08-20 更新）が旧 URL の sitemap も送る手順を示している
- 読み方: 効果は `gsc-page` の `/docs/` 行の表示比率と、URL Inspection の重複件数で見る。GSC の旧 sitemap に出る「リダイレクト」警告は想定どおり。11/30 より前に止める・延ばすときは `scripts/lib/legacy-sitemap.mjs` の `LEGACY_SITEMAP_UNTIL` を変える

### 2026-09-25（週次・自動レビュー）

- 観測: 窓 W38（09-14〜09-20、digest-2026-W38）＋GA4 28日（〜09-23）。件数: High-Impr-Low-CTR 2 / Rank-Stuck 0 / Traffic-Drop 0 / Hidden-Winner 89（クラスタ集約）/ Orphan-Query 0 / SNS-Shift 0 / Cannibalization 1 / Content-Decay 0（pack 履歴 1 週分のみで判定不能・悪化なしの確認ではない）
- 上位候補と推奨:
  1. `/exam/civil-construction-1/textbook/network-schedule` — impr 1,215/35d・CTR 0.16%・pos 7.6（「インターフェアリングフロートとは」）→ 単独 URL のメタ実験（14〜28 日・想定 +6.9 クリック/週）
  2. `/exam/civil-construction-2/secondary/*` クラスタ — sessions ≈3,043/28d・eng.rate 71〜87%（代表 r07 が 820）。2級二次（経験記述）が重点資格外で突出 → 戦略対象への昇格是非を戦略レビューで検討
  3. `/standards/chugoku/local` vs `part-01` — カニバリ（impr 計 69/35d・pos 8〜9）→ 内部リンク主従整理。ただし 9/24 の part-N sitemap 復帰後の index 状況を見てから
  - 他 5 件（scraper メタ実験・/tools/keiken-charcount 導線・/practice/ クラスタ・pe-first-stage・chubu 1-3 bot 疑い）→ improvements/2026-09-25.md
- トリアージ待ち（処分は土曜週次レビューの growth-triage が決める）:
  - OPP-2ee0d7aa00（High-Impr-Low-CTR）→ `/nsm-experiment propose`（メタ実験・単独 URL）
  - OPP なし・自抽出（Hidden-Winner: civil-construction-2 secondary クラスタ）→ 週次レビュー（親）で昇格判断
  - OPP-09ce18f721（Cannibalization）→ 保留寄り（part-N 復帰後の coverage 確認が先）
  - OPP-07ad782c8d（High-Impr-Low-CTR: scraper）→ 小規模のためメタ実験の同梱候補（5 URL 上限内）
- 注記: 自動生成・人間の上書き歓迎。Orphan-Query 0 件は「該当なし」ではなく「pos>30 の 140 クエリに専用ページが既存」という別事象（index 側の確認を gsc-index-auditor へ回付）。youtube/video が前週 8→今週 0 で行ごと消滅（投稿停止か計測欠落かの現物確認を推奨）

### 2026-09-25（coverage・自動レビュー）

- 観測（batch 2026-09-23・history 該当エントリと完全一致）: inspected 1,434 / sitemap 1,434（差分 0）・indexed 1,146・ratio **79.9%**（前回 9/7 41.8% → **+38.1pt**）・discovered-not-indexed 233（前回 723）・crawled-not-indexed 14・hygiene（404+redirect）0・other 41
- セクション別回復: `/exam/` 1,016/1,208＝84.1%（+461 件・主因）/ `/topics/` 13/16＝81.2% / `/practice/` 37/62＝59.7% / `/standards/` 68/128＝53.1%（純増 +14 のみ。比率改善は part-N 分冊 133 件の一時離脱＝分母縮小の効果が大）
- 原因バケット:
  - 権威性: discovered 233 + crawled 14 + 未認識 23 ＝計 270 件がクロール優先度/品質判定起因（`/exam/` discovered 145・`/standards/` 55・`/practice/` 23 と偏在）。技術的取得障害は 0
  - 技術: page_fetch_state に FAILED/ROBOTS_DENIED/5xx 相当 0 件
  - hygiene: 404・redirect は 0 件。ただし other 内に **canonical 不一致 18 件**（Google が旧 `/docs/` を正規に選択。user_canonical は新 `/exam/` 17・`/standards/` 1）
- canonical 不一致 代表 3 件（総数 18）:
  - `/exam/civil-construction-1/guide/surveying` ← google 正規 `/docs/civil-construction-1-guide-surveying`
  - `/exam/civil-construction-1/secondary/getting-started` ← `/docs/civil-construction-1-secondary-getting-started`
  - `/exam/pe-comprehensive-management/keywords/authenticity` ← `/docs/pe-comprehensive-management-authenticity`
- 推奨アクション（判断マトリクスに沿う）:
  1. `/standards/` は次回 batch（part-N 133 件復帰後）で part-N 除きの比率で再評価。discovered 増・ratio 数 pt 低下は 9/24 ログのとおり想定内として扱う
  2. canonical 不一致 18 件は 9/24 採用の sitemap-legacy.xml（旧 URL 送信）の効果測定対象そのもの。再クロール要求はせず次回 batch で件数推移を見る（様子見）
  3. 権威性起因 270 件は内部施策では動かない領域。被リンク・統合・量抑制の判断は週次/月次レビューへ
- 異常フラグ: なし（ratio 79.9%≥60% / 前回比 +38.1pt / discovered 16.2%<20% / hygiene 0 / inspected=sitemap / results 1,434 件・前回比 −5.4%）
- 注記: 自動生成・最終決定は人間。sitemap_urls の −82 件（1,516→1,434）は part-N 一時離脱による既知の変動でありデータ異常ではない

### 2026-09-27（手動・SEO の保留 4 点の判断・旧 DN-0320）

- ① 本番の SEO 監査（check-seo-production + seo-production-audit.yml）は作らない。deploy 後の `npm run check-production-ssr` と検索改善の週次計測（search-improvement）で足りる
- ② 資格の入口ページに CollectionPage / ItemList を付ける → DN-0412
- ③ 未登録ページを統合・noindex する基準は、建設部門・RCCM の登録率の調査（DN-0390）で決める
- ④ GSC 実験の対象と成功指標は、検索キーワード戦略の改善サイクル（report-search-opportunities で候補・search-improvement で起票→本番反映→計測→判定。実験台帳の kind search-strategy）にまとめる

### 2026-10-02（週次・自動レビュー）

- 観測: GSC 09-01〜09-28 / GA4 09-04〜10-01 / ダイジェスト W39。High-Impr-Low-CTR 2・Rank-Stuck 1・Hidden-Winner 3・Orphan-Query 2・SNS-Shift 1・Traffic-Drop/Cannibalization/Decay 0。週次クリック 12（基準比 +41%）だが母数小・主要流入は Bing
- 上位候補と推奨:
  1. **EXP-009 / EXP-011 が next_check_date 2026-10-01 を超過**。1級・2級 CBT 10/4・10/25 直前のため判定か延期を早急に（`/nsm-experiment measure`）
  2. **`/exam/civil-construction-1/textbook/network-schedule`**: 「インターフェアリングフロート」301 imp・1 click・CTR 0.33%・8.4 位。title 実験（5 URL 以内・14〜28 日）の最有力候補
  3. **2級土木 `/secondary/*` が Hidden-Winner**: r07 1,122 / experience-writing-guide 943 sessions・engagement 0.77〜0.84。主戦場外だが需要明確。exam-overview の CTA 率 0.25%（平均 0.68% 比低）
- 他 7 件 → improvements/2026-10-02.md（cost-driver CTR 0 / keiken-charcount / practice 3 本 / 中国地整 Rank-Stuck / リスクマトリックス・TBM の Orphan-Query / YouTube 新規 14 sessions 質低）
- トリアージ待ち（処分は土曜 growth-triage が決定）:
  - OPP-162229ca6d / OPP-64e99175ec → 実験判定ルート（measure）
  - OPP-aeb5940b4c → title 実験提案ルート（network-schedule）
  - OPP-8028130bb4 / OPP-4932351d8d → CTA 改善ルート（2級 secondary）+ 2級の戦略位置づけは週次レビュー判断
  - OPP-57ad840c93 → title/リード確認ルート（cost-driver）
  - OPP-e13377d736 → 内部リンクルート（優先度低）
- 注記: 自動生成・人間の上書き歓迎。canonical 不一致 18 件・権威性 270 件・/standards/ 再評価は裁定済み条件未達のため再提案せず

### 2026-10-02（coverage・自動レビュー）

- 観測（batch 2026-09-30・history 該当エントリと完全一致）: inspected 1,579 / sitemap 1,579（差分 0）・indexed 1,255・ratio **79.5%**（前回 9/23 79.9% → −0.4pt）・discovered-not-indexed 243（15.4%）・crawled-not-indexed 9・hygiene（404+redirect）0・other 72（前回 41）
- 分母 +145（1,434→1,579）: part-N 分冊 133 件の復帰＋純増。セクション別: `/exam/` 1,058/1,218＝86.9% / `/topics/` 81.2% / `/practice/` 67.2% / `/standards/` 全体 49.0%・**part-N 除き 58.6%**（裁定済みの再評価を実施 → 60% をわずかに下回る）
- **canonical 不一致 18 → 13 件**（継続 13・解消 5・新規 0）。sitemap-legacy.xml の効果が出始めている可能性（1 点観測・断定せず）。代表 3 件: `/exam/civil-construction-1/secondary/getting-started` / `/exam/concrete-chief-engineer/textbook/products` / `/exam/concrete-diagnostician/primary/exercise-05`（いずれも google 正規が旧 `/docs/`）
- other +31 の増加要因: 「URL が Google に認識されていません」23 → 59 件（+36）。新規 51 件のうち part-N 復帰分 14 件・前回 sitemap 既在 37 件。偏在: `/exam/pe-construction` 13 件・`/standards/kyushu` 9 件
- 原因バケット:
  - 権威性: discovered 243 + crawled 9 + 未認識 59 ＝計 311 件（19.7%）。偏在は `/standards/` 115 件（セクション内 44%・うち part-N 66）と `/exam/` 103 件
  - 技術: page_fetch_state の FAILED/ROBOTS_DENIED/5xx 0 件（UNSPECIFIED 302 件は未クロール由来で取得障害ではない）
  - hygiene: 404・redirect 0 件。残るは canonical 不一致 13 件のみ
- 推奨アクション（判断マトリクスに沿う）:
  1. canonical 不一致は減少トレンド入り。「様子見」裁定を維持し、次回 batch で 13 件の推移を続けて見る
  2. `/standards/` part-N 除き 58.6% は再評価の結果 60% 未達。被リンク獲得か量の抑制・統合かの戦略判断を週次/月次レビューへ（権威性起因 311 件の裁定と同枠）
  3. 未認識 59 件（うち前回 sitemap 既在 37 件）の偏在（pe-construction・kyushu）は次回 batch で解消するか観測。1 点では取りこぼしか未検出か判別不能
- 異常フラグ: なし（ratio 79.5%≥60% / 前回比 −0.4pt / discovered 15.4%<20% / hygiene 0 / inspected=sitemap / results 1,579 件・前回比 +10.1%）
- 注記: 自動生成・最終決定は人間。batch の実体パスは `data/gsc/url-inspection/2026-09-30T07-42-14.json`

### 2026-10-11（手動・サイト全体の検索改善・/google-search-growth 相当・DN-0666）

- 観測（GSC UI CSV 2026-10-11 取得・16 ユニット中 取得 11・対象なし 5・失敗 0／URL 検査 batch 10-07／GSC page 09-09〜10-06）: indexed_ratio **81.6%**（09-30 の 79.5% から +2.1pt）・技術要因 0。28 日のクリック 922（前 28 日 180）・平均順位 12.3（同 19.2）。1級・2級の二次系が約半分
- 「検出 - 未登録」478（09-24 の 281 から +278）の約 9 割は見かけ: sitemap-legacy.xml に載せていた**移転後に作った記事の実在しない /docs URL** 173 件と part-N の計上タイミング 80 件。実質の増加は +24 件
- 判断と実施:
  1. sitemap-legacy.xml から created が 2026-08-22 より後の slug を外した（PR #988・本番 1,399 → 1,145 件）
  2. favicon が無かった（/favicon.ico 404・rel=icon 無し）→ src/app に favicon.ico・icon.png・apple-icon.png（PR #988・本番で 200 と link を確認）
  3. TechArticle に image（ogp.png）・/exam の本文を 200 字超に（PR #988）
  4. CTR 実験を 2 本に限って開始: EXP-020（2級二次 4 本の題名の語順・説明・冒頭）・EXP-021（総監の定型題名 5 本を「語とは｜区別点」に）。一括変更はしない
  5. 本文からのリンクが 0 本の 8 ページへ 23 記事から内部リンク。2級 R8 二次の解答例ページの枠を 10/25 前に公開（DN-0678）
- 見送り・判断待ち: 削除済み /standards/guides の 404（表示 85）・数字付き 404 24 件・/standards/<機関>/common の重複 → DN-0677。順位表の期待値順と分類器 → DN-0674。_redirects の上限 → DN-0675。check-seo-build の warn の置き場 → DN-0676。check-google-ui-ssot の不具合 → DN-0669
- 次に見るもの: 10-14 の batch で legacy 除外後の discovered と canonical 不一致 13 件、10-18 以降に concrete-engineer textbook 3 本の再リクエスト、EXP-020/021 は本番反映（10-11）の 28 日後

### 2026-10-16（週次・自動レビュー）

- 観測（GSC 日別 10/06〜10/12・page/query 28 日・GA4 28 日）: clicks 354（前週 422・−16%）/ impressions 7,746（−24%）/ 順位 8.79 ほぼ横ばい。パターン別: High-Impr-Low-CTR 4（OPP 引用）/ Rank-Stuck・Traffic-Drop・Cannibalization・Decay 0（ダイジェスト該当なし）/ Hidden-Winner 113 件（自前）/ Orphan-Query 2 群（自前）/ SNS-Shift 1（自前）。10/11 施策反映直後の窓＝表示減の断定不可
- 上位候補と推奨:
  1. x / social 急落: sessions 57 → 4（−93%・10/08〜10/14 vs 前週）。X 投稿状況・UTM の現物照合を推奨（前週が単発拡散の可能性あり）
  2. `/exam/civil-construction-1/textbook/scraper`: 「スクレーパとは」表示 389・クリック 0・7.9 位・期待増 +2.3 クリック/週。題名実験候補（5 URL 以内・14〜28 日・OPP-e15816beb4）
  3. Hidden-Winner: 主戦場外 sessions ≥15 が 113 件。2 級二次 r07 1,413 / experience-writing-guide 980・実務記事 formwork-removal-timing 244 等。重点資格・実験枠配分の戦略判断を推奨
- 他 6 件 → improvements/2026-10-16.md（工法規定方式・供用開始の同実験束ね、cost-driver は backlog 級、Orphan-Query 2 群、sidebar CTA 0.11% 等）
- トリアージ待ち（処分は土曜の週次レビューの growth-triage が決める）:
  - OPP-e15816beb4 → 題名実験ルート（EXP 起票・OPP-449e728bf7 / OPP-2a888b85f4 と束ねて 3 URL）
  - OPP-7382125a0a → backlog ルート（期待増 +0.3/週と小）
  - OPP-927fd9bd18 → sidebar CTA 配置確認ルート（クリック率 0.11%・中央値 0.25%）
  - OPP-a46bb7473d / OPP-4d24176d60 → EXP-020 対象の可能性あり・CTA 配置確認に限定するルート
  - x/social 急落・Hidden-Winner 需要シフトはダイジェスト外（自前抽出・OPP なし）→ 戦略判断枠ルート
- 注記（自動生成・人間の上書き歓迎）: ダイジェスト W41 の clicks 23 と GSC 日別合計 354 が桁違い＝集計定義の確認が必要。Pattern 2/3/7/8 は「該当なし」と「検出器未稼働」を区別できず。EXP-020/021 対象 URL へのメタ提案なし・canonical 13 件 / standards 権威性の再提案なし

### 2026-10-16（coverage・自動レビュー）

- 観測（batch 2026-10-14・history 該当エントリと完全一致・再集計でも一致確認済み）: inspected 1,689 / sitemap 1,689（差分 0）・indexed 1,528・ratio **90.5%**（前回 10-07 81.6% → **+8.9pt**）・discovered-not-indexed 94（5.6%）・crawled-not-indexed 3・hygiene（404+redirect）0・other 64（未認識 51＋canonical 不一致 10＋検査エラー 3）
- 改善の中身: discovered → indexed の遷移が約 175 件（/standards/kyushu 30・/exam/pe-construction 28・/standards/kinki 18 など地域 standards と pe-construction で過半）。分母 +68（新規は /practice 36・civil-construction-1 14 等、うち indexed 31・未登録 37）
- 原因バケット:
  - 権威性: discovered 94 + crawled 3 + 未認識 51 ＝計 148 件（8.8%・前回観測 311 件から半減）。偏在は /practice 30・pe-first-stage 19・/standards/ 約 50
  - 技術: FAILED/ROBOTS_DENIED/5xx 0 件。検査エラー（API Internal error）3 件のみ＝ /standards/hokkaido 配下・うち 2 件は前回 indexed・一時エラーの可能性が高く次回再現を観測
  - hygiene: 404・redirect 0 件。canonical 不一致 **13 → 10 件**（解消 3・新規 0。残り 10 件は全件 google 正規が旧 /docs/・うち 9 件が pe-comprehensive-management/keywords 配下）。代表: /exam/concrete-chief-engineer/textbook/products・/exam/pe-comprehensive-management/keywords/authenticity・同 competency-hr
- 前回の答え合わせ: (1) canonical 不一致は縮小継続 → 「様子見」裁定を維持 (2) 未認識 59 → 51（pe-construction 13→7・kyushu 9→6 と旧偏在は解消方向だが、新規 URL 由来で /standards/mlit 8・/practice 8 が入れ替わり純減は小） (3) legacy 除外の効果は出ていると読めるが、同日の favicon・内部リンク 23 記事と分離できず因果は断定しない
- 推奨アクション（判断マトリクスに沿う）:
  1. 異常なし・改善基調。canonical 不一致 10 件は「様子見」継続、残存が pe-comprehensive-management/keywords に集中しているため次回も同セグメントの推移だけ見る
  2. /standards/ 権威性枠は 311 → 148 件へ半減。裁定待ちの戦略判断（被リンク獲得 vs 統合）は材料が変わったため週次/月次レビューで再評価を推奨
  3. /standards/hokkaido の検査エラー 3 件（common・local/part-01・part-02）は次回 batch で再現したときだけ技術調査に起票
- 異常フラグ: なし（ratio 90.5%≥60% / 前回比 +8.9pt / discovered 5.6%<20% / hygiene 0 / inspected=sitemap / results 1,689 件・前回比 +4.2%）
- 注記: 自動生成・最終決定は人間。batch 実体は `data/gsc/url-inspection/2026-10-14T06-52-54.json`。新規 68 件中 37 件が未登録/未認識のため、今後も分母増が ratio を押し下げる局面はあり得る

### 2026-10-17（メッセージ・現行URL・重点2資格の実査）

- GSCのdoboku-note.comで通知一覧63件を確認し、10/7の新要因通知（リダイレクト・404）と9/17の修正未完了通知（Googleによる別正規URL選択）の本文を読んだ。通知の新着と障害の発生日を同一視しない。
- ページ登録画面は最終更新10/12、既知URL全体は登録1,804・未登録2,703。理由はリダイレクト1,392、404が320、noindex209、適切なcanonical174、403が5、クロール済未登録431、別正規選択15、検出未登録157。旧URL・意図した除外を含み、現在のsitemapの登録率とは別の母集団。
- 10/14のURL Inspectionは1,689/1,689件（partial:false、うちAPI内部エラー3）。登録1,528＝90.5%（前回81.6%）。2級49/56＝87.5%、主任18/19＝94.7%。販売入口の2級R07・経験記述の書き方／例文・主任小論文は登録済み・canonical一致。現sitemapの404・リダイレクトは0。
- 403の5例はすべて前回クロール6/4の旧URL。10/17のHTTP再確認では4件が最終404、1件がトップへ転送し200。現行記事の403とは判定しない。主任productsは旧URLから新URLへ転送し、新URLも200。Googleの旧URL正規選択は次回Inspectionで再確認する（10/8登録要求済み、重複送信しない）。
- 保存済み10/11のallKnown404全320件は/docs270・/exam18・/standards4・その他28。送信済404の30件がすべて旧/docsという別集計と混ぜない。全320件への現行ソースの完全一致参照は非公開（published:false）の総監原稿3箇所のみで、公開ソースの直参照は0。
- ライブ404例に主任教材由来の/textbook-mix-designがあったが、配合計算note（n5a55ae6dc16b）の公開APIを再読すると/textbook/mix-designへ修正済み。原稿も同じで、追加修正・一括転送は行わない。
- 打ち手: 2級の学習法・二次の始め方の旧リンク計21箇所を正規化、R06の採点断定と例文の字数・設問要求を是正。検索タイトルは既存EXP-020と重なるため追加変更せず、CTAはEXP-014、販売導線・教材改訂はEXP-015/016と併せて観察する。
- 本番改訂後に既存のgsc-indexing:checkで直前2週間計画・学習法の2URLを個別再検査し、実検査2・登録済み2・読取不能0を確認。10/14の未登録一覧とは更新時点が異なるため、49/56の保存集計をそのまま最新値へ書き換えない。不要な登録再要求は送らず、履歴2件を既存台帳へ追記した。
- 需要の根拠は同曜日の完了週W40→W41のGA4入口セッション（日本）で2級1,158→1,170、主任64→79。検索・販売を個別に帰属できず購入CVRとは呼ばない。読者の答案作成・知識確認（A）を助ける教材の正確性と選びやすさを優先し、8立場を維持する。
- 出典: data/gsc/index-coverage.json、data/gsc/url-inspection/2026-10-14T06-52-54.json、data/gsc/ui-urls.json、修復PR #1099のdata/analysis/growth/pack-2026-W40.json／pack-2026-W41.json、[GSC登録画面](https://search.google.com/search-console/index?resource_id=sc-domain%3Adoboku-note.com)、[配合計算教材](https://note.com/dobokunote/n/n5a55ae6dc16b)。Googleは意図した転送・重複・削除をすべて登録対象にするよう求めていない（[登録レポートの説明](https://support.google.com/webmasters/answer/7440203)）。

### 2026-10-23（週次・自動レビュー）

- 観測: GSC 28 日窓（09-22〜10-19）＋digest W42（10-12〜10-18）。P1 4 件・P7 1 件・revenue 3 件・P5 93 件（上位のみ確認）・P2/P3/P6/P8 0 件。週間クリック 895（ベース 260・+244.6%）、主因は `/exam/civil-construction-2/guide/r08-secondary-answers`（週 300・ベース 0）
- 上位候補と推奨:
  1. `/exam/civil-construction-1/textbook/scraper` — 「スクレープドーザとは」表示 283・CTR 0.35%・position 5（期待 5%）。SERP とメタのずれを確認しメタ実験候補へ（最大 5 URL・14〜28 日）
  2. `/exam/civil-construction-2/guide/r08-secondary-answers` — CTA 表示 1,502・CTR 0.33%（平均 0.72%）。流入急増ページ。急増の一過性を確認のうえ CTA 位置を backlog 化
  3. CTA 配置 `article-inline` — 表示 8,147・CTR 0.14%（中央値 0.36%・+4.6 CTA クリック/週で revenue 最大）。文面・位置を現物確認し 1 配置だけの実験に
  - 他 7 件 → improvements/2026-10-23.md
- トリアージ待ち（処分は土曜の週次レビュー growth-triage が決める）:
  - OPP-c15097dbac → メタ実験候補（scraper）
  - OPP-ecf8db4e10 → backlog 起票候補（r08-secondary-answers CTA）
  - OPP-29dc28d5f3 → 実験候補（article-inline 1 配置）
  - OPP-8dc2251b2c → backlog 止まり（standards 地域差・統合しない）
  - OPP-aee739f0ec / OPP-7517fa04e5 → 総監キーワード 2 件で 1 実験枠
  - OPP-be1ea6a92c → 検索意図確認のみ（実務記事・試験訴求にしない）
  - OPP-4f9bf041b7 → backlog（category-sidebar 見直し）
- 注記: 自動生成・人間の上書き歓迎。digest の pageRows が不完全の疑い（byPageTotalClicks 895 対 pageRows 合計 225）。EXP-008 は次回確認 2026-11-17・要人手 2 件（improvements 参照）

### 2026-10-23（coverage・自動レビュー）

- 観測（batch 2026-10-21・history 該当エントリを正とする）: inspected 1,900 / sitemap 2,017（**差 117**）・indexed 1,626・ratio **80.6%**（前回 10-14 90.5% → **−9.9pt**）・discovered-not-indexed 206（10.2%）・crawled-not-indexed 4・hygiene（404+redirect）0・other 64
- 低下の分解（auditor 診断）: **既存 indexed の脱落は 3 件のみ**（crawled 落ち 2＋canonical 重複化 1）・回復 58 件。低下の実体は新規 360 URL（standards 300＝kinki 93・kyushu 73・chubu 41 等／practice 60）のうち未 index 205 件と分母 +328。両 batch 共通の約 1,540 URL だけなら indexed 約 95.5% で前回より改善
- inspected 不足 117 件: `.github/workflows/index-coverage.yml:77` の `head -n 1900` による**件数上限の切り捨て**（partial:false・取得失敗ではない）。押し出された 149 URL（standards 118・tools 14・topics 16 等）には前回 indexed の 112 件を含み、history から見えなくなっている
- 原因バケット:
  - 権威性: discovered 206 のうち 165 件が新規 URL 由来（全件 last_crawl_time null）・既存分は 41 件。偏在は standards 地方別 約 123 件・practice 新規 42 件。exam 配下は 40 → 19 件へ改善
  - 技術: fetch エラー・robots 拒否 0 件。前回の /standards/hokkaido 検査エラー 3 件は common が PASS・local/part-01 と part-02 は上限切り捨てで**未検査**（再現条件は不成立・ただし「再現せず」とも言えない＝未検証）
  - hygiene: 404・redirect 0 件。canonical 不一致 10 → 11 件（pe-comprehensive-management/keywords 7 件は不変＝「様子見」維持。新規 1 件 `/standards/hokuriku/common` のみ性質が異なり google 正規が `/standards/shikoku/common`＝地域間の内容重複の疑い）
- 推奨アクション（判断マトリクスに沿う）:
  1. **検査上限 1,900 < sitemap 2,017 の解消を人間判断へ**: 上限引き上げ or 検査対象のローテーション設計。放置すると末尾セクション（standards/tools/topics）が恒常的に検査外になり前回比が不安定化する
  2. standards 新規 300 件の discovered 165 は権威性による未クロール（悪化ではなく新規由来）。数週間の遷移を観測し、公開ペース・sitemap 優先度の戦略判断は週次/月次レビューへ
  3. `/standards/hokuriku/common` の canonical 不一致（正規＝shikoku/common）は内容重複の可能性を 1 件だけ確認する価値あり
- 異常フラグ: **あり** — 前回比 −9.9pt（>5pt 低下）・inspected 1,900 < sitemap 2,017。いずれも実体は分母急増＋workflow の件数上限であり、既存ページの index 脱落ではない
- 注記: 自動生成・最終決定は人間。batch 実体は `data/gsc/url-inspection/2026-10-21T06-45-10.json`。ratio は indexed/sitemap 基準（inspected 基準なら 85.6%）。history の by_qualification には tools/topics が含まれない

### 2026-10-26（基準類の逐語分冊 part-N の公開停止）

- 判断（ユーザー指示）: `/standards/{agency}/{document}/part-NN` の逐語分冊 280 URL の公開をやめた。利用者には章・節・文書ページだけを見せ、原本との照合はエージェントが `content/site/standards-library` の文字起こしで行う
- 打ち手: 旧 URL は `public/_redirects` で 301（章のある 24 文書は分冊の先頭ページを含む章・節へ 214 本、章の無い 49 文書は文書ページへ 66 本。すべて静的ルール）。章の無い文書の文書ページは本文が無いので noindex
- 読み方: 次回以降の URL 検査・sitemap の分母は part-N の分だけ減る（索引率の変化を part-N の除外と取り違えない）。転送先の章ページの索引化を数週間観測する

### 2026-11-01（クロール済み・未登録の理由別再取得）

- GSC UI を16ユニット中11取得・対象なし5・失敗0で再取得した。既知ページの「クロール済み・未登録」は10/11の381→791件、送信済みは322→330件。ただし既知791件の内訳は旧 `/docs/` 326件、機械可読な `/standards-data/` 446件、その他19件。増加分の大半はデータファイルで、現行HTMLの未登録が410件増えたわけではない。
- 旧 `/docs/` 326件はすべて301転送に対応。`/standards-data/` は本番応答でも `X-Robots-Tag: noindex, follow` を確認。その他19件は転送10・非HTML4・現行HTML5。送信済み330件は旧 `/docs/` 325件と現行HTML5件に分かれる。生成物を更新して再診断した `FIX_TECHNICAL`・`REDIRECT_LEGACY` はともに0件。
- 現行HTML5件をGSC URL検査画面で確認すると、建設部門コンピテンシー改訂、近畿共通仕様書7-2、総監メンタルヘルスの3件は登録済み。RCCM問題IIIとコンクリート診断士の予測・評価・判定は未登録のまま。両ページは200・自己canonical・index許可で、内部リンクもそれぞれ5件・8件ある。登録リクエストはRCCMが10/14、診断士が10/22に受理済み。
- 判断: 再リクエストや逐語基準の統合は行わず、11/4以降の全URL検査の保存完了と2ページの状態遷移を確認する。Googleの登録は保証できない。根拠: `data/gsc/ui-urls.json`（11/1 run）、`data/gsc/indexing-requests.json`、`data/gsc/indexing-history.json`、`.claude/state/improvements/search-growth-latest.md`、本番ヘッダー、DN-0922。

### 2026-11-07（週次・自動レビュー）

- **観測**: GSC page 10-06〜11-02（28日・1000行打ち切り・`#fragment` 126行を統合して874 URL）/ GA4 10-03〜10-30。P1=4（OPP）+自抽出2・P2=0・P3=1・P4=2級土木二次系・P5/P6=未実施・P7=0・P8=0
- **上位候補と推奨**:
  1. `/exam/civil-construction-2/guide/r08-secondary-answers` — imp 31,025 / clicks 5,222 / CTR 16.8% / 順位 6.3、W43 週次クリックは基準の約37倍。クエリ「二級土木施工管理技士 二次試験」は CTR 0.98%・順位 8.4。推奨: 需要の山の取りこぼしと「合格発表までの流れ」等の鮮度を現物確認（メタ実験なら1URL・14〜28日）
  2. `/exam/civil-construction-1/textbook/scraper` — imp 3,535 / CTR 0.82% / 順位 6.4。推奨: 検索意図（機械の名称・用途）を現物確認のうえメタ実験枠（最大5URL・14〜28日）の1枠
  3. `/exam/pe-comprehensive-management/past-exams/r08-secondary` — imp 467 / CTR 0.43% / 順位 2.4。推奨: SERP 上のタイトル・日付表示を現物確認
  - 他 5 件 → improvements/2026-11-07.md
- **トリアージ待ち**:
  - OPP-fcfcda5a1a（r08-secondary-answers）→ 起票（鮮度確認・メタ実験は1URL）
  - OPP-adc3bac9b1（scraper）→ 実験枠候補
  - OPP-5dd26ae975（2級二次 採点と部分点）→ 保留（伸長側・観測のみ）
  - OPP-a202ad33ee（2級二次 r06 -69%）→ 保留（clicks 2 vs 6.5 と小さい・次週の連続性を見る）
  - OPP-22c5d85639（okinawa hikkei-08 part-01）→ 却下（10-26 の part-NN 301 廃止どおり）
- **注記**: 自動生成（人間の上書き歓迎）。ダイジェストは W43（W44 未反映）。EXP-014〜029 の判定期限（10-26/10-31）超過が11件あり、新規メタ実験より判定を先に回すのが筋。RCCM問題III・診断士の未登録2ページは 11-01 判断どおり観測継続 ✓

### 2026-11-07（coverage・自動レビュー）

- **観測**（history 2026-11-05 エントリ・batch 2026-11-05T08-51-47・全件周回）: inspected 1,982 / sitemap 1,982 / indexed 1,779 / ratio 89.8%（前回 80.6% から +9.2pt）/ discovered_not_indexed 144（sitemap 比 7.3%・前回 206）/ crawled_not_indexed 5（前回 4）/ hygiene（404+redirect）0 / other 54（未認識 45・Google 選択の正規が別 9）
  - 率の上昇は、10-26 の part-NN 301 廃止による分母縮小と、前回 117 件未検査だった周回が全件そろった影響が大きい。サイトの評価が改善した結果と読まない
- **原因バケット**:
  - 権威性: 軽度。discovered 144 件のうち 87 件が `/standards/` の地方整備局版（kinki 40・kyushu 31・tohoku 7・mlit 6・hokkaido 3）に集中
  - 技術: 問題なし。discovered は未クロール（fetch UNSPECIFIED）、crawled・重複の 14 件は fetch SUCCESSFUL で、5xx・robots ブロックはない
  - hygiene: 404・redirect は 0。canonical 不一致 9 件はすべて総監 `keywords/`（authenticity・competency-hr・initial-investment ほか）
- **推奨アクション**:
  1. ratio が目標 80% を超え、hygiene も 0 なので現状維持
  2. 総監 keywords の canonical 不一致 9 件は、Google が選んだ正規ページとの重複度を確かめ、統合するか差別化するかを判断する（起票候補）
  3. 新規資格 pe-water-supply・pipe-work の guide 8 件（未認識。ハブは登録済み）と `/standards/` 地方版の discovered は、次回周回まで観測する。地方版が増え続けるなら量を抑える
- **異常フラグ**: なし
- **注記**: 自動生成のため最終決定は人間。11-01 に観測中とした 2 ページのうち、RCCM は 8/8 が登録済みになった。コンクリ診断士 `textbook/assessment` は crawled_not_indexed のまま。gsc-management.md の判断マトリクスは本文を読まず、auditor 定義の閾値で判定した

### 2026-11-11（手動・GSC の画面の全レポートの実査と方策）

- **観測**（GSC の画面・データは 11-08 まで。画面でしか取れない 4 項目を含む）:
  - 検索: 28 日クリック 8,720（前 28 日 1,040）・表示 10 万・CTR 8.7%・順位 7.7。10-25（2級土木 二次の試験日）の 1 日で 3,764 クリック、`/exam/civil-construction-2/guide/r08-secondary-answers` 1 本で 5,252（全体の 60%）。山を除く平常値は 8 月 1 日 3 前後 → 10 月上旬 40〜60 → 11 月 100〜190。直近 7 日は 980 クリック・CTR 5.8%・順位 8.5
  - 上位なのにクリックが無い検索語（7 日）: 「循環型社会形成推進基本法」1.0 位・表示 38・クリック 0、「ブラインド訓練とは」2.6 位・31・0、「alarpの原則」2.2 位・25・0。CTR が高いのは過去問・解答例・ツール（技術士一次の年度ページ 10〜40%・コンクリート主任技士の過去問一覧 22%）
  - 生成 AI 機能での表示（28 日・ページ別）: r08-secondary-answers 5,215、2級二次の配点 1,082、スクレーパー 619（ページ全体の表示 2,457・CTR 0.9%）、鑑定評価の三方式 345、型枠の取り外し時期 256
  - インデックス: 登録 2,130・未登録 3,220（リダイレクト 1,253・noindex 486・404 283・canonical 134・クロール済み未登録 859・検出未登録 169・robots 21・403 5）。クロール済み未登録 859 は新しい順 500 件のうち `/standards-data/*.json` が 461、残りは主に旧 `/docs/`。記事本体は十数件
  - メッセージ: 11-09「ページがインデックスに登録されない新しい要因」＝ robots.txt によりブロック（`/standards-data/` を止めた結果で想定どおり）。未読 21 件はほかに月次の成績とクリック数の到達の通知
  - サイトマップ: `sitemap.xml` 成功（1,988）。`sitemap-legacy.xml` は「取得できませんでした」（本番で 404・登録だけ残っている）
  - 外部リンク 1,129 本のうち note.com 1,127・x.com 2。**note.com・x.com 以外のリンク元サイト数 0**。リンク先の最多は `/exam/pe-construction/guide/competency-revision-r8`（419 本）で、11-01 の理由別取得では「クロール済み・未登録」
  - クロール統計（90 日）: 4.76 万リクエスト・平均応答 186ms・200 が 73%・301 が 25%・404 は 1% 未満。手動による対策・セキュリティの問題なし。ウェブに関する主な指標は実測データなし（アクセス不足）
- **判断**:
  1. 試験日・合格発表日の当日ページを型にする（最優先）。事前に用意した 1 本が 1 日で 3,764 クリック。次は 11-22 技術士一次（DN-0500・EXP-063 で準備済み）、11-29 コンクリート技士・主任技士（主任は DN-0872。技士は DN-1111）、合格発表は 1-08・1-15・2-03・3-01・3-12（DN-1112）
  2. 山の流入がどこへ進んだか（1級への導線・note・登録）は GSC では分からない。DN-0532 の枠で GA4 と販売記録を見る
  3. 定義を聞く検索語は上位でもクリックが取れない。EXP-057（総監の title に「とは」）の判定は表示回数でなくクリック数で行い、総監キーワードの次の実験は「出題例・過去問での問われ方・似た語との違い」へ寄せる（DN-1113・DN-0422）
  4. CTR の次の候補 6 本（総監 令和8年 二次の過去問 2.7 位・1.6%／1級土木 経験記述の書き方 7.7 位・2.1%／RCCM 問題1 5.8 位・4.4%・問題2〜4 7.0 位・4.1%／型枠の取り外し時期 6.6 位・3.4%／会計実地検査 8.6 位・3.1%）は、判定期限を過ぎた実験の判定のあとに着手（DN-1114。11-07 の週次の判断を維持）
  5. 第三者からのリンクは 0。依頼文の下書きは DN-0418 にあり、止まっているのは運営者の送信。月次の観測に「note.com・x.com 以外のリンク元サイト数」を残す
  6. `competency-revision-r8` の登録確認と `sitemap-legacy.xml` の登録解除（運営者の操作）は DN-1115。実務記事の検出・未登録 67 本は 11-07〜08 にクロールが始まったので DN-0984 の枠で次の URL 検査を待つ。404 は DN-0862 の範囲で、`/日以上…` `/25.0` などは Google が本文の文字列を URL と読んだもの（リンク切れではない）
- **組み込み**: 週次に「上位なのにクリックが無い検索語」「当日ページの準備」「山を除いた平常値（7 日の中央値）」、月次に画面でしか取れない 4 項目（メッセージ・生成 AI レポート・外部リンク・クロール統計）を足す（feat/gsc-cadence）
- **未確認**: 山の流入が売上・登録につながったか／クロール済み未登録の古い側 359 件の内訳（11-01 の記録では旧 `/docs/` が中心）／外部リンクの少なさと順位の因果。検索語別の数字は匿名化で全体の一部（7 日 980 クリックのうち検索語が見えるのは 150 前後）

### 2026-11-11（手動・インデックスの打てる手の実施）

- **サイトマップ**: GSC から `sitemap-legacy.xml`（本番で 404・「取得できませんでした」）の登録を削除。登録は `sitemap.xml` の 1 本（1,988 件・成功）
- **competency-revision-r8**（被リンク最多・note から 419 本）: 11-05 の URL 検査（API）で「送信して登録されました」（最終クロール 10-27）。11-01 の画面の理由別取得の「クロール済み・未登録」は古い状態だった。対処不要
- **総監の 9 ページで Google が旧 `/docs/` を正規に選んでいた**: サイト側（301・自己 canonical）は正しい。URL 検査から登録リクエストを送り、受理 5・上限で未確認 4（土曜の自動申請が持ち越す）。旧 URL を note・新しい原稿に書くことを `check-sns-urls` で止めた（#1532）。note の原稿の旧 URL は 9 月に張り替え済み（DN-0289）・X の既存の下書きは予約の承認 hash のため対象外
- **クロール済み・未登録の 4 ページ**: 技術的な問題なし（index・自己 canonical・本文は描画済み）。河川法（同じテーマのページが 3 本）と中間貯蔵施設（旧い定型の題名）は直した。主任技士の製造・品質管理（12 万字）と診断士の予測・評価・判定（7 万字）は原因が絞れないので書き換えず観測を続ける

### 2026-11-12（運営者の判断・総監キーワードの次の実験の向き）

- 判断: 定義語の順位取りは続けず、題名と冒頭に「出題例・過去問での問われ方・似た語との違い」を出す形を 3〜5 ページで試す（DN-1160）。
- 理由: 定義を聞く検索語は 1〜2 位でもクリックが 0（7 日: 「循環型社会形成推進基本法」1.0 位・表示 38、「ブラインド訓練とは」2.6 位・31、「alarpの原則」2.2 位・25）。検索語の 98% は総監を含まない一般語で、検索結果の中や生成 AI の回答で答えが済んでいる可能性がある。表示のある 417 ページと表示 0 の 269 ページは title とリードの形が同じだった（2026-11-04）。
- EXP-057 は判定をクリック数で行う（実験台帳の target_metric・2026-12-30 確認）。表示だけ増えてクリックが増えない場合は成功にしない。

### 2026-11-14（週次・自動レビュー）

- **観測**: GSC page 10-13〜11-09（1000 行打ち切り）・GA4 10-10〜11-06・ダイジェスト W44。P3 Traffic-Drop 6 / P1・2・7・8 surfaced 0（notSurfaced 18・suppressed 31 は未確認）/ P4 多数 / P5 121 クエリ（空き 2）/ P6 判定不能
- **上位候補と推奨**:
  1. `/exam/civil-construction-2/guide/r08-secondary-answers` — 週クリック 381（基線 1,210・-68.5%）、28 日 表示 31,363・CTR 16.7%・順位 6.4。発表直後の急増が引いた季節要因の可能性。週次推移・鮮度・SERP を確認
  2. 2 級土木 経験記述の束（experience-writing-guide 週 4・-79% / experience-writing-examples 週 2・-93% / tools/keiken-charcount 週 2・-93%）— 順位 6〜8 位は維持。鮮度確認後に最大 5 URL・14〜28 日の実験案
  3. `/exam/civil-construction-2/secondary/r08` — CTA クリック率 0.23%（サイト平均 0.75%）、GSC CTR 13.9%・ER 84.2%。r04（0.25%）と束ねて CTA 面の実験案（EXP-017/018 と重複確認が先）
- **トリアージ待ち**:
  - OPP-23fcb9d041（r08-secondary-answers）→ backlog 起票
  - OPP-b1f54e7b6d / OPP-c308f66990 / OPP-125be209b4（2 級経験記述の束）→ /nsm-experiment propose
  - OPP-5a37725ac3 / OPP-1d0d1c99f7（2 級 r08・r04 CTA）→ /nsm-experiment propose
  - OPP-8d6d1d552c（1 級 secondary/r06 週 1・-96%）→ backlog 起票（季節性の切り分け）
  - OPP-b67bbfd016（kakomon-quiz 完了率 12%・母数小）→ backlog 起票
  - OPP-1a1e06a94b（EXP-018 insufficient-data）/ OPP-54c4b70fae（EXP-017 improved）→ /nsm-experiment close の裁定
- 他 N=8 件（P5 の空き 2、P1 scraper ほか、P4 需要シグナル）→ improvements/2026-11-14.md
- **注記**: 自動生成（metrics-analyzer）。総監の定義語クエリは EXP-057（DN-1160）で処理中として除外、crawled-not-indexed の主任技士・診断士 2 ページは観測継続の裁定どおり除外。人間の上書き歓迎

### 2026-11-14（coverage・自動レビュー）

- **観測**（batch 2026-11-12・history 該当エントリ）: inspected 2,101 / sitemap 2,101 / indexed 1,926 / ratio 91.7%（前回 89.8%・+1.9pt）/ discovered_not_indexed 58（前回 144）/ crawled_not_indexed 2（前回 5）/ hygiene 0（404 0・redirect 0）/ other 115（URL 未認識 109・Google が別の正規を選択 6）
- **資格別の注意**: pe-construction 156/237（65.8%・前回 152/152）は新規 85 URL のうち 81 件が lastCrawl なしの未認識。surveyor 9/14（gozen-r04〜r08 の 5 件）、pe-fisheries 0/4 も同様に新規の発見待ち
- **原因バケット**:
  - 権威性: 167 件（発見済み未登録 58＝standards/kinki 22・kyushu 12 ほか、practice 約 17／未認識 109＝pe-construction 81 ほか）。discovered は 144→58 に減少
  - 技術: 8 件。Google が旧 `/docs/` を正規に選んでいる総監 6 件（例 `/keywords/key-performance-indicators`・`/keywords/labor-tribunal-act`・`/past-exams/h21-secondary`）と、crawled-not-indexed の主任技士 2 件（primary/construction・materials、観測継続の裁定どおり）。fetch 失敗・robots・noindex は 0
  - hygiene: 0 件
- **推奨アクション**:
  1. 総監の旧 `/docs/` 正規 6 件は、11-11 の登録リクエスト（9 件中、残り 3 件は今回 PASS）の再クロール待ち。次回 batch で再確認し、残っていれば 6 件を個別に再申請する
  2. pe-construction 81・surveyor 5・pe-fisheries 4 の新規ページは発見待ち。ハブからの内部リンクと sitemap の lastmod を確認し、必要なら優先 10 件ほどを登録リクエストする
  3. standards の kinki・kyushu は未登録が多いため、追加を抑えて内部リンクを強化する方向で観測する
- **異常フラグ**: なし（ratio ≥ 60%・前回比 +1.9pt・discovered は sitemap の 2.8%・hygiene 0・inspected = sitemap・results 2,101 件）
- **注記**: 自動生成（gsc-index-auditor・sonnet）。前回 batch ファイルはローカルになく、前回値は history を使用。最終決定は人間

### 2026-11-21（週次・自動レビュー）

- **観測**: GSC 10-20〜11-16（28 日・truncated なし・8,890 クリック／220,875 表示）・GA4 10-23〜11-19・ダイジェスト W46。P1・2・3・6 は 0（閾値該当なし）/ P7 5 / P4 3 群 / P5 約 5（除外後）。ダイジェスト浮上 19（実験裁定待ち 11・seo-decay 5・revenue 3）
- **上位候補と推奨**:
  1. `/exam/civil-construction-2/guide/r08-secondary-answers` — 週クリック 4,455→381→39→25（W43〜46）で底打ち。28 日 順位 6.5。試験後の季節減とみて保留（再浮上条件: R9 の二次試験期）
  2. 2 級土木 二次の関連ページ群（継続）— secondary-grading-and-partial-credit 225→12・experience-writing-guide 60→1 ほか。減衰は季節で保留。前者の CTA クリック率 0.37%（サイト平均 0.77%）は既存の 2 級 CTA カードへ統合
  3. 実験の裁定待ち 11 件 — EXP-032（29.3→61）・EXP-033（13.8→15.7）worse、EXP-035 no-effect、EXP-037 改善の兆し（10.3→8.8）、EXP-020/021 insufficient-data（継続）。/nsm-experiment close を順に実行
- **トリアージ待ち**:
  - OPP-0694ea3680（r08-secondary-answers）→ 保留
  - OPP-ff05bcc774 / OPP-92a81ae5df / OPP-06b447126e / OPP-b5118986af（二次ページ減衰）→ 保留
  - OPP-3612c246ab（2 級 grading ページ CTA）→ backlog 起票（既存カードへ統合）
  - OPP-06f268d461 ほか 10 件（EXP-020〜037・063・008）→ /nsm-experiment close の裁定
  - OPP-40eb9c315c（practice/formwork-removal-timing 収益導線なし）/ OPP-2261b1b670（技術士一次 r05-construction CTA 0%）→ backlog 起票
- 他 N=2 群（P4 主戦場外の需要＝2 級・技術士一次・主任技士、P5 既存ページ強化 5 語）→ improvements/2026-11-21.md
- **注記**: 自動生成（metrics-analyzer）。総監の定義語クエリ（EXP-057/DN-1160）と crawled-not-indexed の主任技士・診断士は裁定どおり除外。GA4 の Google 流入 -25.8% は季節減が主因と推測（未確認）。人間の上書き歓迎

### 2026-11-21（coverage・自動レビュー）

- **観測**（batch 2026-11-19・history 該当エントリ）: inspected 2,109 / sitemap 2,109 / indexed 2,024 / ratio 96.0%（前回 91.7%・+4.3pt）/ discovered_not_indexed 44（前回 58）/ crawled_not_indexed 3（前回 2）/ hygiene 0（404 0・redirect 0）/ other 38（URL 未認識 33・Google が別の正規を選択 5。前回 115）
- **資格別の注意**: pe-construction 205/238（86%・前回 65.8%）は未登録 33（discovered 19 ほか）。surveyor 15/18、pe-fisheries は未登録 0 で発見待ち解消。standards は kyushu 63/77・kinki 125/139・tohoku 71/75・mlit 30/32
- **原因バケット**:
  - 権威性: 77 件（discovered 44＝pe-construction 19・standards kyushu 8・kinki 6 ほか／未認識 33）。いずれも fetch 状態 UNSPECIFIED（未クロール）で失敗系ではない
  - 技術: 8 件。旧 `/docs/` を Google が正規に選ぶ総監 5 件（`/keywords/labor-tribunal-act`・`/keywords/pollution-control-manager`・`/past-exams/h21-secondary` ほか。前回 6 件から key-performance-indicators が解消）と crawled-not-indexed 3 件（`/exam/civil-construction-1/secondary/earthwork-basics`・`/exam/pe-first-stage/primary/h28-basic`・`/topics/concrete`）。fetch 失敗・robots・noindex は 0
  - hygiene: 0 件
- **推奨アクション**:
  1. 総監の旧 `/docs/` 正規 5 件は、旧 URL が正規 URL へ 1 対 1 で 301 になっているかを個別に確かめ、残る分だけ 5 件を個別に再申請する
  2. discovered 44 件（pe-construction・standards）は内部リンクと sitemap の継続で観測。一括 noindex・一括再申請はしない
  3. crawled-not-indexed 3 件は観測継続。`/topics/concrete` はハブなので内部リンクと内容の厚みを点検候補にする
- **異常フラグ**: なし（ratio ≥ 60%・前回比 +4.3pt・discovered は sitemap の 2.1%・hygiene 0・inspected = sitemap・results 2,109 件で前回 history 2,101 から減少なし）
- **注記**: 自動生成（gsc-index-auditor・sonnet）。crawled-not-indexed は前回の「主任技士・診断士 2 件・観測継続」の裁定から内訳が変わった（今回は主任技士・診断士を含まない）。前回 batch の個別 URL がローカルにないため、どれが新規かは特定していない。直前の batch 11-18（1,900 件）は partial=true の途中データ。最終決定は人間

### 2026-11-28（週次・自動レビュー）

- **観測**: ダイジェスト W47（11-16〜11-22）・GSC 10-28〜11-24（page）・GA4 10-30〜11-26（窓不一致のため合算しない）。週クリック 9,249（基線週平均 2,218・+317%）／表示 43,831（+67%）は `/exam/pe-first-stage/guide/r08-answers` 1 ページ集中。P1 1 / P2 0 / P3 3 / P4 267 URL / P5 258 語（page 不在 2）/ P6 1 / P7 0 / P8 未算出。浮上 21（実験裁定待ち 12・SEO 5・収益 4）
- **上位候補と推奨**:
  1. `/exam/pe-first-stage/guide/r08-answers` — GA4 週 4,355 セッション（基線 9.5）・GSC 4 週 11,157 クリック 4.2 位。CTA クリック率 0.13%（サイト平均 0.55%）。技術士一次の直前パック・二次教材への「次の一手」導線を点検。急増は解答速報の一過性とみて、成長・施策効果として扱わない
  2. `/exam/building-construction/guide/2kyu-keiken-kijutsu` — 週 0 クリック（基線週平均 16.8）。季節か順位低下か未確認。URL 検査と query 別順位を確認
  3. 広告枠 article-banner-2（表示 18,002・CTR 0.02%）/ article-rail-2（10,512・0.02%）— 1 枠単位の配置実験候補。rail は EXP-066 と設計を調整してから
- **トリアージ待ち**:
  - OPP-c39495dd46（r08-answers CTA）→ backlog 起票（導線点検）
  - OPP-acfa195f69（建築 2 級経験記述 急落）→ backlog 起票（URL 検査）
  - OPP-1cf635f123 / OPP-bf44200ed1（広告枠 CTR）→ 実験提案
  - OPP-e24a0c81ae・OPP-50a426a6a5・OPP-88625200d2（2 級二次の共食い・減衰）→ 保留（再浮上条件: R9 二次試験期）
  - OPP-4d2d1ae380（総監 blind-drill「ブラインド訓練とは」CTR 0.33%）→ 保留（定義語クエリ EXP-057/DN-1160）
  - 実験 12 件（EXP-040 改善・041/039 insufficient・042 worse・052/054/055 measure 超過・053 人手判定ほか）→ /nsm-experiment close・measure
- 他 N=2 群（P4 主戦場外の需要＝技術士一次 65 URL・主任技士 17 URL、P5 既存記事強化 4 語）→ improvements/2026-11-28.md
- **注記**: 自動生成（metrics-analyzer）。前回保留（r08-secondary-answers・2 級二次ページ群・総監定義語・crawled-not-indexed の主任技士/診断士）は条件変化なしで継続。P8 の AdSense 寄与は未算出。人間の上書き歓迎

### 2026-11-28（coverage・自動レビュー）

- **観測**（batch 2026-11-27・history 該当エントリ）: inspected 2,137 / sitemap 2,137 / indexed 2,094 / ratio 98.0%（前回 96.0%・+2.0pt）/ discovered_not_indexed 22（前回 44）/ crawled_not_indexed 9（前回 3）/ hygiene 0（404 0・redirect 0）/ other 12（Google が別の正規を選択 5・URL 未認識 7。前回 38）
- **資格別の注意**: pe-construction 234/237（98.7%・前回 86.1%）、surveyor 17/17 で回復。低下は concrete-diagnostician 17/18（前回 100%）と civil-construction-2 59/60（sitemap +1）。60% 未満の資格なし
- **原因バケット**:
  - 権威性: discovered 22（`/exam/pe-construction/past-exams/r07-geotechnical-iii-2`・`/laws/landslide-prevention-act`・`/practice/ready-mixed-concrete-ordering` ほか。fetch 状態 UNSPECIFIED）＋ crawled-not-indexed 9（fetch SUCCESSFUL。`/exam/civil-construction-1/primary/h28-b`・`/exam/concrete-diagnostician/guide/essay`・`/exam/pe-construction/keywords/datsutanso-kankyo-ronbun-keyword` ほか）
  - 技術: 旧 `/docs/pe-comprehensive-management-*` を Google が正規に選ぶ総監 5 件が 2 週連続で未解消（labor-tribunal-act・pollution-control-manager・sexual-harassment・h21-secondary・h24-secondary）。前回の crawled-not-indexed 3 件（earthwork-basics・h28-basic・topics/concrete）は今回の未登録一覧になく、解消とみられる。fetch 失敗・robots・noindex は 0
  - hygiene: 0 件
- **推奨アクション**:
  1. 総監の旧 `/docs/` 正規 5 件は、旧 URL → 正規 URL の 301 と内部リンクの向き先を現物で個別確認し、残る分だけ 5 件を個別に再申請する
  2. crawled-not-indexed は 3→9 件。新規分は `concrete-diagnostician/guide/essay`・`pe-construction/keywords/datsutanso-kankyo-ronbun-keyword` から内容の重複・薄さを個別点検する
  3. discovered 22 件は内部リンクと sitemap の継続で観測。一括 noindex・一括再申請はしない
- **異常フラグ**: なし（ratio ≥ 60%・前回比 +2.0pt・discovered は sitemap の 1.0%・hygiene 0・inspected = sitemap・results 2,137 件で前回 2,109 から +28）
- **注記**: 自動生成（gsc-index-auditor・sonnet）。前回 batch の個別 URL がローカルにないため、crawled 9 件の新旧内訳と総監 5 件が前回と同一 URL かは未照合。前回 3 件の解消は今回の一覧に載らないことからの判断。最終決定は人間

### 2026-12-01（月次・画面の実査）

- **メッセージ**: 前回（11-11）より後は 1 件（11/23「過去 28 日間でクリック 10K 到達」）。インデックスの新しい要因は 11/09 が最後
- **生成 AI 機能**（11/01〜11/28）: 表示 4.13 万。上位は技術士一次 R8 解答速報 19,616・コンクリート技士 R8 解答 1,586・1級土木の教科書 scraper 573・主任技士の資格トップ 562・型枠の取り外し時期 494。解答速報に約半分が集まる（試験直後の季節の需要）
- **リンク**: 外部 1,322（note.com 1,318・x.com 3・yahoo.co.jp 1）。note.com・x.com 以外のリンク元サイトは 1（11-11 は 0）。内部 93,040
- **クロールの統計情報**（約 90 日）: 7.36 万リクエスト・平均応答 189ms・200 が 71%・301 が 26%・304 が 2%・404 は 1% 未満。301 は 3 割未満
- **判断**: 打ち手は変えない。被リンクは note.com への偏りが続く
- 画面の指標（サマリー）: 登録済み 2,440・未登録 3,234

### 2026-12-05（当日ページ 2 本の効果・DN-1116／DN-1162）

- **出典**: GSC は CI の記録（`data/gsc/reports/2026-12-04.json`：page と page×query は 11-04〜12-01、日別はサイト全体のみ。11-24 は欠測）。GA4 は同 `data/ga4/reports/2026-12-04.json`（11-06〜12-03、AdSense のページ別だけ 11-27〜12-03）。note の販売は `data/note/sales.json`（11-29 まで）。ページ別の日別は記録に無いので、山はサイト全体の日別から平常値（11-16〜20 の日 180〜260）を引いて読む
- **日付の注意**: GSC の日付は米国太平洋時間（meta の timeZone）。日本時間の試験日の昼間は GSC では前日に入る
- **技術士一次**（`/exam/pe-first-stage/guide/r08-answers`・試験 11-22）
  - 山: サイト全体 11-21 2,117・11-22 6,115・11-23 3,173 → 11-25 239。3 日で平常を約 1.1 万上回る
  - 28 日: クリック 11,375・表示 49,593・CTR 22.9%・順位 4.2（2級土木 二次の 5,252 の約 2 倍）
  - 検索語（383 語）: 「技術士一次試験 解答速報」1,643（3.7 位）・「技術士一次試験 解答」821（5.5 位）・「技術士補 解答 速報」555・「技術士一次試験 速報」418・「技術士 解答速報」408。「技術士補」の言い方が上位に入る
  - 行き先（GA4 11-06〜12-03）: 12,834 セッション・1.26 PV/セッション。サイト内リンクのクリック 525（4.1%）・note のクリック 53（0.4%）・アフィリエイト 15。一次の note 教材（直前パック）の販売は試験前の 11-14〜20 に 2 件、試験後は 0 件
- **コンクリート技士**（`/exam/concrete-engineer/guide/r08-answers`・試験 11-29）
  - 山: サイト全体 11-28 1,790・11-29 6,250・11-30 672・12-01 303。翌々日にほぼ平常へ戻る（公式の正解肢は 2027-01-15 まで出ない）
  - 28 日: クリック 7,593・表示 23,209・CTR 32.7%・順位 3.5
  - 検索語（188 語）: 「コンクリート技士 解答速報」2,229（2.4 位）・「コンクリート技士 速報」459・「コンクリート 技士 解答 速報 2026」433・「コンクリート主任技士 解答速報」284（4.0 位）。主任技士の検索も技士のページが受けている
  - 行き先（GA4）: 9,302 セッション・1.30 PV/セッション。サイト内リンク 385（4.1%）・note 52（0.6%）・アフィリエイト 12。AdSense は 11-27〜12-03 で 12,004 PV・¥1,714（このページ 1 本）。技士の note 教材（択一まるごとパック）の販売は試験前後に各 1 件
- **判断**: 型は検索の山を取るのに効いた（2 本とも 3〜4 位・CTR 23〜33%・1 本で 7,600〜11,400 クリック）。一方、来訪者は答え合わせが目的で、note のクリック率は 0.4〜0.6% と低く、試験後の教材の販売にはつながっていない。山の収益は AdSense が中心（技士のページ 1 週で ¥1,714）。一次の AdSense は連携日（11-23）より前の山なのでページ別には読めない
- **次**: 試験後の導線は「結果別の次の一手」（DN-1356・12-05 反映）の効果を 4 週で読む。主任技士の検索が技士のページに来ている点は、主任技士の試験後の受け皿（DN-0872）で受けるかを型の文書で判断する

### 2026-12-12（週次・自動レビュー）

- **観測**: GSC page 11-10〜12-07（1000 行打ち切り）・page×query 11-05〜12-02・GA4 11-08〜12-05・ダイジェスト W48。P1/2/6/7 表示上限外・P3 5 件（全て一次・季節）・P4 4 件・P5 289 クエリ。W48 はクリック基線比 +295% の解答速報の山の週で、平常の基準にしない
- **上位候補と推奨**
  - P5 `/exam/pe-comprehensive-management/keywords/matrix-organization`: 「マトリックス組織」系 6 表記 計約 340 表示・0 クリック・40〜64 位 → 表記ゆれの反映を現物確認し既存ページを強化（新規ページは作らない）
  - P4 `/practice/formwork-removal-timing`: GA4 710 セッション・エンゲージ率 83%・CTA クリック率 0%（平均 0.37%）→ CTA の配置と文言を現物確認。実験化するなら 1 URL で propose
  - P5 総監キーワード 11〜41 位圏の束（safety-patrol・sl-theory・fool-proof・root-cause-analysis・risk-map-matrix ほか）→ キーワードサイクルへ 1 件に束ねて渡す
  - 他 10 件 → improvements/2026-12-12.md
- **トリアージ待ち**
  - OPP-00f0fed9d2（formwork-removal-timing の CTA 0%）→ backlog 起票候補
  - OPP-9575c98127・e80a37bab9・c1ace0a9ff・d8f57882aa・b75cf088df（一次の P3）→ 保留（季節の山明け。年明け 2 週で戻るか再確認）
  - OPP-187e7118b4・b5a3b5239c・c1422219d2・4d2e56e0e5・f2651eb949・64aee3d27f・ba3632c4e5・fed9ec38bd（EXP-011/016/049/050/051/056/063/066 期限超過）→ verdict / close。OPP-b1b17e5289（EXP-053）→ 負け案コード削除
  - P5 の候補は OPP なし → backlog 起票の要否を growth-triage で判断
- **注記**: 自動生成・人間の上書き歓迎。P1/2/6/7 の上限外（SEO 51・収益 108 件）と P8（AdSense）は未確認（`npm run growth-triage -- list`）。r08-answers 3 本の減衰は季節要因として候補から除外

### 2026-12-12（coverage・自動レビュー）

- **観測**（batch 2026-12-10・history を正）: inspected 2,293 / sitemap 2,293・indexed 1,981・ratio 86.4%（前回 12-04 の 77.4% から +9.0pt）・discovered-not-indexed 147（前回 1）・crawled-not-indexed 9（前回 29）・hygiene（404+redirect）0・other 156（前回 467）。results は 2,293 件（前回 2,198・+95）で partial なし
- **discovered 1→147 の中身**: 146 件は前回「URL が Google に認識されていません」だった既存 URL が「検出 - 未登録」へ 1 段階進んだもの（悪化ではない）。146/147 が standards（mlit 37・chugoku 21・kyushu 18・hokkaido 17・chubu 16 ほか）。新規 +95 件のうち discovered は 1 件（`/exam/civil-construction-2/guide/after-pass`）、93 件は登録済み。全件 page_fetch_state は未クロールの正常値
- **other 467→156 の中身**: 未認識 71（前回 449・大半 standards）・Google が別の正規ページを選択 85（前回 18）
- **原因バケット**
  - 権威性: 軽度に該当。discovered 6.4%（20% 以下）だが standards の未クロール群が残る
  - 技術: 問題なし。SUCCESSFUL 以外 218 件はすべて未クロール 71＋discovered 147、robots・5xx の失敗なし
  - hygiene: 404・redirect は 0。canonical 不一致が 85 件に増加（前回 18）。代表 `/exam/pe-comprehensive-management/past-exams/h21-secondary`・`/standards/hokkaido/local/10-4`・`/standards/kinki/hikkei/12-1`
- **推奨アクション**
  - discovered 147 件は静観（検出-未登録多＋fetch 正常＝権威性。内部施策では動かない）。standards の追加は量を抑え、次回に登録へ進むかを追う
  - canonical 不一致 85 件は `google_canonical` を抽出し、統合の意図どおりか確認。意図外なら backlog に起票
- **異常フラグ**: なし（ratio 86.4% ≥ 60%・前回比 +9.0pt・discovered 6.4% ≤ 20%・hygiene 0・inspected = sitemap・results 減少なし）
- **注記**: 自動生成（gsc-index-auditor の診断）・最終決定は人間。前回 batch は作業ツリーに無く git（866d45b69）から取り出して比較

### 2026-12-17（未クロール対策 11/04 の後の値・DN-0420）

- **出典**: 理由別の書き出し 11/01 と 12/01（`data/gsc/ui-urls.json` の git の版）、URL 検査 12/10
- **現行 sitemap 内の「検出・未クロール」**: 199 件 → 29 件。11/01 と同じ URL で残っているのは 25 件、新しく入ったのが 4 件。174 件（87%）が抜けた
- **/standards-data/ のクロール済み・未登録**: 446 件 → 460 件。減っていない。robots で止めた後は Google が再クロールしないので、記録が古いまま残る型と読む。別に「robots でブロック」が 0 件 → 99 件に増えた。読者向けのページではないので、0 にする作業はしない
- **判定**: sitemap 内の未クロールは「減った」で確定。どの施策が効いたかは分けられない（sitemap の整理・クロールの停止・リンク・登録リクエストを同時に入れた）。/standards-data/ は効果なし（件数は減らない）と記録する
- **読み方の注意**: 12/10 の検出・未登録 147 件は、12/03 の基準書の URL 変更で新しくなったページで、この判定の対象とは別

### 2026-12-19（週次・自動レビュー）

- **観測**: GSC page 11-17〜12-14（1000 行打ち切り）・query 同窓 5,324 行・GA4 11-20〜12-17・ダイジェスト W50（12-07〜12-13）。P1 上限内 0・P2/P6 未確認・P3 3 件（うち 2 件は r08-answers の季節）・P4 4 件・P5 4 件＋束 1・P7 2 件・P8 低単価 12 件（暫定）。週クリック 732 は基線比 -88.1% だが、基線が W48 の解答速報の山を含むため平常比ではない
- **上位候補と推奨**
  - P3 `/exam/concrete-chief-engineer`: 週クリック 27（基線 110・-75.5%）→ 解答速報の山明けか順位低下かを現物で切り分け。年明け 2 週で戻らなければ再浮上
  - P5 孤児クエリ「制約理論」「工程管理曲線」「品質証明書」: 表示 57 / 51 / 42・順位 40 / 55 / 36 → 既存記事に論点があるかを確認し、強化先を 1 束で決める（新規ページは作らない）
  - P4 `/practice/formwork-removal-timing`（継続）: GA4 28 日 705 セッション・エンゲージ率 87%・AdSense 週収益が全体最上位 → 前週の CTA 0% の現物確認が済んだかを照合。実験化するなら 1 URL で propose
  - 他 9 件 → improvements/2026-12-19.md
- **トリアージ待ち**
  - OPP-f4837710b0（concrete-chief-engineer の P3）→ 保留（年明け 2 週で再確認）
  - OPP-7bd7199455・OPP-24bfcb3676（`pe-first-stage/primary/r06-basic` の減衰と CTA 0%）→ 保留（一次の季節の山明けと同系統）
  - OPP-1fbdb51c67・f6e3934d57・850db789af（r08-answers 3 本）→ 却下（季節要因・前週裁定どおり）
  - OPP-eb8904d60b ほか（EXP-011・016・045・046・052・060・061・062・066 の期限超過）→ verdict / close。EXP-066 は baseline が無く前後比較不能
  - P5（孤児クエリ・matrix-organization・総監キーワード 11〜41 位圏の束）と P4 は OPP なし → 起票の要否を growth-triage で判断。formwork-removal-timing の OPP-00f0fed9d2 は今週のダイジェストに出ていない
- **注記**: 自動生成・人間の上書き歓迎。P1/2/6/7 の表示上限外（SEO 57・収益 198 件）と P6（全体の page×query なし）は未確認。AdSense は 500/1,447 行の暫定値で前週比なし。「安全パトロール」（表示 108・39 位）は前週の総監キーワード束に safety-patrol があり、受けるページの有無は未照合

### 2026-12-19（coverage・自動レビュー）

- **観測**（batch 2026-12-18・history を正）: inspected 2,471 / sitemap 2,471（前回 2,293・+178）・indexed 2,269・ratio 91.8%（前回 12-10 の 86.4% から +5.4pt）・discovered-not-indexed 92（前回 147）・crawled-not-indexed 28（前回 9）・hygiene（404+redirect）0・other 82（前回 156）。results は 2,471 件で partial なし
- **crawled 9→28 の中身**: 28 件のうち 22 件が前回「登録済み」からの脱落、新規 URL 4 件、継続 2 件。脱落は civil-construction-1 が 7（`textbook/demolition`・`textbook/concrete-materials`・`guide/earthwork-key-points` ほか）、pe-comprehensive-management 5、pe-construction・pe-first-stage 各 2、ほか各 1
- **新規 +178 の中身**: 登録 113・未登録 65。applied-information-engineer 63/88、fundamental-information-engineer 29/31、it-passport 12/29、administrative-scrivener 5/16、pavement 3/10。未登録は discovered 37・未認識 24・crawled 4
- **other 82 の中身**: 未認識 42（前回 71）・Google が別の正規ページを選択 40（前回 85）
- **原因バケット**
  - 権威性: 軽度に該当。discovered 3.7%（20% 以下）。未登録 202 件は standards 116（tohoku 21・hokuriku 19・kinki 19 ほか）と公開直後の新資格（IT 系・行政書士・舗装）に偏る
  - 技術: 問題なし。fetch 失敗・robots ブロック・5xx は 0。SUCCESSFUL 以外の 134 件は未クロール（未認識 42＋discovered 92）に一致
  - hygiene: 軽度に該当。404・redirect・noindex は 0。canonical 不一致 40 件はすべて自ドメイン内の別 URL で、代表 `/standards/kinki/hikkei/12-12`・`12-13`・`12-19` は `/standards/kinki/hikkei/chapters/12-xx` が正規に選ばれている
- **推奨アクション**
  - 全体は静観（ratio 改善・discovered 減少。新資格の未登録は公開直後の立ち上がりで、fetch 正常＝権威性）
  - canonical 不一致: kinki hikkei の `/hikkei/12-xx` と `/hikkei/chapters/12-xx` が二重に存在するかを現物（sitemap・ルーティング）で確認。意図外なら sitemap の掲載 URL を正規側へ揃える修正を backlog に起票
  - 登録済みから脱落した 22 件は次回 batch で戻るかを追う。2 回連続で crawled のままなら civil-construction-1 の textbook 群を個別に点検
- **異常フラグ**: なし（ratio 91.8% ≥ 60%・前回比 +5.4pt・discovered 3.7% ≤ 20%・hygiene 0・inspected = sitemap・results 減少なし）
- **注記**: 自動生成（gsc-index-auditor の診断）・最終決定は人間。前回 batch は git（3e16c34b0）から取り出して比較。canonical 不一致 40 件のうち kinki の件数と二重 URL の実在は未確認。URL ごとの検査日に 12-16 が混在

### 2026-12-26（週次・自動レビュー）

- **観測**: GSC page/query 11-24〜12-21（2,873 / 5,047 行・打ち切りなし）・GA4 11-27〜12-24・ダイジェスト W51（12-14〜12-20）。P1/P2/P3/P6 上位該当 0・P7 4 件・急落 1 件・P4 2 件・P5 4 件＋新規語・収益導線 3 件。週クリック 361 は基線比 -94% だが、基線が r08 解答速報の山を含むため平常比ではない
- **上位候補と推奨**
  - P4 `/practice/formwork-removal-timing`（3 週目）: GA4 28 日 664 セッション・エンゲージ率 85%・GSC 順位 5.8／CTR 3.2%・CTA クリック率 0% → CTA 枠の現物確認のうえ OPP-00f0fed9d2 を 1 URL の CTA 実験で propose（メタは触らない）
  - P4 `/practice/reading-civil-drawings`（266 セッション・75%）・`asphalt-pavement-control`（204・82%）→ 流入クエリと資格の紐づけを現物確認してから導線実験の要否を判断
  - P5 孤児クエリ「施工体制台帳」: 表示 117・順位 39 → 受けるページの有無を前週 4 語（安全パトロール 108・工程管理曲線 52・制約理論 48・品質証明書 39、いずれもクリック 0）と 1 回で確認。新規ページは作らない
  - 他 10 件 → improvements/2026-12-26.md
- **トリアージ待ち**
  - OPP-00f0fed9d2（formwork-removal-timing の CTA 0%）→ 実験 propose 候補
  - OPP-d9b180b989（pe-first-stage r08-answers）・OPP-56112b0fc1（concrete-chief-engineer r08-answers）→ 却下（季節要因・前週裁定と同型）
  - OPP-d4f409f073（concrete-engineer r08-answers・7054→59）→ 却下案。GA4 28 日 9,978 セッションと大きいため tail 収束を来週 1 回確認
  - OPP-d770bbc20e・OPP-913d4092d5（concrete-chief-engineer トップ・essay）→ 保留（OPP-f4837710b0 と同系・年明け 2 週で再確認）
  - OPP-9a77f81ae7・OPP-1d00e4fd6e（pe-first-stage の CTA 0%・期待効果小）→ 保留／OPP-ba3632c4e5（EXP-063 の要人手 2 件）→ defer 継続
  - P4 2 件目・P5（施工体制台帳・マトリクス組織の表記ゆれ束）は OPP なし → 起票の要否を growth-triage で判断
- **注記**: 自動生成・人間の上書き歓迎。前週窓との週次比・P5 の受けるページの有無・AdSense（P8）は未確認。流入落ち込みの主因は季節減に見えるが順位・アルゴリズム変動の現物確認は未実施

### 2026-12-26（coverage・自動レビュー）

- **観測**（batch 2026-12-24・history を正）: inspected 2,606 / sitemap 2,606（前回 2,471・+135）・indexed 2,399・ratio 92.1%（前回 12-18 の 91.8% から +0.3pt）・discovered-not-indexed 54（前回 92）・crawled-not-indexed 85（前回 28）・hygiene（404+redirect）0・other 68（前回 82。未認識 45・別 canonical 選択 23）。results 2,606 件で partial なし（12-23 の batch は partial の周回 1 回目で率に使わない）
- **crawled 28→85 の中身**: 登録済みからの脱落 78・継続 6・新規 1。前回の crawled 28 のうち 22 件は登録済みへ復帰（civil-construction-1 textbook 5 件を含む）。資格別は pe-comprehensive-management 39・civil-construction-1 16・pe-first-stage 8・pe-construction 4・topics 6。2 回連続 crawled の代表 `/exam/concrete-diagnostician/primary/exercise-03`・`/exam/pe-comprehensive-management/keywords/lgbtq`・`.../keywords/linear-regression`（総数 6）
- **新規 +135 の中身**: 登録 120（89%）。practice 96（登録 84・未認識 12）・pipe-work 19・building-construction 14・surveyor 5
- **原因バケット**
  - 権威性: 軽度に該当。discovered 2.1%（20% 以下）で前回から減少。crawled 85 は fetch 成功済みで品質評価による入れ替わり寄り。脱落 78 件の last_crawl は 12/16〜12/23 に集中
  - 技術: 問題なし。fetch 失敗・robots 拒否・5xx の確定は 0。UNSPECIFIED 99 件は未クロール（discovered 54＋未認識 45）に一致
  - hygiene: 軽度に該当。404・redirect・noindex は 0。canonical 不一致 23 件（前回 40）。代表 `/standards/kinki/hikkei/12-2`・`12-6`・`12-7` が `/hikkei/chapters/12-x` を正規と判定（kinki 8・tohoku reference 6・tohoku special 4・kyushu hikkei-common-10 4・shikoku 1）
- **推奨アクション**
  - 全体は静観（ratio 微増・discovered 減少・新規の 89% が登録済み）。crawled への入れ替わり 78 件は直近クロール直後に偏るため、次回 batch で連続 crawled になるかを追う
  - 総監の crawled 39 件は判断マトリクスの運用ルールどおり `npm run search-growth:cem-plan` で再分類し、2 回連続未登録の URL だけを動かす（一括 noindex・メタ一括変更はしない）
  - canonical 不一致: 前週から 2 週続く kinki hikkei の `/hikkei/12-xx` と `/hikkei/chapters/12-xx` の二重を現物（sitemap・ルーティング）で確認し、意図外なら sitemap 掲載 URL を正規側へ揃える修正を backlog に起票
- **異常フラグ**: なし（ratio 92.1% ≥ 60%・前回比 +0.3pt・discovered 2.1% ≤ 20%・hygiene 0・inspected = sitemap・results +5.5%）
- **注記**: 自動生成（gsc-index-auditor の診断）・最終決定は人間。前回 batch は git（df7d29b4a）から取り出して URL 単位で比較。脱落 78 件が実際の脱落か状態更新の遅れか、連続 crawled 6 件の残り 2 件・今回 crawled の textbook 7 件の URL、canonical 不一致のうち hikkei 12 件と kinki 8 件の差は未確認

### 2026-12-31（サーチコンソールの全レポートと OGP の点検）

- **観測**（画面の値・最終更新 12/28）: 登録 3,110・未登録 3,980（リダイレクト 1,529・クロール済み未登録 855・noindex 752・robots ブロック 495・404 142・canonical 代替 97・検出未登録 78・重複 31）。手動による対策・セキュリティ・HTTPS・パンくず・データセットの問題は 0
- **「robots.txt によりブロックされましたが、インデックスに登録しました」387 件**: 画面の上位 10 件はすべて `/standards-data/` の章データ。noindex のヘッダーは付いているが、11/04 に robots.txt で止めたので Google が読めず、章ページからのリンク（854 本）だけで登録される。12/17 の「0 にする作業はしない」はこの副作用を見ていなかった
- **対応**: 章データへのリンクに `rel="nofollow"` を付けた。robots.txt の Disallow はまだ外さない。外すと 301 の先の storage 側（noindex なし）が登録されうるので、先に storage の `/standards-data/` へ `X-Robots-Tag: noindex` を付ける（DN-1575）。同日に運営者の承認でルールを足し、`.md` と `.jsonld` に noindex が出ることを確かめてから Disallow を外した。本番反映の後、robots.txt の再クロール（12:55 取得）を待って、この 387 件と「robots.txt によりブロックされました」495 件（上位 10 件はすべて章データ）の「修正を検証」を開始した。404 は意図して残すものがあり合格しないので押していない
- **404**: 12/01 の書き出し 240 件のうち 151 件は転送済み。親が一意に決まる 30 本を `_redirects` に足した。残りは外部の不正な URL と、対応する記事の無い旧 URL なので 404 のままにする
- **OGP**: 公開 2,794 ページを全数確認。og:image が無いのは `/` と `/sitemap-keywords` の 2 ページ（ページ側の openGraph が root の値を置き換えていた）。直して、`check-seo-build` に `og_image_missing` を足した。画像 2,637 枚はすべて 200。既定画像の共用は 102 ページ
