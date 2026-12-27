# doboku-note デザインシステム（単一 SSOT）

> **このファイルがサイト UI・記事タイポグラフィのデザイン唯一の真実源（SSOT）。**
> デザインを変更するときは、まず本ファイルを読み、変更後は本ファイルを同一 PR で更新する（→ §10「更新手順」）。
> 機械可読なトークンの真実源は `src/styles/globals.css` の CSS 変数。本ファイルはその「考え方・使い分け・レイアウト体系」を記述する。

ブランドパーソナリティ: **正確・明快・信頼**。土木・建設系の試験対策ドキュメントとして、長文・数式・図表・過去問の「読みやすさ・学習効率・アクセシビリティ」を最優先する。装飾は最小、情報の正確な伝達が常に勝つ。

---

## 0. スコープと位置づけ

| 区分 | 真実源 | 本ファイルとの関係 |
|---|---|---|
| サイト UI（chrome・レイアウト・ページ骨格） | **本ファイル** + `src/styles/globals.css` | SSOT 本体 |
| 記事タイポグラフィ（`.prose-blog`） | **本ファイル** + `globals.css` | SSOT 本体 |
| カラー/カード/タイポのトークン値 | `src/styles/globals.css`（CSS 変数） | 値は globals.css が機械真実源、使い分けは本ファイル |
| SVG 図版の色・禁止 | 本ファイル §2.2（`--color-*`）+ `svg-tokens.json` | 図版は同値をリテラル hex で書く（→ `create-svg`） |
| Instagram カルーセル | `instagram-carousel.md` + `instagram-carousel-tokens.json` | **別サブシステム**（1080×1350 ラスター）。本ファイルの対象外、§9 でリンク |
| note カバー画像 | `note-cover-character-v5.md` + `note-cover-tokens.json` | **別サブシステム**。§9 でリンク。`note-cover.md` はG2履歴 |
| サイト OGP | `.claude/knowledge/reference/ogp-prompts.md` | **別サブシステム**。§9 でリンク |

> 旧 `principles.md` / `quick-reference.md` / `prohibited.md`（melta-ui 系）と過去のリデザイン検討案（2026-05-25 multi-option・2026-06-27 proposals）は本ファイルへ統合のうえ削除した。必要時は git 履歴から復元できる（`git log --diff-filter=D -- .claude/knowledge/design-system/`）。

---

## 1. 設計の前提（doboku-note 固有）

`/links` は薄いページ見出し→ページ内目次→全公開資格のカード一覧。選択による表示切り替えをせず、スマホでもスクロールだけで主要な入口を見渡せるようにする。各カードは無料学習・note目次（未整備なら主教材）・Kindleの主教材・受付中の添削相談を並べ、残りの個別教材は小さな開閉一覧へ置く。教材の行は画像を見なくても選べるよう、販売先・教材の形（`src/lib/material-identity.ts`）を文字で出し、「買う前に無料で試す」の開閉に無料の見本（`config/material-samples.json`）を並べる。主力の note の行（主力教材、無ければ目次）だけに note の完成画像のサムネイル（`learning-catalog` の `leadImage`）を行のリンクの中に添え、リンクは増やさない。ページ内目次は件数つきのボタン。カードは CSS の段組み（`columns`）で列ごとに上へ詰める（grid は行の高さに引っ張られ短いカードの下が空いた。並びは列の上から下で、スマホの順は優先順のまま）。資格はトップと共通の公開一覧、商品は台帳の公開・受付状態を使い、取り下げ・休止・準備中を除外する。価格改定に追随する表示を持たず、金額・割引率を含む説明文は載せない。全リンクをサーバー描画する。大型プロフィール、装飾画像、操作の説明、重複する宣伝文は置かない。

記事カードの画像は資格一覧・関連記事・新着・テーマ入口・検索で共通の選択処理（`getCardImage`）を使う。96px と一覧の枠は、年度・比較・合格率・用語などの意味タイル（`ThumbTile`・`data-thumb="tile"`）を写真より先に選ぶ（表と決め方は画像運用設計）。写真は承認済みのページ別画像に資格色のHTML下帯を添え、読み込めなければ写真 → 記事の OGP の縮小（`ogp-thumb-<幅>.webp`）→ OGP の原本 → 文字だけの行の順に有限回だけ代わりを試す（`ContentThumbnail` の `thumbnailSources`）。下帯は枠の型で出し分ける（2026-12-21 の表示監査・判定は `src/lib/thumbnail-band.ts` の `bandPlan` に 1 か所）: 96px の小型枠（記事末・右欄の `card`/`rail`）とトップの新着は帯を出さない。124〜204px の一覧（`feed`）は文字が途中で切れない幅でだけ出し（コンテナクエリ）、狭い枠では台帳 `config/site-thumbnails.json` の `short`、無ければ帯を省く。文字を縮めて詰めない。帯を省いた枠は `data-thumb-band-omitted`、出した帯は `data-thumb-band`（幅の全件検査 `npm run site-width-census` が数える）。小型枠で帯にしか無い識別の語（「トンネル（山岳工法）」の「山岳工法」）は題名の隣に補う（`bandSupplement`）。見せ方の分類は [画像運用設計](../../../docs/operations/画像運用設計.md) を参照する。

転職広告の意匠はEXP-043（2026-10-24の運営者指示・EXP-038のA/Bを打ち切った後継）でB/Cを比較し、2026-10-31にBを採用した（Cの説明は当時の記録）。`CareerAffiliateExperiment`のBは左4pxの線・見出し1行・要約1行・ボタンの小型カード、Cは支給の300×250バナー（縮小のみ・切り抜きと重ね書きなし・PRはバナーの外）とボタンで、どちらも幅36rem以上の枠では横一列、狭い枠では縦に積む（container query）。ボタンの紺・白はテーマ共通の`--color-affiliate-panel` / `--color-affiliate-on-panel`、角丸・影は既存トークン。広告カードを検討するときはスマホ（812px）とPC（800px）の1画面に占める高さを測る（EXP-019のBはスマホで101%を占めた）。既存の案件・面・noteの順序を維持し、案は訪問者単位で固定する。本文カード・記事末・資格トップ・公的基準・ツール等の既存広告面が対象。末尾のnoteとの並置は目的別見出しを付け、PCは横、スマホは縦。案ごとの見出し領域（Bは見出し、Cはバナー）で表示を測り、SSRの仮のBは実験表示に数えない。

トップのヒーローはdoboku先生のイラストと「doboku-note」「土木・建設資格の学習ノート」、資格選択・検索の2導線で構成する。表示高さはスマホ280px・PC320px。資格入口は画像・試験日・説明を重ねず、目印・資格名・矢印のみ。資格の正本から名称と順序を解決する。

**ナビのカードは A・B の 2 表現（2026-12-21 表示監査・正本は表示監査の詳細設計書）**。共通の見た目は `globals.css` の `@layer components`（`.nav-tile`・`.nav-list`・`.nav-grid`・`.nav-row`・`.nav-chevron`）と `NavChevron` に 1 か所で持ち、ページごとに複製しない。画面幅や件数で A と B を自動で入れ替えない。

| 表現 | 使う場所 | 見た目 | 部品 |
|---|---|---|---|
| A（アイコンタイル） | トップの資格入口・実務で調べる 4 件・新着、紹介ページの少数の資格入口、2〜4 件の短い入口 | 1 件ずつの枠（半径 12px `rounded-card-nav`・弱い影 `shadow-card-nav`）。資格は目印（級は色面に数字＋「級」、ほかは Lucide の記号）・資格名・右シェブロン。2 列・1024px から 3 列、680px で縦積みから横並びへ（最小高 88px／76px） | `ExamCards variant="tile"`・`ExamCard`・`LinkTile`・`ArticleThumbRow variant="feed" framed chevron band={false}`（新着） |
| B（外枠＋罫線） | 試験一覧・検索未入力の資格一覧と他分野・人気、記事・年度・科目・工種の列挙、法令・テーマ・ツール・公的基準の一覧、関連記事・右欄 | 外枠 1 つの中を横罫で区切る。各行は影なし・最小高 48px・左右 14px（640px から 18px）。資格の行だけ左に幅 4px・高さ 21px の資格色の線 | `ExamList`・`ExamCards variant="list"`・`LinkRowList framed columns`・`.nav-list > ul.nav-grid`（写真つきの行や広告の行も入れられる） |

- ホバーは枠と背景を軽く強調するだけで、**文字の色は変えない**（資格名は ink のまま。資格色は B の左の線と淡い背景、A の目印だけ）。押下は淡い面色。フォーカスは `.focus-ring`（B の行は内側に出して隣の行で切らない）。
- 右端は内部遷移が右シェブロン、外部が右上の矢印、前へは左向き（`NavChevron`・読み上げから除外）。行の中に「→」を手で書かない。
- 既に枠のある箱（MetaCard・右欄のカード・開閉）の中の一覧は B の外枠を重ねない（行と矢印だけ）。
- 右欄のように狭い枠に置く一覧は画面幅でなくコンテナの幅で列を決める（`ExamList fit="container"`）。

コンクリート技士の資格トップ右列は、学習・復習→note教材1点→関連ツール・資格→既存ルールで選定した広告1枠→運営者紹介の順。教材は商品台帳から公開状態・価格・URLを解決する。スマホでは教材と関連リンクを一覧末尾に置き、広告は既存の本文内配置を使用する。

主任技士・診断士・一次のトップにも公開教材を1点表示する（`sidebar-discovery.ts`）。記事の個別教材は既存 `magazine-placement` の主教材に合わせ、HUB教材と重ねない。記事の運営者紹介は開閉式、教材・広告は通常フロー、目次・復習・無料ツールのみ末尾の追従クラスタに置く。6カテゴリの新しい復習ナビは同分野／科目・同年度を優先し、スマホでは末尾の開閉ナビで共用。基準章の実務リンクは章名が対応する分野に限る。

個別教材カードは `NoteProductCard` で共通化する。`note-cta-images.ts` が商品専用または資格×教材形式の完成R2画像を選び、本文2:1・サイドバー6:5の比率を保って `NoteImageCta` で表示する。通常は画像のみ、`compact`では商品名を併記し、`actionLabel`指定時は内容を見る案内を添える。2級二次のR07・経験記述の書き方・例文の冒頭では、商品名・収録内容・内容を見る案内を画像に併記する。価格は改定が多いため完成画像CTAへ表示せず、リンク先で確認する。画像未登録時のみ `exam-brand.ts` の `previewImage`／`ctaBg`＋HTML意匠へフォールバックする。note上の実表紙とは区別し、商品URL・配置別UTM・クリック計測は共用する。

1. **ドキュメントサイト** — ダッシュボードやデータ可視化ではなく、長文テキスト・数式・図表・過去問の閲覧が主目的。
2. **技術文書の可読性が最重要** — 専門文書を正確に・読みやすく提示する。
3. **モバイル前提** — 現場（屋外）でスマホ参照が多い。375px で破綻しないこと。
4. **印刷も想定** — 技術文書として印刷される。
5. **ダークモード必須** — 独自 `ThemeProvider`（`src/components/providers/ThemeProvider.tsx`・`html.dark` class をトグル）。すべての配色・罫線が light/dark 両対応。

技術スタック: Next.js 16 + next-mdx-remote / カスタム CSS（`globals.css`）+ Tailwind / MDX / KaTeX / SVG・PNG / フォント = system font（游ゴシック優先のゴシック1種、sans 既定。2026-04-29 に next/font の Inter/Noto Sans JP を全削除しレンダーブロッキング CSS を排除）。

---

## 2. トークン体系（真実源 = `globals.css`）

**鉄則**: 色・角丸・影・フォントサイズは生値で書かず、必ず CSS 変数か Tailwind トークンを使う。生 hex / `rounded-xl shadow-md` 直書き / インライン `style={{ borderColor }}` は禁止（→ §8）。

トークンは**ドメインで二系統**に分かれる。混同しないこと。

### 2.1 Editorial パレット（サイト chrome + 記事 prose の主軸）

ページの地色・本文・見出し・罫線・リンク・表など「読み物としての面」に使う。

**2026-07 Soft Editorial 改訂**: 紺のアイデンティティを保ちつつ 1 段明るく・寒色寄せに調整（重苦しさの解消と浮遊感の付与）。全て WCAG AA 以上（accent 白地 6.6:1 / body 11.4:1 / muted 4.9:1）。dark は `--paper` を `--bg` より 1 段明るくしカードに立体感を出す。**このパレットのみが刷新対象**で、下記 2.2 `--color-*`・2.3 `--ct-*`・試験別 `--exam-*` は**凍結**（OGP/note カバー/cta-bg/SVG 図版と色を共有するため触らない）。

| 変数 | light | dark | 用途 |
|---|---|---|---|
| `--accent` | `#2a5f96` | `#93b8e0` | リンク・h3 アクセントバー・強調・thead 文字 |
| `--accent-fill` | `#edf3fa` | `#1d2836` | thead 背景・インラインコード背景・hover |
| `--paper` | `#ffffff` | `#1b1d21` | カード・details の地 |
| `--bg` | `#f6f7f9` | `#121316` | ページ背景 |
| `--ink` | `#181a1f` | `#ececea` | 見出し（h1/h2/h3）本文の最濃色 |
| `--ink-body` | `#33363d` | `#b6b9c0` | 本文・td・h4 |
| `--ink-muted` | `#697080` | `#80858f` | 補助テキスト・blockquote |
| `--rule` | `#23252b` | `#3c3f47` | 濃い罫線 |
| `--rule-soft` | `#e7e9ef` | `#2b2e35` | 既定罫線（Tailwind preflight の border 既定をこれに上書き済み = bare border が dark 追従する） |

> リンク下線色・表行 hover 色は `color-mix(in srgb, var(--accent…) …)` で `--accent`/`--accent-fill` から派生させ、accent 変更に自動追従する（旧: 生 rgba の light/dark 2 定義）。

### 2.2 Legacy `--color-*` パレット（SVG 図版 + Tailwind semantic）

**廃止ではない。ドメインが違う。** SVG 図版のリテラル hex 真実源であり、Tailwind に `brand`/`ink`/`positive`/`warn`/`danger`/`surface` として登録される semantic ユーティリティの裏付け。図版・意味色（成功/警告/危険）に使う。

| 変数 | light | dark | 用途 |
|---|---|---|---|
| `--color-ink-strong` | `#222222` | `#f3f4f6` | 図版・UI の濃テキスト |
| `--color-ink-body` | `#555555` | `#cbd5e1` | 図版本文 |
| `--color-ink-muted` | `#8a8a8a` | `#94a3b8` | 図版補助 |
| `--color-border` | `#d7d7d7` | `#374151` | 図版罫線 |
| `--color-surface` | `#f5f5f5` | `#1f2937` | KaTeX display 背景等 |
| `--color-brand` | `#2e6da4` | `#60a5fa` | 図版ブランド色 |
| `--color-positive` | `#3a7d44` | `#86efac` | 正・成功 |
| `--color-warn` | `#d4a017` | `#fcd34d` | 警告 |
| `--color-danger` | `#b22234` | `#fca5a5` | 危険・誤 |

> SVG 図版は同じ値を**リテラル hex で書き、コメントでトークン名を併記**する（Satori/Resvg や静的 SVG は CSS 変数を解決できないため）。詳細 → `.claude/skills/create-svg/SKILL.md`、`svg-tokens.json`。

### 2.3 Callout パレット `--ct-*`（12 種）

12 種の Callout（note/tip/warn/danger/success/exam/formula/standard/example/reference/faq/quote）× bg/border/fg。light/dark 両定義。実装・使い分けは `src/components/ui/Callout/README.md` と `docs/design/callout-gallery.md`。

### 2.4 カード・影・モーショントークン

**2026-07 改訂**: カードは直角（角丸ゼロ）。inline（バッジ・チップ・インラインコード）のみ `6px` を維持。**2026-12-21**: ナビのカード（A・B・記事カード）だけ `--radius-card-nav`（12px）・`--shadow-card-nav` を持つ。本文の表・details・MetaCard の直角は変えない。影は 2 層ソフトシャドウ（slate 寒色 `rgb(15 23 42)`）。値のみ変更で `rounded-card-*`/`shadow-*` 経由の全カードが自動追従。

| 変数 | 値 | 用途 |
|---|---|---|
| `--radius-card-inline` | `6px` | バッジ・チップ・インラインコード |
| `--radius-card-content` | `0` | 標準カード・表・details・pre・KaTeX display |
| `--radius-card-section` | `0` | MetaCard 等の大カード |
| `--radius-card-hero` | `0` | トップ hero |
| `--radius-card-nav` / `--shadow-card-nav` | `12px` / 1 層の弱い影 | ナビのカード（A のタイル・B の外枠・記事カード）。Tailwind `rounded-card-nav`・`shadow-card-nav` |
| `--shadow-card-content` | `0 1px 2px /.04, 0 2px 8px /.05` | カード影（2 層）。Tailwind `shadow-card-*` |
| `--shadow-card-section` | `0 1px 3px /.04, 0 6px 20px /.06` | 大カード影 |
| `--shadow-card-hover` | `0 2px 4px /.06, 0 12px 32px /.10` | hover lift |
| `--shadow-soft` / `--shadow-lift` | editorial 影 | 帯・浮き |
| `--dur-fast` / `--dur-base` | `150ms` / `200ms` | transition duration |
| `--ease-soft` | `cubic-bezier(.22,1,.36,1)` | イージング |
| `.focus-ring` | 共通 focus-visible | キーボード操作時の現在位置表示 |
| `--disclosure-chevron` / `.disclosure-chevron` | 細線シェブロン SVG（mask 用 data URI）／開閉回転クラス | アコーディオン開閉アイコン（`DisclosureChevron`／prose details）。回転を素の CSS に置くのは **prose 記事内の `<details>` が React を通らず class を付けられない**ため（旧「Tailwind の transform 変種が無効」は 2026-08-20 の実測で誤りと判明） |

> クリック可能カードの hover 演出は共通クラス `.card-interactive`（影の深化＋`translateY(-2px)`）を使う。`prefers-reduced-motion: reduce` で transition/animation を無効化済み。**scale・色反転・長い duration は禁止**（§8）。
> `transition-all` は禁止。hover で変わる対象だけを `transition-colors` / `transition-shadow` / `transition-[border-color,box-shadow]` / `transition-[width]` のように明示する。
>
> キーボードフォーカスは共通クラス `.focus-ring` を使う。`focus-visible` のみで `--accent` リングを出し、マウスクリック時の不要なリングを避ける。`focus:outline-none` を使う場合は、同じ要素に `.focus-ring` または明示的な `focus-visible:ring-*` を必ず併用する。

### 2.5 タイポグラフィスケール（2026-07 Soft Editorial 改訂）

参考: 本文・箇条書き = Zenn 実測 / 和文タイポ = 16px 以上・行間 1.7〜1.9・letter-spacing 0.02〜0.05em・見出しに `palt`（AQ works / Typotheque 各ガイド）。フォントはシステムスタック（游ゴシック→ヒラギノ→Meiryo・webfont は LCP 対策で非採用）を維持し、詰め・トラッキング・ジャンプ率で磨く方針。

| 変数 | 値 | 用途 |
|---|---|---|
| `--font-size-h1` | `1.75rem`（28px） | 記事 h1（ジャンプ率拡大） |
| `--font-size-h2` | `1.375rem`（22px） | h2 |
| `--font-size-h3` | `1.1875rem`（19px） | h3 |
| `--font-size-h4` | `1.0625rem`（17px） | h4 |
| `--font-size-ui-title` | `1.125rem`（18px） | サイドバー/カード見出し |
| `--font-size-body` | `1rem`（16px） | 本文 |
| `--font-size-secondary` | `0.9375rem`（15px） | Callout 等 |
| `--font-size-small` | `0.875rem`（14px） | TOC/キャプション |
| `--font-size-xsmall` | `0.6875rem`（11px） | index 番号・thead ラベル |

**UI の文字サイズの段階（2026-11-15 決定・DN-1207 で実装）**: UI の文字サイズは任意値 `text-[Npx]` を使わず、`globals.css` の `@theme` にある段階のトークン `text-px-N`（`--text-px-N: Npx`。N = 10・11・12・13・14・15・16・17・18・20・21・22・24・26・28・30・32・38・40・48・56）を使う。接頭辞つき（`md:text-px-13`）も同じ。

- トークンは **font-size だけ**を出す（`--text-px-N--line-height` を対にしない）。行の高さは `leading-*` で別に決める。`text-xs`・`text-sm` などの標準は行の高さを伴うので、旧任意値の置き換えには使わない。
- 新しい値が要るときは `globals.css` の `--text-px-N` と `src/lib/cn.ts` の `UI_TEXT_PX` に同じ値を足す（`cn()` の tailwind-merge が `text-px-N` を font-size と知らないと、同じ要素の文字色を落とす）。近い値へ寄せない。
- `src/` の `text-[Npx]` は 0 件が基準。`tests/text-size-token.test.mjs` が増えたら落とし、トークン定義と `cn.ts` の食い違いも止める。`text-[0.8rem]`・`text-[clamp(…)]` など px 以外の形は対象外。

---

## 3. レイアウト体系（editorial ページ骨格）

2026-06-27 のデザイン改善（Phase 0-5, PR #284-#290）で全ページを共通プリミティブへ統一した。**新規ページ・改修は必ずこの体系に従う。**

> [!warning]
> **既存の共通機構を探してから書く。** 2026-07 に「共通機構があるのに新しい面が独自実装する」事故が
> 3 回起きた——docs サイドバーが `resolveCurriculum` を使わず career 記事を 49 件中 26 件混入させ、
> 同サイドバーが `shortTitle`/`subtitle` を使わずフル title を並べて冗長化し、`/links` の末尾が
> `AuthorProfile` を使わず運営者カードを 54 行分再実装した。いずれもルールは本ファイルにあった。
> **ページが SSOT データ（`@/config/author`・`@/lib/note-magazines` 等）を直接 import していたら
> 迂回のサイン**。`npm run check-ssot-consumers` が WARN で surface する（allowlist に理由を書けば通る）。
> なお**幅の一致は機械検査しない**——描画しないと判定できず、静的な `max-w-*` 検査は
> 意図的なネスト（`/about` の 4xl 内 2xl 等）を誤検知して形骸化するため。幅は本節の体系と
> `/design-review` で担保する。

### 3.1 共通プリミティブ

**部品の層（2026-11-17 アトミックデザインの棚卸しで統一）**: 同じ見た目・判定は 1 か所だけに書き、複製は検査が止める。
層の向きは下から上だけ: `src/lib` は `src/components` を import しない（MDX の部品の登録表 `src/lib/component-loader` だけ例外）、汎用部品 `src/components/ui` は機能別のディレクトリ（`docs`・`laws`・`category`・`standards`・`home`・`search`・`topics`）を import しない。記事ページ専用の部品は `src/components/docs` に置く（`tests/layer-direction-ratchet.test.mjs`）。

| 層 | 部品 | 再発止め |
|---|---|---|
| 原子 | `Button`・`ButtonLink`（`variant`: primary／secondary／soft／text・`download`）、`Eyebrow`・`EYEBROW`・`eyebrowClass`（label／mono／plain・`tone`）、`Pill`（accent／tag／outline）、`Arrow`、`Breadcrumb`。既存の専用品 `MagazineBadge`・`AffiliatePrBadge`・`RankMarker` | `tests/atoms-ratchet.test.mjs` |
| 分子 | 内部リンクの 4 部品（下の表）、ツールの `ToolField`・`ToolResultValue`・`ToolStatus`・`ToolNotice`・`ToolSources`（`src/components/tools/ToolParts.tsx`） | `tests/link-primitives-ratchet.test.mjs`・`tests/tool-parts-ratchet.test.mjs` |
| 生体 | 区画の `MetaCard`（`title`・`lead`・`eyebrow`・`titleAside`・`icon`。SectionCard は廃止）、前後ナビ `PrevNextNav`、ツールの関連ページ `RelatedPages`、右の欄の入れ物 `RailStack`（§3.4）、区画の切れ目の広告 `SectionAdBreak`（資格トップの本文。PC は AdSense の記事内広告・スマホは 1 つ目が転職・2 つ目以降が AdSense） | `tests/section-card-ratchet.test.mjs`・`tests/rail-ratchet.test.mjs` |
| テンプレート | `PageShell`・`PageHeader`・`TwoColumnShell`、ツールのページ `ToolPageShell` | — |
| lib | 年度コード `src/lib/exam-year.mjs`、記事の種類のラベル `src/lib/doc-kind.ts` | `tests/dedupe-ratchet.test.mjs` |
| lib（判定） | 過去問の年度×区分 `src/lib/exam-year-grid.ts`、設問番号 `src/lib/exam-question-number.ts`、総監の同じセクションのキーワード `src/lib/pe-section-keywords.ts`、パンくずの先頭の段 `src/lib/category-breadcrumb.ts`（2026-11-22 の点検で部品から移した） | — |

商品の導線（note・アフィリエイト・ココナラ）の部品の統合は、A/B 実験 EXP-053 の判定の後に DN-0976 で行う（それまでラチェットの許可リストに理由つきで載せる）。

**内部リンクのカード・行の型（2026-11-16 棚卸し・2026-11-17 完全に統一）**: 内部リンクを並べるカード・タイル・行は、次の 4 部品だけで組む（`<Link>` の className に枠・カードのクラスを手書きしない。`tests/link-primitives-ratchet.test.mjs` が止める）。使い分けは「行き先に画像があれば画像つき、無ければタイル、項目が多ければ文字の行」。計測は今までどおり、一覧の枠の `trackNav`／`data-cta="nav"`＋`data-cta-label`、リンクの `data-thumb`（画像つきの 2 部品が付ける）。

| 形 | 部品 | 使う所 |
|---|---|---|
| 上に画像のカード | `ArticleCard`（`eyebrow`・`align`。記事のメタからは `lib/article-card` の `articleCardProps`） | 記事末の関連記事・本文中間の続き・前後の 2 枚（画像あり）・テーマの「はじめに読む」 |
| 左に画像の行 | `ArticleThumbRow`（`variant`: `card` 枠つき 96px／`rail` 枠なし 96px／`feed` 124/168px・明朝の題名と抜粋・順位・`eyebrow`・`meta`・`framed`・`thumb="wide"`） | 記事末の次のステップ・この記事のテーマ・関連テキスト・ツールの関連ページ（card）、右の欄の回遊（rail）、資格トップの一覧・よく読まれている記事（feed。インフィード広告はこの型に合わせる）、トップの新着・検索結果（feed＋framed） |
| 枠つきのタイル | `LinkTile`（`eyebrow`・`icon`・`meta`・`size`・`serif`・`align`・`current`・`accentBar`・外部 URL は a） | 記事でない行き先: 資格の橋渡し・テーマ・法令・ツール一覧・基準書の文書・前後の 2 枚（文字だけ）・トップの領域・資格トップのカード・モバイルのカテゴリナビ |
| 区切り線の文字の行 | `LinkRow`＋`LinkRowList`（`eyebrow`・`description`・`marker`（`RankMarker`）・`meta`・`arrow`・`tone`・`serif`・`current`＝いま見ているページはリンクにせず太字） | 項目の多い一覧: 右の欄の文字の一覧・カリキュラム・人気の順位・テーマの記事の行・基準書の文書と章・無料ツール |

前後ナビ（`PrevNextNav`／見出しの無い所は `PrevNextPair`）は部品を持たず、画像ありは `ArticleCard`、文字だけは `LinkTile` を左右に並べる。ツールの末尾の関連ページは `RelatedPages`（server で行き先の画像を引き、client のツールへ ReactNode で渡す）。1 実装のまま使う固有の形（チップ・表・資格の入口・矢印の行 `MetaListItem`・MDX の `SeeAlso`・商品の導線）は、ラチェットの許可リストに理由つきで載せる。

**学習の入口と続き（2026-12-27・DN-1563）**: 資格トップの先頭は目的で選ぶ `CategoryJumpNav`（行き先は `src/config/study-goals.json`。無い段階は理由を `na` に書く）。記事末は `PrimaryNext` が次の 1 件だけを理由つきで出し（`src/lib/primary-next.ts`・例外は `src/config/primary-next.json`）、`NextStepNav` は同じ記事を外して「この資格のほかの学習先」を出す。再訪した人だけに `ResumeSlot`（トップ・資格トップ）が続きを 1 件出す。記録は端末の中だけ・20 件・90 日（`src/lib/resume/store.ts`）で、初めての人には枠も余白も出さない。全件の照合は `npm run check-learning-entry`。

**本文の中の開閉**: 記事の `details` の装飾は、MDX に直接書いたものだけに当てる。部品の `Disclosure` は `data-disclosure` を持ち、自分の形を使う。

記事（`DocPage`）の目次は本文上部にH2だけを表示する。PCは開いたカード、モバイルは畳んだ`Disclosure`で、計測ラベルは両方`article-toc`。右欄は目次を除いた上詰めの束と、本文の長さから0〜6組を見積もる追加回遊で構成する。追加の組はバナー→幅96pxのサムネイル一覧の順に上詰めで並べ、その下の空きの AdSense も上詰めにする。右欄全体で記事・案件を再掲せず、候補切れは回遊のみ／広告のみを許す。固定・欄内スクロールは持たない。

| コンポーネント | 役割 | 主な API |
|---|---|---|
| `PageShell`（`layout/PageShell.tsx`） | 全ページの chrome（Header/main/Footer）を 1 箇所に集約 | `variant`: `default`（素の main・ページ側が PageHeader+SectionBlock を構成）/ `content`（内側 content rail を持つ単カラム）/ `article`（2カラム記事・内側で `TwoColumnShell` を使う）。`rail`: `780`(既定)/`820`/`860`。`beforeHeader` |
| `TwoColumnShell`（`layout/TwoColumnShell.tsx`） | **2カラム（本文＋右サイドバー）の単一定義**。docs 記事・category・standards 下層が共用（旧: 各ページが手書きコピペ）。外枠 `max-w-[1280px]`・カラム間 `gap-10`(40px)・サイドバー `w-[316px]`(316px＝300px バナー + 内側 padding 16px)・`zenn-desktop`(≥993px)でのみサイドバー表示——これらレイアウト値の**真実源はこのファイルのみ**（幅・gap・cap を変えるときはここだけ）。サイドバー中身は `aside` prop へ渡す（`<aside>` 要素・幅・表示制御はシェルが所有） | `gutter`: `flush-mobile`（docs・≤576px 外周0でカードフルブリード）/ `default`（category / standards 等・`px-4 sm:px-6 lg:px-10`）。`mainClassName`(既定 `py-10`)。`aside`。`stretchAside`（記事だけで使い、右欄の子を本文と同じ高さへ伸ばす） |
| `StandardsNavigation`（`standards/StandardsNavigation.tsx`） | `/standards` 下層の階層ナビ。地域ページ＝発行機関、章の無い文書の文書ページ＝同機関の文書へ文脈に応じて切替（原本の逐語ページ＝分冊・PDF ページは 2026-10-26 に公開をやめた）。章を構造化した文書（manifest のある 24 文書）の文書・章・節ページは 編 → 章 → 節 の目次 1 本（表示中の章の節と表示中の節の条は HTML、他の章の節は開いたときに `/standards/{agency}/{document}/toc.json` から読む。縦線は節の段の 1 本だけ・表示中は背景色。見た目は globals.css の `standards-tree` に集約し行ごとにクラスを並べない。判定は `src/lib/standards-tree-nav.ts`）。PC の右の欄は固定（sticky）にも欄内スクロールにもしない（2026-11-15・全ページ共通）。上の束（転職バナー・目次・回遊・資格の橋渡し）は上詰め、章・節ページは本文が長いとき「下に続く束」（回遊カード＋転職バナーの組・`RailContinuation`）を上詰めで並べる（2 組目は AdSense・`standardsSidebarContinuation`）。モバイルは同一情報を native `<details>` に畳み、サイドバー非表示時も導線を失わない。転職は画像バナーだけ（文字の転職カード `AffiliateSlot` は置かない・著者カードは置かない） | `agencyId` / `currentDocument?` / `currentChapter?` / `currentSection?` / `variant`（sidebar/mobile） |
| `StandardsArticleHeader`（`standards/StandardsArticleHeader.tsx`） | `/standards` の章記事・節ページ用の記事内ヘッダー。編ラベル＋章名を見出しとし、機関名・版を13pxのメタ情報に併記する（原本のページ番号は出さない）。配列のmetaは項目の途中で折り返さない。文書名・構造説明・分冊内部名は反復しない。詳細な原本情報は末尾の出典欄に置き、逐語ページのみ閲覧方法の lead を許容する | `breadcrumb` / `label` / `title` / `lead?` / `meta?（文字列または文字列配列）` |
| `StandardVerbatimTable`（`standards/StandardVerbatimTable.tsx`） | 章記事の逐語表を原文の空白・改行のまま表示する。背景`--paper`・文字`--ink-body`。横に続く表だけスクロール案内を表示し、キーボードでも読める | `pre`のprops |
| `PageHeader`（`layout/PageHeader.tsx`） | 下層ページの breadcrumb + eyebrow label + h1 + lead + meta + actions | `variant`: `band`(全幅帯)/`inline`(帯なし)。`titleSize`: `default`/`lg`。`width`: `wide`(既定)/`860`/`780`/`760` |
| `SectionBlock`（`layout/SectionBlock.tsx`） | セクション間余白・band 背景を統一。幅 `wide` は `WIDE_CONTAINER`（左右の余白を内側の要素に付ける）、読み幅 `860/780/760` は余白を外側に付ける | — |
| `MetaCard`（`ui/MetaCard/`） | 枠つきの区画の唯一の部品（radius/border/shadow を token に統一・カード内カード回避）。見出しは `title`・`lead`・`icon`・`serifTitle`。2026-11-17 に SectionCard を取り込んで廃止（`tests/section-card-ratchet.test.mjs` が手書きの外枠と見出しを止める） | `title?` / `lead?` / `icon?` / `padding?` / `trackNav?` |
| `ArticleHeader`（`ui/ArticleHeader/`） | docs 記事冒頭（breadcrumb + h1 + description リード + byline/meta） | — |
| `CurriculumSections`（`category/CurriculumSections.tsx`） | カテゴリページの体系表示。試験ガイド・テキストを**カードでなく目次調リスト**で見せ、章立て・出題分野の体系を一目で伝える（`CurriculumSection` 枠 / `CurriculumList` 目次リスト / `CareerSection` 横スクロールカードレール）。編成は `src/config/category-curriculum.json`（SSOT）、解決は `src/lib/category-curriculum.ts`（resolver・silent drop 防止の `unassigned` 付き）、健全性は `check-category-curriculum`（pre-commit・`guide`/`careerFeatured`/`textbookChapters` に加え `keywordSection` の slug 実在・重複・列数一致も検査し、検査した slug 参照数を出力する＝検査 0 件の偽 PASS 防止）。過去問テーブル群（`CategorySections.tsx`）・キーワード節（`KeywordSections.tsx`）とは併存。テキスト章がある分野の**要点 guide は各章の入口**（config `textbookChapters[].introGuides`）に「要点」マーカーで内包し、分野別対策との重複を回避 | `CurriculumList`: `blocks`/`numbered`/`collapsible`（テキストは章を `<details>` アコーディオン。`collapsible` 章の summary は `[章番号(config `chapterNo`)] [章タイトル] [N記事] [右端 `DisclosureChevron`]` の 1 行＝畳めば体系一目・開いてドリルダウン。`block.intro` で章頭の要点。分冊見出しは章タイトルより一段控えめな 13px 太字＋区切り罫線）。`CareerSection`: `featured`/`rest`（注目→残りの順で 1 本の横スクロール `CardRail`（ui/CardRail・左右矢印付き）に統合＝二次セクションを全件縦積みせず畳む。カード幅 clamp(240,80%,288px) で常に次カードを覗かせ scroll-snap で吸着。レールは最大 `CAREER_RAIL_MAX`=10 枚で打ち切り、超過分は「その他のキャリア記事 N記事」の `<details>` 目次リストへ＝リンクは閉状態でも DOM に残りクロール/内部リンク維持。テールの発見は記事ページの RelatedArticles（career タグ共有で自動相互リンク）と検索が担う。全カテゴリ共通・career 記事が無い資格では非描画） |
| `CategoryNavCard`（`ui/CategoryNavCard/`） | docs 記事の**カテゴリ内ナビ一覧**（PC 右サイドバー＋モバイル記事末の 1 コンポーネントで両面）。**学習系のみを載せ、転職・キャリア記事（`tags: [career]`）は入れない** — career は `group: guide` なので `classifyDoc` が `guide` を返し、素朴な filter だと混入する（2026-07-28 に civil-1 で 49 件中 26 件・civil-2 で 22 件中 10 件が混入していた）。civil の `guide` 分岐は **`resolveCurriculum` 経由**で examGuide 記載順 → unassigned の意図順に並べる（カテゴリページと同じ SSOT `category-curriculum.json` を共有・slug アルファベット順にしない）。判定述語は `isCareerDoc`（`lib/doc-classifier.ts`）に集約。転職導線はサイドバーのアフィリ枠とカテゴリページ `CareerSection` が担当。健全性は `check-career-separation`（pre-commit＝source 整合／CI＝`--built` で `data-nav-list="exam-guide"` 内に career リンクが無いこと）。**リンクは 2 行構成**＝1 行目 `shortTitle ?? title`、2 行目 `subtitle`（12px `--ink-muted`・`line-clamp: 2`）。解決は `lib/doc-title.ts` の `resolveNavTitle`（**title の分割はしない** — 区切り方言が 2 系統・2 段区切り 6 件・資格名除去で 21 件破綻するため実測で却下）。PC/モバイル両 variant で同一。frontmatter が欠けると長い title にフォールバックするので `lint-frontmatter` が guide の `shortTitle`/`subtitle` 欠落を MEDIUM 警告 | `variant`（sidebar/mobile）/ `category` / `currentSlug` / `docGroup` / `categoryArticles` |
| `ExamMatrix`（`category/ExamMatrix.tsx`） | 「**行ラベル × 種別リンク**」マトリクスの**全資格共通**レンダラ（過去問＝年度 or 科目 × 問題種別、建設部門キーワード節＝選択科目 × 種別）。デスクトップ=table／モバイル(<993px)=**1 行 1 レコードのチップリスト**（行ラベル＋存在するリンクだけ `ExamChipLink` 横並び）。**表は `min-w-full`（`w-full` にしない）**＝`w-full` は表を枠内へ縮めるため、縮まない値セルに押された行ラベル列が潰れて折返す（建設部門 8 列・記事カラム 527px で科目列 64px・行高 193px・節 1,453px の崩れが 2026-07-30 に発生。`min-w-full` なら内容が狭いときは全幅・広いときは自然幅で親が横スクロール）。**行ラベル列は `sticky left-0`** で横スクロール中も左に残す（背景は不透明 `--paper` が必須なので行 hover は `group-hover` で追従させる）。`CategorySections.tsx` の各 `*ExamTable`（civil-1/civil-2/総監/一次/建設部門）は整形して `columns`/`rows` を渡すのみ | `columns: string[]` / `rows: {key,label,labelTitle?,cells:{label,chipLabel?,doc?}[]}[]`（`labelTitle`=短縮表示時の正式名を title へ／`chipLabel`=モバイルチップだけ差し替え＝行ラベルが科目の面ではチップ側が年度を名乗る）/ `rowHeader?`（行ラベル列の見出し・既定 `年度`。キーワード節は `選択科目`、建設部門過去問は `科目`）/ `rowLabelWidth?`（`default`=年度 nowrap／`wide`=長い科目名を全幅行見出しにしてチップを次行へ）/ `dense?`（列が多い面のセル左右余白 `px-2`＋チップを mono 詰め。**縦 `py-2` は詰めない**＝タップ標的の高さを保つ）/ `tableFrom?`（table に切り替える最小幅。既定 `desktop`=993px／`wide`=`xl`(1280px)。**「表が記事カラムに収まる幅でしか table を出さない」ための切替**＝建設部門 8 列は自然幅 600px で、記事カラムがそれを満たすのは viewport ≥1,116px（内容幅 = V − 516）。それ未満はチップリストで見せるので**全幅域で横スクロール 0**）。チップ=`ExamChipLink`（`dense` 対応）。`rowLabelWidth='wide'` は ≥769px（`zenn-tablet`）で行ラベルを inline に戻し `min-w-[10rem]`（最長ラベル幅）で揃える＝1 レコード 1 行に圧縮（これ以上広げると 1024px 帯でチップが 2 行に折返す） |
| `PE_CONSTRUCTION_SUBJECTS`（`lib/pe-construction-subjects.ts`） | 建設部門の 必須科目I ＋ 11 選択科目の**行ラベル単一真実源**。同一ページに縦に並ぶ 2 つのマトリクス（過去問＝科目×年度、キーワード節＝科目×種別）が同一表記・同一順であることが「同じ行を横に読む」設計の前提。`short` は狭い記事カラム（993〜1150px＝527px）で折返さない表示形（例 `鋼構造・コンクリート`／`河川・砂防・海岸`／`施工計画・積算`＝既存記事の `shortTitle` 語彙に合わせる）で、正式名は `title`/`aria-label` に残す。キーワード節側は `category-curriculum.json` の `keywordSection.selective.subjects[].label`/`fullLabel` に同じ表示形を書き、**ドリフトは `check-category-curriculum` が定義行と突合して HARD FAIL** させる | `subjectDisplayLabel(s)` / `subjectFullLabel(s)` / `findPeConstructionSubject(key)` |
| `KeywordSections`（`category/KeywordSections.tsx`） | **キーワード節（`keyword` group）のレンダラ**。建設部門の 35 本を 3 列カードグリッド（12 行・実測 ~2,600px）から**必須科目I ブロック＋選択科目 科目×種別マトリクス**（desktop ~1,160px）へ圧縮した実装（2026-07-30）。構成＝ブロック見出し（ラベル＋件数＋罫線・`CurriculumList` の分冊区切りと同様式）／先頭 1 本の `LeadRow`（左に accent 縦罫）／`KeywordChip` 帯（**白地＋罫線**＝`ExamChipLink` の accent-fill 地とは別実装。12 枚並べると面が青一色になるため）／選択科目は `ExamMatrix`（`rowHeader="選択科目"`・`rowLabelWidth="wide"`）。チップの表示ラベルは種別サフィックス（` 論点キーワード`/` 論文の論点`/` 論文`）を落として圧縮し、**`aria-label` には省略前の記事名**を渡す。アンカー `sec-keyword` は `DocSection` 時代と同一（`NextStepNav` 等の既存リンクを維持）。編成は `category-curriculum.json` の `keywordSection`（SSOT）、解決は `resolveKeywordSection`（未割当は「その他」で必ず表示＝silent drop 防止）、健全性は `check-category-curriculum`。config 未定義のカテゴリは従来のカードグリッドへ fallback | `section`（`ResolvedKeywordSection`）/ `title` / `description?`（節タイトル・説明は `category-groups` の `GROUP_DESCRIPTIONS` が真実源なので config に持たせず渡す） |
| `CardRail`（`ui/CardRail/`） | **横スクロール カードレールの共通コンポーネント**（client）。見た目は globals.css `.card-rail`（scroll-snap・カード幅 clamp で次カード覗き・右端フェード）、この component は左右端の**浮き矢印オーバーレイ**を追加（クリックで 1 画面ぶん scrollBy・端に達した側は自動非表示・全カード収容時は両方非表示・sm 未満は非表示＝モバイルはスワイプのみ）。矢印は角丸なし細線ボタン（DisclosureChevron と同 path）。縦センタリング/左右反転は inline style（Tailwind transform 系は本 build 不可）。CareerSection で使用・他セクションでも再利用可 | `children`（カード群） / `ariaLabel?` |
| `OgpThumbRow`（`category/CategorySections.tsx`） | `ArticleThumbRow` の `feed` 型を呼ぶ薄いラッパ（2026-11-16 に統一。見た目・計測・サムネ寸法は `ArticleThumbRow` が持つ）。「よく読まれている記事」（`PopularShowcase`・`rank` 付き）と各セクションの OGP 行（`DocSection layout="ogp-rows"`・`rank` 無し）で共用。サムネは `aspect-[1200/630] w-[124px] sm:w-[168px]`。**`self-start` 必須**＝親 flex の `align-items:stretch` がサムネをテキスト列の高さに引き伸ばし `aspect-ratio` を無効化する縦伸び事故を防ぐ（2026-07-15 根治。横並び flex 内で aspect 比を保つ要素には常に付ける）。OGP は R2 配信・全 published で CI 実在保証 | `doc: DocMeta` / `rank?: number` |
| `DisclosureChevron`（`ui/DisclosureChevron.tsx`） | **アコーディオン（`<details>`）開閉アイコンの単一実装**（細線シェブロン・右向き→開くと 90°回転）。FAQCard・CurriculumList（テキスト章）共通。回転は `.disclosure-chevron`（globals.css の素の CSS）。**Tailwind の transform 変種は正常に効く**（2026-08-20 実測。旧記述は測定ミス＝hidden タブで transition が進まない）ので、素の CSS を使う理由は prose 記事内 `<details>` と見た目を 1 箇所で共有するため。prose 記事内 `<details>` も同一 path を `--disclosure-chevron` マスク＋`[open]` 回転で使う（path の真実源は DisclosureChevron） | `className`（色・サイズ passthrough） |
| `Disclosure`（`ui/Disclosure/Disclosure.tsx`） | **開閉（native `<details>`）の単一実装**。JS を使わず、閉じても中身は DOM に残る（内部リンクとして読まれる）。見出し行は `disclosure-summary`（globals.css・`::-webkit-details-marker` と `::marker` を両方消す）＋`focus-ring`＋`min-h-11`、矢印は `DisclosureChevron`。src/ の素の `<details>` は `tests/disclosure-ratchet.test.mjs` が止める（例外 0 件・MDX 記事内の details は対象外）。右サイドバーの運営者（`AuthorSidebarCard`）は畳まず常に出す | `summary`（題名・h タグ可）/ `meta?`（矢印の手前・件数など）/ `variant`: `card`（枠・紙色・開くと枠が accent）/ `plain`（枠なし・罫線は `className` で足す）/ `radius`: `content`（既定）/ `section` / `inline`（入力欄と並ぶ小さな部品・余白 px-3 py-2）/ `none`。tailwind-merge は `rounded-card-*` をまとめないので角はクラスの上書きでなくここで決める / `chevron`: `end`（既定）/ `start`（題名が複数行になる FAQ・見出し行を上でそろえる）/ `summaryClassName?` / その他の `<details>` 属性（`open`・`hidden`・`data-*`）はそのまま渡る |
| `NextStepNav`（`ui/NextStepNav/NextStepNav.tsx`） | guide（要点）記事末の「次のステップ」導線。読者を演習（過去問）・テキスト・分野へ送り行き止まりを解消（リンク先はカテゴリ hub の `sec-*` アンカー＝季節 note CTA と同居）。解決は `src/lib/next-step.ts`（カテゴリ別・純関数）。`MetaCard` の `trackNav` で回遊クリックが `internal_nav_click` 計測に乗る。キャリア記事では非描画（転職導線と非競合）。回遊ナビの GA4 計測は `data-cta="nav"`＋`MetaCard trackNav`／`AnalyticsProvider` の `nav` 種別 | `category` |
| `QualificationBridge`（`ui/QualificationBridge/QualificationBridge.tsx`） | 実務記事（`civil-practice`）の記事末と共通仕様書の章末に置く「業務経験 → 資格」カード。資格を意識していない読者に立場 3 択（発注者／施工会社／迷っている）で既存の資格ページへの入口を示す。本文に試験文脈を入れない規約は維持し、本文の外に 1 枚だけ置く。対象・文言・遷移先は `src/config/qualification-bridge.ts`。GA4 は root の `data-cta="qualification-bridge"` で表示（`qualification_bridge_impression`）、各リンクの `data-cta-label`（立場）でクリック（`qualification_bridge_click`）。EXP-012 | `placement` |
| `HubCtaBanner`（`ui/HubCtaBanner/HubCtaBanner.tsx`） | 資格別6:5の完成画像を使う教材導線。カテゴリhub、記事末尾、サイドバーで共用し、直前期は商品画像、平時は資格共通画像を表示する。画像未登録時は背景イラスト＋HTML意匠。既存の季節判定・L2もくじURL・UTMを維持する | `cta` / `placement` |
| `NoteImageCta`（`ui/NoteImageCta/`） | 承認済みの完成R2画像を伸長・クロップせず表示する。商品専用画像、資格×教材形式の本文2:1画像、資格共通6:5タイルを `note-cta-images.ts` で選ぶ。通常は画像のみ、`compact`は画像と識別用の商品名を横並びにし、`actionLabel`指定時は案内を添える。`showDescription`を指定した面では商品名と収録内容を併記する。価格は表示しない。収録範囲の誤認を防ぐ `scopeNotice` がある場合だけ、画像の直前に短い注記を表示する。共用画像の記録は `content/site/_shared/pop-image.json`、一次PDF専用画像は `content/site/pe-first-stage/_shared/pop-image.json`。GA4のラベル・配置を保持 | `href` / `image` / `trackLabel` / `placement` / `compact?` / `showDescription?` / `actionLabel?` / `className?` / `scopeNotice?` |
| `MagazineHeroCta`（`ui/MagazineHeroCta/`） | 記事中間・MDX本文の強CTA。完成画像を `NoteImageCta` で表示し、未登録時は資格背景＋円形アバターのHTML意匠へフォールバックする。**EXP-053（DN-0949）実行中**: 画像のある商品では画像案とHTML意匠案の両方を描き、`<html data-note-body-variant>`（`src/lib/note-body-experiment.mjs` の head スクリプト）で片方だけ見せる。`MagazineInlineCard` も同じ（画像案＝compact 画像・文字案＝横長の商品名・説明カード）。複数商品の列挙は `variant="inline"`＝`MagazineInlineCard` のcompact表示を使う。公開判定は `getMagazine()`、GA4は商品ID入りラベル・配置・表示インプレッションを共用 | `id`（`MagazineId`）/ `utmContent` / `placement` |
| `MagazineTopBanner`（`ui/MagazineTopBanner/`） | 記事冒頭の個別教材CTA。通常は完成画像のみを優先し、多問の過去問では`compact`で小さな画像・短縮タイトル・内容を見る案内を横並びにする。2級二次のR07・経験記述の書き方・例文の冒頭に限り、商品名・収録内容も併記する。画像未登録時は短縮タイトル・価格のHTML意匠を表示する。`resolvePlacement().top` と `getMagazine()` で対象・公開可否を決め、既存GA4ラベル・配置を保持する | `magazineId` / `url` / `title` / `price?` / `badge` / `trackLabel` / `compact?` |

**開閉と目次ナビ（2026-10-26 移行）**: 開閉は `Disclosure`、目次・サイドナビの並びは globals.css の `@utility` に寄せる。shadcn/ui・Radix はサイト本体に入れない（静的書き出しの全ページに client JS と 2 系統目のトークンが入るため。管理画面だけで使う）。shadcn の Sidebar の構成（Group / Menu / MenuSub / MenuButton・`data-active`）は名前と構造の参考にだけ使う。フォーカス管理が要る部品（スマホの引き出し・切り替えメニュー）を作るときだけ、その部品に限って再検討する。

| 箇所 | 移行前（枠／矢印／マーカー消し） | 移行後 |
|---|---|---|
| `TableOfContents`（モバイル目次） | card／lucide `ChevronDown` 180°／`marker:hidden` | card（矢印をサイト標準の右→下へ） |
| `QuestionJumpNav`（問題番号） | なし／`DisclosureChevron`／`::-webkit-details-marker` | plain |
| `CurriculumSections`（章・その他のキャリア記事） | card／`DisclosureChevron`／`marker:hidden`・フォーカスなし | card |
| `FAQCard` | 枠と余白を details 側／左の `DisclosureChevron`／フォーカスなし | card・`chevron="start"` |
| `ArticleFooter`（モバイルの記事一覧） | `rounded-card-section`／文字 `⌄` 180° | card・`radius="section"` |
| `Footer`（資格・実務から探す） | 上下の罫線／`DisclosureChevron` | plain＋`border-y` |
| `PolicyList`（ほかの計画） | 背景なしの枠／矢印なし | card |
| `TopicArticles`（絞り込み・資格ごとの束） | `rounded-card-inline`／card、矢印なし（既定の三角） | card・`radius="inline"`／card |
| `ArticleSidebar`（運営者・保有資格） | 角あり枠／既定の三角 | 開閉をやめて常に表示（カテゴリ hub の右欄と同じ） |
| `StandardsAttribution`・`/standards/compare` | 上罫線・既定の三角／角あり枠 | plain＋`border-t`／card・`radius="none"` |
| `StandardsNavigation`（ほかの文書・モバイル欄・目次の編） | 各種（目次の編は `standards-tree` の mask の矢印） | plain＋`border-t`／card・`radius="none"`／plain（行の高さ・字は `standards-tree` の `[data-tree-book] > summary`）。目次の章は開閉ではなく章名のリンク＋開閉ボタン（`<summary>` にリンクを入れない） |

目次・サイドナビの並びは、`TableOfContents` の `.toc-content`（点と縦線）と基準類の `standards-tree`（縦線は 1 本・表示中は背景色）の 2 形が残る。行ごとに長いクラスや SVG を並べると 1 ページ数十 KB 増える（`standards-tree` で右の欄 58KB → 13KB）ので、並びの見た目は常に globals.css に置き、部品側は構造（`ol`/`li`/`a`・`aria-current`・`data-active`）だけを書く。

**共通フッター**: 資格・実務リンクは既存カテゴリ索引から解決し、PCでは最大3列で表示、スマホでは native `<details>` に折りたたむ。サイト案内は横並び・折り返しとし、紹介文は1行に絞る。広告表記・著作権表示を残し、技術構成の表示は置かない。リンクの操作領域は44px以上を維持する。

**共通操作と一覧の入口（2026-09-08）**:

- ヘッダー・スマホメニュー・フッターから `/tools` を「計算・演習」として案内する。スマホメニューは画面高内でスクロールでき、開いている間は背面を固定する。閉じた時のみトリガーへフォーカスを戻し、初回表示で移動させない。画面幅がPCへ変わった時も固定を解除する。
- 明暗切替は保存設定の `system` ではなく、実表示の `resolvedTheme` を反転する。アイコン・読み上げ名も同じ状態を使う。
- 検索の確定条件はURLの `q`・`category`・`page`。再読み込み・戻る・共有で復元し、条件変更は1ページ目へ戻す。資格だけの解除と全検索リセットを分ける。選択ボタンは44px以上＋選択状態のARIAを持ち、ダークの明色アクセントには濃色文字を使う。
- 資格トップの `CategoryJumpNav` は2〜3列で全項目を表示し、過去問を先頭にする。人気記事は学習セクションの後ろで最大2件。PC右列の先頭は演習・復習と関連ツールへの入口とし、基本は `CategoryStudyNav`、コンクリート技士は専用の学習・教材・関連ツール枠を使う。ツール名とURLは `src/lib/tools.ts` を共有し、記事末の `RelatedTools` は明示した対応記事と資格別の過去問にだけ表示する。
- テーマ詳細は記事検索を常時表示し、資格・記事種類を開閉欄へ収納する。選択条件・件数・解除は閉じても見える位置に置く。
- トップはHeroの次に資格一覧を置く。更新情報は下部の「最新の記事」にまとめ、同じ記事の更新帯を重複表示しない。

`not-found` は Header/Footer を持たない設計のため PageShell を使わない（意図的な例外）。

### 3.2 幅の基準

| 用途 | 基準 |
|---|---|
| Site shell（外枠） | `max-w-[1280px]` + `px-4 sm:px-6 lg:px-10`（真実源 = `layout/container.ts` の `WIDE_CONTAINER`。最大幅と余白は同じ要素に付ける。手書きで分けると 1280px を超える幅で中身が左右 40px 広がる＝`npm run site-visual-review` の edge） |
| Article shell（2カラム） | `max-w-[1280px]` + カラム間 `gap-10`(40px)。実務の手引きの記事だけ `lead` で左に目次（240px）を足し、`handbook:`（≥1400px）で `max-w-[1520px]` に広げる。記事（`flush-mobile`）は外周 `--shell-gutter`・列間 `--shell-gap`。真実源 = `TwoColumnShell` |
| Content rail（読み幅） | `max-w-[780px]`〜`860px`（PageShell `rail`） |
| Sidebar | `316px`（`w-[316px]`＝300px バナー + 内側 padding 16px・`TwoColumnShell` 所有・≥993px でのみ表示） |
| 記事カード 横 padding | ≤576px `16px`（`--article-gutter-sp`）/ ≥577px `--article-pad`。本文が狭くなる 577px と 993px（右欄が出る）では外周 16px・内側 20px・列間 24px から始め、幅が広がるにつれ 40／44px へ傾斜で戻す（2026-12-21・段で急に変えない）。表（`.table-scroll`）は左右の余白 0・幅 100% |

単カラムページでも外枠は変えず、読み幅は内側 content rail で制御する。
2カラム（docs/category/standards 下層）は必ず `TwoColumnShell` を使い、コンテナ・サイドバー幅・gap を手書きしない。
モバイル（≤576px）は記事カードを外周0でフルブリードし、設問カード（`.prose-blog details`）は
`--article-gutter-sp` を負マージンで相殺して真の全幅化＋内側同値 padding の単層にする（二重 padding 回避）。

### 3.3 Hero / PageHeader

- **Hero はトップページ専用。** 下層ページは原則 `PageHeader` に統一する。
- トップHeroの仕様は§1と [brand-image-system.md](../reference/brand-image-system.md) を参照する。
- `/links` も大型 Hero ではなく薄い `PageHeader` + action grid。
- `/about` / Tools / Legal / Search も同じ上部構造に寄せる。

### 3.4 右サイドバー

右サイドバーを置くのは以下の**6 系統のみ**:

- `/docs/[slug]`（記事 = `ArticleSidebar`）
- `/category/[slug]`
- `/standards` とその下層（トップ＝テーマ・実務記事・比較／データ利用、地域以下＝`StandardsNavigation`）

- `/search` と `/topics`（2026-11-21 運営者依頼で追加）。並びは一覧ページ共通の `IndexRail`（`layout/IndexRail.tsx`）: AdSense → よく読まれている記事 → 転職バナー → 新着の記事 → AdSense（2 枚目）→ 運営者 → 資格・分野から探す。広告（AdSense・転職）どうしは隣り合わせない。転職の面は `topic-rail`・`search-rail`（ピクセルはページで描く面のうち優先順の最も高い 1 面・`pixelFor`）。下に空きが残れば記事と同じく AdSense だけを散らす（`withRailAdSense`・`stretchAside`）。
  - `/search`: 広告は検索語があり結果が 1 件以上のときだけ（`SearchRailAd`）。右の欄はサーバーで組み、広告の有無だけを検索の状態から決める（client で組むと /search のチャンクが膨らむ・DN-0684）。PC では本文の「よく読まれている記事」を隠す。絞り込みは本文に残す（右の欄は 993px 未満で消える）
  - `/topics`: 広告は常時（22 テーマの入口が常にある）。本文は区分へ飛ぶリンク＋2 列のタイル。テーマが 2 枚以下の区分は末尾の 1 区画にまとめ、タイルの eyebrow に元の区分名を出す（区分の定義は変えない）
- `/topics/[slug]`（テーマの個別ページ・2026-11-23 運営者判断で 1 列の帯から 2 列＋右の欄へそろえた）。右の欄は `TopicRail`（`topics/TopicRail.tsx`）: 転職バナー（面 `topic-rail`・ピクセルは末尾の `topic-end`）→ まず読む記事（`featured`）→ 運営者、下に続く組（このテーマの人気・新着。1 組目に AdSense）、欄の最後に追従ブロック（本文の区画の目次＋AdSense 1 枠）。note の教材と関連テーマは本文の区画にあるので右の欄で繰り返さない。本文の区画は `SectionBlock` の全幅の帯ではなく、左の列の `TopicSection`（id つき・追従ブロックの目次の飛び先）

**本文の列は 1 枚の白い面に載せる（2026-11-23）**: 右の欄のある 2 列のページは、本文の列を `MetaCard padding="none"`（`card-surface-section`）か、記事の `article`（`bg-(--paper)`・枠・影）1 枚に載せ、見出しから本文の最後までをその中に置く。灰色の地に直に載せない（テーマのページ〔個別・索引〕が背景の上に直に載り、どこまでが本文か分かりにくかった）。検索だけは結果が 1 件ずつのカードなので除く。**機械**＝`check-cta-density` の `main-without-surface`。

以下には**追加しない**: `/links`・`/about`・`/privacy`・`/terms`・`/tools`。
理由 — links=試験カードを全幅で大きく / about=本文そのもので右に逃さない。

**右の欄の部品（2026-11-17 共通化）**: 右の欄の中身は `RailStack`（`ui/RailStack/RailStack.tsx`）だけが描く。記事（`ArticleSidebar`）・資格トップ（`CategoryPage`）・基準書（`StandardsNavigation`・`/standards` トップ）は並べるもの（`items`＝種類と中身）と下に続く組（`groups`）を渡すだけで、入れ物の div を手書きしない。並べる 1 つ 1 つは台帳 `src/lib/rail-kinds.mjs` の種類（nav・thumbs・tree・years・questions・author・bridge・note・career・adsense）を持ち、`data-rail-kind` の div で包まれる（中身が空なら畳む）。カードの外枠と題名は `MetaCard`（`padding="compact"`・`title`・`titleAside`・`eyebrow`）、文字の一覧は `LinkRow`（現在地は `current`）で、目次ツリー・年度の表・設問のチップも外枠は `MetaCard`。広告と note の画像の CTA だけが固有の形で、中身と配置の正本は `site-cta-surfaces.json` とアフィリエイトの配置ルール。コードは `tests/rail-ratchet.test.mjs`、ビルド後の HTML は `check-cta-density` の `rail-without-stack`・`rail-kind-unknown` が止める。

**上端揃え（docs/category/standards 共通）**: メイン本文と右サイドバーの上端は揃える。縦位置は `TwoColumnShell` の `aside py-10` ＝ main の上 padding（≥993px で 40px）が唯一の供給源で、**サイドバー先頭要素・main 先頭要素に独自の `margin-top` を持たせない**（先頭が下がって上端がズレる。例: 旧 `SidebarAdBanner` の `mt-3` を撤去して是正）。

**PC 右サイドバー（`/docs`）は 3 ブロック構成**（2026-11-16 改訂・DN-1218、2026-11-23 に追従ブロックを追加）:
1. **上の束（上詰め）**: note もくじタイル（`HubCtaBanner`・1 枚・utm `-docs-sb`。HUB 対応資格 & 非 career 記事のときのみ）→ 運営者プロフィール → 設問ナビ・カテゴリナビ・ピラーナビ。目次は本文の上（`TableOfContents`）。
2. **下に続く束**（`RailContinuation`）: 回遊カード（サムネイルつき）の組を、本文の長さから見積もった数（`articleSidebarGroupCount`）だけ上詰め（組の間 24px）で並べ、1 組目と 3 組目のカードの上にだけ AdSense の枠を置く（`withRailAdSense`・上限 `RAIL_GROUP_AD_MAX`＝2・`src/lib/rail-kinds.mjs`）。カードの無い組は作らない（上詰めで広告が続くため）。
3. **追従ブロック**（`RailFollow`・`RailStack` の `follow`・欄の最後）: 上の束と組が流れ切ったあと、画面の上端（16px）に残って「このページの現在地」の目次（`TableOfContents` の `compact`＝現在地の周り 5 行・1 項目 1 行で高さを変えない。高さが変わると下の広告が動いて表示ずれになる。行の選び方は `src/lib/compact-toc.mjs`）と AdSense の rail 1 枠を見せる。広告の形は画面の高さで決める（目次の下に 600px 入れば縦長、入らなければ 300×250）。ブロックが画面に収まらないときは追従させない。見出しの無いページ（資格トップ・年度別の過去問）は広告だけ。
   2026-11-23 運営者判断: 以前は組の下の空きに縦長の AdSense を 1,000px ごとに最大 40 枠並べていたが、長い基準書の章（1-3 章・高さ約 5.6 万 px）で 1 ページの手動の枠が 71 になり、本番の AdSense は上から約 19 枠しか処理せず右の欄が空白のままだった（Playwright で push を数えて確認）。
   **右の欄の転職バナーは上の束の先頭から 2 つまで**（`RAIL_AFFILIATE_MAX`・記事・基準書・資格トップ共通・2026-11-22 運営者判断）。下に続く組には置かない（転職バナーは 28 日で表示 24,450・クリック 24＝0.10%、基準書・キーワードはクリック 0。GA4 2026-10-18〜11-14）。2026-11-16 運営者判断: 残りの高さへの均等割りは組の間に約 500px の余白が出た。手元・プレビュー（localhost・pages.dev）の AdSense の枠は広告を要求せず、破線の目印にユニット名を出す（`AdSlot`）。

> **右の欄で追従（sticky）するのは欄の最後の `RailFollow` だけ。欄内スクロール（`max-h`＋`overflow`）は使わない**（2026-11-15 運営者指示で全ページから撤去し、2026-11-23 運営者判断で欄の最後の 1 ブロックだけ戻した。sticky の下に置いた要素は届かなくなる過去事故があるので、追従ブロックの下には何も置かない＝`check-cta-density` の `rail-follow-not-last`。AdSense の追従は幅 300px 以下・画面に 1 つ・PC のみ。自動広告のサイドレールは管理画面で切る）。同じ「上の束＋下に続く束」を基準書の章・節（`standardsSidebarContinuation`）と資格トップ（`categorySidebarContinuation`）にも使い、組の数・カードの選び方・AdSense の組（`withRailAdSense`）は `src/lib/rail-continuation.ts` に集約する。note もくじタイルは記事末尾（`ArticleFooter`・utm `-footer`）と PC サイドバー（utm `-docs-sb`）に各 1 枚を併掲し全 HUB ページで統一（2026-07・個別マガジンタイルは廃止）。

**`/standards` トップ**: カテゴリページと同じ `card-surface-section` の白い本文面に `PageHeader`（タイトル＋件数のみ・lead なし）・よく使う文書・発行機関一覧（各機関の文書名リンク付き）をまとめる。目視確認件数・文字化け置換文字数など運営向けの品質集計はトップに表示せず、出典は末尾の `StandardsAttribution`（1 行＋開閉）に残す。全国の入口として各発行機関を同列に扱い、特定地域の文書を重複して特出ししない。内部は罫線とリストで区切り、カードを重ねない。右列は `StandardsExplore` で技術テーマ→公開済み実務記事→地域比較・データ利用を案内し、サイト内回遊を担う。テーマ名・記事名・公開状態・URLは既存索引から解決する。モバイルは同じ回遊カードを本文の後に表示し、出典は別カードで末尾に置く。

**基準書の画面の情報密度**: `/standards` 配下のブロックは「本文」か「本文への導線（文書名・章名のリンク一覧）」のどちらか。説明文は H1 直下の短い 1 行まで、出典は `StandardsAttribution` 1 つに集約（見える 1 行＋`Disclosure` に全文・法的リンクは DOM に残す）。転職は画像バナー（右の欄・本文中・本文末。配置は `config/affiliate-placements.json`）だけで、文字の転職カード `AffiliateSlot` は置かない。
- マーカー契約: `data-standards-list` = `major`（トップのよく使う文書）/ `agencies`（発行機関）/ `documents`（機関ページの文書）/ `chapters`（文書ページの章）、出典は `data-standards-attribution`。回遊計測は `data-cta="nav"` の label `standards-agency` / `standards-document` / `standards-chapter` / `standards-tree` / `standards-section-nav`。
- ゲート: `npm run check-standards-density`。最初のリスト／本文までの説明文 60 字以内・トップの発行機関リンク 11 以上かつ主要文書 3 以上・出典はちょうど 1 つで見える文字 160 字以内・転職カード 0。

**PC 右サイドバー（`/standards` 下層）**: 地域→文書→編・章・節の目次のうち現在地に必要な階層を表示し、欄内スクロールは使わない。章・節ページは上の束（転職バナー 2 面・目次・回遊・資格の橋渡し）の下に「下に続く束」（同じ文書の前後の章・近い実務/試験対策の記事・同じ資格の人気/新着。1 組目と 3 組目に AdSense・転職バナーは置かない）を本文の長さに応じて並べ、欄の最後に追従ブロック（本文の節・条の現在地＋AdSense 1 枠）を置く。著者カードは置かない。モバイルでは同一リンク群を `<details>` に畳み、右サイドバーが消える幅でも階層移動を維持する（モバイルの「資料内を移動」の中に広告は出さない）。

**基準類の機関・文書一覧**: `TwoColumnShell` の本文をトップと同じ白い面にまとめ、`PageHeader variant="inline"` と読むための一覧を内包する。機関ページの文書は `StandardDocumentCard variant="row"` でカードの入れ子を避ける。文書の先頭は文書名・版・章数・ページ数、続いて章選択。原本SHA-256・分冊構成・同一原本の情報は末尾の `StandardsAttribution` の開閉欄へ置き、判読注記は本文の入口に残す。モバイルの詳細ナビは一覧の後ろに置き、上位階層へのリンクは冒頭のパンくずで提供する。

---

## 4. 記事タイポグラフィ（`.prose-blog`）

真実源は `globals.css` の `@layer components`。

- **本文**: 16px / line-height 1.8 / weight 500（中太）/ `letter-spacing 0.03em`（2026-07 追加・和文可読性）。`text-autospace: normal`。段落間は `p + p` で `1.5em`。見出し直後の p は `0.3em`（ほぼ密着）。コード・数式（`code`/`pre`/`.katex`）は `letter-spacing: normal` でリセット。
- **見出し共通**: `font-feature-settings: "palt" 1`（仮名・約物を詰める）+ `letter-spacing 0.02em`（呼吸を戻す）。2026-07 に旧 `-0.01em`（ラテン主体前提）から反転。
- **h1**: ゴシック・weight 700・28px・行間 1.4・**罫線なし**（旧・明朝/白抜き/下線は 2026-06-26 廃止）。色 `--ink`。
- **h2**: ゴシック・700・22px・**装飾なし**（旧・黒背景白抜きは廃止）。`margin 2.8em 0 0.8em`（セクション区切りを余白で作る）。
- **h3**: 700・19px・**左 4px アクセントバー** `border-left-color: var(--accent)` + `pl-4`。
- **h4**: semibold・17px・**左 2px 細罫** `var(--rule-soft)` + `pl-3`。色 `--ink-body`。
- **リンク**: `color: var(--accent)` + 半透明 accent アンダーライン（offset 4px、hover で濃く）。
- **表**: soft border（`--rule-soft`）+ thead 背景 `--accent-fill` + th はモノスペース・大文字・11px・letter-spacing。`rounded-card-content`。最初列（ラベル列慣習）は `white-space: nowrap`。
- **details / blockquote / code / pre**: editorial soft rule（`--rule-soft`）。インラインコードは `--accent-fill` 背景 + `--accent` 文字。
- **多問の過去問**: 本文前に問1へ直行するリンクと閉じた番号一覧を置く。番号は本文・右ナビとも44px以上。native `details`でJavaScriptなしでも番号を選べる。
- **年度別過去問の画面外描画の省略**（DN-0814）: `DocPage` の年度別過去問（`isQuestionSeries`）は `.prose-blog[data-offscreen-render="skip"]` になり、直下の `p`・見出し・`ol`/`ul`・`details`・`blockquote`・`.katex-display`・`.table-scroll` に `content-visibility: auto` が掛かる（スマホで「解答・解説」の開閉やタップのたびに 1 万要素の描画が走り INP が悪化していたため）。掛けるのは幅 1024px 未満だけで、PC は実寸で並べる（#問題-noN や検索の文字列ジャンプで途中に着地すると、仮の高さ 200px が実寸に置き換わって CLS 0.42〜0.98 が出たため・2026-11-12）。封じ込めで中の余白が外へ相殺しなくなるので、対象は中の余白が外へ出ない要素に限り、`ol`/`ul` は先頭・末尾の `li` の余白を 0 にして高さを揃えている。対象を足すときは、足す要素の高さが変わらないことを実測する。
- **モバイル（≤576px）**: 本文 16px、見出しは em 比例で縮小、table/blockquote/pre はフルブリード化（左右 margin 0）。details（設問カード）は `--article-gutter-sp` を負マージンで相殺して記事カード端まで真の全幅化＋内側同値 padding の単層構成（table 等の単純 margin 0 とは別メカニズム・詳細 → §3.2）。
- **KaTeX**: 本文サイズに揃える（`.katex { font-size: inherit }`）。display 式は `--color-surface` 背景 + `overflow-x: auto`。長い式は横スクロール。

---

## 5. 5 つのデザイン原則

1. **Layered** — Background（地色 `--bg`）→ Surface（カード/表/details = `--paper`）→ Text/Object（`--ink`/`--ink-body`）の 3 層。
2. **Contrast** — WCAG 2.1 AA。通常テキスト 4.5:1 / 大テキスト・UI 3:1。本文 `--ink-body` on `--paper` は十分。
3. **Semantic** — 色は用途で固定。リンク=`--accent`、成功=`--color-positive`、警告=`--color-warn`、危険=`--color-danger`。色だけで情報を伝えない（アイコン/テキスト併用）。
4. **Minimal** — 装飾は最小。見出し階層で視覚ヒエラルキー。カード/枠はグルーピング目的のみ。モーションは抑制（クリック可能カードの hover 演出 = 影の深化＋`translateY(-2px)` まで。`.card-interactive` を使う。scale・色反転・長い duration は禁止）。
5. **Grid** — 外枠 1280 / content rail で読み幅 / line-height 1.8（日本語長文最適）/ セクション余白は `SectionBlock` で統一。

---

資格トップの受験ガイドは `CurriculumList thumbnails` で `OgpThumbRow` の画像＋記事名＋説明を表示する。コンクリート3資格はテキスト・演習/過去問の一覧にも適用。章構造・記事順・`sec-*` アンカーは維持し、章見出しがある場合の行見出しは `h4`、ない場合は `h3` とする。年度比較表と大量のキーワード索引は画像化しない。実務は `previewFirst` で工種別ジャンプと各工種の先頭1記事だけ画像を付ける。

一覧のOGP画像は `ContentThumbnail` を共用する。248/336/640pxのWebPを`srcset`で選択し、取得失敗時は原本PNGへ戻る。装飾画像は空alt、画像枠は1200:630、横並びでは`self-start`を必須とする。原本はSNS共有用として維持。生成・供給は`build-ogp-thumbnails.mjs`と`ogp-supply.yml`、置き場は公開R2。サイズ指定だけで転送量を減らしたと扱わない。

テーマ別詳細は `TopicArticles`：ガイド・実務を優先した入口3件と資格別の開閉一覧、資格/種類/キーワード絞り込み。初期HTMLで全記事リンクを保持し、JavaScriptなしでも開閉して閲覧できる。テーマ索引は `TopicIcon` の図記号で区別する。ツール一覧は用途別3区分と入力→結果の説明を添え、実行フォームに装飾画像を増やさない。検索の資格選択肢は`categories.json`から解決し、ガイド・実務の画像はページから、過去問・用語・法令の意味タイルは検索の索引（`data-pagefind-meta="tile[data-thumb-meta]"`）から出す。基準資料カードは機関・年度・文書種別を優先し、品質数値は詳細で確認する。

## 6. アクセシビリティ

- `<img>` には内容を説明する `alt`。装飾画像のみ空 alt 可。
- 表の `<th>` に `scope="col"|"row"`。
- リンクテキストは行き先が分かる文言（「こちら」「ここ」単独は不可）。
- タッチターゲット 44px 以上。
- **フォーカス表示**: リンク・ボタン・入力欄・textarea・select などの操作要素は、ブラウザ既定 outline を残すか `.focus-ring` を付ける。
- **ダークモード**: bare な border は既定で `--rule-soft` に追従するが、明示的に色を付けた border には必ず `dark:border-*` を併記する。
- **コントラスト 4.5:1（WCAG AA）は E2E の axe がゲート**（`npm run test:e2e:a11y`・critical 0 かつ serious が `e2e/a11y-baseline.json` を超えない）。dark で `text-white` を使うバッジ／CTA は背景トークンが薄色に反転しないか確認する（`bg-brand` は dark で `#93b8e0` になり白文字は 2.06 で落ちる）。既知 29 箇所は DN-0251。
- **横スクロール領域（`<pre>`・`.katex-display`・`overflow-x-auto`）には `tabIndex={0}`**（MDX 由来は `rehype-scrollable-focus` が自動付与。React で書く場合は自分で付ける）。

---

## 7. UI 実装ルール（`.tsx`）

CLAUDE.md §7 と一致:

- デザイントークン使用（`rounded-card-*` / `shadow-card-*`）。生値 `rounded-xl shadow-md` 直書き禁止。
- 色は token / Tailwind semantic（`brand`/`ink-strong`/`ink-body`/`ink-muted`/`positive`/`warn`/`danger`）または editorial 変数（`var(--accent)` 等）。
- `dark:border-*` を必ず書く。インライン `style={{ borderColor }}` 禁止（`dark:` クラスを上書きするため）。
- 操作要素には `.focus-ring` を付ける。`focus:outline-none` 単独は禁止。
- `transition-all` 禁止。変化するプロパティだけを明示する。
- 新規ページ・改修は §3 のレイアウト体系（PageShell / PageHeader / MetaCard）に乗せる。
- 機械検出: `node scripts/checks/lint-ui.mjs`（`border-gray-*` の dark 欠落 / `rounded-* + shadow-*` 直書き / インライン borderColor / focus outline 代替欠如 / `transition-all` を検出）。

---

## 8. 禁止パターン

### カラー
- `color: black` / `#000`（純黒は目が疲れる）→ `--ink`。
- 生 hex の直書き（editorial/legacy トークンがあるもの）→ CSS 変数 / Tailwind token。
- `#999` 以下の薄いグレー本文（WCAG 不適合）→ `--ink-body` 以上の濃さ。
- 色だけで情報伝達 → アイコン/テキスト併用。
- リンク色を本文色と同じに → `--accent` を維持。

### タイポグラフィ
- ネガティブ letter-spacing → 使わない。本文は `0.03em`・見出しは `palt` + `0.02em`（2026-07 で旧見出し `-0.01em` を廃止）。
- `font-weight: 300` 以下 → 400 以上（本文は 500）。
- MDX 本文 `font-size: 12px` 以下 → 本文 16px 基準。
- 見出し階層スキップ（h2 → h4）→ h1→h2→h3→h4 順。

### レイアウト・カード
- `rounded-{lg,xl,2xl} + shadow-*` の直書き → `rounded-card-*` / `shadow-card-*`。
- インライン `style={{ borderColor }}` → Tailwind `dark:border-*`。
- 下層ページにトップ級の大型 Hero を増やす → `PageHeader`。
- `/links` `/about` 等へ右サイドバーを追加 → §3.4 の限定に従う。
- 外枠幅をページごとにバラつかせる（`max-w-5xl` 等の混在）→ `max-w-[1280px]` + content rail。

### MDX コンテンツ
- 数式の折り返し → `scroll-equation` で横スクロール。
- 図のキャプション省略 → `<p className="text-center">`。表ヘッダー省略 → `<th>`。
- 原文にない見出し・「まとめ」・補足の追加 → 原文に忠実に。
- 不要な絵文字・過剰な箇条書き化・カード/枠の過剰使用 → 最小限。

### アクセシビリティ
- `alt` なし `<img>` / `scope` なし `<th>` / `outline: none` で focus 欠如 → §6。

---

## 8.5 収益要素の密度ルール（2026-07）

読書体験を壊さないための収益要素（第三者広告＝転職アフィリ／自社 note CTA）の上限。第三者広告と自社 note CTA を区別する。

**本文の AdSense（2026-11-23・全ページ共通）**: 本文の中には手動の枠を置かず、自動広告のページ内広告に任せる（運営者判断。置く数・位置・間隔は AdSense の管理画面の設定）。以前（2026-11-22）は記事・基準書を 1,500 字ごと・過去問を 3 問ごとに最大 30 枠置いていたが、右の欄と合わせて長い章で 1 ページ 71 枠になり、本番の AdSense は上から約 19 枠しか処理しなかった。手動で残すのは右の欄（組の 2 枠＋追従の 1 枠）・記事末の Multiplex・一覧のインフィード。**機械**＝`check-cta-density` の `body-adsense-manual`（本文の中の手動の枠は 0。例外は総監の択一 R5・R6 の区切りの 1 枠＝`src/lib/ad-placement-trials.mjs` の C2 が有効な間だけ・2026-12-26）・`rail-adsense-total`。

**広告で分けない区間（2026-12-27）**: 資格を選ぶ・検索する・解答を開く・計算するなどの区間には、`adGuard()`（`src/config/ad-guard.ts`）が `ad-guard-<区間>` を付ける。手動の枠を入れず、AdSense の除外エリアの目印にも使うので、名前を変えない。管理画面の設定は[運営者の手順](../../../docs/operations/AdSense自動広告の除外エリア.md)。**機械**＝`tests/ad-guard.test.mjs`・`e2e/ad-guard.spec.ts`。

**一覧のインフィード広告（2026-11-16）**: 記事の一覧（資格トップのサムネイルの行・カリキュラムの文字の行・検索結果）には AdSense のインフィード広告を 1 項目（`<AdSlot as="li" slot="inFeedThumb|inFeedText">`）として挟む。10 項目ごとに 1 枠・1 つの一覧で最大 2 枠・先頭と末尾に置かない・1 ページ 3 枠まで（検索結果は 5 件目の後に 1 枠。PC は右の欄にも 1 枠・§3.4）。折りたたみ（閉じた `Disclosure`）の中の一覧には置かない。判定は `src/lib/feed-ads.ts`（`withFeedAds`）と `src/lib/feed-ads-budget.ts`（ページの残り枠）だけ。**機械**＝`check-cta-density` の `feed-ad-total`・`feed-ad-adjacent`、描画は `inspectFeedAdsInPage`（site-visual-review の `feed-ad`・`e2e/cta.spec.ts`）。

**縦に続く導線の幅（2026-11-16）**: 本文の列で縦に続けて置く商品導線（転職の横長バナー・note のカード・ココナラ・AdSense の枠）は、置かれた列の幅いっぱいの同じ幅にそろえ（テーマのページの教材のカードだけ最大 760px）、導線の上に見出しの文字を付けない（PR・広告の表記はカードの中）。幅の正本は `src/lib/cta-stack.ts` の `CTA_STACK_CLASS`、当てた箱に `data-cta-stack`。比べるのは同じ置き場（折りたたみの中・記事カードの中・外）どうし。300px の中央寄せ・2 列の片側に置くと記事末がばらばらに見えた（67 種類 × 2 幅のうち 43 で不一致）。**機械**＝`scripts/lib/cta-stack-inspect.mjs`（site-visual-review の `cta-width`・`e2e/cta.spec.ts` の 7 ページ）。

**機械ゲート** = `npm run check-cta-density`（ビルド後 `out/docs/**` を走査）。守る対象は (1)「ファーストビュー〜本文中の能動的な note 押し出し密度」の暴走回帰、(2) アフィリの「1 ページ 1 ピクセル」（同一 a8mat の二重発火）。全 1056 ページで違反 0 を確認済み（2026-07 フルビルド検証）。

| ルール | 値 | 担保 |
|---|---|---|
| footer を除く note スロット（top + sidebar `-sb`/`-docs-sb` + 中間 `-mid`） | ≤ 3 | **機械**（check-cta-density） |
| note 要素の総数（footer 含む・暴走検知の緩い上限） | ≤ 30 | **機械**（旗艦ハブは意図的に多数収録＝22 程度まで） |
| 同一 a8mat のインプレッションピクセル（`<img …0.gif?a8mat=MAT>`・意匠実験の発火源の印 `data-a8-pixel` を含む） | ≤ 1 /ページ | **機械**（同一 MAT 二重発火を検知。別 MAT の併置＝カテゴリ hub の補完 2 案件 は正当で許可） |
| note もくじタイル（`HubCtaBanner`／L2 索引） | 全 HUB 資格（civil-1/2・総監・建設）の docs 記事末尾＋サイドバーに各 1 枚（`-docs-sb`／`-footer`）＋カテゴリ hub に sidebar/mobile 各 1 枚。直前期（`seasonal`）と試験後の決まった期間（`afterResult`・建設部門は筆記合格発表から 1 月末まで口頭試験の教材）だけ特定商品へ直リンクし、商品専用のタイル画像が無い商品は画像の下に商品名と中身を添える。個別マガジンタイル（旧・最大 3 誌）は 2026-07 廃止し個別導線は冒頭/中間/本文末尾 CTA・MDX 内 MagazineCard に集約。非 HUB 資格・career タグ記事は非表示 | コード（page.tsx 導出・`resolveHubCta`） |
| 本文中間 CTA（`MidArticleCta`） | **記事長に応じて 1〜3 枠**（2026-07-28 に 1 枠固定から変更＝長文で note と転職カードが枠を奪い合っていたため）。枠数 = `max(1, min(3, ⌊h2/3⌋, ⌊本文字数/4000⌋))`、下限ゲート h2≥3 かつ 2,500字（未満は 0 枠。**2026-08-24 に h2≥4 から緩和**＝GA4 実測で本文中間の imp 当たりクリックがサイドバーの約4倍〔sidebar 5,900imp/5click・article-mid 1,546imp/5click〕なのに、4,000字以上あるのに 0 枠の published 記事が 47 本あったため。h2=2 に下げないのは位置式 min(max(1,…), h2-2) が 0 に潰れて「先頭セクション直後は避ける」を破るから）。位置は h2 境界に均等配分し最終 h2（まとめ）直前は避ける。**埋める順**＝①note（冒頭 CTA と別マガジンのとき）→②related（guide/pillar/textbook・h2≥5・8,000字以上）→③転職ネイティブカード。転職カードが容量からあふれるときは、見出しの境界に空き（h2−2 > 枠数）があれば転職カードの枠を 1 つ末尾に足す（上限 3。2026-10-24〜・記事末を閉じたあと、あふれた長文 34 本で転職広告が 0 だったため。h2=3 の記事は境界が 1 つなので足さない）。**各種別 1 記事 1 回まで**（同じ広告を 2 度出さない）。転職カードは配置ルール（`config/affiliate-placements.json` の `article-mid`）が対象と案件を決め（2026-10-07 から実務・コンクリート技士・RCCM を含む。2級の学習ページは建設JOBs）、手書き inline `<CareerAffiliate>` 保有記事は自動抑制（二重表示回避） | コード（挿入条件） |
| 記事末尾 footer カード | ≤ 7 目安（旗艦セールスハブは例外的に超過可） | 手動 |

> **アフィリ ピクセル計数の注意**: 素朴な substring カウント（`px.a8.net`・`0.gif` の出現数）は Next.js の RSC ペイロード（props の JSON 直列化）で ~2 倍に膨らむため使わない。check-cta-density は**レンダリング済み `<img>` タグだけ**をパースして a8mat を数える（href の `px.a8.net/svt/ejp`・banner の `bgt`・RSC payload は無視）。転職アフィリの意匠実験（EXP-043〜）はピクセルを案の確定後にブラウザ側でだけ出すので、静的 HTML には `<img>` の代わりに発火源の印 `<span hidden data-a8-pixel="…">` が残り、検査はこれも 1 発として数える。記事は `DocPage` が発火源を決める（本文に転職広告があれば本文側、無ければ記事末バナーで 1 発・2026-09-26〜）。公的基準の章末・トップ・ツールは `AffiliateSlot` が 1 発（2026-10-07〜）。どちらも同じ mat は 1 ページ 1 発。

**個別教材の自動配置**（2026-11-14）: 記事カード内の note は手書き込みで最大3枚。同一商品の再掲は「冒頭バナー＋本文直後の `MagazineHeroCta`（ラベル `-top-end`／`-end`）」の2回だけを許す。記事末（`-footer`）と右サイドバー（`-docs-sb`）のもくじタイルは別枠として各1枚、商品重複に数えない。参考資料を除いた本文の手書き `<MagazineCard>` の商品idと位置、有料 `<NoteLink>` の位置を集め、同じ商品を自動枠から除外する。個別商品のサイドバーカードも記事内と重複させない。最初のh2より前に手書きがあれば冒頭バナーを抑止し、手書きが2枚以上なら自動の note 中間枠、商品一覧型を除いて3枚以上なら冒頭も抑止する（関連記事・転職カードの枠は維持）。教材が使っていた一次の唯一の中間枠は、note抑止後も転職へ転用しない。

択一過去問（`primary`）の中間枠は h2≥3・本文≥2,500字、guide/pillar/textbook/civil-secondary は h2≥5・8,000字で、冒頭・本文直後・手書きと異なる inline 商品を選ぶ。候補がなければ出さない。本文直後は手書きがない場合に限り `end`、未指定なら冒頭商品を再掲する（建設部門の口頭試験期は冒頭だけ口頭教材へ替え、本文直後は科目の模範解答集を残す・DN-0902）。判定は `resolvePlacement`・`resolveArticleMidNoteSlot`・`resolveEndNoteSlot` を描画と検査で共用する。商品一覧型7記事は枚数上限だけを除外し、基準書・`/links`・ココナラ末尾・キャリア記事の複数登録案内を含む検査対象外の範囲と理由は `scripts/checks/check-cta-density.mjs` が共用する `src/lib/cta-density-policy.mjs` の理由つき許可リストに置く。

> 中間 CTA 導入後 1〜2 週はスクロール完了率を GA4 で監視し、悪化時は中間 CTA 閾値を h2≥7 / 12,000 字へ引き上げる（ロールバックレバー）。

---

## 9. 別サブシステム（本ファイルの対象外・リンクのみ）

サイト UI とは別系統。各々が独自トークン真実源を持つ。混ぜない。

| サブシステム | 真実源 | 入口 |
|---|---|---|
| SVG 図版（記事内） | `svg-tokens.json`（§2.2 の `--color-*` をリテラル hex で） | `.claude/skills/create-svg/SKILL.md` |
| Instagram カルーセル | `instagram-carousel-tokens.json` | `instagram-carousel.md` / `.claude/knowledge/reference/ig-carousel-policy.md` |
| note カバー画像 | `note-cover-tokens.json` | `note-cover-character-v5.md`（現行）／`note-cover.md`（G2履歴） |
| サイト OGP | — | `.claude/knowledge/reference/ogp-prompts.md` |
| Callout / SpecSheetList ギャラリー | コンポーネント README | `docs/design/callout-gallery.md` / `docs/design/speclist-gallery.md` |

---

## 10. このドキュメントの更新手順（SSOT 管理）

デザインを改善するときは、**コードとドキュメントを同一 PR で更新する**。

1. **トークンを変える**（`src/styles/globals.css` の CSS 変数）→ §2 の該当表を同一 PR で更新。iOS 択一アプリへ演習の色として写す 10 トークン（`scripts/lib/quiz-style.mjs` の `QUIZ_TOKENS`）は改名・削除しない（消えると `build-ios-quiz-bundle` と `tests/quiz-style.test.mjs` が止まる）。過去問演習の問題文・解説の中身の見た目は `src/styles/quiz-content.css` だけで直す（サイトとアプリが同じファイルを読む）。
2. **レイアウトを変える**（`PageShell`/`PageHeader`/`MetaCard`/`ArticleHeader` 等）→ §3 を更新。
3. **記事タイポを変える**（`.prose-blog`）→ §4 を更新。
4. **禁止/原則を追加/緩和** → §5/§8 を更新。
5. コミット前に **`/doc-sync` を 1 回回す**（`src/styles/**`・`src/components/**` は doc-sync 対象面。`doc-sync-auditor` が本ファイルとの意味ズレを検出）。
6. 過去の検討案・退役仕様は本ファイルに残さず `_archive/` へ退避し、参照を同一 commit で張り替える（`npm run check-doc-refs`）。

**読み手（ツール）**: `/design-review` スキル（Evaluator）と `page-design-builder` エージェント（Generator）は本ファイルを基準に動く。本ファイルが陳腐化すると両者が誤った基準でレビュー/生成するため、更新を怠らない。

---

## 11. ツーリング（Generator / Evaluator 分離）

| 役割 | 実体 | 担当 |
|---|---|---|
| Generator（ページ UI を設計・実装） | 親 Claude Code ＋ `page-design-builder` エージェント | §3 体系に沿ったページ/レイアウト案・実装 |
| Evaluator（デザイン準拠を検証） | `/design-review` スキル（`--visual` で Playwright 視覚回帰） | 7 カテゴリ静的レビュー + light/dark × desktop/mobile スクショ採点 |
| 静的 lint | `scripts/checks/lint-ui.mjs` | token 逸脱・dark 欠落・インライン borderColor |
| SVG 図版 | `svg-figure-auditor`（作る・直すは親の `/create-svg`） | §9 別サブシステム |

> Generator（作った直後は「綺麗だ」と判断するバイアスを持つ）と Evaluator を**必ず分離**する。

---

## 履歴・退避

- 2026-06-27: デザイン改善 Phase 0-5 + token 化（PR #284-#290）完了・本番 deploy。
- 2026-06-28: 旧 `principles.md` / `quick-reference.md` / `prohibited.md` を本ファイルへ統合。旧 3 doc と検討案（`2026-05-25-page-redesign/`・`2026-06-27-*.md`）は削除（git 履歴に保全）。
