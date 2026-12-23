/**
 * search-review-section.mjs — レビューの節「Google検索の順位と流入」の唯一の書き方と、その節が埋まっているかの検査（純関数）。
 * 日次の判定（search-monitor.mjs）をそのまま載せる。週次の下書き・月次・完了検査・管理画面が同じ判定 ID（search-確定日）で突き合わせる。
 */
import { addDays } from './gsc-date-range.mjs';
import { describeComparison, evaluateEnd, ga4Week, NOTICE_LABELS, replayIncidents, scopeLabel, windowStats, compare } from './search-monitor.mjs';

export const SEARCH_SECTION = 'Google検索の順位と流入';
export const MONTHLY_SEARCH_SECTION = '検索の順位と流入の推移';
/** 案件にならない注意のうち、行き先を 1 行書くもの（端末・入口の内訳は載せるだけ） */
const ROUTED_NOTICES = new Set(['site', 'regular', 'flash-concentrated', 'traffic-half', 'position-only']);
const NOTICE_ROUTE = /^- 注意の行き先[:：][ \t]*\S/m;
/** 前のレビューの確定日はおよそ 7 日前。発表の遅れで空かないよう 2 日重ねる */
const SINCE_LAST_REVIEW = 9;

const num = (v, d = 2) => (v === null || v === undefined ? '—' : v.toFixed(d));
const int = (v) => (v === null || v === undefined ? '—' : v.toLocaleString('ja-JP'));
const sign = (v, d, unit = '') => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}${unit}`);

export const incidentsInReview = (incidents, end) => incidents.filter((i) => i.status === 'open' || i.resolvedEnd > addDays(end, -SINCE_LAST_REVIEW));

/** 実験がそのページを対象に挙げているか（前方一致の別ページを拾わない） */
const mentionsPage = (experiment, page) => JSON.stringify(experiment).split(page).slice(1).some((rest) => !/^[a-z0-9/-]/.test(rest));

function comparisonRow(label, c) {
  if (!c.comparable) return `| ${label} | 判定できない（欠け ${c.missing.length} 日） | — | — |`;
  return `| ${label} | ${num(c.prev.position)}→${num(c.cur.position)}（${sign(c.positionDelta, 2)}） | ${int(c.prev.clicks)}→${int(c.cur.clicks)}（${sign(c.clicksPct, 1, '%')}） | ${int(c.prev.impressions)}→${int(c.cur.impressions)}（${sign(c.impressionsPct, 1, '%')}） |`;
}

function incidentLines(i, end) {
  const d = i.decision;
  const head = i.status === 'open' ? '継続中' : `${i.resolvedEnd} に${i.status === 'recovered' ? '復旧' : '解除'}（${i.resolution}）`;
  const out = [
    `- 案件 ${i.id}（${i.openedEnd} に発生・${head}）`,
    `  - 実測: 発生前に固定した週と比べ ${describeComparison(i.latest)}。最も悪いとき 順位 ${sign(i.worst.positionDelta, 2)}・クリック ${sign(i.worst.clicksPct, 1, '%')}`,
  ];
  if (d) {
    out.push(`  - 仮説: ${d.hypothesis ?? 'なし'} / 未確認: ${d.unknown ?? 'なし'}`);
    out.push(`  - 担当 ${d.owner}・次の行動 ${d.action}・再判定 ${d.nextCheckDate}・${d.backlog ?? `理由: ${d.reason}`}`);
  }
  if (i.status === 'open' && !decided(i, end)) out.push(`  - 未記入: 担当・次の行動・再判定日（npm run record-search-decision -- --incident ${i.id} …）`);
  return out;
}

/** 開いている案件に、この回の裁定（担当・次の行動・未来の再判定日）があるか */
export function decided(incident, end) {
  const d = incident.decision;
  return Boolean(d && d.decidedForEnd > addDays(end, -7) && d.nextCheckDate > end);
}

/**
 * 週次の節（見出しから）。
 * - week: レビューを実施する週 / noteSales: 事業レビューの窓の確定販売 { value, period } / experiments: 実験台帳の配列
 */
export function renderSearchReviewSection(judged, { week, ga4, noteSales = null, experiments = [], changesOf = () => null, labelOf = scopeLabel }) {
  const e = judged.evaluation;
  const out = [`## ${SEARCH_SECTION}`, ''];
  if (!judged.end) return [...out, '- 判定できない: 日別の履歴が無い（npm run fetch-search-daily）', ''];
  const gscTo = judged.end;
  out.push(`判定 ${judged.id}（レビューの週 ${week}・計測の週 ${addDays(gscTo, -6)}〜${gscTo} 対 ${addDays(gscTo, -13)}〜${addDays(gscTo, -7)}）。全地域・Web・確定値・太平洋時間。国内だけの「自然検索」「Google クリック」とは母集団が違うので引き算しない。`, '');
  for (const i of judged.data.issues) out.push(`- データの異常 [${i.source}] ${i.detail}`);
  if (judged.data.issues.length) out.push('');
  out.push('| 母集団 | 順位（正が悪化） | クリック | 表示 |', '|---|---|---|---|');
  out.push(comparisonRow('サイト全体', e.all), comparisonRow('速報以外', e.regular), comparisonRow('PC', e.devices.desktop), comparisonRow('スマホ', e.devices.mobile));
  out.push('', e.baseline ? `速報以外の直前 28 日は週あたり ${Math.round(e.baseline.weeklyClicks)} クリック・${int(Math.round(e.baseline.weeklyImpressions))} 表示・${num(e.baseline.position)} 位。` : '速報以外の直前 28 日は欠けがあり比較できない。', '');

  const cur = ga4Week(ga4, gscTo);
  const prev = ga4Week(ga4, addDays(gscTo, -7));
  out.push('| 検索元（GA4・全地域・日本時間） | 訪問 | 解答表示 | サイト内の移動 | note 案内 |', '|---|--:|--:|--:|--:|');
  for (const [key, label] of [['google', 'Google'], ['bing', 'Bing'], ['yahoo', 'Yahoo!']]) {
    const c = cur?.organic[key];
    const p = prev?.organic[key];
    const cell = (k) => (c ? `${p ? int(p[k]) : '—'}→${int(c[k])}` : '未取得');
    out.push(`| ${label} | ${cell('sessions')} | ${cell('answerReveals')} | ${cell('nextNav')} | ${cell('noteClicks')} |`);
  }
  out.push('', `note 案内のクリックは全部の流入で ${int(prev?.events.note_cta_click)}→${int(cur?.events.note_cta_click)}。note の販売 ${noteSales?.value == null ? '未取得' : `${int(noteSales.value)} 件`}${noteSales?.period ? `（${noteSales.period}・全経路）` : ''}は検索からの注文とは読まない。`, '');

  const notices = e.notices;
  out.push(notices.length ? `注意 ${notices.length} 件:` : '注意 0 件。');
  for (const n of notices) out.push(`- ${NOTICE_LABELS[n.kind]}［${labelOf(n.scope)}］ ${describeComparison(n.comparison)}`);
  if (needsNoticeRoute(judged)) out.push('- 注意の行き先: ');
  out.push('');

  if (judged.pairs) {
    const p = judged.pairs;
    out.push(`同じ検索語・同じ URL ${p.common} 組（速報以外）の順位差は、前の週の重みで ${sign(p.prevWeightedDelta, 2)}・直近の週の重みで ${sign(p.curWeightedDelta, 2)}。明細の表示の ${num((p.prevCoverage ?? 0) * 100, 0)}%→${num((p.curCoverage ?? 0) * 100, 0)}% だけの比較。10 位以内から出た ${p.leftTop10}・入った ${p.enteredTop10}・消えた ${p.lost}・現れた ${p.added}。`, '');
    const pages = [...p.worstPages.map((x) => ({ page: x.page, text: `順位 ${sign(x.positionDelta, 2)}（${x.pairs} 組・前の週 ${x.impressions} 表示）` })), ...p.ctrDrops.map((x) => ({ page: x.page, text: `クリック率だけ低下 ${num(x.prevCtr, 1)}%→${num(x.curCtr, 1)}%（${num(x.position, 1)} 位・${x.impressions} 表示）` }))];
    if (pages.length) out.push('下がった通常のページ（組で比べられた範囲の上位 10）:');
    for (const x of pages) {
      const exp = experiments.filter((q) => ['running', 'measuring'].includes(q.status) && mentionsPage(q, x.page)).map((q) => q.id);
      const change = changesOf(x.page);
      out.push(`- ${x.page} ${x.text}・実験 ${exp.join('・') || 'なし'}・直近の変更 ${change ?? '不明'}`);
    }
    if (pages.length) out.push('');
  } else out.push('同じ検索語・同じ URL の比較はこの確定日では未取得。', '');

  for (const s of judged.stopped) out.push(`- 計測の止まりの疑い: ${s.label}（${s.name}）が ${s.end} まで連続で 0`);
  const incidents = incidentsInReview(judged.incidents, gscTo);
  out.push(incidents.length ? `案件 ${incidents.length} 件（前のレビューから動いたものを含む）:` : '案件 0 件。');
  for (const i of incidents) out.push(...incidentLines(i, gscTo));
  out.push('');
  return out;
}

/** 案件が開いていないのに全体・速報以外の注意があるとき、行き先を 1 行書く */
const needsNoticeRoute = (j) => !j.incidents.some((i) => i.status === 'open') && j.evaluation.notices.some((n) => ROUTED_NOTICES.has(n.kind));

/**
 * 週次レポートの節の検査。足りないものの一覧を返す（空なら完了）。
 * 判定は、節に書いた確定日の時点を履歴から作り直して照合する（いまの件数で過去の回を落とさない）。
 */
export function searchSectionGaps(report, { gsc, decisions, config, windowEnd, reviewEnd }) {
  const text = String(report ?? '').split(/^(?=## )/m).find((s) => s.startsWith(`## ${SEARCH_SECTION}`));
  if (!text) return [`レポートの「## ${SEARCH_SECTION}」節`];
  const end = /判定 search-(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
  if (!end) return ['検索の判定 ID（判定 search-確定日）'];
  if (end < windowEnd || end > reviewEnd) return [`検索の判定の対象の週（${end} は ${windowEnd}〜${reviewEnd} の外）`];
  if (!gsc || !config) return ['検索の日別の履歴か設定を読めない'];
  const evaluation = evaluateEnd(gsc, end, config);
  if (!evaluation.comparable) return [`検索の判定が不成立（${end} までの 14 日に欠け ${evaluation.missing.join('・')}）。取り直してから書く`];
  const incidents = replayIncidents(gsc, config, { until: end, decisions: (decisions?.decisions ?? []).filter((d) => d.decidedForEnd <= end) });
  const out = [];
  for (const i of incidentsInReview(incidents, end)) {
    if (!text.includes(i.id)) out.push(`検索の案件 ${i.id} の記載`);
    if (i.status === 'open' && !decided(i, end)) out.push(`検索の案件 ${i.id} の担当・次の行動・再判定日（npm run record-search-decision）`);
  }
  if (needsNoticeRoute({ evaluation, incidents }) && !NOTICE_ROUTE.test(text)) out.push('検索の「注意の行き先」（DN・定常・実験・理由のどれか）');
  return out;
}

/** 月次: 28 日対前 28 日。判定の条件は変えず、傾向だけを並べる */
export function monthlySearch(history, end, n = 28) {
  const at = (scope) => compare(windowStats(history, scope, end, n), windowStats(history, scope, addDays(end, -n), n));
  const names = [...new Set((history?.days ?? []).filter((d) => d.date > addDays(end, -2 * n) && d.date <= end).flatMap((d) => Object.keys(d.segments)))].sort();
  return { end, all: at('all'), regular: at('regular'), flash: at('flash'), desktop: at('device:desktop'), mobile: at('device:mobile'), pastExam: at('past-exam'), segments: names.map((s) => [`segment:${s}`, at(`segment:${s}`)]) };
}

export function renderMonthlySearch(judged, history, labelOf = scopeLabel) {
  const m = monthlySearch(history, judged.end);
  const out = [`## ${MONTHLY_SEARCH_SECTION}`, '', `判定 ${judged.id}（${addDays(m.end, -27)}〜${m.end} 対 ${addDays(m.end, -55)}〜${addDays(m.end, -28)}・全地域・確定値）`, '', '| 母集団 | 順位（正が悪化） | クリック | 表示 |', '|---|---|---|---|'];
  for (const [label, c] of [['サイト全体', m.all], ['速報以外', m.regular], ['速報', m.flash], ['PC', m.desktop], ['スマホ', m.mobile], ['過去問', m.pastExam]]) out.push(comparisonRow(label, c));
  for (const [s, c] of m.segments) out.push(comparisonRow(labelOf(s), c));
  const recent = judged.incidents.filter((i) => i.status === 'open' || i.resolvedEnd > addDays(m.end, -28));
  out.push('', `28 日の案件: 発生 ${recent.filter((i) => i.openedEnd > addDays(m.end, -28)).length}・継続 ${recent.filter((i) => i.status === 'open').length}・復旧と解除 ${recent.filter((i) => i.status !== 'open').length}`);
  for (const i of recent) out.push(...incidentLines(i, m.end));
  out.push('', '- 未検証の課題: ', '- 次月の配分: ', '');
  return out.join('\n');
}
