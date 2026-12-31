# PSI 計測レポート — 2027-01-01

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **62件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 79 | 100 | 100 | 100 | 501 | 0.472⚠ |
| /search | desktop | 93 | 100 | 100 | 69⚠ | 1356 | 0.102⚠ |
| /exam | desktop | 93 | 100 | 100 | 100 | 245 | 0.153⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 86 | 100 | 100 | 100 | 2105 | 0.097 |
| /exam/civil-construction-1/guide/four-management | desktop | 95 | 100 | 100 | 100 | 947 | 0.097 |
| /exam/civil-construction-1/primary/r07-a | desktop | 80 | 100 | 81⚠ | 100 | 705 | 0.299⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 96 | 100 | 100 | 100 | 967 | 0.09 |
| /exam/civil-construction-1/secondary/r07 | desktop | 96 | 100 | 100 | 100 | 907 | 0.087 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 95 | 100 | 100 | 100 | 947 | 0.096 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 94 | 100 | 100 | 100 | 1069 | 0.101⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 95 | 100 | 100 | 100 | 1054 | 0.096 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 98 | 100 | 81⚠ | 100 | 909 | 0.013 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 92 | 100 | 100 | 100 | 1456 | 0.096 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 88 | 100 | 100 | 100 | 1904 | 0.097 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 64⚠ | 100 | 81⚠ | 100 | 1066 | 0.221⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 96 | 100 | 100 | 100 | 366 | 0.1⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 97 | 100 | 100 | 100 | 281 | 0.088 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 96 | 100 | 100 | 100 | 869 | 0.096 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 97 | 100 | 100 | 100 | 766 | 0.096 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 96 | 100 | 81⚠ | 100 | 771 | 0.097 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 96 | 100 | 100 | 100 | 767 | 0.097 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 96 | 100 | 100 | 100 | 903 | 0.096 |
| / | mobile | 73 | 100 | 100 | 100 | 2851⚠ | 0.44⚠ |
| /search | mobile | 81 | 100 | 100 | 66⚠ | 1201 | 0.363⚠ |
| /exam | mobile | 79 | 100 | 100 | 100 | 905 | 0.404⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 88 | 100 | 100 | 100 | 1351 | 0.211⚠ |
| /exam/civil-construction-1/guide/four-management | mobile | 86 | 100 | 100 | 100 | 1351 | 0.222⚠ |
| /exam/civil-construction-1/primary/r07-a | mobile | 77 | 100 | 100 | 100 | 3240⚠ | 0.254⚠ |
| /exam/civil-construction-1/primary/h26-a | mobile | 85 | 100 | 100 | 100 | 1501 | 0.218⚠ |
| /exam/civil-construction-1/secondary/r07 | mobile | 81 | 97 | 81⚠ | 100 | 1351 | 0.225⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 84 | 100 | 100 | 100 | 1651 | 0.242⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 74 | 100 | 81⚠ | 100 | 1501 | 0.232⚠ |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 88 | 100 | 100 | 100 | 1351 | 0.206⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 89 | 100 | 100 | 100 | 1351 | 0.199⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 84 | 100 | 100 | 100 | 1351 | 0.276⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 85 | 100 | 100 | 100 | 1351 | 0.234⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 85 | 100 | 100 | 100 | 1651 | 0.234⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 80 | 100 | 100 | 100 | 1651 | 0.234⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1201 | 0.004 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 85 | 100 | 100 | 100 | 1201 | 0.217⚠ |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 86 | 100 | 100 | 100 | 1201 | 0.201⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 82 | 100 | 100 | 100 | 1201 | 0.217⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 87 | 100 | 100 | 100 | 1201 | 0.239⚠ |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.472 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.102 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.153 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.299 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.101 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **Performance** = 64 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.221 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **TBT** = 492ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS** = 0.1 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 2851ms (閾値: ≤2500ms)
- `https://doboku-note.com/` (mobile): **CLS** = 0.44 (閾値: ≤0.1)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.363 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.404 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (mobile): **CLS** = 0.211 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **CLS** = 0.222 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3240ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **CLS** = 0.254 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **CLS** = 0.218 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **CLS** = 0.225 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (mobile): **CLS** = 0.242 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **CLS** = 0.232 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **TBT** = 408ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (mobile): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (mobile): **CLS** = 0.199 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **CLS** = 0.276 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (mobile): **CLS** = 0.234 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **CLS** = 0.234 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (mobile): **CLS** = 0.234 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (mobile): **CLS** = 0.201 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (mobile): **CLS** = 0.239 (閾値: ≤0.1)