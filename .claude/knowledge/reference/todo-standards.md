# TODO 管理標準 (v3-unified — doboku-note と共通のカード構文・語彙の正典)

`.claude/todo/` の層構成・カード構文・タグ語彙の**単一ソース (SSOT)**。
**この規約は doboku-note と stats47 で共通** (同文コピーを doboku-note
`.claude/knowledge/reference/todo-standards.md` に置く。改訂は両リポへ同じ差分を当てる)。
パーサの単一実装は stats47 = `scripts/lib/backlog-lib.cjs` /
doboku-note = `scripts/lib/backlog-lib.mjs` (admin・CI・検査はすべてこれを使う。別実装を作らない)。

> 背景 (2026-08-18 統一): stats47 は `### [ID]` + `- **status**:` フィールド行、doboku-note は
> tier 見出し + タグ行と、カード構文が完全に別物だった。同じ人間が両方を運用するのに
> 「種類」「実行」の軸が片方にしか無く、管理画面も別設計だった。doboku の v3 スキーマ
> (tier×種類×実行の直交軸・タグ行の機械契約) を共通形とし、stats47 拡張 3 点を両 lib に入れた。
>
> **[実行:] 軸の廃止 (2026-08-26・両リポ)**: 「誰が完了まで持てるか」を起票時にタグへ凍結すると
> 実態とずれて陳腐化する一方、選定側のモデルが本文を読めば同じ判断を再導出できるため軸ごと削除した。
> 以後 `[実行:]` を書くと unknown-key として検査が error にする。ユーザーの手・対話・別環境が
> 要ることは**本文に書く**。

---

## 1. 層モデル (ファイル構成)

| 層 | ファイル | 役割 | ある repo |
|---|---|---|---|
| **バックログ (マスタ)** | `backlog.md` | 優先度・時期を問わず未完了タスクの全量。**唯一の起票先** | 両方 |
| 週間 | `weekly.md` | 今週実行する分 (今月のカードから選ぶ ID 表＋定常運用・手動キュー) | 両方 |
| 月間 | `monthly.md` | doboku: **今月の成果目標だけ**。今月のタスクは `[時期:]` が今月を含むカード (導出・表を書かない) | 両方 |
| 年間 | `annual.md` | doboku: **年間の方針の文章だけ** (注力しない・四半期定例)。年間の重点は `[時期:]` のカードで、管理画面 計画 ＞ 年間ロードマップ が描く | doboku のみ |
| 改善 | `improvements.md` | **stats47 固有層**。effect 判定つき施策の 6 列テーブル (ID/タイトル/Status/Due/Owner/Metric)。カード構文の対象外で、improvement-triage の排他 write + effect-verdict エンジンが判定を書く | stats47 のみ |

doboku-note のフロー (2026-09-26〜) は `backlog の [時期:] → 年間ロードマップ・月間 (導出) → weekly (週ごとに選ぶ)`。月初の pull はカードの `[時期:]` を付ける・直すこと。週次計画はカードの ID を参照し、
本文・status を複製しない。**完了 = カード (行) の削除** — 記録は git 履歴が持つ。
完了サマリ・経緯 prose をバックログに書かない。

## 1-2. backlog の守備範囲 (doboku-note・2026-08-27)

backlog が持つのは**単発で完了がある未着手タスク**だけ = 不具合 / 改善 / 意思決定 / 計測（期日つき判断）。
次の 3 つは backlog に**置かない**（stats47 への同文コピーは次回 stats47 作業時に当てる）:

| 置かないもの | 行き先（真実源） | backlog カードに書いてよいこと |
|---|---|---|
| **チャネル状態の複製**（公開/下書き/予約/残数） | note=frontmatter `noteStatus`・`src/lib/note-magazines.ts` / IG=`posted.json`・`status.json` / Kindle=`config/products.json` の書籍の行 / ココナラ=`src/lib/coconala-services.ts` / X=`content/sns/x/draft/*/status.json` | SSOT への参照と完了条件だけ。件数・日付・状態値を本文へ写さない（写した瞬間から腐る。実例: 2026-08-27 の DN-0031＝SSOT は listed なのにカードは審査待ちを配り続けた） |
| **反復する運用サイクル**（配信・投入・予約・drift 消化・残数を機械が数えられるバーンダウン） | weekly の「定常運用」節が surfacer（`check-note-republish` / `x-queue-surfacer` / `verify-ig-status` / `check-*-due` / `quality-census` 等）から直接 pull する。backlog を介さない | （カード化しない。§4 ルール1「反復＝backlog に置かない合図」の適用拡大） |
| **コンテンツ制作企画**（いつか作る商品・記事群） | 企画SSOT: note=各試験 `content/note/{試験}/noteコンテンツ計画.md` / Kindle=`content/kindle/strategy.md` / ココナラ=`content/note/1級・2級土木/ココナラ展開キット.md` / サイト記事のシリーズ=`config/content-series.json`（目次・計画・根拠。状態は記事の実体から出す・管理画面 サイト＞シリーズ企画・`npm run check-content-series`。2026-10-13） | シリーズにならない単発のサイト記事は backlog に置いてよい。シリーズの記事一覧をカードへ写さず、カードの本文にシリーズの id を書いてつなぐ。これ以外の企画SSOTを発明しない |

### 1-3. 起票の入口を絞る（doboku-note・2026-11-23 運営者決定・台帳を 100 件前後へ減らすあいだ）

台帳は 3 週間で 167 件から 289 件に増え、閉じる数より起票が多かった。2027-01-31 までの片付けの期間は、起票を次の 2 種類に限る。

| 起票する | 起票しない（行き先） |
|---|---|
| **不具合**: 約束・仕様に対して現状が壊れている（検査の赤・本番の誤り・数字の食い違い） | **改善の案**（あると良い・試してみたい）: 起票せず、月次レビュー（`/monthly-review`）の「改善の候補」に書き、採否をまとめて決める。週次の計測の機会（`growth-triage`）は `defer`（理由「月次で採否」）で処分する |
| **期日もの**: 試験日・判定日・公開日など、日付を過ぎると価値が落ちる | **画面の点検の不合格が同じ原因で複数ページに出たもの**: 部品ごとに 1 枚にまとめる（ページごとに起票しない） |

- 判断に迷ったら起票しない側に倒す。壊れていることを現物で示せないものは、不具合として起票しない。
- 検査やスキルが自動で積むカード（`site-visual-review`・`standards-visual-review`・`growth-triage` など）にも同じ基準を当てる。
- 片付けの計画と進み具合は、運営者との合意（2026-11-23）に沿って週次の計画（`weekly.md`）に書く。期間が終わったら、この節を残すか戻すかを月次レビューで決める。

## 2. カード構文

```markdown
## 🔴 高 — 重要度が高い

### [FEAT-EXAMPLE-01] タスク名
タグ: [収益化] [種類:不具合] [検証:npm test] [起票:2026-08-01] [期日:2026-08-31]

本文 (次・完了条件・禁止など自由記述)。
```

- `## 🔴/🟡/🟢/🟣 …` = tier セクション。**セクション外の `###` はカードにならない**
  (orphan として検査が error にする)
- `### [ID] タスク名` = カード。`[ID]` は **両リポで必須**。形式は共通 `^[A-Z0-9]+(-[A-Z0-9]+)+$` で、
  stats47 は backlog-loop の ledger / verify が ID で結線するため、doboku-note は
  **monthly/weekly が本文を複製せず ID で参照し、`docs/` から実行タスクを指すため**
  (2026-08-18 に全 91 枚へ `DN-####` を付番して必須化。`DOBOKU_ID_PATTERN` = `^DN-\d{4}$`)。
  一度付けた番号は再利用しない (削除しても欠番のままにする)。欠落・形式違反・重複は
  `check-backlog-schema` が error にする
- 見出し直下の `タグ:` 行が機械契約。本文が始まる前の 1 行だけ読まれる
- コードフェンス内の `##`/`###`/`タグ:` は本文として扱われる (構造に化けない)

## 2-2. monthly は成果目標だけ・weekly は ID 参照ビュー (doboku-note・2026-09-26 改訂)

`monthly.md` は **`## 今月の成果目標`（3 つまで）だけ**を持ち、タスク表を置かない（`check-backlog-schema` の `monthly-table` が止める）。今月のタスクは `[時期:]` が今月を含むカードで、管理画面 計画 ＞ 月間 がバックログと同じ表で出す。件数は絞らない。終わらなかったカードは翌月へ回す（月初に `npm run roll-backlog-when -- --write` が `[時期:]` の終わりを今月へ延ばす。開始は残すので持ち越しの長さが見える。2026-09-26 のユーザー方針）。週間は重要度と `[期日:]` の近いものから選ぶ。
`weekly.md` は**タスク本文・状態・完了経緯を複製しない**。backlog の ID を選ぶ表だけを持つ（表の ID はバックログに実在すること＝`weekly-ref`）。

```markdown
## 実行タスク

| ID | 今週の出口 | 担当 |
|---|---|---|
| DN-0001 | 本番反映と目視確認まで | 当方 |
```

- weekly: 実行タスク 3〜5 件、手動キューを含めても 8 件を超えない
- 状態・詳細手順・検証コマンドは backlog 本文を参照する（**チャネル状態は例外** — backlog 本文にも
  複製せず、§1-2 の表のチャネル SSOT を直接見る）
- weekly は「実行タスク表（backlog ID 参照）」＋「**定常運用**節」の 2 部構成。定常運用節は
  surfacer 出力から今週分を選び、書くのは surfacer 名と今週の出口だけ（backlog ID を持たない。
  実績ログ・経緯 prose を書かない — 完了の記録は週次レビューと git 履歴）
- 完了項目は weekly に残さず、週次レビューと git 履歴へ任せる
- 「今週やらないこと」は戦略上重要な除外だけ最大 3 件
- 管理画面は weekly の ID を backlog 索引と join し、タイトル・tier・種類・担当・期日を表示する。参照切れ ID は赤く出す（コミット時は `weekly-ref` が止める）
- `docs/` から実行タスクを指すときも同じ `DN-####` を使う
  (真実源 → [information-architecture.md](./information-architecture.md)「docs/ と .claude/todo の関係」)

## 3. タグ語彙 (両リポ共通)

| 軸 | 語彙 | 意味 |
|---|---|---|
| **tier** (見出し) | 🔴 高 / 🟡 中 / 🟢 低 / 🟣 判断待ち | 重要度のみ。**いつやるかは `[時期:]` だけが持つ**（doboku: 🔴・🟡 は `[時期:]` 必須、`[期日:]` があれば期日の月を `[時期:]` に含める＝`check-backlog-schema` の when-missing・when-due。2026-09-26 に見出しの「来月中」と `[時期:]` が食い違い、時期の無い 28 枚が月間に出ていなかった）。**🟣 は「やるかどうかの意思決定が未了」であって、ユーザー作業待ちの置き場ではない** (待ち先が人であることは本文に書く) |
| **カテゴリ** (先頭の裸 token) | コンテンツ品質 / UI・UX / 収益化 / エージェント・SSOT / SNS・マーケ / インフラ・計測 | ドメイン |
| **`[種類:X]`** | 不具合 / 改善 / 意思決定 / 制作 / 定期 | tier・カテゴリと直交する軸。決定規則は §4 |
| `[検証:cmd]` | 任意 | 完了を判定できる決定的コマンド (自動処理の gate 第一候補) |
| `[起票:YYYY-MM-DD]` | 任意 | 鮮度測定 |
| `[期日:YYYY-MM-DD]` | 任意 | 期限。超過は admin がバッジで出す |
| `[時期:YYYY-MM]` / `[時期:YYYY-MM..YYYY-MM]` | 🔴・🟡 は必須（`[期日:]` があれば期日の月を含める）。🟢・🟣 は任意 | やる月。いつやるかの唯一の正本（見出しは重要度）。年間ロードマップ（管理画面 計画 ＞ 年間ロードマップ）と「今月のカード」はこの値だけで決まる（重点の別台帳を持たない）。形式は `check-backlog-schema`、過ぎたまま残るカードは `check-backlog-health` S15（`npm run roll-backlog-when` で翌月へ回す）。doboku-note だけの拡張 |
| `[領域:X]` | doboku-note は必須 | 事業の領域（戦略 / 計画 / 商品 / アフィリエイト / サイト / SNS / 教材 / 管理）。語彙の正本は `config/domains.json`。サイドバー・スケジュールと同じ領域で束ねる。doboku-note だけの拡張（stats47 共通スキーマには無い） |
| `[Codex候補]` | flag | バルク処理向き |
| `[待ち:]` と `[再開:]` | 対で指定 | 承認・ログイン・観測・外部作業のいずれかと再開条件。自動選定と進行中から外す（doboku-note） |
| `[進行中]` | flag | 作業中 (人または別 run)。**自動処理はこのカードに触らない**（付け外しは doboku-note では `npm run backlog -- claim` と `release`。契約→[todo-lifecycle.md](todo-lifecycle.md)） |

- 未知のタグキー・語彙外の値は検査が error にする (パースは寛容・リントは厳格)。廃止済み
  `[実行:]` も unknown-key として error になる (再導入ラチェット)。
- タグ無し / `[種類:]` 無しのカード = **分類待ち**。検査がファイル単位の集計 warning で
  surface し、curator (stats47 = `todo-curator` / doboku = `backlog-curator`) が漸次付与する。
  起票時に迷ったら tier は 🟡 に置き、タグは後から足してよい (起票の摩擦を上げない)。

## 4. 種類の決定規則 (上から順に、最初に当たったものを採る)

1. 期日で反復発火するか (毎週・毎月・四半期) → `定期`。**これが付いたら backlog に置くべきでない合図**
   (backlog は「いつかやる」のマスタ。反復は monthly/weekly か定期 checker の担当)
2. 成果物が「決めたこと」そのもので、決まるまで着手できないか → `意思決定`。**このとき tier は 🟣**
3. 約束・仕様に対して現状が壊れている／欠けているか → `不具合`
4. 新しい成果物 (記事・図・書籍・投稿・商品) が増えるか → `制作`
5. それ以外 (動いているものをより良くする) → `改善`

通常は **緊急の不具合 → 期限超過・7日以内（期日順）→ 収益への寄与を工数で割った順** に選ぶ。判断待ち・進行中・条件待ち・開始前は除外する。高優先の不具合が最初の枠。評価が同じなら不具合、tier、期日、起票日、IDの順。担当上限に達したら選定を止める。

- `npm run backlog -- status` の先頭5件と `npm run backlog-sweep-pick -- --json --limit 10` の `run[].priority` は同じ選定処理を使う。週次選定や作業完了後に取り直す。
- 評価は（収益への近さ1〜5 ＋ 関連商品に販売記録があれば1 ＋ 不具合なら1）÷ 残り工数。1は内部運用、2は間接効果、3は販売支援・計測、4は具体的な導線、5は購入障害・販売継続など。工数1は単発調査、2は変更と検証、4は広い調査や制作。相対評価であり金額・実働時間の予測には使えない。
- 実行月と前2暦月の販売台帳で、商品IDか販売先IDがカードの題名または本文先頭の `対象商品: 商品ID 別の商品ID` 行（優先見積があればその直後）に独立した語として一致する場合を照合。起点や比較例にある別商品は使わない。計測済みまたは部分取得の正の販売記録だけを使い、複数回・複数商品でも加点は1回。欠測から販売ゼロを推定しない。
- 通常は題名・領域・種類・カテゴリから仮置きする。実際の範囲や需要の証拠が違うときだけ、タグ行の後の本文先頭に `優先見積: 収益4 工数2 既刊の見本と購入先を照合` の形式で理由も書く。点数・順位は転記しない。再スコープ時に見積も見直す。
- 評価は見積であり、期待できる収益の額でも、実行の承認でもない。売上との因果は確かめていない。実際の工数と先送りの件数は導入の 4 週後に見直す（DN-1454）。
- 順位は確認の順。担当登録前に現物、ログイン、観測期間、別タスクへの依存と承認を確認する。実施できなければ再開条件を付けて待ちに移す。公開・価格変更・契約変更を自動化しない。

## 5. 残す条件と削除条件

- 完了、撤退、superseded は**カードごと削除**する。履歴は git、効果の詳細は improvement log を参照。
- レビュー由来のカードには「次または実行順」「停止条件または禁止事項」「完了条件」を本文に付ける。
  恒久知識は rules・strategy・コード近傍 README へ移し、経緯を複製しない。
- 期日を 14 日超過し、次アクション・担当・再開条件のいずれかが無いカードは削除する。
- 🟢 の trigger 待ちは trigger を本文に明記する。単なる「いつかやる」は残さない。
- 同じ成果を指す親子タスクは、受入条件を持つ親へ統合する。
- タイトルが残作業と乖離したら（緊急枠組みの消滅・実行者の変化・スコープ縮小で当初の粒度が
  実態に合わなくなったら）、本文を削るだけ（TRIM）では直らない。旧カードを削除し、
  残作業をそのまま言い表す新タイトル・新 tier で**新しい ID として再起票する**（RESEED）。
  旧 ID は欠番のまま再利用しない（ID 再利用禁止と同じ規律・§2）。適用は完了・達成の確認と
  同様に外部実体（コミット・ライブ状態・ファイル実在）で裏取りできた場合のみ行う
  （doboku-note は新規分を file で起票し、旧カードの残件を merge で移す）。
- (stats47) 改善施策は `effect/pending` の期限まで improvements.md に保持し、判定後は詳細ログへ
  結果を残して行削除する。指標候補は一次統計・都道府県粒度・非重複を確認できたものだけ残す。

## 6. stats47 の担当 (排他 write)

| 対象 | 書き手 |
|---|---|
| `backlog.md` の起票・タグ付与・整形 | `todo-curator` (行削除はしない) |
| `backlog.md` の**行削除** | `backlog-loop` (CI)。gate 証拠が ledger に要る → stats47 側 rules `backlog-loop` |
| `improvements.md` | `improvement-triage` (排他) |
| `monthly.md` | `/monthly-plan` skill (Write 上書き) |
| `weekly.md` | `/plan-weekly` skill（todo-planner・Write 上書き） |

閲覧は管理画面 `npm run admin` → http://127.0.0.1:3021/todo（全件の着手順・終了後の追跡・絞り込み。既定は閲覧のみで、
状態の変更を手元の台帳へ保存できる条件は tools/admin-app/README.md「バックログの状態を画面から変える」）。検査は `npm run check-backlog-schema`（機械読取契約）と `npm run check-backlog-health`（台帳の健全性）。

## 7. 書き込み先の判断 (stats47)

- 単発のバグ修正・機能改修で PR が閉じるものは GitHub Issue (`bug` / `enhancement`) を優先する。
- セッション中に出た未完了タスクは `backlog.md` へカードとして直接起票する (一時ハンドオフ文書・
  受信箱ファイルは作らない。旧 `01_未整理タスク.md` は 2026-08-18 に backlog へ統合)。
- 本番デプロイ、R2 write、外部サービス変更は、カードに書かれていても別途ユーザー承認を得る。

## 8. Obsidian での一元編集

メイン vault `C:\Users\m004195\obsidian` の `projects/` に junction (Windows) / symlink (macOS) で
両リポの `.claude/todo/` を見せる (コピー・ミラーではないのでドリフトしない — vault 側 todo ミラーを
2026-07-27 に廃止した判断と両立する)。junction は vault の `.gitignore` 対象で、マシンごとに
vault の `scripts/todo/setup-todo-links.mjs` で張る。SSOT は常に各リポ側。

## 関連

- パーサ: `scripts/lib/backlog-lib.cjs` (+ `__tests__/backlog-lib.test.cjs`)
- 自動処理 (行削除・gate): stats47 側 rules `backlog-loop`
- 文書ガバナンス (検査コード DG050/055-059): stats47 側 rules `docs-vs-issues` /
  `scripts/lib/check-docs-governance.cjs`
- 管理画面: `apps/admin/app/todo/page.tsx` (アダプタ `apps/admin/lib/server/todo.ts`)
- doboku-note 側: `scripts/lib/backlog-lib.mjs` / `tools/admin-app/src/lib/todo.ts` /
  agent `todo-planner`・`backlog-curator` / skill `/backlog-sweep`
- doboku-note のライフサイクル契約 (task→plan→claim→verify→complete): [todo-lifecycle.md](todo-lifecycle.md)。
  CLI は `npm run backlog -- <操作>`（操作は実行契約を参照。不具合の完了は `--prevention` 必須)、検査は
  `npm run check-task-plan-links` / `npm run check-dispatch-log`
