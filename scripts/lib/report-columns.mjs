/**
 * report-columns.mjs — レポートの行を「列名 1 回＋値の配列」に詰めて保存し、読むときに元の行へ戻す（DN-0749）。
 *
 * なぜ: GA4 の週次レポートは同じ列名・ページ・ラベルを数千行くり返し、JSON の上限 4 MiB を超えていた。
 * 行は捨てず、書き方だけを変える。同じ文字列が何度も出る列は dicts に 1 回だけ書き、行には番号を置く。
 * 読み手は従来の { rows: [{…}] } だけを見る（metric-reports・dataset-io・dataset-validate が読むときに戻す）。
 * 列の並びが全行で同じ枠だけを詰める（欠けた列を null と混同しないため）。
 */
const PACKED = 'columns';

const sameKeys = (keys, row) => {
  const own = Object.keys(row);
  return own.length === keys.length && own.every((k, i) => k === keys[i]);
};

function packRows(rows) {
  const columns = Object.keys(rows[0]);
  if (!rows.every((r) => sameKeys(columns, r))) return null;
  const dicts = {};
  const lookups = columns.map((c) => {
    const distinct = new Set(rows.map((r) => r[c]));
    // 全部が文字列で、平均 2 回以上くり返す列だけを番号にする
    if (distinct.size * 2 > rows.length || [...distinct].some((v) => typeof v !== 'string')) return null;
    dicts[c] = [...distinct];
    return new Map(dicts[c].map((v, i) => [v, i]));
  });
  return { columns, dicts, values: rows.map((r) => columns.map((c, i) => (lookups[i] ? lookups[i].get(r[c]) : r[c]))) };
}

function unpackRows({ columns, dicts, values }) {
  return values.map((v) => Object.fromEntries(columns.map((c, i) => [c, dicts[c] ? dicts[c][v[i]] : v[i]])));
}

const mapReports = (day, fn) => Object.fromEntries(Object.entries(day.reports).map(([section, report]) => [section, fn(report)]));

export function packReports(day) {
  return {
    ...day,
    encoding: PACKED,
    reports: mapReports(day, (report) => {
      const { rows } = report;
      if (!Array.isArray(rows) || rows.length < 2 || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) return report;
      const packed = packRows(rows);
      return packed ? { ...report, rows: packed } : report;
    }),
  };
}

/** 詰めていない値はそのまま返す（どの JSON を渡してもよい） */
export function unpackReports(day) {
  if (day?.encoding !== PACKED || !day.reports) return day;
  const { encoding: _encoding, ...rest } = day;
  return { ...rest, reports: mapReports(day, (r) => (r?.rows && !Array.isArray(r.rows) ? { ...r, rows: unpackRows(r.rows) } : r)) };
}
