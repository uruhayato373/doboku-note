---
name: code-audit
category: dev
description: >
  コードの重複・層の向き・責務の混在を、機械検査→Codex の意味監査→Sonnet の裏取り→起票で継続的に見直す。Use when user asks to [コード監査, 冗長なコードを探す, 依存の向きを確認, /code-audit].
domain: ops
---

# /code-audit — コードの構造の継続監査

機械で決まるものはスクリプト（トークン 0）、意味の判断だけ Codex、裏取りは Sonnet、採否と起票は親が行う。前回の監査から変わった領域だけ読ませる。

## 引数
- 既定（`--changed`）: 前回の監査から変更のある領域だけ。月次レビューの 8d はこれ
- `--all`: 全領域（初回・基準を変えたあと）
- `--area <名>`: 1 領域（名前は `scripts/lib/architecture-rules.mjs` の `AUDIT_AREAS`）

## 分担（段ごとに担当とコストを分ける）
| 段 | 担当 | コスト |
|---|---|---|
| 1 機械検査 | `npm run check-architecture`（層の向き・循環・巨大・重複。CI と pre-commit でも動く） | 0 |
| 2 絞り込み | `node scripts/code-audit/prepare.mjs` が変更のある領域の brief を書く | 0 |
| 3 意味監査 | Codex（既定のモデル・reasoning high・読み取り専用）。1 領域 1 回 | 中 |
| 4 裏取り | `code-audit-verifier`（Sonnet）。1 領域 1 体 | 小 |
| 5 採否・起票 | 親 | 小 |

## 手順
1. `npm run check-architecture` が exit 0 であること（赤なら先に直すか、意図した例外を baseline へ）
2. `node scripts/code-audit/prepare.mjs [--all|--area <名>]`。全部「監査不要」なら終わり（Codex を起こさない）
3. 領域ごとに Codex を background で起こす（並行は 2 本まで）。呼び方は `.claude/codex/code-audit.md` の冒頭。出力は `.tmp/code-audit/<領域>/findings.json`
4. findings.json が JSON として読めることを `node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <path>` で確かめる。読めなければ `codex.log` を見て同じ領域を 1 回だけ起こし直す
5. 領域ごとに `code-audit-verifier` を起こし、findings.json と brief のパスを渡す（同時 2 体まで）
6. 親が `confirmed` だけを見て採否を決める。似た指摘は 1 枚に束ね、`npm run todo:add -- --body-file …` で起票する（本文の先頭に `要約:`、起点に file:line。読者や数字に誤りが出るものは種類 不具合・tier 中、ほかは 改善・低。領域はサイトか管理）。`minor` は起票しない
7. 監査した領域ごとに `node scripts/code-audit/prepare.mjs --record <領域>` で監査済み commit（develop との分岐点。squash で消えない）を記録し、`.claude/state/code-audit/last.json` を develop へ commit する
8. 報告: 領域ごとの指摘数 → confirmed 数 → 起票したカード番号

## 基準を変えるとき
- 層のルール・巨大の行数・重複の行数・領域: `scripts/lib/architecture-rules.mjs` だけを直し、`node scripts/checks/check-architecture.mjs --update-baseline` で baseline を取り直す
- 直して違反が減ったら `--update-baseline` で締め直す（増やす方向の更新は理由をコミットに書く）
