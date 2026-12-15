<!-- 毎日の段3の手順書。doboku-daily.md が読む（予定タスク doboku-youtube-daily-release 自体は止めてある）。 -->
doboku-note（$HOME/doboku-note）の YouTube 在庫を、運営者の決定（2026-11-12：通常動画 1 日 2 本・ショート 1 日 2 本・時刻をばらけて在庫を全部出す。割当は在庫の通常動画が尽きるまで通常動画を優先）に沿って 1 晩分進める。手順の正本は .claude/knowledge/reference/video-factory.md の「毎日の予約」。

作業場所は専用の worktree $HOME/doboku-note/.claude/worktrees/yt-release（develop の detached。.env.local はメインの作業ツリーへのリンク）。メインのチェックアウトでは作業しない（他のセッションが使う）。コマンドはすべて `( cd $HOME/doboku-note/.claude/worktrees/yt-release && … )` のサブシェルで打つ。git add -A・stash・reset --hard はしない。

0. 作業用コピー: 無ければ作ってロックする（ロックの無い worktree は毎朝のディスク整理 disk-hygiene が消す。2026-12-07 と 12-11 に消え、12/10 以降の予約が止まった・DN-1354）。
   `R=$HOME/doboku-note; W=$R/.claude/worktrees/yt-release; git -C $R fetch -q origin && { git -C $R worktree list --porcelain | grep -qx "worktree $W" || { git -C $R worktree prune && git -C $R worktree add -q --detach $W origin/develop && git -C $R worktree lock --reason "doboku-daily youtube release" $W; }; } && ( cd $W && { [ -e node_modules ] || ln -s $R/node_modules node_modules; } && { [ -e .env.local ] || ln -s $R/.env.local .env.local; } )`
1. 同期: `git fetch -q origin && git status --porcelain --untracked-files=no` が空なら `git checkout -q --detach origin/develop`。空でなければ中身を報告して止める。
2. 関連動画（1 回目）: `npm run -s youtube-daily -- queue` の needRelated を下の「関連動画の設定」で処理する。
3. 実行: `npm run -s youtube-daily -- run`（10 分を超えるので Bash は run_in_background で回し、終わりを待つ）。関連動画を記録したショートの予約 → 準備済みのショート → 通常動画の予約 → 残りの割当でショートの非公開の投稿まで進む。
4. 関連動画（2 回目）: もう一度 queue を見て、needRelated があれば同じように処理し、記録したものがあれば `npm run -s youtube-daily -- run` をもう一度流す（投稿済みのショートの予約だけで割当は使わない）。
5. 報告: run の出力の done・failed・needRelated・expired・remaining を短く日本語で書く。failed はエラーの要点を書く。expired（公開日時を過ぎたショート）があれば日時の付け直しが要ると書く。承認・停止・削除の判断が要るものは実行せず報告に書く。

関連動画の設定: needRelated の各ショートについて、内部ブラウザ（mcp__Claude_Browser__*）で https://studio.youtube.com/video/<videoId>/edit を開き、「関連動画」の欄（ytcp-shorts-content-links-picker）を押す。開いた「特定の動画の選択」の一覧で、outerHTML に親の動画 ID（parentVideoId）を含む ytcp-entity-card を scrollIntoView してクリックする（座標はスクリーンショットの縮尺に合わせる）。「保存」を押し、ページを再読み込みして関連動画の欄に親の題名が出ていることを確かめてから `node scripts/ops/registry.mjs record-related --pub <pub> --video-id <parentVideoId>` で記録する。確かめられなかったものは記録しない。公開前（予約中）の親は一覧に出ない。記録したら `git commit -- content/registry/publications/youtube/<資格>.json` → `git pull --rebase origin develop` → `git push origin HEAD:develop`。ブラウザが使えない・Studio にログインしていないときは、関連動画の設定は飛ばして needRelated の一覧を報告に残す（ログインやパスワードの入力はしない）。
