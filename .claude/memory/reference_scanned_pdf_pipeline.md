---
name: reference_scanned_pdf_pipeline
description: "スキャンPDF/書籍の OCR。市販書籍は機械 OCR だけ（2026-10-24・Claude は書き写さない）。手順の正本は pdf-to-mdx の reference。OCR の罠（psm・縦書き・Drive 0バイト・旧 OCR の正解表は信用しない）"
metadata:
  type: reference
---

> **市販書籍は機械 OCR だけ（2026-10-24 決定）**: Claude（サブエージェント含む）はページ画像から本文を書き写さない（私的利用でも複製の主体が Claude になる。obsidian vault の `memos/20261024_decision_OCRは機械で行う.md`）。経路は `pdf-to-mdx` 経路D `book_ocr_machine.py`。視覚 OCR の新規・変更は検査が止める（[[reference_quality_audit_system]]）。公式過去問（exam-official）の転記は対象外だが、まず OCR スクリプトを使う。

手順の正本は `.claude/skills/pdf-to-mdx/references/scanned-image-pipeline.md`（抽出は `pdfimages -j`）。

## 過去問・図の取り込みで効く学び
- 手持ち写真スキャンは `sips -r 90` で正立する（270 は上下逆）。
- 転記は別 agent が同じ画像と1問ずつ突合（[[feedback_exam_pdf_cross_reference]]）。過去問は検証完了まで published:false。agent は文字列で返し親が検証して writeMdxFile で書く。図は再現せず Callout で明示し別途クロップ。過去問に ExamPoint は使わない。
- `<details><summary>` を同一行に書くと MDX コンパイル失敗。別行＋空行。
- チャンク境界で正解が次頁に載るので末尾1ページを重複させる。

## OCR の罠
- Tesseract は2段組で `--psm 3`（6 は左右の段が混ざる）。縦書きは `--lang jpn_vert --psm 5` も回しページごとに良い方を採る。
- Drive ストリーミングは「ls はサイズあり・読むと0バイト」を返すことがある。sha256 照合＋rclone で取り直し、エージェントにマウントを直接読ませない。
- **旧視覚 OCR の正解表は数字が作り話のことがある**（主任技士2024年版の H30・H29 表）。正答の照合に OCR 済み md を使わず、ページ画像を book-manifest で引いて直接読む。tesseract は「[正解(n)]」の1割しか拾えない。
- Workflow が利用制限で止まったら同じ args で resumeFromRunId（完了分はキャッシュ）。
