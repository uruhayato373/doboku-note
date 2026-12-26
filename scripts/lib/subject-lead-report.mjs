/**
 * subject-lead-report.mjs — DN-1437（道路・土質の冒頭案内）の案ごとの集計と判定の純関数。入力は GA4 の event_label 別の行。
 * 目安: 4 週間以上・各案 30 クリック以上・閲覧 1,000 回当たりの同科目商品クリックが 1.2 倍以上・次問への移動の落ち込みが 10% 未満。
 * 広告収益は event_label から分けられないので、ここでは判定せず未確認として返す。
 */
import { SUBJECT_LEAD_ARMS, parseSubjectLeadLabel } from '../../src/lib/subject-lead-experiment.mjs';
import { splitBalance } from './note-body-verdict.mjs';

const FIELD = { subject_lead_view: 'views', subject_lead_product_click: 'productClicks', subject_lead_nav_click: 'navClicks' };

export function summarizeSubjectLead(rows) {
  const arms = new Map(SUBJECT_LEAD_ARMS.map((arm) => [arm, { arm, views: 0, productClicks: 0, navClicks: 0 }]));
  for (const r of rows ?? []) {
    const parsed = parseSubjectLeadLabel(r.label);
    const field = FIELD[r.eventName];
    if (parsed && field) arms.get(parsed.arm)[field] += r.eventCount;
  }
  return [...arms.values()].map((a) => ({ ...a, productPer1000: a.views ? (a.productClicks / a.views) * 1000 : null, navPer1000: a.views ? (a.navClicks / a.views) * 1000 : null }));
}

export function judgeSubjectLead(arms, days) {
  const [control, lead] = SUBJECT_LEAD_ARMS.map((arm) => arms.find((a) => a.arm === arm));
  const reasons = [];
  if (days < 28) reasons.push(`期間 ${days} 日が 28 日未満`);
  for (const a of [control, lead]) if (a.productClicks < 30) reasons.push(`${a.arm} の同科目商品のクリック ${a.productClicks} が 30 未満`);
  if (splitBalance(control.views, lead.views).suspicious) reasons.push('割当が半々から外れている');
  const ratio = control.productPer1000 ? lead.productPer1000 / control.productPer1000 : null;
  const navRatio = control.navPer1000 ? lead.navPer1000 / control.navPer1000 : null;
  if (!reasons.length && ratio + 1e-9 < 1.2) reasons.push('主要指標が 1.2 倍に届かない');
  if (!reasons.length && navRatio !== null && navRatio <= 0.9 + 1e-9) reasons.push('次問への移動が 10% 以上落ちた');
  return { verdict: reasons.length ? 'hold' : 'expand-after-revenue-check', ratio, navRatio, reasons, unverified: ['広告収益（ページ別の収益を案で分けられない。対象ページ全体の前後で確かめる）'] };
}
