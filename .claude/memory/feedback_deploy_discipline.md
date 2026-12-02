---
name: feedback_deploy_discipline
description: "ブランチ運用(doc/バルクはdevelop直・コードはPR)・PRはエージェントで見張り緑ならsquash(既定)・UI反復中は本番デプロイしない・MDXコンポーネント3点同時commit／develop 直 push（doc・追跡解除・todo）でも CI ゲートは落ちる。push 前に該当ゲートを手元で回す／PR を作ったら確認なしで Auto-fix（ccd_pr set_monitor auto_fix）を有効にする"
metadata:
  type: feedback
---

## ブランチ運用規律（性質別運用）
真実源は **CLAUDE.md「ブランチ運用ルール / 性質別運用ガイド」節**（memory は Why の補足）。
- ドキュメント改訂・MDX の小修正 → `develop` 直 push。バルク content（`/exam-keyword-cycle` 等）も既定で `develop` 直 push（`--pr` 指定時のみ週次 PR）。
- コード系（`src/`, `scripts/`, `package.json`, 新規スキル, CI 設定）→ PR 必須（base = `develop`）。
- main マージ（= deploy 発火）は `/deploy`（実体は `npm run deploy:main`）経由でユーザーがタイミング判断。例外: 本番障害 hotfix のみ `--base main` 直（merge 後 main → develop 逆 merge）。
- 判断基準: 「revert 可能性 5% 以上」「他者/他エージェントとの衝突可能性」のいずれか Yes なら PR、両方 No なら直 push。
- worktree は例外: 2 エージェント以上が物理的に同時実行 AND 継続 30 分以上 AND wall-clock 短縮が必要、のすべてを満たすときのみ。量産バッチは remote agent（`/schedule`）。
- CSS・ビルド絡みは `.next` 削除 → dev 再起動 → ブラウザ hard-refresh で実機確認してから deploy。main への deploy は「ユーザーが視認確認した」または「明示的に deploy 指示」のとき。

**Why（3 段階）:** (1) 2026-04-21 KaTeX フォント修正を 3 段階（PR #55/#56→#57/#58→#59/#60）で main へ deploy し Cloudflare Pages ビルド＋Actions を浪費（「main への小刻み deploy 禁止」）。(2) 2026-04-23 全変更 PR 運用が個人開発で過剰（並行ブランチ 9+・develop 32 コミット遅延・self-merge ばかり）→性質別運用へ。(3) 2026-04-24「起点過去問 1 問 = 1 PR」の過小粒度 PR で worktree が 3+ 孤児化、AV スキャナ負荷で Kernel-Power 41 / BugCheck=0 の OS フリーズ→バルク content も develop 直 push 既定、worktree は例外化。

## PR を出したら、エージェントで CI を見張り、緑なら develop へ squash で入れる（既定・2026-10-26）
運営者「agentで監視をデフォルトにしておいて」。PR（base = develop）を出したら、マージしてよいかを聞かずに、バックグラウンドのサブエージェント（sonnet）で `gh pr checks <n> --watch` を待たせ、全チェックが pass（skipped は可）かつ MERGEABLE なら `gh pr merge <n> --squash --delete-branch` まで進める（`--admin` は使わない）。赤やコンフリクトならマージせずに原因を報告し、直してから同じ形で見張り直す。マージ後は MERGED とマージコミットを確かめ、作業用の worktree を片づけて報告する。
- **Why:** 2026-10-26 の 1 日で PR #1228〜#1243 の十数本を毎回「緑なら入れますか」と聞き、毎回「エージェントで見張って入れて」と返された。聞く手間だけが増えていた。
- **How to apply:** 対象は develop 宛ての PR だけ。main への昇格（デプロイ）は従来どおり運営者の「デプロイして」か `/deploy` を待つ。base が develop でない PR・draft の PR・運営者が「自分で見る」と言った PR は見張らない。

## UI/デザイン反復中は毎回本番デプロイしない
2026-06-16、総監 r0X-secondary のペルソナ導線修正で、選択肢ラベルに「…してからデプロイ」があったため即 develop→main 昇格したところ、「デザインを大幅修正していきたいので毎回デプロイするのはやめたい」と表明された。develop 反映かローカル `npm run dev`（:3020）で反復し、**本番デプロイはユーザーが明示的に「デプロイして」と言ったときか設計確定時のみ**。develop/ブランチに公開プレビュー URL は無い（main push のみ本番）。完了報告は「develop 反映済み・本番は未デプロイ」と明示し、選択肢にも「デプロイ」を既定で含めない。

## develop→main 昇格
手順は `npm run deploy:main` だけが持つ（検査待ち・merge commit 作成・push の実体確認・デプロイ待ち・本番確認。手での main への push はフックが止める）。機械が持たない知見だけ残す:
- **CI deploy が Checkout でハング**する前例（18分）→ `gh run cancel` → `gh run rerun`。
- **PR をマージする前に向き先（baseRefName）を見る**（2026-10-10）: dependabot の**セキュリティ更新**の PR は `dependabot.yml` の `target-branch: develop` に関係なく既定のブランチ（main）へ向く。#925（Next 16.3.8）を確かめずにマージし、develop を通らずに main へ入ってデプロイが起動した。`gh pr view <n> --json baseRefName` が develop でなければ、`gh pr edit <n> --base develop` で付け替えてから入れる
- **ブランチの片づけは squash を見分ける**（2026-10-10）: `git rev-list origin/develop..<b>` が 0 でなくても、squash で取り込み済みなら中身は develop にある。`git merge-tree --write-tree origin/develop <b>` の tree が develop の tree と同じか、`gh pr list --head <b> --state merged` のマージのコミットが `git merge-base --is-ancestor` で develop にあるかで判定してから消す。どちらでもないものは別セッションの作業なので、運営者に扱いを聞く
- **`.git/index.lock` で止まったら**: `ls -la .git/index.lock`（時刻）と `pgrep -fl "git "` で動いている git が無いことを確かめてから消す。動いていれば待つ

## MDX 新規カスタムコンポーネントは3点同時 commit（本番 build の不変条件）
(1) 本体 `src/components/ui/X/X.tsx` (2) `src/lib/component-loader/index.ts` の common 登録 (3) MDX 内 `<X />` 使用。欠けると本番 `next build`（Turbopack）が落ちる（本体欠落=`Module not found`、loader 欠落=prerender `Expected component X to be defined`）。dev は HMR + `SafeMDXRemote` の try/catch で隠すため dev では動く。
- **Why:** 2026-06-02、/tools 3本のデプロイが SatTextLink 本体の untracked と loader 登録漏れで2回連続失敗（prod は last-good 据え置きで tools が404）。
- **How to apply:** 本体+loader+MDX は1コミット。デプロイ前に (a) loader の全 `@/components/...` import 先の実在 (b) 全 `.local/r2/posts/**/article.mdx` の `<Upper>` タグの loader 登録、を突合。`npm run type-check` は Module not found を捕捉しない。共有ツリーでは `git commit -m "..." -- <pathspec>` で原子化（[[feedback_session_start_git_sync]]）。

## 日付待ちの準備ブランチは、作った日に draft PR で CI を回す（2026-10-22）
`prep/civil2-after-exam-1026`（10/26 にマージする予定）を運営者の指示で前倒しして PR にしたら、CI が赤だった。原因は生成物の索引の不一致と、新しいページで件数が 245→246 になる固定値のテスト。準備した 10/21 から一度も CI を通っておらず、マージ当日に初めて分かる作りだった。
- **How to apply:** 日付待ちのブランチも作った時点で draft PR（base は develop）を開いて CI を回し、緑にしておく（マージは日付まで待つ）。マージしたら、そのブランチ名を書いたカード（`git grep -n <branch> -- .claude/todo/backlog.md`）を同じ手順で「マージ済み」に直す（10/22 は 4 枚が「10/26 にマージ」のまま残り、後から直した）。

**2026-11-07 の失敗**: 「緑ならマージ」の指示で、`set_auto_merge` が UNSTABLE で断られたあと `gh pr merge --squash --auto` を実行した。develop に必須チェックが無いので、自動マージの予約にならず、audit と build の完了前にその場でマージされた（PR #1443）。必須チェックの無いブランチでは `--auto` は「緑を待つ」にならない。緑を待つ指示のときは `--auto` を使わず、チェックの完了を確かめてから `gh pr merge --squash` を実行する。2026-11-19 に「自動でマージして」で同じ手順を踏み、PR #1666 が build・e2e の完了前にマージされた（このメモを読んでいても再発）。以後は `scripts/lib/agent-hooks.mjs` の `ghAutoMerge` がフックで `gh pr merge --auto` を止める。

## 直pushもCIゲート（旧 feedback_direct_push_ci_gate）

develop へ直 push する変更でも、quality:audit の ci ゲートが読む面に触れていれば develop が赤になる。2026-10-20 に 1 日で 2 回起きた: (1) 週次スキルにコマンドを書き足して `review-wiring.json` への登録を忘れ `check-review-wiring` が赤、(2) 無視対象の追跡解除で `check-x-card-render` の対象が 0 件になり検査不成立。2026-10-23 にも (3) note マガジンへ今の版を足した収録記録（`data/note/magazines.json`）を直 push し、旧版が残るぶんライブの本数が増えて `check-magazine-membership` が赤、無関係の PR まで落ちた。pre-commit の `--staged` はライブ軸を見ないので素通りしていた → snapshot を含む commit では手元でもライブ軸を見るようにした（回帰テスト付き）。

**Why:** doc・todo・追跡解除は「コードではない」ので PR を通さず、CI の結果を見るのが push の後になる。赤の develop は他セッションの PR まで巻き込む。

**How to apply:** スキル本文・config・`data/`・`.gitignore`・`git rm --cached` を含む直 push の前に `npm run quality:audit:ci` を回す（重いので worktree で background）。push 後は develop 先端の Pre-merge check が success になるまで見届けてから完了と言う。関連 [[feedback_deploy_discipline]] [[feedback_gate_zero_coverage_false_pass]]

**コンテンツの直 push も同じ（2026-11-10）**: ショート 6 本の台本（`content/sns/video-packs/**/shorts-design.json` と `youtube.json` の shorts）を develop へ直 push し、`check-youtube-shorts`（描画前の sha・予約日時を必須にしていた）と `registry-video-state` の往復のテスト（台帳に行が無い）が赤になった。他セッションの PR（水産部門の入口）が数時間止まった。`youtube.json`・`content/registry/**`・`pop-image.json` を変える push は、コンテンツでも audit:ci を回してから。

**台帳だけの push は CI が走らない（2026-11-06）**: `.claude/todo/**` と `.claude/state/todo-claims.json` だけの push は `ci.yml` の `paths-ignore` で飛ばす。push の 37% がこれだった。ゲートは pre-commit と `todo:add`。文書だけの push のビルドは残した（300 回中 8 回で、ジョブの分岐を足すほどの効果が無い）。

**PR に出す変更は手元で全件を回さない（2026-11-06）**: `quality:audit:ci` は `unit-tests`（`npm test`）を含み、PR の CI が同じものを回す。手元は変更に関係するテストと検査だけにして、全件は CI に任せる。上の手元の全件は develop へ直 push する変更と、他セッションの未コミット作業を拾うときだけ。**Why:** 同じ全件を手元と CI で二重に回し、手元の分は結果を待つ時間の分だけ作業が止まった。

**config の 1 値でも同じ・赤の PR を merge した（2026-11-12）**: 棚卸しの続きで `config/business-direction.json` の `qualityDefects` を `supply: none` に変え、audit:ci を回さずに develop へ直 push した。`tests/business-direction.test.mjs` が実 config の supply を期待値に持っていて赤になり、次の PR（#1567）の CI で初めて見えた。さらに `gh pr checks --watch` の終了だけを見て `gh pr merge --squash` を叩き、FAILURE 1 件のまま #1567 を merge した（`gh pr merge` は赤でも止めない）。**How to apply:** merge の前に `gh pr view <n> --json statusCheckRollup` で FAILURE が 0 件か必ず読む（watch の終了は緑の意味ではない）。`config/` の値を変える直 push は、値を期待値に持つテストを `git grep '<id>' tests` で探して回してから。

**改訂版の作り直しは旧行を先に止める（2026-11-25）**: DN-1239 で通常動画の場面・表紙を作り直し（`storyboard.json`・`cover-design.json`・`content/registry/**`）、audit:ci を回さずに develop へ 6 回直 push した。止めていない旧行（`youtube.longform`・uploaded_private）が新しい制作入力と食い違い、`R12`・`check-youtube-covers` で 03:31 から develop が赤のままになった。加えて新しい採用表紙の `driveFileId` を記録し忘れ、`check-youtube-cover-handoff` も赤。**How to apply:** 改訂版の作り直しで元の動画パックの入力を変える前に、旧行の `registry stop --reason superseded`（運営者だけ）を頼む。採用表紙を変えたら `drive-vault-sync --group content-media --verify --deep --cloud --commit --paths-file` で ID まで書く。直 push のあとは develop の Pre-merge check を見届ける。

## PRはAuto-fix常時オン（旧 feedback_pr_autofix_always_on）

PR を作成したら、運営者に聞かずに Auto-fix を有効にする（`mcp__ccd_pr__set_monitor` に PR の url と `auto_fix: true`・`address_comments: true`）。報告では「Auto-fix を有効にした」と 1 行書き、「有効にしますか」とは聞かない。

**Why:** 2026-12-02、PR を作るたびに「Auto-fix を有効にしますか」と聞かれ、毎回「有効にする」と答えていた。アプリの設定には既定でオンにする項目が無い（Code タブの設定を確認済み）。

**How to apply:** `gh pr create` の後に `get_status` で bind を確かめ、続けて set_monitor を呼ぶ。auto-merge は有効にしない（別の判断。[[feedback_deploy_discipline]]）。
