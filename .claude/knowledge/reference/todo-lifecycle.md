# TODO 実行ライフサイクル契約（task → plan → claim → verify → complete）

> doboku-note 固有のライフサイクル契約。カード構文・タグ語彙の正典は [todo-standards.md](todo-standards.md)（stats47共通）。
> 出典: docs/reviews/critical/todo-ui-agent-implementation-operations_批判的レビュー.md（2026-08-18策定・抽出後に削除済み・記録はgit履歴） <!-- doc-ref:ignore -->

## 原則
- UI（admin /todo）は SSOT を持たない。表示は backlog.md・todo-claims.json・.claude/plans・dispatch-log からの導出のみ
- 状態は新台帳へ複製せず導出する。優先順 IN_PROGRESS > BLOCKED > THIS_WEEK > THIS_MONTH > PLANNED > BACKLOG
- 外部公開・課金・削除・deploy は TODO UI から実行しない。UI のアクションは、作業依頼の文のコピー（副作用なし）と、手元の台帳への限定した状態の変更（担当の登録と解除・保留・再開・優先度/期日/時期・観測）だけ。保存はこの Mac から開き、保存を有効にして起動したときに限り、CLI と同じ `transact` を通す。完了・統合・見送り・起票と git の commit・push は UI から行わない（条件と検査 → [tools/admin-app/README.md](../../../tools/admin-app/README.md)「バックログの状態を画面から変える」）
- 承認待ち・条件待ちを解くには、その案件自身の根拠が要る。再開条件に書いた別の案件が終わったことだけでは解かない（管理画面は「前提が終了した待ち」として候補に出すだけで、状態は変えない）

## 3 区分（今やる・運営者待ち・日付待ち）
台帳は 1 つのまま、見るときは 3 つに分ける。判定は `scripts/lib/backlog-lanes.mjs` だけが持ち、管理画面 `/todo` のタブと `status` が同じ結果を出す。区分のタグは足さない。

- **今やる**: 進行中、着手できるもの、確認日が来た観測待ち。未完了の枚数として見るのはここ
- **運営者待ち**: 判断待ち（🟣）と、承認・ログイン・外部作業の待ち。同じ画面で済むものはまとめて頼む
- **日付待ち**: 確認日が先の観測待ちと、開始月が先のもの。日付が来れば台帳を書き換えなくても上の 2 つへ移る。日付のないものは「日付なし」と出るので、確認日を付けるか見送りを諮る

## plan が必要な条件（どれか1つ）
複数フェーズ／外部書込み／破壊的操作／収益影響／複数の受入ゲート。単純な1ファイル修正は plan 不要。
frontmatter は taskId / type: implementation-plan / createdAt / deleteOnComplete: true の4キーのみ（状態・進捗を書かない）。
命名は DN-####-slug（dir型=00-master.md 持ち、無ければ 00-*.md で代用／file型=単一.md）。発見の唯一の実装は scripts/lib/plan-units.mjs。

## 起票（作業中に見つけたもの）
- 順番は、その場で直す・確かめる → 関連する未完了カードへ `observe` で足す → 残る不具合と期日ものだけを `npm run backlog -- file … --commit` で起票する（CLAUDE.md §12・基準は [todo-standards.md](todo-standards.md) §1-3）。報告にはカード番号を書く
- 規約の外の起票と、題名が似た未完了カードがある起票は `file` が止める。運営者の指示なら `--exception "理由"`、別の作業なら `--not-duplicate "理由"` を付ける。例外の理由は本文に残り、手書きで足したカードも `check-backlog-schema` が同じ規則で止める
- 実装が済んで数字を待つだけなら、カードを残さず `done --effect-due YYYY-MM-DD` で閉じる。判定日になると `status` と `daily` に出る
- `file` は採番・差し込み・検査・origin/develop への push を 1 コマンドで行い、作業ツリーとブランチに触れない（2026-10-07: 共有 checkout で commit したカードが別セッションのブランチへ載った）
- 最後の報告に未確認・未対応・別途などがあるのに DN-#### が無いと、Stop フック `check-capture` が 1 セッションに 1 回だけ止めて、直す・足す・起票するの順で処置を促す。要らないときは「起票不要: 理由」を書く

## 週間計画と日次監視

Claude・Codexともに最新の develop を確認し、`npm run backlog -- status` と `npm run check-weekly-execution` から始める。週次の選定前に翌週を調べるには `npm run check-weekly-execution -- --next`。この時点では翌週分が未記載なら終了コード1になる。

- 期間は週間計画の先頭見出しのISO週。通常は今週、土日は翌週版も許容する。未完了の期限と週末の残りは次の計画にも引き継ぐ。期日のある単発案件は実行タスク・手動キュー・承認待ち・期限確認の表の第1列にID、次の列に出口を書く。条件待ちは実行枠に入れない。
- 定常運用には検査に出た `revenue-calendar:` から始まる識別子を第1列に一つずつ置く。実施結果は事業記録へ。公開・価格変更・出品再開の許可とは別に扱う。
- develop の日次監視で、週のずれ・記載漏れ・期日超過・未判定の効果があれば終了コード1、入力不備は2。計画に書くことは完了を意味しない。期日超過は担当と再開条件を確認し、完了の証拠か変更理由を台帳へ残す。効果判定には review を使う。検査のためだけに期日を動かさない。

## 毎日の実行

- 入口は `npm run backlog -- daily`（読み取りだけ・判定は `scripts/lib/backlog-daily.mjs`）。緊急不具合 → 期限7日以内・超過 → 確認日が来た待ち → 期限の来た効果判定 → 通常、の順に並べ、上から2件を担当・確認先・次の行動・停止条件つきで出す。回すのは予定タスク doboku-daily の段5（`scripts/scheduled/tasks/doboku-daily.md`）。手元でも同じコマンドで回せる。
- 選ばないもの: 承認・ログイン・外部作業の待ち、確認日が先の待ち、着手月が先の件、別の作業ツリーで担当中の件、同じ日に記録した件。それらの待ちで確認日が来た件、運営者の判断が要る実験は別の欄に出る。
- 待ちには確認日を必ず付ける（`--resume "条件（確認 YYYY-MM-DD）"`）。日付がないと「確認日のない待ち」に出るだけで、自動では見直されない。確認して満たされていなければ、observe だけで済ませず wait で日付を付け直す（直さない件は3日間枠から外れ、その後また出る）。
- 終了コード0は選定の成立（対象なしを含む）、2は台帳が読めず選定が成り立たない。検査（`check-weekly-execution`・`ops-audit.yml`）は読み取りだけのまま変えない。

## 共通コマンド

- 入口は `npm run backlog -- <操作>`。最初に `status` で今日の判断と期日を確認する。全明細は `status --json`、重複確認は `search 語句`、終了後の根拠も含む照会は `show DN-####`。
- 下表の操作は `<操作> DN-#### --owner 担当名 --session セッション識別子` に引数を足す。既定は変更案の表示。確認後に `--commit` で手元に書く。Gitへの記録は別途行う。新規の `file` だけは従来の起票と同じく `--commit` で origin/develop へ直接積む。
- 進行中は同じ Git の作業ツリーを合わせて3件まで。担当とセッションが一致しない操作を拒否する。別のクローン同士では予約が共有されないため、着手前に最新の台帳を取り込む。承認・ログイン・観測・外部作業を待つ案件には、具体的な再開条件を必ず付ける。

| 操作 | 追加引数と用途 |
|---|---|
| claim | 着手する。判断待ち・条件待ち・開始月が先の案件は着手できない |
| release | `--reason 理由` で中断。同じ担当の孤立した記録だけを外すときは `--orphan` を足す |
| wait | `--wait 観測 --resume "集計がそろったとき" --reason 理由` で担当を外して保留 |
| resume | `--reason 確認根拠` で条件待ちを外す。判断待ちの優先度変更は別途行う |
| update | `--reason 理由` と `--tier 中`、`--when YYYY-MM`、`--due YYYY-MM-DD` のうち変更するもの。期日の解除は `--due none` |
| observe | `--reason 観測結果` を本文と履歴に記録 |
| merge | `--into DN-#### --reason 統合理由 --note 引き継ぐ残件 --confirm-conditions` で別の未着手カードへ移す |
| drop | 運営者が見送りを決めたときに `--reason 理由 --resume 再検討条件 --confirm-conditions`。統合と見送りの理由は10文字以上 |
| reopen | 終了済みのIDから別のIDを発行する。`--reason 再発根拠 --title 件名 --tier 中 --domain 管理 --kind 不具合 --body 本文`。最新の develop を取り込み、採番の重複を確認する |
| done / sweep | 実装は done、既に解決した案件の整理は sweep。両方とも担当登録と下記の完了確認が必要。実装後に評価する案件には `--effect-due YYYY-MM-DD` を加える |
| review | 判定日以降に `--reason 結論 --verify 計測根拠` を記録する |

直近28日の実装率の分母はその間に起票した未完了と終了済みの合計。分子はそのうち実装まで終えた件数。過去の終了履歴に起票日の欠落がある場合は集計不可とする。効果判定待ちは期間をまたいで表示する。Slackは通知、GitHubは差分と検査結果の確認に使い、作業の状態はこの台帳に集約する。

## complete（完了）
- `npm run backlog -- done DN-#### --owner 担当名 --session セッション識別子 --confirm-conditions --commit --verify "検証結果" [--prevention …]`。dry-run が既定
- done の `--commit` は手元の backlog・claims・dispatch-log を書き換えるだけで、git の commit はしない（file の `--commit` と違う）。共有 checkout では claims・dispatch-log に他セッションの未コミット分が混ざるので、HEAD の版に自分のカードの分だけを反映して `git commit -- <パス>` する（2026-10-10・混ぜて commit すると他セッションの claim を勝手に確定させる）
- `[種類:不具合]` は `--prevention` が必須: `gate:<npm script かパス>`（検査で止める）／`memory:<.claude/memory の名前>`（作業規律）／`doc:<パス>`（正典へ書く）／`none:<理由>`。dispatch-log に kind と prevention を残し、`check-dispatch-log` が欠けを止め、週次レビューが `report-defect-learning` で数える
- 削除前の検査 `doc-refs`: `docs/` の live 文書（週次スナップショット除く）がその ID を参照していたら止める。閉じると `check-project-task-refs` の dangling-id で CI が赤くなるため、参照を完了扱いへ書き換えてから閉じる
- 一括で閉じるもの: backlog カード削除・monthly/weekly 行削除・claims 解除・dispatch-log 追記（id/at/task/tier/kind/executor/outcome/plan/commit/verification/prevention）・事後検査（schema+task-plan-links+dispatch-log）
- plan は自動削除しない。受入条件を確認して終了時に整理する。事後検査で孤立した plan が見つかると台帳を復元する。
- **どれか1つでも失敗したらカードと plan を保持し、完了扱いにしない**

## dispatch-log
- 日付キーは `at`（date は禁止・check-dispatch-log が FAIL にする）。id は DN-#### 必須（2026-08-18 以前の11件のみ legacy 許容）
- outcome の語彙は dispatch-log の _schema に従う。統合先と再発元には ID を残す。旧記録の分類は推定しない。
- kind=不具合 で outcome=done のエントリは prevention（gate|memory|doc|none と ref）必須（check-dispatch-log が FAIL にする）
- 台帳外の作業を記録したくなったら、先にカードを起票してから記録する

## handoff prompt（UI 生成）
必須要素: カードID＋backlogパス／plan master／ブランチ／実行者／検証コマンド／完了コマンド／停止条件。
UI はコピーまで（実行はしない）。

## 責任分界

| 主体 | 責任 | 持たない責任 |
|---|---|---|
| ユーザー | 月・週の優先順位、重要方針、外部・課金・破壊操作の承認 | 実装手順の再記述、完了ファイルの手掃除 |
| 担当 AI（Codex / Claude Code） | claim、調査・設計、必要時の plan、実装、検証、残件抽出、完了処理 | 未承認の外部変更、仕様の独断変更、進捗台帳の二重作成 |
| Admin UI | 可視化、選択、限定状態遷移、handoff prompt生成 | 独自DB、任意shell、公開操作 |
| 共通CLI | Markdownの整合した更新、排他、検査、完了transaction | 優先順位や事業判断 |

## 不変条件
- UI・CLI・Agent は同じ parser（backlog-lib.mjs）と状態導出（todo.ts deriveStatus）・plan 発見（plan-units.mjs）を使い、同じルールを再実装しない

## 実装の所在
scripts/todo-{add,claim,release,complete}.mjs／scripts/lib/git-direct-commit.mjs／scripts/reports/report-defect-learning.mjs／scripts/lib/backlog-intake.mjs（起票の入口）／scripts/lib/agent-hooks.mjs（check-capture）／scripts/lib/todo-lifecycle.mjs／scripts/lib/plan-units.mjs／
scripts/checks/check-task-plan-links.mjs／scripts/checks/check-dispatch-log.mjs／tools/admin-app/src/lib/todo.ts
