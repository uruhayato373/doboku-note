---
name: reference_gsc_diagnosis_toolkit
description: "GSC の診断・操作。URL Inspection+Search Analytics の診断スクリプト群と判定の目安・GSC/GA4 を Playwright で操作する UI の罠（automationブロック/CSV=ZIP/scopeはURL）・登録リクエスト記録の罠"
metadata:
  type: reference
---

「インデックス未登録」「impressions 低下」は推測せず実データで診断する（内部リンク仮説で始めた調査が、実データで権威性の問題と分かった）。

## 流れ（使い方は各スクリプトの冒頭）
1. `scripts/search/extract-gsc-coverage-urls.mjs` で URL リスト（クォータ消費 0）
2. `npm run inspect-url -- --file <list>`（4 分割して並列可）
3. `npm run fetch-gsc-data -- --dimension page|query --days 90`（ブランドは `--query "doboku"`）
4. `scripts/search/analyze-gsc-coverage.mjs`（判定を自動出力）
5. 補助: `verify-html-links.mjs`・`build-noindex-candidates.mjs`・`analyze-hubs.mjs`

判定の目安: last_crawl null ≥50%＝クロールバジェット、page_fetch 成功 <80%＝SSR、canonical 不一致 ≥30%＝重複、referring 6+ なのに ex0 が多い／ブランド月間 imp<100＝権威性（内部施策は効かない）。URL 検査のバッチは 2026-10 から referring_urls を記録しない（単発 `--url` は出る）。
API: URL Inspection は 2000 URL/日。クロール統計と外部被リンクは API が無い。

## Playwright で GSC を操作する罠（`/google-search-growth`・`fetch-gsc-ui-csv.mjs`）
- Google は自動化を検知して本人ログインも弾く。`ignoreDefaultArgs:['--enable-automation']`＋`--disable-blink-features=AutomationControlled`＋`navigator.webdriver` を undefined（2FA/CAPTCHA は人間）。
- CSV は ZIP で、メンバー名が非 UTF-8 のため macOS の `unzip` が失敗する。`node:zlib` で名前に依存せず展開し、`https://` が最多のものを表にする。
- 理由行は非 ARIA の `td[data-string-value="<正式ラベル>"]`。
- scope も drill も URL 直指定（`&pages=ALL_SUBMITTED_URLS&sitemap`、`/index/drilldown?...&item_key=`）。ドリル判定は URL の `/drilldown`（理由ラベルは遷移後も残る）。
- allSubmittedPages に redirect/notFound/forbidden の行が無いのは正常。
- 会社 PC のプロキシで計測 API が遮断されてもブラウザは通る。

## 登録リクエストの記録の罠
`data/gsc/indexing-requests.json` は毎回上書き、`indexing-history.json` は追記（14 日クールダウンの判定はこちら）。origin より古いツリーで `gsc-indexing:request` を回してそのまま commit すると他の run が消える。origin の版に自分の run だけを足す。
