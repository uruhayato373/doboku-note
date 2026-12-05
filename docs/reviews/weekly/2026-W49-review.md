# 週次レビュー 2026-W49

作成日: 2026-12-05
対象期間: 2026-11-30 〜 2026-12-06（事業レビューと計測は前の完了週 2026-11-23〜2026-11-29＝W48 窓）

前週: [2026-W48-review.md](./2026-W48-review.md)。スケジュール済みタスク doboku-weekly-review の自動実行で、運営者の確認なしに書いた。判断が要る項目は見送り・承認待ち。開発活動は 11/30〜12/5 の分。

---

## サマリー

- 計画タスク達成率: 1/4 完了（DN-1316）。DN-1317 は一部（夜間 E2E の 13 件を修正）、DN-1116・DN-1162 は着手コミットなし（期日 12/7・12/6）
- 開発活動: develop 350 コミット（11/30 52・12/1 87・12/2 65・12/3 65・12/4 38・12/5 43）。技術士一次 R8 の 5 ページ公開（DN-0500 を閉じた）、解答速報に結果別の次の一手（DN-1356）、国交省共通仕様書の正本化、合格体験記の再構成
- 集客（W48 窓）: 技術士一次（11/22）とコンクリート技士（11/29）の解答速報が当たり、Google 流入は GA4 10,722 セッション（基線週平均 3,164 の約 3.4 倍）、GSC クリック 12,323（基線 3,118.5・+295.2%）。通常の過去問・ガイド系と 2級土木の速報は急落（試験後の季節要因が主と読むが、索引の問題かは未確認）
- 月の受取額: 2026-11 は ¥172,068（目標 ¥100,000 超え）。2026-12 は途中 ¥29,988
- 欠測: 資格別 KPI の自然検索ほかは未取得（認証情報が worktree に無く fetch-business-metrics が失敗。0 ではない）。GSC の記録層は Claude の OAuth 切れで未完（#1873）
- 起票 4 件（DN-1394〜DN-1397）。計測トリアージ 14 件を全件処分

## 計画 vs 実績

| タスク | 分類 | 状態 | メモ |
|---|---|---|---|
| DN-1316 残った Chrome の検知 | 実行 | 完了 | PR #1869（残った Chrome を入口で片付け、起動見送りとログイン切れを理由で分ける）。12/5 の収集は pre・post とも合格 |
| DN-1317 夜間 E2E の赤 | 実行 | 一部 | PR #1861 で 13 件を修正。夜間の緑の確認は次週 |
| DN-1116 当日ページの山と行き先の記録 | 実行 | 未着手 | 着手コミットなし。期日 12/7 |
| DN-1162 コンクリート技士の試験翌週の記録 | 実行 | 未着手 | 着手コミットなし。期日 12/6。DN-1116 と同じ読み取り |

定常: 検索改善は今週 1/3 件、校正学習の蒸留は未実施、X 予約キューは投入待ちなし（最終予約 11/30・lookahead 内に未投入なし）。手動キュー: DN-0819 は 12/5 の収集が合格したので、もう 1 週の確認が残る。DN-0875 は note のマガジン説明・記事・自己紹介を反映し、残りはココナラと X のログイン後の 2 か所（運営者）。DN-0706 は未確認。

## 成果ハイライト

1. 技術士一次 令和8年度の 5 ページを公開し演習・ガイドへつないだ（DN-0500・PR #1871）。解答速報に結果別の次の一手を置き、直前対策を畳んだ（DN-1356・PR #1867）
2. 土曜の収集の入口を直した（DN-1316）。12/5 の収集は pre・post とも合格（警告は a8 と note-sync-check のみ）
3. 基準書: 国交省の共通仕様書（HTML 版）を取り込んで正本にし、URL を番号の形へ、本文中の条文参照をリンクにした（PR #1851〜#1855）
4. 合格体験記: 公務員技術者の合格体験記から 1級土木・技術士の合格パターンのガイドと note の無料短編・集計記事を作成
5. 認証: 毎朝 cookie の期限でセッションを確かめ、切れたものだけ自動で入り直す（PR #1841・#1842）。note は PDF 添付の実測と paidBoundary の読み取りを修正（DN-1357）

## 開発活動

- コミット数: 350（11/30〜12/5。上の日別の合計は 350）。種別上位: todo 77・chore(weekly-collect) 27・Record verified YouTube publication state 26・chore(metrics) 15・chore(seo) 12・search 11・chore(note) 10・content(video) 9・chore(note-sync) 9・chore(coconala) 9
- 主な変更: 上の成果に加え、Kindle の出す順の組み直しと測量士の過去問の分冊（PR #1863・#1864）、本文中の転職バナーを外し AdSense の自動広告に任せる（EXP-071・PR #1866）、コード構造のラチェットと /code-audit（PR #1846・#1847）
- 新規公開記事・note 公開の件数: 未集計（コミット題名のみ）
- 台帳の健全性: カード 201 件を実検査。S2 は 3、S3 は 13、S5 は 3（90 日超）、S12 は 4、S14 期日超過は 1（DN-0532）。判定は `/backlog-sweep --audit`（定常）

## コンテンツ実績

| カテゴリ | 今週 | 備考 |
|---|---|---|
| サイト・note・Kindle の新規本数 | 未集計 | コミット題名のみ。内訳は開発活動を参照 |
| ココナラ（W48 窓） | 5 件 | 売上台帳 2026-11 は 62 件・¥154,240、2026-12 は 6 件・¥29,700 |
| note 販売（W48 窓・部分） | 19 件・¥49,940 | 前週比 件数 +11.8%・売上 +3.0%。資格別は下の表 |
| YouTube | 公開 19・新規予約 7 | 先の予約の残り 8（下の YouTube の節） |
| note 同期 | 79/80 件反映 | 反映済み 356 / 反映待ち 720 / 止まっている 13（公開記事 1,089） |

## 月の受取額（手数料控除後・管理画面トップと同じ集計）

| 月 | 合計 | note | ココナラ | KDP |
|---|---|---|---|---|
| 2026-12（途中） | ¥29,988 | ¥24,872（推計・12-05 取得） | ¥1,560（途中・12-05 取得） | ¥3,556（推計・12-04 取得） |
| 2026-11 | ¥172,068 | ¥129,169（確定・12-05 取得） | ¥7,410（確定・12-05 取得） | ¥35,489（推計・12-04 取得） |

2026-11 は目標 ¥100,000 を超えた（KDP は推計のため、確定で変わりうる）。2026-12 は途中のため目標との差は出さない。

## 資格別 KPI（2026-W48 窓・前週比）

| 指標 | 全体 | 前週比 | 1級土木 | 技術士 総監 | 技術士 建設部門 | RCCM |
|---|--:|--:|--:|--:|--:|--:|
| 自然検索 | 未取得 | — | 未取得 | 未取得 | 未取得 | 未取得 |
| Google クリック | 未取得 | — | 未取得 | 未取得 | 未取得 | 未取得 |
| YouTube 経由 | 未取得 | — | — | — | — | — |
| X 経由 | 未取得 | — | — | — | — | — |
| Instagram 経由 | 未取得（取得しない決定） | — | — | — | — | — |
| note CTA | 未取得 | — | 未取得 | 未取得 | 未取得 | 未取得 |
| note 販売（件） | 19（部分） | +11.8% | 0（部分） | 3（部分） | 4（部分） | 0（部分） |
| note 売上（円） | 49,940（部分） | +3.0% | 0（部分） | 5,460（部分） | 7,320（部分） | 0（部分） |
| ココナラ（件） | 5 | — | 0 | — | — | 0 |
| 演習開始 | 未取得 | — | 未取得 | — | — | — |

欠測（未取得）は 0 ではない。資格間で合算しない。理由: `fetch-business-metrics --week 2026-W48` が worktree に認証情報が無く失敗した。運営者の端末で `node scripts/fetch/fetch-business-metrics.mjs --week 2026-W48 --commit` を実行して取り直す。

## NSM（オーガニック検索流入）

W48 窓（11/23〜11/29）の自然検索人数は、資格別・前週比の値が未取得。参考値は data/business/weekly/2026-W48.json の全体 11,469・日本 11,439（前週比は出せない）。Google 流入は GA4 10,722 セッション（基線週平均 3,164.3 の +238.8%）、GSC クリック 12,323（基線 3,118.5・+295.2%）・表示 78,626・CTR 15.67%。

### NSM トレンドの洞察
- 上昇の主因は技術士一次（11/22）の解答速報 /exam/pe-first-stage/guide/r08-answers（google 流入 1,100→5,222）と、コンクリート技士（11/29）の /exam/concrete-engineer/guide/r08-answers（9→3,659）。主任技士の同ページは 1.5→551
- 下落は 2級土木 二次（10/25）の速報 r08-secondary-answers（419→2）と、技術士一次の通常ページ（pe-first-stage 54.5→4・basic-subject 40→5・primary/r06-basic 35.8→5）。試験後の季節の減衰が主と読むが、索引の問題かは未確認 → DN-1396 で GSC を確かめる
- 速報ページは試験直後の週に流入の大半を作る。直後の CTR（OPP-d7aa77c108・2.2 位で CTR 3.1%）が次の取り分 → DN-1395

## 計測ダイジェスト

<!-- growth-digest:2026-W48 -->
## 計測ダイジェスト 2026-W48（2026-11-23〜2026-11-29・基線 2026-10-26〜2026-11-22 の週平均と比較）

入力: growth-pack=取得済み / monetization-coverage=取得済み / bing-webmaster=取得済み

| 流入元（GA4・日本） | セッション | 基線週平均 | 増減 | エンゲージ率 | キーイベント |
|---|--:|--:|--:|--:|--:|
| google | 10,722 | 3,164.3 | +238.8% | 76.1% | 238 |
| bing | 3,168 | 3,494 | -9.3% | 74.3% | 72 |
| yahoo | 2,435 | 763 | +219.1% | 78.5% | 57 |
| direct | 416 | 1,104 | -62.3% | 66.3% | 11 |
| referral | 172 | 127 | +35.4% | 79.7% | 24 |
| organic-other | 164 | 147.8 | +11% | 76.8% | 2 |
| ai-assistant | 86 | 98.5 | -12.7% | 75.6% | 2 |
| unassigned | 32 | 28 | +14.3% | 78.1% | 0 |
| organic-video | 21 | 30.5 | -31.1% | 42.9% | 6 |
| organic-social | 20 | 18 | +11.1% | 80% | 9 |
| email | 4 | 0.5 | +700% | 50% | 0 |

GSC（日本・web・プロパティ全体）: クリック 12,323（基線週平均 3,118.5・+295.2%）/ 表示 78,626 / CTR 15.67%

ページ明細（国の条件なしのページ別＝匿名化された検索語の分を含み、日本以外の行も含む）: 1699 行・12691 クリック / 197885 表示・byPage 全体（日本）12,682 クリックの 100% / 表示の 101%。急落・減衰の判定に使う。全体の KPI・資格別の合計には使わない。

Bing 照合: GA4 の bing 自然検索セッション 3,168 / Bing Webmaster クリック 4,564（0.7 倍）

| イベント | 今週 | 基線週平均 | 増減 |
|---|--:|--:|--:|
| note_cta_click | 166 | 149.5 | +11% |
| affiliate_cta_click | 25 | 9.8 | +156.4% |
| coconala_cta_click | 8 | 3.3 | +146.2% |
| quiz_cta_click | 0 | 1.3 | -100% |
| note_cta_impression | 32,315 | 17,714.8 | +82.4% |
| affiliate_cta_impression | 49,604 | 19,348.8 | +156.4% |
| coconala_cta_impression | 1,117 | 530.3 | +110.7% |
| quiz_start | 22 | 230.3 | -90.4% |
| quiz_complete | 3 | 32.8 | -90.8% |
| standards_data_download | 5 | 2.5 | +100% |

google 流入の上昇: /exam/pe-first-stage/guide/r08-answers（1099.5→5222） / /exam/concrete-engineer/guide/r08-answers（9→3659） / /exam/concrete-chief-engineer/guide/r08-answers（1.5→551） / /exam/concrete-chief-engineer（82.8→145） / /exam/concrete-chief-engineer/guide/essay（30→52）
google 流入の下落: /exam/civil-construction-2/guide/r08-secondary-answers（419.3→2） / /exam/pe-first-stage（54.5→4） / /exam/civil-construction-2/guide/secondary-grading-and-partial-credit（42.8→3） / /exam/pe-first-stage/guide/basic-subject（40→5） / /exam/pe-first-stage/primary/r06-basic（35.8→5）


## 計測→改善トリアージ

未処分 14 件を全件処分した（`growth-triage apply --commit` で台帳 data/analysis/growth/triage-log.json へ記録）。起票は DN-1394〜DN-1397 の 4 枚。

| OPP | 処分 | 行き先・理由 |
|---|---|---|
| OPP-187e7118b4（EXP-011） | defer（〜12-19） | 事後窓完了・目安 target-missed。裁定と close は運営者（DN-1320） |
| OPP-64aee3d27f（EXP-056） | defer | 期限超過。裁定は運営者（DN-1320） |
| OPP-b1b17e5289（EXP-053） | defer | 要人手（既定を決めて負け案のコードを消す） |
| OPP-b5a3b5239c（EXP-016） | defer | 目安 target-met（0→66,120）。close は運営者（DN-1320） |
| OPP-ba3632c4e5（EXP-063） | defer | Brevo の件数確認と合格発表後の判定が要る |
| OPP-fed9ec38bd（EXP-066） | defer | baseline が無く前後比較できない。baseline の作り方を運営者に諮る |
| OPP-ce933d27e6 | bundle → DN-1394 | コンクリート技士 解答速報 2 ページの競合。主従と内部リンクを決める |
| OPP-d7aa77c108 | bundle → DN-1395 | 2.2 位で CTR 3.1%。題名・説明文の見直し（結果別の次の一手は DN-1356 で実装済み） |
| OPP-9575c98127・OPP-e80a37bab9・OPP-b75cf088df | bundle → DN-1396 | 技術士一次の通常ページのクリック急落 3 件。季節か索引かを GSC で確かめる |
| OPP-fd66bf1a3d・OPP-adcfc9f4b6 | bundle → DN-1397 | article-rail・article-banner-end の CTR が中央値の半分以下 |
| OPP-00f0fed9d2 | defer | 1 ページ・期待 1.3 クリック/週。DN-1397 の結果を見てから |

## 実験の進捗

期限の来た実験は 10 件（draft の due 一覧。前週は 22 件の裁定待ちで、DN-1320 に集約済み）。この回では判定も再計測の記録もしていない。close・続行・延長の裁定は運営者の判断 → DN-1320（🟣）。

- EXP-011 target-missed（sales.revenue 0→32,860）／EXP-016 target-met（0→66,120）: 事後窓完了。close は運営者
- EXP-049・050・051（検索改善・次回計測 12/5 超過）／EXP-056（12/2 超過）: 計測の裁定待ち
- EXP-053・EXP-063: 要人手（既定の決定／Brevo の件数・合格発表後の判定）
- EXP-045: ハブの候補を運営者に出す（DN-1200）
- EXP-066: baseline が無く前後比較できない（NO_BASELINE）
- 検索改善の実験: closed 19 / measuring 7

### 次サイクルへの仮説
- 速報ページの直後の CTR（題名・説明文）と、結果別の次の一手の置き方（DN-1356 の 4 週間の計測）が次の収益の取り分

## PSI パフォーマンス推移

今週の違反件数: CI ゲート違反 22 件（診断の違反 69）。field(CrUX) coverage 44/44。lab 直近 5 バッチ中央値の前週比は未取得（psi の材料取得が失敗）。

| URL | Perf | LCP | CLS | 違反状態 |
|---|---|---|---|---|
| / (desktop) | 未取得 | 未取得 | 0.206（≤0.1） | CLS 違反・field CLS も AVERAGE |
| /search (desktop) | 未取得 | 未取得 | 0.206 | SEO 69（≥90）・TBT 478ms（≤300ms）・CLS 違反 |
| /exam (desktop) | 未取得 | 未取得 | 0.206 | CLS 違反 |

### 今週の変動
- 新規発生・解消・継続放置の件数: 前週比は未取得
- RUM（2026-11-06〜12-03・イベント 160,115 件）で CLS の良好率が低い: /exam/concrete-engineer/guide 31%・/exam/concrete-chief-engineer/guide 36%・/practice/formwork-removal-timing 68% ほか

### 洞察
- 3 URL とも CLS が同値 0.206 で、共通部品が原因の疑い。夜間 Lighthouse の赤は DN-1318 で扱う

## 収益カバレッジ ダッシュボード

流入のあるページ 1,464 のうち、高流入（15 users 以上）で収益導線ゼロ 0・note 導線ゼロ 0。要対応ギャップは「なし」。配置別 CTR の下位は article-rail（表示 19,154・0.04%）と article-banner-end（表示 11,538・0.03%）→ DN-1397。出所: data/analysis/monetization/coverage-latest.md

## SNS 流入と投稿実績

| 流入元 | users | 前週 | 増減 | sessions |
|---|--:|--:|--:|--:|
| note | 41 | 41 | +0.0% | 86 |
| youtube | 20 | 25 | -20.0% | 20 |
| x | 10 | 5 | +100.0% | 12 |
| instagram | 0 | 1 | -100.0% | 0 |
| 合計 | 71 | 72 | -1.4% | 118 |

出所: data/business/weekly/2026-W48.json（sns）。急落（sessions ≥ 5 かつ -30% 以上）は該当なし。YouTube の公開 19 本・新規予約 7 本・先の予約の残り 8・台帳の全件 194（YouTube 側との照合は verify-video-publication）。

## 校正学習の蒸留

未実施（最新は 2 週以上前）→ 定常。

## SNS 予約キュー投入（X）

投入待ちなし（lookahead 8 日内に未投入の下書きなし）。最終予約 11/30。ストック 9 件 63 本（日時未定）。lookahead が切れる前に再実走する。

## その他パフォーマンス

- 計測の異常: クイズ離れ。quiz_start 22（基線 230.3・-90.4%）・quiz_complete 3（-90.8%）。試験直後の季節要因か計測の不具合かは未確認 → 定常（次週の収集で再確認）
- CTA: affiliate_cta_click 25（基線 9.8・+156%）・coconala_cta_click 8（3.3）・note_cta_click 166（149.5）
- build 後 SEO スキャン: error 0・warn 427（前週比 +20・jsonld_recommended_missing）
- 検索の週次処置: 要処置 2（/tools/kakomon-quiz/pe-first-stage・/exam/civil-construction-1/guide/public-engineer-salary-table）。受け皿に加えるか、狙いのページへ誘導するか（`decide --accept`／`--route-to`）→ 定常
- ココナラ取引: 要対応 3。既読 DM 2 件（10409404・10387969）の返信確認、評価未送信 1 件（coconala-pe-construction-tensaku・room 18674072）。送信はエージェント不可 → 運営者

## 点検と Issue

[review-checks] 週次 2026-W49: 点検 6 本中 6 本を実行 / 要対応 3・検査不成立 0 / 開いている Issue 7 / 依存の脆弱性 4。記録: data/business/records/checks-weekly-2026-W49-2026-12-05T02-58-00-980Z.json

- check-workflow-health ✗ → 振り分け: 定常（#1807 に集約）
- standards-visual-review:status ✗（未判定 524 章・判定待ち 32） → 振り分け: 定常（判定は運営者の画面作業）
- quality:audit:weekly ✗（todo-claims-stale・egov-drift・coconala-live・competitor-scan-due・search-triage） → 振り分け: 定常（#1475 に集約。egov-drift は既知の不具合カードで追跡。competitor-scan-due は DN-1324。coconala-live は詳細未取得）
- #1460 ops 遅れ → 振り分け: 定常（収集の取り直しで解消を待つ）
- #1475 report-checks → 振り分け: 定常
- #1807 workflow-health → 振り分け: 定常
- #1808 growth-triage 未処分 → 振り分け: 定常（今回の処分で解消の見込み）
- #1865 fetch-metrics 計測アラート → 振り分け: DN-0819（自然検索人数の取り直しと同じ原因。運営者の端末で実行）
- #1872 GSC 登録リクエスト失敗 → 振り分け: DN-1319
- #1873 GSC 記録層未完（Claude の OAuth 切れ）→ 振り分け: 定常（運営者が `claude` で入り直す）
- dependabot:glob medium → 振り分け: 定常
- dependabot:minimatch high・medium → 振り分け: 定常
- dependabot:cross-spawn critical → 振り分け: 定常（更新の可否は運営者に諮る）

収集（12/5）: pre・post とも合格。警告は a8（period-daily が manifest に無い・partial）と note-sync-check（未反映 727・止まっている 13）。kdp・note-audit・competitors は skipped。

## イシューマップ

更新の番 1 件。

- overall 0-2: DN-0368 が閉じた（2026-12-02）。台帳（`config/issue-map.json`）の更新は運営者に諮る（見送り）。実測の確認が無いため `state` は変えない → 振り分け: 定常

## 課題・ブロッカー

1. 資格別 KPI の自然検索ほかが未取得（認証情報の要る段が worktree から読めない）。運営者の端末での取り直しが前提 → DN-0819
2. 通常ガイドの検索クリック急落（季節か索引か未確定）→ DN-1396
3. クイズ離れ（quiz_start -90.4%）の原因が未確認
4. note-sync の止まっている 13 件（管理画面 /content/note-sync で処置）。RCCM 序章は trial-guard の選択が要る（--trial-line-bottom か --keep-member-lock）
5. PSI: CLS 0.206（home・/search・/exam）、/search の SEO 69・TBT 478ms。ゲート違反 22
6. ココナラ: 既読 DM 2 件の返信確認、評価未送信 1 件

## 学び

- 速報ページは試験直後の週に流入の大半を作る。直後の CTR と導線（結果別の次の一手）が次の収益の取り分
- 自動の収集・点検は認証情報の要る段が worktree から読めない。週次レビューの欠測は運営者の端末での取り直しが前提

## バックログの関門

運営者が居ない実行のため、判断は「見送り・承認待ち」とし、台帳の既存カードは書き換えていない。

- 今決められる判断待ち 7 件（DN-0265・0572・0624・1278・1297・1337・1320）: 全件「見送り・承認待ち」（運営者に諮る）。DN-0265 は期日 2026-12-15（本試験後のココナラ添削の継続／休止）
- 判断の時期が先の 7 件（DN-0427・1062・1006・1033・0428・1247・0331）: その月に諮る。今週は処分なし
- 期日切れ DN-0532（期日 11-30）: 12 月の比較に切り替えて継続。close しない
- 直近 7 日の起票 59 件: 重要度・時期の確認は次週に回す（見送り）。この回で DN-1394〜DN-1397 を起票した
- backlog-verify: 常時緑 2 本（check-standard-articles・check-youtube-funnels）。完了判定にならない検証を指している疑い → 次の `/backlog-sweep --audit`（定常）
- 閉じるカード: なし（完了を確かめられたものが無い）
- 7 日超の automation-failure Issue: #1460・#1475 → 定常（上の点検と Issue）

## 来週への申し送り

- 解答速報の CTR 改善（題名・説明文）。試験後の寿命が短いので最優先 → 振り分け: DN-1395
- コンクリート技士の解答速報 2 ページの競合整理 → 振り分け: DN-1394
- 技術士一次の通常ページ急落の原因確認（季節か索引か）→ 振り分け: DN-1396
- CTR の低い 2 配置（article-rail・article-banner-end）の見直し → 振り分け: DN-1397
- 当日ページの山と行き先の記録（期日 12/7）→ 振り分け: DN-1116
- コンクリート技士の試験翌週のクリックと検索語の記録（期日 12/6）→ 振り分け: DN-1162
- 12/12 の収集を全段 rc=0 で通せるか確かめる（残った Chrome の検知は DN-1316 で修正済み）→ 振り分け: DN-0819
- 夜間 E2E の緑の確認（13 件を修正済み）→ 振り分け: DN-1317
- 夜間 Lighthouse の原因 → 振り分け: DN-1318
- GSC 登録リクエストの失敗（#1872）→ 振り分け: DN-1319
- note-live 添付・note-audit skipped → 振り分け: DN-1268
- 期限の来た実験の裁定（EXP-011・016・053・056・063・066 ほか）→ 振り分け: DN-1320
- 2級二次「解答例」3 ページの競合整理 → 振り分け: DN-1321
- 2級建築 経験記述ガイドの週 0 の原因 → 振り分け: DN-1322
- 「ブラインド訓練とは」の題名・説明 → 振り分け: DN-1323
- 競合の再スキャン → 振り分け: DN-1324
- 技術士一次の CTA の本番確認 → 振り分け: DN-0706
- 次の試験の解答ページを r08-answers の型でそろえる → 振り分け: DN-1380
- 校正学習の蒸留・検索の改善 3 件 → 振り分け: 定常
- ココナラ DM 2 件の返信確認・評価未送信 1 件は運営者（承認待ち・送信はエージェント不可）→ 振り分け: 定常

## 運営者に諮る項目

1. 期限の来た実験の裁定（DN-1320）。EXP-016 は target-met、EXP-011 は target-missed、EXP-066 は baseline 無し
2. 判断待ち 7 件（DN-0265 は期日 12/15）
3. 自然検索人数ほかの取り直し: 運営者の端末で `node scripts/fetch/fetch-business-metrics.mjs --week 2026-W48 --commit`
4. Claude の OAuth の入り直し（GSC の記録層 #1873）
5. note-sync の止まっている 13 件（/content/note-sync）
6. A8 の period-daily 欠け（a8-ui の取り直し）
7. ココナラの DM 2 件の返信確認・評価未送信 1 件
8. cross-spawn critical の更新の可否
9. ログイン: kdp・instagram・afb は収集前の確認で expired（x は blocked）。moshimo は収集で ok、kdp は取る月が無く skipped
