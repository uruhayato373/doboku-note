# PSI 計測レポート — 2026-12-25

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **41件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 96 | 97 | 100 | 100 | 501 | 0.099 |
| /search | desktop | 99 | 100 | 100 | 69⚠ | 984 | 0 |
| /exam | desktop | 95 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 87 | 97 | 81⚠ | 100 | 2005 | 0.006 |
| /exam/civil-construction-1/guide/four-management | desktop | 99 | 97 | 100 | 100 | 907 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 89 | 96 | 100 | 100 | 724 | 0.212⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 98 | 97 | 100 | 100 | 907 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 96 | 97 | 100 | 100 | 867 | 0 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 99 | 97 | 100 | 100 | 867 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 99 | 97 | 100 | 100 | 866 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 86 | 97 | 100 | 100 | 923 | 0.232⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 99 | 96 | 100 | 100 | 851 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 92 | 97 | 81⚠ | 100 | 1472 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 98 | 97 | 100 | 100 | 875 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 92 | 97 | 100 | 100 | 1135 | 0.136⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 97 | 100 | 100 | 370 | 0.009 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 99 | 100 | 100 | 100 | 286 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 98 | 100 | 100 | 100 | 995 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 98 | 97 | 100 | 100 | 761 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 99 | 100 | 100 | 100 | 870 | 0 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 99 | 96 | 100 | 100 | 769 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 863 | 0 |
| / | mobile | 93 | 97 | 100 | 100 | 2776⚠ | 0 |
| /search | mobile | 95 | 100 | 100 | 66⚠ | 2851⚠ | 0 |
| /exam | mobile | 83 | 100 | 100 | 100 | 905 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 93 | 100 | 81⚠ | 100 | 1351 | 0.008 |
| /exam/civil-construction-1/primary/r07-a | mobile | 89 | 100 | 100 | 100 | 3242⚠ | 0.068 |
| /exam/civil-construction-1/primary/h26-a | mobile | 94 | 100 | 77⚠ | 100 | 1501 | 0.019 |
| /exam/civil-construction-1/secondary/r07 | mobile | 96 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 99 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 96 | 100 | 100 | 100 | 1501 | 0.024 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 94 | 100 | 100 | 100 | 1351 | 0.005 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 97 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 97 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 95 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 88 | 100 | 100 | 100 | 1201 | 0.017 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 82 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 98 | 100 | 81⚠ | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 72 | 100 | 81⚠ | 100 | 1201 | 0.015 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.212 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS** = 0.232 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.136 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 2776ms (閾値: ≤2500ms)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **LCP** = 2851ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3242ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **Best Practices** = 77 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (mobile): **TBT** = 437ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (mobile): **TBT** = 685ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (mobile): **TBT** = 1050ms (閾値: ≤300ms)