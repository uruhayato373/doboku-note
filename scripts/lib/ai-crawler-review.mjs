// AI クローラー許可（案B）の見直し条件の判定（純粋ロジック）。
// 判断記録 docs/operations/robots-ai-crawler-decision.md:
//   「AI 経由が増えず検索クリックだけが落ちる形が 2 か月続いたら、案A へ戻すかを判断する」
//
// 入力は月ごとの { month, aiUsers, searchClicks }（古い順でなくてよい）。値が無い月は欠測で、0 とは読まない。
// 前月比を 2 回続けて取るので、連続した 3 か月の値がそろって初めて判定が成立する。

/** 'YYYY-MM' の翌月。 */
const nextMonth = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
};
const has = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {{month:string, aiUsers?:number|null, searchClicks?:number|null}[]} rows
 * @returns {{ state:'review'|'ok'|'inconclusive', reason:string, months:{month:string, aiUsers:number|null, searchClicks:number|null, bad:boolean|null}[] }}
 *   bad は「前月より AI が増えず、検索クリックが減った」。前月か当月が欠測なら null。
 */
export function judgeAiCrawler(rows) {
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const sorted = [...byMonth.keys()].sort();
  const months = sorted.map((month) => {
    const cur = byMonth.get(month);
    const prev = sorted.find((m) => nextMonth(m) === month) ? byMonth.get(sorted.find((m) => nextMonth(m) === month)) : null;
    const ok = prev && has(cur.aiUsers) && has(cur.searchClicks) && has(prev.aiUsers) && has(prev.searchClicks);
    return { month, aiUsers: has(cur.aiUsers) ? cur.aiUsers : null, searchClicks: has(cur.searchClicks) ? cur.searchClicks : null, bad: ok ? cur.aiUsers <= prev.aiUsers && cur.searchClicks < prev.searchClicks : null };
  });
  const last = months.at(-1), before = months.at(-2);
  if (!last || !before || nextMonth(before.month) !== last.month || last.bad == null || before.bad == null) {
    return { state: 'inconclusive', reason: '直近 2 か月の前月比がそろっていない（連続した 3 か月の AI 経由と検索クリックが要る）', months };
  }
  if (last.bad && before.bad) return { state: 'review', reason: `${before.month}・${last.month} の 2 か月続けて、AI 経由が増えず検索クリックが減った`, months };
  return { state: 'ok', reason: '2 か月続けて「AI 経由が増えず検索クリックだけ減る」形にはなっていない', months };
}
