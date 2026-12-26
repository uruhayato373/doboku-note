import categoriesData from '@/config/categories.json';
import { getAreaHubPath, getCategoryArea, type PublicArea } from '@/lib/content-taxonomy';
import { examHubPath } from '@/lib/route-paths';

export type CategoryDef = {
  slug: string;
  // 資格カテゴリの label は qualification-registry.json の正式名を npm run sync-qualification-names が書く（手で書かない）。
  // slug が registry の id と違うときは qualification で registry の資格 id か group id を指す
  label: string;
  qualification?: string;
  // ページの <title>。資格名と違う検索語に合わせるときだけ（未指定は label）
  seoTitle?: string;
  subtitle: string;
  // SEO description（50〜160 文字）。未指定時は subtitle にフォールバック。
  // UI の <p> は subtitle、HTML <meta name="description"> は description を使う。
  description?: string;
  // civil / pe = 資格カテゴリ（トップの資格カードに出る）
  // reference = 公的資料の要点抜粋、general = 資格に紐づかない実務コンテンツ。
  // どちらも資格カードの対象外（check-home-exam-coverage が除外する）
  variant: 'civil' | 'pe' | 'reference' | 'general';
  // 公開領域（exam→/exam/{slug}/{group}/… / practice→/practice/… / standards）。語彙は content-taxonomy.md §1
  area: PublicArea;
  // このカテゴリで許可する記事型（frontmatter group）。順序＝表示順。check-content-taxonomy が強制
  groups: string[];
  order: number;
  // false のカテゴリはナビ・一覧から非表示（カテゴリページ自体は生きている）
  visible?: boolean;
  // カテゴリページの表示の決まり（DN-0793）。資格を足すときはここに書き、コードに資格ごとの分岐を足さない
  layout?: CategoryLayout;
};

/** カテゴリページのビュー（src/components/category/CategoryViews.tsx）。無ければ記事型ごとの一覧をそのまま並べる */
type CategoryView = 'civil-1' | 'civil-2' | 'pe-first-stage' | 'pe-comprehensive' | 'pe-construction' | 'concrete' | 'practice';
/** 記事型の中の並べ替えの規則（src/lib/category-groups.ts）。無ければファイル順 */
type CategorySort = 'civil' | 'concrete' | 'pe-first-stage' | 'pe-comprehensive';
export type CategoryLayout = {
  view?: CategoryView;
  sort?: CategorySort;
  // OGP の外枠の色（scripts/assets/design-tokens/note-cover-tokens.json の exams のキー）
  ogpExamKey?: string;
  // 記事型（DocGroupKey）ごとの見出しと説明。無い記事型はキー名・空の説明
  groupLabels?: Record<string, string>;
  groupDescriptions?: Record<string, string>;
  // 「学習を始める」のジャンプ（#sec-<記事型>）
  jumps?: { href: string; label: string; goal: string }[];
};

const categories = categoriesData as CategoryDef[];

export function getAllCategories(): CategoryDef[] {
  return [...categories].sort((a, b) => a.order - b.order);
}

/** ナビと検索に出すカテゴリ（非表示を除く・並び順）。ヘッダー・フッター・検索が同じ一覧を使う */
export function getVisibleCategories(): CategoryDef[] {
  return getAllCategories().filter((c) => c.visible !== false);
}

/** /exam/{slug} に出す資格カテゴリ（area が exam・並び順）。/exam の静的パスとページの可否が使う */
export function getExamCategories(): CategoryDef[] {
  return getAllCategories().filter((c) => c.area === 'exam');
}

export function getCategoryBySlug(slug: string): CategoryDef | undefined {
  return categories.find(c => c.slug === slug);
}

export function getCategoryLabel(slug: string): string {
  return getCategoryBySlug(slug)?.label ?? slug;
}

/**
 * Public hub path for a content category.
 *
 * Exam preparation, field practice, and official standards are separate user
 * intents, so the public URL must not expose the legacy catch-all /category
 * namespace. Keep this resolver as the single source used by navigation,
 * breadcrumbs, structured data, and redirects.
 */
export function getCategoryHubPath(slug: string): string {
  const area = getCategoryArea(slug);
  if (area === 'exam') return examHubPath(slug);
  return getAreaHubPath(area);
}
