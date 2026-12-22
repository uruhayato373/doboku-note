---
name: project_affiliate_mat_ssot
description: "アフィリは転職一本（講座・教材・添削・書籍は置かない）・例外は自社ココナラへのA8リンク。ASP のサイト帰属ガード、1ページ1ピクセル、note の PR カードは静的。正本は affiliate-operations.md"
metadata:
  type: project
---

## 正本
- 方針・配置・計測: `.claude/knowledge/reference/affiliate-operations.md`。取得は `a8-affiliate-pipeline.md`
- 提携状態・広告 URL: `data/affiliate/catalog.json`、接続 `config/affiliate-asp.json`、配置 `config/affiliate-placements.json`
- 状態は `npm run affiliate:status`（要ログイン）。ゲート `check-affiliate-mats`・`check-affiliate-wiring`

## 運営者の決定
- 2026-06-25: **講座・教材・添削・書籍の外部アフィリは廃止**。理由: 学習の財布は note の有料商品と同じでカニバる。提案もしない。試験制度の説明で講座が出るのは可（推奨は不可）。
- 転職アフィリは可。2026-10-07 から学習・実務・公的基準・トップ・ツールの面にも出す（「学習ページだから外す」を提案しない）。2026-11-03「維持から育てる」へ。
- 2026-09-24 例外: ココナラの A8 で、**自社のココナラ出品へのリンクだけ**アフィリ化してよい。特典付与は否認条件。PR 表記・`rel=sponsored`・1 ページ 1 ピクセルは同じ。
- 2026-12-20 afb は撤退（DN-1511）。ログイン・照合を頼まない。
- 申請は規約同意なので都度ユーザーの許可（`/affiliate-apply` は dry-run 既定・`--commit`）。配置の確定は人の判断（harvest は候補まで）。

## 罠
- ASP は他サイト（stats47）と同一口座。切り替えずに読むと他サイトを自分と誤認する（実例あり）。`scripts/lib/asp-site-guard.mjs` が例外で止める。警告で続行する形に戻さない・`--force` を作らない。A8 の申請先の既定も stats47 側なので doboku-note を選んで読み返す。A8 の `list` は口座横断で絞れない。
- 「見つからなかった」と「探せなかった」を分ける（status `none` と `unknown`）。
- creative を別の枠へ移すときは、同じ mat のピクセルが 1 ページで 2 回発火しないか確かめる（www の番号が違っても同じ creative）。
- MDX に生の mat やピクセル img を書かない。コンポーネント・設定に集約する。
- note の A8 は「リンク先 URL の単独行→リンクカード」で貼る（バナー不可・PR 表記必須）。note は静的で期間切替が効かないので、キャンペーン終了は手で見直す。
- 増額キャンペーンなどの期間の境界は SSG のビルド時刻に固定される。
- A8 の認証は揮発 Cookie（プロファイル＋storageState を再注入）。
- note.com は会社 PC から断続的に不通。冪等に再実行する。

関連: [[project_revenue_diagnosis_2026_06]] [[project_buildjob_impressions_campaign]] [[feedback_content_structure]] [[feedback_gate_zero_coverage_false_pass]]
