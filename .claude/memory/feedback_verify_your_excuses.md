---
name: feedback_verify_your_excuses
description: "報告・提案の前に実体で裏取り。「検証できない」の理由・異常な件数・差分の帰属・「復元不能」・画像の出所・実行中の判定を確かめる。棚卸しは件数でなく照合と障害履歴。外部仕様を断定しない。重い検査を重ねない。commit・push・起票・Workflow は HEAD や実体で成否を確認"
metadata:
  node_type: memory
  type: feedback
  originSessionId: d9866f1e-4a37-4499-af0a-7126941256c6
  modified: 2026-10-24T01:33:53.042Z
---

報告・提案で検証が甘くなるのは「できなかったことの説明」と「量・差分・空応答の解釈」。成果は疑われるが注記は素通りする。成否の真実源は実体。

## 「〜のため検証できない」の理由自体を1手で検証する
理由も主張。**エラーコードを原因として引用しない**（サーバ応答は症状）。creds / proxy / ブランチ / 権限を先に疑う。
- 2026-07-27: 「PSI がクォータ超過で未検証」→実は手元に `PSI_API_KEY` が無いだけ。「CI の次回実行で確認する」→scheduled workflow は `main` で走るので develop の変更は deploy まで実行されない。できない理由の誤りは謙虚に見えて指摘されず commit message に固着する。
- SSOT: `measurement-incidents.md`「2026-07-27:『検証できない理由』の誤り」。

## 大量に溜まった物は「量」でなく「生成元」を見る
掃除・削除・最適化を提案する前に、なぜ増え続けているかを実体で確認して生成元を名指しする。できないなら「未確認」と書き提案しない。
- 2026-08-21: 重複 pack を測って `git repack -a -d` を提案・承認 → 到達可能な commit を21個落とし（[[reference_partial_clone_repack_hazard]]）、auto-gc が同じ重複を作り直して成果ゼロ。
- 不可逆な操作の承認を求めるときは、リスクだけでなく「実行後に何で成功と判定するか」を承認前に書く（書けないなら提案段階に達していない）。man page を検証の代わりにしない。過去の解決（採らなかった手段には理由がある）を先に見る。

## 見覚えのない差分は自分のコマンドの副産物か先に確認
- `npm run build` は refresh-indexes を走らせて src/config と記事を書き換える（2026-09-26、他人の変更と誤報告）。`npm run test` は追跡中の `public/quiz` を書き換えることがある（DN-0511）。報告前にこのセッションで実行した build・generate 系の書込先を確かめ、`git diff` の中身で帰属と要否を決める（`npm run check-generated-indexes`）。
- **書き込み系スクリプトの使い方は実行せず冒頭 docstring / parseArgs を Read する**（`--help` が無視され SSOT が書き換わった）。**CLI の構文確認は `node --check`、`import()` は副作用の無い lib だけ**。サブエージェントへの指示にも「CLI は実行しない」と書く。

## 異常な件数を見たら、説明を作る前に自分の集計を疑う
2026-10-28: frontmatter を `^---\n` の正規表現で直読みし CRLF の692本を未公開と数え、確かめずに理由まで作って運営者に伝えた。桁違いの数字はまず自分のコマンドを疑い、理由を述べる前に台帳・解決方法の実体を見る。note の未公開は `npm run note-unpublished` で出し、frontmatter を読む正規表現を手で書かない。

## 外部仕様を断定しない
ASP 規約・検索エンジンの挙動・他社仕様・法令細部は（一次情報未確認なら）「要確認」とし確認先を指す。事実/推測/要確認を分け、「不可避・不可能・違反」でなく確度に合わせて書く。断定したら指摘を待たず見直す。2026-06-27、戦略 doc の「SEO崩壊は不可避／静的構成では不可能／A8 はメール配信を一律禁止」はすべて誇張だった。公開コンテンツ版は [[feedback_factcheck_guide_facts]]。

## ツール出力の幻覚に注意
長いセッション・大量並列の後はツール結果に幻覚が混ざることがある（キャンセルされた書き込みを「書いた」と誤報告・2026-05-29）。書き込み後は `git status --short` / `git diff --stat` / バイト数で実体確認してから「完了」。重要な書込・検証・git 操作は逐次（並列は1つの失敗で全部キャンセルされる）。Windows の python は `-X utf8`。

## 「復元不能」「ここにしか無い」を緊急の理由として渡す前に実体で確かめる
2026-10-07、`check-drive-vault` の「ローカルにしか無い」を引いて退避を勧め承認をもらったが、実際は git 追跡済みで、同期の範囲は2枚でなく137件（110件を上書き）だった。
- 「失われる」「急ぐ」で操作を勧める前に、git・R2・Drive に在るかと、dry-run の件数・上書きの有無を確かめる。承認後に範囲が説明より大きいと分かったら、実行せず説明し直す。

## 画像の出所・良否を見た目で断定しない
- 出所を言う前に `config/figure-sources.json` の `provenance`・MDX の `{/* source: */}`・同名の別拡張子・EXIF を確かめる（`npm run check-image-origin`）。2026-10-07、実写を AI で描き直した画像を「AI 生成に見える」と報告し、元写真のライセンスを見落としかけた。
- 品質を言う前に `cover-design.json` の `design`、`pop-image.json` の `render` と `userImageReview`、該当スキルの現行基準を確かめる。`approvedImage` の照合が通ること・`approved` という名前のフィールドを**運営者の承認として報告しない**（2026-11-06）。

## 作業用の WIP コミットでも `--no-verify` を使わない
作業ツリーはアプリを閉じても残るので WIP コミットは要らない。

## 棚卸し・負債の優先順位は「件数」でなく照合と障害の履歴で決める
2026-10-20、件数だけで順番を決めて起票し、前提の多くが誤りで5枚削除・15枚作り直した。順番を出す前に照合する:
1. backlog の重なるカードと dispatch-log の完了記録
2. 既にあるラチェット・基準線（`.claude/state/quality/*baseline*`・`.claude/config/*baseline*`・`tests/*-ratchet.test.mjs`）
3. 数えた対象の実在（台帳の planned・パターンで呼ぶエージェントや手順書）
4. 実際のコスト（develop の CI の赤の原因・measurement-incidents の類型・fix の領域）

順番は4の大きい所から。件数や「同名」は候補で証拠ではない。広い調査は Explore を並行し、Plan で批判させてから起票する。
**ログの失敗を作業にする前に、その日より後の修正（`git log --since=<失敗日> -- <script>`）とより新しい回の結果を見る**（2026-10-24、修正済みの失敗を実装しかけた）。

## 実行中かはプロセスで確かめる
ロックの有無を根拠にしない（2026-11-14、再起動で消えた収集を2時間「実行中」と報告）。ロックの `pid` を `ps -p`／`kill -0`、ログの最終更新、`uptime` を見る。

## macOS 専用の処理は Linux の CI で落ちない形で書く
`uname` が Darwin のときだけ通し、失敗しても元の処理へ戻る形にしてから push する（#1591 で CI を赤にした）。

## この Mac（8GB）で重い検査を重ねない
`quality:audit:ci`・tsc・テスト全件・build は同時に1本まで。土曜 9:30 からの収集の最中は回さない（`~/Library/Logs/doboku-note/weekly-review.lock/pid` が生きているかで確かめる）。時間切れで background に回ったコマンドを終了前に打ち直さない。2026-11-14、重ねた時刻にメモリ不足の強制終了・再起動で収集が消えた（因果は未確定）。

## 手元で落ちた検査を「環境のせい」と言う前にエラー本文を読む
変更前でも落ちることは無関係の証拠にならない（2026-11-22、OOM の陰に自分の型エラーがあり CI が赤）。管理画面の tsc は `NODE_OPTIONS=--max-old-space-size=5120 npx tsc --noEmit -p tools/admin-app`。関数の引数を変えたら `git grep` を `src` だけでなく `tools/` `scripts/` `tests/` にも当てる。

## 状態は答えるコマンドで読み、子への指示に推測を事実として書かない
2026-12-01、即席の `security` 検索で「ASP はキーチェーン未登録」と伝え子にもその前提で書かせた（実際は共用項目で登録済み）。運営者「同じことを何回もやっている」。
- `npm run cmd -- <語>` で答えるコマンドを探す（ログインは `auth:status -- --all`）。無ければ「未確認」と書き、コマンドが無いこと自体を直す。
- 子への指示に書く事実は「コマンドと出力」か「ファイルの場所」だけ。推測は「確かめること」として渡す。

## 成否は実体で確認（commit・push・Workflow 起動の直後に HEAD・origin・args を1回見る）
- `git commit … | grep` は pre-commit が別の文言で止めると何も出ず成功に見える。`git log --oneline -1` で確かめ、止まったら grep せず全文を読む。
- `git push … | grep -v remote:` が空でも push できたとは限らない。`git log origin/develop -1`。
- Workflow の args に仮の文字列を入れたまま起動しない。配列はファイルから読んだ実物を JSON の値で渡す。
- サブエージェントに「git 操作禁止」と書いても使うことがある。報告に逸脱があれば差分を確かめる。
- `npm run todo:add` は `--commit` 無しだと dry-run で番号を印字するだけ。`--commit` 付きは origin/develop へ直接 push し手元は動かない（手元だけ見て再実行し二重起票した）。起票後は origin か backlog で確かめ、出力を `tail`/`grep` で削らない。
- `todo:complete … --commit` は backlog.md・dispatch-log.json に加え `.claude/todo/weekly.md` も書き換えうる。`git status --short .claude/todo .claude/state/dispatch` で全部 commit する。完了処理には `todo-claim --owner` が要り、docs がその DN を参照していると FAIL する。`;` で commit・push を続けない（claim だけが「完了」の題で push された）。
- 実データを複製して作るテストは、検査対象の欄を消してから変える（後で実データに書いた値を引き継いで赤になる）。仕様（cards.json）を消したら同じ物を指す台帳（x-card-render.json）の行も同じコミットで消す。
- `git status` の一覧から add しない（ローカルの quality-audit が追跡ファイルを書き換える）。自分が編集した一覧から add し、`git show --stat HEAD` で確かめる。

関連: [[feedback_gate_zero_coverage_false_pass]] [[feedback_ssot_no_hand_copies_self_verify]]
