/**
 * メールを送ってよい人だけを選ぶ（O5・J4）。同意した一覧（list）が違う人・確認を終えていない人・停止した人・重複を外す。
 * 名簿の実物はここで読まない。渡された行を判定するだけ。
 * @param {{ email: string, list: string, confirmed: boolean, unsubscribed: boolean }[]} contacts
 */
export function eligibleRecipients(contacts, list) {
  const key = (c) => c.email.trim().toLowerCase();
  const stopped = new Set(contacts.filter((c) => c.unsubscribed).map(key));
  const out = new Map();
  for (const c of contacts) {
    if (c.list !== list || c.confirmed !== true || stopped.has(key(c)) || !key(c)) continue;
    out.set(key(c), c);
  }
  return [...out.values()];
}
