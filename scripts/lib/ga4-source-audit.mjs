// 参照元別の bot 監査の集計（純粋ロジック）。取得と出力は scripts/checks/audit-ga4-bot-ratio.mjs。
//
// AI アシスタントの参照元（config/growth-cycle.json の aiSources）は、人数の下限に満たなくても行を残す。
// 立ち上がりの小さい参照元を「監査対象外」で落とすと、増え始めた時期が記録に残らない（2026-12-06）。

const EMPTY = { users: 0, sessions: 0, engagementRate: 0 };

/**
 * @param {Map<string,{users:number,sessions:number,engagementRate:number}>} allMap
 * @param {Map<string,{users:number}>} jpMap
 * @param {Map<string,{users:number}>} foreignMap
 * @param {{ minUsers:number, threshold:number, aiSources?:string[] }} opts
 */
export function buildSourceAuditRows(allMap, jpMap, foreignMap, { minUsers, threshold, aiSources = [] }) {
  const ai = new Set(aiSources.map((s) => s.toLowerCase()));
  const sources = new Set([...allMap.keys(), ...jpMap.keys(), ...foreignMap.keys()]);
  const rows = [];
  for (const source of sources) {
    const all = allMap.get(source) || EMPTY;
    const isAi = ai.has(String(source).toLowerCase());
    if (all.users < minUsers && !(isAi && all.users > 0)) continue;
    const jpUsers = (jpMap.get(source) || EMPTY).users;
    const foreignUsers = (foreignMap.get(source) || EMPTY).users;
    const foreignRatio = all.users > 0 ? foreignUsers / all.users : 0;
    rows.push({
      source,
      totalUsers: all.users,
      sessions: all.sessions,
      jpUsers,
      foreignUsers,
      foreignRatio,
      engagementRate: all.engagementRate,
      flagged: foreignRatio >= threshold,
      ...(isAi ? { ai: true } : {}),
    });
  }
  rows.sort((a, b) => b.totalUsers - a.totalUsers);
  return rows;
}

/** AI アシスタントの参照元の合計。行が 1 つも無ければ null（0 と区別する）。 */
export function aiSourceTotals(rows) {
  const hit = rows.filter((r) => r.ai);
  if (!hit.length) return null;
  return { sources: hit.length, users: hit.reduce((a, r) => a + r.totalUsers, 0), sessions: hit.reduce((a, r) => a + (r.sessions ?? 0), 0) };
}
