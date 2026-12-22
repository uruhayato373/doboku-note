---
name: feedback_metrics_cicd_supplied
description: "計測はCI/CD供給のスナップショットが正。ローカルcreds未設定をブロッカー扱いしない。PSIはfield(CrUX)で判定・labは診断。GAはSSR描画のまま保つ／計測の仕組みを足す提案の前に、既存のデータで取れないかと、対象の規模を確かめる"
metadata:
  type: feedback
---

## 計測は CI 供給のスナップショットが正
`data/metrics/{ga4,gsc,psi}/` のコミット済みを読むのが既定（`fetch-metrics.yml`・`psi-audit.yml`。creds 不要）。
- ライブ fetch は creds と到達性のある環境だけの任意経路。会社 PC はプロキシで Google/Meta の API が遮断される。**creds 未設定を「計測基盤未整備」「ブロッカー」と書かない**（2026-06-05 に誤フレーミング）。2週分揃わない真の欠損時だけ「データ未取得」。外部 API はまず到達性を疑う（[[project_sns_v7_pivot]]）。

## PSI は field（CrUX p75）で判定・lab は診断
lab の単発値・単発差分で CRITICAL を立てない（field が FAST なら最大 Medium）。正本 measurement-incidents.md「lab と field の判定原則」と `config/psi-config.json` の `judgment`。
- 見る順: `field_data.LCP.category`→`lab_data.LCP_ms`→`lcp_element`（`loading="lazy"` の img なら `check-lcp-image-hints`）。
- **実験の目標指標も field で置く**（EXP-005 は lab を target にし、field は介入前から FAST で5週間追って判定不能）。

## GoogleAnalytics は SSR 描画のまま
`GoogleAnalytics.tsx` を `useState`/`useEffect` の client-gating にすると gtag が SSR HTML から消え本番の GA が全停止する（2026-07-03）。除外は描画でなく**呼び出し側**（インライン config と `src/lib/gtag.ts` の hostname ガード・fail-open）。検証は `curl https://doboku-note.com | grep -oE 'googletagmanager|G-8VXJ1RL1HG'` が非空。DebugView は `?debug_mode=1` だけでは有効にならない。

## 計測の仕組みを提案する前に
`data/` に同じ問いへ答える数字が無いか、件数が判断に足りるかを確かめる。2026-11-06、動画→note の転送ページを実装しかけ運営者に止められた（UTM の campaign で取れていて、規模も小さかった）。読者の導線に1手間足す仕組みは小規模だと離脱の害だけ残る。「note へ直接行ったクリックは取れない」は事実なので、数字はサイト経由分だけと明示する。
計測の状態は手で書かず `npm run metric-status`（取得元は `config/business-direction.json` の `dataSource`）。台帳の「未計測」よりこの結果を信じる。

関連: [[reference_ci_quality_gate_fixes]] [[feedback_gate_zero_coverage_false_pass]]
