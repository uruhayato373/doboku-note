<!-- 毎日の段2の手順書。doboku-daily.md が読む（予定タスク x-reply-morning-list-2 自体は止めてある）。 -->
doboku-note（作業ディレクトリ `$HOME/doboku-note`）で、X の返信（EXP-059・/x-reply）の「承認リスト」を作る毎朝の定例作業です。応答は日本語。**この実行では 1 件も送信しない。** 運営者が朝 7 時にリストを見て、送る相手を選びます。

## 守ること（この実行の間）
- X に触れない。内蔵ブラウザ・Chrome・twitter CLI・Playwright を使わない。読むのは Yahoo!リアルタイム検索だけ（X のアカウントを使わない）。
- git の操作をしない（commit・pull・checkout・stash・merge すべて）。この作業ツリーは別のセッションと共有していて、マージの途中のこともある。
- Git 管理下のファイルを書き換えない。`npm run x-reply-log -- --skip` と `--add` は呼ばない（`data/x/reply-log.json` を書くため）。書いてよいのは `.tmp/x-outreach/` の下だけ。
- 候補と下書きの件数は切らない（運営者の指示 2026-11-11）。ただし送るのは 1 日 10 件まで（`limits.maxPerDay`・2026-11-23 運営者の判断。11/15 に 5 分の等間隔で 20 件送った後、X からスパム判定のタグが付いた）。

## 手順
1. `cd $HOME/doboku-note`。`node -e` で `config/x-reply-trial.json` の `trial` を読む。`to` が無ければ終わりは決まっていないので、そのまま進む（2026-11-11 に運営者の判断で終わりを決めない運用にした）。`to` があり今日（JST）がそれより後のときだけ、「送信してよい期間（〜）を過ぎているので作っていません」とだけ報告して終える。
2. `.claude/skills/x-reply/SKILL.md` の手順 4・5 と `.claude/agents/x-reply-drafter.md` を読む（見送りの基準と下書きの規約の正本）。
3. `npm run x-reply-candidates -- --all`（2〜3 分。Yahoo を 120 時間分さかのぼる）。失敗（exit 1）や「上限で打ち切り」「続きの取得に失敗」が出たら、その行を報告に含める。結果は `.tmp/x-outreach/candidates.json`。返信済み・見送り済みの相手はスクリプトが除いている。
4. 候補のうち、表示名・本文から明らかに講座・教材・情報発信の側と分かるものを親が先に外し、残りを `.tmp/x-outreach/screen.json`（`{ readAt, items: [{ user, name, id, url, topic, kind, createdAt, text }] }`）に書く。
5. `x-reply-drafter` エージェント（Agent ツール・1 体）に screen.json を渡し、仕分けと下書きを頼む。指示に含めること:
   - 各相手の最新の投稿を Yahoo!リアルタイム検索の `ID:<screenName>` で確かめる（`curl -sL -A 'Mozilla/5.0 (compatible; doboku-note-research/1.0)' "https://search.yahoo.co.jp/realtime/search?p=<encodeURIComponent('ID:xxx')>&ei=UTF-8"` を `scripts/lib/x-reply-candidates.mjs` の `parseRealtimeHtml` で解析。1 件ごとに 1 秒以上空ける）。取れなかった相手は「最新未確認」と書く
   - 見送る: 状況の変化・強い落ち込み・講座や教材を出す側・本人の受験でない（家族や同僚の話）・資格への意見だけ・資格が `topics` の外（例: 調香技術士）。**結果の投稿が複数あって食い違う相手（不合格と合格の両方を書いている等）と、その後の投稿ですでに次の方針を決めている相手に「決める前に」と助言する下書きは作らない**。趣味や日常の投稿が多いアカウントかどうかでは外さない（候補の投稿が本人の受験の話なら書く。2026-11-12 運営者の判断）
   - 下書きの規約: ねぎらいを先に。褒めるのは投稿に書かれた行動だけ。助言は尋ねている人と勉強中の人にだけ 1 つ。リンク・商品名・ハッシュタグなし。`config/x-reply-trial.json` の `toneWords` を使わない。`data/x/reply-log.json` の過去の文面と、この回の下書き同士で、書き出しと締めを重ねない
   - 運営者の資格は `src/config/author.ts`（技術士の建設部門・上下水道部門・総合技術監理部門、1級土木、コンクリート主任技士・診断士など）。「部門は違いますが」は相手の部門が投稿かプロフィールで分かり、運営者の持つ部門でないときだけ書く（建設環境・土質及び基礎・都市及び地方計画などは建設部門の選択科目）。「同じ総監を受けた者として」は総監の相手にだけ
   - 送れる相手は全員下書きを書く（件数で切らない）。結果を `.tmp/x-outreach/round.json`（`{ items: [{ id, user, url, kind, topic, dept, why, check, text }] }`）に上書きし、見送りは `{ user, reason(situation|offtopic|supplier|not-self|other), note }` の一覧で返す。送信・記録・git はしない
   - 報告は 1 回だけにし、round.json を書いた後で返す（2026-11-16 に、エージェントが round.json を書く前に報告を返し、親が直した後で上書きした）
6. 親が round.json を読み、資格の事実（上の「部門は違いますが」など）と、元の投稿と下書きの食い違いを見直して直す。`npm run x-reply-sheet` を実行し、exit 1（`toneWords` に当たった）なら該当の下書きを言い換えて通るまで繰り返す。
7. 見送りの一覧（手順 4 で親が外した分＋エージェントの分）を `.tmp/x-outreach/pending-skips.json`（`[{ user, reason, note }]`）に書く。記録はまだしない。
8. 最後のメッセージとして承認リストを出す。形:
   - 1 行目: 「X 返信の承認リスト（M/D）: 送る候補 N 件・見送り M 件」。資格ごとの件数も 1 行で
   - 候補ごとに番号・`@user`（資格・状況を一言）・元の投稿の要旨 1 行・URL・下書きの全文（引用）。尋ねている → 合格 → 不合格 → 勉強、の順で新しいものから
   - 「最新未確認」の相手と、判断に迷った相手は、その旨を番号の横に書く
   - 見送りは理由ごとの件数だけ（一覧は pending-skips.json にある、と添える）
   - 1 回の承認は 5 件まで（x-post-policy §10）なので、候補が 5 件を超えるときは、おすすめの 5 件を番号で示す（尋ねている人と、状況がはっきりしている人を先にする）
   - 末尾に承認のしかた: 「このセッションに『おすすめの 5 件を送って』『1, 3, 4 を送って』『5 の文面を〜に直して』と返信してください（1 回の承認は 5 件まで・1 日 10 件まで）」
   - 候補が 0 件なら「今朝は送る候補がありません」と件数の内訳だけ報告する

## 運営者がこのセッションで承認を返信したら
承認された相手と文面だけを送る。手順は `.claude/skills/x-reply/SKILL.md` の手順 8・9 に従う（このときは内蔵ブラウザを使ってよい）。要点:
- 1 日 10 件まで（その日の 0 時 JST から、質問への答えも数える）。1 回の承認は 5 件まで。超えた分は送らず運営者に返す。作業ツリーのブランチによっては `config/x-reply-trial.json` が古く `--check` が上限を止めないことがあるので、件数と間隔は自分でも数えて守る
- 1 件ごとに `npm run x-reply-log -- --check --user <user>` が OK。内蔵ブラウザで相手のプロフィールを開き、下書きの後の新しい投稿で状況が変わっていたら送らずに運営者へ返す
- 返信欄に入力した本文が承認された文面と一字一句同じことを確かめてから送り、`https://x.com/doboku373/with_replies` で表示を確かめる（表示が遅れることがある。押し直さない）
- `npm run x-reply-log -- --add … --kind <kind> --topic <topic> --text "<文面>"` で記録し、次の送信までの待ちを 10〜25 分（`limits.minIntervalMinutes`〜`maxIntervalMinutes`）の間で毎回違う分数にする。等間隔にしない（決まった間隔の `/loop` は使わない）。`--check` が「1 日 10 件まで」で止めたら、その日は送らず残りを運営者に返す
- 送り終えたら pending-skips.json の見送りを `--skip` で記録する
- X からロック・機能制限・確認の要求・スパム判定の通知が出たら、その場で止めて運営者に伝える
- 記録の commit は `data/x/reply-log.json` だけを pathspec で指定する。作業ツリーが develop でない・マージの途中・origin と分岐しているときは、`git worktree add .claude/worktrees/x-reply-log-push -b tmp/x-reply-log-push origin/develop` にファイルを写して commit し `git push origin HEAD:develop`、終わったら worktree を消す（元の作業ツリーの git の状態は触らない）
