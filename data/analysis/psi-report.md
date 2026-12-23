# PSI 計測レポート — 2026-12-24

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **36件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 95 | 100 | 100 | 100 | 501 | 0.124⚠ |
| /search | desktop | 90 | 100 | 100 | 69⚠ | 912 | 0 |
| /exam | desktop | 95 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 92 | 96 | 100 | 100 | 1737 | 0 |
| /exam/civil-construction-1/guide/four-management | desktop | 97 | 97 | 100 | 100 | 1016 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 99 | 97 | 100 | 100 | 744 | 0 |
| /exam/civil-construction-1/primary/h26-a | desktop | 97 | 97 | 100 | 100 | 1047 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 97 | 97 | 100 | 100 | 1098 | 0 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 93 | 97 | 100 | 100 | 1044 | 0.008 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 98 | 97 | 100 | 100 | 948 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 96 | 97 | 100 | 100 | 1331 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 92 | 96 | 100 | 100 | 1742 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 96 | 97 | 100 | 100 | 1331 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 94 | 96 | 100 | 100 | 1552 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 84 | 97 | 81⚠ | 100 | 901 | 0.007 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 97 | 100 | 100 | 377 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 99 | 100 | 100 | 100 | 281 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 99 | 100 | 81⚠ | 100 | 748 | 0.003 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 90 | 97 | 100 | 100 | 804 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 98 | 100 | 100 | 100 | 891 | 0 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 99 | 96 | 100 | 100 | 788 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 878 | 0 |
| / | mobile | 96 | 100 | 100 | 100 | 2026 | 0 |
| /search | mobile | 90 | 100 | 81⚠ | 66⚠ | 1051 | 0.009 |
| /exam | mobile | 82 | 100 | 100 | 100 | 905 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 89 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 89 | 100 | 100 | 100 | 3241⚠ | 0.05 |
| /exam/civil-construction-1/primary/h26-a | mobile | 95 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 95 | 97 | 81⚠ | 100 | 1351 | 0.026 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 99 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 96 | 100 | 81⚠ | 100 | 1501 | 0.024 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 97 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 94 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 97 | 100 | 100 | 100 | 1201 | 0.005 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 98 | 100 | 100 | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.124 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **TBT** = 321ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **TBT** = 310ms (閾値: ≤300ms)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **TBT** = 402ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3241ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **Best Practices** = 81 (閾値: ≥85)