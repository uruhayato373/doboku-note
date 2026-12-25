/**
 * 建設部門二次の Kindle を年度で分けた効果を、科目ごとの受取で比べる（純関数・DN-1392）。
 * 1 科目 = 今までの本（c-06）・単年の本（c-06-r07）・分冊（c-06-r0608 / c-06-r0305）。本の行は id で足すので二重に数えない。
 * 受取の台帳（kdp.royalties）は月単位なので、両巻がそろった月は「そろう前」と混ざる。そろった翌月から丸 1 か月ある月だけを判定に使う。
 */
export const SPLIT_BASE_MONTHS = ['2026-09', '2026-10', '2026-11'];
/** 両巻がそろってから、比べてよいまでの日数 */
export const SPLIT_WAIT_DAYS = 28;

const VOLUMES = ['r0608', 'r0305'];
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** 受取の行の id（`c-06-r07`・`A-03`）から科目 id と巻の種類。建設部門二次の本でなければ null */
export function splitBookOf(bookId) {
  const m = /^(c-(?:\d{2}|i))(?:-(r\d{2,4}))?$/.exec(String(bookId ?? '').toLowerCase());
  return m ? { subject: m[1], volume: m[2] ?? 'whole', split: VOLUMES.includes(m[2]) } : null;
}

/** 台帳に live と書いた最初の日（審査中の日は数えない）。販売中でなければ null */
export function liveDateOf(book) {
  if (book?.status !== 'live') return null;
  return book.versionHistory?.find((v) => /LIVE 確認/.test(v.change))?.date ?? book.publishedDate ?? null;
}

/** 科目 × 月の受取。月の合計と、建設部門二次以外の本の受取も返す（和を照合するため） */
export function subjectReceipts(months) {
  return Object.entries(months).sort(([a], [b]) => a.localeCompare(b)).map(([month, m]) => {
    const subjects = {};
    let other = 0;
    for (const row of m.books ?? []) {
      const b = splitBookOf(row.bookId);
      if (!b) { other += row.royalty; continue; }
      const s = (subjects[b.subject] ??= { royalty: 0, kenp: 0, volumes: {} });
      s.royalty += row.royalty;
      s.kenp += row.kenp;
      s.volumes[b.volume] = (s.volumes[b.volume] ?? 0) + row.royalty;
    }
    const sum = other + Object.values(subjects).reduce((n, s) => n + s.royalty, 0);
    return { month, estimated: Boolean(m.estimated), subjects, other, sum, total: m.total?.royalty ?? null };
  });
}

/**
 * @param {{ months: object, books: Array<{id: string, status: string, versionHistory?: Array, publishedDate?: string}>, subjects: string[], today: string }} input
 * books は台帳の本（id は `c-06-r0608` の形）
 */
export function splitReport({ months, books, subjects, today }) {
  const rows = subjectReceipts(months);
  const byId = new Map(books.map((b) => [b.id.toLowerCase(), b]));
  const known = [...new Set(rows.flatMap((r) => Object.keys(r.subjects)))].sort();
  const monthlyMean = (id) => {
    const got = rows.filter((r) => SPLIT_BASE_MONTHS.includes(r.month));
    return got.length === SPLIT_BASE_MONTHS.length ? got.reduce((n, r) => n + (r.subjects[id]?.royalty ?? 0), 0) / got.length : null;
  };
  const out = subjects.map((id) => {
    const live = VOLUMES.map((v) => liveDateOf(byId.get(`${id}-${v}`)));
    const bothFrom = live.every(Boolean) ? [...live].sort().at(-1) : null;
    const judgeFrom = bothFrom ? addDays(bothFrom, SPLIT_WAIT_DAYS) : null;
    // そろった月は前後が混ざる。翌月以降で、確定した月だけ
    const after = bothFrom ? rows.filter((r) => r.month > bothFrom.slice(0, 7) && !r.estimated) : [];
    const verdict = !bothFrom ? '両巻がそろっていない' : today < judgeFrom ? `速報（確定は ${judgeFrom} 以降）` : after.length ? '比較できる' : '確定した月の記録を待つ';
    return { id, live: Object.fromEntries(VOLUMES.map((v, i) => [v, live[i]])), bothFrom, judgeFrom, baseMean: monthlyMean(id), after: after.map((r) => ({ month: r.month, royalty: r.subjects[id]?.royalty ?? 0 })), verdict };
  });
  const controls = known.filter((id) => !subjects.includes(id) && !VOLUMES.some((v) => byId.get(`${id}-${v}`)?.status === 'live'));
  return { rows, subjects: out, controls };
}
