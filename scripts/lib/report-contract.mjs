/**
 * report-contract.mjs — GA4・GSC の週次レポートの枠に書いてよい取得条件（依存ゼロ・純関数）。
 *
 * なぜ: 枠は「取得日×種類」だけで決まるので、同じ日に条件の違う取得（絞り込み・1,000 行の上限）が走ると、
 * 全体の取得を黙って置き換えていた（2026-11-27・12-16・12-18 の page と 12-18 の page-query。measurement-incidents.md 2026-12-23）。
 * 絞り込んだ取得は truncated=false で返るので、打ち切りの検査だけでは見つからない。
 *
 * GSC は正本の条件（絞り込みなし・全行・決まった日数・web・final）だけを枠に入れる。条件の違う単発の調査は枠に入れない。
 * GA4 は種類ごとに条件が違うので、同じ日の既存の枠と条件がそろうときだけ置き換える。
 */
export const GSC_CONTRACT = {
  'gsc.query': { days: 28 },
  'gsc.page': { days: 28 },
  'gsc.page-query': { days: 28 },
  'gsc.date': { days: 7 },
};

const DAY = 86_400_000;
export const windowDays = (meta) =>
  meta?.startDate && meta?.endDate ? Math.round((Date.parse(meta.endDate) - Date.parse(meta.startDate)) / DAY) + 1 : null;

/** 正本の条件から外れる理由（空なら正本）。古い記録に無い欄は判定に使わない */
export function gscContractIssues(id, data) {
  const contract = GSC_CONTRACT[id];
  if (!contract) return [];
  const meta = data?.meta ?? {};
  const issues = [];
  const filters = [...(meta.filters ?? []), ...(meta.requests ?? []).flatMap((r) => (r.dimensionFilterGroups ?? []).flatMap((g) => g.filters ?? []))];
  if (filters.length) issues.push(`絞り込みあり（${[...new Set(filters.map((f) => `${f.dimension} ${f.operator} ${f.expression}`))].join('・')}）`);
  if (meta.truncated === true) issues.push(`行数の上限で打ち切り（${meta.limit ?? data?.rows?.length} 行）`);
  const days = windowDays(meta);
  if (days !== null && days !== contract.days) issues.push(`期間が ${days} 日（正本は ${contract.days} 日）`);
  if (meta.type && meta.type !== 'web') issues.push(`type=${meta.type}`);
  if (meta.dataState && meta.dataState !== 'final') issues.push(`dataState=${meta.dataState}`);
  return issues;
}

/** 条件ではなく結果の欄（条件の比較から外す）。eventNames は計測の追加で増えるので条件に数えない */
const RESULT_FIELDS = new Set(['startDate', 'endDate', 'rowCount', 'truncated', 'limited', 'status', 'fetchedAt', 'eventNames', 'spamSourcesExcluded', 'api_note', 'placementStatus', 'note']);
const conditionsOf = (meta = {}) => ({
  windowDays: windowDays(meta),
  ...Object.fromEntries(Object.entries(meta).filter(([k, v]) => !RESULT_FIELDS.has(k) && (v === null || typeof v !== 'object' || Array.isArray(v)))),
});

/** 同じ枠の 2 つの取得で食い違う条件の名前。片方にしか無い欄（後から増えた欄）は比べない */
export function conditionDiff(a, b) {
  const x = conditionsOf(a?.meta);
  const y = conditionsOf(b?.meta);
  return Object.keys(x).filter((k) => k in y && JSON.stringify(x[k]) !== JSON.stringify(y[k]));
}

/**
 * 既存の枠を次の取得で置き換えてよいか。よければ null、だめなら理由。
 * allow: 食い違ってよい条件の名前（手動で日数を延ばす取得など、呼び手が明示したものだけ）
 */
export function replaceBlock(id, existing, next, { allow = [] } = {}) {
  if (!existing) return null;
  // 既存が正本でない（過去の上書きの跡）なら、正本で置き換えてよい
  if (gscContractIssues(id, existing).length) return null;
  if (existing.rows?.length && !next.rows?.length) return `同じ日に ${existing.rows.length} 行の記録があるのに、今回は 0 行`;
  if (id.startsWith('gsc.')) {
    if (existing.stamp && next.stamp && existing.stamp > next.stamp) return `同じ日の新しい記録（${existing.stamp}）がある`;
    return null;
  }
  const diff = conditionDiff(existing, next).filter((k) => !allow.includes(k));
  return diff.length ? `同じ日の記録と取得条件が違う（${diff.join('・')}）` : null;
}

/** 同じ日の 2 つのファイル（置き場の最新と、書き戻す側）を枠ごとに合わせる。書き戻す側を優先し、置き換えられない枠は残す */
export function mergeReportDays(idOf, base, incoming) {
  if (!base) return { day: incoming, kept: [] };
  const reports = { ...base.reports };
  const kept = [];
  for (const [section, report] of Object.entries(incoming.reports ?? {})) {
    const id = idOf(section);
    const cur = reports[section];
    if (cur && JSON.stringify(cur) === JSON.stringify(report)) continue;
    const newer = !cur || (report.stamp ?? '') >= (cur.stamp ?? '') || gscContractIssues(id, cur).length > 0;
    if (gscContractIssues(id, report).length || !newer) {
      if (cur) { kept.push(section); continue; }
    }
    reports[section] = report;
  }
  return { day: { ...incoming, reports: Object.fromEntries(Object.entries(reports).sort(([a], [b]) => a.localeCompare(b))) }, kept };
}
