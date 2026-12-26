/**
 * ガス圧接部の検査の判定（/tools/rebar-splice-check）。
 * 基準値はここで 1 度だけ計算し、画面の表示と判定が同じ値を使う。
 */

import { toNonNegative } from './tool-input.mjs';

export const MANUAL_GAS_WELD_MAX_DIFF_MM = 7; // 手動ガス圧接：径差7mm超は不可（D41-D51の組合せを除く）

// JIS Z 3120 ガス圧接部の判定基準。ratio は鉄筋径 d に掛ける値。
// 径が異なるときの d は細い方の鉄筋径（国交省 土木工事施工管理基準「5 ガス圧接」）
export const GAS_WELD_CRITERIA = [
  { key: 'bulgeDiameter', label: 'ふくらみの直径', ratio: 1.4, bound: 'min' },
  { key: 'bulgeLength', label: 'ふくらみの長さ', ratio: 1.1, bound: 'min' },
  { key: 'offset', label: '圧接面のずれ', ratio: 1 / 4, bound: 'max' },
  { key: 'eccentricity', label: '中心軸の偏心量', ratio: 1 / 5, bound: 'max' },
  { key: 'bendAngle', label: '圧接部の折れ曲がり', degrees: 2, bound: 'max' },
  { key: 'oneSideBulge', label: '片ふくらみ', ratio: 1 / 5, bound: 'max' },
];

function toDiameter(value) {
  const n = toNonNegative(value);
  return n !== null && n > 0 ? n : null;
}

/** 浮動小数の誤差を落とす（22×1.1 = 24.200000000000003 → 24.2） */
const exact = (n) => Number(n.toFixed(6));

/** 4.75 は 4.8 に丸めず 4.75 のまま出す */
function formatLimit(n) {
  return Number.isInteger(exact(n * 10)) ? n.toFixed(1) : String(n);
}

/**
 * @param {{ diameter: string, otherDiameter: string, measured: Record<string, string> }} input
 * verdict: rejected＝径差で手動ガス圧接が認められない / incomplete＝未判定 / pass / fail
 */
export function judgeGasWeld({ diameter, otherDiameter, measured }) {
  const d = toDiameter(diameter);
  const other = toDiameter(otherDiameter);
  const isD41D51 = (d === 41 && other === 51) || (d === 51 && other === 41);
  const diffRejected =
    d !== null && other !== null && !isD41D51 && Math.abs(d - other) > MANUAL_GAS_WELD_MAX_DIFF_MM;

  const base = d === null || other === null ? d : Math.min(d, other);
  const rows = GAS_WELD_CRITERIA.map(({ key, label, ratio, degrees, bound }) => {
    const word = bound === 'min' ? '以上' : '以下';
    const limit = degrees ?? (base === null ? null : exact(base * ratio));
    const value = toNonNegative(measured[key]);
    let criterion = '—';
    if (degrees !== undefined) criterion = `${degrees}度 ${word}`;
    else if (limit !== null) criterion = `${formatLimit(limit)} mm ${word}`;
    const pass =
      d === null || value === null ? null : bound === 'min' ? value >= limit : value <= limit;
    return { key, label, limit, criterion, pass };
  });

  let verdict;
  if (diffRejected) verdict = 'rejected';
  else if (d === null || other === null || rows.some((r) => r.pass === null)) verdict = 'incomplete';
  else verdict = rows.every((r) => r.pass) ? 'pass' : 'fail';

  return { rows, diffRejected, verdict };
}
