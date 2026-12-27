# PSI 計測レポート — 2026-12-27

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **35件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 96 | 100 | 100 | 100 | 441 | 0.099 |
| /search | desktop | 96 | 100 | 100 | 69⚠ | 1272 | 0 |
| /exam | desktop | 94 | 100 | 100 | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 98 | 100 | 100 | 100 | 990 | 0 |
| /exam/civil-construction-1/guide/four-management | desktop | 98 | 100 | 100 | 100 | 1018 | 0 |
| /exam/civil-construction-1/primary/r07-a | desktop | 88 | 100 | 100 | 100 | 807 | 0.215⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 97 | 100 | 100 | 100 | 1033 | 0.008 |
| /exam/civil-construction-1/secondary/r07 | desktop | 89 | 100 | 100 | 100 | 2012 | 0 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 95 | 100 | 100 | 100 | 1035 | 0.008 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 99 | 100 | 100 | 100 | 869 | 0.008 |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 98 | 100 | 100 | 100 | 1001 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 99 | 100 | 100 | 100 | 848 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 93 | 100 | 81⚠ | 100 | 1605 | 0.004 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 99 | 100 | 100 | 100 | 822 | 0 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 98 | 100 | 100 | 100 | 963 | 0 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 99 | 100 | 100 | 100 | 364 | 0.012 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 100 | 100 | 100 | 100 | 281 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 99 | 100 | 100 | 100 | 803 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 99 | 100 | 100 | 100 | 797 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 92 | 100 | 100 | 100 | 819 | 0 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 97 | 100 | 100 | 100 | 1097 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 99 | 100 | 100 | 100 | 786 | 0 |
| / | mobile | 71 | 100 | 81⚠ | 100 | 2026 | 0.305⚠ |
| /search | mobile | 99 | 100 | 100 | 66⚠ | 1201 | 0 |
| /exam | mobile | 81 | 100 | 100 | 100 | 906 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 97 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 82 | 100 | 100 | 100 | 4284⚠ | 0.068 |
| /exam/civil-construction-1/primary/h26-a | mobile | 96 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 97 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 98 | 100 | 100 | 100 | 1501 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 94 | 100 | 81⚠ | 100 | 1501 | 0.026 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 96 | 100 | 100 | 100 | 1351 | 0.005 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 97 | 100 | 100 | 100 | 1351 | 0.005 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 93 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 97 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 72 | 100 | 100 | 100 | 2626⚠ | 0.017 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 96 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 97 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 98 | 100 | 100 | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 97 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.215 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/` (mobile): **CLS** = 0.305 (閾値: ≤0.1)
- `https://doboku-note.com/` (mobile): **TBT** = 391ms (閾値: ≤300ms)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 4284ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (mobile): **LCP** = 2626ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (mobile): **TBT** = 912ms (閾値: ≤300ms)