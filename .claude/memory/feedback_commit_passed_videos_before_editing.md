---
name: commit-passed-videos-before-editing
description: 動画の量産で原稿を直す前に、通った作品を先にコミットする。完成動画のある作品の原稿を直すと R12 で同じ作業場の全コミットが止まる
metadata:
  type: feedback
---

描画まで済んだ動画の storyboard や video-pack.json を直すと、check-content-registry の R12（完成動画が現行の制作入力より古い）が出る。この検査は作業ツリー全体を見るので、同じ作業場のほかの作品の `commit --pack` も止まり、CI も通らない。2026-12-27 の長尺14本で2回、先に原稿を直してしまい、直しを退避して元へ戻してからコミットし直した。

**Why:** 画面確認の不合格を見るとすぐ原稿を直したくなるが、その時点で通っていた作品の記録が未コミットのまま閉じ込められる。画像生成が止まる（[[codex-image-weekly-limit]]）と、描画し直せないので抜け出せない。

**How to apply:** Workflow の結果を受けたら、まず表紙を Drive と照合して、stock の作品を `commit --pack`、ほかを `save --pack` し、push する。原稿を直すのはその後。描画し直せない見込みの作品は、直しを入れずに値をカードへ書いて残す。
