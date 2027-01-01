---
title: note 売上管理 SSOT
---

# note 売上管理 SSOT

note 有料記事・マガジンの販売履歴を一元管理する運用手順書。

## いつ読むか

- 販売履歴を記録するとき
- 売上集計・分析を行うとき
- productId マッピングを追加するとき
- 売上データの整合性を検証するとき

---

## SSOT 定義

| ファイル | 役割 | 更新頻度 |
|---|---|---|
| `data/note/sales.json` | 販売履歴データ（日付・商品・価格） | 都度（手動転記） |
| `src/lib/note-magazines.ts` | マガジン ID マスター（公開状態・URL・価格） | 商品追加時 |

### data/note/sales.json の構造

```json
{
  "version": 1,
  "updatedAt": "2026-06-17",
  "currency": "JPY",
  "source": "note クリエイターダッシュボード「販売履歴」の手動転記",
  "privacyNote": "購入者は ID（note.com/<ID>）だけ記録する。ニックネームは残さない",
  "sales": [
    {
      "date": "2026-06-17",
      "productId": "essay-complete-pack",
      "title": "総監記述式 完全パック",
      "type": "magazine",
      "price": 7980,
      "buyerId": "yumebig",
      "receipt": "0123456789abcdef0123456789abcdef"
    }
  ]
}
```

### フィールド仕様

| フィールド | 型 | 説明 |
|---|---|---|
| `date` | string | 購入日（ISO 8601 日付のみ、時刻は記録しない） |
| `productId` | string | 商品 ID（マガジン: `essay-*`, 単品記事: `article:<slug>`） |
| `title` | string | 商品名（note 上の表示名） |
| `type` | enum | `magazine` \| `article` \| `membership`（2026-08-17 追加。メンバーシップ月会費。`productId` は `membership:<プラン>`。2026-09-30 に会員制は終了し新しい行は出ない。過去 4 件の売上を読むために残す） |
| `price` | number | 購入価格（円、数値型） |

---

## 取得と検算（2026-08-17 改訂）

> [!note] 前月の売上は翌月 2 日に確定する
> それまで売上管理は「ただいま前月の売上を集計中です」と出し、処理済みの表に前月の行も、月別詳細の合計・手数料控除後売上も出ない（2026-10-01 実画面）。
> `note-sales-fetch` は exit 8（PENDING）、`record-net-receipts` は検査不成立で止まり、どちらも書き込まない。月次レビューの売上・受取額は 2 日以降に取る。

**手動転記は破綻していた。** 2026-07 は note 実績 145 件 ¥275,140 に対しログは 23 件 ¥49,660＝**18% しか入っておらず**、
2026-08 は 0 件だった。転記は「やった月」と「やらなかった月」が外から区別できず、
月次集計が静かに過少になる（`sales-summary` は入っている分を正しく足すので**緑のまま**）。

取得は Playwright の read-only で行う（`npm run note-sales-fetch -- --month YYYY-MM [--commit]`・
2026-08-25 実装・DN-0018）。ただし note の「売上管理」`/sitesettings/salesmanage` と
「販売履歴」`/sitesettings/purchasers` は `note.com/dashboard/*` へ遷移して**パスワード再確認**を要求するため、
再確認は資格情報（手元は Mac キーチェーン／Windows 資格情報マネージャーの `doboku-note-auth-note`、CI は Secrets `DOBOKU_AUTH_NOTE_USER`／`DOBOKU_AUTH_NOTE_PASSWORD`）で `scripts/lib/note-reauth.mjs` が 1 回だけ通す（2026-10-01）。未登録・失敗印 `metadata/note.reauth-failed` あり・通らないときは ABORT して人が通す。エージェントはこの自動入力を走らせない（実行はオーナー・スケジューラ・CI）。
認証後の Cookie は永続プロファイル `.local/playwright-note-profile` に残り、**別プロセスで起動し直しても
再確認は出なかった**（2026-08-17 実測）。有効期間は note 側のポリシーなので延ばせない。

> [!note] `note-sales-fetch.mjs` は 2026-09-13 に Mac 実機でライブ校正済み（2026-09 を検算 0 差で書き込み）
> 販売履歴の `<select>`（0=年/1=月）と「もっとみる」は文書どおりだった。売上管理ページには `<select>` が無く、
> 当月は「今月の売上 … 総額 ¥N」、過去月は「処理済みの売上」表の行から読む（旧実装は説明文の
> 「1,000円以上」を拾って必ず不一致だった）。メンバーシップ会費は価格「1,480円 / 月」・接頭辞
> 「メンバーシップ・」が別要素に分かれる。売上ページは**パスワード再確認**が要る領域で、2026-10-01 以降は資格情報で
> 1 回だけ自動で通し、通らなければ人が headed ブラウザで通す（Cookie は永続プロファイルに残る）。セレクタが
> 見つからなければ fail-closed で ABORT する設計は据え置き。

- 月フィルタは `<select>`（0=年 / 1=月 / 2=並び順 / 3=種別）、明細は**「もっとみる」を尽きるまでクリック**する。
  7月は 14 回で 145 件だった。クリックを打ち切ると静かに欠ける
- **検算は必ず月次総額で行う**。「売上管理」の月次表示（例 2026-07 = ¥275,140）と、
  取得した明細の合計が**一致するまで記録しない**。一致すれば取得が完全である強い証拠になる
- 総額が一致したら、その月は**追記ではなく差し替える**。部分的に手入力された月へ追記すると
  重複と誤転記（実際に 2026-07-13 の1件が日付か金額違いで残っていた）が混ざる

`productId` の解決順: 既存ログの同一タイトルに紐づく確定済みproductIdが1種類だけなら再利用 → カタログに無い単品の手当表（`scripts/lib/sales-normalize.mjs` の `SINGLE_ARTICLE_TITLE_RULES`・題名の見分けに足りる語で当てる） → `src/lib/note-magazines.ts` の `noteTitle`（販売履歴に出る note 上のマガジン名）/`title`/`shortTitle` →
`scripts/lib/note-published-product-ids.mjs`（公開の台帳 → 原稿の場所と utmCampaign）。note の表示名はカタログ名と揺れるので
（例「技術士 総監｜記述式 完全パック」＝ `essay-complete-pack`）、揺れはマガジンなら `noteTitle` 照合、カタログに無い単品なら手当表で吸収する。建設部門のカタログ id（`pe-construction-*`）は `toLedgerProductId` で台帳の `bk-*` 系統へ寄せる。

## 運用フロー

### 1. 販売履歴の記録

```bash
# スキル経由（推奨）
/record-sales
# （販売履歴テキストをペースト）

# 手動編集（上級者向け）
vim data/note/sales.json
```

### 2. 集計の確認

```bash
npm run sales-summary              # 全期間（月次が並び、各月内に商品別内訳も表示）
npm run sales-summary -- 2026-06   # 指定月（位置引数。--month フラグは無い）
```

### 3. note ダッシュボードとの突合

1. note ダッシュボード → 売上 → 「今月の売上」を確認
2. `npm run sales-summary -- YYYY-MM` と比較
3. 差異があれば data/note/sales.json を確認・修正

毎月5日以降、`check-sales-freshness` は前月の売上管理の確定額（`note-sales-fetch` が検算して書く `sales.json` の `months[月]`・`finalized: true`）を要求し、同月の明細の合計と照合する。「アクセス状況」の売上（`note-traffic-fetch`）は照合に使わない（2026-11-14: 単品の一部を数えない月があり、月の途中に取った値も残るため、明細が正しくても FAIL になっていた）。月初4日までは前々月を対象にする。`updatedAt` が新しくても未取得・金額不一致ならFAILとし、販売明細の取りこぼしを緑にしない。販売履歴のパスワード再確認は資格情報で自動で通る（土曜の Mac 収集の note-sales 段が毎週取得する）。通らなかったときは人がブラウザで通し、その後 `note-sales-fetch --commit` を再実行する。

### 商品別の月次販売台帳（DN-0947）

`npm run product-sales` が sales.json・KDP・ココナラ・A8 の記録から `data/business/product-sales/YYYY-MM.json` を作り直す（土曜の収集の product-sales 段）。行は販売記録の商品 ID と販売先の ID（note キー・ASIN・サービス番号＝GA4 `product_click` の `product_id`）。販売先ごとの `coverage` が measured の月だけ、行の無い商品を「計測済み・0 件」と読む。partial（締まっていない月・月末前の取得）・account-only（A8 の案件別を単月で取っていない月）・unmeasured は 0 件ではない。A8 は案件（buildjob 等）を商品として数え、金額は確定報酬（発生額・承認待ち・A8 側のクリックは別欄）。同じ口座の stats47 の案件は数えない。KDP は stats47 と同じ口座なので、doboku-note の ASIN（config/products.json）に当たる本だけを数え、書籍 ID の付かない行は excluded に残す。

### 4. 商品別CTAとの期間効率

```bash
npm run report-note-funnel-efficiency
```

最新のGA4 `ga4-cta-clicks-by-label`と同じ期間に絞り、商品ID付きnote CTAの表示・クリックとマガジン売上を並べる。建設部門のsales.json独自ID（`bk-*`）はnote商品ID（`pe-construction-*`）へ正規化する。出力は標準出力だけ（`--json`で JSON。何も書かず、週次の CI でも回さない。読み手のいない出力だったので2026-10にやめた）。

これは購入者をクリックへ結合したCVRではない。note販売履歴に流入識別子が無いため、売上÷クリックは同期間の診断指標に限り、因果attributionと表現しない。単品記事売上と商品IDを持たないハブ導線は対象外。

### 5. 月次のサイト送客→売上の突合

```bash
npm run report-site-to-sales                    # 直近の完了月
npm run report-site-to-sales -- --month 2026-08
```

暦月×note商品で、GA4 `note_cta_click`（by-label）・note流入元の `doboku-note.com`・sales.json の販売を並べる。出力は `data/business/records/site-to-sales-YYYY-MM.json`（追記専用。内容が変われば `-rN`）。結合キーはカタログ商品＝`note-magazines.ts` の id、カタログ外の単品＝`article:<slug>`。単品の収録マガジンは `data/note/magazines.json` の題名一致で求め、マガジン側には非加算の「収録単品の販売」として載せる。

各値の状態を読む: GA4 は月一致の窓が無ければ `window-mismatch`（窓と月内日数を併記）。月一致にするには `fetch-ga4-cta-clicks -- --month YYYY-MM --by-label`。note流入元は記事別に出ないため商品別は常に `unresolvable`、2026-08 以前は rel=noreferrer で `not-measurable`。売上は note の月次売上表示と一致して `reconciled`。面だけのlabel（2026-08-22 より前）と無料もくじ導線は未解決クリックとして理由別に件数を出す。

---

## productId 命名規則

### マガジン

| パターン | 例 |
|---|---|
| ペルソナ別模範論文 | `essay-river-consultant-magazine` |
| テーマ別マガジン | `r8-essay-forecast`, `setsumon3-policy-bank` |
| バンドル | `essay-complete-pack`, `essay-core-pack` |
| 精読ガイド | `tankan-reading-guide` |
| 建設部門 必須科目I | `bk-i-required-essay-magazine` |
| 建設部門 選択科目 模範解答集 | `bk-{subject}-secondary-magazine`（例: `bk-road-secondary-magazine` / `bk-geotechnical-secondary-magazine` / `bk-port-airport-secondary-magazine`。subject は note-magazines.ts の romaji に合わせる） |
| 建設部門 まるごと合格パック（必須科目I＋選択科目） | `bk-{subject}-pack`（例: `bk-road-pack`。note-magazines.ts の `pe-construction-{subject}-pack` に対応） |
| 1級2級土木 学科記述セット | `civil-1-gakka-kijutsu`（¥2,480）/ `civil-2-gakka-kijutsu`（¥1,980） |
| 1級土木 二次まるごとパック | `civil-1-niji-marugoto-pack`（¥11,800・110記事バンドル・2026-09-16 に模試3回＋出題分析を追加） |
| 1級土木 直前総仕上げパック | `civil-1-chokuzen-pack`（¥2,980・模試3回＋暗記＋出題分析の 3 記事） |
| 2級土木 二次まるごとパック | `civil-2-niji-marugoto-pack`（¥8,800・79記事バンドル） |
| 2級土木 直前総仕上げパック | `civil-2-chokuzen-pack`（¥2,480・模試3回＋暗記＋出題分析の 3 記事） |
| RCCM まるごとパック | `rccm-marugoto-pack`（¥5,980・問題I〜IV 16記事） |
| コンクリート主任技士 小論文 | 全40答案 `cce-essay-reiwa-pack`（2026-10-03 から ¥5,980・41本。それ以前は ¥3,980・6本）／立場別5テーマ `cce-reiwa-{slug}-pack`（8誌・¥2,480）／立場別合格パック `cce-goukaku-{slug}-pack`（8誌・¥3,980）／まるごと `cce-marugoto-pack`（¥7,980・45本）。旧 `cce-essay-magazine`・`cce-essay-persona-pack`・立場別/テーマ別パック（`cce-persona-*`・`cce-theme-*`）は 2026-10-01 に削除（過去の販売記録の照合用に ID は残す）。slug の対応は `content/note/コンクリート主任技士/noteコンテンツ計画.md` |

### 単品記事

`article:<slug>` 形式。slug は商品内容から推定:

| カテゴリ | パターン例 |
|---|---|
| 総監 R8 予想単品 | `article:r8-economic-security-supply-chain` |
| 総監 設問3 単品 | `article:setsumon3-ai-society-5.0` |
| 総監 計算問題 | `article:tankan-calc-6patterns` |
| 総監 トレードオフ単品 | `article:tradeoff-information-management` |
| 2級土木 経験記述 | `article:civil-2-pastexam-essay-r06` |
| 2級土木 小規模地域インフラ4工事 | `article:civil-2-small-infra-4` |
| RCCM 問題I 部門別業務経験例 | `article:rccm-mondai1-{road\|river-coast\|steel-concrete}` |
| 建設部門 道路 単品 | `article:bk-01-road-r8-yosou-ii1` |
| 建設部門 他科目 R8予想単品 | `article:bk-{subject}-r8-yosou-{ii1\|ii2\|iii}`（例: `bk-steel-concrete-r8-yosou-ii1` / `bk-port-airport-r8-yosou-ii2` / `bk-environment-r8-yosou-iii`） |
| 建設部門 過去問単品 | `article:bk-i-r07-required`（必須科目I R07 等） |
| 総監 R8予想 老朽化インフラ | `article:r8-aging-infra-preventive` |
| 総監 R8予想 資源循環 | `article:r8-resource-circulation-supply-chain` |
| 総監 ペルソナ別 R8予想単品（③老朽化/④災害復旧/⑤AI社会/⑥経済安保・¥780） | `article:essay-{persona}-r08-{3..6}`（例: `essay-sabo-municipality-r08-3` / `essay-general-contractor-r08-6`。persona はマガジン id `essay-{persona}-magazine` に合わせる） |
| 建設部門 電力土木/鉄道 R8予想単品 | `article:bk-power-civil-r8-yosou-{ii1\|ii2\|iii}` / `article:bk-railway-r8-yosou-{ii1\|ii2\|iii}` |
| 1級2級土木 学科記述 直前暗記ノート | `article:civil-1-anki-note`（¥980）/ `article:civil-2-anki-note`（¥580）。noteUrl は `/n/…` 単品（マガジン非収録） |
| 1級土木 第1次検定 出る順 合格ノート | `article:civil-1-ichiji-ronten` |
| 1級土木 二次 出題分析と直前の重点 | `article:civil-1-r8-bunseki` |
| 1級土木 施工経験記述 工種別5管理完成答案 | `article:civil-1-keiken-pack-{工事番号 or 工種}`。確定済みは `15` / `24` / `51` / `55` / `72` / `76` / `102` / `105` / `108` / `tunnel` |
| コンクリート主任技士 配合計算 実戦演習12問 | `article:cce-mix-calculation-practice` |
| コンクリート主任技士 令和8年度 四肢択一 予想50問 | `article:cce-r8-mc-50` |
| コンクリート主任技士 小論文 模範答案｜{立場}｜{テーマ}｜令和形式（¥980・2026-10-03〜） | `article:cce-reiwa-{slug}-{theme}`（frontmatter の utmCampaign と同じ） |
| コンクリート診断士 四肢択一演習98問 PDF | `article:cd-takuitsu-98-pdf` |
| コンクリート技士 配合計算・JIS判断 実戦演習12問 | `article:ce-mix-jis-practice` |
| 1級土木 第1次検定 過去問PDF | `article:civil-1-takuitsu-pdf` |

### ココナラ（非 note チャネル・2026-07-16〜）

`coconala:<serviceId>` 形式。**接頭辞でチャネルを判別**する（既存の `article:` と同じ流儀。`channel` フィールドは新設しない）。

| パターン | 例 |
|---|---|
| ココナラ 単発サービス | `coconala:<id>`（id は `src/lib/coconala-services.ts` の id と**完全一致**）。**価格の実値はカタログが真実源**（ここは目安）。人が動くサービス: `coconala-shindan`（¥1,500）/ `coconala-tensaku-set`（¥6,000）/ `coconala-sakusei`（¥8,000）/ `coconala-tensaku-4theme`（4テーマ添削 ¥12,000）/ `coconala-sakusei-4theme`（4テーマ版 ¥16,000）。教材3段はしご: `coconala-{1kyu,2kyu}-moshi-pdf`（¥2,500/¥2,000）→ `coconala-{,2kyu-}kanseitoan-pdf`（模範答案セット ¥5,000/¥4,000）→ `coconala-{1kyu,2kyu}-full-pdf`（教材フルパック ¥10,000/¥7,000）。最上位: `coconala-1kyu-premium`（教材＋添削 ¥15,000）。その他: `coconala-civil-keiken-kit`（¥8,000）/ `coconala-sokan-bunseki-pdf`（¥2,500）。**2026-08-05 にアーカイブ**（恒久廃止・新規売上なし／過去分の転記は id をそのまま使う）: `coconala-bunseki-pdf`・`coconala-{1kyu,2kyu}-kakomon-pdf`・`coconala-{1kyu,2kyu}-gakka-pdf`。全て `coconala:` 接頭辞 |

- **入力ソースが note と異なる**: note ダッシュボードの貼付ではなく `data/coconala/orders.json`（`/coconala-order` が受注時に追記）からの月次転記。
- `price` は**手数料差引前の販売額**を記録する（note と同じ粒度。ココナラ手数料 約22% は集計時に別途考慮）。
- id の実在は `npm run check-coconala-wiring` が pre-commit で検証（sales.json の `coconala:*` がカタログに無いと落ちる）。運用 SSOT → [coconala-operations.md](coconala-operations.md)

### 新商品の追加

1. `src/lib/note-magazines.ts` にエントリ追加（マガジンの場合）／ココナラは `src/lib/coconala-services.ts`
2. `config/sales-product-map.json` の対応表に追加
3. 本ドキュメントの命名規則テーブルに追記
4. 初めて売れた公開中の単品は、公開の台帳の原稿の場所と `utmCampaign` から `scripts/lib/note-published-product-ids.mjs` が id を決める（手作業は要らない。新しい置き場で決められない記事があれば `tests/note-published-product-ids.test.mjs` が公開後の CI で知らせる）。それでも note の題名が変わって `article:unknown-*` になる場合は、`scripts/lib/sales-normalize.mjs` の `SINGLE_ARTICLE_TITLE_RULES` に 1 行足す（`tests/sales-normalize.test.mjs` が規則同士の重なりを止める）

> **機械ガード**: 手順②の取りこぼし（mapping 陳腐化）は `npm run check-sales-mapping` が検知する。
> data/note/sales.json に出現する productId が sales-product-map.json の mapping パターンに一致しない、
> `article:unknown-*` が残っている、または `note-magazines.ts` の公開済み単品（`/n/`）に
> `article:<catalog-id>` の明示 mapping がないと **pre-commit / CI で止める**。
> pre-commit は data/note/sales.json・sales-product-map.json・note-magazines.ts のいずれかを含む変更で発火する。
> 緊急回避は `SKIP_SALES_MAPPING=1`。

---

## 分析の観点

### 月次トレンド

```bash
npm run sales-summary   # 引数なし＝全期間。月次が昇順で並ぶ（前月比は手計算）
```

| 月 | 件数 | 売上 | 前月比 |
|---|---|---|---|
| 2026-05 | 16 | ¥33,220 | — |
| 2026-06 | 58 | ¥113,060 | +240% |

### 商品別ランキング

商品別内訳は月次サマリ内に売上降順で自動表示される（専用フラグは無い）:

```bash
npm run sales-summary -- 2026-06   # 当月内の商品別内訳を確認
```

| 商品 | 件数 | 売上 |
|---|---|---|
| essay-complete-pack | 6 | ¥47,880 |
| r8-essay-forecast | 6 | ¥17,880 |

### 曜日・時間帯分析（将来）

現在は日付のみ記録。時刻を記録する場合は `date` を ISO 8601 完全形式に拡張。

---

## Kindle（KDP）ロイヤリティ（非 note チャネル・2026-07-31〜）

note の販売履歴が「1 購入 = 1 レコードの手動転記」なのに対し、Kindle は Amazon 側が月次で
集計したロイヤリティを出す。当月は推計、前月は翌月15日頃の確定後に再取得する。粒度が違うため data/note/sales.json には混ぜず、
別ファイル `data/kdp/royalties.json` に月次で保存する。

```bash
npm run kdp-report                 # 当月を取得して保存
npm run kdp-report -- --dry-run    # 保存せず表示のみ
npm run check-kdp-report-freshness # 取得期限・全書籍行・catalog紐付けを検査
```

| 項目 | 内容 |
|---|---|
| 取得元 | `kdpreports.amazon.co.jp` の `/royalties`（書籍別）＋ `/pmr`（マーケットプレイス別。KENPは「N 既読 KENP」のときだけページ数、金額表示はkenpRoyalty・ページ数null） |
| 方式 | `scripts/kindle/kdp-report.mjs`（Playwright・読み取り専用。ログインは kdp-publish と同じ `.local/playwright-kdp-profile` を共用） |
| 突合 | 書籍は `config/products.json` の Kindle の書籍（channel kindle の `catalog`） の `title: subtitle` で `bookId` に紐づけ（副題ドリフト時は主タイトルで再照合） |
| 期間 | 当月と前月のみ（KDP の日付入力は React が握り潰すためカレンダーのプリセットを使う）。それ以前の確定値は `/pmr` を目視 |

**運用**: 土曜の Mac 収集（`weekly-collect` の kdp 段）が毎週、当月（推計）と確定値が入るまでの前月を取り直す（取る月は `kdp-report --list-due`。KENP は翌月15日頃に確定）。
翌月16日より前に取った値は `estimated: true`、16日以降の取得は `estimated: false` で記録する（2026-10-11 から日付で判定）。取得できなかった項目は 0 埋めせず `null` で残す。
手動で今すぐ取るときは、運営者が収集用 worktree（`.claude/worktrees/weekly-collect`）の端末で `node scripts/ops/weekly-collect.mjs --only kdp`。セッションからは取りに行かず、`data/kdp/royalties.json` とその最終取得日を読む。
ココナラの売上履歴（`data/coconala/revenue.json`）は土曜の Mac 収集の coconala 段が取る（CI からは 403）。note の過去月は、運営者が収集用 worktree の端末で `node scripts/note/note-sales-fetch.mjs --month YYYY-MM --commit`。
取り込みは同じ bookId の行（KDP が同一タイトルを 2 行に分けて返すことがある）を `mergeKdpBookRows` で 1 行に合算する。bookId の重複は台帳の型（`kdp.royalties`）が止める。

`check-kdp-report-freshness` は前月確定（23日以降）・当月推計（28日以降）の2期限に加え、共有KDP口座のうちdoboku-note catalogでLIVEの書籍（対象月末までに出版した本）が全冊取得・紐付けできることを確認する。
他サイトの書籍行は `externalRows` として数えるが、doboku-noteの取得完全性の母数には入れない。
土曜の収集の kdp 段の検算（quality-audit の cadence collect）が落ちると段が failed になり、Issue（channel weekly-collect）が通知する。取り直して段ごとの最新が全部合格になると自動で閉じる（DN-0847）。月次事業レビューは同じ台帳の
書籍別行からdoboku-note分の `kdpRoyalty` だけを合算し、推計はpartial、確定かつ全冊紐付け済みのみcompleteとして扱う。
KENP既読ページは共有口座全体値でサイト帰属できないため、台帳と管理画面には参考表示するが事業レビューへは入れない。

---

## プライバシーポリシー

- **購入者は ID だけ記録する**（2026-12-19 運営者の判断）。`buyerId` は note.com/<ID> の英数字、ゲストの購入は `guest`。ココナラの相手が note で何を買ったかを台帳から引けなかったため足した
- **ニックネームは残さない**。本名をニックネームにしている購入者がいて、リポジトリは公開のため。名前が要るときは note の販売履歴で ID から引く
- `receipt` は note の領収番号（取引の一意キー）。`buyerId` を付け直すときの突き合わせに使う
- 取得は `note-sales-fetch` が販売履歴ページの API（`/api/v1/stats/purchasers`・メンバーシップは `/api/v3/sales/subscription_history`）から行い、日付・価格・題名で明細に当てる（`scripts/lib/note-buyers.mjs`）。当てられない行は `buyerId` を付けず欠測のまま残す
- ココナラの購入者と同じ人だと分かったら（本人の申告か運営者の確認）、`data/coconala/buyers.json` の `noteBuyerId` に書く。名前が似ているだけでは書かない

---

## 関連ファイル

| ファイル | 役割 |
|---|---|
| `config/sales-product-map.json` | 商品名 → productId の対応表（旧 sales-recorder エージェントの表） |
| `.claude/skills/record-sales/SKILL.md` | 記録スキル |
| `scripts/reports/sales-summary.mjs` | 集計スクリプト（月フィルタは位置引数。`-- 2026-06`） |
| `scripts/note/note-sales-fetch.mjs` | note ダッシュボードからの read-only 自動取得＋検算＋差し替え（`npm run note-sales-fetch`） |
| `scripts/lib/sales-normalize.mjs` | productId 解決・表記ゆれ正規化・検算の純関数（`tests/sales-normalize.test.mjs`） |
| `scripts/lib/sales-mapping.mjs` | カタログ（note-magazines.ts）の解析 `catalogMagazines`（`tests/sales-mapping-catalog.test.mjs`） |
| `scripts/reports/report-site-to-sales.mjs` | 月次のサイト送客→note 売上の突合（純関数 `scripts/lib/site-to-sales.mjs`・`tests/site-to-sales.test.mjs`） |
| `scripts/checks/check-sales-mapping.mjs` | productId が mapping に文書化されているか検証する pre-commit ガード |
| `scripts/kindle/kdp-report.mjs` | KDP 月次ロイヤリティ取得（`npm run kdp-report`・読み取り専用） |
| `data/kdp/royalties.json` | Kindle 月次ロイヤリティ（note とは別スキーマ） |
| `src/lib/note-magazines.ts` | マガジン ID マスター |
