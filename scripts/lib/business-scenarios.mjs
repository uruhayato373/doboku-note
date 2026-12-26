/**
 * 添削の週別の受注余力と 1 時間当たりの残額（O1）、制作費を回収する件数（J2・O8）、研修向け提供（O6）の計算。値は呼び出し側が渡す仮定で、実績ではない。
 * 足りない値は 0 にせず「未算出」と理由を返す。
 */
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * @param {{ hoursPerWeek: number, reserveRatio: number, backlogMinutes: number,
 *   minutes: { first: number, resubmit: number, contact: number }, weeks: { orders: number, resubmits: number }[] }} input
 * 連絡の時間は新規・再提出の 1 件ごとにかかる。枠を超えた分は翌週へ繰り越す。
 */
export function simulateCapacity({ hoursPerWeek, reserveRatio, backlogMinutes, minutes, weeks }) {
  const missing = Object.entries({ hoursPerWeek, reserveRatio, backlogMinutes, ...minutes }).filter(([, v]) => !isNumber(v)).map(([k]) => k);
  weeks.forEach((w, i) => { if (!isNumber(w.orders) || !isNumber(w.resubmits)) missing.push(`${i + 1}週目の件数`); });
  if (missing.length) return { status: 'missing', missing };
  if (reserveRatio >= 1) return { status: 'invalid', reason: '予備時間の割合は 1 未満にする' };
  const capacity = hoursPerWeek * 60 * (1 - reserveRatio);
  const perOrder = minutes.first + minutes.contact;
  const perResubmit = minutes.resubmit + minutes.contact;
  let carry = backlogMinutes;
  const rows = weeks.map((w, i) => {
    const before = carry + w.resubmits * perResubmit;
    const demand = before + w.orders * perOrder;
    carry = Math.max(0, demand - capacity);
    return { week: i + 1, demand, capacity, carry, over: demand > capacity, acceptable: perOrder > 0 ? Math.max(0, Math.floor((capacity - before) / perOrder)) : null };
  });
  return { status: 'ok', rows };
}

/**
 * 添削 1 件の 1 時間当たりの残額。price は販売価格（正本は config/products.json）、keepRate は手数料を引いた後に残る割合。
 * 作業時間が無ければ 0 分とみなさず、足りない項目を返す。
 * @param {{ priceYen: number, keepRate: number, variableYen: number, minutes: number }} input
 */
export function hourlyRemainder({ priceYen, keepRate, variableYen, minutes }) {
  const missing = Object.entries({ priceYen, keepRate, variableYen, minutes }).filter(([, v]) => !isNumber(v)).map(([k]) => k);
  if (!missing.length && minutes === 0) missing.push('minutes');
  if (missing.length) return { status: 'missing', missing };
  const remainderYen = priceYen * keepRate - variableYen;
  return { status: 'ok', receivedYen: priceYen * keepRate, remainderYen, perHourYen: remainderYen / (minutes / 60) };
}

/**
 * receivedPerUnit は手数料を引いた後の受取額（手数料をもう一度引かない）。
 * lostPerUnit は、新商品 1 件で既刊の受取がいくら減るかの見込み。
 */
export function breakEven({ fixedYen, hours, hourlyYen, receivedPerUnit, variablePerUnit, lostPerUnit, attributable = true }) {
  // 受取をどの施策の成果か分けられないものは、受取があっても件数を出さない
  if (attributable === false) return { status: 'unattributable' };
  const missing = Object.entries({ fixedYen, hours, hourlyYen, receivedPerUnit, variablePerUnit, lostPerUnit }).filter(([, v]) => !isNumber(v)).map(([k]) => k);
  if (missing.length) return { status: 'missing', missing };
  const investment = fixedYen + hours * hourlyYen;
  const margin = receivedPerUnit - variablePerUnit - lostPerUnit;
  if (margin <= 0) return { status: 'no-profit', investment, margin };
  return { status: 'ok', investment, margin, units: Math.ceil(investment / margin) };
}

/**
 * 学校・社内研修向けの提供（O6）の 1 年分。準備の時間を、何件の契約で回収するかを返す。
 * 値はすべて仮定。1 件あたり = 受取 − (更新 + 契約の事務 + 人数分の問い合わせ) の時間 × 時給。
 */
export function provision({ hourlyYen, setupHours, hoursPerUpdate, contractHours, receivedPerContract, receivedPerPerson, people, updatesPerYear, inquiryMinutesPerPerson }) {
  const missing = Object.entries({ hourlyYen, setupHours, hoursPerUpdate, contractHours, receivedPerContract, receivedPerPerson, people, updatesPerYear, inquiryMinutesPerPerson })
    .filter(([, v]) => !isNumber(v)).map(([k]) => k);
  if (missing.length) return { status: 'missing', missing };
  const serviceHours = contractHours + (people * inquiryMinutesPerPerson) / 60;
  // 教材の更新は契約の件数で増えないので、回収する側の固定の時間に入れる
  const investment = (setupHours + updatesPerYear * hoursPerUpdate) * hourlyYen;
  const margin = receivedPerContract + receivedPerPerson * people - serviceHours * hourlyYen;
  if (margin <= 0) return { status: 'no-profit', investment, margin, serviceHours };
  return { status: 'ok', investment, margin, serviceHours, contracts: Math.ceil(investment / margin) };
}

// 実務の読者が読むページ（試験の学習ページと分ける）
const PRACTICE_PAGE = /^\/(practice|standards|laws)(\/|$)/;
export const PERIODS = ['実務', '試験期', '通常期'];

const average = (total, n, scale = 1) => (n > 0 ? (total / n) * scale : null);

/**
 * 1 単位当たりの受取の実測（O8）。広告は 1,000 PV 当たり（受取は差し引き後の収益）、教材は販売 1 件当たり（価格 × keepRate）。
 * 取れない期は null、実務の教材は販売を実務の読者に分けられないので帰属不能。
 * @param {{ adRows: { page: string, totalAdRevenue: number, screenPageViews: number }[] | null, adWindow: {startDate: string, endDate: string} | null,
 *   ledgers: object[], keepRate: number, examDates: string[] }} input examDates は重点資格の試験日
 */
export function measuredUnits({ adRows, adWindow, ledgers, keepRate, examDates }) {
  const inExam = (from, to) => examDates.some((d) => d >= from && d <= to);
  const ad = (rows) => average((rows ?? []).reduce((s, r) => s + r.totalAdRevenue, 0), (rows ?? []).reduce((s, r) => s + r.screenPageViews, 0), 1000);
  const adIsExam = adWindow ? inExam(adWindow.startDate, adWindow.endDate) : false;
  const pages = (adRows ?? []).filter((r) => !PRACTICE_PAGE.test(r.page));
  const window = adWindow ? `${adWindow.startDate}〜${adWindow.endDate}` : null;
  const months = (ledgers ?? []).filter((l) => l.coverage?.note?.status === 'measured').sort((a, b) => b.month.localeCompare(a.month));
  const note = (exam) => {
    const ledger = months.find((l) => inExam(`${l.month}-01`, `${l.month}-31`) === exam);
    const rows = (ledger?.rows ?? []).filter((r) => r.destination === 'note');
    const value = average(rows.reduce((s, r) => s + r.amountYen, 0) * keepRate, rows.reduce((s, r) => s + (r.count ?? 0), 0));
    return { value, source: ledger ? `販売台帳 ${ledger.month}` : '確定した月が無い' };
  };
  const adUnit = (value, source) => ({ value, source: value === null ? '広告の計測が無い' : source });
  return {
    実務: { 'ad-1000pv': adUnit(ad((adRows ?? []).filter((r) => PRACTICE_PAGE.test(r.page))), `実務のページ ${window}`), 'note-sale': { value: null, source: '販売を実務の読者に分けられない', attributable: false } },
    試験期: { 'ad-1000pv': adUnit(adIsExam ? ad(pages) : null, `試験ページ ${window}`), 'note-sale': note(true) },
    通常期: { 'ad-1000pv': adUnit(adWindow && !adIsExam ? ad(pages) : null, `試験ページ ${window}`), 'note-sale': note(false) },
  };
}

/** 期 × 候補の回収件数。units が無ければ候補の仮定値を使う */
export function allocationRows(allocation, units) {
  return PERIODS.flatMap((period) => allocation.candidates.map((c) => {
    const unit = units ? units[period][c.unit] : { value: c.assumedReceivedPerUnit, source: '仮定' };
    return {
      period, candidate: c.name, unit: c.unit, hours: c.hours, fixedYen: c.fixedYen, opportunityYen: c.hours * allocation.hourlyYen,
      receivedPerUnit: unit.value, lostPerUnit: c.lostPerUnit, source: unit.source,
      result: breakEven({ ...c, hourlyYen: allocation.hourlyYen, receivedPerUnit: unit.value, attributable: unit.attributable }),
    };
  }));
}
