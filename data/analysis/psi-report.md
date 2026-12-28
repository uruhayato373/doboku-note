# PSI 計測レポート — 2026-12-28

- 計測対象: 22 URL × 2 strategy
- field(CrUX) 取得: **44/44件**
- 診断上のしきい値超過: **59件**
- CI ゲート違反（field 実害・取得失敗率20%超）: **22件**

## スコアサマリー

| URL | Strategy | Perf | A11y | BP | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| / | desktop | 92 | 100 | 100 | 100 | 501 | 0.127⚠ |
| /search | desktop | 94 | 100 | 100 | 69⚠ | 1232 | 0.102⚠ |
| /exam | desktop | 93 | 100 | 81⚠ | 100 | 245 | 0.138⚠ |
| /exam/civil-construction-1/guide/strategy | desktop | 88 | 100 | 81⚠ | 100 | 886 | 0.097 |
| /exam/civil-construction-1/guide/four-management | desktop | 95 | 100 | 81⚠ | 100 | 956 | 0.097 |
| /exam/civil-construction-1/primary/r07-a | desktop | 84 | 100 | 100 | 100 | 792 | 0.299⚠ |
| /exam/civil-construction-1/primary/h26-a | desktop | 95 | 100 | 100 | 100 | 969 | 0.088 |
| /exam/civil-construction-1/secondary/r07 | desktop | 96 | 100 | 100 | 100 | 864 | 0.087 |
| /exam/civil-construction-1/secondary/concrete-basics | desktop | 95 | 100 | 100 | 100 | 886 | 0.096 |
| /exam/civil-construction-1/secondary/experience-writing-guide | desktop | 92 | 100 | 100 | 100 | 1409 | 0.101⚠ |
| /exam/civil-construction-1/textbook/quality-overview | desktop | 96 | 100 | 100 | 100 | 915 | 0.104⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | desktop | 99 | 100 | 81⚠ | 100 | 904 | 0.008 |
| /exam/pe-comprehensive-management/guide/exam-index | desktop | 92 | 100 | 100 | 100 | 1427 | 0.096 |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | desktop | 93 | 100 | 100 | 100 | 1324 | 0.097 |
| /exam/pe-comprehensive-management/past-exams/r07-primary | desktop | 96 | 100 | 100 | 100 | 835 | 0.087 |
| /exam/pe-comprehensive-management/past-exams/r05-primary | desktop | 96 | 100 | 100 | 100 | 372 | 0.092 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | desktop | 93 | 100 | 81⚠ | 100 | 284 | 0.088 |
| /exam/pe-comprehensive-management/keywords/followership | desktop | 96 | 100 | 100 | 100 | 902 | 0.096 |
| /exam/pe-comprehensive-management/keywords/agile | desktop | 97 | 100 | 100 | 100 | 756 | 0.096 |
| /exam/pe-comprehensive-management/keywords/activity-abc | desktop | 97 | 100 | 81⚠ | 100 | 731 | 0.097 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | desktop | 96 | 100 | 100 | 100 | 985 | 0.097 |
| /exam/pe-comprehensive-management/keywords/alarp-principle | desktop | 92 | 100 | 100 | 100 | 824 | 0.096 |
| / | mobile | 76 | 100 | 100 | 100 | 2026 | 0.44⚠ |
| /search | mobile | 81 | 100 | 100 | 66⚠ | 1201 | 0.363⚠ |
| /exam | mobile | 80 | 100 | 100 | 100 | 905 | 0.404⚠ |
| /exam/civil-construction-1/guide/strategy | mobile | 88 | 100 | 100 | 100 | 1351 | 0.211⚠ |
| /exam/civil-construction-1/guide/four-management | mobile | 73 | 100 | 81⚠ | 100 | 1351 | 0.222⚠ |
| /exam/civil-construction-1/primary/r07-a | mobile | 74 | 100 | 100 | 100 | 3470⚠ | 0.254⚠ |
| /exam/civil-construction-1/primary/h26-a | mobile | 72 | 100 | 81⚠ | 100 | 1501 | 0.218⚠ |
| /exam/civil-construction-1/secondary/r07 | mobile | 85 | 97 | 100 | 100 | 1351 | 0.225⚠ |
| /exam/civil-construction-1/secondary/concrete-basics | mobile | 84 | 100 | 100 | 100 | 1651 | 0.242⚠ |
| /exam/civil-construction-1/secondary/experience-writing-guide | mobile | 86 | 100 | 100 | 100 | 1501 | 0.232⚠ |
| /exam/civil-construction-1/textbook/quality-overview | mobile | 89 | 100 | 100 | 100 | 1351 | 0.206⚠ |
| /exam/civil-construction-1/textbook/schedule-overview | mobile | 98 | 100 | 100 | 100 | 1351 | 0.009 |
| /exam/pe-comprehensive-management/guide/exam-index | mobile | 84 | 100 | 100 | 100 | 1351 | 0.276⚠ |
| /exam/pe-comprehensive-management/guide/exam-passing-strategy | mobile | 85 | 100 | 100 | 100 | 1351 | 0.227⚠ |
| /exam/pe-comprehensive-management/past-exams/r07-primary | mobile | 82 | 100 | 100 | 100 | 1651 | 0.228⚠ |
| /exam/pe-comprehensive-management/past-exams/r05-primary | mobile | 96 | 100 | 100 | 100 | 1651 | 0.006 |
| /exam/pe-comprehensive-management/past-exams/r07-secondary | mobile | 85 | 100 | 100 | 100 | 1201 | 0.259⚠ |
| /exam/pe-comprehensive-management/keywords/followership | mobile | 98 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/agile | mobile | 99 | 100 | 100 | 100 | 1201 | 0 |
| /exam/pe-comprehensive-management/keywords/activity-abc | mobile | 94 | 100 | 77⚠ | 100 | 1201 | 0.007 |
| /exam/pe-comprehensive-management/keywords/agenda-21 | mobile | 86 | 100 | 100 | 100 | 1201 | 0.217⚠ |
| /exam/pe-comprehensive-management/keywords/alarp-principle | mobile | 97 | 100 | 81⚠ | 100 | 1201 | 0 |

## しきい値違反

- `https://doboku-note.com/` (desktop): **CLS** = 0.127 (閾値: ≤0.1)
- `https://doboku-note.com/` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/search` (desktop): **SEO** = 69 (閾値: ≥90)
- `https://doboku-note.com/search` (desktop): **CLS** = 0.102 (閾値: ≤0.1)
- `https://doboku-note.com/search` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam` (desktop): **CLS** = 0.138 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS** = 0.299 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS** = 0.101 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS** = 0.104 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/textbook/schedule-overview` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r05-primary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/followership` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agile` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (desktop): **CLS (field)** = AVERAGE (期待: FAST)
- `https://doboku-note.com/` (mobile): **CLS** = 0.44 (閾値: ≤0.1)
- `https://doboku-note.com/search` (mobile): **SEO** = 66 (閾値: ≥90)
- `https://doboku-note.com/search` (mobile): **CLS** = 0.363 (閾値: ≤0.1)
- `https://doboku-note.com/exam` (mobile): **CLS** = 0.404 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/strategy` (mobile): **CLS** = 0.211 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **CLS** = 0.222 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/guide/four-management` (mobile): **TBT** = 479ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **LCP** = 3470ms (閾値: ≤2500ms)
- `https://doboku-note.com/exam/civil-construction-1/primary/r07-a` (mobile): **CLS** = 0.254 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **Best Practices** = 81 (閾値: ≥85)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **CLS** = 0.218 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/primary/h26-a` (mobile): **TBT** = 462ms (閾値: ≤300ms)
- `https://doboku-note.com/exam/civil-construction-1/secondary/r07` (mobile): **CLS** = 0.225 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/concrete-basics` (mobile): **CLS** = 0.242 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/secondary/experience-writing-guide` (mobile): **CLS** = 0.232 (閾値: ≤0.1)
- `https://doboku-note.com/exam/civil-construction-1/textbook/quality-overview` (mobile): **CLS** = 0.206 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-index` (mobile): **CLS** = 0.276 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/guide/exam-passing-strategy` (mobile): **CLS** = 0.227 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-primary` (mobile): **CLS** = 0.228 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/past-exams/r07-secondary` (mobile): **CLS** = 0.259 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/activity-abc` (mobile): **Best Practices** = 77 (閾値: ≥85)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/agenda-21` (mobile): **CLS** = 0.217 (閾値: ≤0.1)
- `https://doboku-note.com/exam/pe-comprehensive-management/keywords/alarp-principle` (mobile): **Best Practices** = 81 (閾値: ≥85)