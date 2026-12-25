---
title: note 記事用 図解 SVG ポリシー
---

# note 記事用 図解 SVG ポリシー

note.com に PNG 化して掲載する図解を作るときの真実源。正本は `content/note/{slug}/img/figure-*.svg` で、原稿は同名の `figure-*.png` を指す。PNG は Git で追跡せず、投稿系（note-publish・note-update-body など）が上げる直前に SVG から作る（`scripts/lib/note-figure-png.mjs`・SVG の寸法の 2 倍・白背景・2026-11-19）。doboku-note 本体の inline SVG とはルールが異なるため、本ドキュメントを優先する。

## 適用範囲

- `content/note/**/img/figure-*.svg` および `figure-*.png`（cover.png は除外、`scripts/build/generate-note-covers.mjs` 専用）
- `.tmp/gen-figures-*.mjs` 等で生成する note 用図解スクリプト

doboku-note 本体（`content/site/**/img/*.svg`）は本ポリシー対象外。SVG inline 配信なので別ルール。

## cover.png のセーフティゾーン（参考）

`content/note/**/img/cover.png` は `scripts/build/generate-note-covers.mjs` が `scripts/lib/note-character-cover.mjs`（V5 キャラクターカバー・2026-09-17〜）で生成する。サイズは note 推奨の 1280×670。文言は frontmatter `cover:`（leadIn / headline / hi+hiSuffix / benefit）、無ければ `coverTitle` → title（仕様は `.claude/knowledge/design-system/note-cover-character-v5.md`）。

**セーフティゾーン**: 主見出しは x=345〜739・y=239〜435 の枠に 96〜48px・最大 3 行で実測して収め、Satori の実描画枠が中央 630×216 の外に出れば生成失敗。リード 584px・補足 388px・訴求帯 554px。人物（右側 280×330）・ロゴ・背景写真は全幅側（クロップで欠けても問題なし）。

note の記事一覧・SNS 自動共有は中央正方形クロップのケースが多いため、**主要コンテンツが中央 630×630 から外れると意味が伝わらなくなる**。テンプレ実装はこの制約を満たすよう設計されているので、独自に SVG/PNG を作る場合も同じ範囲を踏襲する。

## なぜ note 専用ルールが必要か

note は **inline SVG が使えず、PNG 必須**。さらに以下の制約がある:

| 環境 | 表示幅 | 縮小率 |
|---|---|---|
| PC ブラウザ | 約 690px | 1280px → 約 54% |
| モバイル | 約 343px（375 デバイス） | 1280px → 約 27% |

つまり SVG 内で 14px のテキストは PC で 7.5px、モバイルで 3.8px となり、**読めない**。doboku-note の感覚で SVG を作ると失敗する。

## 1. キャンバスサイズ

| 用途 | 推奨サイズ | 理由 |
|---|---|---|
| 標準横長図 | **1200×720** | note 推奨アスペクト比、Retina 解像度 |
| 縦長要素多め | 1200×800〜1000 | 縦に伸ばす場合 H を増やす（W は変えない） |
| 表（行数多） | 1200×（200 + 行数 × 80）| 高さは内容に応じて拡張 |

**禁止**:
- W を 1280 超にしない（note の最大幅基準を超える）
- 同一記事で W を揃える（読みやすさ、リズム）

## 2. フォントサイズ規約

note PC 表示で **最低 11px 相当** が読める下限。SVG 内のフォントサイズは以下を目安とする。

| 役割 | SVG font-size | note 表示時 (PC/Mobile) |
|---|---|---|
| メインタイトル | **32〜36** | 17px / 9px |
| サブタイトル・列ヘッダ | **22〜26** | 12px / 7px |
| **本文・ラベル（必須読み取り）** | **22 以上** | 12px / 6px |
| 補足・キャプション | **18 以上** | 10px / 5px |
| **絶対禁止**（読めない） | **16 未満** | 9px / 5px |

読者が**モバイルで必ず読めないと困るテキスト**（著者オーソリティ・バナー等）は、上表の下限では足りない。1280px 基準で **52px 以上**（モバイル約343pxで ≒14px）を確保する——上表の下限は PC 表示（690px 換算）の可読性のみを保証しており、モバイル最優先の要素には別基準が要る（詳細: [author-authority-banner.md](author-authority-banner.md)「レイアウト」）。

検証: `grep -o 'font-size="[0-9]*"' figure.svg | sort -u` で値を全洗い出し、**16 未満が含まれていれば修正必須**。

例外: 注釈・凡例の補足のみは 16〜17px まで許容（短い単語限定）。

## 3. レイアウト規約

### 余白・マージン

| 項目 | 最低値 |
|---|---|
| 要素間の隙間 | **24px** |
| カード内パディング | **20px** |
| テーブル行高 | **60px**（テキスト高 22px + 上下パディング 19px ずつ） |
| 中央配置の円・図形と他要素の距離 | **40px** |
| **タイトル下〜コンテンツ上** | **40px 必須** |
| **ヘッダ→データ行（表/マトリクス）** | **40px 必須** |
| **データ行→凡例** | **40px 必須** |
| **行間 gap（複数行カード）** | **16px 以上** |
| 列ヘッダ・行ラベル内のテキスト上下 padding | **対称配置（差 ±2px 以内）** |

セクション境界（タイトル↔本体、ヘッダ↔本体、本体↔凡例）は 40px を強く推奨し、24px に下げない。「セクション内の同種要素間」は 24px を最低値とする。

### 情報密度

1 図あたりの密度は以下を上限とする。超える場合は **2 枚に分割**:

- **表**: 8 行 × 4 列まで（10 行 × 4 列は失敗例 → 10 figure-1）
- **散布図ラベル**: 5 個まで（重なり防止）
- **放射状図の周辺要素**: 5 個まで（中央円とのマージン 40px 確保）

### 要素配置の禁止パターン

過去事例から、以下は必ず避ける:

| 禁止パターン | 失敗例 | 対策 |
|---|---|---|
| 横並びラベルとカードの x 座標重複 | 04 figure-2 (16〜20問正解 vs 本文重なり) | ラベル幅を確定後、本文の x を `labelX + labelW + 24` から開始 |
| 中央円と他ボックスの座標重複 | 05 figure-2 (中央円が経済性ボックスを隠す) | 中央円半径 + 40px 以上離した位置に周辺要素を配置 |
| 散布図の近接ラベル | 07 figure-2 (パターン1 vs 5 重なり) | 同一 y 座標 ± 40px 以内なら一方のラベルを上下にオフセット |
| キャプションとカード ヘッダーの y 重複 | 10 figure-2 (キャプションが ALARP/LCA に被る) | キャプション高さ + 40px をカードの y に確保 |
| キャンバス高さ不足 | 11 figure-1 (凡例と R07 行重なり) | 高さは「行数 × rowH + ヘッダ + 凡例 + 余白 80px」で計算 |

## 4. デザイントークン

CLAUDE.md / `src/styles/globals.css` と整合。SVG にはリテラル hex でコメント併記推奨。

| トークン | hex | 用途 |
|---|---|---|
| brand | #2e6da4 | アクセント・主要バー・列ヘッダ |
| brand-fill | #e8f0fe | 強調背景・キャプション帯 |
| brand-deep | #1a3a5c | 行ラベル・見出し |
| ink-strong | #222222 | 本文太字 |
| ink-body | #555555 | 本文 |
| ink-muted | #8a8a8a | 補足・キャプション |
| danger | #b22234 | 警告・最頻出・注意喚起 |
| warn | #d4a017 | 中レベル注意 |
| positive | #3a7d44 | 良好・推奨 |
| 表面背景 | #ffffff / #f3f4f6 / #f8fafc | カード・行交互 |

その他:
- フォント: `'Hiragino Sans, Hiragino Kaku Gothic ProN, Yu Gothic, Noto Sans JP, sans-serif'`
- 角丸: `rx="6"` 〜 `rx="8"`
- **ブランド識別は右下の `doboku-note.com` テキスト（ink-muted 18px）のみで担保**。左端の brand 色アクセント縦線は使わない（同系統色の図内要素と「二重縦帯」を作って冗長になるため）

## 5. 検証手順（生成後の必須チェック）

スクリプト実行後、PR / commit 前に以下を確認:

```bash
# 1. フォントサイズ規約違反チェック
for f in content/note/{slug}/img/figure-*.svg; do
  echo "=== $f ==="
  grep -o 'font-size="[0-9]*"' "$f" | sort -u
done
# → 16 未満が出たら修正

# 2. note へ上げるのと同じ PNG を作って Read で目視確認（.tmp/note-figures/ に出る）
node scripts/build/render-note-figures.mjs content/note/{slug}/img
# → レイアウト重なり・密度過多をチェック

# 3. 縮小プレビュー（任意・厳密チェック）
# Playwright または ブラウザで幅 690px に縮小して読めるか確認
```

## 6. 失敗パターン早見表（教訓）

| パターン | 兆候 | 防止策 |
|---|---|---|
| テキスト重なり | 横並びレイアウトで x 座標を独立計算 | 「次の要素の x = 前要素の x + width + マージン」を機械的に守る |
| 中央円が周辺を隠す | 放射状図で中央円を後から拡大 | 中央円半径を最初に固定、周辺要素位置は半径 + 40px から計算 |
| 凡例見切れ | キャンバス H をコンテンツ上限ぴったりにする | H 計算時に末尾余白 80px を必ず加算 |
| 文字が読めない | font-size を 13〜15px で多用 | 本文は 22px、補足は 18px を最小ライン |
| 表が密集 | 全データを 1 表に詰め込む | 6 行超は分割または上位サマリ + 詳細別表 |
| ラベル衝突（散布図） | 全点に一様にラベル配置 | 近接点は上下交互配置 or リーダー線 |

## 7. 雛形リファレンス

良い参考実装:
- `content/note/技術士総監/magazines/総監テキスト精読ガイド/5管理-安全管理/img/figure-*.svg` — 完成 SVG（フロー・マトリクス・比較）。図は SVG を直接書く（記事ごとの生成スクリプトは 2026-11-19 に退役）
- `content/note/一般部門との違い/img/figure-{1,2,3}-*.svg` — 完成 SVG（比較表・横棒・マトリクス 3 種）

## 8. 修正サイクル

既存図解の修正時:

1. SVG ソースを編集する（生成スクリプトがある図はスクリプト側を直して SVG を作り直す）
2. 上記「5. 検証手順」を実行（PNG は `render-note-figures.mjs` で確認用に作るだけ。コミットしない）
3. 問題があれば 1 へ戻る
4. note への反映は `note-update-body`（PNG はその場で SVG から作られる）

PNG は Git に置かない（`.gitignore` の `content/note/**/img/figure-*.png`）。SVG の無い図（PNG 自体が正本）を足すときだけ `git add -f` する。原稿の画像参照が Git の checkout だけで解決できることは `tests/note-figure-sources.test.mjs` が止める。

### SVG の無い図を描くスクリプト

次の図は PNG 自体が正本（Git で追跡）で、直すときはスクリプトを直して作り直す（`node scripts/build/<名前>` が同じ場所の PNG を上書きする。文字の描画は実行する Mac のフォントで変わる）。

| スクリプト | 図を載せる記事（`content/note/` 配下） | 画像（記事の `img/`） |
|---|---|---|
| `render-figure-2c-entry-cluster.mjs` | `1級・2級土木/2級土木/` の「2級土木 独学合格の学習設計」「2級と1級どちらから受けるか」「2級土木 受験資格と実務経験」「2級土木 二次検定の全体像」「第一次検定の独学突破」 | 記事順に `figure-1-reverse-schedule.png`・`figure-1-grade-compare.png`・`figure-1-eligibility-flow.png`・`figure-1-secondary-structure.png`・`figure-1-primary-steps.png` |
| `render-figure-2c-essay-cluster.mjs` | `1級・2級土木/2級土木/` の「工事概要の書き方」「経験記述R6新形式」「経験記述テーマ選び」「経験記述を自分の現場に置換」 | 記事順に `figure-1-outline-consistency.png`・`figure-1-format-comparison.png`・`figure-1-theme-by-site.png`・`figure-1-adapt-steps.png` |
| `render-figure-2c-essay-fail.mjs` | `1級・2級土木/2級土木/施工経験記述で落ちる答案` | `figure-1-four-failure-types.png` |
| `render-figure-civil1-essay-cluster.mjs` | `1級・2級土木/1級土木/` の「1級経験記述で落ちる答案」「1級工事概要の書き方」「1級経験記述R6新形式と設問書き分け」「1級経験記述テーマ選び5管理」「1級経験記述を自分の現場に置換」 | 記事順に `figure-1-four-failure-types.png`・`figure-1-outline-consistency.png`・`figure-1-format-split.png`・`figure-1-theme5-by-site.png`・`figure-1-adapt-steps.png` |
| `render-figure-soukan-analysis.mjs` | `技術士総監/総監択一式17年分分析` | `figure-distribution-40q.png`・`figure-trend-timeline.png` |
