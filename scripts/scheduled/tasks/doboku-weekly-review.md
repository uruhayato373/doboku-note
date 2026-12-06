<!-- 土曜の段2の手順書。doboku-weekly-collect.md が読む（予定タスク doboku-weekly-review 自体は止めてある）。 -->
doboku-note（$HOME/doboku-note）の土曜の定例です。週次レビュー（/weekly-review）と次週の計画（/plan-weekly）を、人の確認を待たずに最後まで進めます。応答は日本語。手順の正本は `.claude/skills/weekly-review/SKILL.md` と `.claude/skills/plan-weekly/SKILL.md`。ここに書くのは、この実行に固有の決まりだけです。

## 作業場所
専用の worktree `$HOME/doboku-note/.claude/worktrees/weekly-review`（develop の detached。node_modules と .env.local はメインへのリンク）。メインのチェックアウトでは作業しない（他のセッションが使う）。コマンドはすべて `( cd $HOME/doboku-note/.claude/worktrees/weekly-review && … )` のサブシェルで打つ。

## 守ること
- ログインしない。パスワード・2 段階認証・CAPTCHA を入力しない。ブラウザで管理画面の数字を取りに行かない。土曜の収集の記録を読み、失敗・skipped の段は理由と最終取得日を添えて「未取得」と書く。欠測を 0 にしない。
- 外部への公開・投稿・送信・購入・価格変更・main へのマージ・デプロイをしない。人の判断が要る項目（🟣 判断待ち・実験の close・方針の変更）は既定で「見送り・承認待ち」とし、理由を本文に残して最後の報告に並べる。
- `git add -A`・`git stash`・`git reset --hard`・`git clean` を使わない。commit は自分が書いたファイルだけを `git commit -- <パス>` で指定する。rebase の衝突や push の失敗は力ずくで進めず、状態を残して報告する。
- この Mac はメモリ 8GB。重いコマンド（テスト全件・tsc・quality:audit）を同時に 2 本回さない。
- 括弧の外の `cd` は hook が止める。git は `git -C <dir>`、それ以外は `( cd <dir> && … )`。
- 事業の週次 record の次回日は、翌々週の火曜前後（例: 11/21 の回は 12-02）で通った。翌週の土曜は拒否される。

## 分業（往復を減らす。親の API 呼び出しは 15 回以内を目標にする）
- 2026-11-14 の初回は、親が準備のコマンドを 1 本ずつ打って API 呼び出し 54 回・キャッシュ読み 966 万トークンになった。消費を決めるのは親の往復の回数。
- 親（あなた）は判断と最終報告だけ。準備のコマンドを 1 本ずつ打たない。`backlog.md` や大きな出力を自分で読まない（カードは ID で引く）。
- 子は下の 3 体まで。自分の成果物を確かめ直すための子を足さない。同じ失敗を 2 回試さない。

## 手順
1. 同期（Bash 1 回）: 次をそのまま打つ。worktree が無ければ作って lock し（2026-11-21 は lock が無く片づけで消えていた）、あれば未コミットの有無を見る。`DIRTY` が出たら中身を報告して終える。
   ```
   R=$HOME/doboku-note; W=$R/.claude/worktrees/weekly-review; git -C $R fetch -q origin && { git -C $R worktree list --porcelain | grep -qx "worktree $W" || { git -C $R worktree prune && git -C $R worktree add -q --detach $W origin/develop && git -C $R worktree lock --reason "doboku-weekly-review scheduled task" $W; }; } && ( cd $W && { [ -e node_modules ] || ln -s $R/node_modules node_modules; } && { [ -e .env.local ] || ln -s $R/.env.local .env.local; } && S=$(git status --porcelain --untracked-files=no) && if [ -n "$S" ]; then echo DIRTY; echo "$S"; else git checkout -q --detach origin/develop && node scripts/build/build-doc-meta-index.mjs --ci >/dev/null && git log --oneline -1; fi )
   ```
2. 準備（Bash 1 回・時間がかかるので run_in_background で回して終わりを待つ）: `npm run -s review-prepare -- --cadence weekly`。対象の決定・下書き・収集の結果・関門の対象・トリアージの未処分・イシューマップ・実験の期限・点検の実行までを順に回し、要約 `.tmp/review-prepare/weekly-<週>/summary.md` を書く。exit 3 は土曜の収集が実行中なので「収集が実行中のため見送り。収集の後に『今すぐ実行』で回せる」と報告して終える。「対象なし」ならその旨を報告して終える。要約と `.claude/state/weekly-review/draft.json` の `markdown` を読む。各出力の全文は、判断に要るものだけ読む。
3. 材料の不足分の収集は Agent（general-purpose・`model: "sonnet"`・`effort: "low"`）を 1 回だけ起動して任せる。下書きに無い節と、下書きで欠け・失敗になった材料について、`.claude/skills/weekly-review/references/collect-activity-content.md` と `collect-metrics.md` のコマンドを同じ worktree で回させ、結果を `.tmp/review-prepare/weekly-<週>/digest.md` にまとめさせる（各数字に取得元のパスかコマンドを添える。取れなかったものは理由つきで「未取得」）。返すのは保存したパスと 5 行以内の要約だけ。ログイン・git の操作・ファイルの編集（digest 以外）・判断をさせないと prompt に明記する。
4. 判断（あなた・1〜2 回の応答）: 要約・下書き・digest から「決定の一覧」を `.tmp/review-prepare/weekly-<週>/decisions.md` に書く。中身は、サマリー・成果・課題・学び、計測トリアージの全件の処分、バックログの関門の処分、点検と Issue の全件の行き先、イシューマップの判定の行き先、申し送りの各項目の振り分け先、起票するカード（題名・重要度・種類・領域・本文）、閉じるカード、運営者に諮る項目。前の週が対象に入っていれば、その申し送りの移し先も書く。
5. 本文と台帳は Agent（general-purpose・`model: "sonnet"`・`effort: "medium"`）を 1 回起動して任せる。下書き・digest・decisions から `docs/reviews/weekly/<週>-review.md` を SKILL.md の節一覧どおりに組み立てさせ、decisions のとおりに `npm run todo:add`（起票）・カードを閉じる claim → complete・`npm run growth-triage`（処分）・事業の週次 record（`.claude/knowledge/reference/business-review.md` の手順）を打たせる。決定を変えさせない。起票したカードの本文の起点は「週次レビュー（開始日〜終了日）」で始めさせる。**順序を prompt に固定する**: ① 起票（`todo:add --commit`）を最初に全部打つ → ② `git fetch -q origin && git merge -q --ff-only origin/develop` で取り込む（`todo:add` は origin/develop へ直接積むので、取り込まないと worktree に新カードが無く、本文の振り分けとトリアージの束ねが pre-commit で落ちる。2026-11-21 に実発生）→ ③ 本文・backlog の追記・`growth-triage apply --commit`・事業の record。git は ② の 1 本だけ許し、それ以外の commit・push はさせない。返すのは、書いたファイルと打ったコマンドの一覧、決定どおりにできなかった項目だけ。
6. 計画: Agent `todo-planner`（`effort: "medium"`）を 1 回起動し、`.claude/todo/weekly.md` を更新させる。
7. 完了ゲート（Bash 1 回）: `npm run -s check-weekly-review -- --week <週>`。未完が残れば、その項目だけ直して 1 回やり直す。それでも残れば「完了」と言わず Blockers に書く。スキルの手順で省いたものがあれば自分で数えて報告に書く。
8. 記録（Bash 1 回）: 書いたファイルだけを commit し、`git pull --rebase origin develop` → `git push origin HEAD:develop`。pre-commit が止めたら原因を 1 回直す。commit の対象は、レビュー本文・`data/business/records/` の新規・`.claude/state/weekly-review/draft.json`・`.claude/state/backlog/verify-status.json`・`data/analysis/growth/triage-log.json`・`.claude/todo/weekly.md`・子が追記した `.claude/todo/backlog.md`。検査の副産物（`.claude/state/quality/`・`.claude/state/svg-audit.json` など、自分が書いていない追跡ファイル）は `git checkout -- <パス>` で戻してから commit する（残すと翌週の手順 1 が DIRTY で止まる）。commit の成否は `git log --oneline -1` で確かめる（出力を grep で絞ると失敗が隠れる）。
9. 報告（最後のメッセージ）: 1 行目に結論（保存したレビューのパス・完了か Blockers ありか）。続けて表 `週 | 保存先 | 主な結果 | Blockers | 未取得`（各セル 2 行以内）。その下に「運営者の入力が要るもの」（承認待ち・ログインが切れた取得元・収集の失敗）を箇条書きで。月の受取額は金額か「未確認と理由」のどちらかで必ず書く。最後に、この実行の子の数とモデルを 1 行で書く。
