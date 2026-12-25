---
name: reference_note_update_body_gotchas
description: "note 公開済み記事のライブ反映（note-update-body / note-append-cta / note-update-partial）の非自明な罠。「完了」でも未反映・blockquote脱落・境界の移動と全ロック・会員記事の試し読みライン・[5e]偽陰性・URL切れ・画像のCDN確定・PDF差し替え・doboku-note.comのカード化失敗・一括反映・監査の偽陽性"
metadata:
  type: reference
---

手順の正本は `.claude/knowledge/reference/note-api-verification.md` と `.claude/skills/publish-note/references/update-mode.md`。一回限りのスクリプトを書く前に既存の CLI（全文置換 `note-update-body`・末尾追記 `note-append-cta`・部分更新 `note-update-partial`）を使う。

## 有料境界・試し読みライン（全ロックと無料化の事故）
- **有料エリア設定／試し読みのビューに入ったら、必ずラインを再設定してから更新する**。素通りで「更新する」と境界が先頭へリセットされ全ロック（2026-07-24、価格スイープで 58 本）。防衛は `note-article-price-sweep` のガード（`--allow-boundary-risk` で上書き）・`check-note-boundary`（pre-commit/CI）・`check-note-structure`（ライブ突合・誤検出は `.claude/config/note-structure-allow.json`）。修復は `note-update-body --commit`。
- **`--keep-boundary` は本文が 1 文字も増減しない更新と末尾追記に限る**。ブロック数が変わると境界が冒頭へ動き、正常終了する（2026-07-31）。CTA・段落を足すなら `--boundary-h2 "<境界H2>"`。無料プレビュー 600 字未満は FAIL、全件は `check-note-structure` の `FREE_PREVIEW_COLLAPSE`。
- `note-append-cta` の末尾追記で、境界が「試験問題/予想問題」H2 でない有料記事は ABORT → `--keep-boundary`。
- **会員限定・特典マガジンの記事**（price 0・is_limited）は「公開に進む → 試し読みエリアを設定 → 更新する」の段になる（ラインの画面が直接開くこともある）。既定はラインを動かさない。無料プレビューを出すのは `--trial-line-bottom`（末尾の 1 つ手前。**絶対の末尾に置くと会員限定の中身が 0 で全文ロックに戻る**）か frontmatter `memberTrial: bottom`。試し読み UI を操作する一時スクリプトは安全分類器に止められるので正規ツールを使う。ライン位置を変える更新の前後は、必ず未認証の視点で公開 API の本文量を実査する。
- 無料の会員特典記事がラインを引かずに更新され全文会員限定になった事故がある（2026-09-23）。今は指定（`--trial-line-bottom`／`--keep-member-lock`）が無いと中断し、公開後 is_limited なら FAIL。

## 「完了」「OK」でも反映されていない／壊れている
- 下書きにだけ入り公開版が旧版のまま: ABORT 後は下書きに追記が残り、次の実行が「既に存在」で skip する。公開 API に無ければ `--save-only --allow-draft --keep-boundary --text x --url <URL> --commit` で下書きを公開する（先に編集画面で下書きの中身を確かめる。`--force` は再追記で重複）。
- `[5e]` は構造の崩れしか見ない。新しい原稿の文・リンク先が公開本文に出たかは `[5g]`（`[5g]` の WARN や「材料が無い」は手で確かめる。公開 API の本文に新しい文字列があるか）。
- 原稿の URL が公開本文で途中で切れることがある（`coconala.com/servi`）。`assertLiveBody` が FAIL にする。直し方は全文置換。台帳側の発見は `npm run content-ledger -- --refresh-cta` の `missing`。
- `[5e] FAIL: 画像欠落(live=0)` は有料記事では偽陰性になる（公開 API は無料部分しか返さない）。`[4.4] 確定=N/N` と `[5c] 更新する` が通っていれば公開は成功。認証済みでライブを開いて画像と paid wall を確かめ、`recordPublishedHash`（`scripts/lib/note-republish-hash.mjs`）で drift を解消する。
- 有料領域の末尾 CTA は公開 API で実査できない。無料記事は `body.includes` で実査できる（制御文字を除いてから JSON.parse）。

## 本文の変換の罠
- **複数行 blockquote は paste で中身ごと消え空の引用が残る**。単一行に分割するか平文にする（`note-lint` ルール9・回避 `SKIP_NOTE_BQ=1`）。反映後は API で実査。
- 本文画像は `scripts/lib/note-images.mjs` が自動アップロードする。**有料 PDF 記事は全文置換が添付カードを壊す**ので `--images-only`。壊したら `note-attach-file` で再添付。
- URL の cardify は `scripts/lib/note-cardify.mjs` を必ず使う（旧実装は URL が隣の h2 に打ち込まれた。コピペ再導入禁止）。検査は `npm run check-note-live-headings`。
- `note-append-cta --before-first-h2` は毎回パックのカード直後へ入る。「添削→骨子」の順にしたいときは骨子→添削の順に入れる。
- 冒頭 CTA の部分更新（`replaceTopCta`/`insertTopCta`）は CTA 文を h2 にし直後の見出しを割ることがある（DN-0272）。live で打った CTA の導入文も H2 になりうる。走査は「60字超の h2/h3」「1〜2字の段落の直後にカード」。
- OGP カード（figure atom）は DOM 操作では消えない。`note-update-partial` の `removeBlock`/`replaceCard` を使う（`note-append-cta` は追加専用）。
- 有料→無料の記事タイプ切替は、UI が「無料」でも API が `is_limited:true` を返す状態がある。自動 toggle せず手動 UI。
- リンクカードの後ろの空段落は note が保存時に足すので消しても戻る。
- 読み込みが遅いと `account != dobokunote` で止まるがログイン切れではないことがある（`node scripts/ops/playwright-auth.mjs status --service note`）。

## カード化は doboku-note.com だけ失敗する（2026-06-30 確定）
note 内部 URL も一般の外部 URL もカードになるが、doboku-note.com だけ figure が増えない。UA 遮断・og:image・URL キャッシュは原因でないと切り分け済み。仮説（未確定・断定しない）は Cloudflare のボット保護。詳細は update-mode.md、棚卸しは `npm run audit-note-cards`。

## タグ（note-sync-tags）
autocomplete が初回 Enter を飲み、タグが連結して赤枠になる（2026-07-23 修正済）。会員限定記事は入力が受理されても chip が増えず ABORT する → 編集画面で hashtags.txt を手でコピペ。noteId が `TBD` は未公開なので先に公開する。

## 画像の CDN 確定タイムアウト
- 会社 PC（プロキシ）や Mac では既定の待ちを超える。`NOTE_IMG_SETTLE_MIN_MS` / `NOTE_IMG_SETTLE_PER_IMG_MS` で延長（例 240000/60000〜420000/180000）。中断は保存しないので live は壊れない。バッチの前に 1 本 dry-run。
- **毎回 1 枚足りないときは延長せず単発で再実行する**。blob 待ちではなく挿入した画像が消えていた（再実行で 3/3 通過）。
- 有料記事は「保存しない」で抜けてもエディタに全文置換＋添付削除の状態が残る。再実行前に添付の有無を確かめる（[[feedback_platform_only_artifacts_destroyed_by_bulk_ops]]）。

## 配布 PDF の差し替え・追加
- **`--reattach-pdf` は `--commit` なしでも PDF をアップロードする**（日次の枠を消費し、下書きは差し替わる）。dry-run したら同じ記事を必ず本番反映する。
- `--reattach-pdf` は今ついている添付の貼り直しだけ。新しい PDF は `note-attach-file --force`。
- `note-attach-file --force` は直後の再公開で境界検証 NG（exit 8・公開側は無事）になりやすい。数分（10MB 級は 3〜4 分）待って `--force` なしで打つと再公開のみで通る。
- 上限の台帳 `note-attach-done.json` には `note-attach-file` のアップロードが載らないので手で足す。
- バンドル記事（記事の追加が大量）は「公開設定ページに到達せず」で ABORT することがある。手で「更新する」を押す。

## 一括反映
- 1 記事 1 プロセスのループで流す。`--list` で数十本流すと 1 件の失敗やメモリ不足でブラウザが落ち連鎖失敗する（分けるなら 10 本ずつ）。
- 中断した記事は `.claude/state/note-update-aborted.json` に載り以後 skip される。ライブ実査で無事を確かめてから `--force-retry`（放置すると FULL_LOCK が何週間も残る）。
- 空きメモリガードは `DOBOKU_PW_MIN_FREE_MB=800〜1024`。
- worktree には配布 PDF（git 管理外）が無く PDF 添付記事は中断する。メインから `rsync --include='*.pdf'` で持ち込む（正規は note-sync.sh が Drive から取る）。
- note のログイン切れは auth:refresh で戻らない。運営者が `npm run auth:login -- --service note`。
- 公開 API でカードのリンク重複を数えるときは `data-src` の数（1 カードに同じ URL が 3 回出る）。

## live 監査（note-live-audit）の偽陽性
- `noteStatus: reserved` は go-live 前で API が本文もタグも返さない（checker は対象外。go-live 後は `verify-note-status --fix`）。
- `check-note-structure` の有料 probe は、無料側に同じ文があると PAYWALL_LEAK になる（無料部分に無い行から選ぶよう修正済み）。
- 未マージ branch で配信した記事は develop の frontmatter が draft で偽赤。API で実体を確認して frontmatter だけ develop に取り込む。
- `check-note-attachments:live --only` は PDF を約束する記事だけが対象。対象 0 は「壊れていない」ではなく射程外。
- 箇条書きの項目の下に字下げで note の URL を置くと、カード化のときに項目の文ごと公開側から消える（2026-12-25・総監マガジンの歩き方で8項目）。項目をやめて「段落 → 空行 → URL」にする。同日の走査でほかの原稿に同じ書き方は0件。

関連: [[reference_note_publish_price_field]] [[reference_note_status_reconciler]] [[project_note_write_automation]] [[project_note_revenue_strategy_2026]] [[feedback_note_article_three_set_dod]]

- **文字が同じままリンク先だけ替える**: `note-update-partial` の `replaceLink`・`replaceElementHtml` は、本文中のリンクではエディタに元の URL へ戻される（2026-12-25・n5a823955985c。前者は保存後の再読、後者は保存前の検証で止まった）。添付の無い無料記事は `note-update-body --parts body --article <path> --commit` で入れ直す。添付のある有料記事には使わない（添付が消える）。
