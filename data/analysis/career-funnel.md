# キャリアファネル基線レポート

生成: 2026-12-16T00:39:06.619Z

> [!warning]
> GA4 と GSC は取得遅延が違うため**窓が一致しない**。出所を跨いで CTR や EPC を割らないこと。
> GA4 2026-11-18〜2026-12-15 ／ GSC 2026-11-15〜2026-12-12

## 実検査の内訳

_「異常 0 件」と「1 件も検査していない」を区別するための欄（CLAUDE.md §9）。_

| 対象 | 件数 |
|---|---|
| docMetaIndexTotal | 1896 |
| careerArticles | 49 |
| siteMdxScanned | 1936 |
| extraLinkSourcesScanned | 1 |
| gscRowsTotal | 8934 |
| gscRowsMatchedCareer | 296 |
| ga4LabelRowsMatched | 19 |
| ga4PlacementRowsMatched | 39 |
| careerArticlesInGa4Top | 21 |
| noteCareerArticles | 24 |

## WARN

- 入力欠落 1 件: afb（CI の fetch-metrics 供給を確認する）
- 窓が不一致（GA4 2026-11-18〜2026-12-15 / GSC 2026-11-15〜2026-12-12）。取得元の遅延差なので異常ではないが、出所を跨いで CTR/EPC を割らないこと
- ページ別のクリック 8 件がどの配置ルールにも当たらない（撤去前の面・ラベル未登録・ページ不明。unattributed.top を見る）

## 漏斗

### 1. 高意図 query（GSC 窓）

表示 755 ／ クリック 10

語彙: 転職・辞めたい・やめたい・年収・市場価値・評判・口コミ・エージェント・求人・ホワイト・公務員・発注者支援

| query | 表示 | クリック | 順位 |
|---|---|---|---|
| 公務員 土木 年収 | 48 | 0 | 18.9 |
| 技術士 実務経験 公務員 | 40 | 0 | 8.5 |
| 建築施工管理技士 50代 転職 厳しい | 32 | 0 | 9.5 |
| 公務員 土木 転職 後悔 | 27 | 1 | 9.8 |
| 施工管理 転職エージェント | 23 | 0 | 56.0 |
| 施工管理 転職エージェント おすすめ | 23 | 0 | 66.6 |
| 土木 公務員 年収 | 23 | 0 | 5.4 |
| rccm 受験資格 公務員 | 23 | 0 | 8.1 |
| rccm 公務員 | 20 | 1 | 9.0 |
| 施工管理 転職サイト おすすめ | 17 | 0 | 31.4 |
| 土木公務員 資格 | 16 | 1 | 5.9 |
| 建設 転職 エージェント 評判 | 15 | 0 | 43.8 |
| 土木公務員 年収 | 15 | 0 | 6.8 |
| 公務員 土木 資格 おすすめ | 14 | 2 | 4.0 |
| 施工管理転職エージェント | 14 | 0 | 61.3 |

### 2. キャリアページの流入（GA4 窓）

GA4 上位ページに入った career 記事: 21 / 49 本

### 3. 柱ごとの検索と内部リンク

_被リンクは literal リンクの本数であり、実際の遷移ではない。回遊の実測ではなく構造の proxy。_

| 柱 | 記事 | GSC 表示 | GSC クリック | 被リンク |
|---|---|---|---|---|
| career-path | 22 | 423 | 3 | 77 |
| market-value | 12 | 347 | 4 | 56 |
| service-choice | 5 | 160 | 0 | 12 |
| quit | 5 | 41 | 1 | 14 |
| application | 5 | 158 | 0 | 14 |

### 4. affiliate CTA（GA4 窓）

表示 141689 ／ クリック 52 ／ CTR 0.04%

| placement | 表示 | クリック | CTR |
|---|---|---|---|
| article-banner | 37049 | 30 | 0.08% |
| article-banner-2 | 26632 | 3 | 0.01% |
| article-rail | 23465 | 8 | 0.03% |
| article-rail-2 | 20498 | 2 | 0.01% |
| article-banner-end | 12493 | 4 | 0.03% |
| article-banner-3 | 6336 | 1 | 0.02% |
| article-rail-3 | 3479 | 2 | 0.06% |
| article-rail-4 | 2215 | 0 | 0.00% |
| standards-rail | 1507 | 0 | 0.00% |
| standards-rail-2 | 1215 | 0 | 0.00% |
| category-sidebar | 1137 | 0 | 0.00% |
| standards-list-rail | 875 | 0 | 0.00% |
| category-mobile | 831 | 0 | 0.00% |
| standards-inline | 739 | 0 | 0.00% |
| standards-list-end | 612 | 0 | 0.00% |
| standards-rail-fill | 497 | 0 | 0.00% |
| standards-inline-2 | 425 | 0 | 0.00% |
| tool-end | 377 | 2 | 0.53% |
| standards-end | 291 | 0 | 0.00% |
| standards-list-rail-2 | 277 | 0 | 0.00% |
| standards-inline-3 | 260 | 0 | 0.00% |
| search-rail | 207 | 0 | 0.00% |
| standards-rail-3 | 152 | 0 | 0.00% |
| topic-rail | 59 | 0 | 0.00% |
| home-section | 38 | 0 | 0.00% |
| topic-end | 11 | 0 | 0.00% |
| tool-inline | 4 | 0 | 0.00% |
| article-mid | 3 | 0 | 0.00% |
| article-inline | 2 | 0 | 0.00% |
| article-rail-fill | 2 | 0 | 0.00% |
| category-rail-fill | 1 | 0 | 0.00% |

| label | 表示 | クリック |
|---|---|---|
| BuildJob-sidebar | 63674 | 37 |
| DainishinsotsuNeo-sidebar | 23911 | 4 |
| RsgKensetsu-sidebar | 23822 | 3 |
| Constwork-sidebar | 17553 | 3 |
| KensetsuJobs-sidebar | 4337 | 1 |
| DXConsulting-sidebar | 4276 | 2 |
| MyVisionAgent-sidebar | 3167 | 0 |
| NewMA-sidebar | 518 | 2 |
| SamuraiJob-sidebar | 386 | 0 |
| KenchikuTenshoku-sidebar | 40 | 0 |
| ビルドジョブ | 4 | 0 |
| コンストワーク | 1 | 0 |

配置ルール別（2026-11-18〜2026-12-15・ページ別からルールを一意に決めた数字）

| ルール | 案件 | 面 | 表示 | クリック | 分けられない表示/クリック |
|---|---|---|---|---|---|
| PL-0008 | dx-consulting | category-sidebar | 53 | 0 | 0/0 |
| PL-0009 | dx-consulting | category-mobile | 25 | 0 | 0/0 |
| PL-0010 | buildjob | career-tool | 0 | 0 | 0/0 |
| PL-0016 | buildjob | category-sidebar | 533 | 0 | 0/0 |
| PL-0017 | buildjob | category-mobile | 418 | 0 | 0/0 |
| PL-0023 | kensetsu-jobs | category-sidebar | 3 | 0 | 0/0 |
| PL-0024 | kensetsu-jobs | category-mobile | 0 | 0 | 0/0 |
| PL-0027 | buildjob | category-sidebar | 1 | 0 | 0/0 |
| PL-0028 | buildjob | category-mobile | 0 | 0 | 0/0 |
| PL-0033 | buildjob | home-section | 23 | 0 | 0/0 |
| PL-0034 | buildjob | tool-inline | 4 | 0 | 0/0 |
| PL-0036 | buildjob | topic-end | 1 | 0 | 0/0 |
| PL-0037 | buildjob | tool-end | 263 | 1 | 0/0 |
| PL-0043 | buildjob | laws-list-end | 0 | 0 | 0/0 |
| PL-0048 | dx-consulting | category-sidebar | 1 | 0 | 0/0 |
| PL-0049 | dx-consulting | category-mobile | 0 | 0 | 0/0 |
| PL-0052 | buildjob | category-sidebar | 19 | 0 | 0/0 |
| PL-0053 | kenchiku-tenshoku | category-sidebar | 0 | 0 | 0/0 |
| PL-0054 | buildjob | category-mobile | 0 | 0 | 0/0 |
| PL-0055 | kenchiku-tenshoku | category-mobile | 0 | 0 | 0/0 |
| PL-0063 | dainishinsotsu-agent-neo | standards-list-end | 599 | 0 | 0/0 |
| PL-0065 | buildjob | standards-inline | 649 | 0 | 0/0 |
| PL-0066 | constwork | standards-inline-2 | 373 | 0 | 0/0 |
| PL-0067 | rsg-kensetsu | standards-inline-3 | 227 | 0 | 0/0 |
| PL-0068 | buildjob | standards-rail | 1345 | 0 | 0/0 |
| PL-0069 | kensetsu-jobs | standards-end | 256 | 0 | 0/0 |
| PL-0070 | buildjob | standards-list-rail | 845 | 0 | 0/0 |
| PL-0071 | kensetsu-jobs | standards-rail-2 | 1070 | 0 | 0/0 |
| PL-0072 | dainishinsotsu-agent-neo | standards-rail-3 | 131 | 0 | 0/0 |
| PL-0073 | dainishinsotsu-agent-neo | standards-list-rail-2 | 266 | 0 | 0/0 |
| PL-0074 | buildjob | article-banner | 11460 | 10 | 97/0 |
| PL-0075 | constwork | article-banner-2 | 8303 | 0 | 78/0 |
| PL-0076 | rsg-kensetsu | article-banner-3 | 603 | 0 | 34/0 |
| PL-0077 | buildjob | article-rail | 4930 | 3 | 0/0 |
| PL-0078 | rsg-kensetsu | article-rail-2 | 4231 | 0 | 0/0 |
| PL-0079 | dainishinsotsu-agent-neo | article-rail-3 | 245 | 0 | 0/0 |
| PL-0080 | kensetsu-jobs | article-rail-4 | 228 | 0 | 0/0 |
| PL-0083 | dainishinsotsu-agent-neo | article-banner-end | 4851 | 2 | 0/0 |
| PL-0084 | buildjob | article-banner | 2312 | 2 | 0/0 |
| PL-0085 | constwork | article-banner-2 | 916 | 0 | 0/0 |
| PL-0086 | rsg-kensetsu | article-banner-3 | 637 | 0 | 0/0 |
| PL-0087 | buildjob | article-rail | 3768 | 2 | 0/0 |
| PL-0088 | rsg-kensetsu | article-rail-2 | 3431 | 0 | 0/0 |
| PL-0089 | dainishinsotsu-agent-neo | article-rail-3 | 485 | 0 | 0/0 |
| PL-0090 | kensetsu-jobs | article-rail-4 | 59 | 0 | 0/0 |
| PL-0093 | dainishinsotsu-agent-neo | article-banner-end | 772 | 0 | 0/0 |
| PL-0094 | buildjob | article-banner | 550 | 0 | 0/0 |
| PL-0095 | dainishinsotsu-agent-neo | article-banner-2 | 412 | 0 | 0/0 |
| PL-0096 | constwork | article-banner-3 | 252 | 0 | 0/0 |
| PL-0097 | kensetsu-jobs | article-rail | 839 | 1 | 0/0 |
| PL-0098 | buildjob | article-rail-2 | 764 | 0 | 0/0 |
| PL-0099 | dainishinsotsu-agent-neo | article-rail-3 | 128 | 0 | 0/0 |
| PL-0100 | rsg-kensetsu | article-rail-4 | 123 | 0 | 0/0 |
| PL-0103 | rsg-kensetsu | article-banner-end | 221 | 0 | 0/0 |
| PL-0104 | buildjob | article-banner | 5 | 0 | 0/0 |
| PL-0105 | dainishinsotsu-agent-neo | article-banner-2 | 1 | 0 | 0/0 |
| PL-0106 | constwork | article-banner-3 | 0 | 0 | 0/0 |
| PL-0107 | buildjob | article-rail | 4 | 0 | 0/0 |
| PL-0108 | rsg-kensetsu | article-rail-2 | 3 | 0 | 0/0 |
| PL-0109 | dainishinsotsu-agent-neo | article-rail-3 | 0 | 0 | 0/0 |
| PL-0110 | kensetsu-jobs | article-rail-4 | 0 | 0 | 0/0 |
| PL-0113 | rsg-kensetsu | article-banner-end | 5 | 0 | 0/0 |
| PL-0114 | kenchiku-tenshoku | article-banner | 15 | 0 | 0/0 |
| PL-0115 | buildjob | article-banner-2 | 13 | 0 | 0/0 |
| PL-0116 | kenchiku-tenshoku | article-banner-3 | 4 | 0 | 0/0 |
| PL-0117 | kenchiku-tenshoku | article-rail | 20 | 0 | 0/0 |
| PL-0118 | buildjob | article-rail-2 | 3 | 0 | 0/0 |
| PL-0119 | rsg-kensetsu | article-rail-3 | 0 | 0 | 0/0 |
| PL-0123 | rsg-kensetsu | article-banner-end | 13 | 0 | 0/0 |
| PL-0124 | buildjob | article-banner | 2633 | 0 | 0/0 |
| PL-0125 | constwork | article-banner-2 | 1948 | 1 | 0/0 |
| PL-0126 | rsg-kensetsu | article-banner-3 | 388 | 0 | 0/0 |
| PL-0127 | buildjob | article-rail | 1687 | 1 | 0/0 |
| PL-0128 | rsg-kensetsu | article-rail-2 | 1505 | 0 | 0/0 |
| PL-0133 | buildjob | article-banner-end | 1130 | 0 | 0/0 |
| PL-0134 | buildjob | article-banner | 247 | 0 | 0/0 |
| PL-0135 | rsg-kensetsu | article-banner-2 | 189 | 0 | 0/0 |
| PL-0136 | buildjob | article-banner-3 | 91 | 0 | 0/0 |
| PL-0137 | buildjob | article-rail | 392 | 0 | 0/0 |
| PL-0138 | rsg-kensetsu | article-rail-2 | 262 | 0 | 0/0 |
| PL-0139 | dainishinsotsu-agent-neo | article-rail-3 | 19 | 0 | 0/0 |
| PL-0140 | kensetsu-jobs | article-rail-4 | 8 | 0 | 0/0 |
| PL-0143 | constwork | article-banner-end | 108 | 0 | 0/0 |
| PL-0144 | buildjob | article-banner | 811 | 0 | 9/0 |
| PL-0145 | rsg-kensetsu | article-banner-2 | 438 | 0 | 8/0 |
| PL-0146 | buildjob | article-banner-3 | 121 | 0 | 4/0 |
| PL-0147 | buildjob | article-rail | 1349 | 0 | 0/0 |
| PL-0148 | rsg-kensetsu | article-rail-2 | 1240 | 1 | 0/0 |
| PL-0153 | constwork | article-banner-end | 653 | 0 | 0/0 |
| PL-0154 | buildjob | article-banner | 16897 | 13 | 0/0 |
| PL-0155 | dainishinsotsu-agent-neo | article-banner-2 | 12677 | 2 | 0/0 |
| PL-0156 | rsg-kensetsu | article-banner-3 | 2959 | 1 | 0/0 |
| PL-0157 | buildjob | article-rail | 5643 | 1 | 0/0 |
| PL-0158 | rsg-kensetsu | article-rail-2 | 5104 | 0 | 0/0 |
| PL-0159 | dainishinsotsu-agent-neo | article-rail-3 | 1819 | 0 | 0/0 |
| PL-0160 | kensetsu-jobs | article-rail-4 | 1144 | 0 | 0/0 |
| PL-0163 | constwork | article-banner-end | 4198 | 1 | 0/0 |
| PL-0164 | dx-consulting | article-rail | 3244 | 0 | 0/0 |
| PL-0165 | myvision-agent | article-rail-2 | 2610 | 0 | 0/0 |
| PL-0166 | newma | article-rail-3 | 312 | 0 | 0/0 |
| PL-0167 | samurai-job | article-rail-4 | 220 | 0 | 0/0 |
| PL-0170 | samurai-job | article-banner-end | 111 | 0 | 0/0 |
| PL-0171 | dx-consulting | article-banner | 478 | 2 | 0/0 |
| PL-0172 | myvision-agent | article-banner-2 | 254 | 0 | 0/0 |
| PL-0173 | newma | article-banner-3 | 132 | 0 | 0/0 |
| PL-0174 | buildjob | topic-rail | 14 | 0 | 0/0 |
| PL-0175 | buildjob | search-rail | 37 | 0 | 0/0 |
| PL-0176 | buildjob | article-banner | 0 | 0 | 97/0 |
| PL-0177 | constwork | article-banner-2 | 0 | 0 | 78/0 |
| PL-0178 | rsg-kensetsu | article-banner-3 | 0 | 0 | 34/0 |
| PL-0179 | buildjob | article-banner | 0 | 0 | 9/0 |
| PL-0180 | rsg-kensetsu | article-banner-2 | 0 | 0 | 8/0 |
| PL-0181 | buildjob | article-banner-3 | 0 | 0 | 4/0 |
| PL-0182 | dx-consulting | article-banner | 0 | 0 | 0/0 |
| PL-0183 | myvision-agent | article-banner-2 | 0 | 0 | 0/0 |
| PL-0184 | newma | article-banner-3 | 0 | 0 | 0/0 |

クリックの出どころ（A8 の発生日と突き合わせる）

| 日付 | ページ | 案件 | 面 | ルール | クリック |
|---|---|---|---|---|---|
| 2026-12-07 | /exam/concrete-engineer/guide/r08-answers | buildjob | article-rail | PL-0077 | 1 |
| 2026-12-04 | /exam/surveyor/primary/r06 | buildjob | article-banner | — | 1 |
| 2026-12-03 | /practice/rebar-splice-selection | buildjob | article-rail | PL-0087 | 1 |
| 2026-12-03 | /practice/revetment-type-embedment | buildjob | article-rail | PL-0087 | 1 |
| 2026-12-02 | /exam/pe-comprehensive-management/past-exams/r04-primary | dx-consulting | article-banner | PL-0171 | 1 |
| 2026-12-02 | /practice/formwork-removal-timing | buildjob | article-banner | PL-0084 | 1 |
| 2026-12-01 | /exam/pe-comprehensive-management/guide/keyword-2026 | dx-consulting | article-banner | PL-0171 | 1 |
| 2026-11-30 | /exam/concrete-engineer/guide/r08-answers | buildjob | article-banner | PL-0074 | 2 |
| 2026-11-29 | /exam/concrete-chief-engineer/guide/r08-answers | constwork | article-banner-2 | PL-0125 | 1 |
| 2026-11-29 | /exam/concrete-engineer/guide/r08-answers | buildjob | article-banner | PL-0074 | 8 |
| 2026-11-29 | /exam/concrete-engineer/guide/r08-answers | dainishinsotsu-agent-neo | article-banner-end | PL-0083 | 2 |
| 2026-11-27 | /exam/concrete-chief-engineer | buildjob | article-banner | — | 1 |
| 2026-11-27 | /exam/concrete-chief-engineer/guide/overview | buildjob | article-rail | PL-0127 | 1 |
| 2026-11-27 | /exam/pe-first-stage/primary/r07-water-supply | buildjob | article-banner | PL-0154 | 1 |
| 2026-11-25 | /exam/civil-construction-2/secondary/r08 | kensetsu-jobs | article-rail | PL-0097 | 1 |
| 2026-11-25 | /practice/concrete-mix-acceptance | buildjob | article-banner | PL-0084 | 1 |
| 2026-11-24 | /exam/pavement/guide/overview | buildjob | article-rail | PL-0077 | 2 |
| 2026-11-24 | /exam/pe-first-stage/guide/r08-answers | buildjob | article-banner | PL-0154 | 2 |
| 2026-11-24 | /exam/pe-first-stage/guide/r08-answers | dainishinsotsu-agent-neo | article-banner-2 | PL-0155 | 1 |
| 2026-11-24 | /exam/pe-first-stage/guide/r08-answers | rsg-kensetsu | article-banner-3 | PL-0156 | 1 |
| 2026-11-23 | /exam/pe-first-stage/guide/r08-answers | buildjob | article-banner | PL-0154 | 2 |
| 2026-11-23 | /exam/pe-first-stage/guide/r08-answers | constwork | article-banner-end | PL-0163 | 1 |
| 2026-11-22 | /exam/pe-comprehensive-management/keywords/fool-proof | newma | article-rail-3 | — | 1 |
| 2026-11-22 | /exam/pe-comprehensive-management/keywords/load-capacity | newma | article-rail-3 | — | 1 |
| 2026-11-22 | /exam/pe-first-stage | buildjob | tool-end | — | 1 |
| 2026-11-22 | /exam/pe-first-stage | constwork | article-banner-end | — | 1 |
| 2026-11-22 | /exam/pe-first-stage/guide/r08-answers | buildjob | article-banner | PL-0154 | 7 |
| 2026-11-22 | /exam/pe-first-stage/guide/r08-answers | dainishinsotsu-agent-neo | article-banner-2 | PL-0155 | 1 |
| 2026-11-21 | /exam/pe-first-stage/primary/r07-basic | buildjob | article-banner | PL-0154 | 1 |
| 2026-11-21 | /tools/kakomon-quiz/pe-first-stage | buildjob | tool-end | PL-0037 | 1 |
| 2026-11-19 | /exam/pe-construction/guide/koutou-shiken | rsg-kensetsu | article-rail-2 | PL-0148 | 1 |
| 2026-11-19 | /exam/pe-first-stage/primary/r07-basic | buildjob | article-rail | PL-0157 | 1 |
| 2026-11-18 | /exam/concrete-chief-engineer | buildjob | article-banner | — | 1 |
| 2026-11-18 | /exam/concrete-chief-engineer | rsg-kensetsu | article-rail-2 | — | 1 |

### 5. A8 成果

成果の出どころ（A8 の成果別・1 成果 1 行。ページはクリックしたページ）

| クリック | 案件 | 状態 | 発生額 | ページ | 候補ルール |
|---|---|---|---|---|---|
| 2026-11-25 20:38 | coconala | 確定 | ¥100 | /links | — |
| 2026-10-05 10:37 | buildjob | キャンセル | ¥13534 | （不明・ページの URL を渡す前） | — |

窓内（2026-11・2026-12）: 発生 1 ／ 確定 1 ／ 確定報酬 ¥100
累計: 発生 3 ／ 確定 1 ／ 確定報酬 ¥100

_A8 管理画面のクリックは口座共用（stats47 と同居）のため分母に使わない。分母は GA4。_

### 6. afb 成果（公式 API）

afb: 未取得（fetch-afb-outcomes.mjs --commit が未実行、または fetch-metrics.yml が止まっている）

## 起票時基線からのずれ（±30% 超）

- affiliate 表示: 起票時 7370 → 今回 141689（1923%）
- affiliate クリック: 起票時 19 → 今回 52（274%）
- 高意図 query 表示: 起票時 7 → 今回 755（10786%）

## 記事台帳

| slug | 柱 | 公開 | GSC 表示 | クリック | 順位 | 被リンク | CTA |
|---|---|---|---|---|---|---|---|
| civil-construction-1-guide-career-agent-comparison | service-choice | ○ | 153 | 0 | 31.9 | 6 | 1 |
| civil-construction-1-guide-public-engineer-salary-table | market-value | ○ | 125 | 0 | 6.5 | 4 | 1 |
| civil-construction-2-guide-resume | application | ○ | 123 | 0 | 28.3 | 2 | 1 |
| civil-construction-1-guide-future | career-path | ○ | 119 | 3 | 20.7 | 1 | 1 |
| civil-construction-1-guide-career-path | career-path | ○ | 78 | 0 | 14.8 | 12 | 1 |
| civil-construction-1-guide-grade-comparison | market-value | ○ | 58 | 1 | 14.3 | 2 | 0 |
| civil-construction-1-guide-career-salary | market-value | ○ | 52 | 1 | 20.2 | 3 | 0 |
| civil-construction-1-guide-salary-by-role | market-value | ○ | 49 | 2 | 26 | 2 | 1 |
| civil-construction-1-guide-interview | application | ○ | 35 | 0 | 29.2 | 3 | 1 |
| civil-construction-1-guide-age-career | career-path | ○ | 32 | 0 | 9.5 | 0 | 1 |
| civil-construction-1-guide-quit-public-engineer | quit | ○ | 30 | 1 | 15.6 | 3 | 1 |
| civil-construction-1-guide-consultant | career-path | ○ | 27 | 0 | 13.6 | 3 | 1 |
| civil-construction-1-public-servant-merit | career-path | ○ | 26 | 0 | 24.9 | 7 | 0 |
| civil-construction-1-guide-company-types | career-path | ○ | 23 | 0 | 48.5 | 2 | 1 |
| civil-construction-1-guide-public-servant-or-private | career-path | ○ | 23 | 0 | 35.9 | 0 | 1 |
| pe-construction-fukugyou-dokuritsu | career-path | ○ | 23 | 0 | 21.4 | 0 | 0 |
| civil-construction-2-guide-haken-seishain | career-path | ○ | 21 | 0 | 25.4 | 1 | 1 |
| civil-construction-1-guide-allowance | market-value | ○ | 16 | 0 | 37.2 | 2 | 1 |
| civil-construction-1-guide-market-value | market-value | ○ | 16 | 0 | 13.6 | 15 | 1 |
| civil-construction-1-guide-women | career-path | ○ | 15 | 0 | 31.2 | 3 | 1 |
| civil-construction-2-guide-career | career-path | ○ | 15 | 0 | 51.5 | 12 | 1 |
| civil-construction-1-guide-public-servant | career-path | ○ | 11 | 0 | 16.3 | 4 | 1 |
| civil-construction-1-guide-salary-up | market-value | ○ | 11 | 0 | 26.7 | 13 | 1 |
| civil-construction-1-guide-after-pass | market-value | ○ | 8 | 0 | 19.8 | 1 | 0 |
| civil-construction-1-guide-quit-or-stay | quit | ○ | 8 | 0 | 37.9 | 7 | 1 |
| civil-construction-2-guide-salary | market-value | ○ | 8 | 0 | 28.9 | 5 | 1 |
| civil-construction-1-guide-career-agents | service-choice | ○ | 5 | 0 | 84 | 2 | 0 |
| civil-construction-1-guide-consultant-transition | career-path | ○ | 4 | 0 | 15.3 | 4 | 0 |
| civil-construction-2-guide-job-reality | career-path | ○ | 4 | 0 | 45 | 1 | 1 |
| civil-construction-1-guide-buildjob-review | service-choice | ○ | 2 | 0 | 26.5 | 1 | 1 |
| civil-construction-1-guide-career-cases | market-value | ○ | 2 | 0 | 5 | 1 | 2 |
| civil-construction-1-guide-public-engineer-exam-study | career-path | ○ | 2 | 0 | 13.5 | 3 | 1 |
| civil-construction-2-guide-after-pass | market-value | ○ | 2 | 0 | 10.5 | 1 | 0 |
| civil-construction-2-guide-quit-or-stay | quit | ○ | 2 | 0 | 20.5 | 2 | 1 |
| civil-construction-1-guide-quit-honne | quit | ○ | 1 | 0 | 37 | 0 | 1 |
| civil-construction-1-guide-career | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-career-consultation-before-quit | quit | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-1-guide-dx-jobs | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-hatchu-shien | career-path | ○ | 0 | 0 | — | 12 | 1 |
| civil-construction-1-guide-market-value-check | market-value | ○ | 0 | 0 | — | 7 | 2 |
| civil-construction-1-guide-resume | application | ○ | 0 | 0 | — | 6 | 1 |
| civil-construction-1-guide-timing | application | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-1-guide-white-company | application | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-buildjob-review | service-choice | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-career-agent-comparison | service-choice | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-2-guide-career-change | career-path | ○ | 0 | 0 | — | 3 | 1 |
| civil-construction-2-guide-young-career | career-path | ○ | 0 | 0 | — | 3 | 1 |
| pe-construction-guide-career | career-path | ○ | 0 | 0 | — | 4 | 1 |
| rccm-guide-career-value | career-path | ○ | 0 | 0 | — | 2 | 1 |

## note 側キャリア記事

| utmCampaign | 状態 | 価格 | noteId |
|---|---|---|---|
| civil-career-1kyu-value | published | free | n6c68d022a56a |
| civil-career-agent-comparison | published | free | ne49853deac96 |
| civil-career-agent-howto | published | free | n5a823955985c |
| civil-career-before-quit | published | free | n7a81ebf1cdc5 |
| civil-career-buildjob-review | published | free | na0f42fd52a51 |
| civil-career-failure-lessons | published | free | n96f94252c128 |
| civil-career-family-time | published | free | n45e5ec2f687e |
| civil-career-hatchusha-view | published | free | n85d4b322898b |
| civil-career-local-work | published | free | n01a775d6c669 |
| civil-career-offer-comparison | published | free | nf17ae9b9f3f7 |
| civil-career-pe-experience | published | free | ne747e39c0ba4 |
| civil-career-public-exam | published | free | n74574220cc9d |
| civil-career-public-quit-inventory | published | free | n844dc3ac8383 |
| civil-career-public-vs-private | published | free | n8b03a7de0c6b |
| civil-career-public-work-history | published | free | n433cce5f118f |
| civil-career-rccm-next | published | free | n619606e67f94 |
| civil-career-salary-difference | published | free | nfbff7b1469b6 |
| civil-career-salary-table | published | free | n523e6403a937 |
| civil-career-support-role | published | free | n266f0cdd99ef |
| civil-career-timing | published | free | n401905648243 |
| civil-career-urgency | published | free | n394a24392863 |
| civil-career-white-company | published | free | ne7284dacf78b |
| civil-career-work-history | published | free | ne990d6bf4ce1 |
| civil-career-young-next-role | published | free | ncb066fce826b |

