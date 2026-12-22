---
name: reference_site_magazine_cta_firing
description: "サイトの note マガジン CTA 配線と発火条件。published:true でも出ない（inline は h2/字数ゲート・非HUBはもくじ無し）・冒頭に高額バンドルを置かない・career の CTA はビルド後 HTML でしか数えられない"
metadata:
  type: reference
---

## 出る経路（`published: true` だけでは 1 面も出ないことがある）
自動配置の正本は `src/lib/magazine-placement.ts` の `resolvePlacement`（`top` と `inline`。`sidebar` は廃止）。

| 経路 | 条件 |
|---|---|
| `placement.top`（冒頭 1 行） | 配線があれば出る。**確実な唯一の枠** |
| 本文直後のカード（`end ?? top`） | MDX に手書きの商品カードが無いとき |
| `placement.inline`（中間） | guide/pillar/textbook/土木 secondary は h2>=5 かつ 8,000 字以上、primary は h2>=3 かつ 2,500 字以上（`resolveArticleMidNoteSlot`）。冒頭・末尾・手書きと異なる商品を 1 つだけ |
| もくじタイル（`resolveHubCta`） | HUB 資格のみ（一次・concrete・reference は出ない） |
| MDX の `<MagazineCard id utmContent />` | 置けば出る |

- `inline` の 2 位以降は面ではなく優先順位。到達検査で credit しない。
- 中間の対象外の group は **`top` を配線しないと note CTA がゼロ**になる（診断士・主任技士・総監択一・土木 primary で 4 回再発）。
- `utmContent` 省略は `utm_content=undefined` になり型エラーにもならない。
- 公開後は dev + curl でマガジン key が HTML に出るか実査する。`resolvePlacement` + `getMagazine` を tsx で評価すれば配線の生死が分かる。
- 検査 `check-magazine-cta` は商品単位に加え、1級・2級土木はページ単位（baseline `zeroPage`）で止める。

## 土木・外部チャネル
- civil guide は bare slug で出し分け。試験系 guide は `CIVIL_EXAM_PREP_GUIDES`、直前系（1級）は `CIVIL_SECONDARY_ADJACENT_GUIDES` に**入れ忘れると CTA ゼロ**（2026-07-04 に 10 件漏れ）。
- career・年収・転職・比較は note CTA を出さない（意図的・転職アフィリ専任。[[project_affiliate_mat_ssot]]）。
- 2級は secondary の catch-all が無い。新しい secondary slug は分岐を明示追加する。
- ココナラの記事内 CTA は別の正本 `src/lib/offsite-cta.ts`（高適合ページだけ・最大 3 枚・listed のみ）。`/links` だけに置く商品があるのは意図的（クロップ回避）。
- note.com 記事内の funnel は別サブシステム。混同しない。

## career 記事の CTA は MDX の grep で見えない
`resolvePlacement` の自動配線は MDX に現れず、`<MagazineCard id>` は `note.com/dobokunote` 等の grep に一致しない（2026-09-22、「0 件」と判定したページに note CTA が出ていた）。
- **検査は `npm run build` 後の HTML の `data-cta="note"` で数える**。
- 自動配線は入口の `isCareer`（`isCareerDoc`）で止まる。カテゴリ別・slug 別の判定を書き足さない。
- 著者が明示的に置いた `<MagazineCard>` はガードの射程外。機械で一律に剥がさず判断を残す。

## 枠ごとの効き（2026-10-02 実測・GA4 9/4〜10/1）
冒頭 1 行 CTA の平均クリック率 0.40%、本文 `<MagazineCard>` 6.72%、中間 1.47%。冒頭でも具体的で安い商品は 1.4〜2.5%、高額のまとめ売りは 0.12〜0.19%。**冒頭に高額バンドルを置かない**。表示率を議論する前に本番の描画（`a[data-cta-placement="article-top"]` の幅）を実測する（長い価格文字列でタイトルが幅 0 に崩れていた例がある）。

関連: [[project_civil_niji_gakka_line]]
