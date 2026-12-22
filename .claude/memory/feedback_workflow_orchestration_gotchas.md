---
name: feedback_workflow_orchestration_gotchas
description: "Workflow/サブエージェント運用の罠: args 文字列化・一時パス共有・新 agentType 未解決・重い doc でストール・bulk は sonnet・writer が勝手に commit（git 禁止を明記し index を確認）・並行2本まで・機械作業は直接処理"
metadata:
  type: feedback
---

`Workflow`・サブエージェントで fan-out するときの実証済みの罠。

- **args は文字列化されて渡る**: `typeof args === 'string' ? JSON.parse(args) : args`。
- **並列ワーカーに共有の一時パスを書かせない**: 図の worker 2体が同じ `$TMPDIR/view.png` を読み、隣の画像で判定した（2026-10-06）。scratchpad の汎用名（`edit.mjs`）も上書きし合う。入力ごと・担当ごとの専用ディレクトリ（`.tmp/<担当>/`）を指定し、読んだ画像が入力か確かめさせる。親は理由文が入力と合うかを見る。
- **セッション途中で作った agent は agentType で解決できない**: 指示をプロンプトに埋め込む。
- **fan-out の子に重い doc を全 Read させるとストールする**: 要るルールをプロンプトに埋め込む。
- **bulk の子は `model:'sonnet'` を明示**（`inherit` の Evaluator は親の Opus で走り上限に直撃）。[[feedback_opus_sonnet_split]]
- **writer/rewriter は指示が無くても `git commit` する**: 全段のプロンプト末尾に「git コマンドを一切実行しない（commit/add/push/checkout/stash 禁止）。編集したらそのまま置く」。
- **禁止しても `git rm`・`git diff` は使う**: 各段の後に親が `git status --short` と `git diff --cached --stat` で index を確かめる。固定 worktree は生成インデックスが古いことがあるので検査前に `npm run refresh-indexes`。
- **QA の指摘をそのまま適用すると必須要素が消える**（想定読者 Callout の削除など）。QA の助言を絶対視せず、決定的ゲート（個数チェック）を各記事に付ける。
- **親の検査は workflow の完了通知後**（fix 段の途中を掴むと偽 NG）。
- **並行 Workflow は最大2本**（3本だと no progress でストールし、記事が未検証のまま落ちる。WebSearch を使う factcheck は特に重い）。ストールと自動 fix で解けない事実指摘は後で拾い、該当行を手で直す。
- **親が子を3体起動すると上限（§5）を超える**: 委任文に「子は同時2体まで」。
- `git add $(node -e …)` はワード分割で失敗しやすい→`xargs`。
- 他セッション起因で PR が赤なら `gh pr update-branch` で develop の修正を取り込んでから再判定。
- 見た目が変わる PR の e2e visual 失敗は、失敗 run の `playwright-e2e-*` artifact の `*-actual.png` を基準画像名にコピー（`visual-snapshots-*` は既存と同じで役に立たない）。diff 画像で意図どおりか確認してから。
- PDF→MDX のように Bash が要る前処理は、子に Bash が無ければ親が先に済ませる。

## 仕様が固まった機械作業は直接処理する
売上の転記のような明確な作業は skill→サブエージェントと遠回りせず Read/Edit/Bash で直接やる（2回 interrupt された）。skill が一覧に無ければ SSOT を読んで実行。
- 売上は既存の (date, productId, price) と突合して重複を飛ばす。productId は `config/sales-product-map.json` と既存台帳の系統に合わせ（`note-magazines.ts` の id とは別系統）、新商品は mapping を足す（`check-sales-mapping`）。

関連: [[feedback_session_start_git_sync]] [[feedback_exam_pdf_cross_reference]]
