#!/usr/bin/env tsx
/**
 * audit-sns-landing-cta.ts（DN-0364 / DN-0363 の機械検査）
 * ---------------------------------------------------------------------------
 * SNS 原稿と X 予約キューが指すサイト内リンク先に、note 導線が「早い位置で」あるかを検査する。
 * 転職（career）と practice は方針どおり note 導線を置かないので対象外。合う教材が無いツールは
 * scripts/lib/sns-landing-cta.mjs の TOOLS_WITHOUT_NOTE_CTA に理由つきで挙げて対象外にする。
 *
 * 判定（ソース静的判定。本番 HTML の data-cta 位置による監査は build 後に別途行う）:
 *   記事    : placement.top が描画可能（getMagazine 非 null）、または
 *             手書きの商品カードに前半から着ける（判定は scripts/lib/sns-landing-cta.mjs の judgeArticleCards。
 *             前半にカード／前半からカードの節へのページ内リンク／過去問は全設問の後ろ）
 *   tools   : サーバー page.tsx に note の静的リンクか NoteImageCta がある（クライアント描画のみは SSR に出ないので不可）
 *   資格トップ: resolveHubCta か sidebarProduct が非 null
 *   その他  : 対象外として件数だけ出す（/links・トップ等）
 *
 * 使い方:
 *   npx tsx scripts/checks/audit-sns-landing-cta.ts        # レポート（exit 0）
 *   npx tsx scripts/checks/audit-sns-landing-cta.ts --ci   # 未配線があれば exit 1、検査ゼロも exit 1
 *   npx tsx scripts/checks/audit-sns-landing-cta.ts --json # 判定ごとの元パス→最終パス・除外理由・投稿の状態
 * ---------------------------------------------------------------------------
 *
 * npm run audit-sns-landing-cta — SNS原稿・X予約のリンク先（転職・practice除く）に note 導線が冒頭側にあるか（ソース静的判定・quality:audit に同梱・DN-0364）
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getMagazine } from '../../src/lib/note-magazines';
import { renderedNoteCards, resolvePlacement } from '../../src/lib/magazine-placement';
import { getAllPublicDocRoutes } from '../../src/lib/content-routes';
import { resolveHubCta } from '../../src/lib/hub-cta';
import { sidebarProduct } from '../../src/lib/sidebar-discovery';
import { hasStaticToolNoteCta, judgeArticleCards, TOOLS_WITHOUT_NOTE_CTA } from '../lib/sns-landing-cta.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { collectSnsLinks, POST_STATES } from '../lib/sns-landing-links.mjs';
import { loadRegistry } from '../lib/content-registry.mjs';
import { LEGACY_PREFIX, isLegacyPath } from '../lib/legacy-routes.mjs';

const CI = process.argv.includes('--ci');
const JSON_OUT = process.argv.includes('--json');
const SITE = join(ROOT, 'content/site');
const SOURCE = join(ROOT, 'content/sns'); // X の予約（x/campaigns）もこの下にある

const GROUP_FIELD_MAP: Record<string, string> = {
  guide: 'guide', pillar: 'pillar', 'past-exam': 'pastExam', keyword: 'keyword',
  primary: 'primary', secondary: 'secondary', textbook: 'textbook',
};

type Doc = { slug: string; category: string; group: string; body: string; isCareer: boolean };

function collectDocs(): Map<string, Doc> {
  const out = new Map<string, Doc>();
  for (const category of readdirSync(SITE, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const cdir = join(SITE, category.name);
    for (const e of readdirSync(cdir, { withFileTypes: true })) {
      const file = e.isDirectory() ? join(cdir, e.name, 'article.mdx') : e.name.endsWith('.mdx') ? join(cdir, e.name) : '';
      if (!file || !existsSync(file)) continue;
      const raw = readFileSync(file, 'utf8');
      const name = e.isDirectory() ? e.name : e.name.replace(/\.mdx$/, '');
      const rawGroup = ((raw.match(/^group:\s*(.+)$/m) || [])[1] ?? '').trim().replace(/^["']|["']$/g, '');
      const fm = raw.match(/^---[\s\S]*?\n---/)?.[0] ?? '';
      const slug = `${category.name}-${name}`;
      out.set(slug, {
        slug,
        category: category.name,
        group: GROUP_FIELD_MAP[rawGroup] ?? rawGroup,
        body: raw.replace(/^---[\s\S]*?\n---\n/, ''),
        isCareer: /^\s*-\s*career\s*$/m.test(fm),
      });
    }
  }
  return out;
}

// リンク先 URL（重複は 1 ページにまとめ、リンク件数も数える）
const collected = collectSnsLinks(SOURCE, { publications: loadRegistry(ROOT).publications });
const linkCount = new Map<string, number>();
for (const l of collected.links) linkCount.set(l.path, (linkCount.get(l.path) ?? 0) + 1);
const sourceFiles = collected.sourceFiles;

const docs = collectDocs();
const routeToSlug = new Map<string, string>();
for (const r of getAllPublicDocRoutes()) routeToSlug.set(r.path, r.legacySlug);
const slugToRoute = new Map([...routeToSlug].map(([route, slug]) => [slug, route]));

type Verdict = { path: string; final: string; links: number; kind: string; ok: boolean; note: string };
const verdicts: Verdict[] = [];
const excluded = { career: 0, practice: 0, tool: 0, other: 0 };
const excludedPaths: { path: string; final: string; links: number; reason: string }[] = [];
const exclude = (path: string, final: string, links: number, kind: keyof typeof excluded, reason: string) => {
  excluded[kind]++;
  excludedPaths.push({ path, final, links, reason });
};
const finalPages = new Set<string>(); // 旧 /docs/ と現行 URL が同じ記事を指すとき 1 と数える
let legacyPaths = 0;

function toolSource(path: string): string | null {
  const file = join(ROOT, 'src/app', path, 'page.tsx');
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

for (const [path, links] of [...linkCount].sort()) {
  if (path.startsWith('/practice')) { exclude(path, path, links, 'practice', '実務ページは方針で note 導線を置かない'); continue; }
  if (path.startsWith('/tools/')) {
    const reason = TOOLS_WITHOUT_NOTE_CTA.get(path);
    if (reason) { exclude(path, path, links, 'tool', reason); continue; }
    const src = toolSource(path);
    const ok = !!src && hasStaticToolNoteCta(src);
    verdicts.push({ path, final: path, links, kind: 'tool', ok, note: ok ? 'page.tsx に note 静的ブロック' : src ? 'note の静的ブロックなし（クライアント描画は SSR に出ない）' : 'page.tsx が見つからない' });
    continue;
  }
  const slug = isLegacyPath(path) ? path.slice(LEGACY_PREFIX.length) : routeToSlug.get(path);
  const doc = slug ? docs.get(slug) : undefined;
  if (doc) {
    const final = slugToRoute.get(doc.slug) ?? path;
    finalPages.add(doc.slug);
    if (isLegacyPath(path)) legacyPaths++;
    if (doc.isCareer) { exclude(path, final, links, 'career', '転職の記事は方針で note 導線を置かない'); continue; }
    const p = resolvePlacement(doc.slug, doc.group as never, doc.isCareer, renderedNoteCards(doc.body));
    if (p.top && getMagazine(p.top.magazineId)) {
      verdicts.push({ path, final, links, kind: 'doc', ok: true, note: `top:${p.top.magazineId}` });
      continue;
    }
    const cards = judgeArticleCards(doc.body, { isLive: (id) => !!getMagazine(id as never), isPastExam: doc.group === 'primary' });
    verdicts.push({ path, final, links, kind: 'doc', ...cards });
    continue;
  }
  const cat = /^\/exam\/([a-z0-9-]+)$/.exec(path)?.[1];
  if (cat) {
    const ok = !!resolveHubCta(cat, { utmSuffix: 'audit' }) || !!sidebarProduct(cat);
    verdicts.push({ path, final: path, links, kind: 'category', ok, note: ok ? 'カテゴリ hub の商品カード' : 'カテゴリ hub の商品導線なし' });
    continue;
  }
  exclude(path, path, links, 'other', '記事・ツール・資格トップのどれでもない（検査の対象外）');
}

// 投稿の状態ごとの件数（リンクの数と、重ねないリンク先の数）
const byState = POST_STATES.map((state) => {
  const hit = collected.links.filter((l) => l.state === state);
  return { state, links: hit.length, paths: new Set(hit.map((l) => l.path)).size };
});
if (JSON_OUT) {
  console.log(JSON.stringify({ files: collected.files, sourceFiles, byState, verdicts, excluded: excludedPaths, links: collected.links }, null, 2));
  process.exit(verdicts.length === 0 || (CI && verdicts.some((v) => !v.ok)) ? 1 : 0);
}

const totalLinks = [...linkCount.values()].reduce((a, b) => a + b, 0);
console.log(`[audit-sns-landing-cta] 原稿 ${sourceFiles} ファイル・リンク ${totalLinks} 件 → 記事 ${finalPages.size} ページ（うち旧 URL 経由 ${legacyPaths} パス）`);
const bad = verdicts.filter((v) => !v.ok);
console.log(`[audit-sns-landing-cta] 投稿の状態別（リンク件数/リンク先）: ${byState.map((b) => `${b.state} ${b.links}/${b.paths}`).join('・')}`);
for (const e of excludedPaths) console.log(`  − 対象外 ${e.path}${e.final === e.path ? '' : ` → ${e.final}`}（${e.reason}）`);
for (const v of verdicts.filter((x) => x.final !== x.path)) console.log(`  → ${v.path} → ${v.final}: ${v.ok ? 'OK' : 'NG'}`);
console.log(`[audit-sns-landing-cta] リンク先 ${linkCount.size} ページ（SNS 原稿＋X 予約）のうち検査 ${verdicts.length} ページ / 対象外: 転職 ${excluded.career}・practice ${excluded.practice}・ツール ${excluded.tool}・その他 ${excluded.other}`);
for (const kind of ['tool', 'category', 'doc']) {
  const vs = verdicts.filter((v) => v.kind === kind);
  console.log(`  ${kind}: ${vs.length} ページ中 未配線 ${vs.filter((v) => !v.ok).length}`);
}
for (const v of bad) console.log(`  ✗ ${v.path}（リンク ${v.links} 件）: ${v.note}`);

if (verdicts.length === 0) {
  console.error('✗ 検査不成立: 検査ページ 0 件（リンク抽出か経路解決が壊れている）');
  process.exit(1);
}
if (bad.length) {
  console.error(`\n✗ note 導線が早い位置にない SNS リンク先 ${bad.length} ページ`);
  if (CI) process.exit(1);
} else {
  console.log(`\n✓ 検査 ${verdicts.length} ページすべてに note 導線あり`);
}
