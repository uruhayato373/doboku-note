import images from '../../content/site/pe-first-stage/_shared/pop-image.json';
import sharedImages from '../../content/site/_shared/pop-image.json';
import { getMagazine, type MagazineId } from './note-magazines';
import { classifyNoteProduct } from './note-product-classification';
import { materialAudience, materialIdentity } from './material-identity';
import { qualificationShortLabel } from './qualification-names';

interface ImageVariant {
  format: { width: number; height: number };
  output: { url: string };
}

// dev は /posts/ のローカル配信を使い、R2 公開前の差し替えも実寸で確認する。
function imageSrc({ output }: ImageVariant) {
  if (process.env.NODE_ENV !== 'development') return output.url;
  const url = new URL(output.url);
  return url.pathname + url.search;
}

/** 単品note記事はMDXの題名を保ち、明示した教材分類の画像と、対象の資格・部門の文字を共用する。 */
export function noteCtaFamilyImage(family: string) {
  const entry = (sharedImages.families as Record<string, { qualification: string; body: ImageVariant }>)[family];
  if (!entry?.body) return undefined;
  const variant = entry.body;
  return { src: imageSrc(variant), width: variant.format.width, height: variant.format.height,
    alt: `${qualificationShortLabel(entry.qualification)}の学習教材`, audience: materialAudience(entry.qualification) };
}

/** 教材一覧への導線は資格共通のタイル。商品名・収録内容を画像へ固定しない。 */
export function noteCtaQualificationTile(qualification: string) {
  const variant = (sharedImages.tiles as Record<string, ImageVariant>)[qualification];
  if (!variant) return undefined;
  return { src: imageSrc(variant), width: variant.format.width, height: variant.format.height,
    alt: `${qualificationShortLabel(qualification)}の学習教材` };
}

/**
 * 完成画像のある公開商品だけ、配置に合うR2画像を返す。
 * surface='lead' は記事冒頭・資格トップ・サイドバーの主商品の枠。試験日で切り替わる主商品の専用画像（pop-image.json の leads）があればそれを使う。
 * 本文用の画像は surface を渡さず、教材パック共通の画像のまま。
 */
export function noteCtaImage(id: string, format: 'body' | 'tile' = 'body', surface?: 'lead') {
  const product = getMagazine(id as MagazineId);
  if (!product) return undefined;
  const classification = classifyNoteProduct(id);
  if (!classification) return undefined;
  const families = sharedImages.families as Record<string, { body: ImageVariant; tile?: ImageVariant }>;
  const tiles = sharedImages.tiles as Record<string, ImageVariant>;
  const leadVariant = surface === 'lead'
    ? (images.leads as unknown as Record<string, { body: ImageVariant; tile: ImageVariant }>)[id]?.[format] : undefined;
  // 共通の口頭試験教材は売上を建設部門に計上するが、画像には部門名を出さない。
  const family = families[id === 'pe-oral-general-guide' ? 'pe-general-oral' : classification.family];
  const variant = leadVariant ? leadVariant
    : id === images.source ? images.variants[format]
    : format === 'tile' ? family?.tile ?? tiles[classification.qualification]
    : family?.body;
  if (!variant) return undefined;
  return {
    src: imageSrc(variant),
    width: variant.format.width,
    height: variant.format.height,
    alt: `${product.title}。${product.shortDescription || product.description} 教材の内容を見る（note）`,
    // 画像は資格共通のことがあるので、対象の資格・部門と教材の形を文字で添える（画像だけにある識別の情報を作らない）
    caption: {
      ...materialIdentity(id),
      title: product.title,
      description: product.shortDescription || product.description,
    },
  };
}
