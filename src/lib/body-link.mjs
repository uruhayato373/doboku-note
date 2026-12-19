/**
 * 記事本文（.prose-blog）のサイト内リンクのクリック（body_link_click・DN-1476）。
 * data-cta の付いた面は AnalyticsProvider が別のイベントで数えるので、ここへは渡さない。
 */
export const BODY_LINK_CLICK_EVENT = 'body_link_click';

/**
 * 数えるリンクなら移動先のパスと置き場所を返す。本文の外・外部サイト・同じページ内の移動は null。
 * クエリとハッシュは送らない。
 * @param {HTMLAnchorElement} anchor
 * @param {{ origin: string, pathname: string }} location
 * @returns {{ path: string, placement: 'body-text' | 'body-card' } | null}
 */
export function bodyLinkOf(anchor, location) {
  if (!anchor.closest('.prose-blog') || anchor.origin !== location.origin) return null;
  const trim = (path) => path.replace(/\/+$/, '') || '/';
  const path = trim(anchor.pathname);
  if (path === trim(location.pathname)) return null;
  return { path, placement: anchor.closest('p, li, td, th, dd') ? 'body-text' : 'body-card' };
}
