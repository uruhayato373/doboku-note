---
name: magazine-to-pdf
category: conversion
description: >
  note マガジンの article.md を「問題文＋解答」中心の A4 PDF に変換する（note 専用 CTA 等は除外）。Use when user asks to [マガジンをPDF, 模範論文PDF, 解答をPDF, /magazine-to-pdf].
user-invocable: true
domain: product
---

## 用途

note マガジンの `article.md` を、紙に印刷して読むための A4 PDF へ変換する。本文（試験問題・予想問題本文・模範論文）を残し、note 掲載専用パーツ（対象読者欄・マガジン誘導・フォロー誘導）と補助解説（採点者視点・出題予想根拠・解答骨子）を除外する。受験者が解答を紙で通読・印刷したいときに使う。

変換は決定論的に `scripts/note/magazine-to-pdf.mjs` が行い、マガジンごとの抽出ルールは `<マガジンのフォルダ>/magazine-pdf.json` に切り出して管理する（スクリプトを増やさずパラメータ化）。

## 引数

| フラグ | 必須 | 説明 |
|---|---|---|
| `--spec <path>` | ✓ | 変換ルール JSON。`<マガジンのフォルダ>/magazine-pdf.json` |
| `--desktop` | | 生成 PDF をデスクトップにもコピー（spec の `deliverTo: "desktop"` と同等） |
| `--in-place` | | 生成 PDF を**各記事の `srcDir/{記事dir}/` 配下にも配置**（spec の `deliverTo: "in-place"` と同等）。note 有料記事への購入特典PDF添付用。各記事dirに `{out}.pdf` が置かれる |

出力先は spec の `outDir`（既定 `C:\tmp\{マガジン名}-pdf`）。中間 HTML は `<outDir>/_work/`。`--in-place` 指定時は各記事ディレクトリにもコピーされる（模範論文ペルソナの購入特典PDF運用）。

### 配布版の指定があるとき

`deliveryCopy` のある記事では `pdf/{out}.pdf` が再添付に使う版。記事直下の `previousSha256` に一致する旧版は別冊に数えない。`--in-place` でも配布版とハッシュが違えば上書きを止め、生成物は出力先に残す。原稿の収録範囲、ページ、配布台帳、添付記録を照合してから版を更新する。生成しただけで公開済みとは扱わない。

### 原稿を直した後

配布 PDF は原稿を直しても変わらない。`npm run check-note-pdf-text` が、原稿で直した文が PDF に無い記事を出す（土曜の収集でも回る）。出た記事は PDF を作り直し、note の添付の差し替えは運営者の承認を得てから行い、Drive へ登録する。

公開中の添付を差し替える手順（2026-12-26 に 8 本で実施。1 本 1 分弱）:

1. 今の `pdf/{out}.pdf` を別の場所へ控え、新しい PDF を同じ名前で置く。`deliveryCopy` がある記事は `sha256` だけを新版に替える（`previousSha256` は記事直下に残る旧版の値なので触らない）。無い記事には足さない
2. 公開 API（`/api/v3/notes/<noteId>`）の応答を控える。本文に未反映の直しが無いことを `check-note-republish` で確かめる（本文も一緒に貼り直されるため）
3. `node scripts/storage/drive-vault-sync.mjs --group note-delivery-pdf --commit` で新版を Drive へ登録する。貼る前に行う（控えと違う版は `note-update-body` と `note-attach-file` が止める）
4. `node scripts/note/note-update-body.mjs --article <article.md> --reattach-pdf --commit`。1 本目を確かめてから `--list` で残りを流す
5. 控えと比べる。本文・題名・価格が同じで、`remained_file_num`（有料側の添付）が前と同じ数なら合格
6. 反映の記録・台帳・`magazine-pdf.json` を同じ commit に入れる。push の前に `node --test tests/note-delivery-copy.test.mjs` を通す（pre-commit では回らない）

`note-attach-file` は足すだけで古い添付を外さないので、差し替えには使わない。ログイン済みのブラウザを使うほかの処理（土曜の収集など）と重ならなければ、時刻は選ばない。

## 実行手順

### ケース 1: 既存マガジンの再生成（spec 済み）

各マガジンのフォルダの `magazine-pdf.json` に spec がある場合は直接スクリプトを実行する。

```bash
node scripts/note/magazine-to-pdf.mjs --spec content/note/技術士総監/magazines/総監模範論文-自治体道路担当/magazine-pdf.json
node scripts/note/magazine-to-pdf.mjs --spec content/note/技術士総監/magazines/総監記述式-R8予想問題集/magazine-pdf.json
```

### ケース 2: 新規マガジン（spec が無い / 構造不明）

`magazine-pdf-builder` サブエージェント（Generator）に **spec 作成と変換実行** を委譲する。エージェントが対象の全 `article.md` 見出しを読んで `include`/`exclude` を設計し、`<マガジンのフォルダ>/magazine-pdf.json` を作成してスクリプトを実行・検証する。

委譲時に必ず伝える social 則:
- 「問題文＋解答」を残し CTA・採点者視点・出題予想根拠を除外
- **複数解答（A/B案）は両方を必ず収録**（取りこぼし厳禁）

## spec スキーマ（要約）

完全仕様は `scripts/note/magazine-to-pdf.mjs` 先頭コメント。`include[]`（残すレンジを順に連結）＋ `exclude[]`（連結後に除去）。`from`/`to` は本文（frontmatter 除去後）への正規表現。`to` 省略で EOF まで。

```json
{
  "srcDir": "content/note/magazines/総監模範論文-自治体道路担当",
  "deliverTo": "desktop",
  "articles": [
    { "src": "R07/article.md", "out": "模範論文-自治体道路-R07",
      "include": [{ "from": "^## 試験問題", "to": "^## 採点者視点" }] }
  ]
}
```

- **A/B 案を一括収録**: `試験問題 → 採点者視点` の 1 レンジで挟むと A 案・B 案がまとめて入る
- **複数の予想問題 ＋ 出題予想根拠を落とす**: `include` を予想問題ごとに分け、`exclude` で `出題予想根拠 → フル模範論文` を除去

## 問題と解答の改ページ（自動）

問題の見出し（h2 の「試験問題」「予想問題」「再掲」）がある記事は、解答側の見出し（模範解答・予想の根拠・想定工事など）の前で必ず改ページし、解答の見出しは緑の帯になる。判定は `scripts/lib/pdf-answer-break.mjs`。問題の見出しを持たない答案だけの事例集は分けない。

## 記入欄マーカー（印刷して手書きする冊子用）

模擬試験の問題冊子など「印刷して書き込む」PDF は、源 md に次のマーカーを**単独段落**で書くと罫線つきの記入欄になる。**空のコードフェンス（```）は空白として潰れて何も印字されない**（2026-08-04・C8/C9 模試で記入余白ゼロのまま販売されていたのが発覚）ため、記入欄は必ずマーカーで明示する。

| マーカー | 描画 |
|---|---|
| `[[記入欄:12]]` | 12 行の罫線ボックス |
| `[[記入欄:9\|② 検討した内容と対応処置]]` | 見出し帯つきの罫線ボックス（ボックスは改ページで分割されない） |
| `[[記入欄表:工事名\|工期\|あなたの立場]]` | ラベル付きの記入表（`\|` 区切り） |
| `[[解答欄:5]]` | 穴埋め用の〔１〕〜〔５〕記入マス（番号は全角） |
| `[[解答欄:①\|②\|③]]` | ラベルを明示した記入マス（設問文の番号表記に合わせる） |
| `[[改ページ]]` | 改ページ |

## 例

```bash
# 自治体道路担当マガジン(R03-R07 + R08予想)を再生成しデスクトップへ
node scripts/note/magazine-to-pdf.mjs --spec content/note/技術士総監/magazines/総監模範論文-自治体道路担当/magazine-pdf.json
```

## トラブルシューティング

- **Chrome が見つからない**: スクリプトは `C:\Program Files\Google\Chrome\Application\chrome.exe` を使用。パスが違う場合は `CHROME` 定数を修正
- **日本語が豆腐(□)になる**: 本文=明朝 / 見出し=ゴシックの Windows 標準フォント前提。フォント未導入環境では CSS の font-family を調整
- **複数解答が片方しか入らない**: `include` のレンジが A 案までで切れている。`to` を `^## 採点者視点` 等まで広げ、生成元 HTML で `A 案` / `B 案` が両方 > 0 か確認
- **CTA が残る**: `include` の開始見出しを本文セクション（`## 試験問題` 等）にする。冒頭の対象読者欄・マガジン誘導はレンジ外なら自動的に落ちる
- **検証**: `<outDir>/_work/*.html` を grep し、除外対象（採点者視点・`まとめた`・`こんな人のための`）= 0、`U+FFFD` = 0 を確認

## 参照

- 汎用スクリプト: `scripts/note/magazine-to-pdf.mjs`（spec DSL 完全仕様）
- spec: `content/**/magazine-pdf*.json`
- サブエージェント: `magazine-pdf-builder`（新規マガジンの spec 作成 → [agents-registry.md](../../knowledge/reference/agents-registry.md)）
- 図版・画像は対象外（このスキルはテキスト本文の PDF 化のみ）
