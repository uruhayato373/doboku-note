---
name: monthly-review
category: management
description: 資格別の集客・学習・note/ココナラ販売・運営負担を前月実測で振り返り、重点と目標、次の改善を記録する。Use when user asks to [月次レビュー, 前月の振り返り, 月次事業レビュー, /monthly-review].
domain: strategy
---

## 実行主体（2026-11-14〜）

デスクトップアプリのスケジュール済みタスク `doboku-monthly-review`（毎週土曜 15:31・期限が来た月だけ回す）が、期限（`check-monthly-review-due`）の来た月を、準備 `npm run review-prepare -- --cadence monthly` → 子（sonnet）の材料の読み取り → 親の判断（決定の一覧）→ 子（sonnet）の本文の組み立てと記録 → 完了の検査、の順で回す。1 か月は 2 回で仕上げる: 3 日以降の最初の土曜に暫定（provisional・次回日は 16 日以降の最初の土曜）、16 日以降の最初の土曜に確定値で書き直す（supersedes）。

無人では回さないもの: 目標・重点資格・展開する資格の変更、判断待ちの決定、バックログの関門の処分、承認待ちの指標（既定は「見送り・承認待ち」）。GSC の画面の実査（3a）と資格の正本の公式ページとの照合（4）は「未実施」と書き、運営者の指示の対話セッションで回す。タスクが落ちた月・判断待ちが残った月は、運営者の指示でこのスキルを対話セッションで回す。

## フロー

計測 → ★月次判断 → 月次/週次計画 → 実験 → 再計測。方針の再発明や商品状態の複製はしない。

## 手順

**配線の正本**: このスキルが実行するコマンドは `.claude/config/review-wiring.json` の monthly に段と役割付きで載せる（CI の check-review-wiring が食い違いを止める）。このレビューから起票したカードは本文の起点を「月次レビュー（開始日〜終了日）」で始める。

1. `docs/strategy/01_プロダクト戦略.md` と `config/business-direction.json` を読む。手順・JSON契約は `.claude/knowledge/reference/business-review.md` を読む。
2. `npm run business-review -- report --monthly --json` を実行する。**最初に月の受取額（`netReceipts`）と目標の差を書く**（管理画面トップ＝KPI と同じ集計・ツリーは `docs/strategy/10_KPIツリー.md`）。受取額は土曜の収集（`weekly-collect` の `business-records` の段）が、note・ココナラ・KDP が 3 つとも確定した週に記録する。固定費（`costYen`）も同じ段が `config/operating-costs.json` の表から記録する。未記録で急ぐときだけ `npm run record-net-receipts -- --month YYYY-MM --commit` を手で回す（週次の CI が更新する 3 つの台帳から組み立てる。ブラウザは開かない。3 つとも確定なら complete・KDP の前月確定は翌月 16 日以降の取得）。原因は目標を割ったチャネルから入口へ降りて探し、資格別の配分は季節（試験日までの距離・前年同期）で読む。既定は前の完了した暦月。対象月指定時は `--start YYYY-MM-01 --end YYYY-MM-DD` で月末まで指定する。既存の同月レビューと次回日を読み、期日前で追加証拠がなければ重複記録しない。
3. 検索は `npm run report-search-opportunities -- --json` でクラスター別（`docs/strategy/11_検索キーワード戦略.md`）の表示・上位の帯（`bands.top`）と改善候補の帯（`bands.striking`）の検索語数と、重ならない直前の期間との差を読み、KPI ツリーの「サイト」の段として書く。直した改善の結果は `npm run search-improvement -- monthly --json`（前の月のクラスター別に直した数・計測を始めた数・判定と結果・`needsReview`）で読み、成否をクラスター別に書く。`needsReview`（判定 2 件以上で改善 0）のクラスターは、検索意図と受け皿・`queryPattern` を見直して `config/search-strategy.json` と 16 を同時に直すか、直さない理由を 16 の点検記録に残す（月次の完了条件）。受け皿のページの判断は週次（`search-improvement decide`）。分類と回遊は `npm run report-taxonomy-wiring` で読む（`.claude/knowledge/reference/content-taxonomy.md` §6-4）: テーマごとの三方向と昇格・基準割れ（status を変えるか判断し、基準割れを即 noindex にしない）、取りこぼし（関連記事のどこからも選ばれない記事はタグ・テーマを見直すか起票する。記事の多い noTopic のタグは新しいテーマか既存テーマへの追加を検討する）、回遊の質（他の資格の割合・同じ法令の記事）と internal_nav_click のラベル別（topic-hub・law-siblings・topic-page・topic-related・related-articles）を前の月と比べて「サイト」の段に書く。クリックの増減から原因を断定しない。
   AI アシスタント経由は `npm run report-ai-referrals` で月ごとの人数と Google クリックを並べ、AI クローラー許可の見直し条件（`docs/operations/robots-ai-crawler-decision.md`）の判定を読む。exit 2（判定不成立）は月がそろっていないだけなので、その旨を書いて進む。「見直しを判断する」が出たら運営者に諮る。
3-1. **検索の順位と流入の推移**: `npm run check-search-monitor -- --monthly` の出力（28 日対前 28 日・資格別・案件の発生と継続と復旧）を「## 検索の順位と流入の推移」にそのまま載せ、「未検証の課題」と「次月の配分」を書く（2026-12 の回から）。資格別の下落は試験の時期と分けて読み、速報（当日ページ）の反動を通常のページの悪化と混ぜない。
3a. GSC の画面でしか取れない 4 項目（メッセージ・生成 AI 機能の表示・外部リンク・クロールの統計情報）は `/gsc-review` の「月次の画面の実査」で読み、note.com・x.com 以外のリンク元サイト数を KPI ツリーの「サイト」の段に 1 行で書く。
3b. 既存CI計測を優先し、note売上、KDPロイヤリティ、ココナラ分析も確認する。ココナラは納品文で聞いたニーズの回答を `npm run coconala-needs -- --month YYYY-MM`（質問・回答・未回答の件数と、希望本数・料金の中央値だけ。購入者の文面は出ない）で読み、質問が 0 件の月は「聞いていない」とし、商品の判断（DN-1325 など）の材料に回す。アフィリエイト（転職一本）は `npm run report-buildjob-affiliate`（BuildJob クリック×A8 成果の EPC）を実行し、`data/analysis/{career-funnel,buildjob-report}.md` を読む（career-funnel は fetch-metrics が週次で生成。古ければ `npm run report-career-funnel`）（実行可能性は quality-audit の `--check` が CI で担保・数字の読み方は `.claude/knowledge/reference/affiliate-operations.md`）。note の売上・アクセス、KDP、ココナラは土曜の Mac の収集（`scripts/ops/weekly-collect.mjs`）が毎週取る。月次では記録を読み、`npm run check-weekly-collect` で土曜の収集の段ごとの最新の合否を確かめる。過去の月の取り直しなどログインが要る取得は Claude の中では回さず（資格情報が読めない）、運営者が端末で回す取得として申し送る（月の指定の取り直しは各取得スクリプトの `--month`）。認証の要らない `npm run fetch-business-metrics -- --monthly --commit` は使ってよい。noteは月次アクセスの売上表示と販売明細合計が一致するまでcompleteにしない。KDPは共有口座総額ではなくcatalog対象の書籍別確定値だけを資格別・全体に反映する。ココナラ30日窓は暦月へ換算せず、注文件数・販売額だけを全タブ取引スナップショットから暦月集計する。取得不能・不足は欠測で残す。
   全チャネルの商品別の販売は `npm run product-sales -- --month YYYY-MM` で台帳を作り直し（土曜の収集が前月・当月を作る）、販売先ごとの coverage（measured / partial / account-only / unmeasured）のまま読む。Kindle の新刊は `npm run check-kindle-plans -- --month YYYY-MM` で当月の公開の予定と実績を読み、遅れた週があれば `npm run kindle-schedule -- --commit` で組み直して「販売と送客」に冊数と最後の予定日を書く。A8 は確定報酬・発生・承認待ちを分けて読む。表示 → 販売先クリック → 販売は `npm run report-product-funnel`（販売先の ID でつなぐ・アトリビューションではない）。添削の受注枠と新商品の判断では `npm run report-business-scenarios` で余力と回収件数を試算する（仮定の計算で、実績ではない）。
   続けて `npm run qualification-receipts -- --month YYYY-MM` で、資格ごとの手取り（note・KDP・ココナラ）、パック・マガジン・単品の内訳、学習の行動を前々月と並べる。単品が続いて売れているのにパックが 0 件の資格と、パックが伸びて単品が減った資格（置き換え）を読み、翌月に試す施策を 1 件選ぶ。exit 1 は商品別の台帳が古い印なので作り直してから読む。
   note の商品別は `npm run report-site-to-sales -- --month YYYY-MM` で送客クリック・サイト経由閲覧・販売を並べ、各値の状態（window-mismatch・unresolvable・未解決件数）を欠測のまま読む（読み方は `.claude/knowledge/reference/sales-tracking.md`「月次のサイト送客→売上の突合」）。
4. `npm run exam-ssot-status` で資格の正本（`qualification-registry.json`・`exam-calendar.json`・`exam-stats.json`）の照合状態を読む。要対応（未確認・主担当の原文未照合・最終照合から180日超・展開中資格の次年度日程未登録・統計が古い）は、実施機関の公式ページ・公式PDFを主担当が読んで正本を更新し、`verification`（照合日・checkedBy・unresolved/pending/notPublished）を書き換える。調査担当（サブエージェント）の読み取りだけで checkedBy: self にしない。発表待ち（pending）は発表日を過ぎていれば同様に確認する。更新後は `npm run check-exam-calendar` を通す。出題形式（`exam-formats.json`）の照合状態も同じ表に出る。
   `npm run check-past-exam-inventory` で過去問の年度在庫（`data/pastexams/inventory.json`）を読む。WARN（公式掲載中なのに未取得・次の更新で消える見込み・新年度の掲載見込み・Drive 未退避）は `/past-exam-archive` の手順で公式から取得し、Drive へ退避・照合・登録する。
   続けて `npm run qualification-market` で資格ごとの展開の判断材料（自分で書く区分とその受験者数・買われる時期・売上・競合の混み具合）を読む（管理画面 戦略＞資格と市場＞展開の判断と同じ）。要対応の市場スキャン未取得・90日超は `npm run scan-qualification-market -- --coconala` で取り直す。展開する資格の変更は `qualification-registry.json` の portfolio と `docs/strategy/05_多資格展開戦略.md` の判断記録を同じ commit で直す。
   続けて `npm run report-demand-map` で悩みと商品候補（`config/demand-map.json`・管理画面 戦略＞資格と市場＞悩みと商品候補）を読む。判定日が今月末までの商品候補・打ち手は、停止条件に当たれば `status` を stopped（理由を `nextCheck` に）、続けるなら延長の理由を書く（判定せずに日付だけ後ろへずらさない）。悩みの言い方を含む検索語の表示・クリックは、前月から動いた悩みだけ `evidence` に 1 行足す（kind gsc・出典と期間つき）。判断待ち（idea）が溜まっていれば運営者に決めてもらう（DN-0903）。外の調査（ディープリサーチ・競合の論点地図）は毎月はせず、四半期に 1 資格ずつ回す。「四半期の外の調査」が DUE なら、`research.next` の資格を docs/strategy/13「悩みの軸」の運用の手順で調べてカードにする（期限は週次の `check-competitor-scan-due` の demand も出す）。
4b. **商品の品揃えと価格の案**（月次だけ）: 重点資格ごとの「次に作る商品」と価格・品揃えの案が要る月は、`product-portfolio-planner`（`model: inherit`・planner・書かない）を 1 回起動する。入力は `config/products.json`・`config/business-direction.json`・手順 2〜4 で読んだ売上と市場と競合の立ち位置の集計だけ。返り値を手順 6 の `review` の判断・理由・次の一手の材料にし、採否は親と運営者が決める（採った案は backlog へ。価格・状態の変更は各売り場の operator がスクリプト経由で行う）。総監の note 有料記事の編集ロードマップは `/pe-note-plan` で、ここでは枠と優先度までにする。
5. `npm run check-content-expansion -- --json` と `.claude/knowledge/reference/content-expansion.md` で、教材の未確認・原典待ち・成果物変更後の再確認を読む。記事数・図数で充足や効果を代用せず、追加制作の必要性を資格別の学習行動・販売・運営負担から判断する。全重点資格の集客、学習、商品別販売、運営時間、教材不備を点検する。YouTube は月初に `npm run youtube-own-metrics` で当月の記録を取り、`data/youtube/own-videos/` の前月と比べて型（`config/youtube-formats.json`）ごとの再生の増分を「販売と送客」に書く（再生数は累計なので差分で読む）。試験カレンダーと前年同時期を参照し、同じ期間・定義以外の増減を効果と呼ばない。数字から原因を断定せず、対象の本文・商品説明・導線を読む。
6. `snapshot --monthly --commit` を保存し、`review` の判断・理由・次の一手・実験参照・次回日を記録する。データ不足時はprovisional。重点は最大3件。変更しない判断にも理由を残す。
7. 目標を変える場合は対象資格・指標のcompleteな実測snapshotと理由を `target` 記録へ追記する。数字を仮置きして達成指標にしない。収益・費用・時間から継続/集中/縮小を判断し、重点資格変更は機械SSOTへ反映する。
8. **バックログの関門**: `npm run backlog-gate -- --monthly` で、時期の無い 🟢 を全件（月を付けるか削除する）と、起票から 90 日を超えたカード（残すか削除する）を運営者に諮って台帳を直す。今月から「今やる」に入った、期日のないカード（管理画面 `/todo` の日付待ちで先月まで月だけが付いていたもの）は、今月やる・来月以降へ回す・見送るのどれかに決める。今月の 🔴🟡 の件数が多ければ、中身で選んで来月へ回す（件数の上限は設けない）。
   **改善の候補（2026-11-23〜2027-01-31 の片付けの期間）**: 起票を不具合と期日ものに絞っているあいだ（`todo-standards.md` §1-3）、週次で `defer`（理由「月次で採否」）にした計測の機会と、`→ 振り分け: 月次` の申し送りと、棚卸しで台帳から外したカード（`.claude/state/dispatch/dispatch-log.json` の outcome `dropped` で、note が「月次の改善の候補」で始まるもの。2026-11-23 の棚卸しで 70 枚）をここで一覧にし、採るものだけを起票する。採らないものは理由を 1 行残して捨てる。
   年間の重点はバックログのカードの `[時期:]` が正本（管理画面 計画 ＞ 年間ロードマップ）。今月・来月の行が現状と合っているかを確かめ、ずれていればカードの `[時期:]` を直す。月間計画（monthly.md）の選択タスクは `[時期:]` が今月を含むカードから選ぶ。時期を過ぎて残るカードは `npm run check-backlog-health` の S15 に出る。月の件数は絞らず、終わったカードは削除し、残りは `npm run roll-backlog-when -- --write` で翌月へ回す（`[時期:]` の終わりを今月へ延ばす）。月次レビューを回し忘れると毎月 3 日以降に `check-monthly-review-due` が SessionStart で知らせる。
8b. **点検と Issue**: `npm run review-checks -- --cadence monthly --run YYYY-MM --write` で月次の点検（`review-wiring.json` の `checks`。`npm run check-workflow-health`・`npm run check-r2-orphans` ほか）を実行し、開いている GitHub Issue・Dependabot の脆弱性と一緒に回ごとに保存する。失敗・検査不成立の点検と開いている Issue・脆弱性の**全件**を、レポートの「点検と Issue」に `- <コマンド名 or #番号 or dependabot:パッケージ名> 状況 → 振り分け: DN-xxxx / 定常 / 理由` で書く。行き先が無い項目が残る回は「実施できた」にならない（管理画面のレビュー手順が数える）。起票するカードの起点は「月次レビュー（開始日〜終了日）」。`check-r2-orphans` の孤児は `-- --write` で候補を出し、git 履歴か private への退避で戻せることを確かめてから削除リストへ足す（参照ありは消さずにリポジトリへ戻す）。復旧済みで開いたままの Issue は閉じる。
8c. **イシューマップ**: 管理画面 戦略 ＞ イシューマップ（`/strategy/issues`・正本 `config/issue-map.json`）で、前月の実測を踏まえて各マップの主イシュー（`question`）・主張（`stance`・ストーリーラインの `claim`）・分岐を見直す。変える・変えないの判断と理由を月次レポートの「## イシューマップ」に書く（節が無いと月次の完了にならない）。今月の重点のサブイシューの `focusMonth` を今月に付け替える。承認待ちの `proposedMetrics` は運営者に諮り、承認されたものを `business-direction.json` へ移す。`npm run check-issue-map` を通す。
8d. **コードの構造の監査**: `npm run check-architecture` が exit 0 で、baseline から減ったキー（解消）があれば締め直す。続けて `/code-audit`（既定の `--changed`＝前回の監査から変わった領域だけ。変更が無ければ Codex を起こさず終わる）を回し、裏取りで確かめた指摘だけを起票する。続けて `/code-audit --lens design`（設計監査。前回から 90 日未満なら「監査不要」で終わる）。結果（領域・確かめた指摘の数・カード番号・設計監査をしたなら報告書のパス）をレポートの「点検と Issue」に 1 行で書く。
9. 改善は既存 `experiments.json` と `/nsm-experiment` へ接続する。running の実験で `next_check_date` が今月内または過去のものは、判定（close/継続の理由）か延長理由のどちらかを `actions` に必ず1行残す。判定せずに日付だけ後ろへずらさない（2026-09 に EXP-008 が再計測前の追加展開で判定を一度も経ずに 9/18→10/20 へ延びた）。SEOは7日観察・専用判定を保ち、同じページ・同じ指標に実験を重ねない（件数の上限は置かない）。単発実装はbacklog、monthly/weeklyはそのID参照。`npm run check-business-direction` を通し、変更したJSONだけ明示してGitにコミットする。

## 月次レポート（証拠を残す）

判断と根拠を `docs/reviews/monthly/YYYY-MM-review.md`（対象月）に下の形で書く。手順の点検（管理画面 戦略 ＞ レビュー ＞ 月次（`/metrics/business/monthly`）の「今月やること」「手順チェックリスト」「実施履歴」）はこの節の有無で各手順の実施を確かめる。最新の 1 本だけ残し、前月のファイルは未完の申し送りを backlog へ移したうえで削除する（git 履歴が記録を持つ）。

## 出力フォーマット

```markdown
# 月次レビュー YYYY-MM

作成日: YYYY-MM-DD
対象期間: YYYY-MM-01 〜 YYYY-MM-DD

## 受取額と目標
## 検索クラスター
## 販売と送客
## 資格の正本と市場
## イシューマップ
## 実験の判定
## バックログの関門
## 改善の候補（採否）
## 時期付け
## 点検と Issue
## 来月への申し送り
```

「来月への申し送り」の各項目も末尾に `→ 振り分け: DN-xxxx / 定常 / EXP-xxx` を書く（行き先の無い申し送りは翌月に消える）。

## 報告

前月の実測・欠測、資格別の判断、重点最大3件、目標変更の根拠、次回日と保存先を簡潔に示す。新しい定期タスクは作らない。
