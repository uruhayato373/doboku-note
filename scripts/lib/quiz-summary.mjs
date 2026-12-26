// 演習データの要約（src/config/quiz-summary.json の中身）。scripts/build/build-quiz-data.mjs が書き、テストが突き合わせる。

/** 和暦コードを西暦相当の通し番号へ変換し、新しい年度から並べるために使う。 */
export function peYearRank(year) {
  const m = /^([hr])0*(\d+)(-retry)?$/.exec(String(year).toLowerCase());
  if (!m) return Number.NEGATIVE_INFINITY;
  return Number(m[2]) + (m[1] === 'h' ? 1988 : 2018) + (m[3] ? 0.1 : 0);
}

/**
 * 演習データの要約。問題数・採点対象・年度と科目の一覧（読み込み前の初期表示）と、解説を絞った範囲。
 * 画面の件数・年度はここから読む。years の並びは配信データと同じ順。
 */
export function quizSummary(dataset, gate) {
  const labels = new Map(dataset.years.map((y) => [y.year, y.yearLabel]));
  const order = [...labels.keys()].sort((a, b) => peYearRank(a) - peYearRank(b));
  const slugs = new Set(gate.slugs);
  const gatedQuestions = dataset.questions.filter(
    (q) => q.correct != null && slugs.has(`${dataset.exam}-${(q.articlePath || '').split('/').at(-1)}`),
  );
  const gatedYears = order.filter((year) => gatedQuestions.some((q) => q.year === year));
  return {
    questions: dataset.questions.length,
    scored: dataset.questions.filter((q) => q.correct != null).length,
    years: order.length,
    firstYear: order[0],
    firstYearLabel: labels.get(order[0]),
    lastYear: order.at(-1),
    lastYearLabel: labels.get(order.at(-1)),
    yearList: dataset.years.map(({ year, yearLabel, count }) => {
      const bySubject = {};
      for (const q of dataset.questions) {
        if (q.year === year && q.subject) bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
      }
      return { year, yearLabel, count, ...(Object.keys(bySubject).length ? { bySubject } : {}) };
    }),
    ...(dataset.subjects ? { subjects: dataset.subjects } : {}),
    gated: gatedQuestions.length
      ? {
          questions: gatedQuestions.length,
          firstYearLabel: labels.get(gatedYears[0]),
          lastYearLabel: labels.get(gatedYears.at(-1)),
          subjectLabels: [...new Set(gatedQuestions.map((q) => q.subjectLabel).filter(Boolean))],
        }
      : null,
  };
}
