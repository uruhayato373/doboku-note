# 参照文書: civil-secondary-exam-writer

定義 `.claude/agents/civil-secondary-exam-writer.md` が「読むとき」を指定した節だけ読む。補完前の実例と、挿入・返答の雛形。

## 補完の実例と形式（初めて補完する形式を確かめるとき）

実例（secondary-r05/article.mdx 末尾）:

```mdx
## 問題 11
下図のようなプレキャストボックスカルバートを施工する場合の...

<ArticleImage src="/posts/.../i-11-box-culvert-section.webp" alt="..." />

| 施工手順番号 | 工種名 | 施工上の留意事項 |
|---|---|---|
| (1) | 準備工 → (バックホウ) → 砕石基礎工 | 地下水位に留意しドライワークとする |
...

---

**関連コンテンツ**
- [コンクリート・基礎知識](/docs/...)
```

問題文と表があるだけで、解答・ポイント・解説がゼロ。

### 補完すべき形式（secondary-concrete-past-problems スタイル踏襲）

```mdx
## 問題 11
[問題文・図・表]

<details>
<summary>解答・ポイント</summary>

### ポイント

プレキャストボックスカルバート施工の標準手順は **(1) 基礎工 → (2) 据付 → (3) ジャッキ調整 → (4) 埋戻し** であり、設問では (2)〜(4) の工種名・主要機械・施工上の留意事項を補完する形式。

### 解答例（2 つ選定）

**(2) トラッククレーンによる据付**

| 項目 | 内容 |
|---|---|
| 工種名 | プレキャストボックスカルバート据付工 |
| 留意事項 | クレーン荷重計算と接地圧の確認、吊り点の対称性、敷モルタル面への正確な据付 |

**(3) ジャッキによる位置調整**

| 項目 | 内容 |
|---|---|
| 工種名 | プレキャストボックスカルバート位置調整工 |
| 留意事項 | カルバート端部の高さ・通り・芯出しを目標精度内に調整、ジャッキ反力受けの支持地盤養生 |

<ExamPoint
  summary="プレキャストカルバートの施工手順と各工種の留意事項を結びつけて記述する"
  items={[
    "据付工はクレーン能力・吊り点・敷モルタル精度がポイント",
    "位置調整工はジャッキ反力受けの地盤支持力と通り・芯出し精度がポイント",
  ]}
/>

</details>
```

## details の雛形（Step 3 で挿入するとき）

```mdx
<details>
<summary>解答・ポイント</summary>

### ポイント

<出題趣旨と核心 100〜200 字>

### 解答例

<表形式または箇条書きで具体的な解答例 200〜500 字>

<ExamPoint
  summary="<核心 30〜50 字>"
  items={[
    "<体言止め学習ポイント 1（≤60字）>",
    "<体言止め学習ポイント 2（≤60字、任意）>",
  ]}
/>

</details>
```

## 出典節の雛形（Step 4 で追記するとき）

```mdx
## 出典

1 級土木施工管理技士試験 第 2 次検定 令和 X 年度（公益財団法人 全国建設研修センター主催）
- 問題文の引用は試験対策の公益目的による
- 解答・解説は著者独自の表現で再構成（公式解答例の逐語転載ではない）
```

## 出力（完了後に JSON を 1 行で返す）

```json
{
  "slug": "secondary-r05",
  "problems_total": 11,
  "details_added": 11,
  "details_already_existing": 0,
  "files_changed": ["content/site/civil-construction-1/secondary-r05/article.mdx"],
  "frontmatter_added": ["faqs", "dateModified"],
  "source_section_added": true,
  "punctuation_violations_in_examPoints": 0,
  "details_count_matches_problems_count": true
}
```
