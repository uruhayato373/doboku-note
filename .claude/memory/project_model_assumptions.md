---
name: project_model_assumptions
description: "現行は Opus 5.5 前提。ハーネスは公式ガイド準拠で棚卸し済み（Opus 5: 2026-07-27、Opus 5.5: 2026-09-25）／Claude は API 従量課金を使わずサブスク内で処理する。モデル選定の判断軸はドル単価ではなく利用枠と速度"
metadata:
  type: project
---

現行モデル: **Claude Opus 5.5**（1M context・effort 既定 medium・thinking 無効化不可。2026-09-25 更新）。上位の Fable 5 は `Agent(model: "fable")`（条件は [[feedback_opus_sonnet_split]]）。

## サブスクのみ（2026-11-10 運営者明言）
- API の従量課金を払わず、Claude Code の枠内だけで処理する。モデル・effort はドル単価でなく**利用枠の消費と速度**で選ぶ（`/usage` で比較）。API 移行の注意点は対象外。

## ハーネスの棚卸し
- 汎用の検証指示・再チェック指示は書かない（自律検証と二重）。書くのは決定的ゲートだけ。
- 成果物は長さを校正する。**検出は全件、絞るのは表示**（落とす分は件数と参照先を書く）。「重大のみ」「N 件まで」は検出抑制になるので使わない。
- サブエージェントは原則 3 体まで。自分の作業の検証目的で spawn しない。
- エージェントに自分の実行モデルを条件分岐させない（モデルは自分を確実には知らない）。
- agents の多くは `model: sonnet` 固定なので、Opus 固有の調整を機械適用しない（対象は CLAUDE.md・skills・`model: inherit` の定義）。
- 機械的な段は effort を下げる。
- **モデル更新時**: 公式プロンプトガイドを実読して再棚卸し。サブエージェントへのテキスト量・画像 PDF の読み取り精度・並列数の上限も見直す（CLAUDE.md §5）。

関連: [[feedback_verify_your_excuses]]
