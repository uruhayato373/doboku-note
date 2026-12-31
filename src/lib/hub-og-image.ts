import settings from '../../config/ogp/settings.json';
import { getSiteAssetR2Url } from '@/lib/r2-image-loader';

const HUBS: ReadonlyArray<{ readonly id: string; readonly path: string }> = settings.hubs.pages;

const urlOf = (id: string) => getSiteAssetR2Url(`hubs/${id}/ogp.png`);

/** ページ個別の og:image を持たないページの既定画像（絶対 URL） */
export const DEFAULT_OG_IMAGE = urlOf('default');

/**
 * 入口ページの og:image。資格・領域の入口は専用の画像、領域の下の一覧（/standards/chubu など）は領域の画像、ほかは既定。
 * 画像は build-standards-ogp.mjs が config/ogp/settings.json の hubs から作り、R2 の posts/hubs/<id>/ogp.png へ置く。
 */
export function hubOgImage(path: string): string {
  const hub = HUBS.find((h) => h.path === path) ?? HUBS.find((h) => h.path !== '' && h.path !== '/exam' && path.startsWith(`${h.path}/`));
  return hub ? urlOf(hub.id) : DEFAULT_OG_IMAGE;
}
