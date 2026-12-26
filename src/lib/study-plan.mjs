/**
 * 学習計画の計算（/tools/study-plan）。試験日までに使える時間と、今週の演習の目安を出す。合否の見込みは出さない。
 * 日付は YYYY-MM-DD（日本時間の暦日）。「残り日数」は今日から試験の前日までの日数。
 */

const DAY_MS = 86_400_000;
export const MAX_REMAINING_DAYS = 1100;

/** 試験ごとの演習と最初の問題への入口（収録して公開しているページだけ。実在は tests/study-plan.test.mjs が確かめる） */
export const STUDY_ENTRIES = {
  'civil-1-first': [
    { href: '/exam/civil-construction-1/primary/r08-a', label: '最初の問題: 令和8年度 第一次検定 問題A' },
    { href: '/tools/kakomon-quiz', label: '過去問を4択で演習する' },
  ],
  'civil-1-second': [
    { href: '/exam/civil-construction-1/secondary/r08', label: '最初の問題: 令和8年度 第二次検定' },
    { href: '/exam/civil-construction-1/secondary/experience-writing-guide', label: '経験記述の書き方を確かめる' },
  ],
  'pe-first-stage': [
    { href: '/exam/pe-first-stage/primary/r08-basic', label: '最初の問題: 令和8年度 基礎科目' },
    { href: '/tools/kakomon-quiz/pe-first-stage', label: '過去問を演習する' },
  ],
  'pe-construction': [
    { href: '/exam/pe-construction/past-exams/r08-required-i-1', label: '最初の問題: 令和8年度 必須科目I-1' },
    { href: '/exam/pe-construction/past-exams/r08-required', label: '令和8年度 必須科目Iの問題一覧' },
  ],
  'pe-comprehensive': [
    { href: '/exam/pe-comprehensive-management/past-exams/r08-primary', label: '最初の問題: 令和8年度 択一式' },
    { href: '/exam/pe-comprehensive-management/past-exams/r08-secondary', label: '令和8年度 記述式の問題' },
  ],
  'concrete-engineer': [
    { href: '/exam/concrete-engineer/primary/materials', label: '最初の演習: 材料8問' },
    { href: '/exam/concrete-engineer/primary/mix-design', label: '分野別の演習: 配合' },
    { href: '/exam/concrete-engineer/guide/study-plan', label: '12週間の計画と分野別の学習順' },
  ],
};

/** 実在する YYYY-MM-DD なら UTC 0 時の ms、そうでなければ null */
export function parseDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text))) return null;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === text ? ms : null;
}

/** 確定している試験日が今日以降なら既定値にする。過ぎた日付は空欄（次回を推定しない） */
export function defaultExamDate(date, today) {
  const d = parseDate(date);
  const t = parseDate(today);
  return d !== null && t !== null && d >= t ? date : '';
}

function parseField(raw, { label, max, integer = false }) {
  const text = String(raw).normalize('NFKC').trim();
  if (!text) return { error: `${label}を入力してください。` };
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(text)) return { error: `${label}は数字で入力してください。` };
  const value = Number(text);
  if (value < 0 || text.startsWith('-')) return { error: `${label}は0以上にしてください。` };
  if (value > max) return { error: `${label}は${max}以下にしてください。` };
  if (integer && !Number.isInteger(value)) return { error: `${label}は整数で入力してください。` };
  return { value };
}

const round1 = (v) => Math.round(v * 10 + 1e-9) / 10;

/**
 * @param {{ examDate: string, today: string, daysPerWeek: string, hoursPerDay: string, reviewPercent: string }} input
 * @returns {{ ok: false, errors: string[] } | { ok: true, remainingDays: number, studyDays: number, totalHours: number, reviewHours: number, practiceHours: number, weekSpan: number, weekHours: number, weekReviewHours: number, weekPracticeHours: number, basis: string[] }}
 */
export function computeStudyPlan({ examDate, today, daysPerWeek, hoursPerDay, reviewPercent }) {
  const errors = [];
  const exam = parseDate(examDate);
  const now = parseDate(today);
  if (!examDate) errors.push('試験日を入力してください。');
  else if (exam === null) errors.push('試験日が正しい日付ではありません。');
  let remainingDays = 0;
  if (exam !== null && now !== null) {
    remainingDays = Math.round((exam - now) / DAY_MS);
    if (remainingDays < 0) errors.push('試験日が過ぎています。これから受ける試験の日付を入力してください。');
    if (remainingDays > MAX_REMAINING_DAYS) errors.push('試験日が3年より先です。日付を確かめてください。');
  }
  const week = parseField(daysPerWeek, { label: '週の学習日数', max: 7, integer: true });
  const hours = parseField(hoursPerDay, { label: '1日の時間', max: 16 });
  const review = parseField(reviewPercent, { label: '復習に残す割合', max: 100 });
  for (const field of [week, hours, review]) if (field.error) errors.push(field.error);
  if (errors.length) return { ok: false, errors };

  const share = review.value / 100;
  const studyDays = (remainingDays * week.value) / 7;
  const totalHours = round1(studyDays * hours.value);
  const reviewHours = round1(totalHours * share);
  const weekSpan = Math.min(remainingDays, 7);
  const weekHours = round1(((weekSpan * week.value) / 7) * hours.value);
  const weekReviewHours = round1(weekHours * share);
  return {
    ok: true,
    remainingDays,
    studyDays: round1(studyDays),
    totalHours,
    reviewHours,
    practiceHours: round1(totalHours - reviewHours),
    weekSpan,
    weekHours,
    weekReviewHours,
    weekPracticeHours: round1(weekHours - weekReviewHours),
    basis: [
      `残り日数：${today} から ${examDate} の前日まで ${remainingDays}日（試験当日は数えません）`,
      `学習する日数：${remainingDays}日 × 週${week.value}日 ÷ 7 = 約${round1(studyDays)}日`,
      `使える時間：約${round1(studyDays)}日 × ${hours.value}時間 = 約${totalHours}時間`,
      `復習に残す時間：${totalHours}時間 × ${review.value}% = 約${reviewHours}時間`,
      `今週（${weekSpan}日間）：${weekSpan}日 × 週${week.value}日 ÷ 7 × ${hours.value}時間 = 約${weekHours}時間`,
    ],
  };
}
