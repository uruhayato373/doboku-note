# Phase 3〜4 と出力フォーマット（レポート本文の全節）

`SKILL.md` の Phase 3（保存）・3.5（バックログの関門）・4（申し送りの振り分け）と、レポート本文の節ごとの雛形を書くときに読む。

### Phase 3: 出力（md ファイル保存）

下の「出力フォーマット」に従い、すべてのセクションを 1 本の markdown としてまとめ、**`docs/reviews/weekly/YYYY-Www-review.md`** に保存する（`writeMdxFile` 経由は不要、通常の md なので Write でよい）。

ファイル先頭は H1 + 作成日 + 対象期間（既存 `2026-W21-review.md` と同形式）:

```markdown
# 週次レビュー YYYY-Www

作成日: YYYY-MM-DD
対象期間: YYYY-MM-DD 〜 YYYY-MM-DD

---

（以降、下記「出力フォーマット」のセクション 1〜N を順に埋め込む）
```

**重要**:
- 保存先は `docs/reviews/weekly/`（zone A = docs/。`.claude/state/*.md` は新規作成禁止）
- 既存の同名ファイルがあれば上書きせず内容を統合してから Write する
- 前週レビューへの相対リンク `[YYYY-W(N-1)-review.md](./YYYY-W(N-1)-review.md)` を冒頭に入れると追跡しやすい
- GitHub Issue は作成しない（CLAUDE.md §8 準拠）

### Phase 3.5: バックログの関門（必須・運営者に諮る）

`npm run backlog-gate -- --weekly` で対象を出し、次の項目を点検する。結果は「## バックログの関門」節に書く（管理画面 戦略 ＞ レビューの手順チェックリストがこの節で実施を確かめる）。

1. `npm run backlog -- status --json` で今日判断できる案件だけを、根拠・選択肢・推薦理由とともに運営者に諮る。保留は wait、条件確認後は resume、時期変更は update、見送りは drop を使う。実装・整理・統合・見送り・再発の28日集計を分け、効果判定期日を迎えたものは実測と結論を review で記録する。欠測は0としない。操作は [実行契約](../../../knowledge/reference/todo-lifecycle.md) に従う。
2. **期日切れ**は実体を確かめて完了処理か延期理由を記録する。今日から7日間の期日と直近7日間の起票をIDで照合する。週をまたぐ案件は次週に申し送り、実行・手動・承認待ちを区別する。件数は台帳から取り直し、承認済みの判断を再び求めない。
3. **直近 7 日の起票**の重要度と `[時期:]` が妥当かを確かめ、ずれていれば直す。
4. **開いてから 7 日を超えた automation-failure Issue**（`gh issue list --label automation-failure --state open --json number,title,createdAt`）は、その場で原因を直すか、`[種類:不具合]` のカードにして Issue 本文にカード番号を書く。Issue は復旧で自動クローズするが、原因が直らない限り開いたままで、backlog の選定（不具合優先）に乗らない（2026-09-27 時点で #478 workflow-health ほか 4 件が滞留）。

### Phase 4: 申し送りの振り分け → 週次計画の自動生成

**1. 申し送りの振り分け（必須）**: `.claude/todo/weekly.md` を書く `/plan-weekly` はレビューを読まないので、申し送りはレビューに書いただけでは台帳へ届かない（W37 で 5 件が行き場を失った・DN-0230）。「来週への申し送り」の**各項目の末尾に振り分け先を書く**。先は次の 4 つのどれか。

| 振り分け先 | 書式 | 使うとき |
|---|---|---|
| backlog 起票 | `→ 振り分け: DN-0301` | 単発で完了がある作業。**先に backlog へ起票してから ID を書く**（既存カードならその ID） |
| weekly 定常運用 | `→ 振り分け: 定常` | 反復する運用（drift 消化・転記など）。backlog には置かない（todo-standards §1-2） |
| Issue | `→ 振り分け: #485` | open の `automation-failure` Issue で追う障害 |
| 実験 | `→ 振り分け: EXP-007` | experiments.json の実験の裁定・再計測 |

pre-commit の `scripts/checks/check-handoff-extraction.mjs` が 2026-W39 以降のレビューで次を検査する。各項目に振り分け先があるか。DN-ID が backlog（または dispatch-log の完了記録）にあるか。EXP-ID が experiments.json にあるか。旧週のレビューと計画を削除するときも、削除される申し送りの各項目に上記の居場所があるか、新しい週次ファイルへ同じ文面で転記されているかを見る。無ければ commit を止める。

**2. 週間計画**: 振り分け後、**続けて `/plan-weekly` を実行**して翌週の `.claude/todo/weekly.md` を書き直す（週間計画の正本はこの 1 ファイル。候補は `[時期:]` が今月を含むカードで、申し送りで起票・振り分けた DN もここへ入る）。（重い戦略版の `/weekly-plan` は 2026-11-01 に退役した。）

## 出力フォーマット（md 本文）

ファイル名は `docs/reviews/weekly/YYYY-Www-review.md`。先頭に H1 `# 週次レビュー YYYY-Www` と作成日・対象期間を置き、以降に下記セクションを順に並べる。

> **分量バジェット**（真実源: [docs-markdown-style.md](../../../knowledge/reference/docs-markdown-style.md)「長さの既定」）:
> **サマリーは成果・要注意・数値の要点だけ**を数行で。**各セクションは判断に使う点だけ**を載せる。
> **表は判断に要る行＋「他 N 件」**。エージェントの出力をそのまま貼らず、要点に落として書く。
> 該当ゼロのセクションは「なし」の 1 行で閉じる（空の見出しを並べない）。
> **検出と表示は別**: 違反・ドリフト・候補は全件把握したうえで、載せきれない分は件数と参照先（JSON パス等）を必ず書く。黙って落とさない。

```markdown
## サマリー
- 計画タスク達成率: N/M（N%）
- 主な成果: ...

## 計画 vs 実績

| タスク | 分類 | 状態 | メモ |
|---|---|---|---|

## 成果ハイライト
1. ...

## 開発活動
- コミット数: N
- 主な変更: ...

## コンテンツ実績

| カテゴリ | 今週 | 先週 | 増減 |
|---|---|---|---|

## NSM（オーガニック検索流入）

<!-- Agent C の metrics-reader.mjs 出力をここに埋め込む。
     GA4 週次（Organic Search users ★NSM、全体 users/sessions、チャネル別）と
     GSC 週次（clicks/impressions/CTR/平均順位、トップクエリ）の前週比較表。 -->

### NSM トレンドの洞察
- Organic Search users の増減: ...（コンテンツ追加・SEO 改善・試験シーズン影響などの要因）
- 注目クエリ: 順位上位だが CTR が低い → title/description 改善候補

## Google検索の順位と流入

<!-- 下書き（weekly-review:draft）の同じ節をそのまま写す。先頭の「判定 search-YYYY-MM-DD」を残す（完了検査がこの確定日の時点を履歴から作り直して照合する）。
     全体・速報以外・PC・スマホの 7 日対前 7 日、検索元別の訪問とその後の行動、注意、案件。正常な週は表と「注意 0 件・案件 0 件」だけでよい。 -->
- 開いている案件: 1 件ずつ `npm run record-search-decision` で実測・仮説・未確認・担当・次の行動・再判定日・DN か理由を記録してから、下書きの節を作り直して写す
- 案件が無く全体か速報以外の注意があるとき: `- 注意の行き先: DN-#### ／ EXP-### ／ 定常 ／ 理由` を 1 行書く
- 判定できない（日別の欠け）週は、`npm run fetch-search-daily` で補ってから書く。欠けたまま正常と書かない

## 計測ダイジェスト

<!-- Agent G の `npm run growth-digest -- --print` の出力をそのまま貼る（先頭のマーカーを残す）。 -->

## 計測→改善トリアージ

<!-- Phase 2.5 の結果。| OPP | 区分 | 処分 | 行き先（DN/EXP）・理由 | の表。未処分 0 件で終える。 -->

## 実験の進捗

<!-- Agent C が data/business/experiments.json から running/measuring/今週 close を自動生成。
     running 実験の baseline → current 比較、measure 推奨の警告、
     close 実験の learnings を出力。 -->

### Running
| ID | title | 経過日数 | baseline → current | 次アクション |
|---|---|---|---|---|

### Measuring
| ID | title | baseline | current | 効果判定 |
|---|---|---|---|---|

### 今週 close

- なし

### 次サイクルへの仮説
- （Agent C が running/closed の学びから提示）

## PSI パフォーマンス推移

<!-- Agent C2 が data/psi/batch/ と npm run psi-audit:check の出力から自動生成
     （GitHub Issue は廃止済み・追跡は psi-batch JSON の時系列＋しきい値比較のみ）。
     今週の違反件数、スコア前週比、新規/解消した違反、field(CrUX) coverage を記録。 -->

### Core Web Vitals 前週比

| URL | Perf | LCP | CLS | 違反状態 |
|---|---|---|---|---|

### 今週の変動

- **新規発生**: （件数）件 — 例: `/docs/xxx` で LCP 4.2s (Issue #N)
- **解消**: （件数）件 — 例: `/docs/yyy` Perf 62→78 (Issue #N closed)
- **継続放置**: （件数）件 — 7 日以上 open の Issue 一覧

### 洞察
- 改善が見える領域・退行した領域・次週の焦点

## 収益カバレッジ ダッシュボード

<!-- Agent C3 が `npm run report-monetization-coverage` の出力（coverage-latest.md）を
     そのまま埋め込む。高流入 × 無導線のギャップ、上位ページの note/アフィリ カバレッジと
     CTR（クリック未蓄積時は n.d.）。ギャップは「## 課題・ブロッカー」にも 1 行起票。 -->

## SNS 流入と投稿実績

<!-- Agent F が `ga4.source-medium-sns`（最新2件）で source 別 WoW、
     `data/business/weekly/` 最新の sns セクション、`.claude/state/yt-verify/latest.json` の
     ドリフト counts を埋め込む。初週/未生成時はその旨を明記。source 急落・YT ドリフトは
     「## 来週への申し送り」にも 1 行起票。IG/X の公開ドリフトは Agent B / Agent I 側で扱い重複させない。 -->

## YouTube の成績と判断

<!-- 下書き（weekly-review:draft）の同じ節をそのまま写す。「計測 youtube-YYYY-MM-DD」を残す（完了検査がその日の記録から、判断の要る区分を数え直す）。 -->
- 判断［区分の id］の行: 「続ける — 理由」「直す — 理由 → 振り分け: DN-####」「やめる — 理由 → 振り分け: DN-####」のどれか。区分は資格ごとの通常動画と Shorts。28 日の再生が 50 回未満の区分は判断しない
- 理由は表の数字と、試験の時期・その週の公開や題名の変更から書く。数字で分からない原因は「未確認」と書く。「直す」の前に `npm run youtube-retention-summary` で離れた場面を見る
- 続けるは前の週と同じ理由でよい。同じ区分の「直す」が既存カードにあれば、その番号を書く（新しく起票しない）
- 候補［資格/作品］の行（保管中の動画）: 「推す — 理由」「保管 — 理由」のどちらか。次の試験までの週数・同じ資格の再生・同じ週の予約の本数から書く。推すのは多くて 2 本。期限のある企画は期限までの日数も見る。棚の向く時期だけを理由にしない。エージェントは予約しない（出すと決めるのは運営者）
- 記録が無い週は「未取得の行き先」に #Issue・DN・定常のどれかを書く（前の週の数字で埋めない）

## 保管と予約

<!-- 下書き（weekly-review:draft）の同じ節をそのまま写す。行を消さない（完了検査がチャネルごとの行を求める）。 -->
- 予約［チャネルの id］の行（ショート・X・Instagram）: 「出す N 本 — 何を・いつから」か「出さない — 理由」。保管が 0 本なら「出さない — 保管が無い」
- 出す本数は、週の上限（年間の枠）と、すでに予約済みの本数から決める。出すと決めるのは運営者で、エージェントは候補と理由を挙げる
- 運営者が決めたものだけに、節の末尾の手順で日時を付ける（決まりは `.claude/knowledge/reference/make-and-schedule.md`）

## 校正学習の蒸留

<!-- Agent E が /distill-proofread-learnings --since "7d" を呼び出して生成。
     今週の校正作業（content/site/ 配下の MDX/SVG 差分＋ユーザー指示）から、
     content-principles.md や関連スキルに反映すべき新ルール・精緻化・嗜好・
     ワークフロー改善を抽出する。 -->

### 今週の抽出結果
- 既存原則の適用: N 件（学習対象外）
- 新規ルール候補: N 件
- 既存原則の精緻化: N 件
- ユーザー嗜好: N 件
- ワークフロー改善: N 件

### 適用した変更（承認を待たずに反映済み）
| # | カテゴリ | 概要 | 反映先 |
|---|---|---|---|

### 学習ログ
- `.claude/state/proofread-learnings/YYYY-MM-DD.md` に詳細記録

## SNS 予約キュー投入（X）

<!-- Agent I が `npm run x-queue-surfacer` の出力をそのまま埋め込む。
     未投入のまま go-live が近い X 下書き（直前カウントダウン等）を DUE/OVERDUE で列挙。
     1 件以上あれば「## 来週への申し送り」にも投入タスクを 1 行起票する。 -->

## その他パフォーマンス（必要に応じて）

ページ別 PV・内部リンク導線・リファラーなど、NSM 以外で注目すべき指標があれば記録。

## 点検と Issue
- check-workflow-health: … → 振り分け: DN-xxxx
- #NNN … → 振り分け: 定常（理由）

## 課題・ブロッカー
1. ...

## 学び
- ...

## バックログの関門

判断待ち N 件 → やる A（ID）／やらない B（ID）／保留 C（ID）。期日切れの処置。7日以内の期限と担当。直近 7 日の起票で直したもの。7 日超の Issue → 直した／カード（ID）。

## 来週への申し送り
- ... → 振り分け: DN-#### ／ 定常 ／ #Issue ／ EXP-###（Phase 4。1 項目 1 行）
```
