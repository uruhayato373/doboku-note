import type { Metadata } from 'next';
import { DEFAULT_OG_IMAGE } from '@/lib/metadata';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';

/** 無料ツールのページの metadata（canonical・OGP は共通画像・Twitter）。title に "doboku-note" を重ねない（template が付ける） */
export function toolMetadata({ path, title, description }: { readonly path: string; readonly title: string; readonly description: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${SITE_ORIGIN}${path}`,
      siteName: 'doboku-note',
      images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: `${title} — doboku-note` }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [DEFAULT_OG_IMAGE] },
  };
}
