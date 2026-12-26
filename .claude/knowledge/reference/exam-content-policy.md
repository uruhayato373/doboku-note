---
title: 試験別コンテンツ整備方針 + レビュー視点
---

# 試験別コンテンツ整備方針 + レビュー視点

doboku-note は複数の資格試験を扱うが、試験ごとに「**何を / どこまで / どの粒度で書くか**」が異なる。デザインの一貫性は保ちつつ、コンテンツ密度・忠実性・出題反映度は試験ごとに方針を変える。

**いつ読むか**: PDF→MDX 変換時（`/pdf-to-mdx --exam {civil-construction-1|civil-construction-2|cem|general}`）、過去問変換時（`/exam-questions-import --exam {civil-primary|civil-primary-2|civil-secondary|civil-secondary-2|pe-primary}`）、品質レビュー時（`/improve-article --mode verify`, `/review`）、新資格追加時。

このファイルは **執筆フェーズ（Generator 側）** と **レビューフェーズ（Evaluator 側）** の両方の判断基準を統合している。

---

## Part 1: 執筆フェーズ — 試験別コンテンツ整備方針

### 試験別の整備方針差分

| 観点 | 1級土木 textbook | 1級土木 guide | 2級土木 guide | 2級土木 過去問 | 総監キーワード | 総監過去問 |
|---|---|---|---|---|---|---|
| **目的** | 教科書の電子化 | 出題傾向の要約 | 基礎範囲の解説（独自執筆） | 公開過去問の逐条解説 | キーワード集の概念解説 | 過去問の解説 |
| **真実源** | 教科書 PDF 原本 | 過去問+編集判断 | 過去問+編集判断（2級向け基礎） | 過去問 PDF | キーワード集2026 | 過去問 PDF |
| **コンテンツ密度** | 高（網羅95%以上） | 中（ポイント抽出） | 中（基礎重視） | 高（逐条+解説） | 低（要約中心） | 高（逐条+解説） |
| **典型的な長さ** | 5,000-15,000字 | 2,000-5,000字 | 2,000-4,000字 | 第1次3,000-5,000字 / 第2次4,000-8,000字 | 800-2,500字 | 3,000-8,000字 |
| **図の標準量** | 多数（断面・配筋・施工写真） | 少数（重要箇所のみ） | 少数（基礎の図のみ） | 原本準拠（あれば） | ほぼゼロ（テキスト中心） | 原本準拠（あれば） |
| **数式** | 頻出（W/C 比・配合・力学） | 限定的 | 基礎数式のみ | 問題文に応じて | 少ない | 問題文に応じて |
| **Generator スキル** | `/pdf-to-mdx --exam civil-construction-1` | 手動編集 | 手動編集 + `guide-rewriter`／`guide-qa` サイクル | `/exam-questions-import --exam {civil-primary-2\|civil-secondary-2}` | `/keyword-page` | `/pdf-to-mdx` `/pdf-to-mdx --exam cem` |
| **Evaluator エージェント** | `textbook-qa`（既存記事の校正は `article-proofreader`） | `guide-qa`（既存記事の校正は `article-proofreader`） | `guide-qa`・`article-proofreader` | `content-qa` | `keyword-qa` | `content-qa` |

**2級土木の補足**:
- **前期/後期の区分**: 2級は第1次が前期（6月）/後期（10月）の2回開催。過去問 MDX は `primary-{year}-{zenki\|kouki}` 命名（1級の `primary-{year}-{a\|b}` と命名規則が異なる）
- **guide 方針**: 1級ガイドの流用ではなく独自執筆（読者層・難易度が異なる、SEO 重複回避）。10本のコア guide（`guide-2-strategy`, `guide-2-experience-writing-basics` 等）を Phase 2 で整備
- **経験記述採点基準**: 1級より緩い（主任技術者視点）が、5要素（現場状況→課題→検討→処置→評価）の網羅は同水準で書く

### 試験別の判断ガイド

#### 1級土木 textbook（`group: textbook`）

- **整備の目標**: 元教科書 PDF をモバイルで読める形に電子化する
- **網羅率**: PDF の章節見出しを **95% 以上** カバーすること（切り捨てしない）
- **図**: PDF にある図はすべて取り込む。300dpi 以上、natural ≥ display を維持
- **数式・規格表**: 教科書通りに正確に転記。KaTeX で記述
- **執筆ツール**: `/pdf-to-mdx --exam civil-construction-1` を使い、Phase 5 で `/improve-article --mode verify` を必ず実行
- **専門土木編（2026-09-12 新設・`textbook_order` 700〜799）**: 元教科書に章が無い分野（鋼構造物・河川・砂防・ダム・トンネル・海岸港湾・鉄道地下構造物・上下水道）は、**サイトの過去問記事（exam-official）を主根拠に** Reader（gap brief・語句のみ）→ Writer（brief だけ）→ QA（5 軸＋一次資料照合）の分業で新規に書く。一般書（commercial-book）は原理の下支えに限り、数値は基準類（external-primary）で取り直す。規約は content-taxonomy.md §7

#### 1級土木 guide（`group: guide`）

- **整備の目標**: 過去問データに基づき、受験者が「ここを押さえれば得点できる」要点を抽出
- **網羅率**: 教科書全部ではなく、**頻出トピックのみ**（出題頻度表を冒頭に置く）
- **過去問バックリンク**: 主要セクションごとに対応する過去問へのリンクを張る（双方向）
- **図**: 重要な概念のみ図示。過剰に貼らない
- **執筆ツール**: 手動編集（Generator スキルなし）。テンプレートとしては `essay-exam-strategy` 等を参照

#### 過去問 共通: 原典視覚突合の必須化（最重要品質ゲート、2026-05-28 追加）

- **生成時ハルシネーション対策**: PDF→MDX 生成（特に一次選択式の画像ベース PDF）は**問題文・選択肢を捏造しやすい**。2級土木 過去問15本の初稿で約240箇所の相違（問題文取り違え・設問極性逆転・選択肢の意味反転・別問題混入）が発生
- **正解番号一致は品質保証にならない**: 正解番号が正答PDFと一致していても問題文・選択肢が捏造されているケースが多発。content-qa 構造採点（3.0満点でも問題文4問捏造の実例）・verify-pdf-mdx 網羅率でも検出不可
- **唯一の防御 = 全問原典視覚突合**: 生成後に問題 PDF を PyMuPDF で 250-300dpi 画像化し、問題文・選択肢・設問極性（適当な/適当でない）・正解・❌/✅ を1問ずつ照合。OCR品質に関わらず必須（公式PDFの R07 でも46問捏造）。詳細手順は `exam-questions-import/SKILL.md` Step 5.7、memory `feedback_exam_pdf_cross_reference`。照合の結果は問題台帳 `data/pastexams/questions/{資格}.json` に 1 問ずつ記録し（Step 5.8・`npm run check-past-exam-ledger` が CI で正答の不一致と ID の過不足を止める）。正答と ✅/❌ の食い違い（印の向き・記述①〜の解説の番号・解説の文と印）は `npm run check-answer-marks` が CI（quality:audit の `answer-marks`）で止める
- **PDF 取得時の年度確認**: 再配布サイト取得 PDF はファイル名と表紙年度の入替りがあり得る（2級R05/R06事例）。import 前に表紙年度を視覚確認。memory `feedback_pdf_filename_year_verify`

#### 1級土木 primary（`group: primary`、一次過去問）

- **整備の目標**: 公開済み一次検定 過去問を逐条解説する
- **構造**: 問題ごとに H2 `## 問題 No.N`、解答は `<details>` で開閉式、各問題に `<ExamPoint>` 1 個（最大 1 個）
- **ExamPoint ルール**: `summary` 30〜50 字（本質）、`items` は体言止め 1〜3 個（≤60 字、句読点禁止）。詳細は [content-principles.md §5「items の禁止パターン」](./content-principles.md) 参照
- **過去歴**: 旧 `migrate-civil-answer-style.mjs`（2026-11-19 に削除）の `generateExamPoint()` バグで約 1,440 個の壊れた items が生成された（2026-04-24）。修復は専用の Generator で 2026-05-16 に実施済み（2026-11-18 に退役）
- **執筆ツール**: 既存リライトは `past-exam-rewriter`、新規変換は `/pdf-to-mdx --exam civil-construction-1`

#### 1級土木 secondary（`group: secondary`、二次過去問）

- **整備の目標**: 公開済み二次検定 過去問の解答例・ポイント・各設問解説を補完する
- **構造**: 問題ごとに H2 `## 問題 N`、各問題に `<details>` ブロックで `### ポイント` → `### 解答例` → `<ExamPoint>`（最大 1 個）
- **参考文献区分**: 試験元 = 公益財団法人 全国建設研修センター（CECC）。過去問の利用条件と出典粒度は [reference-sources-policy.md §1](./reference-sources-policy.md#1-参考文献の区分) の `exam-official` に従う
- **問1 経験記述（1級・2級 共通）**: 詳細な「書き方ヒント」「解答例テーブル」は**置かない**（経験記述は希少コンテンツ＝note 過去問模範答案集 `civil-{1,2}-pastexam-essay` が売る価値。サイトで詳細な書き方を配るとカニバる）。`### ポイント`（5要素・失格回避の一般指針）は残し、その直後に `### 経験記述は「自分の答案」が合否を分ける` 導入段落＋記事中CTA `<MagazineCard id="civil-{1,2}-pastexam-essay" utmContent="secondary-r0X-q1" />` を問1直下に配置。メンバーシップ開始後はこのCTA位置を伴走導線に差し替える（`content/note/1級・2級土木/noteコンテンツ計画.md` §7.3）。**問2以降の択一・穴埋め・用語の客観解は `### 解答例` を維持**（コモディティ＝SEO/AdSense資産、カニバらない）。2026-06-09 方針確立（1級・2級 secondary-r03〜r07 全10ページ適用済）
- **出典表記**: ファイル末尾 `**関連コンテンツ**` の直前に `## 出典` セクション必須（内容は `exam-official` の規則に従う）
- **執筆ツール**: `civil-secondary-exam-writer` Generator サブエージェント（2026-05-16 起動、AdSense 再申請対応）
- **lint**: 9-12 で `## 問題` 数 > `<details>` 数（解答欠落）を機械検出

#### 総監キーワード（`group: keyword`）

- **整備の目標**: キーワード集2026 の各キーワードを **1 ページ 800-2,500 字** で完結させる
- **網羅率**: 教科書ではなくキーワード集を真実源とし、「冒頭定義 → サブ概念 → 総合技術監理における位置づけ → 参考資料」の構造で要約
- **コンポーネント原則**: ExamPoint 最大 2 個、参考資料は公的 + 民間の両方必須、過去問への双方向バックリンク
- **図**: 原則ゼロ。テキストとコンポーネントで表現
- **執筆ツール**: `/keyword-page` スキル
- **反映状況の監査**: 総監標準テキスト5管理と公開ページ（ハブ＋個別）の反映（A〜G）を突合する再監査は `npm run audit-pe-textbook-keyword-coverage`（read-only・決定的）。完全対応表と実装判断は `.claude/state/pe-textbook-keyword-coverage.json` を真実源とする

#### 総監ガイド（`group: guide`）

- **整備の目標**: 受験戦略・学習計画・俯瞰ハブとして、サイト内回遊と note 有料コンテンツへのコンバージョンを担う
- **網羅率**: 教材原典を網羅する必要はない。出題傾向・学習導線・5管理トレードオフ俯瞰など、独自編集の付加価値で構成
- **典型的な長さ**: 2,000-8,000 字（俯瞰系は長め、戦略系は短め）
- **構造**: キーワードページ専用セクション（`## 総合技術監理における位置づけ` / `## 参考資料` / `## 参考文献`）は **使用禁止**。末尾は Type-1「○○の選択肢」型（戦略・実務手順系）または Type-2「次のステップ」「関連リソース」型（俯瞰・分析系）。詳細は [content-principles.md §20](./content-principles.md)
- **外部リソース**: 公的資料への離脱を最小化（必要なら本文中インラインリンクで言及、末尾セクション化禁止）。コンバージョン地点として設計
- **執筆ツール**: 手動編集 + `group: guide` 品質サイクル（`guide-rewriter` 生成／`guide-qa` 評価／`guide-fact-checker` 事実照合）。末尾テンプレは [content-principles.md §20](./content-principles.md) 準拠
- **Evaluator**: 未割当（lint-mdx-mobile.mjs カテゴリ 12 で構造違反を機械検知。Phase 2 で `guide-qa` 検討）
- **lint**: 12-1（位置づけ混入）/ 12-2（参考資料・参考文献混入）/ 12-3（末尾 H2 が承認パターン外）

#### 総監過去問（`group: past-exam`）

- **整備の目標**: 公開済み過去問を逐条解説する
- **網羅率**: 設問単位で 100%（漏らさない）
- **構造**: 設問ごとに H2、解答・解説は `<details>` で開閉式。`<RelatedKeywords>` で関連キーワードへ
- **執筆ツール**: `/pdf-to-mdx` `/pdf-to-mdx --exam cem` `/pdf-to-mdx --exam civil-construction-1`
- **図版反映時の caption / alt**: **問題文に無い情報を一切追加しない**。構造・関係・分類など受験者が判断すべき情報を漏らさない。詳細・NG/OK 例は [.claude/knowledge/reference/image-policy.md §過去問図の caption / alt](./image-policy.md#過去問図の-caption--alt--問題文に無い情報を絶対に追加しない) 参照（2026-04-26 追加、Issue #128 起因）

---

## Part 2: レビューフェーズ — コンテンツ別レビュー視点

試験ごとに「正しい状態」の定義が異なるため、レビュー時に評価軸を自動で切り替える。新資格を追加する際の指針にもなる。

| 観点 | 総監キーワード（keyword-qa）| 1級土木 textbook（textbook-qa）| 1級土木 guide（guide-qa）|
|---|---|---|---|
| **真実源** | キーワード集2026 + content-principles.md | 元の教科書 PDF 原本（章節構造） | 複数 PDF を編集統合した記事 |
| **テキスト網羅性** | 不要（要約が正解） | **95% 以上必須**（教科書を切り捨てない） | 不要（出題範囲を抽出） |
| **図の標準量** | **ほぼゼロ**（テキスト中心） | **多数**（断面・配筋・施工写真） | 少なめ（重要箇所を図示） |
| **図の検証** | しない（False Positive 多発する） | **視覚比較 + 寸法 + 切れ・ノイズ検出** | あるものだけチェック |
| **コンポーネント原則** | ExamPoint 最大2個・特殊ルール多数 | 一般 MDX ルール（特殊なし） | guide 固有要素（出題頻度表など） |
| **数式** | 少ない | **頻出**（W/C 比・配合計算・力学） | 限定的 |
| **表** | 2軸比較のみ厳格 | **規格表・配合表など 4列以上も許容** | 出題頻度表 |
| **参考資料** | 公的＋民間の両方必須 | 教科書 PDF が原本 | 公的資料 + 過去問へのリンク |
| **過去問バックリンク** | 双方向必須 | 不要 | **過去問への誘導が重要** |
| **モバイル視認性** | review-mobile 厳格 | 図のレスポンシブが課題 | review-mobile 適用 |

**判定方法**: `/improve-article --mode verify` スキルが MDX の `category` と `group` から自動判定し、適切な Evaluator エージェントへ振り分ける（keyword-qa / textbook-qa / guide-qa / content-qa）。詳細は各エージェント定義 `.claude/agents/*.md` を参照。

**機械ルールの資格×種別マトリクス**: 上表の「表」「モバイル視認性」行など機械検知可能なルールの重大度・資格別の有効/無効は **`config/content-rules.json`** が SSOT（実装は `lint-mdx-mobile.mjs`）。例: 上表の「1級土木 textbook＝規格表・配合表など4列以上も許容」は同 config の `overrides.civil-construction-{1,2}.textbook` で 1-3/1-4 を無効化して機械化済み。**civil-construction-1 の `secondary` にも同免除を適用**（2026-07-10 品質サイクル決定）: 二次検定の解説/基礎ページ（secondary-*-basics 等）は textbook 転載の規格表（JIS A5308 17列・土量計算 12列・締固め機種 10列 等）を含み、箇条書き化すると 2 次元参照性を失うため。ただし**散文をセルに詰め込んだだけの表**（説明文 100〜200 字/セル）は免除対象でなくリライトで解体する。全量ラチェット（`npm run check-content-quality` / `quality:audit:ci`）が `fullScan` ルール群で新規違反を赤落ちさせ、既存違反は baseline で grandfather する。リライト優先度は `.claude/state/quality/latest-report.md`（GA4 人気度順）。

### 過去問の原典照合（単一正答が崩れたとき）

過去問（primary）で**単一正答が成立しない／複数正答に見える**ときは、`past-exam-qa` の内部照合（条文・統計ロジック）だけで断定せず、**必ず原典（実際の試験問題PDF）と照合**する。転記ミスは正答キーだけでなく、**設問文・全選択肢の本文そのものが別問題に化けている**ことがある（答え番号は合っているのに本文が別物＝civil-1 `primary-h27-a`/`primary-h28-a` の No.61 港則法で実証、2026-07-10）。`past-exam-rewriter` は本文化けを直せない（統計・条文推測での書き直しは捏造）ので、**親が原典照合して本文を差し替える**。

- **原典（civil-1 一次）**: 2026-10-10 に全年度（H26〜R08）の問題A/B と公式正答肢が Drive vault（`原資料PDF/過去問/１級土木施工管理技士/`）にそろった（掲載終了分は JCTC の Wayback 保存版と、許諾を明記した再配布 dobokujira.com）。1 問ごとの原典ファイル・ページ・公式正答は問題台帳 `data/pastexams/questions/civil-construction-1.json` の `source`・`answer` が正本。在庫は `data/pastexams/inventory.json`。
- **PDFの読み方**: WebFetch はPDFバイナリを読めない → 保存された PDF を `pdftotext -layout` で直読み。**正答肢表は画像テーブル** → `pdftoppm -png` で PNG 化して目視。
- **条文の許可/届出**: e-Gov はSPAで WebFetch 不可 → `hourei.net` / `lawplayer.com` の静的ミラーで条番号を確認。
- 詳細な失敗モードと入手経路は memory [[civil1-primary-answer-key-errors]]、進捗は `.claude/todo/backlog.md`「全資格 品質採点カバレッジ トラック」Phase2分類1。

---

### 解答速報ページを翌年度へ切り替える

年度ごとに別の記事にする。旧年度のページは書き換えず、URL も公開も残す（転送しない）。

1. 日程は `config/exam-calendar.json` の確定分だけを使う。台帳の `events` が前年度のままの間は、`ExamDateStatus` に新年度を指定しない。
2. 前年度の記事の型で `content/site/<資格>/guide-rNN-answers/article.mdx` を `published: false` で作る。状態は `unreleased`、前年度の正答・掲載日・訂正は持ち込まない。
3. 公開するときに `published: true`・`publishedAt` を入れ、旧年度のページに新年度へのリンクを 1 本足す。`tests/answer-status.test.mjs` の一覧に足して `npm run refresh-indexes`。

---

## Part 3: 全試験で共通のデザイン制約

→ 真実源は [content-authoring.md](./content-authoring.md)「全試験で共通のデザイン制約」（URL は検索意図別 `/exam/ /practice/ /standards/ /laws/ /topics/`）。分類の語彙（領域・記事型・タグ・テーマ）は [content-taxonomy.md](./content-taxonomy.md)。ここには複製しない。

---

## Part 4: 新資格を追加するときの手順

- **資格の正本に登録する（最初に行う）**: `config/qualification-registry.json` で `portfolio` を `active` にする（候補として既にあれば `candidate` から変える）。日程 `exam-calendar.json`・受験者数 `exam-stats.json`・出題形式 `exam-formats.json` の同 id を公式で照合し直して `checkedBy: self` にし、`scripts/checks/check-exam-calendar.mjs` の `expected` に公式日付を、`config/product-lineup.json` に資格の行（商品の分類先。試験区分は `exam-formats.json` の stages から自動で付くので書かない）を足す。四者の id の整合は `npm run check-exam-calendar` が止める。過去問を取得する資格は `config/past-exam-inventory.json` にも同じ id で年度の行を足す（整合と取得の催促は `npm run check-past-exam-inventory`。台帳に無い資格は検査しない）。展開を決める前の判断材料は `npm run qualification-market`（管理画面 戦略＞資格と市場＞展開の判断）、判断の記録は `docs/strategy/05_多資格展開戦略.md`。管理画面「資格と市場 ＞ 資格一覧」（`/strategy/qualifications`）で候補の日程・受験者数を確認できる
0. `src/config/categories.json` に entry を足し、`area`（exam / practice / standards / laws）と許可する `groups`（＝表示順）を宣言する。カテゴリページの表示の決まりは同じ entry の `layout` に書く（`view`＝ビュー・`sort`＝記事型の中の並べ替え・`ogpExamKey`＝OGP の外枠の色・`groupLabels`/`groupDescriptions`＝記事型の見出しと説明・`jumps`＝「学習を始める」。DN-0793。`tests/category-layout.test.mjs` が架空のカテゴリで確かめる）。コードに資格ごとの分岐を足さない。記事型の定義と許可表は [content-taxonomy.md](./content-taxonomy.md) §3（`npm run check-content-taxonomy` が強制）
1. Part 1 の「試験別の整備方針差分」表に新しい列を追加して整備方針を決定
2. Part 2 の「コンテンツ別レビュー視点」表にも対応する列を追加
3. 必要なら `{exam-id}-pdf-to-mdx`（Generator スキル）と `{exam-id}-qa`（Evaluator エージェント）を新設
4. `/review` のディスパッチ表（`.claude/skills/review/SKILL.md`）に行を追加
5. `/improve-article --mode verify` のルートテーブル（`.claude/skills/improve-article --mode verify/SKILL.md`）に行を追加
6. このファイル（exam-content-policy.md）と `agents-registry.md` を更新
7. **トップページの資格カードに追加**（公開＝サイトに出すなら必須）: `src/config/home-exam-cards.json` にカード（`slug`/`order`/`label`）を追加する。カードに出すのは名前だけで、説明文・試験日・件数は持たない（2026-10-02 に `en`/`subtitle`/`description`/`nextExam`/`stats` と `exam-schedule.ts` を消した。画面が描画していなかった）。試験日は `config/exam-calendar.json` が正本なので、新資格はそちらにも登録する。**ナビ（`categories.json`）と別管理**なのは、カードのコピーがナビ用と意図的に異なるため（例: ナビ「技術士第二次試験（建設部門）」⇄ カード「技術士（建設部門）」）。「どの資格をトップに出すか」は `categories.json` の `visible`（≠false）/`variant`（≠reference）が真実源で、両者の整合は `npm run check-home-exam-coverage`（pre-commit / CI ゲート）が強制する。**これを忘れると、公開済みコンテンツがあってもトップの資格カードに出ない**（2026-06-15 pe-first-stage 21本が該当＝ナビからのみ到達可能だった）。意図的にトップへ出さない資格は `categories.json` で `visible:false` にする。
8. **SNSリンクハブに追加**: `src/app/links/page.tsx` の `EXAM_CARDS` と `EXAM_GROUPS` に追加する。L2もくじ・商品が未整備ならサイト行だけを表示する。
9. **OGP 画像を生成**（公開前必須）: `npm run ogp -- --all`（未生成分のみ生成）→ 新規 `ogp.png` を pathspec commit。**新カテゴリは OGP が 0 枚から始まる**ため、これを忘れると `og:image` が R2 で 404 になり、**note / X / Facebook 等の外部リンクカードが生成されない**（2026-06-12 pe-construction で全114本が該当）。`published:false` のドラフトは仕様上スキップされる＝公開化（`published:true`）のタイミングで再実行する。`ogp.png` は `r2-sync.yml` の path フィルタ（`**/ogp.png`）経由で main push 時に R2 同期される。詳細 → [measurement-incidents.md](./measurement-incidents.md)「2026-06-12 OGP 404」
10. `src/components/docs/ArticleFooter.tsx` の資格別分岐を確認する（カテゴリページのビュー・並べ替え・見出しは 0 の `layout` に移した・DN-0793）。

### 新資格メモ: ITパスポート（`it-passport`、2026-12-11 展開中・受験ガイドと公開問題）

- groups = guide（試験概要・分野別の出題傾向・学習計画）と primary（IPA の公開問題。1 年度を分野で 3 本に分け `primary-rNN-{strategy,management,technology}`）。variant=pe（アイコン用。general はヘッダで資格扱いされない）/ テーマ色 `--exam-it-passport`（ブロンズ）。OGP は専用色を置くまで `common`。
- 公開問題は IPA が年 1 回（4 月頃）掲載する 100 問。使用は許諾不要・出典（年度・試験区分・問番号）を明記。問題 PDF は画像だけなので Vision の OCR からページ画像と見比べて転記し、正答は解答例 PDF と全問照合する。分野の境界は年度で違う（R08 は 問1〜34/35〜54/55〜100、R07・R06 は 問1〜35/36〜55/56〜100。`past-exam-ledger.mjs` の locate が持つ）。選択肢はア〜エ（`answer-marks.mjs` が記号を番号へ写す）。
- CBT で通年実施のため `exam-calendar.json` は日付なし（`periods.exam` だけ）。統計は IPA の統計情報で年度ごとに照合。シラバスは Ver.6.5、2027 年度に新制度（シラバス案 Ver.0.1）があり、出題範囲の言い切りは版を添える。
- 運営者は基本情報技術者・応用情報技術者に合格（`src/config/author.ts`）。ITパスポートの受験体験は書かない。note 商品はまだ無いので `check-magazine-cta-reachability` の PAGE_GATE_EXCLUDED に理由付きで置いている。

### 新資格メモ: 技術士 水産部門（`pe-fisheries`、2026-11-10 展開中へ昇格・ガイドのみ）

- groups = guide のみ（受験ガイド 4 本: 試験概要・必須科目I・選択科目・学習計画。上下水道と同じ構成・DN-1099）。variant=pe / テーマ色は総監・第一次と同じ濃紺（`--exam-pe`・OGP は `pe-comprehensive`）。専用色は note-cover-tokens.json に置くと記事 dir が無いので `check-note-cover-tokens` の dead-entry で落ちる。答案の note 原稿（DN-1098）ができたら専用色を足す。note 商品はまだ無いので 4 本は `magazine-cta-baseline.json` の zeroPage に理由付きで載せ、`exam-brand.ts` の ExamKey は商品を出すときに足す。
- 出題テーマの入力は `content/note/技術士水産部門/出題テーマ_R01-R08.md`（問題文は転載しない）。一次の専門科目（水産部門）16 回分 `pe-first-stage/*-fisheries` へは選択科目のガイドから一覧でつなぐ。
- 運営者は水産部門の合格者ではない。合格者・合格答案を名乗らない（`src/config/author.ts` の資格だけを書く）。

### 新資格メモ: 管工事施工管理技士（`pipe-work`、2026-11-04 展開中へ昇格・2026-12-22 に第一次検定の過去問を追加）

- groups = guide（受験ガイド: 試験概要・施工記述・工程表・学習計画）と primary（第一次検定の令和4〜8年度。1級は `primary-rNN-1kyu-a`・`-b`、2級は `primary-rNN-2kyu-zenki`・`-kouki`。問題文つき・問題台帳は `pipe-work-1`・`pipe-work-2`）。variant=civil / テーマ色 `--exam-pipe-work`（`#1d6a7a`・note カバーの管工事色と同一）。ExamKey は `pipe-work`、商品は `pipe-work-sekou-kijutsu-bank`（note 単品）を全ガイドの top CTA に置く。
- 第二次検定は令和6年度から「施工記述」（試験側が機器を指定）。問題文・図は転載せず、出題分析は `content/note/管工事/第二次検定-出題分析.md`。日程・受験者数は `exam-calendar.json` / `exam-stats.json`（JCTC 照合済み）。
- 運営者は 1級管工事施工管理技士で、技術士（上下水道部門）でもある。発注者として給水装置工事・排水設備の審査と占用許可に携わった（2026-11-17 運営者の申告。資格の正本は `src/config/author.ts`）。空調は公的資料（公共建築工事標準仕様書）で照合する。合格を保証しない。
- 建築（`building-construction`）の第一次検定は、実施機関の建設業振興基金が問題の転載を禁じているので問題文・選択肢を写さない。公式 PDF の該当ページへのリンク・正答・独自解説だけを `primary-rNN-1kyu`・`primary-rNN-2kyu-zenki` などに置き、`officialQuestions` を付けず、問題台帳の対象にもしない（DN-1523）。
- 測量士の午後（`surveyor/gogo-rNN`・group は past-exam）は、問題文・公式の解答・使う式と要点までを載せる。代入後の途中式は有料マガジン `surveyor-gogo-bunya-magazine` の中身なので書かない（DN-1522）。

### 新資格メモ: RCCM（`rccm`、2026-09-16 新設・**ガイドのみ**）

- groups = guide のみ。variant=pe / order=2.7 / `home-exam-cards.json` order 8 / テーマ色 `--exam-rccm`（`#9C3D1E` 赤褐色・note カバー `exams.rccm` と同色）。ExamKey は `rccm`（マガジン id 接頭辞 `rccm-`）。
- **過去問は事務局非公開**（jcca.or.jp の past_tests は 404・2026-09-15）。よって `primary` を作らず、民間サイトの再現問題も引用しない。試験事実・公開テーマ・指定用語の SSOT は `content/note/RCCM/magazines/RCCM問題III-2026模範論文集/_facts-2026.md`（協会の出題テーマ PDF が一次出典）。数値・日付は `exam-calendar.json` / `exam-stats.json`（`latest` は一次未照合で null）を参照し、ガイドは `guide-fact-checker` を通す。
- 収益面は note 先行（問題III 模範論文集 `rccm-mondai3-magazine`・問題I テンプレ `rccm-mondai1-template`）。サイトのガイド 7 本（`category-curriculum.json rccm.examGuide.slugs`）は 2027-03-01 合格発表・5 月申込期の検索流入を仕込む位置づけで、`magazine-placement.ts` は `rccm-*` を top CTA へ一括解決する。
- Generator は `guide-writer` 相当の汎用手順（sonnet・`category: rccm`）、Evaluator は `guide-qa`＋`guide-fact-checker`。note 教材は `essay-writer`（資格 rccm） / `essay-qa`（資格 rccm）（`check-rccm-essay` が出題条件を機械化）。
- 運営者の座は「発注者として建設コンサルタント業務を発注し成果品を検査・評定した技術士（建設・総監）」に限定し、RCCM 保有・コンサル在籍・採点者・合格体験を名乗らない。

### 新資格メモ: コンクリート診断士（`concrete-diagnostician`、2026-05-30 新設 → 2026-07-31 公開）

- groups = guide / textbook / primary。variant=civil / order=2.6。**2026-07-31 に 18 記事（ガイド4・テキスト6章・演習問題8）を公開**（`visible` 解除・`home-exam-cards.json` order 7・`category-curriculum.json` に受験ガイド4本）。テーマ色は `--exam-concrete-diagnosis`（`#6E3A8C` 紫。note カバー/OGP と同一の資格アイデンティティ色）。
- **テキスト**: 原典（技報堂スキャン）は [reference-sources-policy.md §1](./reference-sources-policy.md#1-参考文献の区分) の `commercial-book` として扱う。**2026-07-31 に原典図 25 枚を全数置換**（自作 SVG 21・生成画像 3・本文の表と重複のため削除 1）。書籍ページ撮影の webp はゼロ。
- **択一（`primary-exercise-01〜08`・98問）**: 当初は原典を逐語転記した「過去問演習」だったが、**設問文・選択肢そのものが他者著作物の複製**であり図を差し替えても公開できないと判明したため、**2026-07-31 に論点だけ保って全 98 問を自作の設問・選択肢・解説へ書き換え、「演習問題」として公開**した。原典由来の枠組み（厳選101問より問題N〜M）と `past-questions` タグは外している。この転換により、図の材料不足（写真が設問の核である約27問・クロップ切れ・原典スキャンの消失）と、正答の確度が低い42問分の注記が同時に解消した。
- **原典照合できない数値は出題しない**。JIS の規格値を問う設問は原理を問う形に、JIS 改正の年代順は塩化物総量規制の考え方に差し替えた。
- **note 連動**: 記述式は `guide-essay` の冒頭と `textbook-assessment` / `textbook-repair` の本文カード、択一演習は `cd-takuitsu-98-pdf`、学習方法・傾向ガイドは `cd-marugoto-pack` へ案内する。テキストの劣化・調査・維持管理・変状は択一 PDF へ接続する。商品公開状態・価格は `src/lib/note-magazines.ts`、配線は `src/lib/magazine-placement.ts` を正典とする。本文カードは参考資料節より前に置く。
- **残課題**: 一次演習98問、既存記述式8本、`guide-essay`、新規構造物別8本の有資格者レビュー → `.claude/todo/backlog.md`。
- 経緯の詳細は git 履歴（handoff `2026-07-31-concrete-diagnostician-launch.md` は抽出のうえ削除済み）。スキャン整備期の経緯は旧 handoff `2026-05-30-concrete-diagnostician.md`（同）。

### 新資格メモ: コンクリート主任技士（`concrete-chief-engineer`、2026-05-30 公開）

- groups = guide / textbook / primary（第1次/第2次区分なし、四肢択一＋小論文の単一試験）。variant=civil / order=2.5。
- **小論文の出題履歴**: 正本は `config/cce-essay-history.json`（H24〜R7・確度付き。JCI は問題文を公開しないため書籍と公開記事の突合）。サイト `guide-essay` と note の傾向記事は `cce-essay-history:start` マーカー間を `node scripts/checks/check-cce-essay.mjs --fix` で生成し、手で年度を写さない。新年度の追記・テーマ別答案の制作は `/cce-essay-cycle`。
- **公開構成**: ガイド3 + 過去問8分野（材料/性質/耐久性/配合設計/製造QC/施工/製品/構造設計）+ テキスト8分野 = 計19記事 published:true。診断士と異なり**出荷済**。差は「①問題の図依存率が低く逐語転記が安定 ②正答が各問末尾 [正解(n)] にあり確定可能」だったこと。
- **過去問の年度範囲（2026-09-30 に全問収録）**: **平成24〜令和5年度・計334問・欠番なし**（分野別8記事に `### {年度} 問題N` で横断収録）。H24・H25 は 2022年版底本から（2026-07-17 に38問、残る22問は DN-0462 で2026-09-30）。22問は2026-12-25 に解答表・技術判断と再照合し、食い違い0。**残の年度拡張余地**: R6・R7（原典スキャン未入手）だけ。原典入手後に照合し、解答キーに合わせた本文の再構成はしない。年度表記は「令和元年度」へ統一済み（2026-09-04）。
- **図依存問題の図クロップ手法（実証済）**: 事前レンダリング済み頁 PNG をサブエージェントに読ませ、図の外接矩形を**「頁全体に対する割合 x/y/w/h」で返させる**→ 親が `magick -crop {w*W}x{h*H}+{x*W}+{y*H}` で実ピクセル切り出し→ `-quality 82` で webp。選択肢が図の問題は「問題図（全選択肢/全曲線）」を収録し**解説図（正答強調）は除外**。データ表（計量値・配合条件等）は4列超でも**インライン markdown 転記**（モバイルより完全性優先、過去問の慣行）。手順 → [[reference-scanned-pdf-pipeline]]。
- **テキスト合成手法（実証済）**: 各分野の過去問解説を**唯一の主根拠**にサブエージェント（model:sonnet）が論点別の散文学習教材を生成（問題番号・正答に言及しない）。生成後に**2エージェントで過去問解説と突合する fact-check** を必ず実施（捏造JIS規格番号・矛盾数値を検出。今回 HIGH 0）。frontmatter は `group:textbook` / `section:N` / tags=`[textbook, concrete-chief-engineer]`。
- **公開前 必須QA**: ①内部整合性（`正答番号` と各肢 ✅/❌ マーカー・設問極性の一致。マーカー反転・正答欠落を全問チェック。`npm run check-answer-marks -- <article.mdx>` で機械検査でき、CI の quality:audit `answer-marks` も全記事で止める）②図依存問題の正答が計算で再現できるか（今回 R元問2・R5問7 の「正答別頁で未確定」を容積法/図読取りで確定）。
- **残**: R6・R7 の追加収録（原典スキャン未入手・書籍入手が前提）。

### 新資格メモ: 技術士 第一次試験（`pe-first-stage`、2026-06-04 新設）

- **総監（`pe-comprehensive-management`）とは別カテゴリ**。総監の `{year}-primary` は内部呼称が「第1次」だが実体は総監第二次の択一式。本カテゴリは全部門共通の**真の第一次試験**（基礎・適性・専門）。混同回避のため独立カテゴリ化。variant=pe / order=2.2 / visible=true。
- groups = primary（科目別ページ）。`--sub basic|aptitude|construction` で科目切替。出力先 `content/site/pe-first-stage/{year}-{basic|aptitude|construction}/article.mdx`。
- **科目範囲**: 基礎科目（全部門共通・5群30問）＋適性科目（共通・15問）＋専門科目は**建設部門のみ**（土木読者向け。専門は20部門あるが建設に限定）。整備済み: R元〜R7（21ページ・約560問、2026-06-04時点）。次の拡張候補は H30以前だが正答が合本PDF（`_12`）になるため別処理が必要。
- **組合せ問題の誤転記検出（2026-06-04 追加）**: ○×組合せ・語句組合せ問題で**2つの選択肢が完全一致したら転記ミス確定**（実試験では起こり得ない）。視覚突合だけでは見落とすため、全ページに対し「設問内で同一選択肢が複数ないか」の機械スキャンを必須化する。本検査は R元〜R4 で約12件、視覚突合済みの R5〜R7 でも4件の誤転記を検出・是正した実績がある。
- **正答表の確定は全科目目視（2026-06-04）**: 正答 PDF はテキスト抽出可だが、出題不備の救済（例 R2 基礎Ⅰ-5-5「4又は3」）や脚注で抽出が崩れることがある。正答番号は科目ごとに正答表画像を Read して目視確定する。
- **本文の不等号は全角 ＜＞**: 散文・選択肢中の半角 `<`/`>` は MDX が JSX 開始タグと誤認し details が消失する。数式は `$...$` 内に格納し、生成後は MDX 単体コンパイルで `COMPILE OK` を確認する。
- **PDF 特性**: 問題 PDF（engineer.or.jp 公式）は**画像ベースでテキスト抽出不可**＝全問を rotate なしの 200dpi 画像から視覚転記。正答 PDF（`{R##}-正答.pdf`）は**テキスト抽出可**で年度1ファイルに全科目の正答番号表が入る＝正答は機械突合で確定可。ただし問題文・選択肢の捏造防止に原典視覚突合は必須。
- **RelatedKeywords は当面省略**（建設一次の論点に対応するキーワードページが未整備。リンク先のない RelatedKeywords は置かない）。
- Generator = `/exam-questions-import --exam pe-first-stage`。Evaluator = `content-qa`。ソース PDF = `content/sources/textbook/技術士第一次試験/`。

### 新カテゴリメモ: 土木施工の実務（`civil-practice`、2026-08-27 新設・**非資格カテゴリ**）

**位置づけ**: 資格に紐づかない実務コンテンツの初のカテゴリ。`variant: "general"`（`reference` と同じく
非資格扱い＝`check-home-exam-coverage` の資格カード必須ゲート対象外）・order 2.8・**`visible: true`**
（2026-08-27 にナビ公開。ヘッダー/フッターのカテゴリドロップダウンには非資格カテゴリの区切り
「資格を問わない実務」を追加済み）。

**素材と参考文献区分**: `content/sources/textbook/土木施工実務ノート/` は市販書のスキャンから作った
内部ノートであり、[reference-sources-policy.md §1](./reference-sources-policy.md#1-参考文献の区分) の
`commercial-book` に従う。ノート内の `<!-- 要確認 -->` 箇所は公開物に使わず、公開用の図は
figure-canvas 標準で別途作図する。構成を独自編集へ転換した前例は同 policy §5 に集約する。

**完遂（2026-08-27）**: 原本160項目を44記事（統合により計画61スロットを44本に集約）で全カバー、
図版17点（固定キャンバス400×500・自前作図）、計算ツール7ページ・9計算機（原本HTML 10本を全移植・
残り8本の設計は WebSearch で一次資料照合し直し・出典不明の定数は不採用）、現場管理値の早見表
`civil-practice-reference-values` まで完了。記事は `group: guide` として §20 Type-2「次のステップ」・
§26 読者ベネフィット型リード・3,000字下限に準拠。読者は受験者でなく実務者だが、論点が1級土木
第2次検定と重なるため末尾で資格記事へ送客している記事もある。検証コマンド:
`node scripts/checks/check-civil-practice-coverage.mjs`（未着手スロット・未カバー項目を列挙）。

**資格への橋渡し（2026-09-25〜・EXP-012）**: 本文に試験文脈を入れない規約は維持したまま、記事末に
`QualificationBridge`（立場 3 択: 発注者／施工会社／迷っている）を `ArticleFooter` が自動で出す。
その下に、読んだ論点が出る 1級土木の過去問を 1 問出す `ExamTopicBridge` を併設する（2026-11-12〜・対象の記事と論点の語は `src/config/exam-topic-bridge.json`。登録の無い記事には出さない）。
ほかに `ArticleFooter` は、資格ページと同じ並びの「前の記事・次に読む」（`NextInSeries`）と、技術士第一次試験の過去問から二次の入口へのカード（`ExamStepBridge`・`src/lib/exam-step-bridge.ts`）を出す。
共通仕様書の章記事にも同じカードを置く。本文へ同じ訴求を書き足さない。対象・文言・遷移先の真実源は
`src/config/qualification-bridge.ts`、方針と判定基準は
[08_土木公務員SEO戦略2026-08.md](../../../docs/strategy/08_土木公務員SEO戦略2026-08.md)「非受験層を受験者へ育てる導線」。

**公開配線（2026-08-27 完了分）**: `visible:true` 化に伴い `SearchFilters.tsx` の `CATEGORIES` に追加、
`StructuredData.tsx` の `getExamName` に `civil-practice` の case を追加。ヘッダー/フッターの
カテゴリ列挙は `categories.json` の `visible` 連動で自動追随（区切り「資格を問わない実務」を
`variant: general` 用に追加）。**未配線のまま**: `src/app/links/page.tsx` の `EXAM_CARDS`（SNS bio 導線）・
`category-curriculum.json`（未設定でもフラットグリッドで動くため必須ではない）・note CTA
（`magazine-placement.ts` に配線なし・残課題は backlog DN-0148）。OGP は `categories.json` の
`layout.ogpExamKey` で `common`（bronze `#9A6B1E`）へ明示マップ済み。`--exam-*` CSS トークンは
凍結のため追加しない。

---

**真実源参照**: このファイル内の情報が他のドキュメント（CLAUDE.md・SKILL.md・エージェント定義）と矛盾した場合、`.claude/knowledge/reference/content-principles.md` > このファイル > 他 の優先順位で判断する。
