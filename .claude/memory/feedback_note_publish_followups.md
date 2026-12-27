---
name: feedback_note_publish_followups
description: note の新規公開のあとに要る 4 つ（目次の実在・utm_term・束ね商品のパックへの収録・台帳の件数）。2026-12-22 に 6 本で全部踏んだ
metadata:
  type: feedback
---

note に有料記事を公開したら、PDF の添付のほかに次の 4 つを見る。2026-12-22 の必須科目I の R9 予想 6 本で全部に当たった。

1. **目次**: `note-publish` のログ「[6.5] TOC 位置検証 保留」は、目次が入っていない印だった（6 本とも公開 API の本文に `table-of-contents` が無かった）。原因はスクロールの途中で「+」を押していたこと。同日に `scripts/lib/note-toc.mjs` へまとめ、入らなければ公開・保存を止めるようにした。
2. **utm_term**: 公開後に noteId が付くと、サイト向けリンクに記事キーが要る（`check-note-site-utm --staged` が止める）。`add-note-utm.mjs <記事フォルダ>` で原稿は直るが、公開中の本文は別に反映が要る。反映は `note-update-body -- --parts body --reattach-pdf --list <一覧> --commit`（1 本ずつ・約 1 分）。`--sync` は、カバーの記録がまだ無い新しい記事ではカバーも差し替える。
3. **束ね商品**: 建設部門のまるごと合格パック 11 本は必須科目I のマガジンを `includes` で丸ごと含む。マガジンだけに足すと `check-products` が全パックを不合格にする。
4. **コミットの順**: 収録と `verify-note-magazines -- --contents --json` が済むまで、公開記録は `check-magazine-membership` で止まりコミットできない。
5. **教材選びの対応表**: 建設部門のマガジンに収録したら `npm run build-pe-study-articles`。練習帳のように年度の解答ではない記事は `kind: workbook` に分ける。2026-12-26 に忘れて develop の試験が落ちた。
6. **採点は公開の前**: writer と別の担当の採点（essay-qa・pe-secondary-exam-qa）を通してから公開する。2026-12-26 の練習帳 2 冊は後回しにして公開し、要修正 5 点を公開後に直した。

**Why:** 公開の承認だけを取って進めると、収録の承認待ちで記録がコミットできないまま残る。
**How to apply:** 公開の承認を求めるときに、マガジン・それを含むパック・もくじの更新まで 1 つの問いにまとめる。関連 [[feedback_note_article_three_set_dod]]・[[feedback_note_magazine_cover_display]]。
