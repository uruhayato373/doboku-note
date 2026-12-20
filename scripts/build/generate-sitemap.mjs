import { readdirSync, statSync, readFileSync, existsSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import matter from 'gray-matter';
import { loadGitDates, lookupGitDates } from '../lib/git-dates.mjs';
import { SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { renderSitemapEntry, resolveStaticLastmod } from '../lib/sitemap-lastmod.mjs';
import { buildLegacySitemapUrls, renderLegacySitemap, LEGACY_SITEMAP_FILE, LEGACY_SITEMAP_UNTIL } from '../lib/legacy-sitemap.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';
import { parseRouteTable } from '../lib/legacy-routes.mjs';
import { buildRobotsTxt } from '../lib/robots-txt.mjs';
import { siteSlugFromParts } from '../../src/lib/site-slug.mjs';
import { findPathConflict, locToPath, parseNoindexHeaderPatterns } from '../lib/sitemap-conflicts.mjs';

const OUT_DIR = 'out';
const POSTS_DIR = SITE_CONTENT_ROOT;
const REDIRECTS_FILE = join('public', '_redirects');
const HEADERS_FILE = join('public', '_headers');
const CATEGORIES_FILE = join('src', 'config', 'categories.json');
const STANDARDS_CATALOG_FILE = join('content', 'site', 'standards-library', 'catalog.json');
const STANDARDS_AS_OF = JSON.parse(readFileSync(STANDARDS_CATALOG_FILE, 'utf8')).asOf;
const HIDDEN_CATEGORY_PATHS = new Set(
  JSON.parse(readFileSync(CATEGORIES_FILE, 'utf8'))
    .filter((category) => category.visible === false)
    .map((category) => `/category/${category.slug}`),
);

// ---- _redirects から旧 doc → canonical と全 redirect source を抽出 ----
// 公開URLの移行表は build-public-route-redirects.ts が _redirects に生成する。
// sitemap も同じ表を読むことで、URLロジックの二重実装を避ける。
function parseRedirects() {
  const docRoutes = new Map();
  const sources = new Set();
  if (!existsSync(REDIRECTS_FILE)) return { docRoutes, sources };
  const content = readFileSync(REDIRECTS_FILE, 'utf8');
  for (const [slug, to] of parseRouteTable(content)) docRoutes.set(slug, to);
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const from = parts[0];
    const to = parts[1];
    if (!from.includes('*') && !from.includes(':')) sources.add(from);
    const m = from.match(/^\/docs\/([^/*]+)$/);
    if (m && to.startsWith('/')) docRoutes.set(m[1], to);
  }
  return { docRoutes, sources };
}

// ---- lastmod 解決（優先順: frontmatter > git log > mtime） -----------
//
// 2026-08-22 に git と frontmatter の優先順を反転した。lastmod は**公開 SEO 信号**で、
// git log を一次にすると **リネーム・移行・履歴書換えのたびに全ページの lastmod が黙って動く**
// （2026-08-18 の情報アーキテクチャ移行で全 1,084 記事が created まで巻き戻った実績がある）。
// ビルドが全履歴を要求するので shallow clone も履歴の切り詰めもできなくなる副作用もあった。
// frontmatter は pre-commit が commit 時に更新するので、こちらを一次にしてよい。
// git は frontmatter が欠けているときだけの保険で、遅延ロードして通常は履歴に触れない。
function resolveLastmod(data, fullPath, gitDatesLazy) {
  // 1. frontmatter（真実源。commit 時に pre-commit が更新する）
  const candidates = [
    data.dateModified,
    data.updated,
    data.publishedAt,
    data.created,
    data['date modified'],
    data['date created'],
  ];
  for (const c of candidates) {
    if (c == null) continue;
    const d = new Date(typeof c === 'string' ? c : String(c));
    if (!isNaN(d.getTime())) return d;
  }

  // 2. git log（frontmatter に日付が無いときだけ。ここへ来る件数は呼出側が数える）
  const gd = lookupGitDates(gitDatesLazy(), relative(process.cwd(), fullPath));
  if (gd?.dateModified) {
    const d = new Date(gd.dateModified);
    if (!isNaN(d.getTime())) return d;
  }

  // 3. filesystem mtime（最終フォールバック）
  return statSync(fullPath).mtime;
}

// ---- content/site を走査して公開済み slug を列挙 ------------------
// src/lib/docs.ts::findMdxFiles() と同じ命名規約を踏襲:
//   Convention A: {dir}/{file}.mdx → slug = "{dir}-{file}"
//   Convention B: {dir}/article.mdx → slug = "{dir}"
function walkMdxFiles(dir, gitDatesLazy, segments = [], results = []) {
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMdxFiles(full, gitDatesLazy, [...segments, entry.name], results);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.mdx')) continue;

    const slug = siteSlugFromParts(segments, entry.name);
    if (!slug) continue;

    const fileContents = readFileSync(full, 'utf8');
    const { data } = matter(fileContents);

    // src/lib/docs.ts::getDocMeta() と同じ公開フィルタ
    if (data.published === false) continue;

    // noindex:true（幽霊ページ）は検索インデックス対象外なので sitemap からも除外。
    // page.tsx generateMetadata の robots:{index:false} と対応。
    if (data.noindex === true) continue;

    const lastmod = resolveLastmod(data, full, gitDatesLazy);

    // 旧 /docs の sitemap（legacy-sitemap.mjs）が「移転後に作った記事」を外すために使う（YYYY-MM-DD）
    const created = data.created instanceof Date ? data.created.toISOString().slice(0, 10) : data.created ? String(data.created).slice(0, 10) : null;
    results.push({ slug, lastmod, category: data.category, created });
  }
  return results;
}

// ---- priority / changefreq 割り当て -------------------------------
function getUrlMeta(urlPath, slug) {
  if (urlPath === '/') {
    return { priority: '1.0', changefreq: 'weekly' };
  }
  if (urlPath === '/about' || urlPath === '/privacy' || urlPath === '/terms' || urlPath === '/contact') {
    return { priority: '0.3', changefreq: 'yearly' };
  }
  // visible:false の運用カテゴリ。カテゴリ自体は direct URL で残すが、検索入口にはしない。
  if (HIDDEN_CATEGORY_PATHS.has(urlPath)) {
    return null;
  }
  if (urlPath.startsWith('/category/')) {
    return { priority: '0.9', changefreq: 'weekly' };
  }
  if (urlPath === '/exam' || urlPath === '/practice' || urlPath === '/standards' || urlPath === '/topics' || urlPath === '/laws') {
    return { priority: '0.9', changefreq: 'weekly' };
  }
  if (/^\/exam\/[^/]+$/.test(urlPath) || /^\/standards\/[^/]+$/.test(urlPath) || /^\/topics\/[^/]+$/.test(urlPath)) {
    return { priority: '0.8', changefreq: 'monthly' };
  }
  // 基準類の逐語分冊（part-N）は 2026-09-17〜09-24 に sitemap から一時除外し、/exam の索引率が
  // 84.1%（復帰条件 70%）へ戻ったので戻した（gsc-management.md 2026-09-24 エントリ）。
  // 基準類の章記事。編・章・節で構造化した検索インデックスの中心（逐語の分冊ページより上に置く）。
  // 改訂は年単位なので changefreq は yearly。canonical でない機関の章は noindex なので
  // out/ の robots メタ検査（下の noindex 除外）で自動的にここへ来ない。
  // URL は番号の形（/standards/<機関>/<文書>/<編-章>・節ページは <編-章-節>。2026-12-03）
  if (/^\/standards\/[^/]+\/[^/]+\/\d+-\d+$/.test(urlPath)) {
    return { priority: '0.7', changefreq: 'yearly' };
  }
  // 長い章（一般施工など）を分けた節ページ。章ページは節の一覧になり、本文はここにある。
  if (/^\/standards\/[^/]+\/[^/]+\/\d+-\d+-\d+$/.test(urlPath)) {
    return { priority: '0.7', changefreq: 'yearly' };
  }
  // 法令ページ（/laws/<参考文献の id>・DN-0731）。法令の解説と、その法令を扱う記事・計画の束ね
  if (/^\/laws\/[^/]+$/.test(urlPath)) {
    return { priority: '0.8', changefreq: 'monthly' };
  }
  if (urlPath === '/search' || urlPath === '/_not-found') {
    return null;
  }

  if (slug) {
    // Pillar pages: hub topical authority、PE は `-pillar` 末尾、civil は `-guide-` 接頭で識別
    if (slug.endsWith('-pillar') || slug.includes('-guide-') || slug.includes('-textbook-')) {
      return { priority: '0.8', changefreq: 'monthly' };
    }
    if (
      slug.includes('-primary-') ||
      slug.includes('-secondary-') ||
      /-(r|h)\d+-(primary|secondary|a|b)$/.test(slug)
    ) {
      return { priority: '0.7', changefreq: 'yearly' };
    }
    if (slug.includes('section-')) {
      return { priority: '0.7', changefreq: 'monthly' };
    }
    if (/pe-comprehensive-management-r\d+-(primary|secondary)/.test(slug)) {
      return { priority: '0.7', changefreq: 'yearly' };
    }
    if (slug.includes('keyword-2026') || slug.includes('keyword-2027')) {
      return { priority: '0.7', changefreq: 'yearly' };
    }
  }

  return { priority: '0.6', changefreq: 'yearly' };
}

// ---- /out/ から静的ページ (非 /docs/) のみ収集 -----------------------
// /docs/ は MDX ソース駆動にしたため、古いビルド残骸を sitemap から排除できる。
function collectStaticHtmlFiles(dir, files = [], root = dir) {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith('_')) continue;
    if (name === 'content' || name === 'docs') continue;
    const full = join(dir, name);
    if (entry.isDirectory()) {
      collectStaticHtmlFiles(full, files, root);
    } else if (entry.isFile() && name.endsWith('.html') && name !== '404.html') {
      files.push({ path: full });
    }
  }
  return files;
}

// ---- メイン ---------------------------------------------------------

const { docRoutes, sources: redirectSources } = parseRedirects();

// git は frontmatter に日付が無いときだけの保険。呼ばれなければ履歴に触れない。
let _gitDates = null;
let gitFallbacks = 0;
const gitDatesLazy = () => {
  if (!_gitDates) {
    console.log('[sitemap] frontmatter に日付が無いファイルがあるため git-dates を読み込む');
    _gitDates = loadGitDates();
  }
  gitFallbacks += 1;
  return _gitDates;
};
const mdxDocs = walkMdxFiles(POSTS_DIR, gitDatesLazy);
const canonicalDocPaths = new Set(mdxDocs.map((doc) => docRoutes.get(doc.slug) ?? `/docs/${doc.slug}`));
console.log(gitFallbacks === 0
  ? '[sitemap] lastmod はすべて frontmatter から解決（git 履歴に触れていない）'
  : `[sitemap] frontmatter に日付が無く git へフォールバック: ${gitFallbacks} 件`);

const urls = [];

// 静的ページ (/, /about, /contact, /terms, /privacy, /category/*)
for (const { path } of collectStaticHtmlFiles(OUT_DIR)) {
  // relative() は OS 区切り文字を返す。Windows でそのまま URL にすると
  // <loc>https://doboku-note.com/category\civil-construction-1</loc> のように
  // バックスラッシュが混入する（2026-08-06 実測）。本番デプロイは main への push
  // 経由の cloudflare-deploy.yml（Linux ランナー）に一本化済み（DN-0109 Phase 3・
  // 2026-08-26）だが、ローカルでのビルド確認・他スクリプトからの流用に備えて
  // OS 非依存の変換は維持する。
  const relUrl = relative(OUT_DIR, path).split(sep).join('/');
  let urlPath = '/' + relUrl.replace(/\.html$/, '').replace(/\/index$/, '');
  if (urlPath === '/index') urlPath = '/';
  if (redirectSources.has(urlPath) || canonicalDocPaths.has(urlPath)) continue;
  const html = readFileSync(path, 'utf8');
  if (/<meta(?=[^>]*name=["']robots["'])(?=[^>]*content=["'][^"']*noindex)[^>]*>/i.test(html)) continue;
  const meta = getUrlMeta(urlPath, null);
  if (!meta) continue;
  // out/*.html の mtime はビルドのたびに変わり、実際には未更新のページまで更新済みと
  // Google に通知してしまう。原典カタログを表示する standards ページだけ catalog.asOf を
  // 使い、それ以外の静的ページは正確な更新日を持たないため lastmod 自体を省略する。
  const lastmod = resolveStaticLastmod(urlPath, STANDARDS_AS_OF);
  urls.push({ loc: `${SITE_ORIGIN}${urlPath}`, lastmod, ...meta });
}

// MDX は意図別 canonical route で生成。旧 /docs は _redirects のみ。
for (const { slug, lastmod } of mdxDocs) {
  const urlPath = docRoutes.get(slug) ?? `/docs/${slug}`;
  const meta = getUrlMeta(urlPath, slug);
  if (!meta) continue;
  urls.push({ loc: `${SITE_ORIGIN}${urlPath}`, lastmod: lastmod.toISOString(), ...meta });
}

// 重複排除 (loc で一意) + ソート
const seen = new Set();
const unique = [];
for (const u of urls) {
  if (seen.has(u.loc)) continue;
  seen.add(u.loc);
  unique.push(u);
}
unique.sort((a, b) => a.loc.localeCompare(b.loc));

// 転送・noindex・ページ無しの URL を最後にまとめて外す（DN-1509）。上の個別の除外は完全一致 source と静的ページの
// robots meta だけだったので、MDX 記事の noindex・`*` / `:placeholder` の転送・_headers の X-Robots-Tag は素通りだった。
// 検査（scripts/checks/check-sitemap-conflicts.mjs）と同じ判定（scripts/lib/sitemap-conflicts.mjs）を通す。
const conflictOptions = {
  redirectsText: existsSync(REDIRECTS_FILE) ? readFileSync(REDIRECTS_FILE, 'utf8') : '',
  noindexHeaderPatterns: parseNoindexHeaderPatterns(existsSync(HEADERS_FILE) ? readFileSync(HEADERS_FILE, 'utf8') : ''),
  readHtml: (path) => {
    const rel = path === '/' ? 'index' : path.slice(1);
    for (const file of [join(OUT_DIR, `${rel}.html`), join(OUT_DIR, rel, 'index.html')]) {
      if (existsSync(file)) return readFileSync(file, 'utf8');
    }
    return null;
  },
};
const dropped = [];
for (let i = unique.length - 1; i >= 0; i--) {
  const conflict = findPathConflict(locToPath(unique[i].loc, SITE_ORIGIN), conflictOptions);
  if (!conflict) continue;
  dropped.push({ loc: unique[i].loc, ...conflict });
  unique.splice(i, 1);
}
if (dropped.length > 0) {
  const byKind = {};
  for (const d of dropped) byKind[d.kind] = (byKind[d.kind] ?? 0) + 1;
  console.log(`[sitemap] 転送・noindex・ページ無しで除外: ${dropped.length} 件 (${Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(', ')})`);
  for (const d of dropped.slice(0, 5)) console.log(`   ${d.kind} ${d.loc}（${d.detail}）`);
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${unique.map(renderSitemapEntry).join('\n')}
</urlset>`;

writeFileSync(join(OUT_DIR, 'sitemap.xml'), sitemap);

// 旧 /docs URL の一時 sitemap（DN-0290・scripts/lib/legacy-sitemap.mjs）。Google のサイト移転手順に沿って、
// 旧 URL を再クロールさせ 301 を早く処理させる。sitemap.xml には混ぜず robots.txt の Sitemap 行だけで知らせる。
// 期限を過ぎたビルドでは出さない（外し忘れ防止）。
const legacySitemap = buildLegacySitemapUrls({
  docRoutes,
  sitemapLocs: new Set(unique.map((u) => u.loc)),
  siteUrl: SITE_ORIGIN,
  createdBySlug: new Map(mdxDocs.filter((d) => d.created).map((d) => [d.slug, d.created])),
});
if (legacySitemap.active) {
  writeFileSync(join(OUT_DIR, LEGACY_SITEMAP_FILE), renderLegacySitemap(legacySitemap.urls));
}

// robots.txt（方針と一覧は scripts/lib/robots-txt.mjs・docs/operations/robots-ai-crawler-decision.md）。
// 検索エンジンと AI 検索は許可、AI の学習用クローラーと SEO ツールは拒否。旧 /docs の一時 sitemap は期限内だけ載せる。
const robots = buildRobotsTxt({
  sitemaps: [`${SITE_ORIGIN}/sitemap.xml`, ...(legacySitemap.active ? [`${SITE_ORIGIN}/${LEGACY_SITEMAP_FILE}`] : [])],
});
writeFileSync(join(OUT_DIR, 'robots.txt'), robots);

// サマリ出力
const pCount = {};
for (const u of unique) pCount[u.priority] = (pCount[u.priority] ?? 0) + 1;
const summary = Object.entries(pCount).sort().map(([p, n]) => `${p}: ${n}件`).join(', ');

console.log(`✅ Generated sitemap.xml with ${unique.length} URLs`);
console.log(`   priority: ${summary}`);
console.log(`   canonicalized legacy docs: ${docRoutes.size}件 / redirect sources: ${redirectSources.size}件`);
console.log(legacySitemap.active
  ? `   ${LEGACY_SITEMAP_FILE}: 旧 /docs URL ${legacySitemap.urls.length}件（${LEGACY_SITEMAP_UNTIL} まで・robots.txt に掲載）`
  : `   ${LEGACY_SITEMAP_FILE}: 期限（${LEGACY_SITEMAP_UNTIL}）を過ぎたため出さない`);
