# 事業計測とレビュー

判断理由の正典は [プロダクト戦略](../../../docs/strategy/01_プロダクト戦略.md)。機械設定は `config/business-direction.json`。重点資格・指標定義をスキルや別JSONへ複製しない。CLAUDE.md、管理画面、SEO、レビューが同じ設定を参照する。

## 記録の置き場

- 既存実績: note=`data/note/sales.json`、KDP=`data/kdp/royalties.json`、ココナラ=`data/coconala/{analytics,orders-snapshot,orders}.json`（閲覧は30日窓、注文・販売額は暦月）、GSC/GA4=`data/`。商品状態・価格・顧客対応の台帳は従来どおり。
- 追加計測・目標・凍結スナップショット・判断履歴: `data/business/records/`。1回1ファイル・追記専用。訂正は `supersedes` で旧ファイルを参照し、削除・上書きしない。
- 改善の状態: `data/business/experiments.json`。レビューは実験IDを参照するだけで別の実験状態台帳を作らない。
- Instagram: `data/instagram/insights/*.json`（Graph API を使わない＝2026-09-23 ユーザー決定。インサイトは取得しないので欠測のまま扱い、0 と読まない）。
- Cloudflare: `data/cloudflare/zone/*.json`（CI 日次・`cloudflare-metrics.yml`）。

## 計測

```bash
npm run fetch-business-metrics -- --commit
npm run business-review -- report
npm run business-review -- report --monthly
npm run business-review -- snapshot --monthly --commit
npm run business-review -- record --input .tmp/business-record.json --commit
npm run check-business-direction
```

Googleの取得は既存CI認証を使い、前の完了した週・月の資格別集計を取得する。ローカル認証が無い場合は既存CIスナップショットを読み、未取得は欠測として残す。GSCの確定データを待つため、終了日から4日未満の期間は取得しない（`duePeriods` が期間ごとに判定し、確定済みの週次は月次が未確定でも取得する。明示の `--monthly` が未確定なら exit 2）。既存CIへの追加ステップはワークフロー定義がmainへ届いてから定期実行される。developだけの時期は同じCLIを利用できる認証済み環境で実行する。

GA4人数は期間全体に対するAPI集計。資格別は正規URL配下の閲覧を条件とするため、複数資格を見る同一人を資格間で足さない。旧URLの期間を含む月との増減は対象範囲の変化を含み、改善効果と判定しない。演習イベントは既存1級土木ツールの範囲。GSCの資格別クリックは正規URL配下を条件とし、旧URLや一般実務ページと混ぜない。異なるタイムゾーンの厳密な購買率は計算しない。

自動集計対象外の値は、各管理画面で期間・対象・定義を確認し `data/business/records/` の JSON へ記録する（`scripts/lib/business-direction.mjs` の `saveRecord`）。`source` に取得面・確認範囲を記す。新PVと旧全体ビューは接続しない。ココナラの閲覧数は `data/coconala/analytics.json`（`/coconala-status`）の30日窓を使い、暦月へ換算しない。KDPは月次台帳の書籍別行からcatalog対象だけを集計し、共有口座総額やサイト帰属できないKENPを事業実績へ入れない。note売上・KDPの資格への帰属は商品の分類 `config/product-lineup.json` を引き（`lineupQualifier`・管理画面の資格別売上と同じ判定）、複数資格にまたがる商品・未分類・重点資格外は全体のみに含める。認証・ログイン・UI変更で取得できなければ、値を作らず次回の取得対象へ残す。

週次のnote PV・表示は `note-traffic-fetch --from YYYY-MM-DD --to YYYY-MM-DD --commit` が直接取得した `note.traffic-period`（`data/note/traffic-period/`）を自動集計する。全記事展開と期間一致を確認して保存し、全体はcomplete、記事タイトルから照合する資格別はpartial。月次との按分は行わない。

note の `notePv` / `noteImpressions` は `npm run note-traffic-fetch -- --month YYYY-MM --commit` が書く `data/note/referrers/YYYY-MM.json` の `summary` を全体値の出典にする（自己閲覧を含む・`coverage: complete`）。資格別は `articles-pv/YYYY-MM.json` の記事タイトルを公開台帳と資格名へ照合する。未帰属記事を残すため資格別はpartialとし、全体値と一致するよう按分しない。流入元の内訳（`targetMonth.sources`）は指標にせず findings に書く。月の途中に取得したファイル（`fetchedAt` が対象月末以前）は取得日までの期間・partial として扱い、月全体の値にしない。月末後でも note の確定日（翌月 2 日・JST）より前に取得したファイルは確定前の値として、月の期間のまま partial にする。note 販売の complete は、さらに `data/note/sales.json` の `months[YYYY-MM].finalized`（`note-sales-fetch` が確定日以降に検算一致したときだけ true）を要する。note が確定前の月を含む期間のスナップショットには `pendingFinalization` が付き、それに基づくレビューは provisional・次回日を確定日以降にしか記録できない（確定後に新しいスナップショットで supersedes 訂正する）。週次レビューには按分せず、月の値は `/metrics/business` の「別期間の既存計測」に出す（実装 `noteMonthFacts`）。

ココナラの暦月販売件数・販売額は、全タブ取得済みの `orders-snapshot.json` を `data/coconala/orders.json` のtalkroomIdへ突合して集計する。分析画面の閲覧数は30日ローリングのまま別期間として表示し、暦月へ換算しない。資格別の閲覧数は1級専用・RCCM出品だけを合算し、1・2級共通の出品は全体のみに含める（`coconalaViewFacts`）。購入前相談はDMスレッドの最新日しか取れず件数を復元できないため、専用記録がない期間は欠測とする。例外として、期間終了後に取得した `orders-snapshot.json` のDM一覧（運営通知を除く）の最新日がすべて期間開始より前なら、期間中の相談は0件と確定する（`coconalaInquiryFacts`）。

`measurement` の必須項目: `kind`, `qualification`（allまたは重点資格ID）, `period.startDate/endDate`, `channel`（GA4/GSC/note/KDP/coconala/operations）, `subject`, `source`, `coverage`（complete/partial/not-applicable）, `values`（指標ID→非負整数またはnull）。`not-applicable` は指標の `appliesTo` 外だけに使う。資格全体の集計は `subject: aggregate`。完全性（coverage）は記録単位なので、同じチャネル・期間で完全性の違う指標（例: operations の `netReceipts` は complete、`qualityDefects` は partial）は `subject` を指標 ID にした**指標単位の計測**に分ける（values はその指標 1 つだけ。集計では aggregate と同じく読む）。受取額 `netReceipts` は note「売上詳細」の手数料控除後売上＋ココナラ売上履歴（控除後・クローズ日計上）＋KDP ロイヤリティ確定値で記録する。特定記事・商品はそのIDを用い、合計欄へ自動加算しない。全体には重点資格外・資格未帰属を含む。指標の `appliesTo` 外は対象外として欠測の母数へ入れない。note売上の既存台帳集計は登録分であり、月次表示との一致を確認するまでは部分集計と表示する。KDPは確定月かつcatalogのLIVE全冊（対象月末までに出版した本。`kdpLiveBookIdsAsOf`）を照合できた期間だけcompleteとする。週次レビューへは按分しない。

顧客名・メール・相談本文・認証情報を含めない。`null`は欠測。0は対象を確認した実測。費用・受取・時間が揃わない状態で利益や時給を推計しない。

Instagram のリーチは日次合計＝延べ（同一ユーザーの重複を含む）であり、フォロワー数は期間末時点のストックとして読む。Cloudflare のリクエスト数は bot を含むため GA4 の代替にはせず、突合用にのみ使う。

A8 の確定額（`a8ConfirmedYen`）は `data/a8/report-log.json` の `siteSummary` の単月の行（doboku-note と note）を自動で足す（口座横断の `monthly` は使わない。月が明けてからの取得だけ complete）。`dataSource` を持つ指標（X・動画からの教材クリック、動画の視聴維持など）は `npm run metric-status` と同じ読み方（`scripts/lib/metric-status.mjs` の `evidenceOf`）で、取得元の集計窓のまま載せる。週・暦月のセルには換算せず、別期間として出る。該当の行が無いときは 0 と読まず載せない。

受取額（`netReceipts`）と費用（`costYen`）は土曜の収集の `business-records` の段が記録する。受取額は 3 つの台帳が確定した週（KDP は翌月 16 日以降）、費用は固定費の表 `config/operating-costs.json` の行から。表が空のあいだ費用は欠測のまま（0 円と書かない）。

欠測のセル（`coverage: missing`）には理由 `gap` が付く（`buildReport`）。取得元は読めたが値を確定できない＝`undetermined`、別の期間の値しか無い＝`other-period`、それ以外は指標の `supply`（`config/business-direction.json` の `metrics[].supply`。`ci`＝GitHub Actions の定期取得・`mac`＝土曜の Mac 収集・`human`＝人が記録・`none`＝取得しないと決めた）。指標を足すときは `supply` を必ず書く。管理画面の KPI ツリーは「—」の代わりにこの理由を出す。

## レビュー

週次は前の月曜〜日曜、月次は前の暦月を対象にする。`--start YYYY-MM-DD --end YYYY-MM-DD` で過去期間も表示できる。期間がまだ終了していなければ記録できない。GSCの窓は太平洋時間、レビューの期限は日本時間。

1. `report` で対象・欠測・レビュー期日・実験期日を確認し、既存ソースの鮮度と計測範囲を読む。
2. 対象期間の `snapshot` を保存する。集計値・元ファイルのhash・その時点の方針が凍結される。売上の個人情報は複製しない。同じ期間の直前のスナップショットと方針・集計・確定待ちが同じなら新しい記録は作らず、直前のファイルを返す（出力に `unchanged: true`。レビューはそのファイルを参照してよい）。
3. 重点資格ごとに実測と未確認を分け、商品説明・記事・導線の現物を照合する。
4. `review` を記録する。`qualification: all`, `cadence: weekly/monthly`, `period`, `snapshot`, `qualificationsReviewed`（重点資格ID全て）, `status: complete/provisional`, `findings`, `decision`, `nextAction`, `experimentIds`, `nextReviewDate` が必要。資格別の実測がない場合はprovisional。completeはレビュー作業の完了であり、改善効果・全指標の計測完了を意味しない。
5. 次の改善は `/nsm-experiment propose` へ渡す。対象資格、読者の課題、現物で確認した不足、変更案、評価指標、基準期間、再計測日とレビュー記録の参照を付ける。SEO は検索キーワード戦略（`npm run search-improvement`）の専用契約を使う。単発実装はbacklogへ起票し、定常運用はweeklyから直接扱う。
6. 再計測後に実験を評価し、学びを次のレビューへ返す。判定に必要なデータが足りなければ保留理由と次回日を記す。同じ周期・期間の二重レビューは拒否し、訂正は追記する。

目標は `target` 記録。対象指標・資格のcompleteな実測snapshot、目標値、方向（at-least/at-most）、適用日、見直し日、設定理由を持つ。適用期間の開始日以前の目標を表示する。後から設定した目標で過去の達成を装わない。

## どの判断をどのスキルで行うか

旧 strategy-advisor（2026-11-18 廃止・DN-1242）のルーティング。親が直接これらを呼ぶ。

| 依頼 | 手順 |
|---|---|
| 指標・目標の定義 | `config/business-direction.json`（変更は `/monthly-review` の手順で target 記録） |
| 前週・前月の振り返り・重点配分 | `/weekly-review`・`/monthly-review` → `/plan-weekly` |
| 改善の実行・効果判定 | `/nsm-experiment`。SEO は検索キーワード戦略（`/weekly-review` の `search-improvement`） |
| 販売先の計測 | `/coconala-status`（ココナラの分析の記録）、既存 note 売上取得。アクセスの欠測は手入力記録へ |
| 競合・収益構造 | `/competitor-review`、`/monetization-strategy`、`npm run competitor-position`（資格ごとの立ち位置の正本） |
| 設計の批判的評価 | `/critical-review` |

レビューの出力は、対象資格・読者の課題・現物で確認した不足・実測と出典と期間・判断・次の変更案・評価指標・次回日を示す。未確認の因果を事実にしない。重点は月次最大 3 件。外部公開・価格変更・記事編集・実験状態変更はその実行主体へ渡す。

## 月次で判断する表と出力のコマンド

| 区分 | 見る数字 | 着手・継続の判断 |
|---|---|---|
| 検索・学習計画 | 検索流入、計画完了、演習到達 | 表示だけ増えたら検索意図と冒頭を再確認する。完了後に離脱するなら移動先を点検する |
| 教材・添削 | 見本利用、販売数、資格別受取、重複、受注余力 | 案内を増やしても既刊が落ちる場合は販売先の合計で判断する。対応できないなら募集の拡大を止める |
| アプリ | 開始、完了、復習、継続、対象別の希望 | Web の条件、iOS の試作合格、ストア実績を別々に判断する。配布前に需要が確定したとしない |
| 集客経路 | 案内別の着地、学習完了、送客、確定分 | 集客数だけで投稿数を増やさず、行動につながる題材を残す |

| 読むもの | コマンド（金額の出力は `.tmp/ad-revenue/`。Git に入れない） |
|---|---|
| 重点資格の季節別の表・30/60/90日の着手項目と見送り条件（案） | `npm run report-demand-map`。前年同週と受取の見込は `-- --actuals` |
| 全商品の照合と次の改訂順 | `npm run report-lineup-gaps` |
| 表示とクリックの差・クリック0の組 | `npm run report-product-funnel -- --reconcile <商品id>` / `-- --zero-click 300` |
| 添削の1時間当たりの残額・3候補の回収件数 | `npm run report-business-scenarios`（実測は `-- --measured`） |
| SNS のリンク先と投稿の状態 | `npx tsx scripts/checks/audit-sns-landing-cta.ts` |

## 教材一覧の照合と次の試験の準備

- 月次と試験前の棚卸しで `npm run note-shelf` を実行する。表示された公開索引・マガジン取得の日時と対象数を確認。公開索引は原稿からの生成物、収録実測は取得時点の記録。更新が遅れている場合は差を確定しない。現在の掲載対象は商品台帳から導出する。
- 単品URLが一致するものを優先し、残りを掲載対象のマガジンに収録された記事IDで照合する。「個別確認」はもくじ限定・販売終了・季節掲載の可能性もある。公開部分のリンクと見本を確かめ、掲載判断を資格別企画へ反映する。一括の再掲載や自動休止には使わない。
- [収益化戦略](../../../docs/strategy/03_収益化戦略.md) と [週間計画の検査](todo-lifecycle.md) を参照。試験日と前後の週数はそれぞれの設定で管理し、未発表の次回日を前年から推測しない。集計は事業記録、比較中の施策は実験台帳、単発の残作業だけをバックログへ戻す。

## 実行と検査

管理画面の保存は127.0.0.1/localhostの同一OriginからのJSONのみ。既存台帳の任意編集・外部投稿・本番デプロイは行わない。保存はローカル追記で、スキルの終了時に対象JSONを明示してGitへコミットする。複数書込みはロックで排他する。

`check-business-direction` は設定、履歴、実行可能な集計、既存履歴の改変を検査する。CIのquality gateとpre-commitから実行。データ0件はそのまま0件と表示し、計測できたこととは呼ばない。定期実行は既存の週次PDCA（search-improvement を含む）が同じ期間キー・期日を読み、不要な二重実行を避ける。記録がなく期限を過ぎたレビューは管理画面に残る。
