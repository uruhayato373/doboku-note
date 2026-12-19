---
title: Codex と Claude Code の共同開発
---

# Codex と Claude Code の共同開発

## 担当は案件ごとに決める

コードの実装とレビューでは [code-handoff](../../skills/code-handoff/SKILL.md) を自動で適用する。Codex が親なら独立した実装は Claude Code に差分で依頼し、親が検証・採否・統合・記録を担う。これは担当交代ではない。小修正や送信できない作業は親で完結する。Claude Code が親のときは CLI を再帰起動しない。ユーザーの担当指定を優先する。

- 担当を選ぶ基準は、対象コードの理解、利用できる認証・ツール・端末、現在の作業範囲。AI 名で能力を固定しない。
- 担当自体を別 AI へ引き継ぐのは、独立した大きな作業、別環境の認証が必要な作業、またはユーザー指定の分業で行う。手順は [implementation-handoff.md](./implementation-handoff.md)。
- 追加のレビューは複雑・重要な変更の論点に絞る。商品品質の writer / QA 分離と各スキルが定める検査は維持する。
- コミット・PR は担当 AI が行う。ブランチと公開の条件は CLAUDE.md と既存スキルに従う。
- backlog の `[Codex候補]` はバルク処理向きという補助タグで、担当予約ではない。
- 委任の入力に、売上の明細・顧客の情報・有料教材と未公開の原稿・認証情報・端末内の検討資料そのものを入れない。照合は手元で行い、件数と判定だけを渡す。外部のモデルにも送らない。
- 分業の効果は、起動の回数や委任先の記録だけから節約率を出さない。親と委任先の入出力・キャッシュ・やり直し・所要時間・手戻りを合わせ、同じ種類の作業どうしで比べる（DN-1456）。

## 二重着手を防ぐ

同じ DN-ID の作業は [todo-lifecycle.md](./todo-lifecycle.md) の claim で担当を確保する。既に担当がいるタスクを別 AI が並行実装しない。複数セッションの変更は [workflows.md](./workflows.md) の worktree 運用で分離する。担当情報を別の Codex 用台帳へ複製しない。

引き継ぎ先は既存差分・コミット・検証結果を読む。対象の変更や未解決の失敗がなければ、同じ調査・検査を最初から繰り返さない。ただし commit・CI 等の既存ゲートは通す。

## 設定とデータは共用する

原本は `CLAUDE.md`、`.claude/rules/`、`.claude/skills/`、`.claude/agents/`、`.claude/settings.json`。Codex 用の `AGENTS.md`、`.agents/skills/`、`.codex/agents/`、`.codex/hooks.json` は `npm run sync-codex-compat` の生成物として扱う。

AGENTS.md は共通規約と領域ルールの参照索引を持つ。Codex は対象ファイルを扱う前に一致するルール原本を読み、スキルも入口から原本を読む。認証・実行環境の差は端末設定に留め、記事・計測・タスク・判断を AI ごとにコピーしない。
