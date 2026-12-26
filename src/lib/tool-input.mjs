/** 現場ツールの数値入力。空欄・数値でない値・負数は null（0 として扱わない） */
export function toNonNegative(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
