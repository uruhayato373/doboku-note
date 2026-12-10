/**
 * Business Suite の予約日付を、入力欄の読み戻しと確定画面の表示で照合する（DN-1422）。
 * 日付欄は受け付けない日付（約 1 か月より先）を無言で捨てて既定の明日に戻すため、
 * 入力しただけでは予約日を信じない。
 */
import { jstDayTime } from './jst-date.mjs';

/** 予約日時（Date）を JST の { date: 'YYYY-MM-DD', time: 'HH:MM', field: 'YYYY/MM/DD' } にする。 */
export function jstScheduleParts(when) {
  const { date, time } = jstDayTime(when.toISOString());
  return { date, time, field: date.replaceAll('-', '/') };
}

/** 日付欄の表示値（2027/01/12・2027年1月12日・2027-1-12）を YYYY-MM-DD にする。読めなければ null。 */
export function normalizeDateField(value) {
  const m = String(value ?? '').trim().match(/^(\d{4})\s*[/年.-]\s*(\d{1,2})\s*[/月.-]\s*(\d{1,2})\s*日?$/u);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/** 日付欄の読み戻し値がすべて指定日か。1 つも読めない・1 つでも違えば ok=false。 */
export function checkDateReadback(expectedDate, values) {
  const mismatches = values.filter((value) => normalizeDateField(value) !== expectedDate);
  return { ok: values.length > 0 && mismatches.length === 0, expected: expectedDate, actual: values, mismatches };
}

/** 画面の文字から「YYYY/MM/DD HH:MM」形式の日時を拾い、YYYY-MM-DDTHH:MM の配列で返す。 */
export function findScheduleDateTimes(text) {
  const out = [];
  const re = /(\d{4})\s*[/年]\s*(\d{1,2})\s*[/月]\s*(\d{1,2})\s*日?\s*(?:\([^)]*\)|（[^）]*）)?\s*(\d{1,2}):(\d{2})/gu;
  for (const m of String(text ?? '').matchAll(re)) {
    out.push(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${m[4].padStart(2, '0')}:${m[5]}`);
  }
  return out;
}

/**
 * 確定後の画面に出た日時を指定と照合する。
 * 日時が出ていて指定と違えば mismatch（台帳へ書かない）。日時が 1 つも出ていなければ unverified。
 */
export function checkConfirmationText(text, when) {
  const { date, time } = jstScheduleParts(when);
  const expected = `${date}T${time}`;
  const found = findScheduleDateTimes(text);
  if (found.length === 0) return { status: 'unverified', expected, found };
  return { status: found.includes(expected) ? 'match' : 'mismatch', expected, found };
}

/** 表示中の月（YYYY-MM）から目的の月まで、翌月ボタンを押す回数（負なら前月）。読めなければ null。 */
export function monthSteps(visibleMonth, targetMonth) {
  const toIndex = (ym) => {
    const m = String(ym ?? '').match(/^(\d{4})-(\d{2})$/);
    return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null;
  };
  const from = toIndex(visibleMonth), to = toIndex(targetMonth);
  return from === null || to === null ? null : to - from;
}

/**
 * 日付欄が受け付ける最も先の日は「今日（JST）から 29 日後」（2026-12-10 実測: 1/8 は入り 1/9 は既定日に戻る）。
 * カルーセルもリールも同じ。時刻の差ではなく日付の差で決まる。
 */
export const SCHEDULE_MAX_DAYS = 29;

/** 予約できる最も先の日（JST・YYYY-MM-DD）。 */
export function scheduleDateLimit(now = Date.now()) {
  const today = jstDayTime(new Date(now).toISOString()).date;
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + SCHEDULE_MAX_DAYS);
  return limit.toISOString().slice(0, 10);
}

/** 予約日時が Meta の受付範囲（20 分後〜29 日後の日付）に入るか。外れていれば理由の文字列、入れば null。 */
export function scheduleRangeError(when, now = Date.now()) {
  const diffMin = (when.getTime() - now) / 60000;
  if (diffMin < 20) return `予約は最低 20 分後（Meta 制約）。指定は ${Math.round(diffMin)} 分後`;
  const limit = scheduleDateLimit(now);
  const { date } = jstScheduleParts(when);
  if (date > limit) return `予約日 ${date} は日付欄の受付範囲外（今日から ${SCHEDULE_MAX_DAYS} 日後の ${limit} まで）`;
  return null;
}
