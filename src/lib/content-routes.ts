import docMetaIndex from '@/config/doc-meta-index.json';
import { classifyDoc, type DocGroupKey } from '@/lib/doc-classifier';
import { getCategoryArea, type PublicArea } from '@/lib/content-taxonomy';
import type { DocMeta } from '@/lib/docs';

type IndexedDoc = Omit<DocMeta, 'slug'> & { slug?: string };

export type PublicDocRoute = {
  area: PublicArea;
  category: string;
  group: string | null;
  localSlug: string;
  path: string;
};

const GROUP_SEGMENT: Record<DocGroupKey, string> = {
  guide: 'guide',
  pillar: 'pillar',
  textbook: 'textbook',
  pastExam: 'past-exams',
  keyword: 'keywords',
  primary: 'primary',
  secondary: 'secondary',
  career: 'career',
};

const SEGMENT_GROUP = new Map(Object.entries(GROUP_SEGMENT).map(([group, segment]) => [segment, group]));
const docs = (docMetaIndex as { docs: Record<string, IndexedDoc> }).docs;

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function routeGroup(meta: DocMeta): DocGroupKey {
  // pe-first-stage entries without an explicit frontmatter group predate the
  // field and would be classified as keywords by the generic fallback, even
  // though their public intent is unambiguously primary exams. Docs that do
  // declare a group (e.g. the guide articles) follow the classifier.
  if (meta.category === 'pe-first-stage' && !meta.group) return 'primary';
  return classifyDoc(meta);
}

function localSlugFor(meta: DocMeta, group: DocGroupKey): string {
  const category = meta.category || '';
  let local = category ? stripPrefix(meta.slug, `${category}-`) : meta.slug;
  const removable = group === 'pastExam' ? [] : [GROUP_SEGMENT[group], group];
  for (const prefix of removable) {
    local = stripPrefix(local, `${prefix}-`);
  }
  return local || meta.slug;
}

function getPublicDocRoute(meta: DocMeta): PublicDocRoute {
  const category = meta.category || 'uncategorized';
  // 領域はカテゴリ名ではなく categories.json の `area` で決まる（語彙: content-taxonomy.md §1）。
  // practice は group セグメントを持たない。standards の guides ルートは未実装（reference-materials は visible:false）。
  const area = getCategoryArea(category);
  if (area === 'practice') {
    const localSlug = stripPrefix(meta.slug, `${category}-`);
    return { area, category, group: null, localSlug, path: `/practice/${localSlug}` };
  }
  if (area === 'laws') {
    // 法令ページ（DN-0731）。/laws/<参考文献の id>。記事型のセグメントは持たない
    const localSlug = stripPrefix(meta.slug, `${category}-`);
    return { area, category, group: null, localSlug, path: `/laws/${localSlug}` };
  }
  if (area === 'standards') {
    const localSlug = stripPrefix(meta.slug, `${category}-`);
    return { area, category, group: 'guides', localSlug, path: `/standards/guides/${localSlug}` };
  }

  const group = routeGroup(meta);
  const groupSegment = GROUP_SEGMENT[group];
  const localSlug = localSlugFor(meta, group);
  return {
    area: 'exam',
    category,
    group: groupSegment,
    localSlug,
    path: `/exam/${category}/${groupSegment}/${localSlug}`,
  };
}

function getPublicDocRouteBySlug(slug: string): PublicDocRoute | null {
  const meta = docs[slug];
  return meta ? getPublicDocRoute({ slug, ...meta } as DocMeta) : null;
}

export function getPublicDocPath(slug: string): string {
  return getPublicDocRouteBySlug(slug)?.path ?? `/docs/${slug}`;
}

/** 記事の公開領域（exam / practice / standards / laws）。索引に無い slug は null */
export function getPublicDocRouteArea(slug: string): PublicArea | null {
  return getPublicDocRouteBySlug(slug)?.area ?? null;
}

export function getAllPublicDocRoutes(): Array<PublicDocRoute & { legacySlug: string }> {
  return Object.entries(docs)
    .map(([legacySlug, meta]) => ({ legacySlug, ...getPublicDocRoute({ slug: legacySlug, ...meta } as DocMeta) }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

let byPath: Map<string, string> | null = null;

/** 公開 URL（/practice/… など）から記事の slug と category を引く。記事でない URL（/tools・/topics など）は null */
export function findDocByPublicPath(path: string): { slug: string; category: string } | null {
  byPath ??= new Map(getAllPublicDocRoutes().map((route) => [route.path, route.legacySlug]));
  const slug = byPath.get(path.replace(/[?#].*$/, '').replace(/\/$/, ''));
  const category = slug ? (docs[slug]?.category as string | undefined) : undefined;
  return slug && category ? { slug, category } : null;
}

// 公開ルート → 旧 slug。索引の並びで最初の記事を採る（重複しても従来の線形探索と同じ結果）
let byRouteKey: Map<string, string> | null = null;
function routeKey(area: PublicArea, category: string, group: string | null, localSlug: string): string {
  return [area, category, group ?? '', localSlug].join('\0');
}

export function findLegacySlugForPublicRoute(
  area: PublicArea,
  category: string,
  group: string | null,
  localSlug: string,
): string | null {
  if (!byRouteKey) {
    byRouteKey = new Map();
    for (const [legacySlug, indexed] of Object.entries(docs)) {
      const route = getPublicDocRoute({ slug: legacySlug, ...indexed } as DocMeta);
      const key = routeKey(route.area, route.category, route.group, route.localSlug);
      if (!byRouteKey.has(key)) byRouteKey.set(key, legacySlug);
    }
  }
  return byRouteKey.get(routeKey(area, category, group, localSlug)) ?? null;
}

export function isKnownPublicGroup(segment: string): boolean {
  return SEGMENT_GROUP.has(segment);
}

/** Replace legacy doc URLs in rendered MDX without rewriting 1,100+ source files. */
export function rewriteLegacyDocUrls(content: string): string {
  return content.replace(
    /(?:(https:\/\/doboku-note\.com))?\/docs\/([a-z0-9][a-z0-9-]*)/gi,
    (full, origin: string | undefined, slug: string) => {
      const route = getPublicDocRouteBySlug(slug);
      if (!route) return full;
      return `${origin ?? ''}${route.path}`;
    },
  );
}
