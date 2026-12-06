# キャリアファネル基線レポート

生成: 2026-12-06T01:44:21.393Z

> [!warning]
> GA4 と GSC は取得遅延が違うため**窓が一致しない**。出所を跨いで CTR や EPC を割らないこと。
> GA4 2026-11-08〜2026-12-05 ／ GSC 2026-11-05〜2026-12-02

## 実検査の内訳

_「異常 0 件」と「1 件も検査していない」を区別するための欄（CLAUDE.md §9）。_

| 対象 | 件数 |
|---|---|
| docMetaIndexTotal | 1634 |
| careerArticles | 46 |
| siteMdxScanned | 1674 |
| extraLinkSourcesScanned | 1 |
| gscRowsTotal | 7981 |
| gscRowsMatchedCareer | 252 |
| ga4LabelRowsMatched | 23 |
| ga4PlacementRowsMatched | 45 |
| careerArticlesInGa4Top | 25 |
| noteCareerArticles | 24 |

## WARN

- 入力欠落 1 件: afb（CI の fetch-metrics 供給を確認する）
- 窓が不一致（GA4 2026-11-08〜2026-12-05 / GSC 2026-11-05〜2026-12-02）。取得元の遅延差なので異常ではないが、出所を跨いで CTR/EPC を割らないこと
- ページ別のクリック 10 件がどの配置ルールにも当たらない（撤去前の面・ラベル未登録・ページ不明。unattributed.top を見る）

## 漏斗

### 1. 高意図 query（GSC 窓）

表示 747 ／ クリック 12

語彙: 転職・辞めたい・やめたい・年収・市場価値・評判・口コミ・エージェント・求人・ホワイト・公務員・発注者支援

| query | 表示 | クリック | 順位 |
|---|---|---|---|
| 公務員 土木 年収 | 59 | 0 | 15.7 |
| 技術士 実務経験 公務員 | 44 | 1 | 9.3 |
| 土木 公務員 年収 | 38 | 1 | 5.3 |
| 土木公務員 年収 | 27 | 0 | 4.9 |
| 公務員 土木 転職 後悔 | 26 | 1 | 9.2 |
| rccm 受験資格 公務員 | 24 | 0 | 7.7 |
| rccm 公務員 | 22 | 1 | 8.5 |
| 建築施工管理技士 50代 転職 厳しい | 22 | 0 | 9.6 |
| 土木公務員 資格 | 21 | 1 | 6.3 |
| 公務員 土木職 資格 | 17 | 0 | 6.9 |
| 施工管理 転職エージェント おすすめ | 15 | 0 | 71.1 |
| 1級建築施工管理技士 年収 | 14 | 1 | 18.4 |
| 施工管理 転職エージェント | 13 | 0 | 52.1 |
| 土木施工管理技士 年収 | 13 | 0 | 17.5 |
| 土木職 公務員 資格 | 13 | 0 | 7.2 |

### 2. キャリアページの流入（GA4 窓）

GA4 上位ページに入った career 記事: 25 / 46 本

### 3. 柱ごとの検索と内部リンク

_被リンクは literal リンクの本数であり、実際の遷移ではない。回遊の実測ではなく構造の proxy。_

| 柱 | 記事 | GSC 表示 | GSC クリック | 被リンク |
|---|---|---|---|---|
| career-path | 21 | 414 | 3 | 65 |
| market-value | 10 | 361 | 5 | 44 |
| service-choice | 5 | 93 | 0 | 10 |
| quit | 5 | 43 | 1 | 14 |
| application | 5 | 127 | 0 | 13 |

### 4. affiliate CTA（GA4 窓）

表示 149496 ／ クリック 63 ／ CTR 0.04%

| placement | 表示 | クリック | CTR |
|---|---|---|---|
| article-banner | 39731 | 32 | 0.08% |
| article-banner-2 | 28681 | 4 | 0.01% |
| article-rail | 20081 | 7 | 0.03% |
| article-rail-2 | 17879 | 2 | 0.01% |
| article-banner-end | 11826 | 4 | 0.03% |
| article-banner-3 | 7938 | 4 | 0.05% |
| article-rail-3 | 5090 | 2 | 0.04% |
| article-mid | 4134 | 2 | 0.05% |
| article-rail-4 | 3112 | 0 | 0.00% |
| category-sidebar | 1575 | 0 | 0.00% |
| category-mobile | 1124 | 0 | 0.00% |
| standards-rail | 1069 | 0 | 0.00% |
| standards-inline | 849 | 0 | 0.00% |
| standards-rail-2 | 843 | 0 | 0.00% |
| standards-rail-fill | 812 | 0 | 0.00% |
| standards-list-rail | 731 | 0 | 0.00% |
| tool-end | 638 | 4 | 0.63% |
| standards-list-end | 637 | 0 | 0.00% |
| standards-inline-2 | 487 | 0 | 0.00% |
| article-inline | 482 | 1 | 0.21% |
| standards-inline-3 | 303 | 0 | 0.00% |
| standards-end | 258 | 0 | 0.00% |
| article-rail-fill | 254 | 0 | 0.00% |
| standards-rail-3 | 252 | 0 | 0.00% |
| category-rail-fill | 237 | 0 | 0.00% |
| standards-list-rail-2 | 233 | 0 | 0.00% |
| search-rail | 127 | 0 | 0.00% |
| home-section | 62 | 1 | 1.61% |
| topic-rail | 28 | 0 | 0.00% |
| topic-end | 11 | 0 | 0.00% |
| tool-inline | 8 | 0 | 0.00% |
| standards-list-sidebar | 2 | 0 | 0.00% |
| standards-list-sidebar-2 | 1 | 0 | 0.00% |
| standards-list-sidebar-3 | 1 | 0 | 0.00% |

| label | 表示 | クリック |
|---|---|---|
| BuildJob-sidebar | 65012 | 38 |
| DainishinsotsuNeo-sidebar | 26339 | 5 |
| RsgKensetsu-sidebar | 24211 | 6 |
| Constwork-sidebar | 18152 | 3 |
| KensetsuJobs-sidebar | 4405 | 1 |
| ビルドジョブ | 3346 | 6 |
| DXConsulting-sidebar | 2961 | 2 |
| MyVisionAgent-sidebar | 2153 | 0 |
| コンストワーク | 1039 | 0 |
| NewMA-sidebar | 757 | 2 |
| SamuraiJob-sidebar | 482 | 0 |
| ハイクラス DX・コンサル転職 | 385 | 0 |

配置ルール別（2026-11-08〜2026-12-05・ページ別からルールを一意に決めた数字）

| ルール | 案件 | 面 | 表示 | クリック | 分けられない表示/クリック |
|---|---|---|---|---|---|
| PL-0002 | dx-consulting | article-mid | 311 | 0 | 0/0 |
| PL-0008 | dx-consulting | category-sidebar | 55 | 0 | 0/0 |
| PL-0009 | dx-consulting | category-mobile | 24 | 0 | 0/0 |
| PL-0010 | buildjob | career-tool | 0 | 0 | 0/0 |
| PL-0013 | buildjob | article-mid | 1486 | 2 | 0/0 |
| PL-0016 | buildjob | category-sidebar | 763 | 0 | 0/0 |
| PL-0017 | buildjob | category-mobile | 569 | 0 | 0/0 |
| PL-0018 | buildjob | article-mid | 0 | 0 | 0/0 |
| PL-0019 | buildjob | article-inline | 4 | 0 | 0/0 |
| PL-0020 | kensetsu-jobs | article-mid | 28 | 0 | 0/0 |
| PL-0021 | kensetsu-jobs | article-inline | 176 | 0 | 0/0 |
| PL-0023 | kensetsu-jobs | category-sidebar | 2 | 0 | 0/0 |
| PL-0024 | kensetsu-jobs | category-mobile | 0 | 0 | 0/0 |
| PL-0025 | buildjob | article-mid | 590 | 0 | 0/0 |
| PL-0027 | buildjob | category-sidebar | 1 | 0 | 0/0 |
| PL-0028 | buildjob | category-mobile | 0 | 0 | 0/0 |
| PL-0033 | buildjob | home-section | 33 | 1 | 0/0 |
| PL-0034 | buildjob | tool-inline | 8 | 0 | 0/0 |
| PL-0036 | buildjob | topic-end | 1 | 0 | 0/0 |
| PL-0037 | buildjob | tool-end | 432 | 2 | 0/0 |
| PL-0042 | buildjob | article-mid | 17 | 0 | 0/0 |
| PL-0043 | buildjob | laws-list-end | 0 | 0 | 0/0 |
| PL-0044 | buildjob | article-inline | 160 | 0 | 0/0 |
| PL-0045 | buildjob | article-mid | 74 | 0 | 0/0 |
| PL-0046 | dx-consulting | article-inline | 0 | 0 | 0/0 |
| PL-0047 | dx-consulting | article-mid | 28 | 0 | 0/0 |
| PL-0048 | dx-consulting | category-sidebar | 1 | 0 | 0/0 |
| PL-0049 | dx-consulting | category-mobile | 0 | 0 | 0/0 |
| PL-0050 | buildjob | article-mid | 79 | 0 | 0/0 |
| PL-0051 | kenchiku-tenshoku | article-mid | 15 | 0 | 0/0 |
| PL-0052 | buildjob | category-sidebar | 8 | 0 | 0/0 |
| PL-0053 | kenchiku-tenshoku | category-sidebar | 0 | 0 | 0/0 |
| PL-0054 | buildjob | category-mobile | 0 | 0 | 0/0 |
| PL-0055 | kenchiku-tenshoku | category-mobile | 0 | 0 | 0/0 |
| PL-0056 | buildjob | standards-sidebar | 0 | 0 | 0/0 |
| PL-0057 | rsg-kensetsu | standards-sidebar-2 | 0 | 0 | 0/0 |
| PL-0058 | kensetsu-jobs | standards-sidebar-3 | 0 | 0 | 0/0 |
| PL-0059 | buildjob | standards-end | 56 | 0 | 0/0 |
| PL-0060 | buildjob | standards-list-sidebar | 0 | 0 | 0/0 |
| PL-0061 | dainishinsotsu-agent-neo | standards-list-sidebar-2 | 0 | 0 | 0/0 |
| PL-0062 | rsg-kensetsu | standards-list-sidebar-3 | 0 | 0 | 0/0 |
| PL-0063 | dainishinsotsu-agent-neo | standards-list-end | 503 | 0 | 0/0 |
| PL-0064 | rsg-kensetsu | standards-inline | 3 | 0 | 0/0 |
| PL-0065 | buildjob | standards-inline | 737 | 0 | 0/0 |
| PL-0066 | constwork | standards-inline-2 | 423 | 0 | 0/0 |
| PL-0067 | rsg-kensetsu | standards-inline-3 | 260 | 0 | 0/0 |
| PL-0068 | buildjob | standards-rail | 930 | 0 | 0/0 |
| PL-0069 | kensetsu-jobs | standards-end | 166 | 0 | 0/0 |
| PL-0070 | buildjob | standards-list-rail | 706 | 0 | 0/0 |
| PL-0071 | kensetsu-jobs | standards-rail-2 | 718 | 0 | 0/0 |
| PL-0072 | dainishinsotsu-agent-neo | standards-rail-3 | 214 | 0 | 0/0 |
| PL-0073 | dainishinsotsu-agent-neo | standards-list-rail-2 | 225 | 0 | 0/0 |
| PL-0074 | buildjob | article-banner | 11634 | 10 | 64/0 |
| PL-0075 | constwork | article-banner-2 | 8442 | 0 | 50/0 |
| PL-0076 | rsg-kensetsu | article-banner-3 | 683 | 0 | 17/0 |
| PL-0077 | buildjob | article-rail | 4271 | 2 | 0/0 |
| PL-0078 | rsg-kensetsu | article-rail-2 | 3761 | 0 | 0/0 |
| PL-0079 | dainishinsotsu-agent-neo | article-rail-3 | 376 | 0 | 0/0 |
| PL-0080 | kensetsu-jobs | article-rail-4 | 331 | 0 | 0/0 |
| PL-0083 | dainishinsotsu-agent-neo | article-banner-end | 4611 | 2 | 0/0 |
| PL-0084 | buildjob | article-banner | 2682 | 2 | 0/0 |
| PL-0085 | constwork | article-banner-2 | 1219 | 0 | 0/0 |
| PL-0086 | rsg-kensetsu | article-banner-3 | 850 | 0 | 0/0 |
| PL-0087 | buildjob | article-rail | 2820 | 2 | 0/0 |
| PL-0088 | rsg-kensetsu | article-rail-2 | 2574 | 0 | 0/0 |
| PL-0089 | dainishinsotsu-agent-neo | article-rail-3 | 821 | 0 | 0/0 |
| PL-0090 | kensetsu-jobs | article-rail-4 | 145 | 0 | 0/0 |
| PL-0093 | dainishinsotsu-agent-neo | article-banner-end | 621 | 0 | 0/0 |
| PL-0094 | buildjob | article-banner | 674 | 0 | 0/0 |
| PL-0095 | dainishinsotsu-agent-neo | article-banner-2 | 506 | 0 | 0/0 |
| PL-0096 | constwork | article-banner-3 | 308 | 0 | 0/0 |
| PL-0097 | kensetsu-jobs | article-rail | 613 | 1 | 0/0 |
| PL-0098 | buildjob | article-rail-2 | 567 | 0 | 0/0 |
| PL-0099 | dainishinsotsu-agent-neo | article-rail-3 | 227 | 0 | 0/0 |
| PL-0100 | rsg-kensetsu | article-rail-4 | 201 | 0 | 0/0 |
| PL-0103 | rsg-kensetsu | article-banner-end | 165 | 0 | 0/0 |
| PL-0104 | buildjob | article-banner | 3 | 0 | 0/0 |
| PL-0105 | dainishinsotsu-agent-neo | article-banner-2 | 0 | 0 | 0/0 |
| PL-0106 | constwork | article-banner-3 | 0 | 0 | 0/0 |
| PL-0107 | buildjob | article-rail | 2 | 0 | 0/0 |
| PL-0108 | rsg-kensetsu | article-rail-2 | 1 | 0 | 0/0 |
| PL-0109 | dainishinsotsu-agent-neo | article-rail-3 | 0 | 0 | 0/0 |
| PL-0110 | kensetsu-jobs | article-rail-4 | 0 | 0 | 0/0 |
| PL-0113 | rsg-kensetsu | article-banner-end | 4 | 0 | 0/0 |
| PL-0114 | kenchiku-tenshoku | article-banner | 16 | 0 | 0/0 |
| PL-0115 | buildjob | article-banner-2 | 14 | 0 | 0/0 |
| PL-0116 | kenchiku-tenshoku | article-banner-3 | 4 | 0 | 0/0 |
| PL-0117 | kenchiku-tenshoku | article-rail | 11 | 0 | 0/0 |
| PL-0118 | buildjob | article-rail-2 | 4 | 0 | 0/0 |
| PL-0119 | rsg-kensetsu | article-rail-3 | 0 | 0 | 0/0 |
| PL-0123 | rsg-kensetsu | article-banner-end | 8 | 0 | 0/0 |
| PL-0124 | buildjob | article-banner | 2713 | 0 | 0/0 |
| PL-0125 | constwork | article-banner-2 | 2009 | 1 | 0/0 |
| PL-0126 | rsg-kensetsu | article-banner-3 | 440 | 2 | 0/0 |
| PL-0127 | buildjob | article-rail | 1462 | 1 | 0/0 |
| PL-0128 | rsg-kensetsu | article-rail-2 | 1311 | 0 | 0/0 |
| PL-0133 | buildjob | article-banner-end | 1005 | 0 | 0/0 |
| PL-0134 | buildjob | article-banner | 278 | 0 | 0/0 |
| PL-0135 | rsg-kensetsu | article-banner-2 | 213 | 0 | 0/0 |
| PL-0136 | buildjob | article-banner-3 | 99 | 0 | 0/0 |
| PL-0137 | buildjob | article-rail | 278 | 0 | 0/0 |
| PL-0138 | rsg-kensetsu | article-rail-2 | 162 | 0 | 0/0 |
| PL-0139 | dainishinsotsu-agent-neo | article-rail-3 | 28 | 0 | 0/0 |
| PL-0140 | kensetsu-jobs | article-rail-4 | 12 | 0 | 0/0 |
| PL-0143 | constwork | article-banner-end | 81 | 0 | 0/0 |
| PL-0144 | buildjob | article-banner | 969 | 0 | 9/0 |
| PL-0145 | rsg-kensetsu | article-banner-2 | 502 | 0 | 8/0 |
| PL-0146 | buildjob | article-banner-3 | 136 | 0 | 5/0 |
| PL-0147 | buildjob | article-rail | 1061 | 0 | 0/0 |
| PL-0148 | rsg-kensetsu | article-rail-2 | 959 | 1 | 0/0 |
| PL-0153 | constwork | article-banner-end | 481 | 0 | 0/0 |
| PL-0154 | buildjob | article-banner | 18106 | 15 | 0/0 |
| PL-0155 | dainishinsotsu-agent-neo | article-banner-2 | 13649 | 3 | 0/0 |
| PL-0156 | rsg-kensetsu | article-banner-3 | 3811 | 2 | 0/0 |
| PL-0157 | buildjob | article-rail | 6231 | 1 | 0/0 |
| PL-0158 | rsg-kensetsu | article-rail-2 | 5635 | 0 | 0/0 |
| PL-0159 | dainishinsotsu-agent-neo | article-rail-3 | 2521 | 0 | 0/0 |
| PL-0160 | kensetsu-jobs | article-rail-4 | 1530 | 0 | 0/0 |
| PL-0163 | constwork | article-banner-end | 4345 | 1 | 0/0 |
| PL-0164 | dx-consulting | article-rail | 1768 | 0 | 0/0 |
| PL-0165 | myvision-agent | article-rail-2 | 1581 | 0 | 0/0 |
| PL-0166 | newma | article-rail-3 | 468 | 0 | 0/0 |
| PL-0167 | samurai-job | article-rail-4 | 341 | 0 | 0/0 |
| PL-0170 | samurai-job | article-banner-end | 78 | 0 | 0/0 |
| PL-0171 | dx-consulting | article-banner | 636 | 2 | 0/0 |
| PL-0172 | myvision-agent | article-banner-2 | 330 | 0 | 0/0 |
| PL-0173 | newma | article-banner-3 | 184 | 0 | 0/0 |
| PL-0174 | buildjob | topic-rail | 6 | 0 | 0/0 |
| PL-0175 | buildjob | search-rail | 16 | 0 | 0/0 |
| PL-0176 | buildjob | article-banner | 0 | 0 | 64/0 |
| PL-0177 | constwork | article-banner-2 | 0 | 0 | 50/0 |
| PL-0178 | rsg-kensetsu | article-banner-3 | 0 | 0 | 17/0 |
| PL-0179 | buildjob | article-banner | 0 | 0 | 9/0 |
| PL-0180 | rsg-kensetsu | article-banner-2 | 0 | 0 | 8/0 |
| PL-0181 | buildjob | article-banner-3 | 0 | 0 | 5/0 |
| PL-0182 | dx-consulting | article-banner | 0 | 0 | 0/0 |
| PL-0183 | myvision-agent | article-banner-2 | 0 | 0 | 0/0 |
| PL-0184 | newma | article-banner-3 | 0 | 0 | 0/0 |

クリックの出どころ（A8 の発生日と突き合わせる）

| 日付 | ページ | 案件 | 面 | ルール | クリック |
|---|---|---|---|---|---|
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
| 2026-11-17 | /exam/pe-first-stage/primary/r03-water-supply | dainishinsotsu-agent-neo | article-banner-2 | PL-0155 | 1 |
| 2026-11-17 | /exam/pe-first-stage/primary/r05-basic | buildjob | article-banner | PL-0154 | 1 |
| 2026-11-17 | /exam/pe-first-stage/primary/r05-construction | buildjob | article-banner | PL-0154 | 1 |
| 2026-11-16 | /exam/concrete-chief-engineer/primary/construction | rsg-kensetsu | article-banner-3 | PL-0126 | 2 |
| 2026-11-16 | /exam/pe-first-stage/primary/r06-basic | rsg-kensetsu | article-banner-3 | PL-0156 | 1 |
| 2026-11-12 | /exam/pe-first-stage/primary/r07-construction | buildjob | tool-end | — | 1 |
| 2026-11-11 | / | buildjob | home-section | PL-0033 | 1 |
| 2026-11-11 | /exam/civil-construction-2/guide/r08-secondary-answers | buildjob | article-inline | — | 1 |
| 2026-11-11 | /exam/concrete-chief-engineer/guide/overview | buildjob | article-mid | PL-0013 | 1 |
| 2026-11-11 | /exam/pe-first-stage/primary/r01-retry-basic | buildjob | article-mid | PL-0013 | 1 |
| 2026-11-11 | /tools/kakomon-quiz/pe-first-stage | buildjob | tool-end | PL-0037 | 1 |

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

- affiliate 表示: 起票時 7370 → 今回 149496（2028%）
- affiliate クリック: 起票時 19 → 今回 63（332%）
- 高意図 query 表示: 起票時 7 → 今回 747（10671%）

## 記事台帳

| slug | 柱 | 公開 | GSC 表示 | クリック | 順位 | 被リンク | CTA |
|---|---|---|---|---|---|---|---|
| civil-construction-1-guide-public-engineer-salary-table | market-value | ○ | 174 | 1 | 5.2 | 3 | 1 |
| civil-construction-1-guide-future | career-path | ○ | 140 | 3 | 19.8 | 1 | 1 |
| civil-construction-2-guide-resume | application | ○ | 96 | 0 | 30 | 2 | 1 |
| civil-construction-1-guide-career-path | career-path | ○ | 88 | 0 | 16 | 12 | 1 |
| civil-construction-1-guide-career-agent-comparison | service-choice | ○ | 87 | 0 | 42.9 | 5 | 1 |
| civil-construction-1-guide-career-salary | market-value | ○ | 62 | 1 | 22.6 | 3 | 0 |
| civil-construction-1-guide-salary-by-role | market-value | ○ | 52 | 2 | 28.8 | 2 | 1 |
| civil-construction-1-guide-consultant | career-path | ○ | 31 | 0 | 15.4 | 2 | 1 |
| civil-construction-1-guide-quit-public-engineer | quit | ○ | 30 | 1 | 23.6 | 3 | 1 |
| civil-construction-1-public-servant-merit | career-path | ○ | 29 | 0 | 29.7 | 7 | 0 |
| civil-construction-1-guide-grade-comparison | market-value | ○ | 25 | 1 | 28.8 | 2 | 0 |
| civil-construction-1-guide-interview | application | ○ | 25 | 0 | 30.8 | 3 | 1 |
| civil-construction-1-guide-public-servant-or-private | career-path | ○ | 24 | 0 | 37.5 | 0 | 1 |
| civil-construction-1-guide-age-career | career-path | ○ | 22 | 0 | 9.6 | 0 | 1 |
| civil-construction-1-guide-company-types | career-path | ○ | 20 | 0 | 43.6 | 1 | 1 |
| civil-construction-1-guide-women | career-path | ○ | 19 | 0 | 35.4 | 3 | 1 |
| civil-construction-1-guide-market-value | market-value | ○ | 18 | 0 | 13.7 | 15 | 1 |
| civil-construction-1-guide-allowance | market-value | ○ | 17 | 0 | 40.3 | 0 | 1 |
| civil-construction-1-guide-public-servant | career-path | ○ | 13 | 0 | 35.9 | 4 | 1 |
| pe-construction-fukugyou-dokuritsu | career-path | ○ | 13 | 0 | 22 | 0 | 0 |
| civil-construction-2-guide-haken-seishain | career-path | ○ | 10 | 0 | 30.2 | 1 | 1 |
| civil-construction-1-guide-salary-up | market-value | ○ | 9 | 0 | 30.4 | 11 | 1 |
| civil-construction-1-guide-quit-honne | quit | ○ | 8 | 0 | 65.5 | 0 | 1 |
| civil-construction-1-guide-buildjob-review | service-choice | ○ | 6 | 0 | 37.5 | 1 | 1 |
| civil-construction-1-guide-resume | application | ○ | 6 | 0 | 63.8 | 6 | 1 |
| civil-construction-1-guide-quit-or-stay | quit | ○ | 4 | 0 | 59 | 7 | 1 |
| civil-construction-1-guide-career-cases | market-value | ○ | 2 | 0 | 5 | 1 | 2 |
| civil-construction-1-guide-public-engineer-exam-study | career-path | ○ | 2 | 0 | 13.5 | 3 | 1 |
| civil-construction-2-guide-job-reality | career-path | ○ | 2 | 0 | 67.5 | 1 | 1 |
| civil-construction-2-guide-salary | market-value | ○ | 2 | 0 | 28 | 4 | 1 |
| civil-construction-2-guide-career | career-path | ○ | 1 | 0 | 28 | 11 | 1 |
| civil-construction-2-guide-quit-or-stay | quit | ○ | 1 | 0 | 17 | 2 | 1 |
| civil-construction-1-guide-career | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-career-agents | service-choice | ○ | 0 | 0 | — | 2 | 0 |
| civil-construction-1-guide-career-consultation-before-quit | quit | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-1-guide-dx-jobs | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-hatchu-shien | career-path | ○ | 0 | 0 | — | 9 | 1 |
| civil-construction-1-guide-market-value-check | market-value | ○ | 0 | 0 | — | 3 | 2 |
| civil-construction-1-guide-timing | application | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-1-guide-white-company | application | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-buildjob-review | service-choice | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-career-agent-comparison | service-choice | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-career-change | career-path | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-2-guide-young-career | career-path | ○ | 0 | 0 | — | 2 | 1 |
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

