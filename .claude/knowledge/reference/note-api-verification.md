# note 公開状態の照合（note-magazines.ts ↔ note 現実）

note.com の公開マガジン一覧・各マガジンの収録記事を **public API から取得**し、`src/lib/note-magazines.ts`（SoT）と突合してズレを検出する運用手順。単品（`config/products.json` の channel=note・tier=single＝マガジンに入れず 1 本で売る記事）の価格・公開状態も記事単位の公開 API で照合する（DN-0704）。`npm run verify-note-magazines` の真実源。

## なぜ必要か（動機となった事故）

ドキュメントと note 現実が乖離していた。例: `essay-complete-pack`（完全パック ¥7,980）は M13・note-magazines.ts・決定文書すべてで「**6本（型＋設問3＋R8＋模範論文3ペルソナ）**」と記載されていたが、note 現実は **53 記事収録（5ペルソナ＋横断全部＋R8）**。SoT/ドキュメントが現実から大きくドリフトしており、戦略判断が誤った前提に乗っていた（2026-06-10 発覚）。SoT↔現実の照合を機械化し、再発を防ぐ。

## 環境の罠：会社 PC プロキシ + TLS 失効チェック

- 会社 PC は外部通信がプロキシ経由（`HTTP(S)_PROXY=http://…:3128`）。`google.com` 系のみ `NO_PROXY`。
- `curl` 既定（schannel）は **失効確認エラーで HTTP 000 失敗**（`CRYPT_E_NO_REVOCATION_CHECK`）。プロキシの TLS 介入が原因。
- **回避策: `curl --ssl-no-revoke`**。これで note.com は HTTP 200 で到達できる（プロキシ自体は note.com を遮断していない）。
- 注意: これは「ローカルで計測 API を叩く」ことの禁止（[measurement-incidents.md](measurement-incidents.md)）とは別。note の**公開**ページ/API を照合に読むだけで、認証も creds も不要。

## note 公開 API（認証不要）

**取得は `scripts/lib/note-api.mjs` の関数を通す**（新規に書くコードはここを呼ぶ）。
エンドポイントの URL・バージョン番号はこのファイルにしか書かない——note.com 側の
API バージョニングはこちらが操作できない外部都合で、こちら側の概念にしないため。
呼び出し側が知るのは用途名だけでよい:

| 用途 | 関数 |
|---|---|
| 記事 1 本の状態 | `fetchNote(key)` |
| 本文・タグ名・カバーの詳細照合 | `fetchNoteDetails(key, { page })` |
| マガジン 1 本の状態 | `fetchMagazine(key)` |
| マガジンの収録記事一覧 | `fetchMagazineArticles(key)` |

- `isUnmeasurable` は `note-live-check.mjs` から re-export。alive/unmeasurable/dead/unknown の
  4 値は下記「404 の意味」参照。
- **creator の全マガジン一覧**（`verify-note-magazines.mjs` が使う）はまだ note-api.mjs に
  無い。既存実装は一括移行せず、対象スクリプトを修正するときに共有 lib へ移して挙動同一を確認する。
  該当スクリプトの実装を直接読むこと（この文書に URL を重複させない）。
- note は Nuxt 製のため HTML に `__NEXT_DATA__` は無い。HTML スクレイプより JSON API が堅牢。

`curl --ssl-no-revoke` でも非 JSON の応答になる端末では、`fetchNoteDetails` に
既存の note.com の Playwright Page を渡して読み取れる。ブラウザ起動・ログイン・書き込みは
この関数では行わない。取得不能は `data: null` と `error` で返し、本文やタグが空だと解釈しない。

**もくじのリンク更新は本文にIDがあるだけでは成功でない**（2026-10-16・土木もくじの実測）。既存のリスト内 `p` の中身だけを `<a>` に替えると、note がリンク属性を落とし、URL文字列だけで保存されることがある。`replaceElementHtml` では対象 `li` 内の `p` ごと置換してリンクを保持できた。公開後は `fetchNoteDetails` の `body` を読み、対象IDを持つ `<a href>`（カードなら本文の埋め込み参照と `embedded_contents` のURL）が存在することを確かめる。spec の文字列 `includes` だけではリンクの成立を証明できない。

### 404 の意味（削除・下書き・非公開を区別しない）

note の public API は「存在しない」「下書きのまま」「非公開にした」をすべて同じ 404 相当で
返す。`fetchNote`/`fetchMagazine` の `state: 'dead'` は「もう見えない」という以上の意味を
持たせないこと——「削除された」と読み替えて話を進めると、実際には非公開化しただけの
記事を「消えた」と誤報告する。実体（削除か非公開か）を確かめたいときは著者ログインの
Playwright 経路に委ねる。

重複記事を整理するときは、原稿の `noteId` と公開台帳が指す残す版を先に固定する。旧IDは `fetchNote` の `state: 'dead'` と著者の編集画面での本文保持、残すIDは `status: 'published'` を照合し、もくじの `<a href>` が残すIDを指していることを確認する。同名タイトルだけで対象を選ばない。

同じ形の問題は他プラットフォームにもある。YouTube の `oembed?url=…` も「動画が無い」
「非公開」「限定公開」を区別せず 404 を返す（限定公開なら oEmbed は本文を返すので、
それとの違いだけは分かる）。DN-0131 の調査で使った手筋。

## 使い方

```bash
npm run verify-note-magazines              # 一覧取得 ＋ SoT 突合（note↔note-magazines.ts）＋ 単品の価格照合（note↔products.json）
npm run verify-note-magazines -- --vs-txt   # note掲載文.txt(SoT)↔note も突合（タイトル/価格/説明/文字数）
npm run verify-note-magazines -- --contents   # 各マガジンの収録記事も取得
npm run verify-note-magazines -- --json       # スナップショットを JSON 保存
```

- スクリプト: `scripts/checks/verify-note-magazines.mjs`。内部で `curl --ssl-no-revoke` を spawn（プロキシ env を自動利用）。
- **単品の価格照合（常に実行・DN-0704）**: マガジン一覧に単品は出ないので、公開中の単品（`published:true`・`retiredAt` なし）を 1 本ずつ `fetchNote` で読み、正本 `catalog.price` の先頭の ¥金額と note の `price`・`status` を照合する。`price` 欄の無い単品（精読ガイドなどの無料記事）は 0 円として照合する。判定は `scripts/lib/note-single-price.mjs` の純関数（テスト `tests/note-single-price.test.mjs`）。出力の末尾に「対象・取得・検査・一致・ズレ・取得失敗」の件数を出し、取得失敗は一致にもズレにも数えない。検査 0 件か取得失敗が `inconclusive-gate.mjs` の上限（20%）を超えたら検査不成立（exit 1）。`--contents` で収録記事の取得が不成立になって止まったときは回らない。
- **`--vs-txt`**: 各 `note掲載文.txt`（マガジン設定 SoT）を note 公開状態と突合。**説明文の先頭一致でマガジンを同定**（タイトルがドリフトしても照合可）し、タイトル差/価格差/説明差/文字数超過を検出。`note掲載文.txt` を編集したら本モードでドリフトを確認 → `note-edit-magazine` で push、の運用。
- `--json` 出力先: `data/note/magazines.json`（machine データ）。**供給は土曜の Mac の収集（weekly-collect の note-status 段・週次・公開 API）が正**（2026-10-25 に CI の note-live-audit.yml から移した・DN-0847）。
  ローカル再生成は可（デバッグ・事故是正の即時反映）だが、**再生成したら commit する**——`check-magazine-membership` が `fetchedAt` の鮮度を見ており、腐った snapshot は「合格」ではなく検査不成立として扱う。収録リスト `notes[]` は `--contents` を渡したときだけ入るので、**この 2 つを常にセットで**（`--contents --json`）。
  （2026-06-12 に生成された snapshot が 73 日間そのまま残り、ゼネコン=5 件という古い値を保持していた。「コミット任意」がその腐敗の許可証になっていたため 2026-08-24 に改めた。）
- 収録記事の取得失敗は 0 件と区別する（DN-0482）: 以前は `magazines/{key}/notes` が JSON を返さないとき（連続取得で弾かれる・プロキシ）も `?? []` で「収録 0 件」と書き、`check-magazine-membership` が 39 誌で「ライブ 0」と誤判定した（2026-10-01）。いまは間を空けて 3 回まで取り直し、それでも取れない誌は `notes` を書かず `contentsFailed[]` に記録する（軸 C は未検査）。失敗が過半なら snapshot を書き換えず exit 1。

### 検出するズレ

- **未配線**: note 公開済だが SoT に noteUrl 配線なし（新規公開の取り込み漏れ）
- **非公開化?**: SoT の noteUrl が note 一覧に無い（404/非公開化の疑い）
- **要修正**: SoT `published:true` だが noteUrl 空
- **価格ドリフト**: SoT 価格 ≠ note 価格（例: 値上げを SoT 先行・note 未反映）。単品は正本 `products.json` の `catalog.price` ≠ 記事の価格
- **単品の非公開化? / 公開状態 / 記事URLなし / 価格読めず**: 単品の記事が公開 API で見えない（404）・`status` が published でない・`noteUrl` が `/n/…` でない・正本の price から金額を読めない
- **空マガジン**: `--contents` で収録 0 件のマガジンが見える（公開したが記事未登録）

終了コード: ズレ無し=0 / 取得失敗（マガジン一覧が取れない・収録記事か単品の取得失敗が支配的＝検査不成立）=1 / ズレあり=2。

> [!warning]
> **検出できないズレ: 値上げ時の二重公開（2026-08-24 発覚）**
>
> 既存記事を値上げするのではなく **¥1,280 の旧記事を残したまま ¥1,980 の新記事を別に公開**すると、
> 同一タイトル・同一冒頭の記事が 2 本とも購入可能な状態になる。1級土木 完全攻略パックの工事01〜14 で
> 実発生（旧 2026-06-30 / 新 2026-07-23）。
>
> `verify-note-magazines` はこれを検出しない。SoT が持つのは 1 記事 1 URL で、旧記事は SoT のどこからも
> 参照されないため「ズレ」として現れない。frontmatter も新記事の noteId に更新されるので、
> **旧記事は repo から辿れない platform-only artifact になる**（`[[feedback_platform_only_artifacts_destroyed_by_bulk_ops]]` と同型）。
>
> 検出できるのは `check-magazine-membership` の軸 A↔C（repo 記事実数 ↔ ライブ収録数）だけ。
> 差が出たら**まず「未収録」と決めつけない**——ライブ側のタイトルと価格を見て、
> 二重公開か単純な未収録かを切り分ける。今回は 18 本の差のうち 14 本が二重公開、4 本が単純な未収録だった。
>
> **正しい値上げ手順**: 既存記事の価格を変更する（`note-edit-session`）。新記事を作ると購入者が
> 分散し、旧記事を非公開にするとパック購入者のアクセスを壊すため後戻りできなくなる。

## Playwright フォールバック

`@playwright/test` 1.59.1 が導入済み。public API が壊れた場合や、ログインが要る情報（販売ダッシュボード等）を見る場合は Playwright を使う。ただし公開マガジン照合は API の方が安定・高速なので、通常は API を使う。Playwright を使う場合も `ignoreHTTPSErrors: true` ＋ プロキシ設定（`proxy: { server: process.env.HTTPS_PROXY }`）が必要。

**実証済（2026-06-10）**: 会社 PC の Chromium はプロキシ越しに note.com へ到達できる（Mac 限定ではない）。編集系 URL（`sitesettings/magazines` 等）も 200 で開くが、**ログイン無しはゲスト表示**（「会員登録 / ログイン」）になり編集 UI は出ない。＝編集画面の唯一の関門はログインセッション。

## 編集（書き込み）系: note-edit-session

ヘッド付き Chromium を**永続プロファイル**で起動し、編集画面まで開いて待機する半自動ランチャ。

```bash
npm run note-edit-session                    # マガジン設定一覧を開く
npm run note-edit-session -- <note の URL>     # 指定ページを開く
npm run note-edit-session -- m6854c7437d4d     # マガジン key だけでも可
```

- スクリプト: `scripts/note/note-edit-session.mjs`。**ユーザー自身のターミナルで実行**（ヘッド付きブラウザを表示・操作するため）。
- **`channel: 'chrome'`（システム Chrome）必須**。publish-x と同じ方式。組み込み Chromium だと Google/note に bot 判定されてログインが「安全でないブラウザ」で弾かれる。システム Chrome ＋ `--disable-blink-features=AutomationControlled` で `navigator.webdriver=false` になり検知回避（2026-06-10 実証）。**App-Bound 暗号化の cookie 抽出は不要**（実 Chrome が自分の cookie を使うだけ）。
- **初回のみ画面で手動ログイン**（パスワードはスクリプトが扱わない）。セッションは `.local/playwright-note-profile/`（**gitignore 済**・cookie を含むため git に入れない）に永続化され、次回からは自動でログイン済み。
- **編集・保存は人手**で行う（自動保存はしない）。理由: note 規約・bot 検知・収益アカウントのリスク回避。「自動で編集画面まで開く＋最終入力/保存は人」の半自動が安全境界（本節＝`note-edit-session` の対話編集フローに限る）。CI からの note 書き込み（`ops-write.yml`・plan hash）は 2026-10-24 に廃止した。note への書き込みは運営者の依頼を受けたセッションが、運営者の Mac の profile で行う。
- 自動化が割に合うのは「定型・大量・反復」の書き込み時のみ。単発のタイトル/価格修正は普通に手動編集が最速。

### マガジン編集フォームの自動操作（2026-06-10 実証済・R8で成功）

- **編集 URL**: `https://note.com/{user}/m/{key}/edit`（マガジン本体ページの「設定」リンク）。`/sitesettings/magazines` はユーザー名扱いで誤動作するので使わない。
- **フィールド**: `input[type=text]`=マガジンタイトル ／ `textarea`[0]=説明 ／ `textarea`[1]=アピールポイント ／ `input[type=number]`=販売価格 ／ ボタン「更新」=保存。
- **文字数制約（超過すると「更新」が disabled のまま＝保存不可）**: マガジンタイトル ≈ 30 字以内（旧 29 字 OK）、**アピールポイント 250 字以内**（エラー文「文字数は250文字以内にしてください」）、説明は長文可（373 字で OK）。
- **React 制御入力の注意**: `fill()` だけでは「更新」が有効化しないことがある。各欄に `input`/`change` イベントを明示 dispatch ＋ 実キーストロークのナッジ。**クリック前に `更新` ボタンの `isDisabled()` を確認**し、有効化を待ってから押す。値は `inputValue()` で読み戻し照合してから保存。
- **保存後検証**: note API（`creators/.../contents?kind=magazine`）で `name`/`price` を実体確認。一覧（`contents?kind=magazine`・クリエイターページのマガジンタブ）の並びは更新日の順ではない。2026-10-27 に一次の直前パック（mfa3fcffdd85d）を値を変えずに保存し直しても、page1 に入らず先頭へも移らなかった（旧記載「更新したマガジンは page1 先頭へ移動する（updatedAt 順）」は誤り）。page1 に無いマガジンは page を進めて探す。通常のアカウントではマガジンの並び替えの手段が見当たらず、目立たせたいものは記事の「クリエイターページに固定表示」で代える。
- **YAML 値の注入**: heredoc 内の `new RegExp()` はエスケープが壊れる。block scalar 抽出は**リテラル正規表現**で別 node ステップ化し、値を JSON に書き出してから Playwright スクリプトへ渡す。

### 記事をマガジンへ収録（追加）: note-magazine-add（2026-06-15 新設・Windows実証）

既存の note 記事を別マガジンへ「収録」する。`note-edit-magazine`（設定/価格）とは別操作。`npm run note-magazine-add -- --target <key> --from <srcKey1,srcKey2> [--plan-only] [--probe] [--commit]`。

- **追加対象は note 公開 API の差分で自動算出**（`toAdd =（--from 群の収録 ∪ --notes）− ターゲット現収録`・手動列挙なし・冪等）。
- **確定フロー（実機）**: 記事ページ `note.com/{user}/n/{noteKey}` の「**記事を追加**」ボタン → ダイアログ「記事を追加」（自分の全マガジン一覧・各行に **追加/追加済** トグル）→ ターゲットマガジン名の行の直後ボタンで判定 →「追加」なら押す。
- **既定 dry-run**（`--commit` で実追加）／`--probe` で実DOMダンプ／追加後 note API で収録実体検証。一過性のダイアログ未展開での取りこぼしは**同コマンド再実行で冪等回収**。
- 実績（2026-06-15）: 完全パックへ9ペルソナ63＋精読6（53→122）、コアパックへコア24を収録。

### 有料マガジンの新規作成（2026-06-15 実証・note仕様の罠）

- **quick-create は無料専用**: 記事の「記事を追加」ダイアログ →「マガジンを新規作成」はタイトルのみ＝**無料マガジン**。**後から有料に変換できない**（編集画面の販売価格が「0円」静的＝価格入力欄なし）。
- **有料マガジンは `note.com/magazines/new`**（`/magazines/all` の「マガジンを作る」）→ **「有料(単体)」を選択**で価格欄（number 100〜100,000）＋アピール欄が出現 → タイトル／説明／販売価格／アピール／**カテゴリ（必須・select。技術士系は「キャリア」）**→「作成」。
- フィールドは**可視要素を選んで fill**（`getByPlaceholder().first()` は不可視を掴むことがある）。標準作成は記事を自動収録しない → 収録は note-magazine-add で別途。実績: コアパック `m6e7de5e4ea3d` を ¥5,480 で作成。

### 記事「本文」の自動編集の限界（ProseMirror・2026-06-15 実証）

note 記事本文は **ProseMirror**。書き込み自動化の可否が操作で分かれる:

- **○ 新規挿入は安定**: URL を**単独行で入力→Enter**で**リンクカード（figure 埋め込み）化**／`## `→H2見出し／空段落への新規セクション入力。ロードマップ記事へ14ペルソナのカード追加・下段セクション挿入で実証。
- **△ 箇条書き（`- `）は typing で自動変換されない**（テキストのまま）。
- **✗ 既存段落の上書きは不安定**: triple-click / Shift+click 選択→打ち直しが**過剰選択・段落併合・ロケータ陳腐化**で破損（見出しと本文が結合する等）。**既存価格・本文の書き換えは手動が安全**。
- **公開版の変更には「公開に進む→更新する」が必要**。編集版の添付保持は公開反映と別に扱う。`note-attach-file --draft-only` は「下書き保存」または「一時保存」で保存し、エディタ再読込後に要求したPDFファイル名を検証する（2026-10-17、公開済み記事の「一時保存」と対象PDF1件の再読込を実測）。自動編集は検証NGなら公開しない。
- **結論の更新（2026-06-24）**: **既存テキストの「全文置換」は自動化可能**（下記 `note-update-body` ＝空エディタ paste＋probe 検証＋publish フロー）。段落単位の部分上書きは依然不安定なので、本文を触るときは「全文を貼り直す」を既定とする。新規カード/セクション挿入は引き続き安定。

### 本文一括差し替え＋ライブ反映: `note-update-body`（2026-06-23 新設 / 2026-06-24 本番化）

上記「結論」の例外として、**ソースファイル（article.md）全体を貼り直す**方式で、既公開記事の本文を差し替えてライブ反映するスクリプト。部分選択の段落破損を回避できる。

```bash
node scripts/note/note-update-body.mjs --article <article.md>            # dry-run（既定・安全）
node scripts/note/note-update-body.mjs --article <article.md> --commit   # 実ライブ反映
node scripts/note/note-update-body.mjs --list   <list.txt>   --commit    # 複数記事を一括反映
# npm 経由: npm run note-update-body -- --article <path> [--commit]
```

- `noteId` を frontmatter から取得し `editor.note.com/notes/{noteId}/edit` へ直接遷移
- **本文置換 = 全選択(Meta+A on macOS / Ctrl+A on Windows) → Delete で空に → ClipboardEvent paste**。全選択した「選択状態」のまま synthetic paste しても **ProseMirror は置換しない**（無音失敗・「pasted」とログだけ出て中身が変わらない）。**一度 Delete で空にしてから paste** すると成功する＝`note-publish.mjs` の `/new` 空エディタ paste と同条件（2026-06-24 バグ修正）。**macOS では Ctrl+A が行頭移動（emacs binding）で全選択にならず空化に失敗→本文が二重化する**ため `Meta+A` 必須（2026-07-02 是正・`process.platform === 'darwin'` で自動分岐）
- **paste 直後に probe 文字列が `contenteditable.innerText` に入ったか必ず検証**。無ければ保存せず中断（無音失敗による空更新事故を防止）。probe は `--probe "<文字列>"` で明示、省略時は本文の素の散文行から自動導出（`--list` 時は各記事ごと自動）
- **ライブ反映は `--commit` 必須**（既定は dry-run でスクショのみ）。**編集版の保存だけでは公開版へ反映されない**。編集版の添付保持は `--draft-only` の再読込検証で別に判定する。`--commit` で **公開に進む →（有料記事なら有料境界保持）→ 更新する → 更新通知は必ず「いいえ」**まで実行（`note-append-cta.mjs:144-219` を移植）
- **有料記事**: 全文置換で paywall 境界が消えるため、`試験問題|予想問題` H2 直前へ境界を再設定し検証（NG なら保存せず中断＝paywall 保護）。試験 H2 が無い有料記事は `--keep-boundary`、別パターンは `--boundary-h2 "<regex>"`。**無料記事は境界処理を飛ばす**（有料エリア設定ボタンの有無で自動判定）
- URL 行のリンクカード化（type→Enter・共有実装 `scripts/lib/note-cardify.mjs`）まで自動。**URL 見出し残存時は保存せず中断（[4b] ABORT）・ライブ反映後は API で URL 見出しを自動検証（[5e]）**＝詳細は下記「live 見出しURL検査」節。カバー画像・タグは変更しない（タイトルは frontmatter `title` があれば差し替え）。BOM 付きファイル対応済み
- **4.5 目次再挿入**（2026-07-02 / 2026-07-04 更新）: 全文置換で note ネイティブ目次が消えるため、H2 見出しが 3 つ以上の記事は**最初の h2 の直前**に目次ブロック（`#toc-setting`）を自動で再挿入する（`--no-toc` で抑止）。**body 先頭に入れると導入段落を分断する**ため h2 直前にする。挿入後に `目次 < 最初のh2` を DOM 自己チェックし、**不一致なら誤配置分を除去して 1 回再挿入**。再挿入しても直らなければ末尾サマリに `目次位置NG` として計上し **exit 1**（バッチでも見逃せない）。`.tmp/nu-toc-*.png` スクショ併用、公開後は API body で `pos(<table-of-contents) < pos(<h2)` を実査。~~無料記事のライブ更新は publishLive の「更新する」ボタン検出が未対応~~（**2026-07-14 実測で解消確認**: 無料記事の `--commit` は「更新する」まで自動完走する。当日 10 本以上のライブ反映＋API 実査で確認済み）
- 検証: 反映後に `curl --ssl-no-revoke https://note.com/api/v3/notes/{noteId}` の `data.body` で新文字列の出現・旧文字列の消失を実体確認
- 実証: 2026-06-24 1級・2級土木 導線 5 記事をライブ反映し note API で全件 in-sync 確認（旧 `.tmp/note-retype-body.mjs` ＝無料専用の使い捨て版で先行実証）
- 実行はローカル（note ログイン済みプロファイルのある Windows/Mac）限定。会社 PC で可（`channel:'chrome'`）
- **`--boundary-h2` の型別上書き**: 既定 `試験問題|予想問題`。他コンテンツ型は上書きする（例: 二次学科記述の有料境界は `出る順①`／1級施工計画・環境のみ `施工計画・出る順①`）。`note-attach-file.mjs` も同様に `--boundary-regex` で境界見出しを上書きできる（2026-07-04 新設）

### 有料境界（paidBoundary）のマガジン別 SSOT（2026-07-24 全 paid 記事に frontmatter 付与）

**全 paid published 記事は frontmatter `paidBoundary` を持つ（RULE_GAP=0）。** 無料プレビュー構造は共通で「著者バナー → こんな人のための記事 → この記事でわかること → CTA → 目次 →〔有料ライン〕→ 商品本体」。境界＝下表 H2 の直前。

| マガジン/型 | paidBoundary（この H2 から有料） |
|---|---|
| 経験記述 完成答案集（1級/2級） | `○○の答案の自己点検ポイント`（最初のH2・記事別） |
| 経験記述 2テーマ組合せ大全 | 最初のH2（記事別） |
| 経験記述 完全攻略パック 工事別 | `品質管理` |
| 経験記述 過去問模範答案集（1級/2級） | `想定工事①`（試験問題再掲は無料のつかみに残す） |
| 想定工事バンク | `品質管理` |
| 二次学科記述 出る順 | `出る順①`（施工計画のみ `施工計画・出る順①`） |
| 総監 設問3国家施策バンク | `国家施策オプション`（なぜ問われる＋解答様式は無料つかみ） |
| 総監 5管理クロストレードオフ | 最初のH2（記事別） |
| 総監 テキスト精読ガイド | 最初のH2（記事別） |
| コンクリート診断士 記述式 模範答案集 | `答案の方針`（想定問題＝問題文は無料のつかみに残す）。解法ガイドのみ `問題Bの答案の型（5ステップ）` |
| RCCM 問題III 模範論文集 | `模範論文`（テーマの読み解き・答案構成の設計は無料つかみに残す） |
| RCCM 問題I 業務経験論文テンプレ | `テンプレート` |
| RCCM 問題II・IV 論点集と予想50問 | `予想問題（問11` |
| 有料PDF記事 | `PDF のダウンロードと使い方` |
| 総監/建設部門 択一・論文 | 既定 `試験問題\|予想問題` |

**境界だけを戻す（2026-09-05 新設）**: 価格変更（`note-article-price-sweep`）は「有料エリア設定」を保存する際にラインを先頭へ戻す。復旧は `npm run note-reanchor-boundary -- --list <paths> --commit`（frontmatter `paidBoundary` の H2 へ再設定し、公開 API の無料プレビューが空でないことを 1 本ずつ検証。本文・画像・PDF 添付に触れない）。全文置換の `note-update-body` を復旧に使うと添付が消え画像を再アップロードするので、境界の復旧には使わない（コンクリート 45 本の ¥1,480 改定で実走・45/45）。

**機械ゲート（2層）**:
- **添付の位置（2026-12-17・DN-1461）**: `note-publish` と `note-attach-file` は、有料ラインより前に PDF の添付があると公開を止める（`boundaryVerdict` の `leakedFiles`）。有料記事で無料のまま配る PDF は frontmatter の `freeAttachments: "見本.pdf"` にファイル名を書く。有料エリア画面で添付のカードを読めるかは実機で未確認（DN-1357）
- **保存できたのに検査で落ちた記事は 1 本ずつ読む**: 添付・有料境界・画像・公開側の表示を確かめる前に、まとめて再試行しない（再試行が添付の重複や図の欠落を重ねるため。DN-1313・DN-0360）。
- **事前（ソース・network不要）**: `npm run check-note-boundary`（paid published の paidBoundary 解決可能性＝境界H2実在を検査）。pre-commit `--staged` ＋ quality-audit `ci` ＋ quality:audit:ci 全量。新規paid記事の境界欠落＝RULE_GAP を止める。
- **事後（ライブ・note API）**: `npm run check-note-structure`（公開API無料本文とソース境界を突合し FULL_LOCK/PAYWALL_LEAK/BOUNDARY_SHIFT/IMG_MISSING/PRICE_MISMATCH を検出）。`--ci` で未許可 CRITICAL>0 なら exit 1。既知の境界定義ズレ（BK/総監の偽陽性）は `.claude/config/note-structure-allow.json` の allowlist で WAIVED（backlog解消時に空にする）。
  **取得は curl 経路・偽 PASS は封じ済み（2026-07-28 修正）**: 以前は Node の `fetch` を使っていたためプロキシで全件遮断され、**675/675 が `FETCH_ERR` でも exit 0 を返す＝検査ゼロの偽 PASS** だった。`curl --ssl-no-revoke`（プロキシ env を自動利用）へ置換し、**取得失敗率が 20% を超えたら `--ci` の有無にかかわらず exit 1**（「検査不成立」）にした。出力は必ず「実検査 N本（対象M・取得失敗K）」を示す。レート制限対策として逐次＋250ms スロットル＋失敗時バックオフ（最大4回）を入れてある（対策なしに215本を短時間で2周して148本が取得失敗した実測がある）。
  **初回の実検査結果（2026-07-28・675本すべて取得成功）**: 要対応 CRITICAL 2件＝`FULL_LOCK`（無料プレビュー 0字＝買う前に何も読めない有料記事）を検出。07-24 の境界破壊事故（58本）の復旧漏れと見られる。これは fetch 時代には**一度も検査されていなかった**もの。
- **paidProbe の注意**: 境界H2テキスト自体は note 目次（無料側）に出るため偽陽性になる→境界H2の**直後の本文段落**を probe にする（check-note-structure.mjs 実装済）。
> [!important] 「live へ反映すべき変更」は 4 トラックで検知する（2026-08-03 拡張）
> `check-note-republish` は当初**本文ハッシュだけ**だったため、本文を 1 文字も変えずに
> 価格・有料境界・カバー定義・PDF 実体を差し替えても「要再公開」が立たなかった。
> 購入者が古い PDF を受け取り続ける事故になりうる。トラックと反映手段は次のとおり:
>
> | トラック | 対象 | state キー | 反映手段 |
> |---|---|---|---|
> | 本文 | frontmatter を除く本文全体 | `hashes` | `note-update-body --commit` |
> | タグ | `hashtags*.txt`（順序非依存） | `tagHashes` | `note-sync-tags --commit` |
> | メタ | `notePricing`/`price`/`paidBoundary` | `metaHashes` | `note-update-body --boundary-h2` / `note-article-price-sweep`（同期計画では「止まっている」） |
> | 題名 | frontmatter の `title` | `titleHashes` | `note-update-body --sync`（title 部品・本文は触らない）／`--parts title`。note 側のずれは週次 `note-reconcile-title-price` が未反映に戻す |
> | アセット | 本文が参照する画像と、記事 dir・`pdf/` の `*.pdf` の**内容**ハッシュ | `assetHashes` | `note-update-body --commit`（画像を上げ直し PDF を貼り直す）/ `note-attach-file --commit` |
> | カバー | 描画入力（`cover:`・`coverTitle`・資格色）とデザイン版・登録した画像の URL | `coverHashes`（マガジンは `magazineCovers`） | `note-update-body --parts cover`（週次は `--sync` がまとめる） |
>
> 記事単位の反映計画（どの部品が未反映か・止まっている理由）は `node scripts/note/note-sync-plan.mjs`、1 記事 1 回の更新は `note-update-body --sync`、週次は Mac の `note-sync-routine`。
>
> メタに `noteUrl`/`noteId`/`notePublishedAt`/`noteStatus` を**含めない**（公開した結果であり、
> 含めると公開直後に必ず drift になる）。反映系スクリプトは成功直後に該当トラックだけを
> in-sync 化する（本文更新は body・asset・meta を、カバー・タグは公開 API で確かめてから記録）。
>
> **新トラックを後から足すときに `--baseline` を打たない**。`--baseline` は「現ソース＝live」と
> 仮定するので、**未反映記事の drift を消してしまう**（2026-08-03 に実際にやり 176 本の drift を
> 消して git から復元した）。`--baseline-meta-asset` のように対象トラックを限定する。

- **`FREE_PREVIEW_COLLAPSE`（CRITICAL・2026-07-31 追加）**: 従来の `FULL_LOCK` は `bodyLen<40` と厳しく、**リード数行だけ残して境界が冒頭へ動く崩れ方**（無料プレビューが数百字まで縮む）を CRITICAL に上げられず `BOUNDARY_SHIFT`(HIGH) 止まりだった。無料プレビューが `MIN_FREE_PREVIEW_CHARS`（600字・`scripts/lib/note-live-check.mjs`）を切ったら CRITICAL にする。
- **公開・更新の直後に即時検知するゲート（2026-07-31 追加）**: `assertLiveBody(noteId, { paid: true })` が無料プレビュー長を検査し、下限未満なら `note-publish` / `note-update-body` が FAIL する（週次の check-note-structure を待たずにその場で止まる）。

> [!warning] `note-update-body --keep-boundary` は本文のブロック数が変わる更新で境界を壊す
> 2026-07-31、CTA 段落を足して `--keep-boundary` で更新したところ、**有料境界が記事冒頭へ移動し、有料2本が無料プレビューほぼ0字で公開された**。`--keep-boundary` の検証は「境界line が存在するか」だけで**位置を見ていなかった**ため、スクリプトは「[OK] ライブ反映完了」と正常終了した。
> **CTA・段落を足す更新では `--boundary-h2 "<境界H2>"` を使う**（`--keep-boundary` は本文が増減しない更新に限る）。

### 有料公開の `price:` 欄必須 と 既存無料→有料 変換: `note-convert-to-paid`（2026-07-24 新設）

**note-publish の有料判定は `isPaid = notePricing==='paid' && price>0`。** `notePricing: paid` でも **frontmatter に `price:` 欄が無い（or 0）と無料で公開される**（2026-07-24、完全攻略パック工事/補充＋総監 計21本が price 欄欠落で無料公開＝値崩れ事故）。paid 記事を公開する前に `price:`(>0) を必ず確認する。

> [!warning] 欠落是正で既定値をハードコードしない（2026-07-28 追記）
> 上記の是正時、本節に書かれていた「完全攻略パック個別記事は ¥500」を既定値として 18 本へ一律付与したが、**その前日（07-23 `524f3f010`）に同パックは ¥1,280 → ¥1,980 へ改定済み**だった。結果、工事01〜14＋補充4本だけが ¥500 で公開され索引の入口帯が値崩れした（07-28 に ¥1,980 へ復旧）。
> **価格欠落の是正では doc の数値を信じず、同一マガジンの現行価格を note API で実測してから揃える。** 単品価格の真実源は各記事 frontmatter `price:`（完全攻略パック＝現行 **¥1,980**）、商品設計は [noteコンテンツ計画.md](../../../content/note/1級・2級土木/noteコンテンツ計画.md) §8。

```bash
node scripts/note/note-convert-to-paid.mjs --list <file> --commit    # 無料公開済みを有料化（1行1 article）
node scripts/note/note-convert-to-paid.mjs --article <path> --commit
npm run note-convert-to-paid -- --article <path> --commit
```

- **用途**: 既に**無料で公開済み**の note を有料化する。既存 note editor を開く→公開に進む→有料選択＋価格(input#price setter)→有料エリア設定で境界を `paidBoundary` 直前へ→更新する→公開API で `price>0` 検証。note-publish の有料+境界ロジックを踏襲。
- **なぜ別ツールか**: note-publish は `noteUrl` があると冪等スキップ（新規専用）＝既存 note の有料化には使えない。price 欄を付与し直しても note-publish は再実行しない→本ツールで既存 note を有料化する。
- **前提**: frontmatter に `price:`(>0) と `paidBoundary` が必須。境界検証(boundaryBeforeExam)が false なら保存せず中断。
- **同一画像の2枚目アップロード失敗**: 本文に同じ画像を2回貼ると note が2枚目のアップロードに失敗し `[12] 本文画像が未完(failed=1)` で公開拒否→**重複画像は1枚に削除**（別ファイル名コピーでも失敗する場合あり）。

> [!warning]
> **`note-article-price-sweep.mjs` の保存で有料境界がずれることがある**（2026-07-24 に civil 経験記述 58 本・2026-11-30 に技術士 535 本中 1 本）: 価格変更時に「有料エリア設定」を開き**ライン位置を再設定せず**「更新する」するため、note が境界を先頭側へ動かすことがある。2026-11-30 から有料記事は全部、原稿の `paidBoundary` に境界の位置を書き（`check-note-price-consistency` の L0）、スクリプトの [6] が保存後に全記事の無料プレビューを確かめ、ずれた記事だけ `note-reanchor-boundary` で付け直す（`--allow-boundary-risk` は廃止）。
> **価格変更後の境界の確認は、`note-article-price-sweep` の [6] が公開 API（curl 経路）で行う**。別に確かめるときも、`curl --ssl-no-revoke` でライブ無料本文を取り、ソースの `paidBoundary` より前の本文量と比べる。崩れていた記事だけ `note-reanchor-boundary --commit` で付け直す（本文・画像・PDF 添付に触れない。全文置換の `note-update-body` は使わない）。
> **PDF 添付の保存前ゲート（2026-09-07 新設・DN-0177）**: 価格変更は本文へ触らないが、遷移が壊れたエディタのまま「更新する」を押すと添付ごと保存される（2026-09-05 `nded084d4f646`＝同日の一括変更でこの記事だけ `net::ERR_ABORTED` になった直後に添付が消えた）。現在は ①エディタ遷移を最大3回リトライし開けなければ保存へ進まない ②保存前に添付本数が期待を下回れば保存せず skip ③保存後に減っていれば `.claude/state/note-attachment-loss.json` の pending へ積む、を `note-article-price-sweep` と `note-reanchor-boundary` の両方が行う。判定は `scripts/lib/note-attachments.mjs`（実査と共通）。
> **2026-07-28 実測**: 完全攻略パック 18 本＋BK 系 7 本を価格変更したが、境界破壊は **25/25 で再現しなかった**（無料プレビュー末尾が全件一致）。07-24 の実損 58 本は事実なのでガードと実査は維持するが、「必ず壊れる」前提で全文再送するのは過剰。

### 単品価格の3層と一貫性ゲート: `check-note-price-consistency`（2026-07-28 新設）

単品価格は **①設計 doc の散文 / ②記事 frontmatter / ③note ライブ** の3層に分散しており、一括の値上げが一部の層・一部のマガジンにしか当たらない事故が繰り返し起きた。

| 事故 | 実態 | 既存ゲートで捕まらなかった理由 |
|---|---|---|
| 2026-07-24 完全攻略パック | 104本中18本だけ ¥500（前日 ¥1,980 へ改定済み） | `check-note-structure` は frontmatter↔live を突合するが、**両方とも ¥500 で一致**していた |
| 2026-07-28 建設部門 BK | frontmatter 116本が live と不一致（¥500/¥1,980 のまま） | 各マガジン**内**では価格が揃っており、マガジン単位の検査では異常に見えない |

`check-note-price-consistency.mjs` は live を見ず、ソース内部の「揃っているべきものが揃っているか」だけを決定的に検査する（network 不要 → pre-commit で回る）。

- **L1 マガジン内一貫性**（既定で全マガジン）: 同一 `noteMagazine` の単品価格が複数種類に割れていないか。→ 07-24 の事故を1本の値崩れでも検出。
- **L2 シリーズ内一貫性**（opt-in）: `uniformSeries` に「全マガジン同一単品価格」と宣言したシリーズだけ、期待価格との一致を検査。→ 07-28 の事故（マガジン単位で丸ごとずれる型）を検出。シリーズ内で価格が揃うべきかは商品設計次第（1級土木は学科 ¥580／経験記述 ¥1,980／暗記 ¥980 とライン別が正）なので既定では検査しない。
- 意図的な価格差は `config/note-price-consistency.json` の `allowMagazines` に**理由つきで**免除を書く（なぜその差があるかが記録として残る）。

```bash
npm run check-note-price-consistency            # 全 note 記事
node scripts/checks/check-note-price-consistency.mjs --staged   # pre-commit（関連 staged がある時だけ）
node scripts/checks/check-note-price-consistency.mjs --json      # 機械可読
```

**このゲートは live を検査しない。** frontmatter↔live のドリフトは curl 経路の実測（`check-note-structure`）でしか捕まらない。

### ハッシュタグは「ソース」と「ライブ」の2トラック（2026-07-28 明文化）

タグは `hashtags*.txt`（ソース）に持ち、note へは公開時（`note-publish`）または `note-sync-tags` で反映される。**この2つは独立して壊れる**ため、検査も2本立てにする。

| トラック | ゲート | 見るもの |
|---|---|---|
| ソース | `npm run check-note-hashtags` | `content/note/**/hashtags*.txt` が20個以上か（staged は上限30以内も）。pre-commit（staged）＋ CI 全量 |
| ライブ | `npm run check-note-live-tags` | note API の `hashtag_notes` が20個以上か（2026-12-03 に note の上限が 30 へ下がったため 90 から変更）。curl 経路・土曜の収集の note-audit 段（月 1 回） |

土曜の収集は 2026-11-14 に note の照合を 2 段に分けた（DN-1196）。毎週の note-status 段は公開状態・マガジン・題名と価格の 4 本、月 1 回（前回から 27 日）の note-audit 段は全記事を 1 本ずつ見る構造・タグ・本文・カード・導線の 5 本。すぐ見たいときは運営者が `node scripts/ops/weekly-collect.mjs --only note-audit` で回す。note-audit 段（`scripts/lib/weekly-collect-plan.mjs`）はこのタグ検査だけでなく、`check-note-structure --ci` / `check-note-live-headings` / `audit-note-cards` / `verify-note-status --ci --snapshot` / `verify-note-magazines --vs-txt --contents --json` / `check-magazine-membership --ci` / `audit-note-funnel --live --ci` / `note-reconcile-title-price --commit` を同じ段で順に回す。ログインは要らないが、直すにはログインが要るので土曜に寄せ、その日のレビューが結果を読む（2026-10-25 まで CI の note-live-audit.yml・DN-0847）。指摘は段の warn、取得失敗が支配的な検査不成立は failed（Issue channel weekly-collect）。

**2026-07-28 の実測**: ソースは 748 件すべて 90+ で完備（欠落0）なのに、**ライブは 675 本中 250 本（37%）が 90 未満**だった（0タグ19本・30〜59が214本）。ソースだけ見ていると永遠に緑になる。

`check-note-republish` の `tagDrift` はこの穴を塞がない —— あれは「ソースの hashtags が**記録時点から変わったか**」だけを見ており **live を一切見ない**（実際 `tagDrift=1` なのに live=0 の記事が19本あった）。

`check-note-structure` の `TAG_SHORT` が唯一 live を実測していたが、`sev:'INFO'` 固定で `--ci` ゲート（CRITICAL のみ判定）に載らず誰も落としていなかった。**TAG_SHORT は INFO のまま残す**（レポート用）——CRITICAL に格上げすると「有料記事の全ロック・課金漏洩」と同列になり優先度が壊れるため、タグは独立ゲートで別管理にする。

不足の解消は `node scripts/note/note-sync-tags.mjs --list <対象> --commit`（差分だけ追加・本文と有料境界は非破壊）。ライブが上限99で埋まっていると足す余地が無く、原稿を直しても一致しない（2026-09-23 土木もくじ: 余分11・不足7）。dry-run の `余分=N` がその印で、`--prune --commit` で原稿に無いタグを外してから足し、ライブを原稿と同じ集合にする。比較は大文字小文字を区別しない（note は原稿の `GX` を足しても既存の `gx` のまま残す）。タグ欄は `-` `.` `/` を含むタグを受け付けない（Enter で chip にならない・`_` は可）ので、原稿では `_` に置き換え、`check-note-hashtags` が止める。`--commit` はライブが既に原稿と完全一致の記事もタグハッシュを記録する（記録しないと `check-note-republish` に記録だけのずれが残る）。会員限定記事は未ログインの公開 API がタグを空で返すので、dry-run では `[defer]` として計画せず、`--commit` 時にログイン済みブラウザの API で読んでから計画・検証する。構造的にライブへ入らない記事は `.claude/config/note-live-tags-allow.json` に**理由つきで**免除する。

**2026-07-30 完了**: 全量ゲートで **対象675・取得失敗0・計測不能3・実検査672本すべて90以上**（`npm run check-note-live-tags` exit 0）。上表の 250 本は 07-28 夜の 362 件＋07-30 の 74 件で解消した。

> [!warning] 事前に作った対象リストを「全量」と思わない
> 07-30 の反映は `.claude/state/note-tag-sync-targets.txt`（668件・07-28 生成）を使ったが、**このリストには 総監テキスト精読ガイド 5管理の4本が入っておらず**、リスト消化後も 49〜54 タグのまま残っていた。露出したのは対象を絞らない全量ゲート（`check-note-live-tags` を `--list` なしで実行）を回したときだけ。**完了判定は必ず全量ゲートで行う**——固定リストの完走は「リストを消化した」証明にすぎない。

note のタグ上限99で追加できない記事に汎用タグ退避（`--evict-generic`）を実装する案は**不要と判明した**。上限99に達している記事は定義上すでに 90 を超えているので、目標90のゲートには一度も現れない。実装するとしたら「汎用タグを専門タグへ入れ替えてタグの質を上げる」別目的になる（現時点で費用対効果は低い）。

> [!warning] 未ログイン API で `0` は「無い」ではなく「読めない」——計測不能を FAIL と呼ばない
> メンバーシップ限定記事に対し、認証なしの `/api/v3/notes/{id}` は **`body=''` / `hashtag_notes=[]` / `price=0`** を返す（`status` は `published`）。これを素朴に読むと「タグ0」「画像欠落 live=0/sot=2」に見えるが、**著者ログインで実測すると充足している**。
>
> 2026-07-30 に実証した誤診2件:
>
> - `note-sync-tags` が3記事を `[6] FAIL: ライブ件数が増えていない（0→0）` と報告 → 実際は **99 / 98 / 98 タグ**入っていた。この偽 FAIL から生まれた「試し読みサブフローでタグ入力状態が破棄される（2026-07-23 実測）」という結論と allowlist 登録も誤りだったので撤去した
> - 「note ライブ本文の画像欠落3件を修復」という backlog タスク → 実際は **画像 2/2 で充足**。存在しない不足を追う phantom タスクだった
>
> 判別は `scripts/lib/note-live-check.mjs` の `isUnmeasurable()`＝`status=published` かつ `body` 空 **かつ** `hashtag_notes` 空。有料記事は無料プレビューとタグを返すので該当せず、無料プレビュー0字（FULL_LOCK）の有料記事も `hashtag_notes` は返るため誤判定しない。`check-note-live-tags` / `check-note-live-headings` は該当記事を **UNMEASURABLE として分母から外し別枠表示**する（混ぜると「検査した」ように見える）。実体確認は著者ログインの Playwright 経路（`check-note-attachments --live` と同じ手法）。
>
> これは [CLAUDE.md](../../../CLAUDE.md) §9「検査ゼロを PASS と呼ばない」の裏返し。**取得できないものを FAIL と呼ぶと、成功した書き込みを失敗と誤認し、存在しない作業を生む。**

### PDF 添付は「ソース」と「ライブ」の2層 —— 全文置換で消える（2026-07-28 事故）

**添付ファイルは markdown に存在しない。** note の PDF 添付はプラットフォーム機能で、SoT の `article.md` には一行も現れない。したがって「記事を公開した」と「PDF を配れる状態にした」は**別工程**で、後者を飛ばしても、飛ばしたことが SoT からは分からない。

| 層 | ゲート | 見るもの | どこで |
|---|---|---|---|
| ソース | `npm run check-note-attachments` | PDF 配布を約束している記事に、添付すべき PDF 実体がディスク上にあるか | pre-commit（`--staged`）＋ CI 全量（quality:audit:ci） |
| ライブ | `npm run check-note-attachments:live` | 添付リンク（`api/v2/attachments/download`）が期待本数あるか | 土曜の Mac 収集の後段（`weekly-collect` の note-live 段）。取り直しは運営者が端末で `--only note-live` |

**添付が失われる入口は4つあり、それぞれ別のゲートで塞ぐ**（横断ゲート1本では「気づくのが遅い」ため、各工程の出口で落とす）:

| 入口 | 何が起きるか | 塞ぐ場所 |
|---|---|---|
| ① 公開して添付を忘れる | 記事は売れるが PDF が届かない | `note-publish` が記事 dir の PDF を検出したら **exit 9「未完成」**＋添付コマンド提示 |
| ② 添付したつもりで入っていない | 下書き保存／「更新する」は押せてもカードが無い | `note-attach-file --draft-only` は再読込後に要求ファイル名がなければexit 9。`--commit` は再公開後の**ライブ添付リンク数**が0ならexit 9 |
| ③ 本文の全文置換で消す | 既存の添付カードごと消える | `note-update-body` が置換前に本文の `*.pdf` を検出したら**既定で中断** |
| ④ 上記をすり抜けた累積ドリフト | 気づかず放置される | `check-note-attachments`（ソース／ライブ2層）が全量で検出 |

①②③はいずれも**その工程を実行した本人が即座に気づく**位置に置いてある。④は取りこぼしの受け皿。

live 層を CI に載せないのは、**有料エリア内の添付カードが未ログイン HTML に出ない**ため（2026-07-28 実測＝添付済み記事2本とも未ログイン取得で出現0）。**ただし添付の本数は公開 API で取れる**（下記）ので、本数の欠落は土曜の収集の `check-note-public-view`（weekly-collect の note-public-view 段・DN-0852）が見る。ファイル名・中身の確認はこの live 層（要ログイン）の役目のまま。

**`remained_file_num` の意味（2026-09-23 に訂正）**: 有料エリア（「ここから先は N字 / Mファイル」の M）にある添付の本数。公開中の PDF 付き有料 614 本すべてで原稿の本数と一致した。以前「14 ファイル添付済みの記事が 0 を返す」としたのは**無料記事**（R8本試験模範解答例）で、無料記事は有料エリアが無いので 0 が正しく、添付は**公開本文にダウンロードリンク**（`api/v2/attachments/download`）として 14 本出ている。本数は「remained_file_num＋本文のダウンロードリンク数」で数えられる（会員限定は未ログインで数えられない）。

> [!warning] `note-update-body` の全文置換は添付カードを消す
> 本文差し替えは Ctrl+A → Delete → paste で、本文内の PDF 添付カードも一緒に消える。SoT の markdown に添付は無いので paste では戻らない。**2026-07-28、建設部門の送客リンク是正で 196 本を全文置換し、6/16 に添付した PDF カードを失った**（是正作業そのものが商品を壊した）。
> 現在は `note-update-body` が置換前に本文の `*.pdf` を検出し、**既定で中断**する（`--allow-attachment-loss` で明示解除・解除したら反映後に必ず `note-attach-file` で再添付）。画像だけ直すなら `--images-only`。

**きっかけの事故**: 1級土木 一次過去問PDF（¥1,980）が本文で「この記事の末尾に添付」と書きながら、ライブに添付が無いまま公開されていた。PDF 実体（12.2 MB）はビルド済みでローカルにあり、アップロードだけが漏れていた。同型が他2本（1級・2級の直前暗記ノート）。

### 無料プレビューの下限は「記事別」— 書き込みと監査で同じ物差しを使う（2026-08-25 確定）

有料記事の無料プレビューが十分あるかを判定する下限は **記事別** `min(600, max(120, 無料部分の文字数 × 0.5))`。
定義は `scripts/lib/note-live-check.mjs` の `expectedFreePreviewMin()`、長さは同ファイルの `textLen()`（タグのみ除去）で測る。

固定 600 字だけで測ってはいけない。工事概要の直後から有料にする工事別テンプレートのように、
**正常に短いプレビュー**が存在する。実測（1級土木 完全攻略パック 154 本）では 140 本の記事別下限が 600 未満（min 202 / 中央 511）。

> [!warning] 二重基準は「読まれない赤」を作る（実例）
> 2026-08-02〜08-23、`check-note-structure` だけが固定 600 のまま（`note-publish` / `note-update-body` は
> 記事別）で、完全攻略パックの **71 本を CRITICAL に誤判定**。`note-live-audit.yml` が 3 週間赤くなり、
> その赤を読む経路が無かったため放置された。基準を揃えて測り直すと **CRITICAL 71 → 0**
> （BOUNDARY_SHIFT 199 → 270 へ移動しただけで、実体は 1 本も下限割れしていなかった）。
>
> 物差しは 2 つある。**下限**（`expectedFreePreviewMin`）と**長さの測り方**（`textLen` か、空白も落とす `norm()` か）。
> 監査側で新しく長さを測るときは両方を書き込み経路と一致させる。

この基準でも本物の崩壊は捕まる。下限が「ソースが無料と宣言している量の 50%」なので、
`--keep-boundary` で境界が冒頭へ動く事故（2026-07-31）のように比率が大きく崩れれば発火する。
全ロック（40 字未満）は `FULL_LOCK` が別に見る。

### メタゲート: 検査ゼロで PASS を検知する `check-gate-coverage`（2026-07-28 新設）

2026-07-28 に **4 つのゲートが同時に「1 件も検査しないまま緑」** を返していた。「異常0件」と「検査0件」は出力が同じ緑になり区別できないため、事故が長期間隠れる。

| ゲート | 故障 |
|---|---|
| `check-note-structure` | Node `fetch` がプロキシで全滅 → `FETCH_ERR` が INFO 扱いで exit 0（675/675 失敗でも緑） |
| `check-note-site-utm` | `join()` の `\` 区切りをパス正規表現で判定 → Windows の全量実行が常に 0 件 |
| `check-note-republish` / `audit-note-cards` | `article.md` 固定で型別 `article-*.md` を走査せず、建設部門の大半が対象外 |
| `check-note-live-headings` | 全件取得失敗でも「✓ 不整合なし」 |

その陰で**有料記事2本が無料プレビュー0字**、**送客リンク64件がライブでリンク切れ**のまま公開されていた。

`check-gate-coverage` は個々の検査内容に立ち入らず、**ソース走査型ゲートが妥当な件数を拾えているか**だけを見る（走査が壊れれば件数が急減する）。`npm run check-gate-coverage`・`quality:audit:ci`（ci.yml） に配線。故障注入（走査ルートを存在しないパスへ差し替え）で、壊れた側が単体 exit 0 のままメタゲートが exit 1 で捕捉することを実測済み。

**ゲートを書くときの決まり**: 検査対象数と実検査数を必ず出力する／取得失敗が支配的なら exit 1／ファイル判定はパス全体でなく**ファイル名**で行う／note 記事の走査は `/^article(-[^/\\]+)?\.md$/`／外部取得は `fetch` でなく `curl --ssl-no-revoke`。

### 記事の削除: note-delete-note（2026-07-04 実機確定）
- **公開済み記事はエディタからは削除できない**。`editor.note.com/notes/{key}/edit` の右上「・・・」メニューは**「変更履歴」のみ**で削除項目がない（下書きでも編集画面のブロック用「削除」ボタンが紛れて誤操作しやすい）。
- **削除は記事管理ダッシュボード `note.com/notes` から**: 対象記事カードの操作メニュー（・・・）→「削除」→ 確認ダイアログ「削除する」。マガジン収録も自動で外れる。
- ツール: `node scripts/note/note-delete-note.mjs --note <key>`（既定 PROBE）／`--commit`（実削除・account gate＋API消滅検証つき）。複数は `--notes <k1,k2,...>` で 1 回の起動で順に削除する。一覧は無限スクロールで古い記事は先頭ページに無いので、カードが見つかるまで下へ読み進める（2026-10-01・それまでは古い記事が「見つからない」で止まっていた）。
- **note リッチエディタは既存ブロックの移動・削除に強く抵抗**する（プログラム的 marker を剥がす・画像ブロックの scripted 削除が無反応）。**構成変更は「旧note破棄→新規公開で理想順に組む」が確実**（見出し直前への挿入＝native h2 に range→Enter→ArrowUp→座標で+menu は堅牢）。

### マガジンの削除: note-magazine-delete（2026-10-01）
- マガジン編集画面 `note.com/{creator}/m/{key}/edit` の左下「マガジン削除」→「削除する」。収録記事は削除されない。定期購読マガジンは削除できない（廃刊手続き）。メンバーシップ特典に紐づくマガジンは紐付けを外してからでないと消せない（その場合は中断する）。
- ツール: `npm run note-magazine-delete -- --keys m1,m2`（既定 PROBE＝マガジン名と削除ボタンの有無を表示）／`--commit`（削除後に公開 API が 404 になったかを確かめる）。

### PDF 生成の環境依存（2026-07-04 訂正）
- **Mac でハングするのは `magazine-to-pdf.mjs` の Chrome `--print-to-pdf` 経路だけ**。**Playwright `chromium.launch({headless:true})` → `page.pdf()` は Mac で正常動作**する（実例 `scripts/build/generate-anki-pdf.mjs`＝A5赤シートPDF・`--sample` で見本PNG）。カスタムHTML→PDF は magazine-to-pdf でなく `page.pdf()` を使う。

## live 本文整合性検査: check-note-live-headings（URL見出し/空引用/画像欠落・過多/見出し食い違い/太字記号/リンク切れ/割れ見出し/長い見出しの検知網）

note-publish / note-update-body には、SoT どおりに live が反映されない 4 系統の破損があった:

- **URL 見出し化**（2026-07-14・291 本中 7 本）— 旧リンクカード化で URL 単独行が h2 見出しに化けて note ネイティブ目次に URL 露出。原因は (1) Enter 後の embed 変換が非同期なのに盲目 4500ms 待ちのレース、(2) `Set` dedup による重複 URL 未処理、(3) 選択先ブロック種の無検査。共有実装 `scripts/lib/note-cardify.mjs` で根治（毎回 DOM 再クエリ・段落限定選択・カード生成の実測待ち）。
- **空引用**（2026-07-15・5 本）— 複数行 blockquote が paste で中身脱落し「空の引用」だけ残る。note-lint ルール 9（`>` 連続 2 行以上をブロック・`SKIP_NOTE_BQ=1` で回避）で予防し、修復は SoT を単一行 blockquote／平文へ書き換えて再貼付。
- **カード化の打ち切り**（2026-09-24・1 本）— 埋め込みにならない URL（brain-market.com）が先頭の bare URL 段落として残り続け、`cardifyBareUrls` が同じ行を上限 40 回打ち直して終了、後ろの note 記事 URL も素のリンクのまま公開された（`processed=40 cards=0`）。[5e] はカードの有無を見ないので通る。`pickBareUrlIndex` で失敗した出現を飛ばし、カード化されなかった URL を `⚠ カード化されず` として出力するよう修正（DN-0302・`tests/note-cardify-skip.test.mjs`）。
- **見出しの破壊**（2026-09-23・3 本）— 冒頭 CTA の部分更新（`replaceTopCta`）で CTA 文が `h2` になり、直後の見出しが「R」＋カード＋残りの段落に割れた。見出しに URL が無いので URL 見出し検査では拾えなかった（DN-0272）。対策（2026-09-30）: `replaceTopCta`／`insertTopCta` はキーボード入力をやめ、許可タグの段落 HTML（`buildTopCtaHtml`）を対象 h2 の直前へ差し込み、URL 段落を `cardifyBareUrls` で 1 つずつカード化する。保存前に `headingIntegrity` で「対象 h2 が同じ文言のまま 1 つだけ」「編集前の h2 が全て残る」「60 字超の h2/h3 が増えていない」を確かめ、崩れたら保存せずエラー終了する。ライブ側は `check-note-live-headings` の割れ見出し（1〜2 字の段落の直後にカード）と長い見出し（60 字超の h2/h3 が原稿より多い）で拾う。
- **有料境界の後ろに入る冒頭 CTA**（2026-11-10）— 有料記事は最初の h2 の直前が有料境界のことが多く、`insertTopCta` を最初の h2 の直前へ入れると CTA が有料部分に入り、購入前の読者に見えない。`insertTopCta` に `beforeNeedle`（その文言を含む直下のブロック 1 つの直前へ入れる。0 件・2 件以上なら触らない）を足した。無料部分の既存の導線（例: 建設部門の「建設部門のほかの記事・科目別 模範解答は」）を指して使う。
- **太字記号の残り**（2026-09-23・9 本）— 閉じ `**` の直前が約物・直後が文字だと太字にならず `**` がそのまま出る。原稿側は `check-bold-rendering` が note 記事も検査する（下記 content-principles）。
- **本文画像欠落**（2026-07-15・33 本）— paste 前処理が `![](img/xxx.png)` を除去していたため図が live に載らなかった。`scripts/lib/note-images.mjs` で、画像行を一意トークン `〔〔IMG:n〕〕` へ置換して paste→「＋」メニューで実画像アップロード（キャプション=alt）する方式に変更。トークン残存/挿入失敗は保存/公開せず中断。

3 層の防衛網:

1. **書き込みスクリプト内蔵ゲート**: `note-publish.mjs` / `note-update-body.mjs` はカード化後に URL 見出しを修復（`repairUrlHeadings`）・本文画像をアップロード（`insertImagesAtPlaceholders`）し、残存/失敗すれば**保存/公開せず中断**。公開/更新後は public API で本文を自動検証（`assertLiveBody`＝URL見出し/空引用/画像の欠落と過多（重複）/太字記号の残り/存在しないサイト内リンク/原稿の URL が途中で切れたリンク。2026-09-24 に太字記号・画像過多・サイト内リンクを、2026-10-07 に切れたリンク〔`https://coconala.com/servi` がココナラ導線に残っていた〕を追加し、週次スイープだけでなく 1 本ごとの公開直後にも止める）。ネットワーク未達は WARN（手動確認コマンド表示）。共有実装は `scripts/lib/note-live-check.mjs`。
2. **横断スイープ**: `npm run check-note-live-headings` — 公開判定（noteUrl 非空 OR noteStatus=published）の全記事を live API から並列 8 で取得し、10 検査（URL見出し/空引用/画像欠落/見出し食い違い/太字記号/画像過多/リンク切れ/割れ見出し/長い見出し/切れたリンク）で不整合を列挙。割れ見出しは全記事、長い見出し（live の 60 字超 h2/h3 の数 > 原稿の `#`〜`###` の 60 字超の数）は下記の台帳一致記事だけを見る。見出し食い違い（原稿の `#`・`##` のうち先頭のタイトル行を除いたものと live の `h2` を多重集合で比較）・太字記号・画像過多・リンク切れ・切れたリンクは、**再公開台帳と本文ハッシュが一致する記事（301 等価＝旧 `/docs` → 新 URL の張り替えだけの記事を含む）だけ**を見る（原稿を直して未再公開の記事は live が古いのが正常で、要再公開は `check-note-republish`（週次の自動実行なし）と `npm run note-sync-plan` が出す。除外件数は出力する）。BAD≥1 で exit 1。土曜の収集の note-audit 段（weekly-collect・DN-0847）が週次実行する。有料記事は API 本文が paywall で切断されるため画像期待値は「有料境界より前の枚数」、境界が SoT に無い有料は画像検査 skip（PARTIAL）。`--paths` で BAD の article.md パスのみ出力（修復 list 生成用）。
3. **lint 予防**（note-lint）: ルール 8＝無料記事の地の文 200 字以上段落（`SKIP_NOTE_PARA=1`）、ルール 9＝複数行 blockquote（`SKIP_NOTE_BQ=1`）、ルール 10＝同じ画像の重複（2 枚目が CDN 確定せず全文更新が中断する。全件は `check-note-duplicate-images` が CI で同じ判定を当てる）。既存違反はバーンダウン（触った記事から漸次是正）。

```bash
npm run check-note-live-headings                          # 全 published を 10 検査でスイープ（見出し/太字記号/画像過多/リンク切れ/長い見出し/切れたリンクは要再公開を除く）
node scripts/checks/check-note-live-headings.mjs content/note/共通  # パス絞り込み
node scripts/checks/check-note-live-headings.mjs --paths         # BAD パスのみ（list 生成）
```

### 本文画像・PDF 添付の修復手順

- **無料記事の画像欠落**: `node scripts/note/note-update-body.mjs --article <path> --commit`。全文再貼付＋画像アップロードで一括反映。
- **有料 PDF 記事**（`paidBoundary` あり・paid 領域に PDF 添付カード）: 全文置換は PDF 添付カードを破壊するため **`--images-only`**（本文アンカー直後に画像だけ追加・境界/カード不変）を使う。空引用も直す必要がある場合のみ全文 `--commit`（`paidBoundary` で境界保持）→ 破壊された PDF は `note-attach-file.mjs --note <key> --file <pdf> --commit` で再添付。
- 画像挿入が一部失敗しても続行したいときは `--img-lenient`（既定は保存せず ABORT）。
- **メンバーシップ連携記事**（`price=0` だが `is_limited=true` の会員限定＝撤退した会員制の索引/はじめに/入口LP。2026-09-30 撤退後も公開済み 22 本は note 上で `is_limited=true` のまま残るので `memberTrial` を外さない）: 公開設定が3段フロー（`公開に進む → 試し読みエリアを設定 → 更新する`）。`note-update-body.mjs` は `試し読みエリアを設定` を自動検出する。**このボタンが出ず、試し読みラインの画面（「ラインをこの場所に変更」が並ぶ）が直接開く回もある**（実行ごとに変わる）。この場合も同じ判定でラインを置くか中断する（2026-10-05〜・DN-0542。以前は境界の無い無料記事と扱ってラインなしで「更新する」を押し、note 側で確定しないまま「反映完了」と出ていた）。反映後は `[5g]` で「新しい原稿の公開範囲にある文が公開本文に出たか」を確かめ、出なければ FAIL にしてハッシュを記録しない。`notePricing: membership` の記事は**試し読みラインを動かさず更新**（完全会員限定を維持）。**`notePricing: free` の記事は `--trial-line-bottom` か `--keep-member-lock`（意図して全文ロックしている記事＝会員限定の「はじめに」・索引など）を指定しないと保存せず中断する**（2026-09-23〜。指定なしで進むと、誰でも読めていた無料のペルソナ選択ガイドが全文会員限定になった。公開後も無料記事が `is_limited=true` なら [5e] で FAIL）。`note-update-partial` / `note-swap-author-banner` も `--keep-member-lock` を受け付ける。**入口LPの無料プレビューを復旧するときは `--trial-line-bottom`**（ラインを「末尾の1つ手前」に設置＝ほぼ全文を無料プレビュー化）。**罠: ラインを本文の絶対最後に置くと会員限定にする中身が0で無効化され note が全文ロック（bodyLen→0）に戻す**ため、末尾の1つ手前に置く。前後で公開API `body`（無料プレビュー量）を実査すること。

## 記事 frontmatter への公開URL backfill: backfill-note-article-meta

公開マガジンの収録記事 URL を、`content/note/**/magazines/` 配下の各 `article.md` frontmatter（`noteUrl` / `noteId` / `notePublishedAt` / `price`）へ書き戻すツール。note 公開後に「ソース側へ URL を記録する」工程を自動化する（マガジン単位の `verify-note-magazines` に対し、こちらは**記事単位**）。

```bash
node scripts/note/backfill-note-article-meta.mjs            # dry-run（突合結果と埋める予定を一覧表示）
node scripts/note/backfill-note-article-meta.mjs -- --apply # 空フィールドのみ書き込み（既存値は不変）
```

- **突合**: note 公開 API（`magazines/{key}/notes`）の記事名を NFKC 正規化し、ソース `article.md` の H1 見出しと照合（exact → 失敗時は末尾括弧を除いた語幹一致 loose、語幹が一意なときのみ採用）。dry-run で note 実名を併記し誤マッチを目視検査できる。
- **冪等**: 既に `/n/` URL が入っている記事は触らない。新マガジン公開後に再実行すれば差分だけ充足（陳腐化を構造的に防ぐ）。
- **自然に未突合になるもの**: `published:false` の下書きマガジン（note 未公開）、①②等で語幹が衝突するペルソナ R8予想、1ソース÷note複数記事の構造差。dry-run の「未突合」に列挙される。
- 実績（2026-06-11）: マガジン収録 98 記事を backfill。

## 既知の状態（2026-06-11 時点）

- 公開マガジン 26 件（総監系19・建設部門2・1/2級土木5）。`verify-note-magazines` で **SoTズレ 0 件**（公開↔配線↔価格すべて一致）。
- **完全パック（m171222175fac）= 53 記事**（ドキュメント記載「6本」と乖離。決定文書 §1・§2・§4 の前提修正が必要）。
- 解消済みドリフト: R8予想問題集（m6854c7437d4d）= note も **¥3,480** に追従（旧 ¥2,480 ドリフト解消）。建設部門 道路 選択科目（m9e825cfd8348）= **24 記事**登録済（旧 0 件解消）。
- マガジン収録記事の frontmatter URL は `backfill-note-article-meta`（上節）で 98 記事 backfill 済。

**2026-06-15 更新**: 2段ラダー実装で公開マガジン **27 件**（コアパック新設 +1）。**完全パック（m171222175fac）= 122 記事 / ¥14,800**（全14ペルソナ＋精読＋型＋設問3＋R8。受験料¥20,500アンカー入り）。**コアパック（m6e7de5e4ea3d）= 24 記事 / ¥5,480**（型＋設問3＋R8）。設問3バンク= ¥2,980（旧¥2,480ドリフト解消）。`verify-note-magazines` で SoTズレ 0。
