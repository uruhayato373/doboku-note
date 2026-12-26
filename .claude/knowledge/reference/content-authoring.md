---
title: コンテンツ作成詳細ルール
---

# コンテンツ作成詳細ルール

MDX コンテンツを書く・編集するときの詳細ルール集。

**いつ読むか**: MDX を新規作成するとき、既存 MDX を編集するとき、`/pdf-to-mdx` / `/keyword-page` / `/review-mobile` などコンテンツ系スキルを実行するとき。

**真実源の関係**:
- コンテンツ品質ルール（ExamPoint 個数・参考資料構成など）の**真実源は `.claude/knowledge/reference/content-principles.md`**
- このファイルは技術的な書き方ガイド（コンポーネント・構造・画像配信）が主
- CLAUDE.md 本体には最低限のルール（frontmatter 必須項目・文字化けチェック・`writeMdxFile` 経由・絵文字禁止）だけを残し、編集時の詳細は `.claude/rules/content-site.md` が `content/site/**` を開いたときに載せる

演習データ（`public/quiz/*.json`）・`public/llms*.txt`・頻出論点の CSV は git で追跡しない生成物（DN-0804・2026-10-21）。本番の build と E2E は先に refresh-indexes を回して作り、手元では `npm run refresh-indexes`（演習データは `npm run dev` の predev でも作る）。commit に含めなくてよい。

**書き終えたときの決定的ゲート**（2026-10-06・サブエージェントの整形が pre-commit で 67 件止まった）:
- `npx textlint <file>` を 0 件にする。pre-commit の `lint-ja --staged` は**ファイル全体**を見るので、触っていない既存行の全角数字・prh も commit を止める。機械修正は `node scripts/checks/lint-ja.mjs --fix --files <file>`（prh と全角数字を直し、過去問の公式問題の逐語は直さない。`npx textlint --fix` は問題文の原文まで書き換えるので過去問ページに当てない・DN-1419）。送り仮名の置換が動詞の活用（〜ります・〜て）に当たっていないか diff を見る
- 表→箇条書き・長文の分割など構造だけを変えた編集は `npm run check-mdx-facts -- <file>` で数値と「」の語の減少 0 を確かめる（減少が説明できるなら commit に理由を書く）
- サブエージェントに MDX の整形を任せるときは、この 2 つと `node scripts/checks/lint-mdx-mobile.mjs <file>` の結果を受入れ条件として依頼文に書く

## ペルソナ・コンテンツ原則

> **品質ルールの単一真実源**: `.claude/knowledge/reference/content-principles.md`
> ExamPoint 個数・配置・禁止パターン（§5）、参考資料の構成（§9）など、すべてのコンテンツ品質ルールはこのファイルが真実源。SKILL.md・lint スクリプト・keyword-qa エージェントはこのファイルを参照する。**ルール変更時はまず content-principles.md を更新し、他は参照に揃える。**
>
> **ガイド記事（`group: guide`）固有ルール**: 本文 3,000 字下限（§25・`check-guide-length` で pre-commit/CI ゲート化）、読者ベネフィット型リード（§26）、見出し直下にいきなり箇条書き/図を置かない（§2/§17-2・lint 6-2〜6-4）、末尾は §20 承認パターンで参考資料節は不要（§22 のインライン出典も guide は対象外）。ガイドの品質サイクルは資格横断の専用エージェント3点: **`guide-qa`**（ガイド軸5軸の評価）→ **`guide-rewriter`**（§17/§26/§24/§20 準拠リライト・密度向上・事実是正、pe/総監/コンクリート含む全資格。civil は civil-textbook-rewriter も可）→ **`guide-fact-checker`**（加筆事実を WebSearch で一次情報照合）。過去問=past-exam-qa／キーワード=keyword-qa と分業。**3,000 字ゲートは「水増し」を許す粗いフィルタで質を保証しない——質の番人は guide-qa の 5 軸**。加筆した試験統計・制度の事実は公開前に **`guide-fact-checker`** で照合する（LLM は Opus でも年度・制度を外す。32本で43件の誤りを検出した実績）。

- すべてのコンテンツは「実務経験10年以上の総監部門受験者」がスマホで読むことを前提に作成する
- 冒頭は概念の本質を簡潔に。試験での重要性は「総合技術監理における位置づけ」に集約する
- 表・箇条書きの前に必ず文脈を示す導入文を置く
- ベンチマーク: BCP（事業継続計画）ページの構成を品質基準とする
- **品質レベル**: L1（構造）/ L2（学習）/ L3（体験）の3層定義。詳細は `.claude/knowledge/reference/content-principles.md` の「コンテンツ品質レベル」セクション。Wave方式（全体を浅く→中→深く）で進める

## MDX コンポーネント

MDX 内で使える主要コンポーネント（`src/lib/component-loader/index.ts` で登録済み）:

- `<Callout type="note|tip|warn|danger|success|exam|formula|standard|example|reference|faq|quote" title="...">children</Callout>` — 12 種のセマンティックボックス（左アクセントバー + 円形アイコン + 任意タイトル）。視覚ギャラリー: [`docs/design/callout-gallery.md`](../../../docs/design/callout-gallery.md)
- `<AnswerStatus state="unreleased|preliminary|confirmed|corrected|not-released" checkedOn="YYYY-MM-DD" official={{ href, label }} detail="..." jumps={[{ href, label }]} />` — 解答速報ページの題名の直下に置く公式の発表状況（公式ページを見て確かめた状態だけを書く。項目が欠けるとビルドで止まる）
- `<ExamPoint summary="要約文" items={["項目1", "項目2"]} />` — 試験対策ポイント専用ボックス（青タイトル + マーカー付き要約 + 箇条書き）
- `<SpecSheetList title="..." items={[...]} ordered={true|false} marker="dot|dash|square" />` — 仕様書調リスト（ordered / unordered 両対応）。視覚ギャラリー: [`docs/design/speclist-gallery.md`](../../../docs/design/speclist-gallery.md)
- `<RelatedKeywords items={[{ label: "名前", slug: "slug" }]} />` — 関連キーワードリンクタグ（slug でキーワードページへリンク、slug 省略で灰色テキスト）
- `<ArticleImage src="..." alt="..." width={N} height={N} />` — 画像（`<figure>` セマンティクス付き）。**`caption` は使わない** — [content-principles §8](./content-principles.md) 参照。詳細は「画像コンポーネントの使い分け」
- `<details><summary>解答・解説</summary>...</details>` — 開閉式セクション（過去問で使用）
- `<div className="list-plain">` — 原典番号付き列挙（本文に `(1)(2)`/`①…` が既にある転記リスト＝設問・選択肢正誤・論述フレーム等）を囲むと disc マーカーを抑制し、原典番号を唯一のマーカーにする（`・(1)` の二重マーカー回避）。前後に空行を空けて Markdown リストを囲む。`details` 内でも可。**原典番号のない通常の箇条書きには使わない**。番号を自前で付けたい仕様書調リストは `<SpecSheetList>`（あちらは自前マーカーを付けるため原典番号列挙には不可）
- `<Timeline>`, `<PdcaCycle>` — 時系列・サイクル表示
- `<SeeAlso href="/docs/slug" title="..." reason="..." />` — 内部 doboku-note ページへの「あわせて読みたい」カード
- `<NoteLink url="..." title="..." description="..." imageSrc="/images/note-links/*.webp" />` — **note 記事への画像付き導線カード**（有料単品は `kind="product"`）。表紙の文字を見せたい記事は `variant="cover"`（表紙から `npm run note-link-cover` で作る）を `<NoteLinkGroup>` で 2 列に並べる
- `<LinkCard url="..." title="..." description="..." siteName="..." imageUrl="..." />` — 一般外部 URL のカード（OGP 画像を左に本来比で表示する横型カード。モバイルは画像を上に縦積み）
- `<MagazineCard id="..." utmContent="..." />` — note magazine（有料）販売ページへの本文中カード（SoT 解決版・既定は画像中心の `<MagazineHeroCta>` を描画。列挙時のみ `variant="inline"`。記事末尾/サイドバーのタイルは placement 経由で自動配置）

## リンク系コンポーネントの使い分け

リンク先の種別ごとに使うコンポーネントを固定する。**サイト全体のリンク表現を統一するための真実源**。

| リンク先 | 使うもの | 補足 |
|---|---|---|
| 内部 doboku-note ページ | `<SeeAlso>`（ブロック）/ markdown リンク（インライン） | ページ間ナビ |
| **note 記事** | **`<NoteLink>`** | note.com 記事は必ずこれ。生 markdown・`<Callout type="reference">` で note リンクを書かない |
| note magazine（有料）販売ページ | `<MagazineCard>`（本文中）／記事末尾・サイドバーの もくじタイル `HubCtaBanner`（全 HUB 資格で自動） | 商品導線。見た目の型は下記 |
| 書籍・論文 | `<Callout type="reference">` | 参考文献。外部 URL 一般には使わない |
| 一般外部 URL（公的機関・規格等） | `<LinkCard>` または markdown リンク | note 以外の外部サイト |

- **note 記事リンクは例外なく画像付き `<NoteLink>`**。note.com のカバー/OGPは使わず、サイト制作画像を `public/images/note-links/` に置き、`imageSrc="/images/note-links/{name}.webp"` を必須指定する
- 無料記事は既定 `kind="article"`、有料単品は `kind="product"` とする。有料単品は登録済み `imageFamily` の完成画像を優先できる（総監5管理pillarは `imageFamily="pe-comprehensive-management-reading"`）。完成画像経路では商品名だけを併記し、価格・説明文は表示せず、`imageSrc`は必須フォールバックとして残す。無料記事・family未指定の従来カードではタイトル・価格を画像に焼き込まない
- 自動検出: `npm run check-note-link-cards` が自社note生リンク、旧 `coverImage`、画像省略、許可外パス、ファイル欠落、WebP偽装をCIエラーにする。pre-commitも変更MDXへ同じ契約を適用する

### note 商品 CTA の見た目（hero / inline）

教材の価格・割引率は販売先で確認する。記事・カード・代替テキストに金額を載せない。商品CTAは生成済み完成画像を優先する。本文は2:1、サイドバーは6:5の画像を `NoteImageCta` で比率を保って表示する。通常は画像のみ、inlineの列挙は `compact` の画像と商品名の横並びを使う。説明文・価格は表示せず、価格はリンク先で確認する。R2 URL・寸法・生成記録は `content/site/_shared/pop-image.json`、一次PDFの専用画像は `content/site/pe-first-stage/_shared/pop-image.json`、画像の選択は `src/lib/note-cta-images.ts`。以下のHTML意匠は画像未登録時のフォールバック。

資格・試験区分は既存 `config/product-lineup.json` の分類を共用し、`src/lib/note-product-classification.ts` が教材形式を加えて画像familyを選ぶ。商品追加時は既存familyを共用できるか確認する。記事への配線は `magazine-placement.ts` の個別指定・季節切替を優先し、未指定の記事は商品台帳の `pageMatch` で収録年度・科目を照合する。対象外年度・専門科目へは収録済みと誤認させる自動配線をしない。`tests/note-product-classification.test.mjs` が公開全商品の画像対応と一次PDFの範囲・配置を検査する。
台帳のフィールド順 `id` → `published` → `noteUrl` は検査スクリプトの読取契約。`pageMatch` 等はこの3項目の後に追加する（順序変更は `check-x-campaign-plan` が商品未登録として止める）。

`<MagazineCard>` の `variant` で 2 型を使い分ける。文言・URL・キャラは全て `src/lib/note-magazines.ts`（SoT）が供給するため、MDX には **id と utmContent だけ**を書く（価格・note URL の直書きは禁止）。

| variant | 実体 | 使う場面 |
|---|---|---|
| `hero`（**既定**・省略可） | `MagazineHeroCta` — 資格別背景イラスト＋ブランド紺オーバーレイ＋白枠＋マスコット＋note 緑の大ボタン（高さ ~380px） | 単体で強く売る面。記事中間 CTA（自動挿入）と MDX 本文中の既定 |
| `inline` | `MagazineInlineCard` — 横長の小カード（モバイルは 96px の 6:5 画像＋テキスト、PC は 180px 画像＋テキスト） | 複数商品の比較・主商品に対する副次商品など、hero の連続で読み流れを壊したくない面。1 枚でも「代替案」として弱く提示するときに使える |

- 商品ごとの CTA 文言は SoT の任意 3 フィールドで出し分ける: `ctaCatch`（キャッチコピー・~25字）/ `ctaButton`（ボタン文言・動詞で終える）/ `ctaPose`（`pointing` 論点提示 / `good-sign` 完成・合格訴求 / `smile` 伴走・入門）。省略時は `shortTitle` ?? `title` ／「note で詳しく見る」／`pointing` にフォールバックするため、**未設定のマガジンでも hero は描画できる**
- キャラ画像は `public/images/character/avatar-{pose}.webp`。**どのポーズを使えるかの真実源は `config/character-poses.json` の `siteCta: true`**。増やすときは manifest → 画像生成 → 型の順（`npm run check-character-avatars` が三者整合を gate）。手順の詳細: [character-asset-policy.md](character-asset-policy.md)「サイト CTA にポーズを追加する手順」
- 記事末尾・サイドバー・カテゴリ hub の「もくじタイル」は別系統（`HubCtaBanner`・商品単体ではない）
- 一次過去問の中間と本文末尾のバナーは `DocPage` が共通の配置ルールで補う。手置き `article-mid` と本文内の公開 `<MagazineCard>` は自動配置より優先する。カードは `## 参考資料` より前に置く（参考資料節は本文から抽出される）。
- 収益 CTA は `data-cta-placement` で `article-top` / `article-mid` / `article-end` / `article-footer` / `article-sidebar` を分離する。GA4 はクリックに加え、50%以上表示された時点の `note_cta_impression` を送り、表示基準 CTR を比較する

## 過去問 MDX の構造ルール

択一式過去問は以下を遵守:

- 設問番号は **H2**（`## Ⅰ-1-1` / `## 問題 No.1`）— アンカー（rehype-slug）と TOC 階層の基準となる唯一の見出し。※ `primary`/`secondary`/`pastExam`（過去問）は問番号羅列を避けるため**サイドバー TOC 自体を非表示**（`src/app/docs/[...slug]/page.tsx`）。H2 ルールはアンカー生成・他 docGroup の TOC のために引き続き遵守する
- `toc_max_heading_level: 2` を frontmatter に設定（目次の深さは `toc_min_heading_level`・`toc_max_heading_level` で決まる。`DocPage.tsx` が読むので旧 frontmatter として消さない）
- 回答・解説は `<details>/<summary>` で開閉式にする
- details 内に **H2/H3 見出しを使わない**（`**太字**` で代替）
- details 内に `---`（水平線）を使わない（不要な区切り線・余白の原因になる）
- 関連キーワードは `<RelatedKeywords>` コンポーネントを使用（slug 指定でキーワードページへリンク）
- キーワードページ側の「過去問での出題」セクションにバックリンクを追加する（双方向リンク）
- 試験対策ポイントは `<ExamPoint>` コンポーネントを使用
- **共通仕様書への根拠リンク**（DN-0879）: 施工系の問で、土木工事共通仕様書の条文が肢の正誤を直接決めるときだけ、その肢の解説から条へ結ぶ（語の一致では結ばない・条文は写さず章と論点を書く）。結ぶ先は**国土交通省版**（検索に載せる共通仕様書の正本。`/standards/mlit/common/{編-章}#{条番号}`、節ページに分けた章は `/standards/mlit/common/{編-章-節}#{条番号}`）に揃え、リンクの文字にも「国土交通省版」と書く。条の側の「この条文を使う過去問」は `config/standards-exam-links.json` から出るので、条の該当の項を読み、根拠の文言（`evidence`）と一緒に同じ commit で足す（結ばない組は理由つきで `held` へ）。リンク先の実在と台帳との一致は `npm run check-standards-links`（CI）が止める
- **公式正答が非公表の年度の解説**（DN-0866）: 肢の正誤は推論で書かず、公式正答のある別年度の同じ論点の問題・共通仕様書の条・一次資料で根拠を示す。運営者が正答を確定した後は「〜と考えられる」など未確定の言い回しを残さない
- 詳細テンプレートは `.claude/skills/pdf-to-mdx/templates/cem.md` を参照

## 数式・図表

- 数式: `$$...$$` (ブロック) / `$...$` (インライン) + KaTeX
- 図表: SVG（模式図）/ WebP（写真＝AI 生成・960×720）／PNG（複雑なイラスト）
- スクリーンショット・図版: `content/site/{slug}/img/` に配置
- SVG 図版: モバイル視認性を最優先。作成ルールは `/create-svg` スキル（`.claude/skills/create-svg/SKILL.md`）を参照

### ブロック数式は必ず複数行 `$$`（最重要）

**ルール**: display math（ブロック数式）は **開始 `$$` と終了 `$$` を必ず別々の行**に置く。

```
# 正しい
$$
\text{価値} = \dfrac{\text{機能}}{\text{コスト}}
$$

# 間違い（remark-math v6 で inline math 扱いになる）
$$\text{価値} = \dfrac{\text{機能}}{\text{コスト}}$$
```

**理由**: 本サイトの remark-math は v6 系で、**単行 `$$X$$` は inline math として解釈**される。display math として描画するには開始・終了 `$$` を別行に配置する必要がある。

**単行で書いた場合の実害**:
- `\frac` の分子・分母が scriptstyle（70% サイズ）で描画され小さくなる
- `.katex-display` クラスが付与されず、ブロック数式の背景色・中央揃え等のスタイルが一切効かない
- 本文中にインライン扱いで埋め込まれ、視覚的に式ブロックと認識できない

**補足**: 式番号を付ける場合は `\tag{N}` を使う（行末に `(1)` を付けない）:
```
$$
FI_{t+1} = \frac{1}{k}(Y_t + \cdots + Y_{t-k+1}) \tag{1}
$$
```

**自動検出**: `lint-mdx-mobile.mjs` のカテゴリ 11-2（MEDIUM）で単行 `$$...$$` が検出され警告。pre-commit で警告表示、commit はブロックしない（MEDIUM のため）。

### 分数（`\frac` vs `\dfrac`）— CJK 縮小問題

**ルール**: 分数の分子または分母に `\text{}`（CJK テキスト）を含めるときは、`\frac` ではなく **`\dfrac`** を使う。

**理由**: KaTeX は `\frac{A}{B}` の分子・分母に `size3`（0.7em = 70%）CSS クラスを付与する。Latin 文字（`x`, `y`, `F/M` 等）では気にならない程度だが、CJK フォールバックフォント描画と組み合わさると視覚的に「半分」に見える。`\dfrac` は displaystyle を強制するため、縮小を回避できる。

```
# 良い例（分子・分母の CJK が等倍で表示される）
$$\text{価値} = \dfrac{\text{機能}}{\text{コスト}}$$

# 悪い例（機能・コストが 70% で縮小表示される）
$$\text{価値} = \frac{\text{機能}}{\text{コスト}}$$
```

**例外**: **インライン数式（`$...$`）では `\dfrac` を使わない**。行内に displaystyle の分数が入ると高さが異常に増え、行間レイアウトが崩れる。インラインの `$\frac{1}{2}$` のような Latin/数字の短い分数は `\frac` のままで OK。

**自動検出**: `lint-mdx-mobile.mjs` のカテゴリ 11-1（MEDIUM）で、`\frac{}` 内に `\text{}` を含む箇所が検出され警告される。pre-commit で警告表示、commit はブロックしない（MEDIUM のため）。継続改善が必要になったら backlog に起票する（`npm run backlog -- file`）。

### KaTeX strict 警告を出さない記法（全角記号・% ・CJK）

**ルール**: 数式（`$...$` / `$$...$$`）の**内側**では、以下を守る。build（rehype-katex 既定 `strict:'warn'`）が警告を出す＝将来の表示崩れリスク。

- **全角演算子は半角に**: `＝→=` `＜→<` `＞→>` `＋→+` `／→/`。全角のままだと `unicodeTextInMathMode` 警告。
- **`−`(U+2212) は半角ハイフン `-` に**: `unknownSymbol` 警告になる。
- **数式内の `%` は `\%`**: 素の `%` は KaTeX でコメント開始と解釈され `commentAtEnd` 警告＋以降が消える。
- **日本語（CJK）は `\text{...}` で包む**: `\dfrac{\text{せん断抵抗力}}{\text{滑動力}}` のように。素の CJK は `unicodeTextInMathMode` 警告。
- **通貨などの `$` は数式ではない**: 本文の「最小値 `\$100` / 最大値 `\$75,000`」のように `\$` エスケープする。エスケープしないと remark-math が `$100 〜 $75,000` を数式と誤解釈し、間の日本語まで math mode に入って警告になる。

**プロ側（数式の外）の全角記号は変えない**: `［rad／s］` のような単位表記や散文の `＞` はそのままで良い（警告は数式内のみ）。

**自動検出**: `npm run audit-katex`（レポート）/ `audit-katex:ci`（`--strict`・警告 > 0 で exit 1）。build と同じ remark-math パイプラインでファイル/行/数式/警告コード単位に一覧化。低リスク置換（全角演算子・U+2212・%）は `--fix-safe` で数式スパン内のみ一括修正できる（CJK・通貨 `$` は手修正）。CI では `quality:audit:ci` が 0 件を enforce。

## モバイル視認性（詳細ルール）

CLAUDE.md 本体にも要点を置いているが、詳細はここで扱う。

- **表は2軸比較にのみ使う** — 「行と列の両方向に読む」データだけが表にふさわしい。各行が独立した説明なら箇条書き（`- **用語**: 説明`）を使う
- **キーバリュー表を作らない** — 正式名称・目的・所管・施行などの基本情報は散文として冒頭セクションに統合する
- **計算手順を表で表現しない** — 番号付きリストで 1 行 1 ステップに記述する
- **4列以上の表は原則禁止** — 横スクロールで延命しない。下記カタログで表以外へ変換する
- **入れ子リスト（2階層以上）を避ける** — モバイルでインデントが視認しにくい。太字リード＋フラット1階層 or `<SpecSheetList>`
- **1段落は300字以内（目安200字）** — 2〜3文で改段。長い段落はモバイルで壁になる（note は〜120字で別系統）
- **表が適切な場面**: BCP vs 防災計画のような**短い値**の2軸比較、短いセルの分類一覧、マトリクス（SWOT 等）

#### 表 → 非表 変換パターンカタログ

情報の羅列・年度×項目マトリクス・長文セルは表にしない。優先順位は **散文 > 箇条書き > SpecSheetList > 表**（表は最後の手段）。

| 現状の表 | 変換先 | 実例 |
|---|---|---|
| 年度×分野マトリクス（4列以上） | 分野別 H3 ＋ 年度リスト（太字テーマ）、または年度キーの1行フラット箇条書き | `pe-construction/river-coast-exam-themes`（II-1/II-2/III を年度キーの箇条書きへ） |
| キーバリュー表（項目/内容） | 散文に統合、または `<SpecSheetList>` | — |
| 数値スペック・設問構成の羅列 | `<SpecSheetList>`（ordered/marker で調整） | river-coast 冒頭「設問構成」表 → SpecSheetList |
| 長文セルの3列表 | H3/太字リード＋箇条書き | — |
| 本当に必要な2軸比較（**短い値**） | 2〜3列表のまま可 | 年度→テーマの2列表 |

ルールの重大度・資格×種別の適用は `config/content-rules.json` が SSOT。機械チェックは `scripts/checks/lint-mdx-mobile.mjs`（実行点＝品質サイクル `/quality-cycle`・`/check-mdx`・手動、全量は週次ラチェット `check-content-quality`）と `/review-mobile` スキルで実施。pre-commit フックが実行するのは `pre-commit-mdx.mjs`（MDX コンパイル・frontmatter・壊れ表等）で、lint-mdx-mobile とはルールの一部（0-1/1-7 相当）が判定同等という関係。

## 画像配信

画像は **git 追跡下の `content/site/{slug}/img/` にマスターを置き、R2（Cloudflare）を本番配信ミラーとして使う** 二重管理方式。複数 PC での作業同期を git 経由で行う。

- **R2 URL（本番）**: `https://storage.doboku-note.com/posts/{slug}/img/{ファイル名}`
- **MDX での参照**: `<img src="/posts/{slug}/img/{ファイル名}" />`
- **ローカル開発**: `public/posts` → `../content/site` のシンボリックリンク経由で配信
  （git 追跡外なので **clone 直後に自分で張る**: `ln -s ../content/site public/posts`。
  張り忘れると `npm run build` が `public/posts` の stat で ENOENT になる）
- **本番**: Cloudflare Pages `_redirects` で R2 にリダイレクト
- **マスター**: `content/site/**/img/` は **git 追跡対象**（PNG・SVG 含む）。複数 PC 間で git pull により同期される
- **R2 へのアップロード（本番反映）**: 通常は `main` push 時に `r2-sync.yml`（CI）が自動同期する（対象 path = `content/site/**/img/**` のみ）。手動同期は `npm run upload-images-r2`（= `node scripts/storage/upload-images-to-r2.mjs`）。バケットを 1 回一覧して中身（MD5）が変わった画像だけ送り、公開画像に 1 日のキャッシュを付ける（全件を送り直すのは `--force`・MDX は R2 へ置かない）。同じ URL へ上書きした画像は、r2-sync が続けて `scripts/storage/purge-r2-changed.mjs` で CDN のキャッシュを URL で消し、通常 URL の実体を SHA-256 で照合する（旧版のままなら赤。手動で上げたときは `npm run purge-r2-changed -- --list <--changed-out の JSON>`）。**OGP 画像 `ogp.png` は `img/` の外＝記事ディレクトリ直下**にあり別経路——develop push 時に `ogp-supply.yml`（CI）が生成・R2 供給まで行う（ローカル生成は `npm run ogp`、未供給は CI ゲート `check-ogp-coverage` が検知）
- **R2 からのダウンロード（新規 PC 初期化時のフォールバック）**: `/sync-r2-images` または `npm run download-images`
- サイト共通のアイコンは `src/app/` 直下の `favicon.ico` / `icon.png` / `apple-icon.png`（Next.js のファイル規約）、logo は `public/logo.png`

これは「サイトが配信する」tier（public R2）。人しか使わない画像・PDF は R2 でなく Google Drive vault（asset-storage-policy.md §1・/asset-route）へ置く。

### 読み込み優先度（LCP ゲート・必読）

**本文の 1 枚目の図版（先頭 2,000 文字以内にあるもの）は `loading="eager" fetchpriority="high"` にする。2 枚目以降は `loading="lazy"`。**

```mdx
{/* 1枚目＝モバイルのフォールド内に入る＝LCP 要素 */}
<img src="/posts/{slug}/img/fig-01.webp" alt="..." loading="eager" fetchpriority="high" width={740} height={401} />

{/* 2枚目以降 */}
<img src="/posts/{slug}/img/fig-02.webp" alt="..." loading="lazy" width={756} height={496} />
```

- **なぜ**: 1 枚目はモバイル（390×844）のフォールド内に入り LCP 要素になる。ここに `loading="lazy"` が付くと低速回線で取得がレイアウト確定まで遅延し、**LCP が数秒伸びる**（2026-07-27 の EXP-005 で実測。PSI lab 5〜7s の主因）
- **なぜ MDX 側で書くのか**: MDX の**リテラル JSX `<img>` は components マップを経由しない**（マップされるのは markdown 記法 `![]()` 由来の要素のみ）。そのため `src/lib/component-loader` では強制できず、記事ソースが真実源になる
- **機械ゲート**: `npm run check-lcp-image-hints`（pre-commit で staged / `quality:audit` と CI で全量）。違反は `-- --fix` で自動修正できる
- 詳細・背景: [measurement-incidents.md](./measurement-incidents.md)「2026-07-27: lab と field の判定原則」

## 画像コンポーネントの使い分け

**真実源**: [.claude/knowledge/reference/content-principles.md §8](./content-principles.md) L146 — *caption は「図の説明」には使わない。ただし出典・帰属・機種名などの短い帰属情報（60 字以内）は caption に書いてよい。*

### 新規記事: `<ArticleImage>` を使う

```mdx
<ArticleImage
  src="/posts/civil-construction-1/textbook-crane/img/crawler-crane.webp"
  alt="クローラクレーン"
  width={960}
  height={720}
/>
```

- `<figure>` セマンティクスと Next.js `<Image>` 最適化が自動で効く
- **caption の用途は帰属情報のみ**（公的資料の提供者と利用規約など、60 字以内）。写真は AI 生成で caption 不要
- caption に **図の説明・構造の解説を書くのは禁止**（本文と重複するため）
- `alt` は簡潔な識別情報のみ、**80 字以内**
- 機種の詳細・図の読み方は **本文** で説明する
- **SVG（`figure-*.svg`）で `width`/`height` を書くなら、その SVG の実 `viewBox`（feed は 400×500）と一致必須** — ガード `npm run check-figure-embed-dims`（pre-commit + CI）。省略も可（SVG 経路では描画に使われないため）。詳細 → [figure-canvas-policy.md §3](./figure-canvas-policy.md)

### 既存 `<img>` との互換

- 既存の生 `<img>` を使った記事はリライト時に順次 `<ArticleImage>` へ移行
- 移行が未完了の記事で `<img>` を使う場合も `alt` は必須。出所は `config/figure-sources.json` の `provenance`（`npm run check-image-origin`）

**重要 — 新規 SVG/画像で raw `<img>` を絶対に使わない**:

MDX パイプラインは raw `<img>` の `style` / `width` / `height` / `className` 等の属性を**すべて剥がす**（sanitizer の仕様）。このため:

- `<img style="width:100%">` → style が消えて SVG の自然サイズ（viewBox 幅）で固定表示
- `<img width="800">` → width が消えてコンテナ幅を無視
- SVG ファイル内部の `style="width:100%"` も `<img src>` 経由では効かない（ブラウザ仕様：SVG が replaced element として扱われるため）

既存記事に raw `<img>` が残っていても、それは移行未完了の遺物であり、**真似をしない**。新規追加は必ず `<ArticleImage>` を使う。`<ArticleImage>` は SVG 用に `w-full max-w-2xl mx-auto px-6` コンテナと `max-width:100%;height:auto` inline style を付与してレスポンシブ表示する。

SVG 自体のルート要素にも `style="max-width:{viewBox width}px;width:100%"` が必須（`/check-mdx --rules svg` の P3-missing-maxwidth HIGH 違反）。詳細は [.claude/skills/create-svg/SKILL.md](../../skills/create-svg/SKILL.md) §最大表示幅の固定。

### 写真（AI 生成）と出所の記録

写真は AI で生成した画像だけを使い、4:3（960×720）にそろえる。仕様（`provenance` の `prompt`）→ `npm run gen-article-photo` → `ai-image-fidelity-auditor` → `check-image-origin record-ai` の順。詳細は [image-policy.md](./image-policy.md)「写真は AI で生成する」。

## frontmatter テンプレート

```yaml
---
title: "ページタイトル"
seoTitle: "検索結果に出す完全タイトル｜資格名・キーワードを保持"
shortTitle: "短縮タイトル"           # ナビ・カード用（10字前後）。group: guide は必須級
subtitle: "一覧の2行目に出る補足"     # ナビ・カード用（30字程度・2行で打ち切られる）
description: "50〜160文字の説明"
category: "civil-construction-1"     # 試験・分野（法令ページは laws。lawId 必須・施行令などは lawFamily）
# explainsLaw: 343AC0000000097     # 任意。法令ページの無い法令を 1 本で解説する記事だけ（e-Gov 法令 ID・content-taxonomy.md §6-3）
tags: ["技術士（第二次試験）", "建設部門", "コンクリート"]  # 資格・科目 1 つ以上＋主題（分野・管理）1 つ以上・正規表記。記事型（guide など）は書かない（content-taxonomy.md §5-3）
topics: ["concrete"]                 # 任意。タグでテーマが決まらない総論だけ（content-taxonomy.md §6-2）
published: true                      # false なら下書き・非表示
sources: ["registry-id#detail"]      # 参考文献台帳の ID。#detail は条番号等（参照時のみ）
---
```

公式の設問（試験の問題文の逐語）を含む過去問ページには `officialQuestions: true` を `group:` の下に付ける。lint-ja の表記統一と lint-mdx-mobile の文体・表の検査が、設問の範囲だけを対象外にする（印が無いと設問の転記が commit を止める）。

`sources` は自由記述の書名ではなく `config/reference-sources.json` の ID を使う。逐語・図・公開可否と
出典粒度は [reference-sources-policy.md](./reference-sources-policy.md) に従う。

**`title` / `shortTitle` / `subtitle` / `seoTitle` の使い分け**

| フィールド | 出る面 | 目安 |
|---|---|---|
| `title` | 記事 H1・パンくず・OGP 文字・関連記事 | 概念名。資格名の繰り返しは避ける |
| `shortTitle` | **サイドバー / モバイル記事末ナビ**・カテゴリカード・人気記事 | 10 字前後。`title` が長い記事ほど効く |
| `subtitle` | 同上の**2 行目**（小さく・muted・2 行で打ち切り） | 30 字程度。`title` の「—」「｜」以降が概ねそのまま使える |
| `seoTitle` | `<title>`（検索結果）のみ | 資格名・接尾辞を保持した完全形。`｜` 区切りが慣例。検索語に合わせた一括の書換えは `npm run seo:targets`（候補の表）→ `npm run seo:apply-meta`（seoTitle・description の行だけを置換）。MDX を持たない生成ページ（基準書）は `src/config/page-seo-overrides.json` |

> `shortTitle`/`subtitle` を省くとナビが `title` にフォールバックし、
> 「2級土木施工管理技士とは — 難易度・合格率・試験内容」のような長い行が並んで一覧が読めなくなる。
> **group: guide の新規記事では必ず両方書く**（`lint-frontmatter` が欠落を警告する）。
> なお `sidebar_label` は Docusaurus 由来の廃止フィールドで**書かない**（0 件運用・lint が legacy 検出）。

**category の選択肢**: 真実源は `src/config/categories.json`（件数・`area`・許可 `groups` は同ファイルが持つ）。一覧と記事型の許可表は [content-taxonomy.md](./content-taxonomy.md) §2–3。

**tags**: 正規表記は日本語名（`src/config/tags.json` の `name`）。資格・科目タグ 1 つ以上＋主題タグ 1 つ以上を付け、記事種別を写す構造タグ（`guide` `primary` 等）は書かない（group が真実）。class・別名・追加条件は [content-taxonomy.md](./content-taxonomy.md) §5。

## FAQ オプション（任意）

ガイドページやキーワード解説ページに FAQ セクションを持たせる場合、frontmatter に `faqs` を追加すると `<StructuredData>` が `@type: FAQPage` を出力する。Google の Rich Results で SERP 占有面積拡大が狙える。

```yaml
faqs:
  - q: "1級土木施工管理技士の合格率はどれくらい？"
    a: "第1次試験 約60%、第2次試験 約30%（過去5年平均）。"
  - q: "学習期間の目安は？"
    a: "実務2年以上の受験者で、第1次は3〜4ヶ月、第2次は4〜6ヶ月が目安。"
```

**ルール**:
- `q` / `a` は **プレーンテキスト**（HTML タグや Markdown は書かない）。Schema.org 仕様上 HTML も許容されるが、Google のリッチリザルト表示でエスケープされるケースがあるため避ける
- `q` は質問形（疑問符で終える）、`a` は 1〜3 文程度で簡潔に
- 1 ページあたり **3〜10 件** が目安。多すぎると Google から spam 判定の懸念
- frontmatter の FAQ と本文の FAQ セクション（`## よくある質問` 等）は内容を一致させる
- 配列が空 / 不正な形（`q` か `a` が文字列でない等）の場合は FAQPage スキーマを出力しない

実装は `src/components/seo/StructuredData.tsx` の `generateFAQSchema()`。

## 複数試験対応コンテンツ

`exams:` / `sections:` は 2026-09-11 に廃止した（読み捨て・新規記事に書かない）。複数資格にまたがる内容は、資格タグと横断テーマ（`src/config/topics.json`、記事側は任意の `topics: [slug]`）で表現する → [content-taxonomy.md](./content-taxonomy.md) §3, §6。

## 全試験で共通のデザイン制約

試験を問わず、以下は **必ず統一** する。サイト全体のデザイン一貫性を保つため。

- **frontmatter スキーマ**: `title`, `description`, `category`, `tags`, `group`, `published`, `publishedAt`（必須項目）
- **MDX コンポーネント**: `<Callout>`, `<ExamPoint>`, `<SpecSheetList>`, `<RelatedKeywords>`, `<Timeline>`, `<PdcaCycle>`, `<details>` を試験横断で使用
- **モバイル視認性ルール**: 表は2軸比較のみ、4列以上禁止、計算手順は番号付きリスト、3列以上の表はセル15字以内
- **数式**: KaTeX 一択（他のレンダラを混在させない）
- **図表**: SVG（模式図・フロー）/ WebP（写真＝AI 生成・960×720）／PNG（複雑なイラスト）。フロー/タイムライン/PDCA は `<Timeline>` `<PdcaCycle>` コンポーネントも利用可
- **画像配信**: R2 経由 `/posts/{slug}/img/` パスで参照
- **URL**: 公開先は検索意図別（試験 `/exam/`、実務 `/practice/`、公的資料 `/standards/`、法令 `/laws/`、横断ハブ `/topics/`）。原稿の論理 slug は従来どおり保持し、`src/lib/content-routes.ts` が正規 URL へ変換する
- **見出し階層**: H1 = ページタイトル、H2-H4 = 本文構造、H1 を本文中に複数置かない
- **絵文字禁止**: 装飾絵文字（❌✅💡🔑📌⚠️ 等）は本文に使わない（Callout の type で表現する）
- **MDX 書き込み**: `scripts/lib/mdx-io.mjs` の `readMdxFile` / `writeMdxFile` 経由で改行コード保持
