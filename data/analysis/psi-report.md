# PSI 計測レポート — 2026-12-18

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **55件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 89 | 96 | 100 | 100 | 461 | 0.206⚠ |
| /search | desktop | 88 | 100 | 100 | 69⚠ | 899 | 0.206⚠ |
| /exam | desktop | 71 | 100 | 100 | 100 | 245 | 0.206⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 74 | 96 | 81⚠ | 100 | 869 | 0.206⚠ |
| /exam/civil-construction-1/guide/four-management | desktop | 88 | 97 | 100 | 100 | 917 | 0.206⚠ |
| /exam/civil-construction-1/primary/r07-a | desktop | 88 | 93 | 100 | 100 | 706 | 0.206⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 87 | 97 | 100 | 100 | 865 | 0.21⚠ |
| /exam/civil-construction-1/secondary/r07 | desktop | 88 | 97 | 100 | 100 | 943 | 0.206⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 87 | 97 | 100 | 100 | 969 | 0.206⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 87 | 97 | 100 | 100 | 964 | 0.21⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 88 | 97 | 100 | 100 | 953 | 0.206⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 88 | 96 | 100 | 100 | 966 | 0.211⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 87 | 97 | 100 | 100 | 1144 | 0.206⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 88 | 97 | 100 | 100 | 844 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 89 | 97 | 81⚠ | 100 | 883 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 85 | 97 | 100 | 100 | 394 | 0.218⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 88 | 100 | 100 | 100 | 352 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 80 | 96 | 100 | 100 | 1005 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 89 | 97 | 100 | 100 | 787 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 89 | 100 | 100 | 100 | 744 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 88 | 96 | 81⚠ | 100 | 822 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 89 | 96 | 100 | 100 | 784 | 0.206⚠ |
| / | mobile | 93 | 96 | 100 | 100 | 2551⚠ | 0 |
| /search | mobile | 78 | 100 | 100 | 66⚠ | 1051 | 0.483⚠ |
| /exam | mobile | 96 | 100 | 100 | 100 | 905 | 0 |
| /exam/civil-construction-1/guide/strategy | mobile | 98 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 94 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 87 | 100 | 100 | 100 | 3245⚠ | 0.051 |
| /exam/civil-construction-1/primary/h26-a | mobile | 91 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 98 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 97 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 97 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 98 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 96 | 100 | 81⚠ | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 96 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 97 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 97 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 97 | 100 | 96 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **TBT** = 433ms (閾値: ≤300ms)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **TBT** = 325ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS** = 0.211 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS** = 0.218 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 2551ms (閾値: ≤2500ms)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3245ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **Best Practices** = 81 (閾値: ≥85)