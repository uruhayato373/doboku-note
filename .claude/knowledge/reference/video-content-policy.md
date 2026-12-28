---
title: 動画コンテンツ運用ポリシー
---

# 動画コンテンツ運用ポリシー

動画パックを生成・検査・派生・照合するときに、エージェント、スキル、スクリプト、管理画面が共有する作業契約。事業判断と優先順位は [動画コンテンツ運用設計](../../../docs/marketing/05_動画コンテンツ運用設計.md) を参照する。

機械可読の契約（enum・状態遷移・UTM・尺・逐語 window）は `config/video-content.json` が SSOT。checker（`npm run check-video-content`）・fixture（`tests/fixtures/video-content/`）・将来の admin parser はこの config を読む。本書と config がずれたら config 側の `updated` を進めて両方を同一 commit で直す。

## 1. SSOT境界

| 領域 | 置き場 | 内容 |
|---|---|---|
| 制作意図・台本 | `content/sns/video-packs/{exam}/{slug}/` | manifest、script、storyboard、thumbnail spec |
| 派生制作物 | 既存の `content/sns/{instagram,x,youtube}/` | 各チャネルpolicyに従う入力 |
| 公開・照合状態 | コンテンツ台帳 `content/registry/`（YouTube は 2026-10-09 に切り替え済みの正本）。写しの `video-content-status.json` は 2026-10-09 に消した。既存動画パックの読み手・書き手は `scripts/lib/registry-video-state.mjs` の入口（`loadVideoState`・`saveVideoState`）を通す。`revisionOf` 付き改訂行はこの投影の対象外で、専用の改訂投稿入力と台帳で管理し、既存publisherへ渡さない（Instagram のリールの状態は Instagram の台帳（`content/registry/publications/instagram/`）が正本で、`loadVideoState` の派生物の形には `instagramReel` を含めない。[content-registry.md](content-registry.md)） | URL、videoId、status、計測鮮度 |
| 再生成可能バイナリ | Google Drive vault `制作物/動画レンダー/`（`video-render-artifact`。人しか使わない＝サイトも CI も読まない。真実源 [asset-storage-policy.md](asset-storage-policy.md) §1） | mp4、wav、字幕、frame、生成済み画像 |
| 戦略・判断 | `docs/marketing/05_動画コンテンツ運用設計.md` | 優先順位、KPI、段階実装 |
| 動画の型と採否・自社チャンネル | `config/youtube-formats.json`（台帳 `config.youtube-formats`） | 型（単論点・図解・総まとめ・一問一答 等）の status・尺・送り先・根拠・判断カード |
| チャンネルの数値の記録 | `data/youtube/own-videos/{date}.json`（月次・`npm run youtube-own-metrics`・毎月 1 日 JST に `youtube-own-metrics.yml` が回す。止まると `check-youtube-own-freshness` が ops で鳴る）・`data/youtube/analytics/{date}.json`（28日窓・`npm run youtube-analytics`）・`data/youtube/competitors/{date}.json`（四半期・`npm run scout-youtube-competitors`） | 一覧の累計再生・尺、Analytics APIの平均視聴時間・視聴率・流入元・維持率曲線（動画ごとの `retention`・場面への重ね方は §計測、`npm run youtube-retention-summary`）、競合の再生中央値と前回比。Analytics はOAuth検証後にCIを有効化する。サムネイルのインプレッション・CTRはAnalytics APIで取得できないため別の取得元が要る |

制作意図と可変状態を同じJSONに保存しない。公開の状態はコンテンツ台帳（`content/registry/`）が持つ（旧 Shorts の台帳 `youtube-schedule.json` は取り込んで 2026-10-09 に消した）。

企画バンクの一覧は `content/sns/video-packs/README.md`（**生成物**・`npm run build-video-pack-index` で再生成・手編集しない）。運営管理画面の汎用コンテンツブラウザ `/content/content~sns/video-packs` がこれを描画する（Phase 3 の専用ビュー `/content/video` までの暫定管理面）。鮮度は `check-video-content` の R 系検査（R01 欠落／R02 未掲載／R03 孤児行）が守る。manifest だけの「企画のみ」パックは正常な draft であり、script/storyboard の欠落は INFO 扱い（qa_passed 以降で欠けたら FAIL）。

## 2. `video-pack.json` 最小契約

```json
{
  "schemaVersion": 1,
  "packId": "civil-keiken-overview-seven-fields",
  "exam": "civil-construction-1",
  "title": "工事概要7項目で失点しない",
  "audience": "施工経験記述の準備を始めた受検者",
  "pain": "工事概要に何を書けばよいか分からない",
  "promise": "7項目を実工事へ置換する順序が分かる",
  "intent": "howto",
  "sourceRefs": [
    { "type": "site", "path": "content/site/.../article.mdx" }
  ],
  "primaryCta": {
    "kind": "note-magazine",
    "targetId": "...",
    "campaign": "civil-keiken-overview-seven-fields"
  },
  "outputs": {
    "longform": true,
    "shorts": 2,
    "instagramCarousel": true,
    "instagramReel": false,
    "xThread": true,
    "threadsBrief": false
  }
}
```

必須要件:

- `packId` はリポジトリ全体で一意かつ公開後変更しない。ディレクトリ名 `{slug}` と一致させる
- `intent` は `exam-point | howto | diagnosis | roadmap | career` の5値（`career` は 2026-09-01 追加＝キャリア・転職系。試験対策4値と分けて送客判定を濁さない）。`primaryCta.kind` は `note-magazine | coconala-service | site-article | links-hub` の4値。いずれも機械可読SSOTは `config/video-content.json`
- `pain` と `promise` は1つずつ
- `sourceRefs` は実在し、公開可否を機械判定できる
  - `type: site|note|figure` は `path` 必須＋実在必須
  - `type: site` で `published:false` の記事参照は既定で漏洩扱い（意図的なら `allowUnpublished: true` を明示）
  - `type: note` は `access: free|paid` の明示必須（paid は逐語転用ゲートの重点対象）
  - `type: external` は `https` の `url` と `title` 必須（WebFetch で実在確認済みの URL だけ書く）
- `primaryCta` は1つ。生URLよりcatalog IDを優先。`campaign` は `packId` と一致（utm_campaign に使う）
  - catalog 系 kind（note-magazine / coconala-service）は `targetId` がカタログ id に解決できること
  - `site-article` は `targetPath` 実在、`links-hub` は `/links` 固定
  - note 有料教材が主CTAの通常動画は、商品に合う短い名前を使い、概要欄の冒頭に主リンクを置く。「完成答案」を択一教材へ一律に使わない。同資格の公開済みサイト記事が `sourceRefs` にあれば、先頭の該当記事を無料の補助リンクとして案内する。`prepare-youtube-longforms.mts` が公開URLと動画別UTMを生成する。主CTAは増やさない
  - 旧パックの `primaryCta` が無料もくじ・`/links` の場合は動画内の案内先として残し、現行概要欄では同資格の公開中note有料商品への直接リンクを先頭に置く。既存動画の画像・台本を概要欄だけの修正で変えない
  - 予約済み・公開済み・非公開アップロード済み動画の概要欄を直す場合は、文面・承認ハッシュ・YouTube実体の3者を揃える。文面変更後の最終承認は運営者本人が `registry approve` で行う（公開済み動画の行の並べ替えだけは、監査に通れば方針で承認できる。`video-factory.md`「公開済み動画の概要欄を直す」）。旧動画の `legacy-funnel` 計画は新しいハッシュ付き承認を必須とし、API更新は旧/新の文面SHA・public/private状態を照合してから読み戻す。動画パック本体を概要欄だけの変更で編集すると完成動画の制作入力ハッシュが変わるため、出典記事から補助リンクを導く
- `outputs` は希望する派生物であり、公開済み状態を持たない
- `outline`（任意）は台本を書く前の企画段階の章立て。`format`（`config/youtube-formats.json` の型 id）・`minutes`・`titleCandidates`・`chapters[]`（`at`・`title`・`body`）・`free`（動画で出すもの）・`paid`（出さないもの）・`beforeScript`（台本の前に確かめること）を持てる。台本（`script.md`）ができたら正本は台本に移り、`outline` は企画の記録として残す（2026-11-23 追加）
- 実績、合格、売上、統計を扱うときは根拠referenceを追加する

### 2.1 2級土木の通常動画タイトル

`【2級土木】テーマ｜具体的な悩み・学べること` に揃える。通常版の公開題名の正本は `youtube.json` の `longform.title`、改訂版は公開行の `copy` が指す `youtube.revision-<新版名>.json` の `title`。資格名の重複と、タイトル末尾への「総監・元発注者」「改訂版」の一律追加を避ける。経歴・監修者の情報は概要欄・プロフィール・動画冒頭で示し、発注者視点自体が主題の場合だけタイトルに含める。

`video-pack.json` の `title` は制作入力の一部なので、公開題名だけの表記整理では変更しない。`prepare-youtube-longforms.mts --metadata` は制作見出しから題名を作り直すため、メタデータを再生成するときは編集済みの公開題名を引き継ぐ。題名を変えた公開行は承認ハッシュの対象でもあるため、文面以外が変わっていないことを照合し、運営者の変更指示と承認手順に従う。

## 3. 台本契約

`script.md` は少なくとも次を持つ。

1. 5〜15秒で悩みと得られる答えを提示（口頭対策の動画は最初の1文で答える）
2. 視聴者が誤解しやすい前提
3. 3〜5個の説明ブロック
4. 具体例または図解
5. 動画内要約
6. 主CTA 1つ
7. 出典一覧

サイト・noteをそのまま読み上げず、動画向けに順序・例・図解・問いかけを再編集する。有料商品の答え全文、模範答案全文、個人情報、未確認の体験談は含めない。

## 4. ストーリーボード契約

各sceneは `sceneId`、開始/終了、ナレーション、画面要素、sourceRef、captionを持つ。画面要素は既存図版を優先し、新規図版は既存画像ポリシーに従う。

**今後予約する16:9通常動画の標準は「POP表紙＋全本文のシンプルな図解」**。2026-10-26に採用した[技術士第一次試験の表紙・全13場面](../../../content/sns/video-packs/pe-first-stage/pe1-zentaizou/pop-image.json)を意匠の基準にする。表紙は `pop-poster-v3` の大きな主題・資格名・資格色を使い、本文と締めは白〜淡色の背景に大きな比較・手順・因果図を置く。本文を表紙のような広告画面や旧式の箇条書きカードで反復しない。2級土木の本文は従来どおり控えめな緑の図解とし、表紙の人物も主題に応じて省ける。

表紙はどの資格・改訂でも先生のキャラクターの POP にする（`cover-design.json` の `character` 必須。図解だけの表紙は作らない）。2026-10-19 の 2級土木の改訂が図解だけの表紙を例外で通し、1 本公開された（2026-11-11 に揃えた）。`npm run check-youtube-covers` が表紙の設計と、投稿へ進んだ通常動画の表紙の食い違いを CI で止め、`--live` が公開中の表紙を YouTube から取って週次で比べる。投稿済みの表紙の差し替えは `npm run registry -- replace-youtube-cover`（手元で `--stage-r2` → youtube-single-publish の `replace-cover`）。

新規予約・改訂予約の入口は、`storyboard.imageDesign` の `mode=codex-pop`・`scope=all-body`・`layout=diagram-led`・`coverRevision`、`pop-image.json` の全場面記録、`cover-design.json` の `pop-poster-v3` 採用画像が一致しなければ停止する。過去の公開済み動画をこの条件だけで再投稿しない。

例外は2つだけで、本文の画像を作らず表紙だけをPOPにする。一問一答（`quiz.json` を持つ・`layout=quiz`）と、実画面の実演（`layout=screen-demo`・表紙より後ろが `visual.art.type=screen` の場面だけで、末尾に締めの型 recap/checklist/closing だけが続く）。実画面は撮影元のパスと画像の sha を `pop-image.json.screenCaptures` に持ち、欠けや食い違いで停止する（撮り直し: `npm run capture-demo-screens -- --base <URL>`）。画像制作中は原稿と生成履歴を保存し、完成PNGの実体SHA・字幕入り完成映像・全場面シートを見てから承認へ渡す。

- 16:9通常動画: 1920×1080
- 縦型派生: 1080×1920
- 字幕は音声と一致させ、1画面へ長文を詰めない
- 数式・表・細線図版はモバイルで読める簡略版を用意する
- 音声だけで理解不能な箇所と、画面だけで理解不能な箇所を残さない

Shortsのプラットフォーム上限と、doboku-noteが採用する推奨尺を混同しない。推奨尺はフォーマット別policyに置く。

16:9通常動画のレンダラーは `npm run render-longform`（`scripts/build/render-longform.mjs`・純粋ロジックは `scripts/lib/longform-render.mjs`）。scene の視覚要素は additive フィールド `visual: { kind: 'cover'|'points'|'figure'|'compare'|'sheet', heading, items[], src?, flow? }` で持ち（compare・sheet と任意フィールドは下の表）、試験色は exam-palette（note-cover-tokens.json）を解決する。`figure` はリポジトリ内の既存SVG/PNG/WebP/JPEGだけを`src`で参照し、本文の図解を1920×1080へ再利用する。出力は `.tmp/video-render/{packId}/`（PNG・WAV・ASS・render-manifest.json・mp4）で、パックディレクトリと Git にはバイナリを書かない。VOICEVOX/ffmpeg の無い環境は `--skip-tts` で PNG/ASS まで生成し、mp4 は VOICEVOX と ffmpeg/ffprobe を用意した Windows / Mac 等で同コマンドを完走させる。現在、動画生成用の GitHub Actions ワークフローは無い。

本文までCodexのPOP画像で制作するパックは、storyboardの `imageDesign: {mode: "codex-pop", scope: "all-body", revision: "<改訂キー>"}` と、`pop-image.json.activeBodyRevision` を同じキーにする。`revisions[改訂キー].images` に表紙を除く全場面（締めも含む）の `sceneId`・`inputSha256`（`popSceneHash`で語り/コピー/出典を結合）・`generation`（tool=`image_gen`、全文prompt、references、原本output）・採用 `output`（path/sha256/width/height）を残す。原本と採用PNGはDriveのcontent-mediaへ保存し、参照パスはリポジトリ相対とする。

2級土木の説明画面は、2026-10-19の運営者指定により**図解主体・控えめなPOP**とする。白〜薄いグレーを基調に、比較・手順・因果関係を大きく示し、緑の線・矢印と小さな黄色の強調に抑える。装飾の先生キャラクターと「解説：○○」は置かず、人物は説明に必要な作業・相談・記録の場面だけにする。仮例は前後で工種・条件を維持し、機械や施工方法が主題でない場面には不用意な機械図を足さない。生成指示には前後の語りと共通の仮例を渡し、既存図がある場合は実物を確認する。比較のカード間に手順を意味する矢印を足さず、排水方向・対策の構造を正しく示せない図は目的と方法の対応図に戻す。

図解主体の生成画像は `imageDesign.layout` と本文改訂の `layout.mode` を `diagram-led` に揃える。各画像に `normalization: {mode: "full-frame-v1", sourceSha256: "<原本SHA>"}` を残し、`scripts/lib/learning-frame.mjs` の `normalizeLearningFrame` で動画寸法へ合わせる。原本との縦横比差が0.5%を超えれば停止し、画面を縮めて左右・下へ色付き余白を足してはならない。レンダー時は原本SHAと正規化後の実画素を照合する。表紙も同じ `layout` と `approvedImage.normalization` を指定した採用PNGなら、character指定は不要。原寸・幅360pxに加え、完成動画で字幕領域に重要文字・図が入らないことを確認する。

表紙も全面POPへ更新したパックは `imageDesign.coverRevision` と `pop-image.json.activeCoverRevision` を同じ改訂キーにする。表紙改訂の `version`=`pop-poster-v3`・Codex生成記録・採用 `output` を保存し、`cover-design.json` のdesign・採用path/SHAとの一致をB20で検査する。旧表紙へ戻した場合や改訂指定の片側削除は停止する。

`check-video-content` のB20が全場面・生成記録・原稿hash・宣言寸法1920×1080を検査する。CIでは画像実体の検査とは呼ばない。`render-longform` は採用PNGの実体SHA・寸法を検査し、resumeでも指定画像をそのまま使う。欠落時は停止し、従来の文字カードや `visual.art`・CTAへ戻さない。`--skip-png` は不可。render-manifestの各場面には `pngSha256` と本文の `generatedImage` を保存する。機械検査は意匠・生成文字の正しさ・字幕重なりの目視確認を代替しない。


通常動画・パック派生Shortsの標準説明画面は `scripts/lib/video-explanation.mjs` を共用する。通常動画の `visual.art` 指定場面は `scripts/lib/video-editorial-art.mjs` で1920×1080のSVGからPNGへ描画する。構図は `art.type` で指定し、承認済み表紙があれば表紙を優先する。口頭対策の図は `five-management`・`decision`・`learning-loop`・`influence` を使え、後3種は `items` が4件必須。技術士（`pe-*`）は資格テーマの配色・資格名を使う。`art.source` は実在するサイト図解を動画向けに再構成する根拠であり、元SVGの直接埋め込みではない。`--resume` でも `visual.art` のPNGは再生成する。白背景に試験色の見出し・STEPラベル・淡い要点カードを配置し、文字量に応じて文字サイズと行高を配分する。4項目以上の横長画面は複数列にし、字幕領域を空ける。`figure` は元図に基づく短い `flow[]` を指定すると編集可能な縦フローで表示できる。

16:9 の scene は次の任意フィールドを持てる（2026-10-08 追加。指定しない既存パックの画面は、下の改行規則を除いて変わらない）。

| フィールド | 中身 | 使い所 |
|---|---|---|
| `subtitleMarginV` | 1〜1024の整数（1080px画面の下端からの字幕余白）。省略時は既存の56px | 表紙内の制作表記などと字幕が重なる場面だけ上へ移す。本文場面には引き継がない |
| `visual.character` | `{pose, frame?, say?}`。`pose` は `config/character-poses.json` の `quality: ready` だけ、`frame` 既定は `waist`、`say` は吹き出し（12字×2行目安・`\n` で改行） | 右列に先生を立たせ、場面の役割を一言で言わせる |
| `visual.reveal` | 先頭から表示する項目数（points・figure の items）。配置は全項目分で固定 | 1場面を約10秒の段階表示に分ける |
| `visual.focus` | 強調する項目（compare は行）の添字。他は薄く表示。sheet は行の `state: 'focus'` を使う | いま話している項目を示す |
| `kind: 'compare'` | `rows: [{label?, ng, ok?}]`（1〜4行）・`ngLabel`/`okLabel` | 記事の「悪い例／良い例」の表 |
| `kind: 'sheet'` | `rows: [{label, value?, state?, order?}]`（1〜8行）・`sheetTitle`。`state` は `todo/done/focus/ng/ok` | 解答用紙（工事概要など）の記入イメージ |
| `kind: 'quiz'` | 問題と答えの画面。手で書かず `quiz.json` から `npm run build-quiz-pack` で作る（問いは scene の `thinkSec` 秒だけ無音で秒読みを出す） | 一問一答・無料模試 |

一問一答のパック（`quiz.json` を持つもの）は、直すのは `quiz.json` だけで、`storyboard.json` と `script.md` は生成物（`build-quiz-pack --check` が一致を見る）。読みを直すときは画面の文字を変えず `speech` に読み上げ用の表記を書く。画像を作るのは表紙だけで、量産工程は本文の画像を求めない。

compare の本文は 36px 未満にしない（収まらなければ例外で止める。下限は sheet の記入欄・ラベル 24px、compare のラベル 26px、吹き出し 30px）。スマホで読めないので、下限近くまで縮むときは文字を縮めず場面を分ける。改行は全場面で、「、」「：」「・」「〜」「／」「→」と全角空白の後ろ、「（」「「」の前を優先し、無ければ語の切れ目で行う（英数字の並び「1,500m3」は分けない）。行頭に句読点と「・」を置かない（2026-10-08 に全場面へ広げた。それまでの character・compare・sheet 以外は文字数での改行で「リ/スク」「1,500m/3」が出ていた）。語の切れ目ではどの文字サイズでも収まらない狭い枠だけ、文字数での改行に戻す（描画できていた画面を止めない）。文字の小さい既存SVGは `figure` で縮小表示せず `flow[]` で組み直す。

全場面の意匠確認は `node scripts/youtube/video-scene-sheet.mjs <packId>`（先に `render-longform`）で行う。render-manifest の採用PNGだけを順に並べ、表紙を含む場面数 `N/N` と各画像SHAが一致しないと停止する。確認時はコマンドが返したパス、または台帳の `scene-sheet` 素材が指すSHA付きファイルを開く。同じpreviewフォルダに残る古い `scene-sheet-13.jpg` 等をファイル名だけで選ばない。1枚目と残り全場面の意匠を確認し、10秒間隔のコンタクトシートは画面遷移用に使う。`npm run media -- preview --pub <公開ID> --commit` は全場面シートも `scene-sheet` 素材として台帳とローカル素材へ登録し、続く `npm run media -- sync --work <資格>/<作品> --commit` でDriveへ保存する。

公開前の画面確認は `npm run video-preview-sheet -- --pack-dir <パック>`（先に `render-longform --skip-tts`。台帳の公開 ID から回すときは `npm run media -- preview --pub`）で行う。数値（冒頭の表紙の秒数・直前と同じ画面・20秒以上同じ画面が続く箇所）は `render-manifest.json` と PNG だけで出るので動画も ffmpeg も要らず、ffmpeg が無いと無音プレビューとコンタクトシートは作れず exit 2（検査不成立）になる。閾値は `config/video-content.json` の `visualCheck`。手で回すときは、先に全場面シートの `N/N` と1枚目の表紙・残り全画像を確認する。続いて `--skip-tts` の PNG と字幕から設計尺どおりの無音プレビューを作り、10秒ごとに1枚切り出したコンタクトシートで画面遷移を確認する（下のコマンド。`<dir>` は `.tmp/video-render/{packId}`。設計尺は台本の長さからの見積もりで、音声付きの実尺とは異なる。Mac の Homebrew 版 ffmpeg は libass を持たず `ass` フィルタが無いので、`/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg` を使う）。見るのは、冒頭10秒以内に表紙から本題へ移るか、同じ画面が20秒以上続かないか、文字のはみ出し・語の途中での改行・吹き出しと人物の重なりがないか。試作の比較（10秒ごとの比較で直前と同じ画面だった回数は、旧形式40回中32回、図解版19回中2回）と競合の画面分析は [06c](../../../docs/marketing/06c_YouTube競合動画の画面分析_2026-10.md)。

```bash
node -e 'const d=process.argv[1],m=require(`./${d}/render-manifest.json`),L=m.scenes.map(s=>`file img/${s.png}\nduration ${s.designSec}`);L.push(`file img/${m.scenes.at(-1).png}`);console.log(L.join("\n"))' <dir> > <dir>/preview.txt
ffmpeg -f concat -safe 0 -i <dir>/preview.txt -vf "fps=10,ass=<dir>/subtitles.ass:fontsdir=scripts/assets/fonts,format=yuv420p" <dir>/preview.mp4
ffmpeg -i <dir>/preview.mp4 -vf "fps=1/10,scale=480:-1,tile=4x6" -frames:v 1 <dir>/preview-10s.jpg
```

通常動画の音声は読み辞書を適用し、字幕は元の漢字表記を保持する。字幕の区切りは通常動画・Shorts・Reels とも `scripts/lib/video-subtitles.mjs` の `subtitleChunks` で、語の途中と句読点の前で切らず、「。」「、」の直後を優先する（2026-10-08）。`--resume` は `tts-inputs.json` の入力・話者・音声ハッシュの一致を要求し、古い読みの音声を再利用しない。`--resume --refresh-png` は音声の一致判定を保ったまま本文PNGを再生成する。

通常動画と動画パック派生Shortsの合成では、静止画を各場面の音声実尺で切って連結し、字幕込みで1回のエンコードを行う。Shortsの字幕は下端から420px上へ配置し、採用カバーのロゴと重ねない。

完成したバイナリは `video-render-artifact` group として Google Drive vault `制作物/動画レンダー/` へ退避する。未公開動画をpublicバケットへ置かず、private R2も恒久保管先にしない。GitHub ActionsのYouTube API資格情報を使う予約投入時は `youtube-longform:stage` で対象mp4とサムネイルを、採用サムネ更新時は `node scripts/youtube/stage-youtube-covers.mjs --commit` で確認済みPNGをprivate R2へ一時配置できる。前者は予約状態・videoId・publishAtの実査後、後者は更新結果の照合と記録取得後に、それぞれのコマンドの `--delete --commit` で転送用キーを削除する。既定dry-runで対象を確認してから同期し、実体・台帳・Driveの一致を確認できたものだけを台帳へ記録する。復元は同じgroupを指定する。

```bash
npm run drive-vault-sync -- --group video-render-artifact
npm run drive-vault-sync -- --group video-render-artifact --commit
npm run drive-vault-sync -- --pull --group video-render-artifact --commit
npm run youtube-renders:prune -- --cloud                         # dry-run
npm run youtube-renders:prune -- --cloud --commit                # Drive一致＋公開済み派生物だけ削除
npm run youtube-renders:prune -- --drive                         # Drive の重複の dry-run
npm run youtube-renders:prune -- --drive --commit                # 公開済みの重複を Drive のゴミ箱へ
```

YouTube の stage スクリプトはローカル実体が無くても、`video-render-artifact` 台帳の sha256 と一致する
動画・サムネイルを使用直前に Drive から自動復元する。`youtube-renders:prune` は通常動画が
`scheduled` / `published` のパックと再生成可能な派生物だけを削除し、QA 待ち・`rendered` の通常動画と
サムネイルは作業セットとして保持する。台帳外・クラウド未到達・ローカル hash 不一致は削除せず停止する。
安全ゲートは `tests/video-cache-prune.test.mjs` で機械検証する。

`--drive` は、描画一式（`制作物/動画レンダー/`）と採用素材（`制作物/コンテンツ/`）の両方にある同じ中身を、公開後に描画側だけゴミ箱へ入れる。

- **対象**: 通常動画の公開行が全部 `published` か `stopped` で、`published` が 1 本以上ある作品。`shorts/<key>/` はその Shorts の公開行も同じ条件にする（停止・下書きの Shorts は `stage-youtube-shorts-r2` がこのパスを読む）。`content/` の文書が名指しするパスは残す。
- **照合**: 消す側と残す側を、クラウドの sha256・md5・容量で確かめる。1 件でも合わなければ何も動かさず exit 1。
- **後始末**: ゴミ箱で同じファイル ID を確かめたものだけ `drive-manifest.json` から外し、`.claude/state/assets/drive-trash.json` に残す。この 2 ファイルを同じ commit で develop へ入れる。入るまでは毎日の自動保存が「クラウドに無い」と知らせる。
- **戻し方**: 30 日以内に Drive のゴミ箱から戻し（記録の `driveFileId`）、`drive-trash.json` の行を外して、`drive-manifest.json` の行を消した commit から戻す。
- **手元の写し**: 自動保存は `drive-trash.json` を読み、同じ中身を上げ直さない。手元は `--cloud --commit` が、残した側を照合してから消す。
- **いつ回すか**: 新しい定期実行は作らず、今は手で回す。目安は週次レビューのとき。最新の develop で `--drive` の dry-run を見て、件数があれば `--commit` する。毎日の `scripts/scheduled/disk-hygiene.sh` へ載せるなら `drive-vault-backup` の後に置く。その前に、`drive-vault-backup` の台帳の push を、行の削除と `drive-trash.json` も運べるように広げる（今は足した行と変えた行だけを運ぶ）。

### 総まとめ（聞き流し）パック

承認済みパックを束ねた20〜60分の通常動画（型は `config/youtube-formats.json` の `compilation`）。正本はパックの `compilation.json`（章立て `parts[].chapters[]`、冒頭 `opening`・後半の前置き `parts[].intro`・締め `closing` の語り）で、元パックの場面は写さない。`npm run build-video-compilation -- --pack-dir <パック>` が、同じ試験の元パックから表紙と締め（`dropSceneIds`）を外した場面を読み、章の区切り画面（第N章）を挟んだ `storyboard.json` を生成する（`--check` は一致の確認だけ）。場面別の画面指定は `compilation.json.visuals[組み立て後のsceneId]` に保存する。指定値を `scene.visual` にコピーし、語り・字幕・時間は変更しない。不明なsceneIdはエラーになる。

- つなぐ元の承認済みパックが無い分野は、`compilation.json` を置かずに台本から新しく書く。`video-pack.json` の `outline.format` を `compilation` にすると、尺の範囲（20〜60分）・音量・概要欄のチャプターが総まとめの扱いになる（`isCompilationPack`）。章の頭は sceneId `cNN-title`・caption `第N章 題` の場面にする（チャプターはここから作る）。表紙と本文の画像・QA・承認は通常動画と同じ
- 元パックは通常動画をユーザーが承認したもの（state の `longform.approvedBy: 'user'`）だけ
- 場面は `c{NN}-{元の sceneId}` と `from: {packId, sceneId}` を持ち、ラベル（押さえるポイント・まとめ）は元の sceneId で決まる
- 設計尺は語りの字数を1秒5.77字（2026-09-09 版の実尺）で割った見積もりで、無音プレビューが実尺に近い。描画は `render-longform` のまま、音声は今の読み辞書で読み直す（Drive の元パックの wav は版がずれていることがある）
- `check-video-content` は再生成し忘れ（K02）と、未承認・組み立て不能（K01）を止め、総尺は `durationSeconds.compilation` で見る
- 長い動画のコンタクトシートは `-frames:v 1` を外し、出力名を `preview-10s-%02d.jpg` にして複数枚に出す
- 表紙と締め画像は `npm run brand-video-pack -- --pack-dir <パック> --commit` で描き、公開 ID と中身の sha で引ける置き場（`.tmp/media/{exam}/{packId}/youtube.{longform|short.{key}}/{cover|cta}.{sha8}.png`）へ書く。画像は git に入れず Drive（group content-media）へ置き、`--verify --deep --cloud --commit` で Drive のファイル ID を記録する（`check-youtube-cover-handoff`）。2026-09-09 の一括適用の日付フォルダ・連番名（`youtube-covers-a-rollout-20260909/243.png`）は、2026-10-09 に `npm run media -- adopt-video-brand` で同じ画素のまま ID の置き場へ移した（DN-0607）
- 合成時に音量を -16 LUFS へそろえる（移動中の聞き流し用途。単体の通常動画は従来どおり）。章ごとの前置きは `chapters[].intro`、後半の頭は `parts[].intro`
- 概要欄は、リンクをチャプターより前に置く（チャプターが長くリンクが折りたたみの下に隠れるため）。チャプターは 0:00 始まり・各10秒以上（YouTube の表示条件）

### 人物付き表紙（パック単位で採用）

`cover-design.json` の契約は [SNS画像ポリシー §0.1](./sns-image-policy.md)。通常動画レンダラーは `covers.longform` を先頭sceneへ使う。`--resume` でも先頭PNGは再生成し、`--skip-png` は設定のあるパックで拒否する。Shortsレンダラーは `covers[Shortのkey]` を冒頭へ使い、同じPNGから投稿サムネイルを作る。設定がある場合は旧動画のhash一致だけでは再生成を省略しない。設定のないパックは従来意匠を維持する。

全レンダラーでschemaVersion・見出し行数/文字数・正規の試験キーを検査し、動画レンダラーではパックの試験との一致も要求する。単一サムネ更新の結果はstateの対象派生物の `thumbnailUpdate` に記録する（送信画像SHA・保存確認・実画像の確認面・動画本体の変更有無）。一括更新の詳細結果・前後情報・旧画像は暗号化receiptsを正本とし、公開可能な確認結果を必要に応じ既存stateへ反映する。`.claude/state/youtube-thumbnail-designs.json` は画像チェック台帳であり、外部更新完了を示さない。`cdn-matched` は配信画像の画素一致、`accepted-cdn-pending` はAPI受理後の確認待ち。いずれも公開フィード確認とは別である。`youtube.json` の元レンダーのmedia/thumbnail hashとは分離し、Studio/CDN確認を公開フィード確認へ読み替えない。一括手順は [SNS画像ポリシー §0.1](./sns-image-policy.md)。

ショートの完成動画は `npm run shorts-factory` が作る（[工程](./video-factory.md)）。定型カードの本番描画は止めた（2026-11-06）。公開済みサムネだけの更新は `youtube-covers` を使い、動画まで更新したとは記録しない。通常動画の `--skip-tts` も完成動画ではなくPNG/字幕設計の確認用。

採用した締め画像はパックの `cta-design.json`（schemaVersion 1）で指定する。`longform` / `shorts` はそれぞれ `{path, sha256}` を持ち、1920×1080 / 1080×1920 のPNGを全画面で使う。画像の復元・hash・寸法の検査は表紙と共通で、不一致時は停止する。通常動画ではsceneId `cta` を置換し、`--resume` でも反映、`--skip-png` は拒否する。Shorts側には画像に対応する `narration` も必須で、通常動画の `render-manifest.json` に記録した `speaker` と同じ話者で合成し、字幕もこの文面に揃える。音声キャッシュは入力・話者・WAV hashで照合する。`--preview-only` はCTA画像までを検査し、音声は生成しない。設定のない形式は従来のCTAを使う。

### 完成MP4の入力照合

`render-longform`は現行の台本・画像採用指定、場面ごとの音声入力とWAV/PNG、字幕、MP4のhashをrender-manifestへ保存する。生成中に入力が変われば停止する。`media promote`は完成動画を取り込む前に現行入力と全場面を検査し、旧字幕を保持した画像だけの更新を音声付き完成品として扱わない。`media verify-render --work <資格>/<作品>`は同じ検査を単独実行する。検査はTTS入力と出力の対応を示し、音声認識や人の試聴を代替しない。素材の`provenance.specSha256`へ制作時のstoryboard hashを保存し、後日の変更を台帳検査R12で検出する。

## 5. 状態モデル

共通statusは次の順序を基本とする。

```text
draft → qa_blocked | qa_passed → approved → rendered → scheduled → published
                                                      ↘ failed
published → measured → refresh_due | stopped
```

- `approved` はユーザーまたは明示された承認者だけが設定できる
- 外部公開成功と台帳書戻し失敗を区別する
- `published` は公開URLまたはvideoIdの実体照合が必要
- snapshot未取得を0件として扱わない
- 派生物ごとに状態を持ち、pack全体を一括publishedにしない

## 6. エージェント責務

### `video-script-writer`（Generator）

- sourceRefsを読んで、悩み・promise・台本・storyboard・派生briefを生成
- `exam` パラメータで多資格対応し、資格別agentを作らない
- URL・数値・制度を推測しない
- 既存動画パックとの重複候補を報告する
- ファイル作成後に機械チェックを実行する
- 補助のスクリプトと中間ファイルは `.tmp/video-script/<packId>/` に置き、パックのフォルダに残さない（M11 で止まる）
- 自分の成果物を合格判定しない

### `video-content-qa`（Evaluator）

- 6軸ルーブリックとBLOCK gateで評価
- sourceRefsと主張を突合し、出典なしの断定をBLOCK
- 動画としての順序・図版・字幕・CTAを意味評価
- 修正案は出すがファイルを編集しない
- 公開・投稿・status変更をしない

### 既存エージェント

- `yt-shorts-title-writer`: Short固有タイトルだけ
- `yt-shorts-publisher-qa`: Shortのmp4/meta/UTM/配信適合だけ
- 旧Instagram過去問パックのReels用Generator/Evaluator（2026-11-01退役）: 新規ReelsのGenerator/Evaluatorは現行素材スキーマが決まってから定義する
- `x-post-writer` / `x-post-qa`: 派生後のX固有物だけ

## 7. オーケストレータ責務

`/video-content` は次だけを行う。

1. 入力と既存packを特定
2. Generatorを1回呼ぶ
3. 機械ゲートを通す
4. Evaluatorを独立に呼ぶ
5. BLOCK時はGeneratorへ指摘だけを返す
6. PASS後は `registry -- import-video-pack` で台帳へ載せ、年間計画の行に `publicationId` を結び、`video-factory -- record-qa --file <採点 JSON>` で QA を原稿の digest つきで記録し、`cover-design.json` を足して `video-factory -- status` に従う（承認は自動補完しない）

レンダリング、R2 upload、外部投稿、公開状態照合は既存CLI/workflowへ委ねる。承認を自動補完しない。

## 8. `check-video-content` 契約

実装は `scripts/checks/check-video-content.mjs`（ライブラリ `scripts/lib/video-content-check.mjs`）。exit 契約:

- `0` 合格（packs root 不在＝Phase 1 未着手は「未着手」と明示して exit 0。緑と 0 件検査を混同しないよう、常に検査対象数と実検査数を出力する）
- `1` 違反あり
- `2` 検査不成立（root はあるのにパック 0 件、または `--strict` で root 不在）

manifest parse失敗、sourceRefs未解決、status parse失敗はFAIL（PASSにしない）。checker 自体の健全性は `tests/video-content-check.test.mjs` が fixture（`tests/fixtures/video-content/`）で担保し、`npm test`（quality-audit ci:true）で回る。quality-audit にも `video-content`（ci・2026-11-10 に復帰）として登録済み。パックに置いてよいファイル以外は M11 で止める。

最低検査:

- schema version、必須フィールド、enum、packId重複
- script/storyboard/thumbnail参照
- sourceRef実在、非公開コンテンツの漏洩フラグ
- CTA target解決、UTM source/medium/campaign/content
- scene時間の連続性、総尺、caption長
- 逐語一致・定型水増し・同一scene反復
- mp4/wavのGit混入
- statusの孤児、videoId重複、公開URL不整合、鮮度
- ShortのrelatedVideoIdと通常動画公開状態
- 総まとめ（compilation.json）: storyboard.json が元パックからの再組み立てと一致し、元パックはユーザー承認済み

完成動画の機械検査はffprobe等で、解像度、尺、音声stream、無音、黒画面、末尾切れ、字幕範囲を確認する。

## 9. 公開ゲート

外部公開には次がすべて必要。

- 機械チェックPASS
- `video-content-qa` のBLOCK 0、平均2.0以上
- 資格固有の事実監査が必要な場合は専門Evaluator PASS
- primary CTAが1つで、リンクとUTMが解決
- Shortの場合はrelatedVideoIdを設定可能
- 公開対象、日時、アカウントを表示してユーザー承認
- 投稿後に実URL・videoId・関連動画・CTAを再照合

## 10. 管理画面契約

管理画面はmanifest、runtime state、CI snapshotをjoinして表示するだけとする。

実装状況（2026-08-28）: Phase 3 の画面は稼働。

| 画面 | 見るもの |
|---|---|
| `/content/video` | 企画ボード（資格・段階フィルタ・QA 点・台本/構成の有無・主 CTA） |
| `/content/lifecycle` | 全チャネル共通ステージ横断（企画→下書き→公開） |
| `/metrics/video` | 動画成果（派生物の公開状態 × YouTube視聴・流入元 × GA4送客。動画IDと`utm_campaign = packId`で結合） |
| `/sns` の「動画パック 派生物」節 | SNS 投稿状況との join |

行の組み立ては `scripts/lib/video-content-check.mjs` の `loadPackSummaries`、状態の共通ステージ写像は `scripts/lib/content-lifecycle.mjs`（[content-lifecycle.md](./content-lifecycle.md)）が唯一の実装で、CLI・admin が同じものを使う。

**計測は CI 供給が正**（会社 PC からライブ API を叩かない）。`fetch-metrics.yml` が `ga4.campaign` を週次で供給する。YouTube Analytics は GitHub Actions secret `YOUTUBE_ANALYTICS_ENABLED=true` または手動の `youtube_analytics_probe` で取得し、`check-youtube-analytics` が台帳・対象数・期間・鮮度を照合する。定期実行は main のワークフロー定義を使うため、コードを main へ反映してから有効になる。`/metrics/video` は両 snapshot を読むだけ。週次レビューは下書きの「YouTube の成績と判断」節（`scripts/lib/youtube-week-results.mjs`）で前の窓と比べ、続ける・直す・やめるを残す（書き忘れは `check-weekly-review` が未完にする）。**維持率曲線**（DN-1063）は `youtube-analytics` が動画ごとに `elapsedVideoTimeRatio` 別の `audienceWatchRatio`・`relativeRetentionPerformance` を `retention` に記録し（API が拒んだ動画は `error` と理由で残す）、`check-youtube-analytics` が対象数と取得数（取得・行なし・失敗）を出す。`npm run youtube-retention-summary` が曲線を storyboard の場面の秒数（最後の場面の `end` を動画の長さとする）に重ね、場面ごとの離脱を型ごとに出す。視聴 50 回（`RETENTION_MIN_VIEWS`）未満・Shorts・取り始める前の記録は「判断できない」で平均に混ぜない。`video-script-writer` は着手前に、`video-content-qa` は軸 3 の採点前にこの出力を読む。**スナップショット未取得・品質ゲート不成立は 0 件として扱わず「未取得」と表示する**。GA4の配線は `tests/video-outcomes-wiring.test.mjs`、YouTubeの型と品質ゲートは `tests/youtube-analytics.test.mjs` が固定する。

**旧 Shorts（台帳の kind `legacy-short`・旧台帳 `youtube-schedule.json` は 2026-10-09 に消した）は動画パックと別系統**。IG 過去問パック由来のlegacy 200本（13 uploaded・187 retired）で、再開しない。DN-0110の承認済み112パックから派生する224本は各 `youtube.json.shorts[]` が計画、コンテンツ台帳（`content/registry/`）が実行状態の正本（`loadVideoState` の `derivatives.shorts[]` は台帳から作る形）。`prepare → render → private R2 stage → API private upload → Studioで関連動画設定 → API予約` の順で進め、画面でも2系統を混ぜない。

APIへ非公開アップロード済みで関連動画設定待ちのShortsは `uploaded_private` とする。各Shortのアップロード成功直後に状態を書き、同一パックの2本目が日次上限で失敗しても1本目の`videoId`を失わない。

### 既存動画の新版への移行

改訂版を別作品IDで作っても、新規動画として旧版と並行投入しない。`check-content-registry` の R11 と、R2 stage/API投入前の `finalApprovalGate` が同資格・同アカウントの通常動画の台本を比較する。両台本の80%以上・5場面以上・200字以上が一致すれば停止する。作品名・タイトル・外部IDが違っても検出し、共通の短い挨拶や大半が別内容の総集編は対象にしない。旧版を残すか削除するかは制作計画で決め、移行の実体確認後に旧公開行を `npm run registry -- stop --pub <旧公開ID> --reason superseded` で停止する。履歴行と共用素材は消さない。停止済みの旧版は通常投入の関門も通らない。

動画ファイルは同じYouTube URLのまま差し替えられない。再アップロードと旧版削除をユーザーが承認した場合も、新版の処理完了・再生・サムネ・公開範囲/予約日時・Shortsの関連動画を確認してから旧版を削除する。旧URLの視聴数やコメントは新版に移らない。

`scripts/youtube/prepare-youtube-migration.mjs` は完全なチャンネル一覧と検証済みレンダーから移行計画を作る。`--inventory` / `--progress` / `--verification` にローカルJSONを渡し、既定は計画生成のみ、`--commit` はSHA-256付きの動画・サムネ・計画をprivate R2へ一時転送する。公開リポジトリへ非公開動画IDや旧新対応表を追加しない。恒久的な生成物保管先は引き続きDrive。

生成物の容量が大きいため、転送時は動画を1本ずつ読み、全本のバイナリをメモリに保持しない。Driveとprivate R2の両方で実体をハッシュ照合した完成動画は、手元のキャッシュを整理できる。ローカルmp4がない場合、この計画処理は既知のハッシュに対応するprivate R2実体を読み、ハッシュとffprobeを再検査する（R2の認証情報が必要）。未転送・未検証の完成動画や採用原本を容量対策だけで消さない。再生成可能なWAV・場面PNGは完成mp4の保存検証後に整理できる。

**2026-10-25 に SNS の保留に合わせて CI から外した（再開するときに作り直す。以下は外す前の仕組み）。** 手動workflow `sync-yt-descriptions.yml` の `migration-upload` は計画のハッシュ・チャンネル・旧動画のメタデータ・送信動画のハッシュを照合する。既定dry-run、`commit=true` で通知なしの非公開アップロードだけを行う。既存タイトルとの一致で旧版を再利用しない。private R2へアップロード意図を先に保存し、応答を失った場合は再投稿せず記録と専用タグを照合する。処理完了は動画の尺・縦横寸法・音声ストリームまで実査する。このoperationに公開設定変更・サムネ更新・旧版削除は含まれない。サムネの日次制限中も非公開アップロードの結果を保持し、制限解除後の残工程へ引き継ぐ。

同じ旧動画を別版へ移行する場合は、計画の任意欄 `receiptScope` に3〜80文字のslugを指定する。実行とreportが使うreceiptだけを `<base>/revisions/<scope>/receipts/` に分け、旧履歴を保持する。省略時は従来の `<base>/receipts/` を使う。media・plans・controlの保存先は共通のまま。

残工程も同じworkflowでphaseを指定する。`migration-audit` は旧版の字幕・再生リスト所属と新版の処理完了を取得し、`commit=true` の場合だけprivate台帳へ記録する（YouTubeへの書き込みなし）。`migration-thumbnail` は再試行可能日時を守り、設定後のCDN画像を比較する。受理済みで表示待ちの場合は再送しない。明示的な上限拒否は24時間の待機後に再試行できる状態として記録し、通信断などで結果不明の場合は再送せず照合する。

`migration-activate` はサムネ実表示・再生・再生リスト/手動字幕・Shorts自身の関連動画の状態が台帳にそろったものだけ、旧版の公開範囲と未来の予約日時へ切り替え、APIで読み直す。確認記録は自動で「確認済み」にせず実査後にprivate台帳へ残す。通常動画を公開した後、その動画を指すShortsや管理台帳の参照を新版へ更新する。`migration-delete` は依存リンクの更新完了を前提に、CIが削除直前の実査を実行する。新版の処理完了・公開範囲/予約・メタデータ・サムネ実表示を読み直し、旧版が含まれる再生リストに新版があることと手動字幕の保存を確認する。旧新IDとリンク確認記録のhashを持つ実査結果をprivate台帳へ保存・読み直し、削除意図を記録してから旧版だけを削除し、APIで不存在を確認する。実査から1時間以内かはCI自身が検査し、人に日時の書き直しを求めない。削除応答を失っても新たな対象を推測しない。移行中は旧IDを参照する日次投入を停止し、次節のprivate台帳キューへ切り替える。

### 定期予約・公開CI（2026-09-10）

`post-youtube-scheduled.yml`（毎日20:17 JST）は **2026-10-24 に廃止した（運営者の決定・DN-0817。CI からの YouTube 投入は止まっている）**。再開するときは、新しい workflow を `config/automations.json` の台帳に載せて作る。以下は廃止前の設計の記録で、固定した検証済みコードの `node scripts/youtube/youtube-delivery.mjs` を実行するものだった。これはAPIへ予約を投入する時刻であり、視聴者への公開は既存カレンダーの `publishAt` にYouTube側が実行する。手動実行は `apply=false` が既定。`apply=true` は同じprivate台帳から続行する。旧 `publish-video-batch.cjs` のタイトル検索による日次投入には戻さず、置換対象IDを固定したキューへ切り替える。停止はActionsのDisable workflowで行う。コードや設定を更新するときは検査を通したコミットをpushし、workflowのcheckout refも更新する。

対象・日次上限は `config/youtube-delivery.json`。初期対象はA案への置換を承認した既存344本で、legacyのretired 187本や未承認の新規企画は追加しない。現行プラン外の新規動画は自動追加しない。今回の設定を将来の無制限な新規公開承認として流用しない。

処理は処理完了監査→サムネ→公開範囲/予約復元→旧版削除→未予約Shortsの予約→残りの非公開アップロード。Pacific日付ごとの上限をAPI呼出し前に保存するため、手動で同日に再実行しても枠をリセットしない。APIの日次上限は次のPacific午前0時、チャンネルのアップロード/サムネ日次制限は24時間待つ。制限は待機として扱い、認証・データ不一致・応答不明は停止する。1回の予算消化で未処理が残っても次回へ持ち越す。

実行状態はprivate R2の `youtube-migration/bridge-notebook-a-20260909/delivery-state.json` と `receipts/`、生エラーは同prefixの `delivery-error.json`。公開Git・Actionsログ・ジョブサマリーへは件数と固定の待機理由だけを出し、未公開動画IDを含めない。手動移行workflowと同じconcurrency groupで直列化する。

再生確認、Shorts関連動画、依存リンク更新は、証拠がない間は待機理由として残す。CIはこれらの確認済みフラグを自作しない。削除前のAPI・サムネ実査は毎回CIが実行して証拠を保存するため、手書きの削除監査記録は不要。手動字幕がある対象は `captionVerification.tracks[]` の `oldId/newId/contentMatched/newLastUpdated` と実トラックを照合し、旧字幕の更新や未保存があれば停止する。旧版削除済みの未予約Shortsは、関連先IDの確認記録と公開/限定公開の実体を確認し、各 `youtube.json` の未来の日時へ予約する。過ぎた枠を一斉公開に読み替えず `expired-publication-slot` として停止する。移行中の公開Git台帳には旧IDが残るため、private台帳との参照更新を済ませるまでは依存リンク確認を完了扱いにしない。

日次キューに入らない承認済み通常動画は、手動の `youtube-single-publish.yml` で公開IDと確認済みdigestを固定して投入する（[content-registry.md](content-registry.md)「初回の YouTube 通常動画を個別予約する」）。初回は `publish-youtube`、改訂版公開IDは `publish-youtube-revision` へ振り分ける。廃止前の `pack_publish=<packId>:<longform|thumbnail>[:PUBLISH]` と同名タイトル検索は使わない。改訂版CLIの個別実行手順は同文書「公開済み素材と未反映の改訂版」。

旧形式の10素材（YouTube実体は重複1本を含む11本）は `content/sns/youtube/legacy-refresh.json` と `scripts/youtube/refresh-legacy-youtube.mjs` で再生成する（`--only <key>` で部分再生成）。過去問8素材はハッシュ照合した原本の設問・解答・音声を保ち、表紙とCTAを差し替える。キーワード2素材は既存サイト記事に基づく編集可能なスライド原稿から再描画する。出力は `.tmp/video-render/legacy-brand-a/`、画像確認前の状態は `rendered` であり公開可能とは扱わない。確認後の移行計画は `legacy-metadata.json` の既存タイトル・現内容に即した概要欄・正規URL/UTMを取り込む。

撤去完了の検査は `node scripts/checks/check-youtube-delivery.mjs --require-deleted`。private R2の固定planと最新delivery-stateを照合し、全対象の削除済み記録がそろえばexit 0、残件はexit 1、ゼロ件・plan不一致・dry-run・削除数欠測・36時間超の古い記録・認証不可はexit 2とする。オフラインでは `--state <private-state.json> --plan <private-plan.json>` を渡せる。Gitの集計スナップショットだけから全件撤去とは判定しない。

**現行の読取監査**は `.github/workflows/youtube-funnel-audit.yml` が（SNS 保留中の 2026-11-01 から定期実行を止め手動のみ。再開時は schedule `20 23 * * *`＝毎日08:20 JST を戻す）`develop` の現行通常動画を対象として実行する。`npm run check-youtube-funnels` が公開中のnote商品・動画別UTM・同資格の関連無料記事を検査し、`youtube-audit-live-funnels.mjs` がYouTube APIで概要欄全文・自社リンク・公開範囲と予定を読み戻す。旧動画も差分はFAILとし、失敗は `automation-failure` Issue（channel `youtube-funnel`）へ通知、復旧時に閉じる。手動再実行は `youtube-single-publish.yml` の `mode=audit-funnel`。予約から公開済みへの台帳更新は `mode=reconcile` で行い、毎日 08:40 JST の schedule（main の版）でも走る。照合の遅れは `check-registry-due`（日次の ops）、台本待ちの確認期限の超過は `check-youtube-plan --due`（週次の ops）が出す。

**旧設計（2026-10-25に停止）**: `registry-reconcile.yml` の日次実査 `verify-video-publication` は、削除/非公開・UTM欠落・Shorts関連動画を `.claude/state/video-publication-verify.json` に記録し、`check-video-publication` が網羅とドリフトを見ていた。現行の日次読取監査はこの旧記録を書かず、Shortsの関連動画も検査対象に含めない。

- ソース未取得と0件を区別
- 企画・派生・公開・計測を同じ行で追える
- sourceRefs、QA、CTA、公開URLへドリルダウンできる
- インライン編集、公開ボタン、shell、secret表示を持たない
- status判定ロジックをReactへ再実装せず、共通parser/checkerを再利用する

## 11. Threadsの扱い

ThreadsはX本文の機械的な複製先にしない。packから「質問」「反論」「補足」「回答」の会話briefを生成し、パイロットKPI確認後に手動投稿から始める。専用agentは作らず、既存テキストGeneratorのmode追加で十分かを先に検証する。

## 12. 変更時の同期先

- schema/状態/ゲート変更: 本書、fixture、checker、管理画面parser
- 新agent・新skill: `npm run build-capability-index`（一覧は生成物）
- 新チャネル派生: `content/sns/README.md` と各channel policy
- 戦略・KPI変更: `docs/marketing/05_動画コンテンツ運用設計.md`

### 確認済みPNGを使うカバー

`cover-design.json` の各specに `approvedImage: {path, sha256, specSha256}` がある場合、通常動画・Shortsの共通カバーレンダラーは採用済みPNGを使う。pathは `.tmp/video-render/` 配下、specSha256はapprovedImage以外の入力のhash。入力・画像hash・寸法の不一致は停止し、旧デザインへ戻さない。画像が無い場合はDrive台帳からの復元を試み、不成立なら引継ぎZIPの展開を案内する。画像を使う端末に制作時のポップ体フォントは不要。制作時のフォントファイルは移送しない。手順は [動画生成手順](../../../content/sns/youtube/VIDEO-RENDER.md)。
