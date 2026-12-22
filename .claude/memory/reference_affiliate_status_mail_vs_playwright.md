---
name: reference_affiliate_status_mail_vs_playwright
description: "アフィリ提携確認（mail/Playwright 二経路）と Gmail MCP の制約。A8 は提携メールが来ない・取得失敗で --write しない・Gmail は MCP のみで接続は1アカウント（0件＝見えていないだけ）"
metadata:
  type: reference
---

正本は `.claude/knowledge/reference/affiliate-operations.md`。afb は 2026-12-20 に撤退（DN-1511）。照合・ログインを頼まない。

## Gmail（承認・否認のイベント）
- もしも: 承認メール本文に「●提携承認サイト：」が入る（snippet は宛名だけ。否認にサイト欄があるかは未確認）。
- A8: **個別の提携承認/否認メールは来ない** → Playwright 必須。宛名が stats47（「統計で見る都道府県」）のことがある。

## Playwright（現在状態）
- `npm run affiliate:status`（read-only・`--write` で反映・`--asp`）。ログインは人間（未ログインは最大 10 分待つ）。
- **セッション切れは偽の none になる**（2026-08-03、A8 の失効で approved 4 件を none と誤検出。サイト帰属 assert では防げない）。`--write` は一覧が正しく取れたときだけ。0 件や極端に少ない結果は故障を疑う。
- A8 は口座単位（`a25050375786`）でサイト切替なし。ヘッダーのサイト名が stats47 表示なのは正常。
- A8 の a8mat が今も発行中かは `/program/create-link?programId=<sID>`（保存 state を headless で開ける。先に `npm run auth:status -- --service a8`）。掲載サイトは doboku-note を確認し、`素材ID：` で切ると素材ID と a8mat の第4トークンが対応する。ピクセルのホスト番号は毎回変わるので a8mat で照合。**実リンク（px.a8.net）は踏まない**（クリック数を汚す）。
- もしも: `shop_site_id=672381`。プロモ詳細ページのタイトル直下バッジで判定（凡例やフィルタタブの全文検索は誤判定）。一覧は `limit=10`（100 は空になる）。

## Gmail は MCP コネクタでだけ読める
- Playwright では Google の自動化検知でブロックされる。ツール ID はセッションごとに変わるので ToolSearch で引く。迷惑メール・ゴミ箱は `in:anywhere` + `includeTrash`。
- **接続は `uruhayato373` の 1 アカウントだけ**。ココナラの取引通知・出品取り下げ通知は `dobokunotecom` に届くので MCP では原理的に見えない（2026-08-12 の取り下げは 0 件で、実体はココナラのメッセージ）。**MCP の 0 件を「来ていない」と報告せず**、宛先を確かめてサービス側の実体（ココナラのメッセージ・`npm run coconala-orders`）を見る（[[feedback_gate_zero_coverage_false_pass]]）。
- フィルタ作成はセッションに公開されていない（2026-08-17 実測）。人が Gmail UI で作る。
- 正本: `playwright-auth-profiles.md`、`coconala-operations.md` §3-1。
