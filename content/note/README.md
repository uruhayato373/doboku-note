# note 記事 SSOT（試験別）

このディレクトリが note.com 記事の唯一の真実源（SSOT）です。2026-05-29 に試験別ディレクトリへ再編、**2026-06-11 に戦略 SSOT の体系を整理**しました。

本書は **note チャネルの資格別実行 SSOT**（価格・リリース・マガジン）です。全資格共通の**横断戦略**（プロダクト・設計思想・事業・収益化方針）は [docs/strategy/README.md](../../docs/strategy/README.md)（売り方の判断は [03_収益化戦略.md](../../docs/strategy/03_収益化戦略.md)） を参照。

## 戦略 SSOT の体系（どこを読むか）

| トピック | 真実源 |
|---|---|
| 総監 note 戦略・進捗・価格企画 | `技術士総監/noteコンテンツ計画.md`（マガジン構成の決定記録は `技術士総監/総監マガジン構成_決定2026.md`） |
| 建設部門 note 戦略・価格企画 | `技術士建設部門/noteコンテンツ計画.md` |
| コンクリート主任技士 note 商品構成（立場別の再収録） | `コンクリート主任技士/noteコンテンツ計画.md` |
| 1級・2級土木 note 計画 | `1級・2級土木/noteコンテンツ計画.md`（買い切りマガジンの実装詳細は各級プランへ委譲） |
| 実価格・noteUrl・公開状態 | `config/products.json`（`npm run product -- set` で書き、`src/lib/note-magazines.ts` へ `gen` で生成。照合は `npm run verify-note-magazines`） |
| 全記事を横断して引く（URL・ID・状態・価格・所属マガジン） | `.claude/state/note-published.json`（frontmatter と note-magazines.ts から生成。`npm run build-note-catalog`） |
| 記事・マガジンへの回遊/購入導線（資格別 3 層） | `.claude/knowledge/reference/note-funnel-architecture.md`（監査は `npm run audit-note-funnel`、機械可読は `config/note-funnel.json`） |
| 両資格リリース計画 | `技術士総監/noteコンテンツ計画.md` の「📅 統合リリースカレンダー 2026-07〜12」 |
| 価格の競合対比妥当性 | `docs/strategy/06_販売チャネル競合分析.md`（判断記録） |

## 構造

```
content/note/
  README.md                 # このファイル（試験別インデックス）
  プロフィール.md            # 著者プロフィール（全試験共通・note アカウント用）
  技術士総監/
    noteコンテンツ計画.md          # 総監 note 戦略・進捗 SSOT
    総監マガジン構成_決定2026.md   # 2段ラダー決定記録（ADR、2026-06-10）
    {slug}/article.md             # 単発記事（img/ に図版・cover）
    magazines/{magazine}/{記事}/article.md   # 有料マガジン記事
  技術士建設部門/
    noteコンテンツ計画.md     # 建設部門 note 戦略 SSOT
    magazines/BK-01〜11_{科目}/R0X/article-*.md
  技術士一次/                # 2026-07-11 新設（Kindle 択一の note 従チャネル）
    一次択一-過去問PDF/article.md   # 基礎・適性・専門 全560問 PDF（単発有料）
  1級・2級土木/                  # 2026-06-12 統合: 1級土木・2級土木を級サブdirへ集約
    noteコンテンツ計画.md     # 1級・2級横断の計画（買い切り）
    経験記述-落ちる答案診断-無料/  # 無料リードマグネット
    1級土木/
      1級土木施工経験記述プラン.md   # 買い切りマガジンの制作プラン
      1級土木-集客記事クラスター.md  # 無料集客記事クラスター（A層）
      {slug}/article.md
      magazines/{magazine}/...
    2級土木/
      2級土木施工経験記述プラン.md   # 買い切りマガジンの制作プラン
      2級土木-集客記事クラスター.md  # 無料集客記事クラスター（A層＋B層）
      2級経験記述-添削テンプレ.md    # 添削半自動化テンプレ
      {slug}/article.md
      magazines/{magazine}/...
  コンクリート主任技士/
    magazines/{magazine}/...
  コンクリート診断士/
    magazines/{magazine}/...
  共通/                       # 複数資格にまたがる横断記事
    {slug}/article.md
```

## 試験別インデックス

### 技術士総監（`技術士総監/`）

- **単発記事**: 30 本超（学習戦略・公務員クラスター・民間メリット・トレードオフ思考・R8予想 等）。一覧は `技術士総監/` を参照。
- **有料マガジン**（`技術士総監/magazines/`）: コア4（テキスト精読ガイド / 5管理クロストレードオフ / 設問3国家施策バンク / R8予想問題集）＋ 模範論文 17 ペルソナ（受注者7（ゼネコン・河川・道路橋梁・都市計画・土質基礎・上下水道・維持更新施工）＋自治体10分野）＋ 完全パック（2段ラダー: コアパック / 完全パック。価格は `config/products.json`・2026-11-30 に改定・2026-09-19 に収録漏れ61記事と新3ペルソナ15記事を補い全202記事）
- **無料リード磁石**: 白書R7完全対応集・総監メリット完全マップ・R8予想問題・「立場別模範論文の選び方」（17ペルソナの公開案内）
- **口頭試験**: 完全準備（`tankan-oral-complete`・¥2,980・想定25問とPDF・2026-09-19公開）。記述式完全パックとは別売。
- **戦略 SSOT**: `技術士総監/noteコンテンツ計画.md`

### 技術士建設部門（`技術士建設部門/`）

- **有料マガジン**（`技術士建設部門/magazines/`）: BK-I（必須科目Ⅰ）＋ BK-01〜11（11 専門分野の選択科目 模範解答集、R03〜R07＋R08-yosou）。**全12誌 live**（2026-06 前倒しローンチ済・6月 ¥88k 実売）。2026-11-30 に売れ筋 6 科目へ R07・R08 の年度のセット 12 本を足した
- **口頭試験**: `pe-construction-oral-guide`（¥1,980・想定33問とPDF・2026-09-19公開）。
- **差別化軸**: 「元公務員（発注者）が書いた模範解答」＋合格 3 科目（道路・河川・都市計画）は「合格者が書いた」訴求
- **戦略 SSOT**: `技術士建設部門/noteコンテンツ計画.md`

### 1級・2級土木（`1級・2級土木/`・`1級土木/`・`2級土木/`）

- **横断の計画**: `1級・2級土木/noteコンテンツ計画.md` — 買い切り（単品 → マガジン → まるごとパック）だけを売る。添削・指導はココナラで受ける。級別サブ文書の索引も同書。
- **買い切りマガジン（販売継続・過去問/完成答案）**: 1級 完成答案集・2テーマ組合せ大全・過去問模範答案集・完全攻略パック／2級 完成答案集ほか（制作詳細は各級プラン文書）
- **無料リードマグネット**: 模範解答サンプル＋落ちる答案診断（コールド客のトラスト導線・計画 §3.3）
- **無料集客**: 級別クラスター（1級 A層 5 本 / 2級 A層 5 本＋B層 5 本）

### 技術士一次（`技術士一次/`）— 2026-07-11 新設

- **単発有料記事**: 過去問PDF 合本（基礎・適性・専門〔建設部門〕令和元〜7年度 全560問・¥1,480）。Kindle 択一（D-00 合本）と同一原稿の A4 印刷用 PDF を有料エリアに添付した **note 従チャネル**。note 売上ゼロ層を拾う位置付け（[Kindle 管理SSOT](../../content/kindle/strategy.md)）
- **配線**: `src/lib/note-magazines.ts` の `pe1-takuitsu-pdf`（published:true・実 noteUrl）

### 択一過去問PDF 従チャネル（横断・Kindle 併売）

- Kindle 択一シリーズと同一原稿の A4 PDF を有料 note 単発記事として併売する従チャネル。対象 4 商品＝2級土木一次（`civil-2-takuitsu-pdf`・上記 1級・2級土木配下）／技術士一次（`pe1-takuitsu-pdf`）／総監 令和（`tankan-takuitsu-reiwa-pdf`）／総監 平成（`tankan-takuitsu-heisei-pdf`）。**全4商品 2026-07-12 公開済**。真実源＝`content/kindle/strategy.md`・`src/lib/note-magazines.ts`
- 2026-09-17: `技術士一次/magazines/` に直前暗記ノート（`pe1-anki-note`・¥980）と直前パック（`pe1-chokuzen-pack`・¥1,980・過去問PDF＋暗記）を追加。コンクリート技士も `コンクリート技士/magazines/` に直前暗記ノート（`ce-anki-note`・¥780）と択一 直前パック（`ce-chokuzen-pack`・¥1,480）

### RCCM（`RCCM/`）— 2026-09-15 新設

- **有料**（`RCCM/magazines/`）: 問題III 管理技術力｜2026年度 公開6テーマ 模範論文集（`rccm-mondai3-magazine`・¥3,480・単品¥780×6＋序章無料）／問題I 業務経験論文テンプレ（`rccm-mondai1-template`・¥1,980）／問題II・IV-1 論点集と予想50問（`rccm-takuitsu-yosou-50`・¥1,480）／択一 直前暗記ノート（`rccm-anki-note`・¥980・2026-09-17）／まるごとパック（`rccm-marugoto-pack`・¥5,980・問題Iの追加3部門教材も含む全13記事・2026-09-19更新）。2026 年度は CBT 試験期間 9/1〜10/31 の直前期に投入
- **問題I 部門別記入例**: 上水道・下水道・土質及び基礎（各¥1,980・各2例・PDF付き・2026-09-19公開）。既存テンプレの道路・河川砂防・鋼構造コンクリートと合わせ6部門。2,400字は練習用の目安。問題IV-2は対象外。
- **無料**: `RCCMもくじ`（L2）＋ lead-in 3 本（指定語の使い方／落ちる業務経験論文／CBT 直前 2 週間の学習計画・2026-09-17 公開済み）
- **試験事実の SSOT**: `RCCM/magazines/RCCM問題III-2026模範論文集/_facts-2026.md`（協会の出題テーマ PDF が一次出典。過去問は事務局非公開＝問題文の転載禁止・全て自作）
- **戦略 SSOT**: `RCCM/noteコンテンツ計画.md`。Generator/Evaluator は `essay-writer`（資格 rccm） / `essay-qa`（資格 rccm）、機械ゲートは `npm run check-rccm-essay`

### コンクリート主任技士（`コンクリート主任技士/`）

- **小論文**（`コンクリート主任技士/magazines/`）: 1立場×1テーマの令和形式答案40本（単品）を、立場別5テーマ（`cce-reiwa-{立場}-pack`・8誌）・立場別合格パック（`cce-goukaku-{立場}-pack`・択一直前3点を足した8誌）・全40答案（`cce-essay-reiwa-pack`）・まるごとパック（`cce-marugoto-pack`）へ再収録する（2026-10-03 DN-0523）。無料の出題傾向分析は全マガジンに入る。構成の判断理由と立場の対応表は `コンクリート主任技士/noteコンテンツ計画.md`
- **択一**: 四肢択一 R8予想50問（`cce-r8-mc-50`）／配合計算 実戦演習（`cce-mix-calculation-practice`）／直前暗記ノート（`cce-anki-note`）／択一 直前パック（`cce-takuitsu-chokuzen-pack`）。L2 は `コンクリート資格もくじ`（技士・主任技士・診断士 共用）
- 実価格と URL は `config/products.json`（生成先 `src/lib/note-magazines.ts`）。旧版（模範答案集・実務立場別・立場別4テーマ・テーマ別8立場）は 2026-10-01、テーマ別5本（1本に8立場）は 2026-10-03 に note から削除した
- **サイト側の宿題**: 商品拡充が実現した時点で L2 もくじ（concrete 系の資格別もくじ）をサイトへ新設する（旧 backlog DN-0041 P7 を撤収）

### コンクリート診断士（`コンクリート診断士/`）

- **有料マガジン**: 記述式 模範答案集（`cd-essay-magazine`・¥2,980・解法ガイド1本＋オリジナル想定問題の答案7本、全8記事。2019年度からの形式＝構造物の診断の問題に合わせて 2026-10-11 に作り直し）。公開済み。実価格とURLは `src/lib/note-magazines.ts` を参照。
- **公開済み（2026-09-20）**: 構造物別8ケース、道路・橋梁、水・地下、建築・施設、入門、13ケース、記述式完全パック、四肢択一演習98問PDF、択一・記述式まるごとパックの9商品。新規原稿8本を一度だけ持ち、同一記事を各マガジンへ再収録する。実価格とURLは `src/lib/note-magazines.ts`、商品構成は `コンクリート診断士/noteコンテンツ計画.md` を参照。

### 共通（`共通/`）— 複数資格にまたがる横断記事

- AIで土木資格を攻略
- 資格活用キャリアマップ

## frontmatter 必須フィールド

```yaml
title: "..."             # note の題名の正本（公開・更新はこの値を題名にする。見出し 1 は本文に載らない）
notePricing: free | paid
price: 1480               # 有料記事のみ・円（無いと公開スクリプトが止まる）
noteContentType: product | index | learning | career | editorial
noteSeries: "..."
noteMagazine: "..."       # マガジン収録記事のみ（単発記事には不要）
utmCampaign: "..."
published: true | false   # 単発記事。マガジン記事は noteUrl の有無で判定
```

題名の正本は frontmatter の `title`（見出し 1 は `title` と同じにする）。単品価格の正本は `config/products.json` の `articlePrices`（frontmatter の `price` はその写しで、変えるときは `npm run product -- price <article.md> <円>`）。マガジンは `config/products.json` の `catalog.noteTitle` / `catalog.price`（`note-magazines.ts` は生成物）。**原稿が正**で、note 側を直接直さない（2026-10-01 に公開中 886 本を一度だけ note に合わせて整理し、以後は原稿から note へ反映する）。

- 題名・価格を変える: 原稿を直して commit する。題名は週次の Mac `note-sync-routine` が自動で note へ反映する。価格は同期画面に「止まっている」と出るので `note-article-price-sweep` で反映する
- note 側で直接変わった（ずれた）: 土曜の Mac の収集の note-audit 段（weekly-collect・公開 API）の `note-reconcile-title-price` が見つけて「note へ未反映」に戻し、上と同じ経路で原稿の値に戻る
- 公開済みで title / price が無い・見出し 1 が title と違う: `check-note-price-consistency` の L0 が commit を止める

`noteContentType` は記事の役割を示す必須分類。`product` は有料商品、`index` は資格別もくじ、`learning` は無料の試験学習記事、`career` は転職・年収・資格活用、`editorial` は一般的な雑談・運営・体験談に使う。価格やマガジン収録とは別軸で、分類の正本は各記事の frontmatter とする。


### `noteSeries` と `noteMagazine` の境界（DN-0125・2026-08-26 決定）

2 語彙は**役割が違う**。827 本の frontmatter 全走査で両方あって値が違うケースが 200 本見つかり
（例: `コンクリート主任技士-実務立場別小論文`（series）と `…小論文集`（magazine）語尾違い）、
調査の結果どちらも生きている読み手を持つと判明した。混同して書かないよう境界を明文化する。

| フィールド | 意味 | 値の性質 |
|---|---|---|
| `noteMagazine` | **商品（マガジン）への所属ラベル**。`note-magazines.ts` の `id` と対応する | `config/note-magazine-membership.json` の `labels`/`packs`/`excluded` のどれかに必ず属する商品名（未分類 0 を `check-magazine-membership.mjs` が強制） |
| `noteSeries` | **表示用の編集ラベル**（カバー生成の系列名・もくじ index の判定マーカー） | `noteMagazine` と語尾が異なってよい自由記述（例: 「…小論文」と「…小論文集」）。特殊値 `総合案内` はもくじ index ページを示し、`note-lint` 経由で markdown リンク列挙を許容する |

**noteMagazine が正**（商品を特定する必要がある処理）: マガジン収録数の突合（`check-magazine-membership`）・note 公開時の価格/CTA 解決（`note-publish.mjs`）。
**noteSeries が正**（表示・編集グルーピングが必要な処理）: カバー画像生成（`scripts/note/add-note-cover.mjs`）・もくじ index 判定（`check-note-magazine-cta.mjs`）・記事カタログの系列表示（`build-note-published-index.mjs`）。

**書いてはいけない逸脱**（`npm run check-note-vocabulary-boundary` が検知・pre-commit 非搭載のため commit 前に手動実行を推奨）:
- `noteSeries` に `note-magazines.ts` の `id`（内部slug）をそのまま書く
- `noteSeries` に**他記事の** `noteMagazine` 値（商品ラベル）をコピペする
- `noteSeries: 総合案内`（もくじ index）の記事に `noteMagazine` も設定する

## ルール

- note.com への反映は手動コピー（HTML 未対応のため Markdown をそのまま貼り付け）
- 公開済み記事は `published: true`（単発）/ `noteUrl` 設定済み（マガジン）で識別
- 投下スケジュールは「📅 統合リリースカレンダー」（`技術士総監/noteコンテンツ計画.md`）と各試験 SSOT を参照
- 図版ポリシーは `.claude/knowledge/reference/note-svg-policy.md` を参照
- 公開前チェックリストは `.claude/knowledge/reference/note-publish-enhancement.md` を参照
- 模範論文（総監記述式）のレビュー手順は `.claude/knowledge/reference/note-essay-review-checklist.md` を参照
- note 公開状態の SoT 突合は `.claude/knowledge/reference/note-api-verification.md`（`npm run verify-note-magazines`）
- 無料見本（`previewOnly: true`・`publicationHold: true`・本文 sha256 を `scripts/lib/note-preview-guard.mjs` の `previewHashes` に登録）の作り直しと取り違えの復旧（DN-1452）。通しの再現は `tests/note-preview-roundtrip.test.mjs`、部品は `scripts/lib/note-preview-build.mjs`
  - 作り直し: 非公開保管の全文から `buildPreview` で作る（境界見出し H2 の手前だけを残し、公開 ID・URL・noteStatus を落とす）。見本から全文へは戻せず、見本を入力にすると投げる
  - 無料側を直したら見本を作り直し、無料部分だけをレビューして `previewHashes` を更新する（自動更新しない）。有料側だけの修正では見本は変わらない
  - 見本の場所に全文、全文の場所に見本を置いた取り違えは、`previewIssue` が構造・ハッシュ不一致で止める。復旧は正しい全文を元の場所へ戻し、全文から見本を作り直して再登録する
  - 公開側への有料本文・境界見出し・付録（HTML・ZIP・PDF を内容の sha256 で）の混入は `scanPreviewLeaks` で件数だけ見る。検査行数が 0 なら成立していない
  - 適用範囲は previewOnly の原稿（新作 4 本）だけ。公開済みの既刊は対象外。既知の穴: `boundaryVerdict` はラインより前に出た付録を判定しない

## 関連ツール（パス前提）

- 記事カタログ: `npm run build-note-catalog` → `.claude/state/note-published.json`（全記事の URL・ID・状態・価格・所属マガジンを 1 ファイルで引ける**読み取り専用の生成物**。正本は各記事 frontmatter と `src/lib/note-magazines.ts`。手で編集しない。refresh-indexes に含まれ、鮮度は CI の check-generated-indexes が検査。記事を stage した commit では pre-commit も `build-note-published-index.mjs --check --staged` で作り直し漏れと stage 漏れを止める。題名は本文の H1 から取るので、H1 を変えたら作り直す）
- 紙用 PDF 変換: `node scripts/note/magazine-to-pdf.mjs --spec <マガジンのフォルダ>/magazine-pdf.json`
- カバー画像生成: `node scripts/build/generate-note-covers.mjs [slug部分一致]`（再帰走査・試験別構造に自動対応）
- UTM 付与: `node scripts/note/add-note-utm.mjs <slug|prefix>`
- 図版: 正本は `img/figure-*.svg`（直接書く・直す）。note へ上げる PNG は投稿時に作る。確認用は `node scripts/build/render-note-figures.mjs <svg|dir>`
- note 公開状態の照合: `npm run verify-note-magazines`
