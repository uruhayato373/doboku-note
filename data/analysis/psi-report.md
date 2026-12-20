# PSI 計測レポート — 2026-12-21

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **41件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 93 | 97 | 81⚠ | 100 | 501 | 0.124⚠ |
| /search | desktop | 91 | 100 | 100 | 69⚠ | 1843 | 0 |
| /exam | desktop | 94 | 100 | 100 | 100 | 245 | 0.137⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 92 | 96 | 100 | 100 | 1117 | 0 |
| /exam/civil-construction-1/guide/four-management | desktop | 98 | 97 | 100 | 100 | 917 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 88 | 97 | 100 | 100 | 741 | 0.213⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 97 | 97 | 100 | 100 | 1080 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 98 | 96 | 81⚠ | 100 | 975 | 0 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 97 | 97 | 81⚠ | 100 | 967 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 96 | 97 | 81⚠ | 100 | 976 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 99 | 97 | 100 | 100 | 930 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 99 | 96 | 100 | 100 | 924 | 0.009 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 93 | 97 | 100 | 100 | 1599 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 98 | 97 | 100 | 100 | 957 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 90 | 97 | 100 | 100 | 1368 | 0.137⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 97 | 100 | 100 | 376 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 99 | 100 | 100 | 100 | 301 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 94 | 100 | 100 | 100 | 1544 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 99 | 97 | 100 | 100 | 791 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 90 | 100 | 100 | 100 | 817 | 0.008 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 96 | 97 | 100 | 100 | 1248 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 880 | 0 |
| / | mobile | 96 | 96 | 100 | 100 | 1951 | 0 |
| /search | mobile | 89 | 100 | 81⚠ | 66⚠ | 1051 | 0.008 |
| /exam | mobile | 80 | 100 | 81⚠ | 100 | 905 | 0.341⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 98 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 95 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 80 | 100 | 100 | 100 | 4222⚠ | 0.051 |
| /exam/civil-construction-1/primary/h26-a | mobile | 91 | 100 | 81⚠ | 100 | 1501 | 0.024 |
| /exam/civil-construction-1/secondary/r07 | mobile | 98 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 99 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 95 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 90 | 100 | 81⚠ | 100 | 1351 | 0.003 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 96 | 100 | 100 | 100 | 1351 | 0.005 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 95 | 100 | 100 | 100 | 1501 | 0.024 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 96 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 97 | 100 | 100 | 100 | 1201 | 0.017 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 100 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 96 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 97 | 100 | 81⚠ | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/` (desktop): **CLS** = 0.124 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.137 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.213 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.137 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **TBT** = 358ms (閾値: ≤300ms)
- `https://doboku-note.com/exam` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.341 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 4222ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (mobile): **TBT** = 307ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **Best Practices** = 81 (閾値: ≥85)