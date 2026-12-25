# 参照文書: note-fact-checker

定義 `.claude/agents/note-fact-checker.md` が「読むとき」を指定した節だけ読む。返すレポートの雛形と、過去問データの読み方。

## 出力の雛形（最後の報告を組むときに必ず読む）

```
## note-fact-checker 結果

対象記事: content/note/{slug}/article.md
抽出 claim 数: N

### A. 内部整合（記事内の数値・主張矛盾チェック）

| Claim | 行 | 判定 | コメント |
|---|---|---|---|
| 17 年分 = 680 問（40 × 17） | L17 | ✅ | 算術一致 |
| 24 問正答 = 60% | L142 | ✅ | 24/40 = 0.6 |
| ... |

### B. キーワード参照整合（リンク先ページとの突合）

| Claim | 該当 slug | 行 | 判定 | コメント |
|---|---|---|---|---|
| FMEA は故障モード影響解析 | fmea | L62 | ✅ | キーワードページの定義と一致 |
| 法定労働時間 8h/40h | labor-standards-act | L49 | ✅ | キーワードページと一致 |
| ... |

### C. 過去問頻度整合（実データ突合）

| Claim | 該当 slug | 主張 | 実測 | 判定 | コメント |
|---|---|---|---|---|---|
| NPV は 17 年中 15 年以上で出題 | npv-net-present-value | ≥ 15/17 | 14/17 | ⚠️ | わずかに過大、「14 年で出題」が正確 |
| BCP は R03 以降毎年出題 | business-continuity-plan | R03〜R07 で 5/5 | 5/5 | ✅ | 一致 |
| ... |

### 総合スコア

- A: N1 / 3
- B: N2 / 3
- C: N3 / 3
- **加重スコア: X.XX / Y（合格基準 2.0）**

### 修正推奨

- L X: 「17 年中 15 年以上」→「17 年中 14 年で」に変更を推奨
- ...
```

## past-exam-backlinks.json の使い方（スコープ C で頻度主張を突合するとき）

```javascript
// 過去問 → キーワードの紐付けは scripts/exam-backlinks/build-exam-backlinks.mjs で生成される
// 各エントリ: { question_slug: ["keyword-slug-1", "keyword-slug-2", ...] }
// あるキーワードが何年で出題されたかを逆引きするには全エントリを走査
```

実装例（agent 内で参考用）:

```javascript
const backlinks = require('src/config/past-exam-backlinks.json');
const targetSlug = 'npv-net-present-value';
const yearsAppeared = new Set();
for (const [questionSlug, keywords] of Object.entries(backlinks)) {
  if (keywords.includes(targetSlug)) {
    const yearMatch = questionSlug.match(/^pe-comprehensive-management-(h\d{2}|r\d{2})-primary/);
    if (yearMatch) yearsAppeared.add(yearMatch[1]);
  }
}
console.log(`${targetSlug} appeared in ${yearsAppeared.size} years`);
```
