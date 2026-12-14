# PSI 計測レポート — 2026-12-14

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **64件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 72 | 96 | 100 | 100 | 759 | 0.124⚠ |
| /search | desktop | 87 | 100 | 100 | 69⚠ | 1256 | 0.206⚠ |
| /exam | desktop | 95 | 100 | 100 | 100 | 245 | 0.137⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 80 | 96 | 100 | 100 | 1752 | 0.206⚠ |
| /exam/civil-construction-1/guide/four-management | desktop | 69⚠ | 97 | 81⚠ | 100 | 1168 | 0.206⚠ |
| /exam/civil-construction-1/primary/r07-a | desktop | 88 | 97 | 100 | 100 | 756 | 0.206⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 72 | 96 | 81⚠ | 100 | 1829 | 0.206⚠ |
| /exam/civil-construction-1/secondary/r07 | desktop | 86 | 97 | 100 | 100 | 1079 | 0.206⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 65⚠ | 97 | 81⚠ | 100 | 898 | 0.206⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 87 | 97 | 100 | 100 | 966 | 0.21⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 88 | 97 | 100 | 100 | 978 | 0.206⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 88 | 96 | 100 | 100 | 979 | 0.211⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 80 | 97 | 100 | 100 | 1831 | 0.215⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 85 | 97 | 100 | 100 | 1363 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 87 | 97 | 100 | 100 | 894 | 0.21⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 88 | 97 | 100 | 100 | 372 | 0.21⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 88 | 100 | 100 | 100 | 281 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 88 | 96 | 100 | 100 | 948 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 86 | 97 | 81⚠ | 100 | 786 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 89 | 100 | 100 | 100 | 795 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 72 | 96 | 100 | 100 | 1009 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 86 | 96 | 100 | 100 | 835 | 0.206⚠ |
| / | mobile | 90 | 97 | 100 | 100 | 2551⚠ | 0.004 |
| /search | mobile | 79 | 100 | 100 | 66⚠ | 1051 | 0.483⚠ |
| /exam | mobile | 77 | 100 | 81⚠ | 100 | 905 | 0.483⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 99 | 100 | 100 | 100 | 1351 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 100 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 88 | 100 | 100 | 100 | 3243⚠ | 0.069 |
| /exam/civil-construction-1/primary/h26-a | mobile | 96 | 100 | 100 | 100 | 1501 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 98 | 97 | 100 | 100 | 1351 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 98 | 100 | 100 | 100 | 1651 | 0 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 98 | 100 | 100 | 100 | 1501 | 0.018 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 93 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1351 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 67⚠ | 100 | 81⚠ | 100 | 1351 | 0.483⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 96 | 100 | 100 | 100 | 1351 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 97 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 92 | 100 | 100 | 100 | 1651 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 98 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 93 | 100 | 100 | 100 | 1201 | 0.004 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 92 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 99 | 100 | 100 | 100 | 1201 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.124 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **TBT** = 492ms (閾値: ≤300ms)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.137 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **Performance** = 69 (閾値: ≥70)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **TBT** = 388ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **Performance** = 65 (閾値: ≥70)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **TBT** = 476ms (閾値: ≤300ms)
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
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **TBT** = 342ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 2551ms (閾値: ≤2500ms)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3243ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **Performance** = 67 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **CLS** = 0.483 (閾値: ≤0.1)