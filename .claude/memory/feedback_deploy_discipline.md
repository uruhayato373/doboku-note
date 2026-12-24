---
name: feedback_deploy_discipline
description: "ブランチ運用（doc/バルクは develop 直・コードは PR）・main 昇格は運営者が判断・PR は見張って緑なら squash（--auto 禁止・向き先確認）・Auto-fix は聞かずに有効化（auto-merge は別）・UI 反復中はデプロイしない・develop 直 push でも CI は落ちるので該当ゲートを先に回す"
metadata:
  type: feedback
---

## ブランチ運用
正典は CLAUDE.md（§2 ブランチ・§10）。ここは Why と補足。
- ドキュメント・MDX の小修正・バルクの content は `develop` 直 push。コード系（`src/`・`scripts/`・`package.json`・新規スキル・CI 設定）は PR（base=develop）。「revert 可能性5%以上」か「他エージェントとの衝突可能性」のどちらか Yes なら PR。
- **main への昇格（デプロイ）は運営者がタイミングを判断**（`/deploy`、実体は `npm run deploy:main`）。例外は本番障害の hotfix のみ main 直（merge 後に develop へ逆 merge）。**main への小刻み deploy 禁止**。
- CSS・ビルド絡みは `.next` 削除→dev 再起動→hard-refresh で実機確認してから。deploy は運営者が視認確認したか明示的に指示したときだけ。
- 経緯: 小刻み deploy でビルドを浪費／全変更 PR は個人開発で過剰／1問1PR で worktree が孤児化し OS がフリーズした。

## PR を出したら、エージェントで CI を見張り、緑なら develop へ squash（既定・2026-10-26）
運営者「agentで監視をデフォルトにしておいて」。マージしてよいかを聞かず、sonnet のサブエージェントに `gh pr checks <n> --watch` を待たせ、全 check が pass（skipped 可）かつ MERGEABLE なら `gh pr merge <n> --squash --delete-branch`（`--admin` は使わない）。赤・コンフリクトはマージせず原因を報告し、直して見張り直す。後で MERGED とマージコミットを確かめ、worktree を片づけて報告。
- 対象は develop 宛てだけ。main への昇格は「デプロイして」か `/deploy` を待つ。draft・base が develop でない PR・運営者が「自分で見る」と言った PR は見張らない。
- **merge の前に `gh pr view <n> --json statusCheckRollup` で FAILURE 0 件を読む**（watch の終了は緑の意味ではない。`gh pr merge` は赤でも止めない・2026-11-12）。
- **`--auto` は使わない**。develop に必須チェックが無く、完了前にその場でマージされる（2026-11-07・11-19 に再発し、`agent-hooks.mjs` の `ghAutoMerge` がフックで止める）。
- **向き先（baseRefName）を見る**: dependabot のセキュリティ更新 PR は `target-branch: develop` に関係なく main へ向く。`gh pr edit <n> --base develop` で付け替える（2026-10-10、main へ入ってデプロイが起動した）。

## PR を作ったら Auto-fix を聞かずに有効化（2026-12-02）
`mcp__ccd_pr__get_status` で bind を確かめ、`set_monitor`（url・`auto_fix: true`・`address_comments: true`）。報告に「Auto-fix を有効にした」と1行。「有効にしますか」と聞かない（毎回「する」と答えていた。アプリに既定オンの設定は無い）。**auto-merge は有効にしない**。

## UI/デザイン反復中は毎回本番デプロイしない
運営者（2026-06-16）「毎回デプロイするのはやめたい」。develop かローカル `npm run dev` で反復し、**本番は「デプロイして」と言われたときか設計確定時のみ**。完了報告は「develop 反映済み・本番は未デプロイ」、選択肢に「デプロイ」を既定で含めない。

## 機械が持たない知見
- CI deploy が Checkout でハングしたら `gh run cancel`→`gh run rerun`。
- ブランチの片づけは squash を見分ける: `rev-list` が0でなくても取込済みのことがある。`git merge-tree --write-tree origin/develop <b>` が develop の tree と同じか、`gh pr list --head <b> --state merged` のマージコミットが develop の祖先かで判定。どちらでもないものは別セッションの作業なので**運営者に扱いを聞く**。
- `.git/index.lock` で止まったら時刻と `pgrep -fl "git "` で動いていないことを確かめてから消す。動いていれば待つ。

## MDX の新規コンポーネントは3点同時 commit
(1) 本体 `src/components/ui/<X>/<X>.tsx` (2) `src/lib/component-loader/index.ts` の登録 (3) MDX の使用。欠けると本番 `next build` が落ちる（dev は try/catch で隠す・`type-check` は Module not found を拾わない）。デプロイ前に loader の import 先の実在と、記事の大文字タグの登録を突合。共有ツリーでは pathspec commit。

## 日付待ちの準備ブランチは作った日に draft PR で CI を回す
2026-10-22、一度も CI を通っていない準備ブランチがマージ当日に赤と判明。マージは日付まで待つ。マージしたら、そのブランチ名を書いたカード（`git grep -n <branch> -- .claude/todo/backlog.md`）を「マージ済み」に直す。

## develop 直 push でも CI ゲートは落ちる
doc・todo・追跡解除・config・`data/` の直 push で、何度も develop が赤になり他セッションの PR まで止めた（review-wiring の登録漏れ、追跡解除で対象0件、収録記録の snapshot、ショートの台本と台帳、`config/` の値を期待値に持つテスト）。
- スキル本文・config・`data/`・`.gitignore`・`git rm --cached` を含む直 push の前に `npm run quality:audit:ci`（worktree で background）。`youtube.json`・`content/registry/**`・`pop-image.json` はコンテンツでも同じ。
- `config/` の値を変える直 push は、`git grep '<id>' tests` で期待値に持つテストを探して回す。
- push 後は develop 先端の Pre-merge check が success になるまで見届けてから完了と言う。
- **PR に出す変更は手元で全件を回さない**（CI が同じものを回す。手元は関係する検査だけ）。
- `.claude/todo/**`・todo-claims.json・`.claude/memory/**` だけの push は `ci.yml` の paths-ignore で CI が走らない（ゲートは pre-commit と `todo:add`）。
- **動画の改訂版の作り直しは旧行を先に止める**: 制作入力を変える前に旧行の `registry stop --reason superseded`（**運営者だけ**）を頼む。採用表紙を変えたら `drive-vault-sync --group content-media --verify --deep --cloud --commit --paths-file` で driveFileId まで記録（2026-11-25、develop が赤のままになった）。

関連: [[feedback_session_start_git_sync]] [[feedback_gate_zero_coverage_false_pass]]

**push の直後に deploy:main を走らせない（2026-12-24）**: 検査の run がまだ登録されていないと、一つ前の合格済み commit が昇格先に選ばれ、exit 0 で「完了」と出る。`gh run list --branch develop` に push した commit の Pre-merge check が出てから始め、終わったら出力の「昇格先」が出したい commit かを読む。
