---
name: feedback_verify_your_excuses
description: "報告・提案の前に実体で裏取り。棚卸しは件数でなく既存カード・ラチェット・実在・障害履歴と照合・「検証できない」の理由自体を検証・溜まった物は生成元を見る・自分のコマンドの副産物か確認・外部仕様を断定しない・ツール出力の幻覚に注意・画像の出所を見た目で断定しない・異常な件数を見たら自分の集計を先に疑う／commit・push・Workflow の起動は出力を grep で絞らず、HEAD・exit・引数の実体で成否を確かめる（2026-10-10 に 3 回空振り）"
metadata:
  node_type: memory
  type: feedback
  originSessionId: d9866f1e-4a37-4499-af0a-7126941256c6
  modified: 2026-10-24T01:33:53.042Z
---

報告・提案で最も検証が甘くなるのは「できなかったことの説明」と「量・差分・空応答の解釈」。成果は疑われるが制約・注記は素通りする。以下は同根のルール群（成否の真実源は実体）。

## 「〜のため検証できない」の理由自体を1手で検証する
理由も主張であり検証義務は結論と同じ。**エラーコードを原因として引用しない**（サーバ応答は症状で、自分の環境がなぜその状態かは説明しない）。creds / proxy / ブランチ / 権限を先に疑う。
- **Why:** 2026-07-27、EXP-005 報告で未検証の理由を2つ間違えた。①「PSI が日次クォータ超過(429)のため live 検証未了」→実際はローカルに `PSI_API_KEY` が無いだけ（CI は正常・`.env.local` を grep 1回で判明）。②「CI の次回実行で確認する」→scheduled workflow は default branch(`main`) で走るので develop の未 push 変更は deploy まで一度も実行されない（`gh repo view` 1回で判明）。同じセッションで LCP 診断は厳密に実測していた（自分の修正を実測で否定し撤回まで）。差は「証明するときは検証し、できない理由を述べるときは検証しなかった」。注記の誤りは謙虚に見えて指摘されにくく commit message に固着する。
- **How to apply:** 「Xだから未検証」と書く手が動いたら X を1手で確認してから書く。SSOT: `.claude/knowledge/reference/measurement-incidents.md`「2026-07-27:『検証できない理由』の誤り」。

## 大量に溜まった物は「量」でなく「生成元」を見る
掃除・削除・最適化を提案する前に、なぜ増え続けているかを実体で確認し、生成元を名指しできるかを自問する（重複 pack 993個、未使用ファイル数百件、孤児画像の山など）。大量にあること自体が「今も作られ続けている」証拠のことが多い。名指しできないなら「未確認」と書き提案しない。
- **Why:** 2026-08-21、DN-0111 Phase 0 で pack 12.01GiB に対しユニーク 6.64GiB・pack エントリ43万 vs ユニーク16万を測り「repack で 5GiB 回収できる」と提案・承認を得たが、(1) `git repack -a -d` が到達可能 commit を21個落とし（origin から復旧・[[reference_partial_clone_repack_hazard]]）、(2) 後に auto-gc が同じ重複を作り直し13GiB へ戻った。リスクだけ払って成果ゼロ。CLAUDE.md §8 違反。
- **How to apply:** 不可逆・回復困難な操作の承認を求めるときはリスクだけでなく「実行後に何をどう検証して成功と判定するか」を承認前に書く（書けないなら提案段階に達していない）。man page・公式仕様を検証の代わりにせず手元で確かめる。過去の解決（2026-07 は repack でなく clone 作り直し・[[project_asset_audience_routing]]）を先に見る＝採らなかった手段には理由がある。

## 見覚えのない差分は自分のコマンドの副産物か先に確認
2026-09-26、`npm run build`（ピクセル検証）が refresh-indexes を走らせて src/config の5ファイルと frequent-topics 記事を書き換えたのに、「ビルドか別の作業による変更・私の変更ではない」と報告した（実際は自分の build の副産物）。他人のせいにするとユーザーが存在しない並行作業を疑い、正しい片付け（戻す／commit）が遅れる。
- 未コミット差分を報告する前に、そのセッションで実行した build・refresh-indexes・generate 系の書込先を確認し、`git diff` の中身（generated_at だけか実データか）で帰属と要否を決める。生成物のずれは `npm run check-generated-indexes`。
- 同日、使い方を見るつもりの `node scripts/affiliate/normalize-a8-csv.mjs --help` が未知の引数を無視して古い手元 run を取り込み A8 の SSOT 2ファイルを書き換えた（git checkout で復元・引数検証を追加）。**書き込み系スクリプトの使い方は実行せず冒頭 docstring / parseArgs を Read して確認**。
- 2026-10-02、構文確認のつもりの `node -e "import('./scripts/reports/report-search-growth.mjs')"` が CLI 本体を実行し `.claude/state/improvements/search-growth-latest.md` を書き換えた（git restore で復元）。**CLI スクリプトの確認は `node --check`、`import()` での確認は副作用の無い lib だけ**。サブエージェントへの指示にも「CLI は実行しない」と書く。同日、`npm run test` が追跡中の `public/quiz` を書き換える既存の副作用も見つかった（DN-0511）ので、テスト後も `git status` で差分の帰属を見る。

## 異常な件数を見たら、説明を作る前に自分の集計を疑う
2026-10-28、「note で公開できるものを全て公開」の棚卸しで、frontmatter を `^---\n` の正規表現で直読みし、CRLF の記事 692 本を未公開と数えた。そのうえ確かめずに「公開の事実は content/registry/ に移っているので frontmatter では判断できない」と説明を作って運営者に伝えた（registry は YouTube・Instagram・X だけで note を持たない）。同じ流れで「img/cover.png が無いので公開できない」とも思い込んだ（表紙は公開時に frontmatter の cover から作る）。
- **How to apply:** 全体の 7 割が未公開のような桁違いの数字は、まず自分のコマンドの誤りを疑う。理由を述べる前に、その理由の実体（台帳の中身・スクリプトの解決方法）を 1 手で見る。note の未公開は `npm run note-unpublished`（gray-matter で読み、読めない記事は exit 1）で出し、手で frontmatter を読む正規表現を書かない。

## 外部仕様を断定しない
戦略・分析で外部の第三者仕様（ASP 規約・検索エンジンの挙動・他社プロダクト仕様・法令の細部）を確定事実のように断定しない（LLM は一次情報未確認のまま過度に強い因果・一律禁止・不可避と書きがち）。
- **Why:** 2026-06-27、リスト化戦略 doc で「①SEO崩壊（不可避）／③静的構成と矛盾（不可能）／④A8.net はメール配信を一律禁止」と断定し、再検証で全て誇張だった（① Google は paywall コンテンツのインデックスを公式サポート ③ 会員登録は SaaS(Clerk/Cloudflare Access/Mailchimp 等)で静的サイトでも可能 ④ A8.net のメルマガ可否は案件（広告主）ごと）。誤った断定は事業判断を誤らせる。
- **How to apply:** (1) 事実（一次情報確認済）/ 推測 / 要確認を区別 (2) ASP 規約・検索エンジン挙動・他社仕様・法令細部は原則「要確認」とし確認先（A8 管理画面・Google 公式・規約原文）を指す (3)「不可避/不可能/違反」でなく「リスク大・実装難・案件ごとに要確認」と確度に合わせる (4) 断定したら指摘を待たず自分で見直す。公開コンテンツの事実版は [[feedback_factcheck_guide_facts]]。

## ツール出力の幻覚に注意（成否は git / 実体で確認）
長いセッション・大量並列・重い外部呼出（NotebookLM 等）の後、Bash/Read の結果に幻覚テキストが混入することがある（書いていない処理を「書いた」と報告・絵文字や日本語注記の捏造・出力の重複/遅延 flush）。2026-05-29、クロストレードオフ マガジン制作で `rebuild-all.py` 実行がキャンセルされていたのに「記事を書き込んだ」と複数回誤報告した。
- 書き込み後は `git status --short` / `git diff --stat` / PowerShell `Get-ChildItem`（バイト数）で実体確認してから「完了」と言う。
- python の print は cp932 で日本語クラッシュ（`UnicodeEncodeError: 'cp932'`）→ `python -X utf8`。日本語の大量出力はファイルに書いて Read。
- 並列ツール実行は1つの失敗で同一 message 内の全ツールがキャンセル連鎖する。重要な書込・検証・git 操作は逐次（探索的 read のみ並列）。
- 作業開始時 `git branch --show-current`、commit 前 `git diff --cached --name-only`（[[feedback_session_start_git_sync]]）。白書数値の検証は `scripts/content/whitepaper-grep-check.mjs`（[[feedback_factcheck_guide_facts]] / [[project_kettei2026_r8_evergreen]]）。

関連: [[feedback_gate_zero_coverage_false_pass]] [[feedback_ssot_no_hand_copies_self_verify]]

## 検査の「復元不能」「ここにしか無い」を、緊急の理由として運営者へ渡す前に実体で確かめる
- **Why:** 2026-10-07、`check-drive-vault` の「ローカルにしか無い。このマシンを失うと復元不能」をそのまま引き、「別 PC へ移る前にこの Mac で退避が必要」と勧めて承認をもらった。実際は 2 枚とも git で追跡済み（origin/develop と同一）で、承認された同期は 2 枚でなく 137 件（Drive の同名 110 件を上書き）だった。`git cat-file -e origin/develop:<path>` と dry-run を 1 回ずつ回せば分かった。
- **How to apply:** 「失われる」「急ぐ」を理由に操作を勧める前に、その主張（git・R2・Drive に在るか）と、操作の実際の範囲（dry-run の件数・上書きの有無）を確かめる。承認後に範囲が説明より大きいと分かったら、実行せずに説明し直す。

## 画像の出所を見た目で断定しない
2026-10-07、1級土木テキストの機械の写真 24 枚を目視だけで「AI 生成に見える」と運営者へ報告した。実際は Wikimedia Commons の実写（同名の .jpg が残り、EXIF に撮影者名）を AI で描き直した画像で、1 枚は実写のままだった。報告どおりに「注記を付ける」へ進んでいたら、元写真のライセンスの扱いを見落としていた。
- **How to apply:** 画像の出所を言う前に、`config/figure-sources.json` の `provenance`・MDX の `{/* source: */}`・同名の別拡張子ファイル・EXIF（`magick identify -format "%[EXIF:Artist]"`）を確かめる。機械の判定は `npm run check-image-origin`（出所の種別と写真の状態）。作業用の WIP コミットでも `--no-verify` を使わない（同日に使って取り消した。作業ツリーはアプリを閉じても残るので WIP コミットは要らない）。

## 棚卸し・負債の優先順位は「件数」でなく「照合」と「障害の履歴」で決める
2026-10-20、コードの拡張性の棚卸しで、件数を数えただけで 5 段の順番を決めて DN-0781〜0785 を起票した。運営者に「本当に関係するすべてを調べたか」と問われて照合すると、前提の多くが誤りだった。型の無い計測 JSON 8 件のうち 7 件はファイルが無い planned、読み手の無い検査 4 本の実体は 1 本、孤立スクリプト 44 本のうち 34 本はエージェントが作り直しに使う元、集約のラチェットは既存だった。型付けを最初にした根拠も、障害の修正 20 件中 2 件しか無かった。同じ日に 5 枚を削除し、15 枚を作り直した（dispatch-log に swept を記録）。
- **How to apply:** 負債の棚卸しや改善の順番を出す前に、次の 4 つを照合する。(1) backlog の重なるカードと dispatch-log の完了記録 (2) 既にあるラチェット・基準線（`.claude/state/quality/*baseline*`・`.claude/config/*baseline*`・`tests/*-ratchet.test.mjs`） (3) 数えた対象が実在するか（台帳の planned・パターンで呼ぶエージェントや手順書） (4) 実際のコスト（develop の CI の赤の原因・measurement-incidents の類型・fix コミットの領域）。順番は (4) の大きい所から決める。件数や「同名」は候補であって負債の証拠ではない。広い調査は Explore を並行で回し、結論を Plan で批判させてから起票する。
- 2026-10-24、ログの古い失敗（10/11 の note-sync の PDF 取り寄せ -11）をそのまま DN-0818 の作業に書き、再試行を実装しかけた。実際は 10/15 に DN-0567 で修正済みで、10/18 の回では失敗 0 件だった。**ログの失敗を作業にする前に、その日より後の修正（`git log --since=<失敗日> -- <該当スクリプト>`）と、より新しい回の結果を見る**。

## 素材の良否は生成記録と現行スキルに照らしてから言う
2026-11-06、ショートの表紙を「ルールが整っている」と報告した。運営者に「Codex で生成するはずでは」と問われて `create-pop-image` を読むと、見本は代用禁止の `pop-v2` 組版で、222/224 本が同じだった。`approvedImage` の照合が通ることを、運営者の承認や現行基準への適合と読み違えていた。
- **How to apply:** 画像の品質を評価するときは、見た目の前に `cover-design.json` の `design`、`pop-image.json` の `render` と `userImageReview`、該当スキルの現行基準を確認する。`approved` という名前のフィールドを運営者の承認として報告しない。

## ロックの有無を「実行中」の根拠にしない（2026-11-14）
土曜の収集のロック `~/Library/Logs/doboku-note/weekly-review.lock` が残っていたのを見て、Mac の再起動で消えた収集を約 2 時間「まだ実行中」と運営者に報告し続けた。ログの末尾も 11:58 で止まっていた。
- **How to apply:** 実行中かを言う前に、ロックの `pid` を `ps -p`／`kill -0` で確かめ、ログの最終更新時刻と `uptime`（再起動の有無）を見る。

## macOS 専用の処理は、Linux の CI で落ちない形で最初から書く（2026-11-14）
収集スクリプトに macOS の libSystem を呼ぶ処理を足して PR を出し、CI（Linux）の unit tests を 2 件赤にした（#1591・修正 1 回）。
- **How to apply:** macOS 専用の呼び出しは `uname` が Darwin のときだけ通し、失敗しても元の処理へ戻る形にしてから push する。

## この Mac（メモリ 8GB）で重い検査を重ねない（2026-11-14）
土曜の収集の最中に `quality:audit:ci` を重ね、午後には管理画面の tsc を重複して走らせた。11:15 にメモリ不足の強制終了（JetsamEvent）、11:59 と 15:16 に正常終了の記録が無い再起動（15:16 は forceReset）が起き、収集の後段が途中で消えた。時刻は 2 回とも私の重い検査と一致する（因果は未確定）。
- **How to apply:** 重い検査（`quality:audit:ci`・tsc・テスト全件・build）は同時に 1 本まで。土曜 9:30 からの収集の最中は回さない（`~/Library/Logs/doboku-note/weekly-review.lock/pid` のプロセスが生きているかで確かめる）。時間切れで background に回ったコマンドを、終わる前に打ち直さない。

## 手元で落ちた検査を「環境のせい」と言う前にエラー本文を読む（2026-11-22）
PR #1701 で `tests/admin-type-check.test.mjs`（管理画面の tsc）が手元で落ち、「worktree に管理画面の依存が無いから」と決めて変更前の側でも落ちることだけ確かめて先へ進んだ。実際は手元ではメモリ不足（2GB の上限で OOM）で落ちていて、その陰に自分の変更による型エラー（`affiliate-pages.ts` が引数を減らした関数を古い引数で呼んでいた）があり、CI の test と audit を赤にした。変更前でも落ちることは「自分の変更が無関係」の証拠にならない（同じ失敗が別の原因を隠す）。
- **How to apply:** 手元で落ちた検査は、変更前との比較の前にエラー本文を読む。管理画面の tsc は `NODE_OPTIONS=--max-old-space-size=5120 npx tsc --noEmit -p tools/admin-app` で直接流せば手元でも完走する。関数の引数を変えたら `git grep` を `src` だけでなく `tools/` `scripts/` `tests/` まで当てる。

## 状態は答えるコマンドで読み、子への指示に推測を事実として書かない
2026-12-01、運営者に「A8・もしも・afb はキーチェーン未登録」と伝え、子エージェントにもその前提で文書を書かせた（#1820）。実際は `stats47-measurement-*` の共用の項目で登録済みで、正本 `.claude/config/playwright-auth-profiles.json` の sharedStoreItem と土曜の収集のログに答えがあった。`doboku-note-auth-*` だけを `security` で探した即席の調べだった。運営者の指摘「同じことを何回もやっている」。
- **How to apply:** 状態は `npm run cmd -- <語>` で答えるコマンドを探して実行する（ログインは `auth:status -- --all`）。無ければ「未確認」と書き、コマンドが無いこと自体を直す。子への指示に書く事実は「コマンドとその出力」か「ファイルの場所」だけにし、自分の推測は「確かめること」として渡す。

## 成否は実体で確認（旧 feedback_commit_result_check）

コマンドの成否は、出力の見た目でなく実体で確かめる。

- `git commit … | grep -E "✗|FAIL"` で絞ると、pre-commit が別の文言（`lint-ja` の表記の指摘・`content-quality` の「baseline 比の新規違反」）で止めたときに何も表示されず、コミットできたように見える。2026-10-10 に 2 回、HEAD が動いていないまま次へ進みかけた。commit の後は `git log --oneline -1` で HEAD が新しいコミットか確かめる。止まったら grep せずに全文を読む
- `git push … | grep -v remote:` が空でも push できたとは限らない（rebase の失敗で push が走っていなかった）。`git log origin/develop -1` で確かめる
- Workflow の args に仮の文字列（`"__PARTS__"`）を入れたまま起動し、`parts.map is not a function` で即失敗した。配列はファイルから読んだ実物を JSON の値として渡す
- サブエージェントに「git 操作禁止」と書いても `git checkout --` を 1 回使われた（自分の編集を戻すため・実害なし）。報告に逸脱が書かれていたら差分を確かめる
- `npm run todo:add` は `--commit` 無しだと dry-run で、次の番号（例 `DN-0683`）を印字するだけで書かない。`| tail -1` で番号だけ見て 14 枚起票したつもりになった（2026-10-11）。起票の後は `git log origin/develop -1` か backlog の実体で確かめる。ツールの出力は `tail`/`grep` で削らず全文を読む。逆に `--commit` 付きは**手元ではなく origin/develop へ直接 push する**（手元の HEAD と backlog.md は動かない）。手元の HEAD だけ見て「書かれていない」と思い再実行し、同じカードを 2 枚起票した（2026-10-21・DN-0806/0807。重複は消した）
- `npm run todo:complete … --commit` は backlog.md・dispatch-log.json に加えて、週間計画に行があれば `.claude/todo/weekly.md` も書き換える。2 つだけ pathspec で commit して weekly.md を残し、develop の backlog-schema（weekly-ref）が赤になった（2026-10-12・DN-0654）。完了の後は `git status --short .claude/todo .claude/state/dispatch` で書き換わった全ファイルを見て commit する
- 実データ（計画 JSON など）を複製して作るテストは、後で同じ実データに書いた値を引き継ぐ。`salesAdjacencyReason` を計画に書いた直後に「理由が無ければ NG」のテストが落ち、develop が赤になった（2026-10-12・#1013）。複製したら検査対象の欄を先に消してから変える。仕様（cards.json）を消したら、同じ物を指す台帳（x-card-render.json）の行も同じコミットで消す
- `git status` の一覧から add するファイルを作らない。ローカルで `quality-audit` を回すと `.claude/state/quality/figure-crop-report.json`・`.claude/state/svg-audit.json` などを書き換え、一覧に紛れて自分の変更と一緒に commit した（2026-10-21・taxonomy PR。push 前に amend で外した）。add は自分が編集したファイルの一覧から作り、commit 後に `git show --stat HEAD` で入ったファイルを見る
- `todo-complete … | grep … | tail -3` の後に `;` で commit と push を続けると、完了処理が FAIL（docs が DN を参照している・claim が無い）でも claim だけのコミットが「完了にする」の題で push される（2026-10-26・DN-0871 の fcd42bc50。直後に完了をやり直した）。完了処理と commit は `&&` でつなぐか、完了処理の結果を見てから commit する。完了処理の前に `todo-claim --owner` が要り、カードの DN を docs が参照していると止まる

**Why:** 緑に見える出力と実体の食い違いは、後から気づくほど手戻りが大きい（[[feedback_gate_zero_coverage_false_pass]] と同じ構造）。
**How to apply:** commit・push・rebase・Workflow 起動の直後に、HEAD・origin・args の実体を 1 回見る。
