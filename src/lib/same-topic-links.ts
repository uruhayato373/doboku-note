import linksJson from '@/config/same-topic-links.json';
import { getPublicDocPath } from '@/lib/content-routes';
import type { SameTopicOptions, SameTopicLink } from '@/lib/rehype-same-topic';

type Entry = Record<string, string[]>;
const PAGES = (linksJson as { pages: Record<string, { q?: Entry; s?: Entry }> }).pages;

const resolve = (entry: Entry = {}): Record<string, SameTopicLink> => Object.fromEntries(
  Object.entries(entry).map(([anchor, [slug, target, label]]) => [anchor, [`${getPublicDocPath(slug!)}#${target}`, label!] as const]),
);

/** そのページに差し込む同じ論点へのリンク（rehype-same-topic.ts の引数） */
export function sameTopicLinks(slug: string): SameTopicOptions {
  const page = PAGES[slug];
  return page ? { q: resolve(page.q), s: resolve(page.s) } : {};
}
