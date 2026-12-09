---
name: competitor-review
category: management
description: >
  note / X / Instagram / ココナラの競合を四半期に再取得し、ドリフト検出→チャネル別の analyst（sales-competitor-analyst／content-competitor-analyst）の評価→承認後に SSOT へ反映する。Use when user asks to [競合を再調査, 競合レビュー, 競合分析を更新, /competitor-review].
user-invocable: true
domain: strategy
---

## 用途

競合の**公開データ（価格/品揃え/フォロワー/更新頻度/エンゲージ）を再取得**し、前回スナップショットからの変化を起点に差別化ポジションを再評価する。四半期サイクル。note / ココナラの機械取得は土曜の Mac の収集（weekly-collect の `competitors` 段・四半期の最初の土曜だけ）が行い（旧 `competitor-scan.yml` は 2026-10-26 に外した・Instagram は SNS 保留で取らない）、本スキルは取得済みデータの意味評価を担う。X と YouTube は `npm run check-competitor-scan-due` が DUE を返したとき、または重要な競合の動きを察知したときに手動取得から回す。

`--platform note|x|ig|coconala|youtube|all`（既定 all。講座の企業は手順の中の目視の項）。**誰を追跡するか**の正本は `config/competitors.json`（取得元ごとの枠）（`exams` は `qualification-registry.json` の資格 id・`npm run check-qualification-market` が検査）、**資格ごとの混み具合**の正本は市場スキャン（`data/analysis/qualification-market/*.json`・検索語とタイトル条件は `market-scan.json`）で、並べて見るのは `npm run qualification-market`／管理画面 戦略＞資格と市場＞展開の判断。数字は取得データ `data/<チャネル>/competitors/`（講座の企業は `data/courses/competitors/`）だけが持ち、文書は経緯と読み取りだけ（置き場の決まりは [競合調査（資格別）](../../../docs/reviews/competitors/README.md) の「扱う軸と境界」）。読み取りの文書: 価格・品揃え=[06_販売チャネル競合分析.md](../../../docs/strategy/06_販売チャネル競合分析.md)、コンテンツ型・エンゲージ=[2026-07_SNS.md](../../../docs/reviews/competitors/2026-07_SNS.md)。1 社ごとの見え方は管理画面「戦略 > 競合」の 1 社ページ。

## 手順

### 0. 競合の発掘（keyword discovery・シード追跡の弊害を潰す）

**四半期に1回、シード追跡だけでなくキーワードで新規競合を発掘する**（2026-07-20 に「シードのみ追跡→concrete 系を白地と誤判定」した反省）。まず `npm run scan-qualification-market -- --coconala` で全資格の検索語を YouTube・note・ココナラで取り、`npm run qualification-market` の混み具合と上位の売り手を読む（YouTube の強いチャンネルは `competitors.json` の youtube に ID で足す）。X は検索 CLI が不安定なので、試験キーワード（`技術士二次試験 対策`／`土木施工管理技士 経験記述`／`1級土木施工管理技士 過去問`／`コンクリート診断士 対策`／`コンクリート主任技士` 等）で検索し、config 未登録で頻出/高エンゲージのアカウントを config に追加する。

```bash
export PATH="$HOME/.local/bin:$PATH"
twitter -c search "コンクリート診断士 対策" -n 15 | grep -oE '@[A-Za-z0-9_]+' | sort | uniq -c | sort -rn   # X: 投稿主を集計
# 未登録の頻出アカを twitter -c user <h> で follower/bio 確認→exam純度が高ければ config 追加
# note: curl "https://note.com/api/v3/searches?context=user&q=<kw>"（urlname 発掘）
# ココナラ: market-research.json の services（URL で一意）の seller を集計（既にキーワード検索由来）
```

- 追加の可否は **follower 規模 × exam 純度（bio/直近投稿）** で判断。麻雀/IT/建築士等の無関係 bio は除外。
- **「白地」と結論する前に必ずキーワード検索する**（シードに無い＝不在、ではない）。

### 1. 機械取得（scout・チャネル別）

通常の四半期実行では、note / ココナラは土曜の Mac の収集（weekly-collect の `competitors` 段・四半期の最初の土曜）の結果と最新スナップショットを確認する（管理画面 `/ops/mac`）。IG は SNS 保留中で取っていない。再取得が必要な場合だけ次を手動実行する。

```bash
npm run scout-note-competitors                 # note（公開API・curl --ssl-no-revoke・会社PC可）
npm run scout-coconala-competitors              # ココナラ（Playwright・公開プロフィールの販売実績 header + market-research由来の価格・低頻度厳守）
node scripts/x/scout-x-competitors.mjs            # X（実アカ Playwright・read-only・安全弁必須）
npm run scout-ig-competitors                    # IG（未ログイン curl・og:description のフォロワー/投稿数・投稿アカ不使用）
npm run scan-qualification-market -- --channel youtube   # YouTube（追跡チャンネルの登録者数＋資格キーワードの検索・yt-dlp・ログイン不要）
npm run scout-youtube-competitors               # YouTube（追跡チャンネルの通常動画100本の再生・尺・題名の語ごとの中央値・yt-dlp の一覧・手動）
```

- 講座の企業（`config/competitors.json` の `courses`）は取得スクリプトを持たない。四半期に公式ページを見て、観測日と出典 URL つきで `data/courses/competitors/YYYY-MM-DD.json`（台帳 `courses.competitors`）を足す。値は `/strategy/competitors?channel=courses` に出る。
- 各 scout の共通 snapshot schema: `{ profile, counts, price(min/median/max/bands), cadence, drift[], platformExtra }`。出力は `data/{note,coconala,x,instagram,youtube}/competitors/YYYY-MM-DD.json`（台帳 `<取得元>.competitors`・時系列 SSOT。最新ポインタは持たず時系列の最新を読む。部分実行は `.tmp/` に置く）
- コンソール末尾の**「前回比ドリフト」**を必ず読む（価格改定・新商品・休眠・新規参入）
- note は `--exam <tag>` で試験別に切れる（部分実行=履歴を汚さない）
- 競合を足すときは対応する `config/competitors.json` の取得元の枠 に `{handle,label,exams,note}` を追記（`exams` は資格 id。YouTube の handle はチャンネル ID＝表示名から逆引きした ID の取り違えが 2026-09 にあった）

### 2. 意味評価（analyst）

**チャネルで呼び分ける**（どちらも sonnet・資格を引数で渡す・親が手順1を実行済みであること）。呼ぶのは対象チャネルがあるほうだけで、`--platform all` のときは 2 体を順に回す（同時起動しない）。

| 対象チャネル | 起動するエージェント | 見るもの |
|---|---|---|
| note・ココナラ・Kindle（`--platform note\|coconala`） | `sales-competitor-analyst` | 価格・品揃え・訴求 |
| X・Instagram・YouTube（`--platform x\|ig\|youtube`） | `content-competitor-analyst` | 型・論点・再生（旧「SNS 定点観測」） |

どちらの出力も `config/competitor-positions.json` の差分案に統一されている。

- 入力: `npm run competitor-position`（現在の立ち位置と実測）、各チャネルの `snapshot.json`（`drift[]` を起点に）、資格ごとの混み具合 `npm run qualification-market -- --json`、参照 06_販売チャネル競合分析.md・2026-07_SNS.md・`src/lib/note-magazines.ts`・`src/lib/coconala-services.ts`（自社実価格）
- 出力: 観点別の評価＋**`competitor-positions.json` の差分案**（§5・文章の修正案ではない。06・2026-07_SNS.md の文章に波及する節は節番号だけ）
- audit-only（取得・価格変更・doc への直接書込みはしない）

### 3. 反映（ユーザー承認 → 親が適用）

- **資格ごとの結論は `config/competitor-positions.json` へ入れる**（文書へ写さない）。取得で数字が変わっただけなら、読み直して `reviewedOn` を更新する。主張が変わったら `rivals`・`avoid`・`stances`・`limits` を直す
- 適用後に `npm run check-competitor-positions` を通す。市場の検索で目立つ相手の見落とし、空きの主張の崩れ、文章への観測値の写し、年間の枠の参照切れで止まる
- 検索語が足りない主張は `config/market-scan.json` の `probeKeywords` に足して `npm run scan-qualification-market -- --qualification <id>` で取り直す
- analyst の差分案を**ユーザーに提示**し、承認を得てから親が適用する。結論は `competitor-positions.json`、観測は `data/`、文書（06・2026-07_SNS.md など）には経緯と読み取りだけを書き、数字は写さない（README の決まり）
- **鉄則（現物照合）**: 自社価格を書くときは `note-magazines.ts`/`coconala-services.ts` を Read して file:line で裏取り。裏取りできない主張は confidence:low か「未確認」

## 安全弁（チャネル別）

- **note**: 公開ページ read-only（認証不要）
- **ココナラ**: 公開ページ read-only・**低頻度厳守（数ヶ月に1度・operations.md §2.3）**・外部誘導しない
- **X**: 実アカ Playwright だが **read-only 専用**（いいね/フォロー/リプライ機能を持たない）・四半期・社数の上限なし（2026-11-15 に外した）・jitter 遅延・**challenge/captcha/凍結警告で即中断（自動リトライ禁止）**→ `probe-status.json` に記録。投稿スケジュールと実行を重ねない。方針は [x-post-policy.md](../../knowledge/reference/x-post-policy.md) §11
- **IG**: **未ログイン公開プロフィール（og:description メタ）を curl で read**（2026-07-20 実証・投稿アカ @dobokunotecom の IG セッション不使用＝足跡ゼロ）。取れるのはフォロワー/フォロー/投稿数まで（個別投稿のエンゲージは要ログインで未対応）
- **有料本文は全チャネルで取得しない/できない**（中身の質は「未読」扱いで断定しない）
- **定期取得は土曜の Mac の収集に限定**。weekly-collect の `competitors` 段が note / ココナラを四半期の最初の土曜に取得し（取り直しは `node scripts/ops/weekly-collect.mjs --only competitors`）、`check-competitor-scan-due` は段の停止と X・YouTube・market の手動期限を backstop する。新規クラウドルーティンは作らない（DN-0852 で competitor-scan.yml を外した）

## 勝ち型の抽出 → 原案化（伸びてる投稿レーダー）

X scout は各競合の**エンゲージ上位10投稿**（`engagementLeaders`・`vsAvg`＝自アカ平均比）を時系列で蓄積する。四半期ごとに「どの投稿・切り口が伸びたか」を定点観測し、**勝ち型（フォーマット・トピック・切り口）を自社に取り込む**。

- **奪うのは"型"であって"文面"ではない**: `vsAvg ≥ 2` の投稿から**フォーマット**（例: 解答速報／頻出予想「偶数年は◯◯が鉄板」／試験前後の感情訴求／現役者の劣化解説）を抽出する。**文面の丸写し・微改変での再利用は禁止**（`x-post-policy.md` §11.1 の near-duplicate BLOCK＝凍結カテゴリ spam の本丸。@dobokunotecom 凍結の再現になる）。
- **原案化は `x-post-writer`**（ユニーク性を強制）へ橋渡しする: `content-competitor-analyst` が「転用する型」を surface → `x-post-writer` が自社の合格体験者ポジションで**原案**を生成 → `x-post-qa`（§11 ゲート）で near-duplicate を機械検査。
- 試験対策と無関係に伸びる投稿（例: 給与・処遇批判）は**追わない**（ブランド不整合）。型の抽出は exam-prep 純度の高い勝ち投稿に限る。

## 関連

- 機械: `scripts/lib/weekly-collect-plan.mjs` の `competitors` 段・`scripts/scout-{note,x,ig,youtube}-competitors.mjs`・`scout-coconala-competitors.mjs`・`check-competitor-scan-due.mjs`
- 勝ち型の原案化: `x-post-writer`（生成・ユニーク性強制）／`x-post-qa`（§11 near-duplicate ゲート）
- Evaluator: `sales-competitor-analyst`・`content-competitor-analyst`（[agents-registry.md](../../knowledge/reference/agents-registry.md)）
- config: `config/competitors.json`（競合ハンドル SSOT・チャネル別）
