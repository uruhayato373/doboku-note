/**
 * 手元・プレビューの配信（npm run dev・npm run serve・E2E・pages.dev）の判定。計測（GA4）と広告（AdSense）が共用する。
 * 本番のドメインと知らないホストは false（計測・広告を止めない側に倒す）。
 * GoogleAnalytics のインラインスクリプトにも埋めるので、正規表現で持つ。
 */
export const PREVIEW_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\]|.+\.localhost|.+\.pages\.dev)$/;

/** @param {string} hostname */
export const isPreviewHost = (hostname) => PREVIEW_HOST.test(hostname);
