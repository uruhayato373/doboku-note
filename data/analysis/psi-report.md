# PSI 計測レポート — 2026-12-09

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **64件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 89 | 96 | 100 | 100 | 601 | 0.206⚠ |
| /search | desktop | 86 | 100 | 100 | 69⚠ | 1254 | 0.206⚠ |
| /exam | desktop | 90 | 100 | 100 | 100 | 245 | 0.206⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 86 | 96 | 100 | 100 | 1252 | 0.206⚠ |
| /exam/civil-construction-1/guide/four-management | desktop | 88 | 97 | 100 | 100 | 916 | 0.206⚠ |
| /exam/civil-construction-1/primary/r07-a | desktop | 87 | 93 | 100 | 100 | 754 | 0.206⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 84 | 96 | 81⚠ | 100 | 976 | 0.206⚠ |
| /exam/civil-construction-1/secondary/r07 | desktop | 70 | 97 | 100 | 100 | 975 | 0.206⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 88 | 97 | 100 | 100 | 867 | 0.206⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 84 | 97 | 100 | 100 | 969 | 0.21⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 88 | 97 | 100 | 100 | 916 | 0.206⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 86 | 97 | 100 | 100 | 1203 | 0.211⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 84 | 97 | 100 | 100 | 1095 | 0.215⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 86 | 97 | 100 | 100 | 1257 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 56⚠ | 97 | 100 | 100 | 1162 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 89 | 97 | 100 | 100 | 372 | 0.218⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 87 | 100 | 81⚠ | 100 | 281 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 87 | 96 | 100 | 100 | 825 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 89 | 97 | 100 | 100 | 791 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 88 | 100 | 100 | 100 | 982 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 88 | 97 | 100 | 100 | 924 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 84 | 97 | 81⚠ | 100 | 770 | 0.207⚠ |
| / | mobile | 96 | 97 | 100 | 100 | 1951 | 0 |
| /search | mobile | 74 | 100 | 100 | 66⚠ | 1051 | 0.483⚠ |
| /exam | mobile | 74 | 100 | 100 | 100 | 908 | 0.335⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 89 | 100 | 100 | 100 | 1951 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 89 | 100 | 100 | 100 | 1351 | 0.004 |
| /exam/civil-construction-1/primary/r07-a | mobile | 76 | 100 | 100 | 100 | 2871⚠ | 0.051 |
| /exam/civil-construction-1/primary/h26-a | mobile | 91 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 98 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 98 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 97 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 82 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 97 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 93 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 85 | 100 | 81⚠ | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 82 | 100 | 81⚠ | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 98 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 93 | 100 | 100 | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 94 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **TBT** = 377ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS** = 0.211 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS** = 0.215 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **Performance** = 56 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **TBT** = 805ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS** = 0.218 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS** = 0.207 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.335 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **TBT** = 347ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (mobile): **TBT** = 370ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 2871ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **TBT** = 404ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (mobile): **TBT** = 673ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **TBT** = 311ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (mobile): **TBT** = 367ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **TBT** = 301ms (閾値: ≤300ms)