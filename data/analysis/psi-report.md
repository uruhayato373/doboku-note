# PSI 計測レポート — 2026-12-22

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **34件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 95 | 96 | 100 | 100 | 501 | 0.124⚠ |
| /search | desktop | 99 | 100 | 100 | 69⚠ | 968 | 0 |
| /exam | desktop | 94 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 98 | 96 | 100 | 100 | 979 | 0 |
| /exam/civil-construction-1/guide/four-management | desktop | 98 | 97 | 100 | 100 | 907 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 87 | 97 | 100 | 100 | 743 | 0.212⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 98 | 97 | 100 | 100 | 869 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 98 | 97 | 100 | 100 | 1070 | 0.001 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 98 | 97 | 100 | 100 | 956 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 97 | 97 | 100 | 100 | 1063 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 98 | 97 | 100 | 100 | 951 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 99 | 96 | 100 | 100 | 846 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 96 | 93 | 100 | 100 | 1335 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 98 | 97 | 100 | 100 | 863 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 87 | 97 | 100 | 100 | 917 | 0.136⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 97 | 100 | 100 | 387 | 0.012 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 99 | 100 | 100 | 100 | 281 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 98 | 100 | 81⚠ | 100 | 863 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 99 | 97 | 100 | 100 | 753 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 97 | 100 | 100 | 100 | 1248 | 0 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 98 | 96 | 100 | 100 | 1067 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 861 | 0 |
| / | mobile | 94 | 100 | 100 | 100 | 2551⚠ | 0 |
| /search | mobile | 99 | 100 | 100 | 66⚠ | 1051 | 0 |
| /exam | mobile | 83 | 100 | 100 | 100 | 905 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 100 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/guide/four-management | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 89 | 100 | 100 | 100 | 2855⚠ | 0.05 |
| /exam/civil-construction-1/primary/h26-a | mobile | 96 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 97 | 97 | 100 | 100 | 1351 | 0.019 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 95 | 99 | 100 | 100 | 1651 | 0.005 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 91 | 100 | 100 | 100 | 1501 | 0.018 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 98 | 100 | 96 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 95 | 100 | 100 | 100 | 1501 | 0.025 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 70 | 100 | 100 | 100 | 1651 | 0.036 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1201 | 0.017 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 99 | 100 | 100 | 100 | 1201 | 0.001 |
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
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.212 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.136 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 2551ms (閾値: ≤2500ms)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 2855ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **TBT** = 328ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (mobile): **TBT** = 1033ms (閾値: ≤300ms)