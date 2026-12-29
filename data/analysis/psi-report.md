# PSI 計測レポート — 2026-12-29

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **55件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 94 | 97 | 100 | 100 | 501 | 0.127⚠ |
| /search | desktop | 94 | 100 | 100 | 69⚠ | 1291 | 0.102⚠ |
| /exam | desktop | 94 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 92 | 100 | 100 | 100 | 1492 | 0.097 |
| /exam/civil-construction-1/guide/four-management | desktop | 91 | 100 | 100 | 100 | 1465 | 0.097 |
| /exam/civil-construction-1/primary/r07-a | desktop | 83 | 100 | 100 | 100 | 743 | 0.299⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 93 | 100 | 81⚠ | 100 | 966 | 0.094 |
| /exam/civil-construction-1/secondary/r07 | desktop | 95 | 100 | 100 | 100 | 1007 | 0.087 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 81 | 100 | 100 | 100 | 1199 | 0.096 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 83 | 100 | 100 | 100 | 1122 | 0.101⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 96 | 100 | 100 | 100 | 996 | 0.096 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 86 | 100 | 100 | 100 | 906 | 0.234⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 93 | 100 | 100 | 100 | 1205 | 0.096 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 92 | 100 | 100 | 100 | 829 | 0.097 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 96 | 100 | 100 | 100 | 927 | 0.087 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 97 | 100 | 100 | 100 | 391 | 0.092 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 97 | 100 | 100 | 100 | 281 | 0.088 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 95 | 100 | 100 | 100 | 1009 | 0.096 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 95 | 100 | 100 | 100 | 1090 | 0.096 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 96 | 100 | 81⚠ | 100 | 851 | 0.097 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 96 | 100 | 100 | 100 | 766 | 0.097 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 94 | 100 | 100 | 100 | 1284 | 0.096 |
| / | mobile | 76 | 97 | 100 | 100 | 2026 | 0.44⚠ |
| /search | mobile | 79 | 100 | 100 | 66⚠ | 1201 | 0.363⚠ |
| /exam | mobile | 79 | 100 | 100 | 100 | 907 | 0.404⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 84 | 100 | 100 | 100 | 1351 | 0.217⚠ |
| /exam/civil-construction-1/guide/four-management | mobile | 82 | 100 | 81⚠ | 100 | 1351 | 0.222⚠ |
| /exam/civil-construction-1/primary/r07-a | mobile | 75 | 100 | 100 | 100 | 3246⚠ | 0.204⚠ |
| /exam/civil-construction-1/primary/h26-a | mobile | 85 | 100 | 81⚠ | 100 | 1501 | 0.218⚠ |
| /exam/civil-construction-1/secondary/r07 | mobile | 95 | 97 | 81⚠ | 100 | 1351 | 0.012 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 83 | 100 | 100 | 100 | 1651 | 0.242⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 80 | 100 | 81⚠ | 100 | 1501 | 0.224⚠ |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 96 | 100 | 100 | 100 | 1351 | 0.014 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 84 | 100 | 100 | 100 | 1351 | 0.276⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 83 | 100 | 100 | 100 | 1351 | 0.239⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 83 | 100 | 100 | 100 | 1651 | 0.233⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 84 | 100 | 100 | 100 | 1651 | 0.234⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 94 | 100 | 100 | 100 | 1201 | 0.01 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 80 | 100 | 96 | 100 | 1201 | 0.217⚠ |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 85 | 100 | 100 | 100 | 1201 | 0.201⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 88 | 100 | 100 | 100 | 1201 | 0.217⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 83 | 100 | 100 | 100 | 1201 | 0.239⚠ |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.127 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.102 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.299 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **TBT** = 305ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.101 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS** = 0.234 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **CLS** = 0.44 (閾値: ≤0.1)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.363 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.404 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **CLS** = 0.222 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3246ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **CLS** = 0.204 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **CLS** = 0.218 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (mobile): **CLS** = 0.242 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **CLS** = 0.224 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **CLS** = 0.276 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (mobile): **CLS** = 0.239 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **CLS** = 0.233 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (mobile): **CLS** = 0.234 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (mobile): **CLS** = 0.201 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (mobile): **CLS** = 0.239 (閾値: ≤0.1)