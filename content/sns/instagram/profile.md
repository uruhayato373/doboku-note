---
title: Instagram プロフィール文案
purpose: Instagramプロフィールの設計理由・変更履歴。実際の表示名・bio・URLは `config/ig-account.json` がSSOT。
characterLimit: 150
lastUpdated: 2026-12-09
appliesTo: Instagram のプロフィール欄（自己紹介）
personaQualifications:
  - 1級土木施工管理技士
  - 1級舗装施工管理技術者
  - コンクリート主任技士
  - コンクリート診断士
  - 技術士（建設部門）
  - 技術士（総合技術監理部門）
relatedDocs:
  - content/sns/x/draft/033-pinned-profile/tweets.md  # X プロフィール + 固定ポスト草案
  - content/note/プロフィール.md  # note プロフィール (140 字)
  - src/config/author.ts  # サイト側 AUTHOR SSoT
---

# Instagram プロフィール文案

Instagram アカウント `@dobokunotecom` のプロフィール設計理由と変更履歴を管理する。

> [!note]
> **プロフィール全項目の真実源**: [`config/ig-account.json`](../../../config/ig-account.json)。エージェント、スキル、Playwrightは `handle`、`profile.displayName`、`profile.bio`、`profile.websiteUrl`、固定投稿、ハイライトをJSONから読む。本ファイルのコードブロックは履歴・説明用であり、実値と競合した場合はJSONを正とする。

## 仕様

| 項目 | 上限 | 備考 |
|---|---|---|
| 表示名 (Name) | 30 字 | 検索インデックス対象（最重要） |
| ユーザー名 | 30 字 | `@dobokunotecom`（X は別アカウント） |
| 自己紹介 (Bio) | **150 字** | X (160) より 10 字きつい |
| サイトへのリンク | 1 個 | UTM付きの `/links` を採用。実プロフィールには別にFacebookページのリンクもある。実値は `config/ig-account.json` |

## チャネル役割（2026-12-09承認）

2級から1級土木を考える人の「取る意味が仕事と結び付かない」「着手できない」を扱う。HARMはA（資格選択・成長）が主、待遇のMは従。表示名とbioで対象読者・判断できる内容・無料ガイドの入口を伝える。有料教材は学習開始後、体系的な答案例や練習材料が必要な人が選ぶ。

需要・送客効果は未検証。型①・⑤を各3本、週1本×6週で保存・無料学習への移動・工数を確かめる。範囲と判断は [資格の入口戦略](../../../docs/marketing/12_Instagram戦略_資格の入口.md)、年間枠は `config/channel-annual-plan.json` を参照する。他枠・リールの保留は継続する。

設定は承認済みの差し替え予定値であり、実アカウントへの反映・読み戻しは未実施。

---

## 推奨セットアップ

### 表示名（30 字以内）

```
架｜2級から1級土木へ・資格の入口
```

「2級から1級へ」という読者の段階と「資格の入口」という役割を示す。実値と文字数上限は設定を参照する。

### ユーザー名

```
@dobokunotecom
```

Instagramの機械可読SSOTは `config/ig-account.json`。Xは別アカウント `@doboku373` で、`config/x-account.json` を正とする。

### リンク欄

```
https://doboku-note.com/links?utm_source=instagram&utm_medium=social&utm_campaign=bio-link&utm_content=bio
```

自前リンクハブ（2026-05-26 リリース）。doboku-note ドメインパワー集約・GA4 完全分析。詳細: `.claude/knowledge/reference/links-hub.md`。

---

## Bio 採用版

```
2級の次に、1級土木を考える方へ
取る意味・選び方・始め方を図で整理
元・自治体土木職｜技術士（建設・総監）
無料ガイドは下のリンク→「1級土木」へ
```

現在値は `config/ig-account.json` の `profile.bio` を参照する。

### 上部の固定投稿（計画）

`config/ig-account.json` の `profile.pinnedPosts` が順番と状態の正本。試行のW1・W3・W2を固定する計画で、未制作のため `planned`・URLなし。通常の6本に含め、固定専用素材を追加制作しない。素材フォルダ末尾は設定の `key` に合わせ、`civil-1/keyword-packs/` から年間枠へ個別登録する。予約以降は検査で公開台帳と照合し、実URLの読み戻し後に `published`、実機の固定表示確認後にだけ `pinned` にする。

`config/instagram-pinned.json` は旧固定専用3件（資格別スタートガイド・技術士一次・コンクリート）の制作原稿として維持する。公開URL・状態は `content/registry/publications/instagram/` に保存済み。旧3件の素材・公開履歴を残し、固定解除と投稿削除を区別する。プロフィール検査も新計画と旧素材を別々に検査する。

### 旧採用版（案A・138 字・資格列挙型・〜2026-07-19）

```
保存して試験前に見返す｜技術士総監・1級土木の図解カルーセル
発注者視点で「ここだけで合格」を支援
元・地方自治体土木職（発注者）退職、6資格保有
（技術士〔建設・総監〕／1級土木／1級舗装／コンクリート主任技士・診断士）
詳細はリンクから↓
```

---

## 旧予備版（履歴）

### 案B（note 誘導強化・140 字）

```
技術士総監・1級土木の試験対策ハブ
元・地方自治体土木職（発注者）退職、6資格保有
保存して試験前日に見返す図解カルーセル＋短尺解説を投稿
無料note『白書R7完全対応集』34,000字 公開中
詳細→ doboku-note.com
```

無料 M2 を bio で明示したい時期（試験 W-7 〜 W-3）の選択肢。

### 案C（シンプル・キャッチー・110 字）

```
技術士総監・1級土木の試験対策｜発注者視点
元・地方自治体土木職（発注者）退職、6資格保有
保存版の図解カルーセル＋短尺解説を投稿
過去問・キーワード・模範論文はリンクから↓
```

文字数の余裕を取りたい・bio に絵文字を後付け追加する余地を残したい時の選択肢。

---

## ストーリーズハイライト構成（2026-12-09承認）

資格別の5分類を採用する。2026-12-27 に、資格をまだ考えていない人向けの「現場の実務」を2番目に足した（中身と残りの作業は [入口リールの台本](_drafts/2027-02-entrance-reels.md)）。名称・順序は `config/ig-account.json` の `profile.highlights`、素材と実機での差し替えは [HOWTO](highlights/HOWTO.md) を参照する。用途別の「取る意味／最初の一週／無料ガイド」案は採用しない。無料学習ページと無料もくじを案内し、旧「無料教材」「答案・添削」は新しい入口の動作確認後に整理する。

## 旧ハイライト構想・運用メモ（履歴、再実行しない）

bio 直下に固定表示できる丸アイコン。プロフィール訪問者の目的別ナビとして機能。
最大 5 個までフィード可視（それ以上は横スクロール）。1 ハイライトあたり最大 100 ストーリー収納可能。

### 推奨 5 ハイライト構成（v2 / 2026-05-27 更新）

**この節は旧構想の記録です。Story 単位の旧素材は 2026-11-01 に削除しました。**

| 順 | Highlights | brand-color | 主CTA先 | 素材ソース |
|---|---|---|---|---|
| ① | **1級土木** | warmRed (#D9533F) | `/docs/keyword-2026` ほか | civil-construction-1 配下のガイドページ |
| ② | **技術士総監** | default blue (#1858B5) | `/docs/whitepaper-study-map` | `{exam}/exam-packs/` カルーセル + 5管理コンテンツ |
| ③ | **note 無料** | teal (#0F766E) | M2 完全無料記事 | `note.com/dobokunote/n/n60efbccd728b` |
| ④ | **note 有料** | violet (#4338CA) | `/links`（5マガジン分岐） | `src/lib/note-magazines.ts` の cover |
| ⑤ | **YouTube** | ink-strong (#14191F) | YouTube チャンネル（**URL 未登録のため保留**） | チャンネル開設後 |

> [!warning]
> ⑤ YouTube は `src/config/author.ts` に `youtubeUrl` が未登録のため**チャンネル開設まで保留**。それまでは ①〜④ の 4 枠運用とする。

### v1（旧 plan・参考保管）

戦略 v6 初期の構成（2026-05-26）は「① はじめに / ② 総監過去問 / ③ 5管理早見表 / ④ note 商品 / ⑤ 試験まで」だったが、bio + サイトの自己紹介経路が `/about` `/links` で確保できているため「はじめに」を独立枠から外し、5 チャネル動線（1級土木・総監・note 無料・note 有料・YouTube）優先に再編。「試験まで」カウントダウンは試験 30 日前〜の期間限定で⑤YouTube枠を一時差替える運用に変更。

### 運用フロー

```
1. カルーセル（フィード）投稿
       ↓
2. 同じ素材を `--size reels` で 1080×1920 再生成
       ↓
3. IG アプリで「ストーリーに投稿」
       ↓
4. 24h 以内に「ハイライトに追加」
       ↓
5. プロフィール上部に永続表示
```

### カルーセルからのストーリー転載

過去問パック（シリーズ B）は 2 系統の素材で運用する：

```bash
# 1. 各パックの「厳選 4 枚」を抽出（reels から cover/Q1/A1/cta をコピー）
node scripts/instagram/build-stories.mjs --pack r07-pack-01
# → cem/exam-packs/r07/pack-01/stories/img/{01-cover, 02-problem, 03-answer, 04-cta}.png

# 2. 年度入口の「目次カルーセル cover 1 枚」
# 既に {exam}/exam-packs/<year>/_summary/reels/img/00-cover.png として整備済み
```

**パターン A**（年度入口）: 年度ごとに目次 cover 1 枚をストーリー投稿 → リンクスタンプで目次カルーセル投稿へ → 9 パックから選ぶ 3 階層誘導。  
**パターン B**（個別パック宣伝）: パックごとに 4 枚連投 → リンクスタンプで該当カルーセル投稿へ。試験直前の高頻度配信期はこちら。

両者を組み合わせてハイライト ② に追加。詳細: `.claude/knowledge/reference/ig-carousel-skill.md` §10

### カバー画像作成

ハイライトのカバー画像は **正方形 1080×1080 推奨**（IG が円形にトリミング）。
最小 161×161 で OK。中央寄せでアイコン的に作る（テキストは大きく）。

カバー画像ソース（v2 構成）:
- ① 1級土木: warmRed bg + 「1級／土木」大文字（script-v1.md §① 参照）
- ② 技術士総監: default blue bg + 「総監」大文字
- ③ note 無料: teal bg + 「無料／note」大文字
- ④ note 有料: violet bg + 「有料／note」大文字
- ⑤ YouTube: ink-strong bg + 「▶」プレイアイコン（保留中）

### 戦略的価値

- **保存性最大化**: カルーセル「保存」 + ハイライト「ピン留め」で 2 重に資産化
- **滞在時間延長**: プロフィール訪問者がハイライトを巡る習慣で IG アルゴリズム評価向上
- **note 商品 LP 化**: ハイライト ④ が note 売上の補助 CTA に
- **指名検索強化**: 「専門アカウント」の見栄えが上がる

### 着手順序（v2）

1. **まず ④ note 有料** — 既存 magazine cover を流用、最短起動
2. **次に ③ note 無料** — リード磁石（M2）は流入起点として最重要
3. **③ 技術士総監** — 既存 5管理コンテンツ（`{exam}/exam-packs/` カルーセル）の流用が効く
4. **① 1級土木** — `keyword-2026` `guide-last-minute-2026` のスクショ流用
5. **⑤ YouTube** — チャンネル開設後に保留解除（`src/config/author.ts` に `youtubeUrl` 追加が前提）

各 Story の旧コピー・レイアウト・Link Sticker URL は 2026-11-01 に削除済み。新しいハイライトを作る場合は個別に企画する。

---

## 運用メモ

- 採用版を変更した場合、X 版 (`content/sns/x/draft/033-pinned-profile/tweets.md`) と note 版 (`content/note/プロフィール.md`) の経歴・資格表記の整合を確認する
- 「合格者」と「合格済み」の表記方針はメモリ `project_operator_pe_comprehensive_pass.md` 準拠。年度はぼかす
- IG bio リンクは 1 個のみ。複数 URL を貼りたい場合は `/links` のセクション構成を更新する（Linktree への切替は基本不要）
- IG はハッシュタグを bio に入れず、投稿側で 20-25 個運用（戦略 v5 §IG セクション）
- 現行の文字数と導線は `npm run check-datasets`・`npm run check-instagram-profile-funnel` で確認する。

## 文字数チェックコマンド（参考）

```bash
node -e "const bio = require('fs').readFileSync('content/sns/instagram/profile.md','utf8').match(/```\n保存して.*?\n```/s)[0]; console.log('chars:', [...bio.replace(/```\n|\n```/g,'')].length, '/ 150');"
```
