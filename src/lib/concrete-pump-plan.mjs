/**
 * 圧送距離の水平換算（/tools/concrete-pump-plan）。
 * 空欄・負数を 0 として足さない。1 つでも欠けたら合計と適否を出さない（明示の 0 は受け付ける）。
 */

import { toNonNegative } from './tool-input.mjs';

// 125A・水平換算係数（土木学会 コンクリートのポンプ施工指針）
export const VERTICAL_COEF_125A = 4; // m 換算 / m（垂直管）
export const BEND90_LENGTH_125A = 6; // m 換算 / か所（90°ベント管）
export const HOSE_LENGTH = 20; // m 換算 / 本（フレキシブルホース、長さ5〜8m）
export const HORIZONTAL_LIMIT_M = 100; // 水平圧送可能距離の目安

const scale = (value, coef) => {
  const n = toNonNegative(value);
  return n === null ? null : n * coef;
};

/** 返す値は m。欠けた入力の項目は null */
export function horizontalEquivalent({ horizDist, vertRise, bendCount, hoseCount }) {
  const parts = {
    horizontal: scale(horizDist, 1),
    vertical: scale(vertRise, VERTICAL_COEF_125A),
    bend: scale(bendCount, BEND90_LENGTH_125A),
    hose: scale(hoseCount, HOSE_LENGTH),
  };
  const values = Object.values(parts);
  const total = values.includes(null)
    ? null
    : Number(values.reduce((sum, v) => sum + v, 0).toFixed(6));
  return { parts, total, withinLimit: total === null ? null : total <= HORIZONTAL_LIMIT_M };
}
