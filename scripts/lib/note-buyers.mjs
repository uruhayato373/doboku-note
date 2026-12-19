/**
 * note-buyers.mjs — note の販売履歴の 1 行に購入者の ID（note.com/<ID> の英数字）を付ける純関数
 * ---------------------------------------------------------------------------
 * 2026-12-19 運営者の判断で、購入者の ID を data/note/sales.json に残すことにした
 * （ココナラの問い合わせ相手が note で何を買ったかを台帳から引けなかったため）。
 * 残すのは ID だけ。ニックネームは本名のことがあるので残さない。ゲストの購入は 'guest'。
 *
 * 取得元は販売履歴ページが読む API（ログイン・パスワード再確認が要る）:
 *   /api/v1/stats/purchasers?datespan=YYYYMM&month=true&sort=date_desc&filter=&page=N  … 記事・マガジン
 *   /api/v3/sales/subscription_history?datespan=YYYYMM&page=N&sort=date_desc&filter=   … メンバーシップ
 * どちらも data.last_page で終わる。日時は +09:00 付きなので先頭 10 字が JST の日付。
 */

/** API の返り値（purchasers・subscriptions の配列）を {date, title, price, buyerId, receipt} にそろえる。返金は除く */
export function toNoteBuyerRows({ purchasers = [], subscriptions = [] } = {}) {
  const id = (u) => (u?.is_guest ? 'guest' : u?.urlname || null);
  const rows = [];
  for (const p of purchasers) {
    if (p.is_refund) continue;
    rows.push({ date: String(p.purchased_at).slice(0, 10), title: p.content?.name ?? '', price: Number(p.price), buyerId: id(p.user), receipt: p.receipt_number ?? null });
  }
  for (const s of subscriptions) {
    if (s.is_refund_data || s.refund_at) continue;
    rows.push({ date: String(s.subscribed_at).slice(0, 10), title: s.content?.name ?? '', price: Number(s.price), buyerId: id(s.user), receipt: s.receipt_number ?? null });
  }
  return rows;
}

const norm = (s) => String(s ?? '').replace(/^(?:記事購入|マガジン|メンバーシップ)[・･]/, '').replace(/\s+/g, '');

/**
 * 販売履歴の行（date・title・price）に buyerId・receipt を付けた新しい配列と件数を返す。
 * 日付・価格・題名が一致する行を先に、残りは日付・価格だけで一致する行を 1 対 1 で当てる。
 * 当てられなかった行は buyerId を付けない（欠測。推測で埋めない）。
 */
export function attachNoteBuyers(entries, buyerRows) {
  const pool = buyerRows.map((r) => ({ ...r, used: false }));
  const take = (pred) => pool.find((r) => !r.used && pred(r));
  const out = entries.map((e) => ({ ...e }));
  const pending = [];
  for (const e of out) {
    const r = take((x) => x.date === e.date && x.price === e.price && norm(x.title) === norm(e.title));
    if (r) { r.used = true; assign(e, r); } else pending.push(e);
  }
  for (const e of pending) {
    const r = take((x) => x.date === e.date && x.price === e.price);
    if (r) { r.used = true; assign(e, r); }
  }
  const matched = out.filter((e) => e.buyerId).length;
  return { entries: out, matched, unmatchedEntries: out.length - matched, unusedRows: pool.filter((r) => !r.used).length };
}

function assign(e, r) {
  if (r.buyerId) e.buyerId = r.buyerId;
  if (r.receipt) e.receipt = r.receipt;
}

/**
 * ブラウザのページ内で動かす取得関数（page.evaluate に渡す。外の変数を参照しない）。
 * datespan は YYYYMM。返り値は toNoteBuyerRows にそのまま渡せる形。
 */
export async function fetchNoteBuyersInPage(datespan) {
  const all = { purchasers: [], subscriptions: [], ok: true };
  const pages = async (url, key) => {
    for (let p = 1; p <= 50; p++) {
      const res = await fetch(url(p), { credentials: 'include' });
      if (!res.ok) { all.ok = false; return; }
      const d = (await res.json())?.data;
      if (!d) { all.ok = false; return; }
      all[key].push(...(d[key] ?? []));
      if (d.last_page) return;
    }
    all.ok = false;
  };
  await pages((p) => `/api/v1/stats/purchasers?datespan=${datespan}&month=true&sort=date_desc&filter=&page=${p}`, 'purchasers');
  await pages((p) => `/api/v3/sales/subscription_history?datespan=${datespan}&page=${p}&sort=date_desc&filter=`, 'subscriptions');
  return all;
}
