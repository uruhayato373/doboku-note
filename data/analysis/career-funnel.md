# キャリアファネル基線レポート

生成: 2027-01-01T01:46:54.106Z

> [!warning]
> GA4 と GSC は取得遅延が違うため**窓が一致しない**。出所を跨いで CTR や EPC を割らないこと。
> GA4 2026-12-04〜2026-12-31 ／ GSC 2026-12-01〜2026-12-28

## 実検査の内訳

_「異常 0 件」と「1 件も検査していない」を区別するための欄（CLAUDE.md §9）。_

| 対象 | 件数 |
|---|---|
| docMetaIndexTotal | 2209 |
| careerArticles | 51 |
| siteMdxScanned | 2250 |
| extraLinkSourcesScanned | 1 |
| gscRowsTotal | 7250 |
| gscRowsMatchedCareer | 251 |
| ga4LabelRowsMatched | 14 |
| ga4PlacementRowsMatched | 29 |
| careerArticlesInGa4Top | 25 |
| noteCareerArticles | 24 |

## WARN

- 入力欠落 1 件: afb（CI の fetch-metrics 供給を確認する）
- 窓が不一致（GA4 2026-12-04〜2026-12-31 / GSC 2026-12-01〜2026-12-28）。取得元の遅延差なので異常ではないが、出所を跨いで CTR/EPC を割らないこと
- ページ別のクリック 1 件がどの配置ルールにも当たらない（撤去前の面・ラベル未登録・ページ不明。unattributed.top を見る）

## 漏斗

### 1. 高意図 query（GSC 窓）

表示 503 ／ クリック 6

語彙: 転職・辞めたい・やめたい・年収・市場価値・評判・口コミ・エージェント・求人・ホワイト・公務員・発注者支援

| query | 表示 | クリック | 順位 |
|---|---|---|---|
| 技術士 実務経験 公務員 | 23 | 0 | 6.7 |
| 施工管理 転職サイト おすすめ | 22 | 0 | 30.4 |
| 建築施工管理技士 50代 転職 厳しい | 21 | 0 | 10.1 |
| 施工管理 転職エージェント | 21 | 0 | 54.0 |
| 公務員 土木 年収 | 19 | 0 | 23.5 |
| 公務員 土木 転職 後悔 | 19 | 0 | 11.4 |
| 公務員 土木 資格 おすすめ | 17 | 2 | 4.4 |
| 施工管理 転職エージェント おすすめ | 15 | 0 | 60.0 |
| rccm 受験資格 公務員 | 13 | 0 | 9.3 |
| 一級 土木施工管理技士 公務員 | 12 | 0 | 7.3 |
| 建築建設 転職エージェント おすすめ | 10 | 0 | 8.9 |
| 公務員土木年収 | 10 | 0 | 18.8 |
| 土木 公務員 資格 | 10 | 0 | 5.2 |
| 土木公務員 資格 | 10 | 0 | 3.9 |
| 施工管理転職エージェント | 9 | 0 | 52.9 |

### 2. キャリアページの流入（GA4 窓）

GA4 上位ページに入った career 記事: 25 / 51 本

### 3. 柱ごとの検索と内部リンク

_被リンクは literal リンクの本数であり、実際の遷移ではない。回遊の実測ではなく構造の proxy。_

| 柱 | 記事 | GSC 表示 | GSC クリック | 被リンク |
|---|---|---|---|---|
| career-path | 23 | 268 | 0 | 86 |
| market-value | 13 | 163 | 1 | 77 |
| service-choice | 5 | 217 | 0 | 15 |
| quit | 5 | 28 | 0 | 14 |
| application | 5 | 101 | 0 | 15 |

### 4. affiliate CTA（GA4 窓）

表示 30382 ／ クリック 5 ／ CTR 0.02%

| placement | 表示 | クリック | CTR |
|---|---|---|---|
| article-rail | 12013 | 2 | 0.02% |
| article-rail-2 | 10069 | 1 | 0.01% |
| article-banner-end | 2510 | 0 | 0.00% |
| standards-rail | 1127 | 0 | 0.00% |
| standards-rail-2 | 898 | 0 | 0.00% |
| article-banner | 643 | 1 | 0.16% |
| category-sidebar | 629 | 0 | 0.00% |
| standards-list-rail | 550 | 0 | 0.00% |
| standards-list-end | 391 | 0 | 0.00% |
| article-banner-2 | 363 | 0 | 0.00% |
| standards-end | 216 | 0 | 0.00% |
| search-rail | 193 | 0 | 0.00% |
| category-mobile | 163 | 0 | 0.00% |
| standards-list-rail-2 | 162 | 0 | 0.00% |
| article-banner-3 | 139 | 0 | 0.00% |
| tool-end | 118 | 1 | 0.85% |
| topic-rail | 58 | 0 | 0.00% |
| standards-inline | 57 | 0 | 0.00% |
| standards-inline-2 | 34 | 0 | 0.00% |
| standards-inline-3 | 19 | 0 | 0.00% |
| home-section | 18 | 0 | 0.00% |
| topic-end | 8 | 0 | 0.00% |
| tool-inline | 2 | 0 | 0.00% |
| career-multi-register | 1 | 0 | 0.00% |
| laws-list-end | 1 | 0 | 0.00% |

| label | 表示 | クリック |
|---|---|---|
| BuildJob-sidebar | 12108 | 3 |
| RsgKensetsu-sidebar | 7090 | 0 |
| DXConsulting-sidebar | 3622 | 1 |
| MyVisionAgent-sidebar | 2706 | 1 |
| KensetsuJobs-sidebar | 1870 | 0 |
| DainishinsotsuNeo-sidebar | 1764 | 0 |
| Constwork-sidebar | 1062 | 0 |
| SamuraiJob-sidebar | 121 | 0 |
| KenchikuTenshoku-sidebar | 33 | 0 |
| NewMA-sidebar | 5 | 0 |
| ビルドジョブ | 1 | 0 |

配置ルール別（2026-12-04〜2026-12-31・ページ別からルールを一意に決めた数字）

| ルール | 案件 | 面 | 表示 | クリック | 分けられない表示/クリック |
|---|---|---|---|---|---|
| PL-0008 | dx-consulting | category-sidebar | 160 | 0 | 0/0 |
| PL-0009 | dx-consulting | category-mobile | 40 | 0 | 0/0 |
| PL-0010 | buildjob | career-tool | 0 | 0 | 0/0 |
| PL-0016 | buildjob | category-sidebar | 306 | 0 | 0/0 |
| PL-0017 | buildjob | category-mobile | 113 | 0 | 0/0 |
| PL-0023 | kensetsu-jobs | category-sidebar | 51 | 0 | 0/0 |
| PL-0024 | kensetsu-jobs | category-mobile | 2 | 0 | 0/0 |
| PL-0027 | buildjob | category-sidebar | 19 | 0 | 0/0 |
| PL-0028 | buildjob | category-mobile | 0 | 0 | 0/0 |
| PL-0033 | buildjob | home-section | 17 | 0 | 0/0 |
| PL-0034 | buildjob | tool-inline | 2 | 0 | 0/0 |
| PL-0036 | buildjob | topic-end | 8 | 0 | 0/0 |
| PL-0037 | buildjob | tool-end | 118 | 1 | 0/0 |
| PL-0043 | buildjob | laws-list-end | 1 | 0 | 0/0 |
| PL-0048 | dx-consulting | category-sidebar | 6 | 0 | 0/0 |
| PL-0049 | dx-consulting | category-mobile | 0 | 0 | 0/0 |
| PL-0052 | buildjob | category-sidebar | 68 | 0 | 0/0 |
| PL-0053 | kenchiku-tenshoku | category-sidebar | 0 | 0 | 0/0 |
| PL-0054 | buildjob | category-mobile | 6 | 0 | 0/0 |
| PL-0055 | kenchiku-tenshoku | category-mobile | 0 | 0 | 0/0 |
| PL-0063 | dainishinsotsu-agent-neo | standards-list-end | 391 | 0 | 0/0 |
| PL-0068 | buildjob | standards-rail | 1114 | 0 | 0/0 |
| PL-0069 | kensetsu-jobs | standards-end | 216 | 0 | 0/0 |
| PL-0070 | buildjob | standards-list-rail | 548 | 0 | 0/0 |
| PL-0071 | kensetsu-jobs | standards-rail-2 | 897 | 0 | 0/0 |
| PL-0073 | dainishinsotsu-agent-neo | standards-list-rail-2 | 162 | 0 | 0/0 |
| PL-0077 | buildjob | article-rail | 1948 | 1 | 0/0 |
| PL-0078 | rsg-kensetsu | article-rail-2 | 1415 | 0 | 0/0 |
| PL-0083 | dainishinsotsu-agent-neo | article-banner-end | 626 | 0 | 0/0 |
| PL-0087 | buildjob | article-rail | 3034 | 0 | 0/0 |
| PL-0088 | rsg-kensetsu | article-rail-2 | 2754 | 0 | 0/0 |
| PL-0093 | dainishinsotsu-agent-neo | article-banner-end | 539 | 0 | 0/0 |
| PL-0097 | kensetsu-jobs | article-rail | 702 | 0 | 0/0 |
| PL-0098 | buildjob | article-rail-2 | 623 | 0 | 0/0 |
| PL-0103 | rsg-kensetsu | article-banner-end | 175 | 0 | 0/0 |
| PL-0104 | buildjob | article-banner | 7 | 0 | 0/0 |
| PL-0105 | dainishinsotsu-agent-neo | article-banner-2 | 3 | 0 | 0/0 |
| PL-0106 | constwork | article-banner-3 | 0 | 0 | 0/0 |
| PL-0107 | buildjob | article-rail | 5 | 0 | 0/0 |
| PL-0108 | rsg-kensetsu | article-rail-2 | 5 | 0 | 0/0 |
| PL-0113 | rsg-kensetsu | article-banner-end | 5 | 0 | 0/0 |
| PL-0117 | kenchiku-tenshoku | article-rail | 30 | 0 | 0/0 |
| PL-0118 | buildjob | article-rail-2 | 7 | 0 | 0/0 |
| PL-0123 | rsg-kensetsu | article-banner-end | 13 | 0 | 0/0 |
| PL-0127 | buildjob | article-rail | 633 | 0 | 0/0 |
| PL-0128 | rsg-kensetsu | article-rail-2 | 557 | 0 | 0/0 |
| PL-0133 | buildjob | article-banner-end | 288 | 0 | 0/0 |
| PL-0137 | buildjob | article-rail | 388 | 0 | 0/0 |
| PL-0138 | rsg-kensetsu | article-rail-2 | 346 | 0 | 0/0 |
| PL-0143 | constwork | article-banner-end | 81 | 0 | 0/0 |
| PL-0147 | buildjob | article-rail | 1169 | 0 | 0/0 |
| PL-0148 | rsg-kensetsu | article-rail-2 | 1039 | 0 | 0/0 |
| PL-0153 | constwork | article-banner-end | 498 | 0 | 0/0 |
| PL-0157 | buildjob | article-rail | 714 | 0 | 0/0 |
| PL-0158 | rsg-kensetsu | article-rail-2 | 622 | 0 | 0/0 |
| PL-0163 | constwork | article-banner-end | 163 | 0 | 0/0 |
| PL-0164 | dx-consulting | article-rail | 3382 | 1 | 0/0 |
| PL-0165 | myvision-agent | article-rail-2 | 2693 | 1 | 0/0 |
| PL-0170 | samurai-job | article-banner-end | 120 | 0 | 0/0 |
| PL-0174 | buildjob | topic-rail | 56 | 0 | 0/0 |
| PL-0175 | buildjob | search-rail | 190 | 0 | 0/0 |
| PL-0176 | buildjob | article-banner | 91 | 0 | 0/0 |
| PL-0177 | constwork | article-banner-2 | 81 | 0 | 0/0 |
| PL-0178 | rsg-kensetsu | article-banner-3 | 39 | 0 | 0/0 |
| PL-0179 | buildjob | article-banner | 8 | 0 | 0/0 |
| PL-0180 | rsg-kensetsu | article-banner-2 | 9 | 0 | 0/0 |
| PL-0181 | buildjob | article-banner-3 | 2 | 0 | 0/0 |
| PL-0182 | dx-consulting | article-banner | 0 | 0 | 0/0 |
| PL-0183 | myvision-agent | article-banner-2 | 0 | 0 | 0/0 |
| PL-0184 | newma | article-banner-3 | 0 | 0 | 0/0 |

クリックの出どころ（A8 の発生日と突き合わせる）

| 日付 | ページ | 案件 | 面 | ルール | クリック |
|---|---|---|---|---|---|
| 2026-12-28 | /exam/pe-comprehensive-management/keywords/alarp-principle | dx-consulting | article-rail | PL-0164 | 1 |
| 2026-12-26 | /exam/pe-comprehensive-management/guide/exam-application-guide | myvision-agent | article-rail-2 | PL-0165 | 1 |
| 2026-12-21 | /tools/kakomon-quiz/pe-first-stage | buildjob | tool-end | PL-0037 | 1 |
| 2026-12-07 | /exam/concrete-engineer/guide/r08-answers | buildjob | article-rail | PL-0077 | 1 |
| 2026-12-04 | /exam/surveyor/primary/r06 | buildjob | article-banner | — | 1 |

### 5. A8 成果

成果の出どころ（A8 の成果別・1 成果 1 行。ページはクリックしたページ）

| クリック | 案件 | 状態 | 発生額 | ページ | 候補ルール |
|---|---|---|---|---|---|
| 2026-11-25 20:38 | coconala | 確定 | ¥100 | /links | — |
| 2026-10-05 10:37 | buildjob | キャンセル | ¥13534 | （不明・ページの URL を渡す前） | — |

窓内（2026-12）: 発生 0 ／ 確定 0 ／ 確定報酬 ¥0
累計: 発生 3 ／ 確定 1 ／ 確定報酬 ¥100

_A8 管理画面のクリックは口座共用（stats47 と同居）のため分母に使わない。分母は GA4。_

## 起票時基線からのずれ（±30% 超）

- affiliate 表示: 起票時 7370 → 今回 30382（412%）
- affiliate クリック: 起票時 19 → 今回 5（26%）
- 高意図 query 表示: 起票時 7 → 今回 503（7186%）

## 記事台帳

| slug | 柱 | 公開 | GSC 表示 | クリック | 順位 | 被リンク | CTA |
|---|---|---|---|---|---|---|---|
| civil-construction-1-guide-career-agent-comparison | service-choice | ○ | 183 | 0 | 27.4 | 9 | 1 |
| civil-construction-2-guide-resume | application | ○ | 80 | 0 | 28.3 | 2 | 1 |
| civil-construction-1-guide-future | career-path | ○ | 73 | 0 | 19.2 | 1 | 1 |
| civil-construction-1-guide-grade-comparison | market-value | ○ | 50 | 0 | 13.1 | 3 | 0 |
| civil-construction-1-guide-public-engineer-salary-table | market-value | ○ | 44 | 0 | 9 | 4 | 1 |
| civil-construction-2-guide-career | career-path | ○ | 44 | 0 | 54.3 | 13 | 1 |
| civil-construction-1-guide-career-agents | service-choice | ○ | 34 | 0 | 39.5 | 2 | 0 |
| civil-construction-1-public-servant-merit | career-path | ○ | 34 | 0 | 29.8 | 8 | 0 |
| civil-construction-1-guide-age-career | career-path | ○ | 21 | 0 | 10.1 | 0 | 1 |
| civil-construction-1-guide-interview | application | ○ | 21 | 0 | 24.1 | 3 | 1 |
| civil-construction-1-guide-quit-public-engineer | quit | ○ | 21 | 0 | 14.9 | 3 | 1 |
| pe-construction-fukugyou-dokuritsu | career-path | ○ | 21 | 0 | 27.1 | 0 | 0 |
| civil-construction-2-guide-haken-seishain | career-path | ○ | 17 | 0 | 27.4 | 1 | 1 |
| civil-construction-1-guide-after-pass | market-value | ○ | 16 | 1 | 22 | 4 | 0 |
| civil-construction-1-guide-company-types | career-path | ○ | 16 | 0 | 53.8 | 2 | 1 |
| civil-construction-2-guide-salary | market-value | ○ | 14 | 0 | 26.2 | 5 | 1 |
| civil-construction-1-guide-market-value | market-value | ○ | 12 | 0 | 18.3 | 14 | 1 |
| civil-construction-1-guide-salary-by-role | market-value | ○ | 12 | 0 | 28.9 | 2 | 1 |
| civil-construction-2-guide-job-reality | career-path | ○ | 11 | 0 | 28.4 | 1 | 1 |
| civil-construction-1-guide-public-servant | career-path | ○ | 8 | 0 | 23.9 | 5 | 1 |
| civil-construction-2-guide-after-pass | market-value | ○ | 8 | 0 | 32.1 | 5 | 0 |
| civil-construction-1-guide-public-servant-or-private | career-path | ○ | 7 | 0 | 34.9 | 2 | 1 |
| civil-construction-1-guide-consultant | career-path | ○ | 6 | 0 | 12.5 | 3 | 1 |
| civil-construction-1-guide-quit-or-stay | quit | ○ | 6 | 0 | 27.7 | 7 | 1 |
| civil-construction-1-guide-consultant-transition | career-path | ○ | 5 | 0 | 14.1 | 4 | 0 |
| civil-construction-1-guide-allowance | market-value | ○ | 4 | 0 | 36 | 2 | 1 |
| civil-construction-1-guide-hatchu-shien | career-path | ○ | 2 | 0 | 25.5 | 12 | 1 |
| civil-construction-1-guide-public-engineer-exam-comparison | career-path | ○ | 2 | 0 | 169 | 2 | 0 |
| civil-construction-1-guide-salary-up | market-value | ○ | 2 | 0 | 23 | 13 | 1 |
| civil-construction-1-guide-career-cases | market-value | ○ | 1 | 0 | 6 | 1 | 2 |
| civil-construction-1-guide-public-engineer-exam-study | career-path | ○ | 1 | 0 | 9 | 5 | 1 |
| civil-construction-2-guide-quit-or-stay | quit | ○ | 1 | 0 | 24 | 2 | 1 |
| civil-construction-1-guide-buildjob-review | service-choice | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-1-guide-career | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-career-consultation-before-quit | quit | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-1-guide-career-path | career-path | ○ | 0 | 0 | — | 12 | 1 |
| civil-construction-1-guide-career-salary | market-value | ○ | 0 | 0 | — | 2 | 0 |
| civil-construction-1-guide-dx-jobs | career-path | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-market-value-check | market-value | ○ | 0 | 0 | — | 20 | 2 |
| civil-construction-1-guide-quit-honne | quit | ○ | 0 | 0 | — | 0 | 1 |
| civil-construction-1-guide-resume | application | ○ | 0 | 0 | — | 7 | 1 |
| civil-construction-1-guide-timing | application | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-1-guide-white-company | application | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-1-guide-women | career-path | ○ | 0 | 0 | — | 3 | 1 |
| civil-construction-2-guide-buildjob-review | service-choice | ○ | 0 | 0 | — | 1 | 1 |
| civil-construction-2-guide-career-agent-comparison | service-choice | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-2-guide-career-change | career-path | ○ | 0 | 0 | — | 2 | 1 |
| civil-construction-2-guide-young-career | career-path | ○ | 0 | 0 | — | 3 | 1 |
| pe-construction-guide-after-pass | market-value | ○ | 0 | 0 | — | 2 | 0 |
| pe-construction-guide-career | career-path | ○ | 0 | 0 | — | 5 | 1 |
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

