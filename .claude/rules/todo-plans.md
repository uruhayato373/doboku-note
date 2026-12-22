---
paths:
  - ".claude/todo/**"
  - ".claude/plans/**"
  - "docs/handoffs/**"
  - "docs/reviews/**"
---

# タスク台帳・実装プラン・handoff を扱うときの規約

## `.claude/todo/`（CLAUDE.md §8）

- 変更は `npm run backlog -- status` で状況を取り直し、[実行契約](../knowledge/reference/todo-lifecycle.md) のコマンドで行う。着手・解除・終了は同じ担当とセッションを指定する。条件待ちを自動着手しない。
- backlog がマスタ・ID は `DN-####`。起票は不具合と期日ものだけ（todo-standards.md §1-3・検査が止める）で、`npm run backlog -- file`（採番・検査・origin/develop への push まで。手で書くときは `node scripts/ops/backlog-edit.mjs --next-id` を `git fetch` の後に）。backlog の全ブランチの履歴から最大＋1 を出すので、完了して消えたカードの番号も使い回さない。**やる月はカードの `[時期:]`** で決め、年間（管理画面 年間ロードマップ）と月間（`[時期:]` が今月を含むカード）はそこから導出する。`monthly.md` は成果目標だけ、`annual.md` は方針の文章だけ。週初に今月のカードから weekly へ pull（`/plan-weekly`・`todo-planner`）。閲覧は admin 計画
- **backlog に置くのは単発で完了がある未着手タスクだけ** — チャネル状態の複製・反復する運用サイクル・コンテンツ制作企画は置かない。行き先は [todo-standards.md](../knowledge/reference/todo-standards.md) §1-2
- **カードに触れたら完了 prose を足さず残作業へ再スコープ**（部分完了は TRIM、タイトルが残作業と乖離したら旧削除＋新 ID で RESEED。確認不要・基準は todo-standards.md「5. 残す条件と削除条件」）してから commit する
- 週次レビューの申し送りは backlog へ `DN-####` 起票まで完了とする。定期作業は置かない。`[検証:]` に surfacer を書かない
- ゲート: `npm run check-backlog-schema`（カードの書式・ID の必須/重複・🔴/🟡 の `[時期:]` 必須・完了 prose の混入。pre-commit `--staged`）、`npm run check-backlog-health`（候補 surfacer・常に exit 0）、`npm run check-task-plan-links`（plan↔backlog の結線）、`npm run check-project-task-refs`（docs/ の backlog ID 参照切れ）、`npm run check-dispatch-log`（完了記録。不具合の done は再発防止必須）
- 実行ライフサイクルの契約 → [todo-lifecycle.md](../knowledge/reference/todo-lifecycle.md)。台帳の構造監査は `backlog-curator`（`/backlog-sweep --audit`）
- **GitHub Issue は使わない**（唯一の例外＝`automation-failure` ラベル＝自動化の失敗・沈黙の記録。起票は `scripts/reports/report-automation-failure.mjs`、復旧時は起票元 workflow の成功で `--resolve` が自動クローズ。配線の無い channel だけ人が閉じる）

## `.claude/plans/`

- 一案件だけの実装契約。**完了後に削除する**（SessionStart の `scripts/checks/check-plan-staleness.mjs` が古さを警告）。通常は担当 AI が設計から実装・検証・抽出まで完結し、必要なときだけ引き継ぐ → [implementation-handoff.md](../knowledge/reference/implementation-handoff.md)

## handoff・review（`docs/handoffs/` `docs/reviews/`）

- セッション引き継ぎは `docs/handoffs/YYYY-MM-DD-{context}.md`。**handoff は「タスク→backlog・手順→reference・知見→memory へ抽出→本体は削除（記録は git 履歴）」**（残作業があっても KEEP しない・`handoffs/` は溜めない）。真実源 → [information-architecture.md](../knowledge/reference/information-architecture.md)「handoff のライフサイクル」
- **鉄則＝外部実体（PR merged・published:true・deploy・ファイル実在）を検証してから削除、未確認なら削除しない**
- 棚卸しは `npm run check-doc-lifecycle`（機械 surfacer）→ `/doc-declutter`（`doc-curator` が KEEP/TRIM/DELETE/CONSOLIDATE を判定→削除/trim/参照更新/memory 同期まで適用）。週次 `/weekly-review` の Agent H が候補を列挙する（surface のみ）
- point-in-time 記録なので `check-doc-refs` の検査対象外（当時のパスを残してよい）。日付は JST で書く（`npm run check-jst-date`）
