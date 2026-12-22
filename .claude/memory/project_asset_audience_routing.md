---
name: project_asset_audience_routing
description: "アセット置き場は「誰が使うか」で決める（site→public R2／ci→private R2／human→Drive vault）。退避で壊れるもの・Drive の罠・履歴を単一 commit に切り詰めた経緯"
metadata:
  type: project
---

正本は `.claude/knowledge/reference/asset-storage-policy.md`（置き場の表・Drive のレイアウト・読み手の直し方）。迷ったら `/asset-route`。機械は `config/asset-storage.json`（全 group に `audience` 必須・human を R2 に残すなら `audienceException`）、`npm run check-asset-storage`・`check-drive-vault`。

## 経緯の要点
- 2026-09-05、ページ画像 3.4GB を private R2 へ上げかけて運営者の「なぜ R2?」で止まった。旧ルールは種類の列挙で判断軸が無かった。運営者の案「サイトで使う画像は R2、他は Drive」に CI の制約を足して 3 行にした。
- Drive は R2 の第3バケットにせず独立系（`drive-vault.json`・`drive-vault-sync`・`drive-manifest.json`）。CI に Drive が無いことをコードでも表すため。
- 台帳 JSON を直読みする側は `vaultPath` を当てにしない（lean format で省く）。
- 外部へ書くスクリプトは `ensureLocalAny()`（`scripts/lib/asset-locate.mjs`）で fail-closed。

## 退避で壊れるもの
- ディスクの件数を数える検査は手元だけ緑。期待値をディスクから作る検査は 0 件の緑。内容ハッシュ方式は全件ドリフト。検査は「ローカル実体または台帳の記録」を見る。
- cover PNG は byte 再現できないので再生成任せにせず保管する。

## 罠
- Drive の `stat` は cloud-only で 16MiB のプレースホルダを返す（読んで測る）。マウントに書けた≠上がった（rclone の md5 で照合）。アップロード中の読みは ECANCELED。[[reference_book_sources_drive_vault]]
- `delete-r2-objects --from-manifest-group` の保全判定は Drive 台帳の同 sha256 だけ（R2 台帳自身は循環し、未同期を消せた穴があった）。
- pre-commit を変えたら `npm run pre-commit:install`。忘れると commit が黙って止まる。
- 自動モードの分類器は R2 削除をサブエージェント経由でも止める。

## 軽量化の経緯（2026-08）
- 履歴は**単一 commit へ切り詰め**た。切り詰め前は `git bundle --all` を private R2 に保全。`.git` は partial clone（古い blame・checkout は origin から取るのでネットが要る）。
- 書き換えの作業は `git clone --bare`（`--mirror` は refs/pull まで取る）・1 push 2GiB 制限。
- `node_modules` が無いときは `npm install --legacy-peer-deps`（[[npm-ci-broken-use-legacy-peer-deps]]）。
- 2026-07-20 の退避で消えた autostash の画像最適化 20 ファイルは `~/doboku-note-autostash-backup-2026-07-20.patch`（要否は運営者の判断）。

関連: [[project_standards_chapters]] [[reference_quality_audit_system]]
