/**
 * 添削の週別の受注余力（O1）、制作費を回収する件数（J2・O8）、研修向け提供（O6）の計算。値は呼び出し側が渡す仮定で、実績ではない。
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
 * receivedPerUnit は手数料を引いた後の受取額（手数料をもう一度引かない）。
 * lostPerUnit は、新商品 1 件で既刊の受取がいくら減るかの見込み。
 */
export function breakEven({ fixedYen, hours, hourlyYen, receivedPerUnit, variablePerUnit, lostPerUnit }) {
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
