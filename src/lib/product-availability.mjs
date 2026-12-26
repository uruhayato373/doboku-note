// 販売先の案内の状態（O4）。販売中でなければ案内のリンクを出さず、無料の解説へ戻す。
// 状態は商品の正本（config/products.json）の値だけで決める。販売ページの取得の失敗やログインの要求は「販売停止」にしない（ここでは取得しない）。
export const PRODUCT_STATES = ['available', 'full', 'paused', 'ended', 'unknown'];

export const PRODUCT_STATE_MESSAGES = {
  available: '',
  full: '受付の枠が埋まっています。',
  paused: '現在は受付を一時停止しています。',
  ended: 'この教材・サービスの案内は終了しました。',
  unknown: '販売の状態を確認できないため、案内を控えています。',
};

/** @param {{ channel?: string, catalog?: Record<string, unknown> } | undefined} product 商品台帳の 1 行 */
export function productStateOf(product) {
  const c = product?.catalog;
  if (!c) return 'unknown';
  if (product.channel === 'coconala') {
    if (c.status === 'listed' && c.serviceUrl) return 'available';
    if (c.status === 'full') return 'full';
    if (c.status === 'paused') return c.pauseReason === 'retired' ? 'ended' : c.pauseReason === 'absence' ? 'paused' : 'unknown';
    return 'unknown';
  }
  if (product.channel !== 'note') return 'unknown';
  if (c.retiredAt || c.shelvedAt) return 'ended';
  return c.published && c.noteUrl ? 'available' : 'unknown';
}
