# PSI 計測レポート — 2026-12-23

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **38件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 95 | 100 | 100 | 100 | 501 | 0.124⚠ |
| /search | desktop | 99 | 100 | 100 | 69⚠ | 712 | 0 |
| /exam | desktop | 94 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 84 | 96 | 81⚠ | 100 | 856 | 0 |
| /exam/civil-construction-1/guide/four-management | desktop | 98 | 97 | 100 | 100 | 1016 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 83 | 97 | 100 | 100 | 924 | 0 |
| /exam/civil-construction-1/primary/h26-a | desktop | 96 | 97 | 81⚠ | 100 | 1008 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 97 | 97 | 100 | 100 | 1192 | 0 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 97 | 97 | 81⚠ | 100 | 1067 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 95 | 97 | 100 | 100 | 995 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 99 | 97 | 100 | 100 | 931 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 98 | 96 | 100 | 100 | 956 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 88 | 97 | 81⚠ | 100 | 1146 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 90 | 97 | 100 | 100 | 767 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 94 | 96 | 100 | 100 | 885 | 0.136⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 97 | 100 | 100 | 374 | 0.012 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 99 | 100 | 81⚠ | 100 | 281 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 94 | 100 | 100 | 100 | 806 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 99 | 97 | 100 | 100 | 853 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 95 | 100 | 100 | 100 | 810 | 0 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 99 | 96 | 100 | 100 | 766 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 789 | 0 |
| / | mobile | 97 | 100 | 100 | 100 | 2026 | 0 |
| /search | mobile | 99 | 100 | 100 | 66⚠ | 1051 | 0 |
| /exam | mobile | 79 | 100 | 100 | 100 | 905 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 95 | 100 | 96 | 100 | 1351 | 0.032 |
| /exam/civil-construction-1/guide/four-management | mobile | 89 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 88 | 100 | 100 | 100 | 3391⚠ | 0.067 |
| /exam/civil-construction-1/primary/h26-a | mobile | 97 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 85 | 97 | 100 | 100 | 1351 | 0.019 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 95 | 100 | 100 | 100 | 1651 | 0.008 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 98 | 100 | 100 | 100 | 1501 | 0.018 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 96 | 100 | 100 | 100 | 1351 | 0.005 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 95 | 100 | 100 | 100 | 1501 | 0.025 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 97 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1201 | 0.017 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 94 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 98 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 98 | 100 | 100 | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 96 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.124 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **TBT** = 331ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **TBT** = 323ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.136 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **TBT** = 424ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3391ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **TBT** = 451ms (閾値: ≤300ms)