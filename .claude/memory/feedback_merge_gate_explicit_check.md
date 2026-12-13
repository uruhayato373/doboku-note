---
name: merge-gate-explicit-check
description: PR のマージは CI の失敗 0 件を条件式で確かめてから。表示コマンドと && でつながない
metadata:
  node_type: memory
  type: feedback
  originSessionId: 27e3f64b-b23d-4d93-b075-347b219d4362
  modified: 2026-12-08T01:22:40.610Z
---

PR をマージする前に、CI の結果を「読む」だけでなく条件として判定する。`gh pr view … --json statusCheckRollup && gh pr merge …` のように表示コマンドと `&&` でつなぐと、表示は失敗があっても exit 0 なので、赤いままマージされる。

**Why:** 2026-12-08、PR #1886 で audit と build が FAILURE なのに、状態の表示とマージを 1 コマンドにつないで squash マージした（本番反映の前に気づき、develop に修正を積んで回復）。原因は新記事への RelatedKeywords の slug の誤り（`-guide-` を挟んだ存在しない slug）と、新しい e-Gov 法令 ID の写しの未同期（`npm run egov-laws -- --sync`）で、どちらも pre-commit では止まらず CI の audit・build だけが止める。

**How to apply:** マージは別のコマンドに分け、先に `gh pr checks <番号>` の終了コード（失敗があれば非 0）か `mergeStateStatus == CLEAN` を確かめる。`gh pr checks --watch` の完了通知（exit 0）は「待ち終わった」だけで緑の証明ではないので、出力の fail 行も読む。新しい法令へリンクした記事・RelatedKeywords を足した記事は、push 前に `npm run quality:audit -- --only egov-links,internal-links` を回す。関連: [[feedback_deploy_discipline]] [[feedback_shell_fail_fast]]
