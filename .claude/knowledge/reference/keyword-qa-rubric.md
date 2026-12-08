---
title: キーワードページ採点ルーブリック（keyword-qa 5 軸・合格ライン）
---

# キーワードページ採点ルーブリック（keyword-qa 5 軸・合格ライン）

総監キーワードページ（pe-comprehensive-management）の採点ルーブリックの**真実源**。`keyword-qa`・`quality-cycle`（cem）・`scripts/content/gemini-scoring-trial.mjs` が毎回読む。採点側の規約で、リライト側は [03_リライト方法論方針.md](../../../docs/editorial/03_リライト方法論方針.md)。

軸の見直しの議論と履歴は人向けの [docs/editorial/02_採点ルーブリック方針.md](../../../docs/editorial/02_採点ルーブリック方針.md) に追記し、ユーザー承認後に本書へ反映して、下の「変更時に同期するもの」を揃える。

## 採点の基本設計

- **Generator/Evaluator 分離**: 採点は `keyword-qa` エージェント専任。リライト実行（`keyword-rewriter`）とは別エージェント（自己評価バイアス回避）
- **モデル**: keyword-qa は **Sonnet**（定型ルーブリック評価のため）
- **入力**: slug or mdx パス
- **出力**: 5 軸スコア + 加重合計 + 指摘事項リスト（**自分では修正しない** = Evaluator 専念）

## 5 軸ルーブリック

| 軸 | 重み | 3 点（優秀） | 2 点（合格） | 1 点（要修正） | 0 点（不合格） |
|---|---|---|---|---|---|
| **構造** | 30% | frontmatter 完備・「とは→サブ節→総合技術監理における位置づけ→参考資料」順序・全セクション揃い | 軽微なセクション順ズレ 1 箇所 | セクション欠落 1 箇所 | frontmatter 不備 or ビルドエラー |
| **モバイル視認性** | 25% | `lint-mdx-mobile` カテゴリ 1/6/8 違反ゼロ、3 列以上の表はセル 15 字以内、表前に導入文、絵文字なし | MEDIUM 1〜2 件 | HIGH 1 件 or MEDIUM 3 件以上 | HIGH 2 件以上 |
| **コンテンツ原則** | 20% | content-principles §4・§5・§7・§14-18 完全準拠（キーバリュー表ゼロ・数字スペース・過去問核心 Callout・ExamPoint 1-2 個・散文中心・SeeAlso 本文中配置） | 軽微な配置ズレ | §4 違反多数・散文薄＋表依存 | `<ExamPoint>` 3 個以上 or 「誤り選択肢」表現 |
| **参考資料** | 15% | content-principles §9 完全準拠（公的＋民間 各 1 件以上、WebFetch で実在確認） | 片方のみ（公的 or 民間のみ） | 1 件のみ or トップページリンク | なし、§9 違反 |
| **関連付け** | 10% | section 一致・双方向リンク・法令名/他キーワードへの内部リンク | 軽微な不一致 or リンク漏れ 1 箇所 | section ズレ or 単方向 | 完全欠落 |

## 加重スコア計算

```
weighted = structure×0.30 + mobile×0.25 + principle×0.20 + reference×0.15 + linking×0.10
```

- 重みの合計 = 1.0、最大スコア = **3.0**
- いずれかの軸が 0 点 → weighted を **1.0 でクランプ**（即不合格）
- **合格ライン**: weighted ≥ **2.0**
- **リライト推奨ライン**: weighted < **2.5** **または** いずれかの軸が **≤ 1 点**（2026-05-26 追加 — 境界ケース取りこぼし防止: weighted=2.5 でも mobile=1 等の HIGH 違反保有ケースをリライト対象に含める）

### 計算例

| 例 | scores | weighted | 判定 |
|---|---|---|---|
| 合格 | {3,2,3,1,3} | 0.90 + 0.50 + 0.60 + 0.15 + 0.30 = **2.45** | ✓ |
| 要修正 | {3,1,2,1,2} | 0.90 + 0.25 + 0.40 + 0.15 + 0.20 = **1.90** | ✗ |
| 0 軸クランプ | {3,2,3,0,3} | 計算上 2.30 だが reference=0 で **1.00** | ✗ |

### 過去問起点サイクルの閾値（exam 別）

| exam | 閾値 |
|---|---|
| `pe-comprehensive-management-r03-primary` | **2.5**（運営者の合格体験で参照する直近年度） |
| `pe-comprehensive-management-r04-primary` | **2.5**（同上） |
| その他 | **2.0**（合格水準） |

> ※ 旧 `exam-keyword-cycle` の `STRICT_THRESHOLD_EXAMS` で機械実装されていたが、2026-05-15 のスキル退役で実装が消滅。現在は方針 md として残存。再実装するなら `scripts/quality-cycle/cem/` 配下が候補。

## 採点フロー（8 ステップ、2026-05-26 改訂）

```
0. キーワード類型判定（2026-05-26 追加）
   - 現場運用 / 歴史政策 / 法令制度 / 概念理論 のいずれかを判定
   - 詳細タクソノミ表は .claude/agents/profiles/keyword/cem.md「キーワード類型タクソノミ」を参照
   - 歴史政策・概念理論キーワードに 5管理トレードオフ H3 こじつけ追加を禁止

0.5 description boilerplate 除外（2026-05-26 追加）
   - 文末「5管理トレードオフ・過去問演習リンク付き。」は contract 対象外
   - 「技術士総合技術監理キーワード集2026（X管理）。」suffix も同様
   - boilerplate 未履行を HIGH 違反として指摘しない

0.7 インライン出典チェック（2026-05-26 追加、content-principles §22）
   - verifiable claim（数値・年代・条文番号・指定数・罰則金額）を含む
     table/段落の直下に `> 出典: [...]` blockquote 形式のインライン出典がない場合
     MEDIUM 違反として指摘
   - footer §12 参考資料 とは独立評価（footer に同じ URL があっても不可）
   - 概念定義表・メリット/デメリット比較表は対象外

1. node scripts/checks/lint-mdx-mobile.mjs <file>
   - モバイル軸 + コンテンツ原則軸の機械チェック
   - 9-1/9-3/9-5/9-6 → 原則軸を 1 点以下に強制
   - 9-7 / 12-1 / 12-2 / 12-3 → 原則軸 2 点以下に減点

2. /check-mdx <file> --rules syntax → MDX 互換性チェック（構造軸）

3. ファイル本文 Read で目視確認
   - 構造順序、ExamPoint 位置、導入文
   - キーバリュー表（§4 違反）、数字スペース（§14）
   - 過去問核心 Callout（§16）、Callout 個数（§7: 1〜3 個）
   - 散文密度・末尾塊化（§17・§18）

4. frontmatter section と本文「総合技術監理における位置づけ」を照合 → 関連付け軸

5. 参考資料リンクを WebFetch で全件確認（§12、HTTP HEAD のみは不可、コンテンツ存在まで）

6. 5 軸ルーブリックで採点 → 加重合計 → 合否判定

7. 結果と指摘事項を返却（自分では修正しない = Evaluator 専念）
```

## 採点軸外の対応状況

採点軸は **形式中心**。形式以外の領域は 2 種類の対応方針がある:

1. **採点軸に組み込む**（採点軸化 = 6 軸化案、未対応）
2. **別系統で対応**（Orchestrator の Phase で別エージェントが評価、対応実績あり）

### 別系統で対応済み（1 件）

| 領域 | 対応方法 | 状態 |
|---|---|---|
| **過去問⇄キーワード紐づけの semantic 妥当性** | `exam-keyword-mapping-auditor` エージェント。`/audit-exam-mapping` スキルで起動（旧 `/exam-keyword-cycle` Phase 2 を継承）。出力: `.claude/state/exam-keyword-audits/{exam}/{date}.json` | **対応済み**（2026-05-11 改修、2026-05-15 トリガー移行） |

### 未対応の盲点（4 件）

採点軸では評価されない領域。**採点軸化 vs 別系統対応** の振り分けが議論余地あり（下記「検討中の改善」参照）。

| 盲点 | 現状の補完 | 検討状態 |
|---|---|---|
| **内容の正確性・教材整合性**（NLM 標準テキストとの差分） | `/improve-article --mode improve --deep` で NLM 照合 → HIGH 解消ループ（採点軸外） | 検討中 ↓ |
| **過去問逆引き網羅性**（Callout 個数は評価だが中身は不問） | content-principles §16「過去問核心 Callout」で目視確認 | 検討中 ↓ |
| **散文の品質**（論理性・誤解誘発）| LLM Evaluator の読理解に依存（採点ルーブリックには現れない） | 検討中 ↓ |
| **SVG 図版の単体品質** | 構造軸に含まれるが SVG 独立評価軸なし | 検討中 ↓ |

## 真実源（変更時の同期更新リスト）

採点軸を変更する場合、**該当する範囲のみ** 同期:

### 採点軸化（keyword-qa の軸を増やす場合）
- [ ] `.claude/agents/keyword-qa.md` の「品質ルーブリック」「加重スコア計算」「QA ワークフロー」
- [ ] `.claude/knowledge/reference/content-principles.md` の該当 §
- [ ] `.claude/skills/quality-cycle/templates/cem.md`
- [ ] `CLAUDE.md` §5 の model 既定（既定そのものを変えるときだけ。per-agent の表は CLAUDE.md に無い）
- [ ] `.claude/knowledge/reference/agents-registry.md` の keyword-qa 行（モデル変更時）

### 別系統対応の場合
- [ ] 新規エージェントなら `.claude/agents/{name}.md` を新規作成
- [ ] `.claude/knowledge/reference/agents-registry.md` に行追加
- [ ] `.claude/knowledge/reference/skills-guide.md` の早引き表に行追加（CLAUDE.md に表は無い）
- [ ] `.claude/skills/quality-cycle/SKILL.md` の該当モードに起動ロジック追記（旧 `exam-keyword-cycle` は 2026-05-15 退役）

### 共通
- [ ] 本 md の「合意済み」セクション（決定内容の記録）

片方だけ修正は不可。
