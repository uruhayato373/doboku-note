---
name: note-publish
category: social
description: >
  note.com の有料記事を Playwright で下書き作成→境界検証→公開する Windows 決定的パブリッシャ。Use when user says "note記事公開", "note有料記事を投稿", "note自動公開".
disable-model-invocation: true
user-invocable: true
argument-hint: "--article <article.md path> [--commit] [--schedule YYYY-MM-DDTHH:MM]"
domain: product
---

`scripts/note/note-publish.mjs` を駆動し、note 有料記事を**下書き作成→公開**する。`publish-note`（browser-use=Mac・AIエージェント）の **Windows 決定的 Playwright 版**で、`note-magazine-add` と同じ「システム Chrome（`channel:'chrome'`）＋永続プロファイル（`<auth root>/profiles/playwright-note-profile`）＋proxy＋`ignoreHTTPSErrors`」で会社PCの社内プロキシ（TLS傍受）を越える。

## いつ使うか / どちらを使うか

- **このスキル（Windows可・決定的）**: BK マガジン等の有料記事を Windows から公開する。
- `publish-note`（browser-use=Mac）: LLM バックエンドが必要で会社PCプロキシでは不可。Mac 専用。
- **publishing は意図的にユーザー起動限定**（`disable-model-invocation: true`）。エージェントが勝手に公開しない。決定的フローのためサブエージェント化もしない（原則5）。

## 実行する場所（2026-10-24〜）

CI からの公開・更新（`ops-write.yml`）は廃止した。note への書き込み（公開・本文更新・カバー・タグ・価格・CTA・マガジン収録・添付）は、運営者の依頼を受けたセッションが運営者の Mac の永続 profile で行う。ログインが切れていたら、運営者が `npm run auth:login -- --service note` で入り直す（セッションから資格情報でログインしない）。

## 安全弁（収益アカウントのため必須・崩さない）

1. **account=dobokunote を assert**（不一致は即中断・1記事も触らない。誤公開事故の再発防止）
2. **既定は draft**（下書き保存のみ）。実公開は `--commit` 必須
3. `--commit` でも **有料境界が「試験問題/予想問題」H2 の直前にあるか検証**してからのみ投稿（`boundaryBeforeExam=false` は公開中断）
4. 即時公開後は note 公開ページを実取得し **無料プレビュー/カード/価格** を実体検証。予約投稿では公開前の public API が 404 になるため、公開設定画面の表示日時が指定日時と一致した場合だけ確定する（[[feedback_x_suspension_guardrail]] 偽成功ガード）

## 使い方

公開できる記事を探すときは、先に `npm run note-unpublished` で未公開の記事と足りないもの（表紙の指定・hashtags・有料の価格と境界）を出す。公開状態の正本は frontmatter の `noteId`・`noteStatus`（content/registry/ は note を持たない）。日付や運営者の判断で止めている記事かは、backlog のカードで確かめる。

```
node scripts/note/note-publish.mjs --article <article.md path>          # 下書き作成のみ（既定・安全）
node scripts/note/note-publish.mjs --article <article.md path> --commit # 即時公開（境界検証ゲート付き）
node scripts/note/note-publish.mjs --article <path> --commit --schedule 2026-06-20T07:00 # 予約投稿（JST）
```

- カバー/タグは記事と同じ年度dir の `img/cover-<type>.png` / `hashtags-<type>.txt` を自動解決（`article-II1.md` → `cover-II1.png`/`hashtags-II1.txt`。無ければ `cover.png`/`hashtags.txt`）。
- 価格・有料/無料は frontmatter `notePricing`/`price`。`notePricing: paid` かつ `price>0` で有料設定。
- **予約投稿（時間ずらし可）**: `--schedule "YYYY-MM-DDTHH:MM"`（JST）で即時公開でなく予約公開（note は現在 無料で予約可）。無料記事でも公開設定画面で日時設定→日付→時刻→「予約投稿」を操作。**画面の表示日時が指定日時と一致しなければ下書きに退避して exit 3**。note の時刻選択肢にない分は指定しない。予約 UI selector は `publish-note/references/scheduling.md` 由来。

### マガジン一括（バッチ）

1マガジン分（`article-*.md` 全部）の公開は **`note-publish-magazine`** を使う（1記事ずつ `note-publish --commit` を直列実行・**冪等**〔frontmatter に noteUrl あればskip〕・1記事最大2回試行・失敗で停止→再実行で再開・公開順 R03→R08-yosou × II1→II2→III）。**偽成功ガード（2026-07-01）**: 即時公開分は「noteUrl が書けた」だけで OK とせず、書き戻した noteId が note API で実在するか照合し、確定 404（幻 id）なら fail 停止する（工事82-87 が fail=0 のまま未公開だった再発防止）。**連続投稿スロットル対策（DN-0118・2026-08-22 実測）**: 即時公開31本目以降で「投稿する」が完了しなくなる現象を確認（20分待機で解消）。既定で**25本(`--batch-size`)ごとに20分(`--cooldown-minutes`)自動クールダウン**する（予約投稿時は対象外）。**バッチ完了後は必ず `npm run verify-note-status`**（fm=published↔ライブ404 を検出）で全件確証してから完了報告する。公開前の単品価格揃えは **`note-price-sweep`**（frontmatter `price` を一括スイープ・既定 1980→500・CRLF保持）。

```
node scripts/note/note-price-sweep.mjs --dir <magazineDir> --commit          # Step1: 価格スイープ（→ pathspec commit）
node scripts/note/note-publish-magazine.mjs --dir <magazineDir> --commit     # Step2: 18記事を直列公開（→ writeback を pathspec commit）
# 明示リスト＋時間ずらし予約投稿（無料記事16本など）:
node scripts/note/note-publish-magazine.mjs --list <manifest.txt> --schedule-start 2026-06-20T07:00 --interval-hours 24 --commit
```

無料記事（`article.md`）や対象を厳密に絞るときは `--pattern article.md` / `--list <manifest.txt>`（1行1パス・# コメント可）。**時間ずらし予約投稿**は `--schedule-start "YYYY-MM-DDTHH:MM"` ＋ `--interval-hours N`（既定24・slot i = start + i×interval・TZ非依存）。長尺（18記事≈25分）なので `run_in_background` ＋ article-1 watcher で早期検証推奨。BK マガジン公開の全体パイプライン（sweep→publish→create→cover→add→attach-pdf→SoT→verify→push）は [[project_pe_construction_bk_magazines]] が真実源。**PDF 添付（`note-attach-pdf`）は 1日100件のアップロード上限あり＝1日最大5マガジン**に注意（記事公開の画像 eyecatch は別枠）。

## 自動化される工程 / 手動の例外

| 工程 | 自動 |
|---|---|
| account ゲート / 新規エディタ / カバー(eyecatch) / タイトル / 本文(ClipboardEvent paste・markdown変換) | ✅ |
| 価格（Shadow DOM `input#price` を JS setter で上書き） | ✅ |
| タグ（公開設定パネルの「ハッシュタグを追加する」→type+Enter・先頭30） | ✅ |
| **有料境界**（有料エリア設定画面で「試験問題/予想問題」H2 直前の「ラインをこの場所に変更」を DOM順で特定→クリック→検証） | ✅ |
| **リンクカード化**（CTA の URL 単独行） | ✅ 自動（type 方式） |

### リンクカード化の仕組み（type 方式・2026-06-15 確定）

note の埋め込み検出は **`keyboard.type`（実入力）で起動し、synthetic な `ClipboardEvent` paste では起動しない**（v1〜v5 の paste/Enter 系は全失敗、v6/v7 の type で確定。真実源 `.claude/knowledge/reference/note-api-verification.md` L101「URL単独行で入力→Enterでリンクカード化」）。

実装（step 6）: 本文を bulk paste すると URL はプレーン文字列になるので、各 URL 行を **Range API で選択 → `Delete` → `keyboard.type(url)` → `Enter`** で「その場」をカードへ置換（周囲テキストは保持）。[[feedback_note_link_card]] 準拠（カードの方が CTR 高い）。

## 既知の限界・運用

- 1記事ずつ実行（バッチは呼び側でループ）。既定の `/new` で予約に失敗したときはログの editor URL から noteId を取り、`--use-draft <noteId>` で同じ下書きを再利用する。既に作った重複下書きは `note-delete-note.mjs --list-drafts` で同定して削除する。
- **PDF 付きの記事は公開してから添付する**（`note-publish --commit` → `note-attach-file --commit`）。下書きへ先に添付して `--use-draft` で公開すると、本文の貼り直しで PDF カードが消える（2026-12-02 に約 1 時間 PDF なしで販売・DN-1357）。そのため PDF 添付のある下書きを再利用しようとすると、何も変えずに exit 3 で止まる。公開後の `[14]` は記事 dir に PDF があると公開ページの添付を作者として数え、0 件なら exit 9（添付を終えれば exit 0）。
- **冪等**: frontmatter に `noteUrl`（https）があれば**スキップ**（バッチ再実行で重複公開しない）。公開成功時に `noteUrl`/`noteId`/`notePublishedAt`/`noteStatus`（published／予約=reserved）を**当該 article.md frontmatter へ自動記録**。
- スクショ: `.tmp/np-boundary.png`（境界画面）/ `.tmp/np-final.png`（最終）。
- 公開後 URL は記事 frontmatter `noteUrl`/`noteId` と `note-magazines.ts`（マガジン全記事公開後に `published:true`）へ反映する（[[feedback_no_price_in_mdx_body]]・真実源 `src/lib/note-magazines.ts`）。

## 参照

- `scripts/note/note-publish.mjs` — 本体
- `.claude/skills/publish-note/` — browser-use 版（Mac・手順の元）。本スキルはその Windows Playwright 版
- `.claude/skills/note-magazine-add/` — 公開後のマガジン収録（別操作）
- `.claude/knowledge/reference/note-api-verification.md` — 公開状態の実体検証
