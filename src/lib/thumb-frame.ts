import type { CardImage } from '@/lib/site-thumbnail';
import type { ThumbTile } from '@/lib/thumb-tile';

/**
 * その枠で画像の代わりに描く意味タイル。無ければ写真か OGP。client の部品からも使うので台帳は読まない（型だけ）。
 * 枠の型は thumbnail-band の BandFrame と同じ: small＝96px／list＝124〜204px／card＝上に画像の大きなカード（写真があれば写真を見せる）
 */
export function tileFor(image: CardImage, frame: 'small' | 'list' | 'card'): ThumbTile | undefined {
  if (!image.tile || (frame === 'card' && image.band) || (frame !== 'small' && image.tileSmallOnly)) return undefined;
  return image.tile;
}

/** リンクの data-thumb（計測の配置名。src/lib/nav-tracking.mjs） */
export const thumbKind = (image: CardImage, tile: unknown) => (tile ? 'tile' : image.band ? 'photo' : 'ogp');
