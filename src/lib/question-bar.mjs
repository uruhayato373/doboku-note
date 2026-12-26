// 年度別過去問の上端のバー（QuestionStickyBar）を出すか、開いた一覧をどこまで伸ばすかの判定。
// 広告の枠に重ねない（AdSense の規約）ため、枠がバーの高さに近づく前に引っ込める。位置はすべて画面の上端からの px。

/** 画面の上端からバーまでの距離（top-2） */
export const BAR_TOP = 8;
/** 閉じたバーの高さの下限（min-h-11 と枠線） */
export const BAR_MIN_HEIGHT = 46;
/** バーの下に広告が来る前に引っ込める距離。開いた一覧の最小の高さも兼ねる */
export const AD_GUARD = 160;
/** 開いた一覧と、次の広告・画面の下端との間 */
const PANEL_GAP = 12;
const PANEL_MAX_RATIO = 0.7;

/**
 * @param {{ anchorBottom: number, endTop: number, barHeight?: number, viewportHeight: number, ads: readonly { top: number, bottom: number }[] }} input
 *   anchorBottom: 冒頭の番号一覧の下端。endTop: 最後の設問の解説が終わる位置。ads: バーと横に重なる、見えている広告
 * @returns {{ visible: boolean, panelMax: number }} panelMax: 開いた一覧の高さの上限
 */
export function questionBarState({ anchorBottom, endTop, barHeight = BAR_MIN_HEIGHT, viewportHeight, ads }) {
  const barBottom = BAR_TOP + Math.max(barHeight, BAR_MIN_HEIGHT);
  const inRange = anchorBottom < 0 && endTop > barBottom;
  const near = ads.some((ad) => ad.bottom > 0 && ad.top < barBottom + AD_GUARD);
  const nextAdTop = Math.min(viewportHeight, ...ads.filter((ad) => ad.top >= barBottom).map((ad) => ad.top));
  const panelMax = Math.max(0, Math.floor(Math.min(viewportHeight * PANEL_MAX_RATIO, nextAdTop - barBottom - PANEL_GAP)));
  return { visible: inRange && !near, panelMax };
}
