import config from '../../config/site-thumbnails.json';
import tokens from '../../scripts/assets/design-tokens/note-cover-tokens.json';
import categories from '@/config/categories.json';
import { thumbTileOf, type ThumbTile, type TileDoc } from '@/lib/thumb-tile';
import { getOgpDisplayUrl, getPostAssetDisplayUrl, getSiteAssetR2Url } from '@/lib/r2-image-loader';

interface SiteThumbnail {
  readonly src: string;
  /** 下帯の文字。サイトのフォントで重ねるので、タイトルを直しても画像の作り直しが要らない */
  readonly text: string;
  /** 狭い枠（外枠 124px）で帯に出す短い名前（台帳の short）。無ければ狭い枠では帯を省く */
  readonly short?: string | undefined;
  readonly color: string;
}

type ThumbnailDoc = TileDoc;

interface PageThumbnail { readonly text: string; readonly short?: string; readonly version?: string }

const pages: Record<string, Record<string, PageThumbnail> | undefined> = config.pages;

const examTokens = Object.values(tokens.exams as Record<string, unknown>).map((exam) => exam as { qualification?: string; base?: string });
const commonColor = (tokens.exams as Record<string, { base?: string }>).common?.base;

/**
 * 帯の色。カテゴリの資格（categories.json の qualification、無ければ slug）の色。資格の色を持たないカテゴリ
 * （土木実務・法令・建築など）は共通の色。以前は一致しないと null を返し、写真があっても OGP の縮小に落ちていた（2026-11-13）
 */
const bandColor = (category: string) => {
  const qualification = (categories as Array<{ slug: string; qualification?: string }>).find((c) => c.slug === category)?.qualification ?? category;
  return examTokens.find((exam) => exam.qualification === qualification)?.base ?? commonColor;
};

/** ページ別のサムネイルを返す。絵がまだ無いページは null で、呼び出し側は OGP の縮小へ戻す */
function getSiteThumbnail(doc: ThumbnailDoc): SiteThumbnail | null {
  const category = doc.category;
  if (!category) return null;
  const key = doc.slug.startsWith(`${category}-`) ? doc.slug.slice(category.length + 1) : doc.slug;
  const page = pages[category]?.[key];
  const color = bandColor(category);
  if (!page?.version || !color) return null;
  return { src: `${getPostAssetDisplayUrl(`${category}/${key}/${config.imageFile}`)}?v=${page.version}`, text: page.text, ...(page.short ? { short: page.short } : {}), color };
}

/** 記事の写真（文字の無い 1200×630）の公開 URL。写真が無ければ null。検索向けの構造化データが使う */
export function getSitePhotoUrl(category: string | undefined, slug: string): string | null {
  if (!category) return null;
  const key = slug.startsWith(`${category}-`) ? slug.slice(category.length + 1) : slug;
  return pages[category]?.[key]?.version ? getSiteAssetR2Url(`${category}/${key}/${config.photoFile}`) : null;
}

/**
 * カードに出す画像。記事の意味から描くタイル（年度・比較・合格率・段階・用語の節など）→ 写真（帯つき）→ OGP の縮小、の順。
 * client へ渡すときはこの形で渡す（台帳を client に読ませない）
 */
export interface CardImage {
  readonly src: string;
  readonly band: SiteThumbnail | null;
  /** 写真が読めなかったときの代わり（記事の OGP）。写真でないカードは src と同じなので持たない */
  readonly fallback?: string | undefined;
  /** 意味タイル。小型（96px）と一覧（124〜204px）の枠で画像の代わりに描く。上に画像を置く大きなカードは写真があれば写真 */
  readonly tile?: ThumbTile;
  /** 小型の枠だけでタイルを使う（法令。一覧の枠は対象分野の写真と名前の帯が読める） */
  readonly tileSmallOnly?: true;
}

export function getCardImage(doc: ThumbnailDoc): CardImage {
  const band = getSiteThumbnail(doc);
  const ogp = getOgpDisplayUrl(doc.slug);
  const tile = thumbTileOf(doc, bandColor(doc.category ?? '') ?? commonColor ?? '#475569');
  // 写真のある実務の記事は、工程や場所が分かる写真を優先する（タイルは写真の無い記事の代わり）
  const useTile = tile && !(band && doc.category === 'civil-practice');
  return {
    ...(band ? { src: band.src, band, fallback: ogp } : { src: ogp, band: null }),
    ...(useTile ? { tile } : {}),
    ...(useTile && band && tile.kind === 'law' ? { tileSmallOnly: true as const } : {}),
  };
}
