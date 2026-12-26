/**
 * X の画面を役割と表示名で探す共通部品（2026-12-26 の画面の変更で data-testid が無くなった）。
 * 画面は日本語で開く前提。見つからないときは例外で止め、別の要素で代用しない。
 */
import { jstClock, jstDayTime, jstYmd } from './jst-date.mjs';

const WEEKDAYS = '日月火水木金土';

/** 予約の表示（「2027年1月8日(金)の8:12に送信されます」、旧「…の午前8:12…」）を JST の日時にする。 */
export function parseQueueDate(text) {
  const m = String(text ?? '').match(/(\d{4})年(\d+)月(\d+)日[^\d\n]*?(午前|午後)?(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hour = m[4] ? Number(m[5]) % 12 + (m[4] === '午後' ? 12 : 0) : Number(m[5]);
  if (hour > 23) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${String(hour).padStart(2, '0')}:${m[6]}:00+09:00`;
}

/** 予約する日時（JST）を、画面の部品の名前と照合用の値に分ける。 */
export function scheduleParts(date) {
  const { year, month, day } = jstYmd(date);
  const { date: ymd, time } = jstDayTime(date.toISOString());
  return {
    monthLabel: `${year}年${month}月`,
    dayLabel: `${year}年${month}月${day}日${WEEKDAYS[jstClock(date).getUTCDay()]}曜日`,
    time,
    iso: `${ymd}T${time}:00+09:00`,
  };
}

/** アカウントのボタンの文が、そのアカウントのものか（@doboku373 と @doboku3730 を区別する）。 */
export function hasHandle(text, handle) {
  return new RegExp(`@${handle}(?![A-Za-z0-9_])`, 'i').test(String(text ?? ''));
}

/** ログイン中のアカウントの表示。取れなければ空文字。 */
export async function readAccountText(page, timeout = 20000) {
  const button = page.locator('button[aria-label="アカウントメニュー"], [data-testid="SideNav_AccountSwitcher_Button"]').filter({ hasText: '@' }).first();
  await button.waitFor({ state: 'attached', timeout }).catch(() => {});
  return (await button.textContent({ timeout: 1000 }).catch(() => '')) ?? '';
}

export async function assertAccount(page, handle) {
  const text = await readAccountText(page);
  if (!hasHandle(text, handle)) {
    throw new Error(`X account mismatch: expected=@${handle}, actual=${text.replace(/\s+/g, ' ').trim() || 'アカウント表示なし'}`);
  }
}

/** 投稿を書く画面（ホームの上の入力欄や日時の小窓と取り違えない）。 */
export function composer(page) {
  return page.getByRole('dialog').filter({ has: page.locator('textarea') });
}

/** 投稿を書く画面を、予約も投稿もせずに捨てて閉じる。 */
export async function discardComposer(page) {
  const dialog = composer(page);
  if (!(await dialog.count())) return;
  await dialog.getByRole('button', { name: '閉じる', exact: true }).click({ timeout: 5000 });
  await page.getByRole('button', { name: '破棄', exact: true }).click({ timeout: 3000 }).catch(() => {});
  await dialog.waitFor({ state: 'hidden', timeout: 5000 });
}

/** 日時を決め、画面に出た予約の日時が指定と一致するところまで確かめる。違えば例外。 */
export async function setSchedule(page, date) {
  const want = scheduleParts(date);
  const picker = page.getByRole('dialog').filter({ has: page.locator('input[type="time"]') });
  // リンクのカードが後から出ると画面が動き、小窓が開かない・閉じることがある。開いていないときだけ押し直す。
  for (let i = 0; i < 3 && !(await picker.isVisible()); i++) {
    await composer(page).getByRole('button', { name: 'ポストを予約', exact: true }).click();
    await picker.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  }
  const month = picker.getByRole('button', { name: want.monthLabel, exact: true });
  for (let i = 0; i < 18 && !(await month.count()); i++) {
    await picker.getByRole('button', { name: '翌月', exact: true }).click();
    await page.waitForTimeout(300);
  }
  await picker.getByRole('button', { name: want.dayLabel, exact: true }).click();
  await picker.locator('input[type="time"]').fill(want.time);
  await picker.getByRole('button', { name: '予約設定', exact: true }).click();
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await assertScheduled(page, want.iso);
}

/** 予約の状態（日時の表示と「予約設定」ボタン）を確かめる。即時投稿になる状態なら例外。 */
export async function assertScheduled(page, iso) {
  const dialog = composer(page);
  const label = dialog.getByRole('button', { name: /に送信されます/ });
  await label.waitFor({ state: 'visible', timeout: 8000 });
  const shown = parseQueueDate(await label.innerText());
  if (shown !== iso) throw new Error(`予約の日時が違う: expected=${iso}, shown=${shown}`);
  // ボタンの名前は日時の表示より遅れて切り替わる。切り替わらなければ時間切れの例外で止まる。
  await dialog.getByRole('button', { name: 'ポスト', exact: true }).waitFor({ state: 'hidden', timeout: 8000 });
  await dialog.getByRole('button', { name: '予約設定', exact: true }).waitFor({ state: 'visible', timeout: 8000 });
}
