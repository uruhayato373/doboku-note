---
title: キャラクター素材ポリシー（doboku-note 先生）
---

# キャラクター素材ポリシー（doboku-note 先生）

先生のヘルメット表記はプロフィール、POP表紙、教材案内で共通。生成と採用の条件は[共通制作方針](./pop-image-policy.md)を参照する。

ブランドマスコット **「doboku-note 先生」** の素材ライブラリ運用 SSOT。アイデンティティ（人格・外見・ブランド）の真実源は [CHARACTER-SPEC.md](../../../content/sns/_assets/character/CHARACTER-SPEC.md)、ポーズ素材の機械可読な真実源は [`config/character-poses.json`](../../../config/character-poses.json)。本ドキュメントは「どこに・どう保存し・どう生成/抽出し・どのチャネルでどう使うか」を集約する。

- **アイデンティティ（不変条件）の SoT** → `content/sns/_assets/character/CHARACTER-SPEC.md`（設定書）
- **ポーズ素材の機械可読 SoT** → `config/character-poses.json`（manifest）
- **素材の実体** → `content/sns/_assets/character/*.png`（透過個別）＋ `_source/`（生成原本：グリッド・個別ポーズ）。個別原本は台帳の `file: _source/<pose>.png` から直接参照できる。
- **抽出ツール** → `scripts/content/character-extract.mjs`（`npm run character-extract`）

## SNS 表紙への適用

YouTube・Instagram・X の表紙と動画冒頭は [SNS 投稿画像ポリシー §0](./sns-image-policy.md) に従う。キャラクターを採用する表紙では人物を大きくし、解説中は内容の面積を優先する。2級土木の `diagram-led` は人物を必須にせず、説明に必要な作業場面だけにする。実装済み範囲と制作上の目標を区別する。16:9 通常動画の解説画面は、scene の `visual.character` を指定したときだけ右列に腰上の人物と吹き出しを置き、本文・図はその左に収める（仕様は [動画コンテンツ運用ポリシー §4](./video-content-policy.md)）。

## 1. アイデンティティ（崩してはいけない不変条件）

設定書の要点。生成・採用時に必ず満たす（詳細は CHARACTER-SPEC.md）。

- 40代男性・土木技術者・先生役。知的で信頼感、厳しすぎず親しみやすい。低い男性ボイス（VOICEVOX speaker 13＝青山龍星）に合う大人っぽい顔。
- 白い安全ヘルメット正面に **`doboku-note`**（濃い青文字）。`どぼくらぼ` 等の誤字・読めない文字は **不採用**（設定書 §11）。
- 濃紺の作業服＋白シャツ＋ネイビーのネクタイ＋**黄色/ゴールドの反射ベスト**。色味は青系で統一。
- メガネ・短髪・軽いひげ。セミリアル寄りアニメ調。**かわいすぎ・若すぎ（20代）・写真風リアル・威圧感は NG**（§11）。
- ブランドカラー: main `#0F2742 / #16314f / #1858B5`、sub `#FFFFFF / #7FA3C7 / #FFC53D`（リールレンダラと共通）。

## 2. 素材ライブラリ（保存場所と命名）

```
content/sns/_assets/character/
  CHARACTER-SPEC.md      # アイデンティティ設定書（SoT）
  README.md              # 素材dir 直下の案内
  <pose>.png             # 透過個別ポーズ（全身・正面・背景透過・トリム済み）
  _source/grid-*.png     # 生成元グリッド（参照マスター・抽出元）
  _source/<pose>.png     # 個別生成原本（台帳から直接参照可）
```

- 命名は **ポーズ内容の kebab-case**（`pointing` / `whiteboard` / `congrats` 等）。一覧と分類は manifest が SoT。
- manifest の `verified:false` は **AI生成からの自動推定名**で、実物との一致が未確認のもの。本人確認後に `true` へ。
- 件数・ポーズ一覧は manifest から取得する（過去の初版件数を運用値として複製しない）。

### 画像付きカタログ

管理画面の「コンテンツ → キャラクター素材」（`/gallery/characters`）で、台帳の全ポーズを画像付きで確認する。用途・推奨配置・推奨トリミング・品質確認状態で絞り込み、最大3ポーズを並べて比較できる。透過確認／白／紺の背景切替、PNG保存、素材パスコピーに対応する。カタログは閲覧用で、追加・分類変更は台帳へ反映する。

- `catalog` は分類キーと表示名の真実源。`poses[].composition` に `uses`（用途）、`facing`（顔の向き）、`gestureDirection`（画面に対して示す方向）、`placements`（画像全体の推奨配置）、`crops`（切り取りの目安）、`note`（構図上の注意）、`reviewedAt`（構図を目視した日）を持たせる。
- `verified` は従来の名称・ポーズ照合状態。画像品質は別の `poses[].quality`（`status` / `note` / `reviewedAt`）に記録し、状態の表示名は `catalog.qualities` で管理する（`ready`＝使用可、`needs-fix`＝要修正、`unreviewed`＝未確認）。名称照合済みでも透過抜け等があれば要修正とする。`composition` や `quality` がまだ無い新ポーズも一覧に出して未登録・未確認と表示する。
- `composition.crops` は用途を絞る目安。実際の切り取りは下記 `framing` の確認済み座標を使い、全身・腰上・胸上を画面上で切り替える。左右反転はしない。ホワイトボードは説明面を切らないため全身のみ。
- 別PCで画像が無い場合も登録カードを残し「このPCに素材がありません」と表示する。ローカル画像の有無を `verified` へ書き戻さない。取り寄せは [アセット置き場](./asset-storage-policy.md) に従う。
- 読み取りは `scripts/lib/character-catalog.mjs`。画像を追加し台帳に登録すれば再読み込みで一覧へ反映され、カタログ用の別一覧や静的HTMLは管理しない。

### 全身・腰上・胸上の派生

ポーズごとに `poses[].framing` が原画像の `source`（sha256・width・height）、`reviewedAt`、`variants` を持つ。`full` / `waist` / `bust` の `box` は左・上・幅・高さを0〜1で表した座標。切れた手や小物で意味が失われる形は `box: null` と理由を記録し、無理に全種類を作らない。原画像差し替え後は同寸法でもhash不一致で停止するため、全切り取りを再確認して記録を更新する。

管理画面の「表示する切り取り」で実プレビューを切り替え、「書き出し幅」で人物素材の幅を指定する。原寸を超える指定は警告し、引き伸ばさず原寸に留める。原画像保存と派生PNG保存は別の操作。要修正・未確認素材は確認用プレビューと原画像保存だけを許可し、通常の派生書き出しは拒否する。

```bash
node scripts/build/render-character-frames.mjs --all                              # 全ポーズ・全形の生成検証（保存なし）
node scripts/build/render-character-frames.mjs --pose pointing --frame bust --width 720 --commit
node scripts/build/render-character-frames.mjs --all --commit                      # 使用可能な形をまとめて保存
```

派生PNGと来歴（原本/出力sha256・切り取り座標・実寸）は `.tmp/character-frames/run-*/` の一時生成物。原画像は複製・上書きせず、Gitには設定とコードだけ追加する。成果物の恒久保存が必要な投稿では既存の投稿素材ディレクトリへ採用し、[アセット置き場](./asset-storage-policy.md)に従う。CLIは要求数・生成数・適用不可と理由・失敗を分けて報告し、失敗または生成0件ならexit 1。

投稿レンダラーは `scripts/lib/character-framing.mjs` の `renderCharacterFrame(root, { pose, frame, width })` を使える。管理画面の「投稿用設定をコピー」はこの入力JSONで、媒体別の配置・見出しは含まない。YouTube動画パックの `cover-design.json` はこの素材を使う共通表紙へ接続済み（[SNS画像ポリシー §0.1](./sns-image-policy.md)）。通常動画の解説画面も `render-longform` が `visual.character` の pose を同じ関数で切り出す（`quality: ready` のポーズだけ・幅440px）。Xはドラフトの `cards.json` を指定した番号だけ `gen-x-card` から利用する（[X投稿ポリシー §7](./x-post-policy.md)）。設定のないパック・legacy YouTube・IG・円形アイコンへは自動適用しない。

## 3. 生成 → 抽出ワークフロー（ポーズを足すとき）

AIは「透過」「同一人物9体」を守れないため、**1ポーズ=1画像・無地背景で生成 → ツールで透過**が基本（グリッド一括生成は品質劣化で非推奨）。

1. **生成（ChatGPT 等）**: CHARACTER-SPEC.md §10 のプロンプトを土台に、毎回キャラ参照画像を添付し「完全に同一人物」を明示。1ポーズ=1画像・全身正面・**無地背景（白〜淡色）・文字/影演出なし**で出力。
2. **抽出（透過）**: 生成画像を 1 ディレクトリに集め、
   ```bash
   npm run character-extract -- --in ~/Downloads/poses --montage          # まず透過＆確認モンタージュ
   npm run character-extract -- --in ~/Downloads/poses --names "a,b,c"     # 確認後にポーズ名で本保存
   ```
   白背景を flood-fill で抜き＋トリムして `content/sns/_assets/character/<name>.png` を生成。淡色背景や影が残る場合は `aidesigner remove_image_background`（Pro 無料枠）で AI 切り抜きに切替。
3. **登録**: `config/character-poses.json` の `poses[]` に追記（slug / file / label / category / beats / verified）。実物を確認して `composition` の用途・向き・配置・切り取り・注意・確認日を登録する。名称照合前は `verified:false`、照合後に `true` へ。カタログで背景を変えて見切れ・背景の残り・透過抜けを確認し、画像の採否は別途 `quality` に記録する。制作担当は `ready` の素材を使い、`needs-fix` と `unreviewed` は修正・確認後に採用する。
   派生PNGで使う新ポーズには上記 `framing` も登録し、全身・腰上・胸上を白/紺背景で目視する。未登録でも一覧と原画像保存は残るが、切り取りプレビュー・派生書き出しは使えない。
4. **コミット**: 並行セッション保護のため develop は別 worktree で。`git add` は対象 path のみ明示。

## 4. チャネル別の使い方（設定書 §7 準拠）

| チャネル | 使い所 | 備考 |
|---|---|---|
| サイト | プロフィール画像・記事内吹き出し・アイキャッチ・FAQ | 吹き出しは表情系（smile/thinking/surprised）＋ gesture の explaining |
| **サイト note CTA** | 商品CTAの完成画像、未登録時はヒーロー CTA の円形アバター | 完成画像を選択する商品CTAは `NoteImageCta` を優先し、人物変更は完成画像を再制作する。未登録時のアバターは `npm run character-avatars` で `public/images/character/avatar-{pose}.webp` を派生し、商品台帳の `ctaPose` で選ぶ（[デザインシステム](../design-system/design-system.md)参照） |
| YouTube | チャンネルアイコン・サムネ・解説ナビ・Shorts 立ち絵・冒頭/締め | サムネは指差し系＋文字スペース確保 |
| Instagram | カルーセル・まとめ・過去問解説・暗記ポイント | カルーセルは管理別色テーマと併用 |
| **IG/YT リール** | 角度駆動リールにキャラを合成（登場演出） | beat（hook/point/cta）に応じ pose を選ぶ。角度リールの合成は `scripts/youtube/angle-reel-create.mjs` |
| 音声/VOICEVOX | 先生・講師役のナレーション立ち絵 | speaker 13（低め男性）で統一 |

リール合成では manifest の `beats` を目安に pose を選ぶ（hook=つかみ／point=解説／cta=締め）。pose 選択は manifest 引きの**決定的処理**で足りるため専用エージェントは設けない。

## 5. 管理（SSOT とツールの役割分担）

| 対象 | 真実源 / ツール |
|---|---|
| 人格・外見・ブランド・避けたい表現・ロードマップ | `CHARACTER-SPEC.md`（設定書） |
| ポーズ一覧・分類・beat・file 配線（機械可読） | `config/character-poses.json` |
| **サイト CTA で使うポーズの選定** | 同 manifest の **`siteCta: true`**（ここが唯一の真実源。スクリプトも型もこれに従う） |
| 保存場所・命名・生成/抽出手順・チャネル運用 | 本ドキュメント |
| 透過抽出（追加ポーズ） | `scripts/content/character-extract.mjs`（`npm run character-extract`） |
| 円形アイコン（紺グラデ背景・SNS プロフィール用マスター） | `scripts/build/generate-character-icons.mjs`（`npm run character-icons`）→ `icons/{pose}-{800,400,180}.png` |
| サイト CTA 配信アバター（上記アイコンの派生） | `scripts/build/build-character-avatars.mjs`（`npm run character-avatars`）→ `public/images/character/avatar-{pose}.webp` |
| 上記 3 者の整合ゲート | `scripts/checks/check-character-avatars.mjs`（`npm run check-character-avatars`・`quality:audit` の ci ゲート） |

- 円の意匠（トリミング・紺グラデ）の真実源は `generate-character-icons.mjs` に一本化し、`build-character-avatars.mjs` は**サイズ/形式を落とす派生層**に徹する（意匠の二重管理を避ける）。

### サイト CTA にポーズを追加する手順

`siteCta` を真実源にし、列挙を複製しない。**manifest → 画像 → 型**の順で進める（逆順にすると本番でアバターが 404 になる）。

1. `config/character-poses.json` の該当 pose に `"siteCta": true` を追記（未登録のポーズなら先に生成→`npm run character-extract`→登録）
2. `npm run character-icons {pose}` → `npm run character-avatars`（生成対象は manifest から自動導出。列挙を書き足す必要はない）
3. `src/lib/note-magazines.ts` の `ctaPose` union に `| '{pose}'` を追加（型に literal が要るためここだけ手書き。他所に列挙を増やさない）
4. `npm run check-character-avatars` で manifest ⇔ webp ⇔ union の三者整合を確認 → 生成物と併せて commit

このゲートは `og:image` の 404 を防ぐ `check-ogp-coverage` と同クラスの予防。`type-check` は manifest と実ファイルを見られないため独立ゲートにしている。

- **エージェントは作らない**: pose 選択・抽出はいずれも決定的処理（manifest 引き＋スクリプト）。[[mechanical-task-direct]] に従い、判断不要の処理をエージェントに委ねない。生成（ChatGPT）と切り抜き（magick/aidesigner）が成果物を作り、本 SSOT が配線する。
- 採用品質の主観評価が要るとき（新ポーズが設定書 §11 の NG に触れないか等）のみ、人手 or 既存の画像系 Evaluator を都度使う。

## 6. ロードマップ（設定書 §12）

- 第1段階: プロフィール画像（サイト/YT/IG）・記事内吹き出し用表情素材。
- 第2段階: YT サムネ/IG カルーセルテンプレ・Shorts 立ち絵・**VOICEVOX ナレーション動画素材（角度リール合成）**。
- 第3段階: 資格別衣装差分・スタンプ風素材・教材表紙/案内役。

---

関連: [CHARACTER-SPEC.md](../../../content/sns/_assets/character/CHARACTER-SPEC.md)（設定書）／[sns-image-policy.md](sns-image-policy.md)（SNS 画像）
