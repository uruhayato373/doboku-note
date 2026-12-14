<!-- 予定タスク doboku-daily（毎日 6:54）の指示文の正本。~/.claude/scheduled-tasks/doboku-daily/SKILL.md はこのファイルを読むだけにする。 -->
doboku-note（$HOME/doboku-note）の毎日の定例を、下の3段の順に1つのセッションで進めます。応答は日本語。

全体の決まり:
- ある段が失敗・中断しても、次の段へ進む。最後に全段の結果をまとめて1回だけ報告する。
- ログイン・パスワード・2段階認証・CAPTCHA の入力はしない。
- 段2・段3の手順書は、同じ `scripts/scheduled/tasks/` の下の指示文。読んでその通りに進める（書き換えない）。手順書の中の「報告」は、最後のまとめに入れる。

段1 ログインの点検（AI なし・launchd が済ませている）:
`cat ~/Library/Logs/login-check/latest.md` を読むだけ（毎朝 6:30 に launchd の `login-check.sh` が書く）。日付が今日でなければ「点検が動いていない」と報告。`- NG` の行（サービス名・入り直しのコマンド付き）を控える。自分でログイン確認のコマンドは流さない。

段2 X 返信の承認リスト（候補集め=スクリプト、仕分け・下書き=Codex、あなたは検査と整形だけ）:
`scripts/scheduled/tasks/x-reply-morning-list-2.md` を読み、「守ること」と手順 1〜4 の通りに進める（候補集めと screen.json の作成）。手順 5 の Agent（x-reply-drafter）は呼ばず、代わりに次を Bash で実行する（2〜4 分・run_in_background）:
`cd $HOME/doboku-note && test -f .claude/codex/x-reply-draft.md && codex exec --skip-git-repo-check --sandbox workspace-write -c sandbox_workspace_write.network_access=true -C $HOME/doboku-note "$(cat .claude/codex/x-reply-draft.md)"`
Codex が round.json と pending-skips.json を書き、x-reply-sheet まで通す。ファイルが無い（PR 未マージ）・codex が失敗したときは、元の手順書どおり x-reply-drafter エージェントで下書きを作る。その後は手順書の手順 6（資格の事実と元投稿の食い違いの見直し）〜8（承認リスト）に従う。送信はしない。

段3 YouTube 在庫の予約（通常2・ショート2）:
`scripts/scheduled/tasks/doboku-youtube-daily-release.md` を読み、その通りに進める。作業用コピー $HOME/doboku-note/.claude/worktrees/yt-release が無ければ、手順書の「0. 作業用コピー」で作り直してから進める（作り直したことを報告に書く）。

最後の報告（見出しごとに短く）:
1. ログイン: latest.md の結果。すべて有効なら1行。切れているものはサービス名・理由・入り直しのコマンド（stats47 の分も同じファイルにある）
2. X 返信: 手順書の報告の形のまま（承認リスト）
3. YouTube: done・failed・needRelated・expired・remaining と、判断が要るもの
4. ご本人の対応が要るもの（あれば）を最後に箇条書きでまとめる
