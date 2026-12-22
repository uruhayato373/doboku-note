---
name: feedback_new_tool_doc_wiring
description: "新スクリプト/ツール追加時はdiscoverability配線＋commit前/doc-sync。機械ゲートは意味ドリフトを拾えない。handoff棚卸しは/doc-declutter経由で前送りタスクを抽出してから削除"
metadata:
  type: feedback
---

## 新しいスクリプト・経路を足したら参照を張り `/doc-sync`
近い skill/policy から1行参照を張り、似た既存ツールとの棲み分けを書き、commit 前に `/doc-sync`。
**Why:** `check-doc-refs`/`check-doc-coupling` はパスの実在と台帳しか見ず、**案内が別ツールを指したままの意味ドリフトは拾えない**。新経路（`figure-reel-create.mjs`）がどこからも参照されず、ゲートは全部緑だった。ゲートが緑でも省略しない。

## handoff 棚卸しは `/doc-declutter` 経由・前送りを抽出してから削除
2026-07-14、完了マークと PR merged だけで「完了」と判定し、同居する残タスクを抽出せず退避して消失させた（ユーザー指摘）。
- 前送りの節・マーカーを全部拾って backlog へ→`git rm`。抽出なしの削除は禁止。`_archive/` は作らない（記録は git 履歴）。`check-handoff-extraction`（pre-commit）が素通りを止める。
- スキル/エージェントが「無い」と断定する前に Glob `.claude/skills/**/SKILL.md` で探す。

関連: [[feedback_gate_zero_coverage_false_pass]]
