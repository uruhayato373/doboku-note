# PSI 計測レポート — 2026-12-05

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **69件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 89 | 96 | 100 | 100 | 661 | 0.206⚠ |
| /search | desktop | 66⚠ | 100 | 81⚠ | 69⚠ | 813 | 0.206⚠ |
| /exam | desktop | 90 | 100 | 100 | 100 | 245 | 0.206⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 87 | 96 | 81⚠ | 100 | 1124 | 0.206⚠ |
| /exam/civil-construction-1/guide/four-management | desktop | 85 | 97 | 100 | 100 | 1305 | 0.206⚠ |
| /exam/civil-construction-1/primary/r07-a | desktop | 77 | 93 | 100 | 100 | 781 | 0.216⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 85 | 97 | 100 | 100 | 1126 | 0.21⚠ |
| /exam/civil-construction-1/secondary/r07 | desktop | 88 | 97 | 100 | 100 | 868 | 0.206⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 87 | 97 | 100 | 100 | 1061 | 0.206⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 87 | 97 | 100 | 100 | 1121 | 0.21⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 70 | 97 | 100 | 100 | 1039 | 0.44⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 83 | 96 | 100 | 100 | 1041 | 0.211⚠ |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 79 | 97 | 100 | 100 | 2009 | 0.206⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 85 | 97 | 100 | 100 | 1365 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 78 | 97 | 100 | 100 | 976 | 0.21⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 89 | 97 | 100 | 100 | 375 | 0.206⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 88 | 100 | 100 | 100 | 281 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 88 | 96 | 81⚠ | 100 | 861 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 61⚠ | 97 | 81⚠ | 100 | 1786 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 88 | 100 | 100 | 100 | 862 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 89 | 96 | 100 | 100 | 801 | 0.206⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 65⚠ | 97 | 92 | 100 | 946 | 0.206⚠ |
| / | mobile | 70 | 96 | 100 | 100 | 6320⚠ | 0 |
| /search | mobile | 62⚠ | 100 | 100 | 66⚠ | 1051 | 0.483⚠ |
| /exam | mobile | 70 | 100 | 100 | 100 | 1992 | 0.483⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 91 | 100 | 100 | 100 | 1884 | 0.02 |
| /exam/civil-construction-1/guide/four-management | mobile | 94 | 100 | 100 | 100 | 1201 | 0 |
| /exam/civil-construction-1/primary/r07-a | mobile | 70 | 100 | 100 | 100 | 5644⚠ | 0.069 |
| /exam/civil-construction-1/primary/h26-a | mobile | 94 | 100 | 100 | 100 | 1351 | 0.017 |
| /exam/civil-construction-1/secondary/r07 | mobile | 85 | 97 | 100 | 100 | 1921 | 0.018 |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 92 | 100 | 100 | 100 | 1501 | 0.004 |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 98 | 100 | 100 | 100 | 1351 | 0 |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 95 | 100 | 100 | 100 | 1201 | 0 |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 96 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 93 | 100 | 100 | 100 | 1201 | 0.018 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 94 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 92 | 100 | 100 | 100 | 1501 | 0.019 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 99 | 100 | 100 | 100 | 1051 | 0 |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 97 | 100 | 100 | 100 | 1051 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 67⚠ | 100 | 100 | 100 | 6076⚠ | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 99 | 100 | 100 | 100 | 1051 | 0.018 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 98 | 100 | 100 | 100 | 1051 | 0.001 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 99 | 100 | 100 | 100 | 1051 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **Performance** = 66 (閾値: ≥70)
- `https://doboku-note.com/search` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **TBT** = 478ms (閾値: ≤300ms)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.216 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS** = 0.44 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS** = 0.211 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS** = 0.21 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **Performance** = 61 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **TBT** = 471ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **Performance** = 65 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **TBT** = 532ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **LCP** = 6320ms (閾値: ≤2500ms)
- `https://doboku-note.com/search` (mobile): **Performance** = 62 (閾値: ≥70)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/search` (mobile): **TBT** = 638ms (閾値: ≤300ms)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.483 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **FCP** = 1992ms (閾値: ≤1800ms)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (mobile): **FCP** = 1884ms (閾値: ≤1800ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 5644ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **FCP** = 1921ms (閾値: ≤1800ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **TBT** = 344ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (mobile): **Performance** = 67 (閾値: ≥70)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (mobile): **LCP** = 6076ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (mobile): **FCP** = 1979ms (閾値: ≤1800ms)