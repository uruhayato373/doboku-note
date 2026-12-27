/**
 * 回遊リンク（data-cta="nav"）の配置名。表示（internal_nav_impression）とクリック（internal_nav_click）で同じ決め方にする。
 * 違うと同じ label × cta_placement で割れず、配置別のクリック率が出せない（DN-1551）。
 * 面の data-cta-placement が優先。無ければサムネイルのカードは thumb-photo / thumb-ogp / thumb-tile（意味タイル・2026-12-27）、文字の面は text。
 * @param {string | undefined} surfacePlacement 面（[data-cta="nav"]）の data-cta-placement
 * @param {string | undefined} thumb カード（リンク）の data-thumb
 */
export function navPlacement(surfacePlacement, thumb) {
  return surfacePlacement || (thumb ? `thumb-${thumb}` : "text");
}
