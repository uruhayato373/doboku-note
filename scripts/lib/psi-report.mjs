/**
 * psi-report.mjs — PSI 計測履歴の重大度と回帰の判定（pure）。
 * 決まりの説明は scripts/reports/report-psi-regression.mjs（CLI）の冒頭。管理画面の表示速度（/metrics/psi）も同じ判定を使う。
 */
import { medianOfFinite as median } from './stats.mjs';

export const REGRESSION = { window: 5, minRecent: 3, minBaseline: 2, performanceDrop: 10, lcpRiseMs: 500, clsRise: 0.05 };
const BAD_FIELD = new Set(['AVERAGE', 'SLOW']);

/** LCP 要素から打ち手の分岐を返す（pure）。 */
export function lcpPattern(lcpElement) {
  const snippet = lcpElement?.snippet;
  if (!snippet) return { kind: 'unknown', hint: 'LCP 要素 不明。Playwright の PerformanceObserver での実測を提案' };
  if (/<img/i.test(snippet)) {
    return /loading=["']?lazy/i.test(snippet)
      ? { kind: 'img-lazy', hint: 'フォールド内画像の遅延読込。npm run check-lcp-image-hints -- --fix' }
      : { kind: 'img-eager', hint: '画像の重量・R2 配信・width/height・不要な preload の帯域競合' };
  }
  return { kind: 'text', hint: '画像施策は無効。render-blocking CSS/JS・フォント・Critical CSS' };
}

/** field（LCP/INP/CLS）の最悪カテゴリ。1 つも無ければ null。 */
export function fieldVerdict(fieldData) {
  const cats = ['LCP', 'INP', 'CLS'].map((k) => fieldData?.[k]?.category).filter(Boolean);
  if (cats.length === 0) return { state: 'unknown', bad: [] };
  const bad = ['LCP', 'INP', 'CLS'].filter((k) => BAD_FIELD.has(fieldData?.[k]?.category));
  return { state: bad.length ? 'bad' : 'fast', bad };
}

const metricOf = {
  performance: (r) => r.scores?.performance,
  LCP: (r) => r.lab_data?.LCP_ms,
  CLS: (r) => r.lab_data?.CLS,
};

/** 1 系列（古い順の result 配列）の回帰を判定する（pure）。 */
export function judgeRegression(series) {
  const w = REGRESSION.window;
  const recent = series.slice(-w);
  const baseline = series.slice(Math.max(0, series.length - 2 * w), series.length - recent.length);
  if (recent.length < REGRESSION.minRecent || baseline.length < REGRESSION.minBaseline) {
    return { judgeable: false, reason: `母数不足（直近 ${recent.length}・前 ${baseline.length}）`, regressions: [] };
  }
  const med = (rows, k) => median(rows.map(metricOf[k]));
  const reg = [];
  const dp = med(baseline, 'performance') - med(recent, 'performance');
  if (dp >= REGRESSION.performanceDrop) reg.push({ metric: 'Performance', before: med(baseline, 'performance'), after: med(recent, 'performance') });
  const dl = med(recent, 'LCP') - med(baseline, 'LCP');
  if (dl >= REGRESSION.lcpRiseMs) reg.push({ metric: 'LCP', before: Math.round(med(baseline, 'LCP')), after: Math.round(med(recent, 'LCP')) });
  const dc = med(recent, 'CLS') - med(baseline, 'CLS');
  if (dc >= REGRESSION.clsRise) reg.push({ metric: 'CLS', before: med(baseline, 'CLS'), after: med(recent, 'CLS') });
  return { judgeable: true, reason: '', regressions: reg };
}

/**
 * pure。batches = [{ file, results }] を古い順で渡す。
 * @returns {{ items, counts, missing, judged, unjudgeable }}
 */
export function buildPsiReport({ batches, thresholds, expectedUrls = 0 }) {
  const series = new Map();
  const missing = [];
  for (const b of batches) {
    const byStrategy = new Map();
    for (const r of b.results ?? []) {
      const s = r.strategy ?? '?';
      byStrategy.set(s, (byStrategy.get(s) ?? 0) + (r.error ? 0 : 1));
      if (r.error) continue;
      const k = `${r.url}|${s}`;
      if (!series.has(k)) series.set(k, []);
      series.get(k).push(r);
    }
    if (expectedUrls > 0) for (const [s, n] of byStrategy) if (n < expectedUrls) missing.push({ file: b.file, strategy: s, measured: n, expected: expectedUrls });
  }
  const items = [];
  let unjudgeable = 0;
  for (const [k, rows] of series) {
    const latest = rows.at(-1);
    const [url, strategy] = k.split('|');
    const field = fieldVerdict(latest.field_data);
    const reg = judgeRegression(rows);
    if (!reg.judgeable) unjudgeable += 1;
    const labIssues = [];
    const lab = latest.lab_data ?? {};
    if (thresholds) {
      if (latest.scores?.performance != null && latest.scores.performance < thresholds.performance_score_min) labIssues.push(`Performance ${latest.scores.performance} < ${thresholds.performance_score_min}`);
      if (lab.LCP_ms != null && lab.LCP_ms > thresholds.LCP_ms_max) labIssues.push(`LCP ${Math.round(lab.LCP_ms)}ms > ${thresholds.LCP_ms_max}`);
      if (lab.CLS != null && lab.CLS > thresholds.CLS_max) labIssues.push(`CLS ${lab.CLS} > ${thresholds.CLS_max}`);
    }
    let severity = null;
    if (field.state === 'bad') severity = 'Critical';
    else if (labIssues.length || reg.regressions.length) severity = field.state === 'unknown' ? 'High' : 'Medium';
    if (!severity) continue;
    items.push({ url, strategy, severity, fieldState: field.state, fieldBad: field.bad, labIssues, regressions: reg.regressions, lcp: lcpPattern(latest.lcp_element) });
  }
  const counts = { Critical: 0, High: 0, Medium: 0 };
  for (const i of items) counts[i.severity] += 1;
  const order = { Critical: 0, High: 1, Medium: 2 };
  items.sort((a, b) => order[a.severity] - order[b.severity]);
  return { items, counts, missing, judged: series.size, unjudgeable };
}
