// 年度表現の陳腐化検出（DN-0426）の純関数群。西暦/令和の判定・除外規則を切り出し、
// スキャン本体（scripts/checks/check-year-staleness.mjs）とテストの両方から使う。
//
// 令和変換: 令和1年 = 2019年（2018 を足す）。
export function reiwaYearOf(gregorianYear) {
  return gregorianYear - 2018;
}

// exam-calendar.json の exams[*].year（当年度・西暦）の最大値を当年度として使う。
// 正規表現が拾う範囲の上限に使う。記事ごとの判定は currentYearForCategory（資格ごとの年度）で行う。
export function currentFiscalYearFrom(examCalendar) {
  const years = Object.values(examCalendar.exams || {})
    .map((e) => e.year)
    .filter((y) => Number.isInteger(y));
  if (years.length === 0) throw new Error('exam-calendar.json に exams[*].year が無い');
  return Math.max(...years);
}

/**
 * 記事の置き場（content/site/<資格>）ごとの当年度。資格の日程は別々の時期に次の年度へ進むので、全体の最大値を使うと、
 * 測量士だけ令和9年度へ進んだ時点で、まだ令和8年度の資格の記事まで古いと数える（2026-12-22 に 92 件の誤検知）。
 * 級ごとに日程を持つ資格（pavement-1・pavement-2 など）は、遅いほうに合わせる。試験を持たない置き場（法令・実務）は null（対象外）。
 */
export function currentYearForCategory(examCalendar, category) {
  const years = Object.entries(examCalendar.exams || {})
    .filter(([key, e]) => (key === category || key.replace(/-[12]$/, '') === category) && Number.isInteger(e.year))
    .map(([, e]) => e.year);
  return years.length ? Math.min(...years) : null;
}

// 年度の直後・直前がこの形なら、日付か、その年の事実（統計・公表問題・改正・範囲の端）を述べている。当年度の案内ではない。
const FACT_AFTER = /^[0-9]+月|^(?:度)?(?:の|に)?(?:合格率|受験者|受検者|公表|過去問|問題|設問|出た|改正|版|再試験)|^(?:の)?[0-9.]+[%％]|^(?:〜|～|から|まで|と|・|[0-9.]+[%％])/u;
const FACT_BEFORE = /(?:〜|～|から|元年度?と|と|・)$/u;
export function isHistoricalFact(value, index, length) {
  return FACT_AFTER.test(value.slice(index + length)) || FACT_BEFORE.test(value.slice(0, index));
}

// 「前年度以前」の年度表現にマッチする正規表現を組み立てる。
// 西暦は current-1 以下の「YYYY年度」、令和は reiwa-1 以下の「令和N年度」「令和N年」。
// 「年」単独（度なし）は西暦側では拾わない（"2025年" は日付・組織名等の誤検知が多いため）。
export function buildStalePattern(currentFiscalYear) {
  const reiwa = reiwaYearOf(currentFiscalYear);
  // 西暦: 1990〜(current-1) の「YYYY年度」
  const westernPart = `(?:19[0-9]{2}|20[0-9]{2})年度`;
  // 令和: 1〜(reiwa-1) の「令和N年度」「令和N年」
  const reiwaNums = [];
  for (let n = 1; n < reiwa; n++) reiwaNums.push(n);
  const reiwaPart = reiwaNums.length > 0 ? `令和(?:${reiwaNums.join('|')})年度?` : null;
  const alts = [westernPart, reiwaPart].filter(Boolean);
  const combined = new RegExp(`(${alts.join('|')})`, 'g');
  return { pattern: combined, currentFiscalYear, reiwa };
}

// マッチした文字列が「前年度以前」かどうかを厳密に判定する（buildStalePattern の正規表現は
// 西暦側が current 年含む範囲を広く取っているため、ここで年 < current を再確認する）。
export function isStaleMatch(text, currentFiscalYear) {
  const western = text.match(/^(19[0-9]{2}|20[0-9]{2})年度$/);
  if (western) return Number(western[1]) < currentFiscalYear;
  const reiwa = text.match(/^令和([0-9]+)年度?$/);
  if (reiwa) return Number(reiwa[1]) < reiwaYearOf(currentFiscalYear);
  return false;
}

// 記事ディレクトリ名がそれ自体で特定年度を表す場合（過去問・年度別模範論文など）は、
// その年度への言及が「陳腐化」ではなく「その記事の主題」なので除外する。
// 例: r05-essay-general-contractor, r06-kouki, h28-a, primary-r07-a
const YEAR_SLUG_RE = /(?:^|-)(r|h)\d{2}(z|k|zenki|kouki)?(?:-|$)/i;
export function isYearEncodedSlug(dirBasename) {
  return YEAR_SLUG_RE.test(dirBasename);
}

const EXCLUDED_GROUPS = new Set(['past-exam', 'primary', 'secondary']);
export function isExcludedGroup(group) {
  return EXCLUDED_GROUPS.has(group);
}

export function extractFrontmatterFields(text) {
  const fmEnd = text.indexOf('\n---', 4);
  const fm = fmEnd >= 0 ? text.slice(0, fmEnd) : '';
  const group = fm.match(/^group:\s*['"]?([a-z-]+)/m)?.[1] ?? null;
  const get = (key) => {
    const m = fm.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    if (!m) return null;
    return m[1].trim().replace(/^['"]|['"]$/g, '');
  };
  return {
    group,
    title: get('title'),
    seoTitle: get('seoTitle'),
    description: get('description'),
  };
}
