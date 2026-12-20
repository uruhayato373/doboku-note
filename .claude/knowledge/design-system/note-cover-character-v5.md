---
title: note キャラクターカバー（V5・既定）
---

新規制作・意匠変更の基準は [キャラクターPOP画像方針](../reference/pop-image-policy.md)（2026-09-27）。記事は明るいPOP、マガジンは資格名と商品名を強調する濃色POPで区別する。表示安全域と既存の文字原稿管理は継続する。


# note キャラクターカバー（V5・既定）

2026-09-16のモックを元に、既存の先生と強調した日本語見出しを合成する note カバーのデザイン。2026-09-17 から記事・マガジンの通常生成器と note への登録（Mac の週次 note-sync-routine・note-publish）がこの描画を使う（旧 G2/V4 テンプレへは戻らない）。描画は `scripts/lib/note-character-cover.mjs`、対象一覧とポーズ割当は `scripts/lib/note-cover-inventory.mjs` に集約し、次の入口はどれも同じ入力・同じポーズ・同じ画像になる。

| 入口 | 出力先 | 使いどころ |
|---|---|---|
| `node scripts/build/generate-note-covers.mjs [dir]` | `content/note/**/img/cover*.png` | 記事の手元生成（note への登録は下記の週次が自分で生成する） |
| `node scripts/build/generate-magazine-covers.mjs [id]` | `<magazineDir>/_cover.png` | マガジンの通常生成 |
| `npm run note-character-covers -- --source-root … --output-root …` | 独立出力先 ＋ `manifest.json` | 新デザインの全件確認。原稿ツリーに書かず照合用の hash・ポーズ・実描画枠を残す（Drive `制作物/noteカバー/POP版/`） |

```bash
npm run note-character-covers -- --source-root /path/to/source-checkout --output-root /path/to/isolated-output
npm run note-character-covers -- --filter 工程管理
```

一括生成の既定出力先は`.tmp/note-character-covers/`。原稿ツリー直下への出力を拒否し、記事は元の`content/note/**/img/cover*.png`、マガジンは`_cover.png`という相対パスを出力先の下に再現する。記事原稿、元カバー、共有認証プロファイル、公開noteには書き込まない。`--filter`は記事の相対パスまたは`magazine:<ID>`の部分一致。見出し本文の検索ではない。

原稿の commit 前ゲートは `npm run check-note-cover-fit`（pre-commit は `--staged`）。描画と同じ関数（`coverFitIssues`）で同梱フォントの実測幅を見るので、緑なら同じ文言で生成は失敗しない。

## デザインと検査

- 1280×670。記事・マガジンとも安全域は x=45〜1235・y=15〜655。記事は文字を x=90、人物を x=900 から配置する。マガジンは文字を x=185、人物を x=910 から配置し、中央クロップのリンクカードでも資格名・商品名・内容説明が残る。値の正本は `COVER_LAYOUTS`。
- 背景写真は使わない。記事は明るい背景と資格色の見出し、マガジンは資格色の濃色背景と金色の資格名・制作表示、白い商品名・内容説明を使う。マガジンの制作表示枠は文字幅に合わせる。
- 資格色は `note-cover-tokens.json` を正本とし、1級土木＝青、2級土木＝緑、総監＝紺、技術士建設部門＝藍、コンクリート主任技士＝紫、RCCM＝錆色を使う。
- 同梱のNoto Sans JP Boldの実際の字幅を測る。記事は100〜48px・最大3行で折り返し、マガジンは資格名・商品名・内容説明を各1行で幅に合わせる。文字を省略せず、収まらない原稿は失敗として残す。
- Satoriから主見出し・リード・補足・訴求帯の実描画枠を取得し、安全域の外に出た場合は生成失敗とする。文字列だけの推定検査では終わらせない。
- 既存のキャラクター台帳で使用可能と確認済みの腰上素材を使う。ポーズの選び方は下記。原画像hash・寸法・切り取り座標の検証は既存`character-framing.mjs`に委ねる。
- 人物は右端へ縦横比を保って収める。人物は補助要素なので狭いカードでは腕や小物が切れてもよいが、顔を残す。左右反転はしない。
- コピーは原稿の`cover`／`coverTitle`と既存マガジン定義から取る。補完する定義は[設定](../../../config/note-covers.json)に限定する。公開URL・価格は販売カタログから確認し、ここへ複製しない。

## Codex の POP 見出し画像（記事・2026-12-03 から新しい記事の既定）

2026-12-03 に運営者が note の表紙を Codex に統一すると決めた。新しく公開する記事から Codex で文字まで描いた POP 画像にし、公開済みの記事は売上・閲覧の多い順に差し替える（一度に全件は作り直さない）。作り方は `npm run note-pop-cover`（[CLI](../../../scripts/note/note-pop-cover.mjs)）の 2 段:

1. `npm run note-pop-cover -- --article <記事のパスの一部>` … 原稿の `cover:` の文言（下の「文言」と同じ欄。左下の帯だけ任意の `badge` で変えられる・既定は「<肩書>が解説」・`badge: false` で帯を描かない。場面と姿勢は任意の `scene`・`pose`）から指示を組み、候補と確認用の画像を `.tmp/note-pop/` に出す。価格・合格の保証の語、24 字を超える文字、主見出しの欠けは Codex を呼ぶ前に止まる。1280:670 から 2% を超えて外れた候補は採用できない（Codex は 1724×912 のように少しずれて返すので、2% 以内は描画のときにはみ出した側だけを中央で削る。文字と顔は上下 4%・左右 5% の内側に描かせている）
2. 描く文字を 1 文字ずつ照合して（人か `ai-image-fidelity-auditor`）、`--adopt <記事> --candidate <png> --helmet-box x,y,幅,高さ --review "<確かめたこと>"` で採用する。画像は記事の `img/cover-pop.<sha8>.png`（Git 管理外・Drive vault の `note-article-cover-pop`）に置き、`cover.pop` にファイル名を、制作記録を記事のフォルダの `pop-image.json` に書く

`cover.pop` のある記事は、上の表のどの入口も V5 の組版ではなくこの画像を 1280×670 にして使う（手元に無ければ Drive vault から読む）。`cover.pop` は入力ハッシュに入るので、採用・差し替えのあとの土曜の同期で note のカバーが登録し直される。指示文の部品は `config/image-generation.json` の `formats.note`・`prompts.notePop`（参照画像は承認済みのココナラ POP）。`cover.pop` の無い記事とマガジンは、これまでどおり V5 で描く。

## 写真カバー（マガジン・試験中）

`config/note-covers.json` の `magazineText.<id>.photo` に元写真のファイル名を書いたマガジンは、先生の絵の代わりに、左に資格色の文字欄、右に Codex の写真を置く。文言は `magazineText` の正本を使う。元写真は `<magazineDir>/_cover-photo.png`（Git 管理外・Drive vault の `note-magazine-cover-photo`）で、作り直すと別の画像になるので原本として保存する。手元に無ければ Drive vault から読み、どちらにも無ければ生成を失敗させる。設定を `develop` へ入れると、次の note 同期で live のカバーが差し替わる。設計は [画像運用設計](../../../docs/operations/画像運用設計.md)。

## 全件生成と差し替えの境界

`manifest.json`に対象・生成・失敗件数、ポーズ別件数、選択理由、人物の配置枠、退役対象、入力・出力のhash、生成前のカバーhash、実描画枠を保存する。0件・生成失敗・出力先重複・未解決のマガジン出力先は成功扱いにしない。途中結果も50件ごとに保存する。

note 上のカバーの登録は2段に分ける（2026-09-29）。**判定**は土曜の Mac 収集の後段（`note-sync-check` 段・`npm run check-note-sync`）が、対象一覧 × 再公開台帳 `.claude/state/note-republish-hashes.json` の `coverHashes`（マガジンは `magazineCovers`）× note の公開 API で「カバー無し・未登録・デザイン版が古い・文言が変わった・note 側で画像が変わった」を数える（読み取りだけ）。**登録**は土曜の Mac 収集の後段（`note-sync` 段・`scripts/note/note-sync-routine.mjs`）が記事単位の同期（`note-update-body --sync`）の中で行う。本文・タグの変更と同じ 1 回の「更新する」にまとめ、カバーだけのために記事を開き直さない。登録後は公開 API で画像 URL を読み直して台帳へ記録し、develop へ push する。マガジンは記事と別の設定画面なので `note-magazine-cover` で 1 誌ずつ登録する。手元の PNG の有無は判定に使わない。**見た目を変えたら `note-cover-tokens.json` の `designVersion`（article／magazine）を上げる**＝その側の全件が次の土曜の収集から再登録される（見た目の変わらないリファクタでは上げない）。ポーズは前後の記事で変わりうるので、文言・色が同じならポーズの差だけでは再登録しない。新規記事は `note-publish` が公開時に最新デザインで生成してから登録する。

登録した版の控えは[アセット置き場](../reference/asset-storage-policy.md)に従い、週次が自動で保存する（記事＝private R2 `note-cover-png`、マガジン＝Drive vault `note-magazine-cover-png`）。POP版の全件確認用一式は `.tmp/note-cover-pop-all/` に生成し、Drive vault の `note-cover-pop-preview` で `制作物/noteカバー/POP版/` へ保存する。生成結果だけをGitへ追加しない。

テスト: `node --test tests/note-character-cover.test.mjs`（通常生成器が旧テンプレを import しない静的ゲートを含む）・`node --test tests/note-cover-live.test.mjs`（要登録の判定）。

## 表示面と文言フィールド

note は同じ画像を表示面ごとに別の範囲で切る（出典: note ヘルプ「登録画像の推奨サイズ一覧」）。`node scripts/note/note-cover-gallery.mjs --crops` は次の6面を実際に切り出して並べる（座標の正本は `scripts/note/note-cover-gallery.mjs`）。

| 面 | 切り出し | 用途 |
|---|---|---|
| full | 1280×670 | 記事見出し |
| square | 中央630×630 | 正方形系 |
| list | 中央1280×454 | マガジン一覧 |
| core | 中央1280×216 | 狭いマガジンヘッダー |
| card | 320×168 | リンクカード |
| related | 中央974×670を160×110 | 人気・関連記事 |

文言は frontmatter `cover:`（`variant: crop-safe-v4` は現行も必須の値で、V5 はこの文言フィールドを読む）に分解して書く。記事は `leadIn`（資格・対象 8〜18字）→ `headline`（主題 4〜8字）→ `hi`＋`hiSuffix`（数字・分類 合計2〜7字）→ `benefit`（読後価値 8〜15字）。マガジンは `config/note-covers.json` の `magazineText` に `qualifier` / `magazineName` / `proof` / `benefit` を書く。`chips` は描画されず、指定すると警告する。価格と自動で同期できない記事本数は画像へ入れない。V5 では人物・資格色・文字を決定論的レンダラーで描く。Codex の POP 見出し画像（上の節）は同じ文言を Codex に描かせ、採用の前に 1 文字ずつ照合する（POP の生成経路は [キャラクターPOP画像方針](../reference/pop-image-policy.md)）。

## ポーズの使い分け

`cover.character`の原稿指定を最優先し、未指定分はタイトルと`coverCopy`の`headline`・`lead`・`proof`から選ぶ（`benefit`は除く）。自動選択は次の順で最初に一致した用途を採用する。

| 内容 | 候補 |
|---|---|
| AI・DX・デジタル活用 | PC作業 |
| 合格体験・合格報告 | バンザイ（一般的な「合格パック」には使わない） |
| もくじ・自己紹介・案内 | 挨拶・笑顔 |
| 精読・暗記・学習法 | 読書・思考・笑顔 |
| 過去問・予想・演習・口頭試験 | 思考・指差し・読書 |
| 上記に当たらないマガジン | グッドサイン・説明・読書・笑顔 |
| 注意点・失敗の振り返り | 指差し・思考 |
| 答案・論文・書き方 | 読書・説明・指差し・思考 |
| その他の知識・要点 | 説明・指差し・読書 |

複数候補があるときは対象キーのhashで選び、同じ資格・記事種別の直前のポーズを候補から外す。単独候補と原稿指定は内容との一致を優先する。全件に割り当ててから`--filter`を適用するため、同じ入力一覧なら絞り込んだ再生成でもポーズが変わらない。入力一覧の追加・並び替えで隣接関係が変われば選択が変わる場合がある。

要修正の驚きポーズと、腰上に切り取れないホワイトボードは自動選択しない。使用可否と切り取りの正本は既存ポーズ台帳に置き、ここへ画像品質の判定を複製しない。
