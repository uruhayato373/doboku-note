# 引き継ぎ：情報処理 3 資格と行政書士の展開（2026-12-11・12-12 更新）

判断の記録は [05_多資格展開戦略.md](../strategy/05_多資格展開戦略.md)、商品の状態の正本は `config/products.json`。作業場所は worktree `.claude/worktrees/it-legal`。

## 現在の状態（2026-12-12）

- サイト（本番）: ITパスポート 800 問、基本情報 584 問とガイド 4 本、応用情報 午前 480 問・午後 66 問とガイド 3 本。
- note（公開済み）: ITパスポートの過去問PDF（PDF 3 本添付）・直前暗記ノート・直前パック（¥1,980・`me11ac91f0e58`）、基本情報の過去問PDF（`n5ab93bdbc2c5`・PDF 4 本）、応用情報の午前 過去問PDF（`nb93b6431213e`・PDF 3 本）。サイトの案内の配線は PR #1923。
- 行政書士: 運営者が試験研究センターの過去問掲載の許諾を取得済み（2026-12-12 回答）。ブランチ `feat/gyosei-pastexam` に、カテゴリ・色・タグ・出典・在庫台帳（令和3〜7年度の問題と正解を Drive vault に登録）と、令和5〜7年度の過去問 9 本（180 問）がある。令和3・4年度の 6 本は執筆中。
- 行政書士の過去問の指示書・正答・ページ画像は scratchpad（`gy/`）にあり、セッションが終わると消える。続きを書くときは `data/pastexams/inventory.json` の原本から作り直す。

## 次にすること

1. 令和3・4年度の 6 本を足し、`node scripts/ops/sync-past-exam-ledger.mjs --exam administrative-scrivener --write` で問題台帳を書き、`npm run refresh-indexes`（`public/_redirects` を含む）→ PR。
2. 行政書士の解説の判例の内容（判決文との照合）は未了。条文は e-Gov API で照合済み。`past-exam-qa` で年度ごとに監査する。
3. 基本情報の科目B ノート＋パック、応用情報の午後ノート＋パック、3 資格のもくじ記事。基本情報・応用情報の案内画像（`content/site/_shared/pop-image.json`）。
4. 行政書士の教科書（自作）・ガイド・法令ページ 4 本・note の商品（過去問は出典の表示なしで有料教材にも載せてよい。2026-12-12 に運営者が回答）。
5. 横断配線と Kindle（出版は 1 冊ずつ運営者の承認）。

## 運営者に確認すること

- develop の本番反映（段ごと）。KDP の再ログイン。

## 罠

- 解説の `<details>` の中に裸の波括弧を書くとビルドが落ちる。バッククォートで囲む（全資格の走査は済み・lint-mdx-mobile の 0-5 が止める）。
- `記述式` タグは構造タグ（`essay`）なので、group が primary の記事に付けると分類の検査で止まる。
- note の公開 API は一時的に 403 を返すことがある（マガジンの収録・カバーのスクリプトが止まる）。時間をおいて再実行すれば通る。
- note の添付は 1 日 90 回まで（全セッション合算）。
- worktree の `quality:audit:ci` は kindle-epub-leak・kindle-format が落ちる（EPUB が無いため）。CI では通る。
