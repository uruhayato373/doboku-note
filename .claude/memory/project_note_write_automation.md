---
name: project_note_write_automation
description: "noteの書き込み(編集・公開・収録・価格・全文置換)の自動化はPlaywright+システムChromeで確立。スキル群の索引、CTAインフラ(note-magazines.ts/magazine-placement.ts)を含む／noteは記事単位で同期(本文・カバー・タグを1記事1回)。反映と判定は土曜のMacの収集(weekly-collect の note-sync・note-sync-check 段)。ライブ照合の正しい方法(API body+embedded)とCTAドリフトの教訓を含む"
metadata:
  type: project
---

note.com の**書き込み（編集・保存）自動化が実機で確立**（2026-06-10、R8予想問題集で実証成功）。

**鍵となった解決**: Playwright 組み込み Chromium だと Google/note に bot 判定されログイン不可（「安全でないブラウザ」）。**`channel: 'chrome'`（システム Chrome）＋ `--disable-blink-features=AutomationControlled` で `navigator.webdriver=false` 化**して突破（publish-x と同じ方式）。App-Bound 暗号化の cookie 抽出は不要。会社 PC でも動く（Mac 限定でない）。

**構成（真実源: `docs/reference/note-api-verification.md`）**:
- **読み取り**: `npm run verify-note-magazines`（note public API `/api/v2/creators/{name}/contents?kind=magazine`・`/api/v1/magazines/{key}/notes`）。SoT `note-magazines.ts` と突合。`curl --ssl-no-revoke`（会社プロキシ失効回避）必須。
- **書き込み**: `npm run note-edit-session -- <key>`（ヘッド付き Chrome・永続プロファイル `.local/playwright-note-profile`、初回のみ手動ログイン・パスワード非接触）。
- **マガジン編集**: `https://note.com/{user}/m/{key}/edit` フォーム（`input[type=text]`=タイトル / `textarea`[0]=説明 / `textarea`[1]=アピール / `input[type=number]`=価格 / ボタン「更新」）。**制約: タイトル≤約30字、アピールポイント≤250字**（超過で更新ボタンが disabled=保存不可）。
- **記事価格変更**: `editor.note.com/notes/{key}/edit/` →「公開に進む」→ `input[placeholder="300"]` に価格 → 「有料エリア設定」→「更新する」。再公開フロー。
- **注意**: fill() だけでは更新ボタンが有効化しないことがある→ input/change イベント明示 dispatch ＋ `isDisabled()` 確認後にクリック。保存後は必ず note API で price/title 実体検証（更新マガジンは page1 先頭へ移動）。YAML 注入は heredoc 内 `new RegExp` が壊れるためリテラル正規表現で別ステップ→JSON 経由。

**R8 実績（2026-06-10 ライブ反映済）**: マガジン m6854c7437d4d を ¥2,480→**¥3,480**・タイトル「2026最終予想」・横断フラッグシップ訴求へ。6記事を各 ¥500→**¥700**（セット¥3,480 < 単品¥4,200=17%OFF整合）。

**SoT 一本化（2026-06-10 移行開始）**: マガジン設定の真実源を **`note掲載文.txt`**（■ タイトル/価格/説明/アピール＋機械ブロックの setPrice/articlePrice）に統一。`scripts/lib/note-meta.mjs`（共有パーサ）＋`npm run note-meta-lint`（文字数ゲート 30/400/250）＋`npm run note-meta-to-txt`（_meta→txt 変換）を新設。全33本 txt 化＆lint 緑化。`note-edit-magazine` は `--dir`/`--txt` で note掲載文.txt を読む。**未完**: `_meta.yaml` 全廃（civil-keiken/pe-essay/pe-note-plan 等 authoring 系スキルが _meta を SOP 参照中→txt 生成へ改修してから削除。完全パック _meta は includedMagazines/relaunchPlan 保持で残置）。

**収録追加の自動化（2026-06-15 新設・実証）**: `note-magazine-add`（`scripts/note/note-magazine-add-articles.mjs`・`npm run note-magazine-add`）で「既存記事を別マガジンへ収録」を自動化。**追加対象は note 公開API差分で自動算出**（`toAdd=(--from群 ∪ --notes)−ターゲット現収録`・冪等）。確定フロー＝記事ページ「記事を追加」ボタン→ダイアログ「記事を追加」（全マガジン一覧・各行 追加/追加済 トグル）→ターゲット行直後ボタンで判定→押す。**Windowsで実証**（channel:'chrome'＋ignoreHTTPSErrors でプロキシ越え。本セッションで一度「Mac必須」と誤判断したが line 12 のとおり会社PC可が正）。安全=既定dry-run/`--commit`で実行/`--limit 1`で1件確認/追加後API検証。一過性のダイアログ未展開で取りこぼし→同コマンド再実行で冪等回収。

**記事本文の自動編集の限界（2026-06-15 実証）**: note 記事本文は **ProseMirror**。**新規挿入は自動化で安定**＝URL単独行→Enterで**リンクカード化**／`## `→H2見出し／空段落への新規入力（下段セクション＋カードの挿入に成功）。一方 **既存段落の上書き編集は不安定**＝triple-click/Shift+click 選択→打ち直しが**過剰選択・段落併合・ロケータ陳腐化**を起こし、見出しと本文がmergeするなど破損する。ロードマップ(n3d73729e6cc7)の価格書き換えで実証（公開はせず＝ライブ無事だが下書き破損）。**結論: 既存記事の価格・本文の書き換えは手動が安全。自動化は「新規カード/セクション挿入」に限定。** さらに重要: **公開済み記事は「一時保存」では下書きが保持されず（再オープンで公開版がロードされる）、変更は「公開に進む→更新する」＝即公開でしか反映されない**＝安全プレビュー不可。よって公開済み記事の自動編集は「即公開」前提となり、上書き編集の不安定さと相まって実質不可（2026-06-15ロードマップ更新を断念＝記事は無傷で未更新のまま）。

**マガジン新規作成（2026-06-15 実証・note仕様の罠）**: ①**quick-create**（記事の「記事を追加」ダイアログ→「マガジンを新規作成」＝タイトルのみ）は**無料マガジン専用で、後から有料に変換できない**（編集画面の販売価格が「0円」静的＝価格入力欄なし）。②**有料マガジンは必ず `https://note.com/magazines/new`**（/magazines/all の「マガジンを作る」）→**「有料(単体)」選択**で価格欄(number 100〜100,000)＋アピール欄が出現→title/説明/価格/アピール/**カテゴリ(必須・select。技術士系は「キャリア」)**を埋め「作成」。フィールドは可視要素を選んで fill（getByPlaceholder.first()は不可視を掴むことがある）。作成は標準作成で記事自動収録なし→収録は note-magazine-add で別途。実績: コアパック m6e7de5e4ea3d を¥5,480で作成。

**有料記事のフル自動公開（2026-06-15 確立・実証）**: `note-publish`（`scripts/note/note-publish.mjs`・skill `social/note-publish`・disable-model-invocation＝ユーザー起動限定）で note 有料記事を**下書き作成→公開**まで全自動。channel:chrome＋永続プロファイル＋proxy＋ignoreHTTPSErrors（**Windows可**）。自動工程＝カバー/タイトル/本文(ClipboardEvent paste・markdown変換)/価格(Shadow DOM `#price` を JS setter)/タグ/**有料境界**/**リンクカード化**/公開。**有料境界の自動化を初実装**（既存 publish-note が punt＝scheduling.md「自動化未確定」）＝有料エリア設定画面で「試験問題/予想問題」H2直前の「ラインをこの場所に変更」をDOM順特定→`boundaryBeforeExam`検証ゲート（NGなら公開中断）。**リンクカード化は `keyboard.type` 方式が正解**＝note の埋め込み検出は**実入力で起動・synthetic ClipboardEvent paste では起動しない**（paste/Enter系 v1〜v5 全失敗→v6/v7 type で確定。実装＝bulk paste後の各プレーンURL行を Range選択→Delete→type→Enter でその場カード化。L27 の「新規挿入は type で安定」を skill 化）。安全弁＝account=dobokunote assert／既定draft・`--commit` のみ公開／公開前境界検証／公開後 実体検証（無料プレビュー/価格/ペイウォール）。**実証: BK-02 R03 II-1 を¥1,980でライブ公開（n11bf14f07563）・全項目検証OK**。→「note投稿＝Mac必須」（browser-use固有）は覆り、Windowsで記事のフル新規公開が可能。横展開＝BK-02残17＋BK-03〜11、全18記事公開後にマガジン published:true。

**予約投稿（時間ずらし）対応（2026-06-17 追加・selectorは要first-run検証）**: note の予約公開は**現在は無料**（旧「プレミアム加入者のみ」は撤回・scheduling.md/SKILL.md是正済）。即時公開のみだった `note-publish.mjs` に **`--schedule "YYYY-MM-DDTHH:MM"`(JST)** を追加＝即時「投稿する」の代わりに 日時設定→日付→時刻→「予約投稿」を操作。**安全弁=日時をUIで確定できないときは即時公開せず下書きに退避**（誤即時公開防止）。バッチ `note-publish-magazine.mjs` に **`--schedule-start`＋`--interval-hours`(既定24)** で stagger 割当（slot i=start+i*interval・TZ非依存 wall-clock 加算）、**`--list <manifest>`** で対象明示選択（B系統hold/BK混在を除外）、`--pattern` で article.md 対応。無料16本マニフェスト=`.claude/state/note-publish/pe-construction-free-16.txt`（commit c7e4a9e4a）。構文/stagger計算/--list dry-runは検証済だが**予約投稿UIのselectorは未実走＝初回 .tmp/np-sched-*.png で要確認**（安全弁で誤公開はしない）。[[project_pe_construction_secondary]]

**関連の発見**: 完全パック m171222175fac は当初**実53記事/5ペルソナ＋横断全部**（ドキュメント「6本/3ペルソナ」は誤りだった）。マガジン構成は2段ラダー（記述式コアパック¥5,480＋全記事パック¥14,800）に決定。**2026-06-15 に9ペルソナ63記事を収録し 53→116（全14ペルソナ完備）。残=精読の収録（計算問題同梱の是非）＋¥14,800改定**。真実源 [[project_revenue_diagnosis_2026_06]]・[[feedback_essay_char_limit]] と `docs/note/技術士総監/総監マガジン構成_決定2026.md`。

**公開済み記事の「全文置換」更新は自動化できる（2026-06-24 実証＋本番化・L27の「実質不可」を更新）**: L27 が不可としたのは**既存段落のin-place上書き**（triple-click選択→打ち直し＝過剰選択・段落併合で破損）。一方**本文を丸ごと差し替える全文置換は安定**＝①`Ctrl+A → Delete でエディタを空にしてから` ClipboardEvent paste（**空エディタへのpasteは成功・選択状態のまま置換pasteは無音失敗**＝note-publish が /new 空エディタで成功するのと同条件）→ ②paste直後に probe文字列がDOMにあるか検証（無ければ中断＝空更新事故防止）→ ③URL行を type方式でカード化 → ④**同一セッション内で**「公開に進む→（有料は境界保持）→更新する→更新通知いいえ」。**`note-update-body.mjs` の2実バグを修正・本番化（2026-06-24）**＝(a) Ctrl+A後 Delete せず paste＝置換が無音失敗→**Delete で空化してから paste＋probe検証**、(b) 下書き保存(autosave)のみで「更新する」を踏まず公開済み記事に未反映（autosaveはbrowser close で破棄）→**`--commit` で publish フロー（note-append-cta:144-219 移植）を実行**。既定は dry-run、実反映は `--commit` 必須。有料記事は `試験問題|予想問題` H2直前へ境界再設定し検証（`--keep-boundary`/`--boundary-h2`）、無料記事は境界処理を飛ばす（有料エリア設定ボタン有無で自動判定）。先行実証＝使い捨て `.tmp/note-retype-body.mjs`（無料専用）で civil 導線5本＝L1総合案内(n296a88f64ac2)+土木もくじ(n4fde0f62dc20)+1級AI(n8b0e42784742)+2級全体像(n27455b88bcd5)/受験資格(n6e6db14f4dfc) をライブ反映、全件 note API v3 body で PASS 検証（旧プレースホルダ消失・新文字列出現を確認）。真実源 docs/reference/note-api-verification.md。無料記事は有料境界処理不要で単純。[[project_note_write_automation]]

**How to apply**: note の編集自動化は確立済だが、書き込み（保存）は note 規約・bot 検知リスクがあるため「自動で編集→保存前に値の読み戻し検証＋ボタン有効化確認→保存→API実体検証」の安全段階を踏む。単発少量なら手動も可。定型大量（全記事パック relaunch で多マガジン編集等）は本環境で自動化する価値あり。

## 統合: note 書込み自動化スキル群の索引（旧 note_write_skills_index / publish_note_skill）
役割分業（`social/`）: `note-magazine-create`（新規作成）→`note-magazine-cover`（見出し画像）→`note-publish`（下書き→公開・有料境界）→`note-magazine-add`（既存記事を収録）→`note-attach-pdf`（印刷PDFカード添付）→`note-edit-magazine`（設定＋単品価格）。読取照合 `npm run verify-note-magazines`（note-magazine-sync スキルは 2026-10-25 に外した）。**全て `disable-model-invocation: true`（ユーザー起動限定）＋サブエージェント化しない**（決定的フロー）。channel:'chrome'＋永続プロファイル＋proxy＋ignoreHTTPSErrors（Windows でも可）。安全弁＝account=dobokunote assert・既定 dry-run/draft・`--commit` のみ実行・実行後に note 公開 API で実体検証。真実源 `docs/reference/note-api-verification.md` と skills-guide（social 節）。旧 `publish-note`（browser-use CLI・Mac 前提・stats47 移植）は Playwright 版に置き換わっており、「投稿＝Mac 必須」は browser-use 固有の話。

## 統合: note 有料マガジン CTA インフラ（旧 note_magazine_infra）
SSoT `src/lib/note-magazines.ts`（マガジン定義）＋`src/lib/magazine-placement.ts`（slug→マガジン）。公開時は `noteUrl` を埋めて `published:true` にするだけで全配置先（pillar/keyword/r0X-essay-*/r0X-secondary/mlit 白書ハブ等）に CTA が自動表示（UTM: utm_source=doboku-note/utm_medium=referral/utm_campaign=note-magazine/utm_content={slug-prefix-stripped}-{position}）。`public/llms.txt` で AI 検索導線。落とし穴: MagazineInlineCard/SidebarCard は aspect-square クロップ→カバー（1280×670）の中央630×630 に主要要素を置く／`exactOptionalPropertyTypes:true` で `price?: string` に undefined を渡せない（条件 spread）／MDX の `<SeeAlso items={[...]} />` 誤用は 500 エラー（"Cannot destructure property 'auth'"）で SeeAlso は単体、リストは RelatedKeywords か bullet。サイト CTA の発火条件は [[reference_site_magazine_cta_firing]]。

## note記事同期（旧 project_note_article_sync）

2026-09-29 から note の公開記事への反映は**記事単位**。種類別（本文だけ・カバーだけ・タグだけ）に流すと同じ記事を何度も「更新する」ことになる、という運営者の指摘で作り替えた（PR #700→#701・#702）。

- 反映計画: `scripts/lib/note-sync-plan.mjs`（`npm run note-sync-plan`）。部品 body/cover/tags と、止まっている理由（aborted・trial-guard・image-missing・boundary・meta）と直し方
- 1 記事 1 回の更新: `note-update-body --sync`（計画から部品を決める）/ `--parts cover,tags`（明示）。本文を触らない記事は有料境界・試し読みラインを動かさない。`note-update-cover` は廃止
- 週次: 土曜の Mac の収集（`scripts/ops/weekly-collect.mjs` の後段・2026-10-24〜・DN-0817）の note-sync 段が収集用 worktree `.claude/worktrees/weekly-collect` で `note-sync-routine --max 80` を回す（配布 PDF は Drive から取り寄せ・マガジンのカバーも登録・`data/note/sync-log.json` に記録して develop へ push）。続く note-sync-check 段が `check-note-sync`（公開 API）で反映を照合する。旧 launchd `com.doboku-note.note-sync` と CI `note-sync-live.yml` は 2026-10-24 に廃止。題名・価格のずれの印は前段の note-audit 段（公開 API・2026-10-25〜・DN-0847）が付ける。急ぐときは運営者が端末で `node scripts/ops/weekly-collect.mjs --only note-sync`
- 台帳: カバーの記録は `note-republish-hashes.json` の `coverHashes` / `magazineCovers`。meta・asset からカバーは外した。見た目を変えたら `note-cover-tokens.json` の `designVersion` を上げる
- 会員特典マガジン内の無料記事は frontmatter `memberTrial: bottom|lock` で公開範囲を決める

**Why:** 9/28 のカバー一括差し替え 699 本のうち 286 本は本文の変更も未反映で、二度更新が必要だった。

**How to apply:** note を直したら原稿を develop へ入れるだけでよい（週次が反映）。急ぐ記事だけ `note-update-body --sync --article <path> --commit`。反映状況の質問には管理画面 `/content/note-sync` か `npm run note-sync-plan` を見て答える。DN-0360 が完了条件（`check-note-sync` exit 0）を持つ。序章 n3eb135ebdff7 は DN-0271（有料ラインの位置の判断待ち）。関連: [[reference_note_cover_v5_rollout]] [[project_asset_audience_routing]]

## 統合: ライブ CTA ドリフトとライブ照合（旧 note_live_cta_drift・2026-06-18 監査）
- 構造: 無料記事を先に公開→funnel CTA を後付け配線（ソース更新）→`note-update-body` 等で再投稿しないとライブに反映されない（ソース→ライブ非同期）。`audit-note-funnel` はソース構造しか見ず「ドリフトなし」と出る→**`audit-note-funnel --live`（D5）**が note API body＋embedded でライブ反映を機械検証（低速のため CI には含めず月次/手動・修復は `note-append-cta`）。配線後に公開した建設部門・2級は健全、最もリッチな源を持つ総監がライブ最弱という逆転が起きた。
- **ライブ照合の正しい方法**（会社PCプロキシ下でも可）: `curl --ssl-no-revoke https://note.com/api/v3/notes/<noteId>` の **`data.body` + `data.embedded_contents` のみ**を見る（CTA は単独行 URL＝リンクカードで embedded_contents に入り body テキストに出ない→body-only は全部✗の誤判定、JSON 全体 grep は自動レコメンドを拾う偽陽性）。パック指紋: コア `m6e7de5e4ea3d`／完全 `m171222175fac`／R8予想集 `m6854c7437d4d`。
- 修復ツール: `note-append-cta`（末尾追記・`--after`/`--before-first-h2`/`--boundary-h2`/`--keep-boundary`/`--force`/`--save-only`・冪等・dry-run 既定。挿入は直後ブロックのスタイルを継承するので段落が続くアンカーを選ぶ）、全文置換は `note-update-body --commit`（1バッチ7-8本か background 推奨・事前に origin/develop の最新へ揃える）。有料記事は保存時に有料境界を再設定し paywall 保持を検証。教訓: 新規回遊エージェントは作らない（機械的ライブ検証で足りる）。
- R8予想有料6本のソースには未差替 placeholder「（マガジン公開後にURL反映）」が残る一方ライブは R8集カード反映済み＝ソースが古いので、現ソースで再投稿するとカードを失う（書戻し済みか要確認）。
