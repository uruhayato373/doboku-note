# NoteLink

doboku-note から **note.com 記事**へリンクするときの唯一の正規コンポーネント。

## なぜ専用コンポーネントなのか

note 記事リンクはかつて 3 パターン（生 markdown / `<LinkCard>` / `<Callout type="reference">`）に分裂していた。`<NoteLink>` に一本化することで、サイト全体のリンク表現を統一し、`siteName` 文言のドリフトや note.com OGP bot ブロックへの対処漏れを構造的に防ぐ。

## props

| prop | 必須 | 説明 |
|---|---|---|
| `url` | ✓ | note 記事の URL |
| `title` | ✓ | note 記事のタイトル |
| `description` | | 記事の要約（2 行で line-clamp） |
| `imageSrc` | ✓ | サイト制作画像（`/images/note-links/*.webp`） |
| `imageFamily` | | 有料単品の完成画像family。`imageSrc`は必須フォールバック |
| `kind` | | `article`（既定）または `product` |
| `price` | | `kind="product"` のとき必須 |
| `variant` | | `square`（既定・左に正方形の画像）または `cover`（note の表紙を上に横幅いっぱいで出す縦長のカード） |

note.com のカバー画像や OGP を読みに行かない（`variant="cover"` も、表紙の写しをサイトに置いて使う）。`kind="product"` と登録済み `imageFamily` を指定すると、R2の完成画像を `NoteImageCta compact` で表示する。商品名は既存propsで併記し、価格・説明文は表示せず、URL・計測属性も既存propsを使う。無料記事とfamily未指定の従来カードでは、画像内にタイトル・価格を焼き込まずHTMLで表示する。

## 使用例

```mdx
<NoteLink
  url="https://note.com/dobokunote/n/nc360aaa381b0"
  title="総監記述式 出題傾向の変遷マップ｜H21〜R07 17年分を3期に区分して読み解く完全ガイド"
  description="17年分を実験期・転換期・定着期の3期に区分し、各期の特徴と学習配分の根拠を解説（無料公開）。"
  imageSrc="/images/note-links/pe-comprehensive-study.webp"
/>
```

## 表紙のカード（variant="cover"）

表紙に文字が入った note 記事（合格体験記の集計記事など）は、正方形に切ると文字が欠けて同じ人物の絵ばかりが並ぶ。表紙をそのまま見せる形を選べる。

1. `npm run note-link-cover -- --article <content/note 相対の記事 dir> --name <出力名>` で表紙から `public/images/note-links/<出力名>.webp`（960×503）を作る
2. 同じ段落に続けて置くカードは `<NoteLinkGroup>` で囲む（スマホ 1 列・sm 以上 2 列）

```mdx
<NoteLinkGroup>
<NoteLink variant="cover" url="…" title="…" description="…" imageSrc="/images/note-links/c1-shukei-hajimeru-cover.webp" />
<NoteLink variant="cover" url="…" title="…" description="…" imageSrc="/images/note-links/c1-shukei-tantougai-cover.webp" />
</NoteLinkGroup>
```

note で表紙を差し替えたら、同じコマンドで作り直して commit する。

## 設計

従来カードの画像はサイト側で制作し `public/images/note-links/` に保存する。note.com の OGP 取得結果やカバー変更に表示を依存させない。

## 真実源・関連

- 使い分けルール: `.claude/knowledge/reference/content-authoring.md`「リンク系コンポーネントの使い分け」
- CI: `npm run check-note-link-cards`
- サイト管理画像: `public/images/note-links/`
