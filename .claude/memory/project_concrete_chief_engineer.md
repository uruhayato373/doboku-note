---
name: project_concrete_chief_engineer
description: "コンクリート主任技士（第4資格）。過去問は分野別8分野（H24〜R05）。小論文は2026-10-03から立場別構成。出題履歴の正本は config/cce-essay-history.json。過去問転記の罠"
metadata:
  type: project
---

slug `concrete-chief-engineer`。groups は guide / textbook / primary（択一と小論文の単一試験）。過去問は分野別 8 分野。年度範囲は `exam-content-policy.md`。

## 小論文（現行）
- 出題履歴の正本 `config/cce-essay-history.json`（JCI は問題文非公開。書籍 OCR と公開記事の突合で確度付き）。検査 `check-cce-essay`、統括 `/cce-essay-cycle`、生成は essay-writer / essay-qa（資格 cce）。
- R2 以降の形は「1 題・約 1,000 字・行数指定・(1)表題/(2)現状と課題/(3)業務との関係/(4)今後の対策」。旧 4 テーマ×8 立場の序論本論結論型は不一致だった。施工トラブルは令和で単独出題なし。
- 2026-10-03（DN-0523）: 運営者はテーマ別 5 本への一本化を誤りと判断し、1 立場×1 テーマの 40 本＋立場別のマガジン・パックへ戻した。対応表は `content/note/コンクリート主任技士/noteコンテンツ計画.md`。[[feedback_magazine_atomic_recollection]]
- 主任技士の PDF の出品は 2026-10-05 に撤退（`coconala-operations.md`）。

## 企画の決定
- 技士は小論文なし（四肢択一＋○×）。主任技師の過去問はサイトで無料公開なので、単純な過去問解説集を売らない。
- 四肢択一の商品はオリジナル作問の予想問題にする。企画 `content/note/コンクリート主任技士/` 配下（`_企画.md`）。技士特化版は見送り。

## 原典と罠
- 原典は技報堂『コンクリート技士・主任技士 試験問題と解説』（`docs/textbook/コンクリート主任技師20XX/`・git 管理外）。テキスト散文は解説から合成し逐語にしない。
- 鮮明な横書きは sonnet の workflow 転記＋親の検算で通る。縦書きでボケた版は sonnet が捏造する（300 DPI にして親が直読）。
- survey の page/年/テーマの対応は不正確。全問を原典と視覚突合する。[[feedback_exam_pdf_cross_reference]]
- schema 付き agent がプレースホルダ「test」を返すことがある。
- 計量値の差は JIS A 5308 の「四捨五入で整数に丸める」が出題意図になる。
- 図の原典が書籍の「抜粋」版に無いものがある（rescan-need-source に登録。`figure-sources.json`）。
- 生成テキストは fact-check を通してから公開する。熱膨張係数 10 と 11 の表記ゆれは双方正当。

姉妹: [[project_concrete_diagnostician]]
