---
name: feedback_youtube_cover_teacher_pop
description: "YouTube の表紙は全資格・全改訂で先生のキャラクターの POP。図解だけの表紙は作らない。照合は「台帳どおり」と「絵柄が揃う」を分けて報告する／動画は全場面シートで表紙と本文を確認し、10秒ごとのシートで画面遷移を確認する"
metadata:
  type: feedback
---

YouTube の表紙（サムネイル）は、どの資格・改訂でも先生のキャラクターの POP に揃える（2026-11-11 運営者の指示「揃える」）。図解だけの表紙は作らない。

**Why:** 2026-10-19 の 2級土木の改訂（#1123）が図解だけの表紙を `validateCoverSpec` の例外で通し、「題材選び」（ftCIz94eEgk）が図解の表紙で公開されていた。運営者が Studio のダッシュボードで気づいた。直前の表紙の照合で私は「台帳どおり＝すべて正しい」と報告し、絵柄の違いに触れなかった（台帳そのものが図解の表紙を採用していた）。

**How to apply:**
- 表紙の照合を報告するときは、「台帳と一致」と「チャンネルの意匠（先生の POP）に揃っている」を別に書く。台帳一致だけで「正しい」と言わない
- 機械の検査は `npm run check-youtube-covers`（CI・設計の character 必須と、投稿へ進んだ通常動画の表紙＝設計の採用画像）と `--live`（週次・公開中の表紙を画素で比べる。公開側 JPEG は同じ表紙でも平均差 3〜4、別の表紙は 100 超）
- 投稿済みの表紙の差し替えは `npm run registry -- replace-youtube-cover`（手元で `--stage-r2` → youtube-single-publish の `replace-cover`）。公開後の差し替えは台帳の `thumbnail.update` に残り、`pub.media.cover`（投稿入力・R12 の照合）は変えない
- 2級土木の図解版（diagram-led）の未投稿 3 本（安全・品質・土工）は、本文は図解のまま、表紙は先生の POP で出す
- 関連 [[feedback_verify_your_excuses]]

## 動画は音声前に画面確認（旧 feedback_video_visual_check_before_audio）

動画（通常動画・総まとめ・図解版）は、VOICEVOX の音声や mp4 を作る前に `render-longform --skip-tts` の PNG と字幕で無音プレビューを作り、`video-scene-sheet.mjs` の全場面シートと10秒ごとのコンタクトシートをユーザーに見せる。前者は意匠、後者は画面遷移を見る。

**Why:** 2026-10-08、2級の総まとめを作るときにユーザーが「音声の前に画像から目視確認したら？」と指示した。実際にこの順で、公開・予約中の個別動画にも出ていた語の途中での改行（「リ/スク」「1,500m/3」）と字幕の行頭の句読点が見つかり、描画部品ごと直せた。音声を先に作っていたら作り直しになっていた。

**How to apply:** 手順と見る点は video-content-policy §4（Mac は Homebrew の ffmpeg に libass が無いので ffmpeg-full を使う）。見つけた画面の不具合が既存の公開動画にも出ているかは、Drive の video.mp4 から1コマ切り出して確かめてから報告する。関連: [[project_svg_figure_governance]]

**2026-10-26 の再発:** 技術士第一次試験の動画で、表紙POP・本文図解の採用指定 `storyboard.imageDesign` が無いまま旧カード版をレンダーし、10秒シートでは2.4秒の表紙も見落とした。表紙・本文の改訂キーをパックに固定し、全場面画像のSHAを検査するシートを追加した。`media preview --commit` は同シートを台帳へ取り込み、`media sync --commit` 後にDriveで復元できる。旧カード版のシートを新意匠の確認結果として示さない。
