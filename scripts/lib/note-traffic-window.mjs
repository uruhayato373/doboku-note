/**
 * note-traffic-window.mjs — note の期間別の閲覧（note.traffic-period）を、同じ記事どうしで並べる（純関数・DN-1491）。
 * 期間が一致する取得だけを使う。違う期間の記録を足したり割ったりして作らない（1 日でも重なると二重に数える）。
 * 閲覧の null は note の画面の「-」。0 件と同じには扱わず、行の無い記事とも分ける。
 */
import { windowDays } from './sales-window.mjs';

const overlaps = (a, b) => a.startDate <= b.endDate && b.startDate <= a.endDate;

/** 窓どうしが同じ日を含む組。含む組は足し合わせず、前後の比較にも使わない */
export const overlappingPairs = (windows) => windows.flatMap((a, i) => windows.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => [a.label, b.label]));

/** 変更日を含む窓は、変更の前後が混ざる */
export const crossesChange = (w, day) => Boolean(day) && w.startDate <= day && day <= w.endDate;

/**
 * @param {{ windows: Array<{label: string, startDate: string, endDate: string}>, files: Array<any>, targets: Array<{id: string, title: string}>, changed?: string, today: string }} input
 */
export function trafficWindows({ windows, files, targets, changed, today }) {
  return windows.map((w) => {
    const base = { ...w, days: windowDays(w), mixed: crossesChange(w, changed) };
    const file = files.find((f) => f.period?.from === w.startDate && f.period?.to === w.endDate);
    if (!file) return { ...base, state: today <= w.endDate ? 'running' : 'missing', total: null, sources: [], articles: [] };
    const articles = targets.map((t) => {
      const rows = file.rows.filter((r) => r.title === t.title);
      // 題名を変えた記事・同じ題名の記事は、どちらの閲覧か決められない
      const state = rows.length === 1 ? (rows[0].pageViews == null ? 'blank' : 'ok') : rows.length ? 'ambiguous' : 'absent';
      return { id: t.id, state, pageViews: state === 'ok' ? rows[0].pageViews : null, impressions: state === 'ok' ? rows[0].impressions : null };
    });
    return { ...base, state: 'ok', fetchedAt: file.fetchedAt, total: file.summary.pageViews, sources: file.pie, articles };
  });
}
