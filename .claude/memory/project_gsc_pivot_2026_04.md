---
name: project_gsc_pivot_2026_04
description: "GSC/SEO方針の統合記録。2026-04 内部施策打切り→2026-06 CTA最適化へ。AdSense有用性対策・GA4既定フィルタ・ピラー構造・コンテンツ復活(reference-materials)を含む／SEO判断: pos5-15のhubはseoTitle+リード文のクエリ整合だけで外科的に強化。impressions=0を即noindexにしない(季節性)。近接トピックは削除せず差別化+相互リンク"
metadata:
  type: project
---

2026-04-27 セッションの GSC 真因診断で確定した戦略方針。

> **2026-06-22 更新 — 前提失効**: index_ratio が 54%（4/27）→ **81.6%**（6/19 batch、`index-coverage-history.json` に反映済）に改善。+256 ページ追加後もむしろ上昇し、hygiene は redirect/404 とも 0。「ドメイン権威性の壁で半分未 index」という前提は失効した。流入減（impr 3 週 −30%・平均順位 23→37）の真因は ①新規ページ pos80-90 による blended 順位の希釈アーティファクト ②上位表示ページの CTR 欠落（pos5 で CTR0.5% 等）。打ち手の最優先は **CTR 最適化（seoTitle/description を実クエリ整合）**。被リンク/独自データは長期の天井上げで緊急度は下がった。真実源は [[reference_gsc_diagnosis_toolkit]] と docs/reference/gsc-management.md の 2026-06-22 ログ。以下の旧方針は歴史的記録として残す。

**Why**: ブランド月間 6.3 imp / 89% 幽霊ページ / referring_urls=0 が 99% という実データから、「ドメイン権威性不足 + 新規ドメイン待ち」が真因と確定。Issue #29 (内部リンク拡充) は実装としては正常（HTML 出力に内部リンク 82.5/ページ平均存在）だが、Google が認識・評価していない = 内部施策の効果限界。

**新方針**:
- Issue #29 (内部リンク拡充) は close 維持・追加施策しない
- Issue #160 (記述式独自データ) を Q2 最優先 — 独自性が権威性の核
- Issue #161 (SNS 自動投稿基盤) を Q2 中までに MVP — 外部被リンクの起点
- noindex 化は 2026-08 以降（受験期後）に再評価（Issue #171 close）
- KPI 変更: ex0 数値追跡 → PASS 件数の impressions/clicks 推移 + ブランド月間 imp

**How to apply**:
- GSC 数値（ex0/未登録）の悪化を見ても焦って内部施策を増やさない
- 「impressions=0 のページは"いま価値がない"のか"まだ評価されていない"のか」を必ず問う
- 新規ドメイン + 受験期前の文脈では後者が大半
- 効果検証は 2026-05-11 頃 + 受験期（6-7 月）後に集約

**廃止 / Close 済 Issue**:
- #29 内部リンク拡充 — 実装完了・効果限界
- #171 noindex 候補 — 時期尚早として close

**進行中**:
- #28 GSC Coverage Umbrella — 月次 PDCA 継続
- #160 総監記述式 思考パターン抽出 — Q2 最優先
- #161 SNS 自動投稿基盤 — Q2 MVP

**関連 commit**: `eb87d5c7` (診断ツール) `a0e33889` (生データ) `a4d27a48` `536047c5` (hub 強化)

**関連コメント**: Issue #28 の 2026-04-27 投稿 8 件

## 統合: AdSense「有用性の低いコンテンツ」対策（旧 adsense_low_value_2026_07・2026-07-04）
- 主因は非インデックス率: URL Inspection 全1,051 URL で265本(25%)が非インデックス。**内部品質スコア `quality-scores.json` の weighted は Google 索引判定と乖離する**（非インデックス薄層166本は全て weighted 2.2-3.0 で内部合格）→リライトの QA ゲートに weighted を使わない。判定は「本文実測字数＋独自散文密度」。画像クロップ・広告 CLS は主因でない。
- 内訳: W1=CEM 薄層キーワード166本（本丸）／W2=転職ガイド8本（権威性・鮮度が原因で審査問題でない）／W3-W7=過去問等の長尺重複（優先度最低）。
- 処置: 本文3,000字未満だった W1 薄層112本を全て3,000字超へリライト完了。**残る手番＝deploy→GSC sitemap 再送信＋主要 URL 手動索引登録→前回却下から2-4週空けて再申請**（SOP は docs/project/_archive/03_civil-adsense-resubmission.md:147-191）。
- リライト運用知見: サブエージェント・ストールの主因は WebFetch/WebSearch（会社PCプロキシ遮断）→web 禁止・既存参考 URL 維持を明示。keyword-rewriter に3ページ渡すとネスト委譲で遅延重複書込→「自身で直接編集しサブエージェントを spawn しない」と明示。巨大過去問ファイルの Read/grep もストール要因。キーバリュー表(項目|内容)は HIGH 違反→散文化。エージェント自己申告字数はマークアップ込みで2倍前後過大→frontmatter除去＋空白除去で計数。

## 統合: SEO 施策の恒久知見（旧 seo_phase1_phase2_2026_05）
- LCP: AdSense を `lazyOnload` に変更済み（`NEXT_PUBLIC_ADSENSE_EAGER=1` で即時ロールバック可）。`images.unoptimized:false` 化は Static Export 制約で実装不可。lab PSI のばらつき大→実効果は CrUX（28日後）で判断。
- 独自データ公開: `essay-keyword-frequency.json`・`/docs/pe-comprehensive-management-essay-data-2026`・`...-primary-statistics-2026`（R01-R07×280問 χ²=1.107＝正答番号偏りなし）。`llms.txt`＋`llms-full.txt`（`scripts/build/build-llms-txt.mjs` が生成。旧 build-llms-full.mjs は 2026-10-27 に削除）。2026-05-17 ベースライン: Bing 252/Direct 101/Google 77/OpenAI 45（AI 検索合計 61 ≒ Google の79%）。

## 統合: GA4 取得の既定フィルタ（旧 ga4_default_filter）
`fetch-ga4-data.mjs` は 2026-05-17 以降、既定で country=Japan＋参照スパム5件除外。生データが要るときだけ `--include-all`。〜2026-05-16 の記録（フィルタ前で5〜6倍値）と直接比較しない。スパム追加は `SPAM_REFERRAL_SOURCES` 配列へ。経緯は measurement-incidents.md 2026-04-26。

## 統合: ピラー構造と内部リンク（旧 pillar_architecture / issue29_internal_links）
- PE 5ピラー（経済性/人的資源/情報/安全/社会環境）は hub→pillar＋spoke→pillar が双方向化済み、過去問(H21〜R07・680問)がキーワード紐付け済みで `<RelatedExamQuestions>` 表示。過去問追加後は `npm run refresh-indexes`、ピラーへの導線は `PillarNavCard`（サイドバー・モバイル末尾）が出すので、新 PE keyword に本文の導線は足さない（本文へ「📘 学習ガイド」の引用を差し込む旧 add-pillar-backlinks.mjs は 2026-11-19 に削除）。Civil 5ピラーは過去問のキーワード紐付けが 0 件で過去問掲載は保留（再開は別 Issue・要設計）。
- Issue #29（内部リンク拡充）は PE keyword 648ページに `<RelatedKeywords>` を設置して完了・追加施策しない（`insert-keyword-relations` 手順は exam-backlinks SKILL）。既知の制約: pe-chapters.json 未登録の orphan（general-overview 等）は対象外／section 6.2 は意味的に異質なキーワードが混在し関連リンクが弱い→section 再編で改善。

## 統合: コンテンツ復活・reference-materials 分離（旧 content_resurrection・2026-04-19）
- 試験対策ハブの看板を薄めないため、設計便覧系5記事は独立カテゴリ `reference-materials`（`categories.json`・variant reference）に分離し **全て published:false**（旧 `civil-construction-1-reference-*` から 301）。実験 EXP-002 は paused（resume_criteria: 5記事の精度向上→再公開→新 baseline）。主戦場の civil-construction-1 / 総監の充実を優先。再公開は1記事で試験文脈最適化の雛形を作ってから展開。`ReferenceLinks`/`ExamContext` コンポーネントは 2026-06-25 に削除済み（再開時は git 履歴〜9b840f4e9 以前から再実装）。

**2026-10-11 サイト全体の検索診断**: 28 日のクリック 922（前 28 日 180）・indexed 81.6%。**Bing のクリックが Google の約 10 倍**で、2級の試験概要ガイドは Google 未登録なのに Bing では最大級の入口。施策の効果は Google と Bing の両方で読む（data/bing/snapshots）。AI 検索（ChatGPT 検索・Perplexity・Claude）のロボットは同日に robots.txt で許可へ変更（ADR 案B・学習用は拒否のまま・scripts/lib/robots-txt.mjs）。AI 参照元の基準は GA4 bot-audit の copilot.com 28 人・chatgpt.com 6 人（09-26〜10-09）。CTR 実験は EXP-020（2級二次）・EXP-021（総監の題名の型）。

## AdSense 再開（2026-11-06）
- 2026-08-26 の撤退を運営者判断で取り消し、新規アカウント `pub-8504035087322664`（dobokunotecom 想定）で再申請中。旧 doboku-note 用は `pub-7995274743017484`、Stats47 は `pub-9055416085403520`。
- 2026-11-06 に審査リクエスト済み（所有権はメタタグ `google-adsense-account` で確認）。AdSlot と広告スクリプトは承認まで入れない。
- out/ は 2026-11-06 に 18,177 → 11,935 件へ整理した: `__next._full.txt` を除外、章データは R2 配信、noindex は検索索引から除外、近畿版と同一の地域版 5 文書は章を近畿版へ統合。ビルドは 19,000 件超で失敗する。
- layout に `<script>` を直書きすると全ページに `__next._index.txt` が増え、Cloudflare Pages の 20,000 件上限を超える（20,778 件で実測）。広告スクリプトは Stats47 と同じく useEffect で読み込み、入れる前に out/ の件数を見る。
- 重複アカウント規約のリスクは運営者へ説明済み（同一受取人名は重複扱いになりうる）。

## hub強化とSEO判断（旧 feedback_hub_strengthening_approach）

## hub 強化は seoTitle + リード文の「クエリ整合」で外科的に
position 5-15 で頭打ちの hub は本文を大規模に書き直さず、**seoTitle + リード文（最初の200字）の検索クエリ整合**に絞る（2026-04-27 HIGH 2件 scraper, histogram + MEDIUM 1件 keyword-2026 で実施。本文は既に十分＝FAQ5・参考資料・図解あり。「動いてるものを壊さない」）。
1. 対象ページの実 GSC クエリを取得（`npm run fetch-gsc-data --dimension query --page <slug>`・90日・上位30）。
2. 主要クエリ（impr 上位1-3件）を確認し検索意図を判定（「○○とは」=定義+概要、「○○ 計算」=公式+例題）。
3. seoTitle を主要クエリに整合（複数クエリは「｜」区切り）。リード文先頭に「○○とは…」の定義を1文追加。本文は触らない（または最小限の追記）。
- **避ける**: 主要クエリと無関係な大規模リライト／タイトルの完全変更（既存の被リンク・評価を失う）／FAQ の追加削除。
- 例: scraper 旧「スクレーパ」→新「スクレーパとは｜3種類の特徴と運搬距離」（クエリ「スクレーパとは」8 imp）。histogram 旧「ヒストグラム・工程能力図」→新「工程能力図とは｜ヒストグラムとの違い・Cp Cpk」（「工程能力図」7 imp が最大）。
- **効果検証**: デプロイ2-4週後に GSC で position 変化を確認。impressions が下がっていない（クエリマッチ範囲が狭まっていない）ことを併記。改善判定＝position が1-3ポイント上昇＋impressions 横ばい以上。

## noindex 判断は時間軸とサイトライフサイクルを考慮
新規ドメイン＋季節性事業で「インデックス済＋過去N日 impressions=0」を機械的に「価値なし／noindex 化候補」と判定しない。大半は「まだ Google に評価されていない」ページ。
- **Why:** 2026-04-27、GSC API 診断後に「low-value 200-400ページの noindex 化」を推奨しユーザーに訂正された。doboku-note は v1.0 立ち上げ後3ヶ月の新規ドメイン、主戦場は6-7月の受験期。ピーク前の4月に noindex 化すると受験期流入を捨てる。真因はドメイン権威性不足で noindex で権威は上がらない。noindex 解除後の再インデックスは数週〜数ヶ月で誤判定コストが高い。
- **How to apply:** 「いま価値が無い」のか「まだ評価されていない」のかを問う。後者が大半＝即 noindex は推奨しない。代替: ①何もしない（権威性を待つ）②既存 hub 強化 ③外部被リンク獲得 ④独自データ構築。noindex 判断はピーク後（受験期後の8-9月）の実データを見てから。

## 近接トピックは削除せず差別化＋相互リンク（2026-06-02）
近接トピックの複数ページを見つけても安易に「重複→削除/301統合」しない。切り口（intent / seoTitle）が違えば差別化シグナル＋相互リンクでクラスタ化して両方活かす。
- **Why:** 検索カニバリの実害は「同一クエリで正面競合」したときだけ。切り口が分かれ相互リンクされていれば両立し検索面積（impressions）も増える。Civil の guide-grade-comparison / guide-1-vs-2 / study-method / study-plan / 年収トリオは seoTitle と SeeAlso/RelatedKeywords で既に差別化済みクラスタだったのに、当初「一律削除」案を出しユーザーに是正された。
- **How to apply:** (1) seoTitle・狙うクエリ・相互リンクを精査（既に住み分け済みでないか）(2) 切り口が違えば差別化補強（shortTitle 衝突解消・cross-link）で残す。同一クエリの正面競合が**実データ（GSC）で確認**できて初めて canonical 選定＋301を検討 (3) live・indexed ページの削除/統合は SEO 影響大＝自動実行せず必ず承認。未デプロイの自作重複のみ即削除可。戦略の真実源 `docs/project/04_運営/03_seo-note-synergy-strategy.md`。関連: [[feedback_sns_docs_url_flat_slug]]
