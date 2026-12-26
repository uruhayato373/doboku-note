/**
 * ad-safety-run.mjs — 広告の全件検査の、再開の可否・合否の集計・変更ファイルからの対象の絞り込み（純関数）
 * 読み手: scripts/checks/audit-ad-safety.mjs・tests/audit-ad-safety.test.mjs
 * 約束: 前の結果は、ビルド・コードの版・画面幅・設定が全部同じときだけ引き継ぐ。0 件・未検査が残る・1 件でも不合格は成功にしない。
 *       変更の影響が分からないファイルが 1 つでもあれば全ページを回す。
 */

/** 前の実行の記録と今回で、違う項目の一覧（空なら引き継いでよい）。値が取れない（null）項目は一致とみなさない */
export function resumeMismatch(previous, current) {
  if (!previous) return ['前の実行の記録が無い'];
  return Object.keys(current).filter((key) => current[key] == null || JSON.stringify(previous[key]) !== JSON.stringify(current[key]));
}

/**
 * 結果の行（ページ×幅の最新）を集計して終了コードを決める。2=検査不成立（対象 0 件・未検査が残る） / 1=不合格あり / 0=全件合格
 */
export function summarizeRun(rows, routes, viewportKeys) {
  const latest = new Map(rows.map((r) => [`${r.viewport} ${r.route}`, r]));
  const wanted = viewportKeys.flatMap((v) => routes.map((route) => `${v} ${route}`));
  const done = wanted.map((key) => latest.get(key)).filter(Boolean);
  const incomplete = wanted.length - done.filter((r) => !r.incomplete).length;
  const failed = done.filter((r) => r.issues.length && !r.incomplete);
  const passed = done.filter((r) => !r.incomplete && !r.issues.length).length;
  return { expected: wanted.length, incomplete, failed, passed, rows: done, exitCode: !wanted.length || incomplete ? 2 : failed.length ? 1 : 0 };
}

/** 画面に出ないので、この変更だけなら描画の検査を回さなくてよいもの */
const NOT_RENDERED = /^(?:tests|e2e|docs|\.claude|\.github|data|reports)\/|^scripts\/(?!build\/)|^content\/(?!site\/)|^[^/]+\.md$/;
/** 全ページに効く固定部品・広告の枠の変更は代表ページを回す（代表は e2e/ad-safety.spec.ts と同じ顔ぶれ） */
export const REPRESENTATIVE_ROUTES = [
  '/', '/exam/civil-construction-1', '/practice',
  '/exam/civil-construction-1/primary/r08-a', '/exam/civil-construction-2/secondary/r08',
  '/exam/pe-comprehensive-management/past-exams/r06-primary', '/exam/pe-comprehensive-management/keywords/front-loading',
  '/exam/civil-construction-1/textbook/scraper', '/practice/formwork-removal-timing', '/laws/construction-business-act',
  '/standards/mlit/common/1-3', '/search?q=コンクリート',
];
const SHARED_PARTS = /^src\/components\/(?:ads|layout)\/|^src\/lib\/(?:ad-placement-trials|question-bar)\.mjs$|^src\/config\/adsense\.ts$/;

/**
 * 変更ファイルから検査するページを決める。
 * @param {string[]} files リポジトリ相対のパス
 * @param {Map<string, string>} articleRoutes 記事の slug（<資格>-<フォルダ>）→ 公開パス
 * @returns {{ all: true, reason: string } | { all: false, routes: string[] }}
 */
export function routesForChanges(files, articleRoutes) {
  if (!files.length) return { all: true, reason: '変更ファイルが分からない' };
  const routes = new Set();
  for (const file of files.map((f) => f.replaceAll('\\', '/'))) {
    if (NOT_RENDERED.test(file)) continue;
    const article = file.match(/^content\/site\/([^/]+)\/([^/]+)\/article\.mdx$/);
    const tool = file.match(/^src\/app\/(tools\/[a-z0-9-]+)\//);
    if (article && articleRoutes.has(`${article[1]}-${article[2]}`)) routes.add(articleRoutes.get(`${article[1]}-${article[2]}`));
    else if (tool) routes.add(`/${tool[1]}`);
    else if (SHARED_PARTS.test(file)) REPRESENTATIVE_ROUTES.forEach((r) => routes.add(r));
    else return { all: true, reason: `影響の範囲が分からない: ${file}` };
  }
  return { all: false, routes: [...routes].sort() };
}
