---
name: project_buildjob_impressions_campaign
description: "ビルドジョブ(A8)の配置の現行の正本、恒久の表現制限（年収などの数値は載せない）、競合 genba-career との差と DN-0120"
metadata:
  type: project
---

## 現行
- 配置の真実源 `config/affiliate-placements.json`、条件・単価・裁定は `affiliate-operations.md`（裁定ログ）。8/31 までの増額キャンペーンと GKS 自動復帰は終了した過去の話。GKS は 2026-09-28 で終了。
- 成果のページ帰属は A8 の成果別レポートの「リファラ」が正。GA4 は配置判断の分母。A8 成果は `data/a8/report-log.json`、クリックは `data/analysis/career-funnel.json`、面別は `npm run report-buildjob-affiliate`。
- 学習意図の面は note 有料商品とのカニバリを考える。現行の面の可否は [[project_affiliate_mat_ssot]]。

## 恒久の決定
- **景表法リスクの数値（163万・50,529人・4.8）は載せない。**
- 2026-07-14 運営者指示: note の高ドメインパワーでキャリア顕在クエリを取る（カニバリ回避より優先）。キャリア無料記事はもくじに載せない。
- note の投稿はログイン済みプロファイルのある PC なら可能（「別 PC 限定」は誤りだった）。

## 競合 genba-career.com（2026-08-24 実読）
- 運営者と立ち位置が正面で重なる（地場コンサル→公務員→発注者支援・有料なし・同じ A8 案件）。
- 負けているのは一人称の具体性。元自治体土木＝発注者の座で踏み込む。相手のアークは流用せず、他者の成功例・想定年収・未利用サービスの体験談は書かない。
- 権威性はこちらが上。試験対策本体は競合しない。
- キャリア記事は流入が薄く、模倣記事を足す前に「増やすか畳むか」を決める（DN-0120。2026-09-22 に継続と裁定。裁定ログ）。会計検査・臨時協議などの実務解説は事業定義の外。

関連: [[feedback_note_article_three_set_dod]] [[feedback_metrics_cicd_supplied]]
