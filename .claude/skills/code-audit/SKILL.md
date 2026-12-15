---
name: code-audit
category: dev
description: >
  コードの重複・責務の混在（月次・変更分）と、アトミックデザイン・DDD・依存性逆転の理想形との差（四半期）を、機械検査→Codex→Sonnet の裏取りで監査する。Use when user asks to [コード監査, 設計監査, 冗長なコードを探す, 依存の向きを確認, /code-audit].
domain: ops
---

# /code-audit — コードの構造の継続監査

機械で決まるものはスクリプト（トークン 0）、意味の判断だけ Codex、裏取りは Sonnet、採否と起票は親が行う。監査は 2 種類あり、どちらも作り直しは提案しない。

| 種類 | 見るもの | 頻度 | 物差し |
|---|---|---|---|
| コード（既定） | 同じ処理の別実装・責務の混在・無駄な処理。前回から変わった領域だけ | 月次 | 実害（不具合・食い違い） |
| 設計（`--lens design`） | 理想形との差分と成熟度（0〜3）。全体を読む | 四半期（90 日） | `architecture-rules.mjs` の `DESIGN_AREAS`（アトミックデザイン・DDD・依存性逆転） |

## 引数
- 既定（`--changed`）: 前回の監査から変更のある領域だけ。月次レビューの 8d はこれ
- `--all`: 全領域（初回・基準を変えたあと）
- `--area <名>`: 1 領域（名前は `scripts/lib/architecture-rules.mjs` の `AUDIT_AREAS`）
- `--lens design`: 設計監査。前回から 90 日未満なら「監査不要」で終わる（`--all` で日数を無視）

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
6. 親が `confirmed` だけを見て採否を決める。似た指摘は 1 枚に束ね、`npm run backlog -- file --body-file …` で起票する（本文の先頭に `要約:`、起点に file:line。読者や数字に誤りが出るものは種類 不具合・tier 中、ほかは 改善・低。領域はサイトか管理）。`minor` は起票しない
7. 監査した領域ごとに `node scripts/code-audit/prepare.mjs --record <領域>` で監査済み commit（develop との分岐点。squash で消えない）を記録し、`.claude/state/code-audit/last.json` を develop へ commit する
8. 報告: 領域ごとの指摘数 → confirmed 数 → 起票したカード番号

## 設計監査（`--lens design`）の手順
1. `node scripts/code-audit/prepare.mjs --lens design`。「監査不要」なら終わり。brief は `.tmp/code-audit/design-{atomic,domain,dependency}/brief.md`（理想形・モジュールの安定度 Ca/Ce/I・安定依存の違反候補・データや I/O を直接持つ部品）
2. 観点ごとに Codex を background で起こす（並行は 2 本まで）。呼び方は `.claude/codex/code-audit-design.md` の冒頭。出力は `findings.json`（成熟度・全体像・差分）
3. findings.json が JSON として読めることを確かめる（コード監査の手順 4 と同じ）
4. 観点ごとに `code-audit-verifier` を起こす（設計の指摘は「現状の記述と件数が実物どおりか」を照合する）
5. 親が報告書 `docs/reviews/YYYY-MM-DD-code-design-audit.md` を書く: 観点ごとの成熟度の表 → 全体像 → confirmed の差分（理想形・現状・最小の次の一歩）。前回の報告書があれば成熟度の推移を並べ、前回のファイルは削除する（git 履歴が記録を持つ）
6. 差分は観点ごとに束ねて起票する（種類 改善・tier 低。1 枚に「次の一歩」を最大 3 つ）。作り直しのカードは作らない
7. `node scripts/code-audit/prepare.mjs --record design` で記録し、`last.json` と報告書を develop へ commit する

## 基準を変えるとき
- 層のルール・巨大の行数・重複の行数・領域・設計の理想形: `scripts/lib/architecture-rules.mjs` だけを直し、`node scripts/checks/check-architecture.mjs --update-baseline` で baseline を取り直す
- 直して違反が減ったら `--update-baseline` で締め直す（増やす方向の更新は理由をコミットに書く）
