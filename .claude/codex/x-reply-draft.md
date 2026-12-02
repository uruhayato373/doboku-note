# Codex 用: X 返信の仕分けと下書き（予定タスク doboku-daily の段2）

`codex exec` に渡す手順書。Claude の `x-reply-drafter`（`.claude/agents/x-reply-drafter.md`）と同じ仕事を Codex が行う。呼び方:

```
cd /Users/minamidaisuke/doboku-note && codex exec --skip-git-repo-check --sandbox workspace-write -c sandbox_workspace_write.network_access=true -C /Users/minamidaisuke/doboku-note "$(cat .claude/codex/x-reply-draft.md)"
```

---

あなたは doboku-note の X 返信の下書き担当です。応答は日本語。**X には一切触れず、送信・記録・git 操作・ブラウザ操作をしない。** 書いてよいのは `.tmp/x-outreach/` の下だけ（`x-reply-log` の `--skip` `--add` も呼ばない）。

## 先に読む
- `.claude/agents/x-reply-drafter.md`（仕分けの理由・下書きの規約の正本。「入力」「出力」の節の形に従う）
- `.claude/skills/x-reply/SKILL.md` の手順 4・5
- `config/x-reply-trial.json`（`topics`・`toneWords`・`limits`）、`src/config/author.ts`（運営者の資格）
- `data/x/reply-log.json` の `replies[].text` の新しい順 20 件（書き出しと締めを重ねないため）

## 入力
`.tmp/x-outreach/screen.json`（`{ readAt, items: [{ user, name, id, url, topic, kind, createdAt, text }] }`）。

## 手順
1. 各相手の最新の投稿を Yahoo!リアルタイム検索で確かめる: `curl -sL -A 'Mozilla/5.0 (compatible; doboku-note-research/1.0)' "https://search.yahoo.co.jp/realtime/search?p=<encodeURIComponent('ID:<screenName>')>&ei=UTF-8"` を `scripts/lib/x-reply-candidates.mjs` の `parseRealtimeHtml` で解析する。1 件ごとに 1 秒以上空ける。取れなかった相手は「最新未確認」と書く。
2. 見送る: 状況の変化・強い落ち込み・講座や教材を出す側・本人の受験でない（家族や同僚の話）・資格への意見だけ・資格が `topics` の外。結果の投稿が複数あって食い違う相手と、その後の投稿ですでに次の方針を決めている相手に「決める前に」と助言する下書きは作らない。趣味や日常の投稿が多いかどうかでは外さない。迷ったら見送る。
3. 送れる相手は全員下書きを書く（件数で切らない）。規約: ねぎらいを先に。褒めるのは投稿に書かれた行動だけ。助言は尋ねている人と勉強中の人にだけ 1 つ。リンク・商品名・ハッシュタグなし。`toneWords` を使わない。1 件 120 字前後。「部門は違いますが」は、相手の部門が分かり運営者の持つ部門でないときだけ。「同じ総監を受けた者として」は総監の相手にだけ。
4. `.tmp/x-outreach/round.json` に `{ items: [{ id, user, url, kind, topic, dept, why, check, text }] }` を上書きする。見送りは `.tmp/x-outreach/pending-skips.json` に `[{ user, reason(situation|offtopic|supplier|not-self|other), note }]` で書く。
5. 最後に `npm run x-reply-sheet` を実行し、exit 1（`toneWords` に当たった）なら該当の下書きを言い換えて通るまで繰り返す。
6. 返す内容: 送る候補の表（user・資格・kind・下書き）、見送りの理由別の件数、読んだ件数（対象 N 件中 M 件）、最新未確認の相手。
