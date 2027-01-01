/**
 * note-published-product-ids.mjs — 公開中の単品記事の題名から、売上台帳の productId を引く最後の索引。
 * ---------------------------------------------------------------------------
 * なぜ要るか（2026-12-31）: 初めて売れた単品記事は、題名の手当表（SINGLE_ARTICLE_TITLE_RULES）に 1 行足すまで productId を引けず、
 * 土曜の収集の note-sales がその月の売上を 1 件も書かずに止まる（2026-12-26 に主任技士の 1 件で発生）。
 * 公開中の有料の単品 927 本のうち 395 本が同じ状態だったので、公開の台帳（state.note-published）の
 * 原稿の場所と utmCampaign から id を決める。手当表・想定工事バンク・カタログの題名のどれでも引けないときだけ使う。
 *
 * id の決め方（上から順。どれにも当たらなければ null ＝ 呼び出し側は今までどおり書かずに止まる）:
 *   1. カタログ（note-magazines.ts）に同じ noteUrl の単品がある → その id
 *   2. PATH_RULES: utmCampaign を複数の記事が共有する・無い置き場は、ディレクトリ名の規則
 *   3. utmCampaign を、既存の売上の id の書き方へ寄せたもの（CAMPAIGN_RULES）。共有されている campaign は使わない
 * 既存の売上の id と同じ書き方になることは tests/note-published-product-ids.test.mjs が台帳の実データで確かめる。
 * ---------------------------------------------------------------------------
 */
import { normalizeTitle } from './note-bank-articles.mjs';

/** 建設部門の選択科目 BK-NN → 売上台帳の科目 slug（土質だけは R8 予想の II-2 が geotechnical で先に入っている → PATH_EXCEPTIONS） */
const CONSTRUCTION_SUBJECTS = {
  '01': '01-road', '02': 'river-coast', '03': 'urban-planning', '04': '04-dositu', '05': 'steel-concrete', '06': 'construction-planning',
  '07': 'environment', '08': 'port-airport', '09': 'power-civil', 10: 'railway', 11: 'tunnel',
};
const WATER_SUBJECTS = { '01': 'supply', '02': 'sewerage' };
/** 必須科目 I の予想問題は、先に売れた 4 本だけテーマの略称が付いている */
const REQUIRED_FORECAST_THEMES = { 1: '01-ninai', 3: '03-asset', 4: '04-cn-gx', 6: '06-infra-dx' };
const SETSUMON3_THEMES = {
  Society5AIガバナンス: 'ai-society-5.0', 経済安全保障サプライチェーン: 'economic-security', 地方創生東京一極集中: 'regional-revitalization',
  インフラ老朽化維持管理: 'infrastructure-maintenance', カーボンニュートラルGX: 'carbon-neutral-gx', 気候変動適応国土強靱化: 'climate-resilience',
  循環経済資源安全保障: 'circular-economy', 食料安全保障: 'food-security', 人口減少少子高齢化: 'population-decline',
  担い手不足労働供給制約: 'labor-shortage', 物流危機2024年問題: 'logistics-crisis',
};
const PATH_EXCEPTIONS = { '技術士建設部門/magazines/BK-04_土質及び基礎/R08-yosou/article-II2.md': 'bk-geotechnical-r8-yosou-ii2' };

/** R07 → r07・R08-yosou → r8-yosou（予想問題だけゼロ埋めしないのが台帳の書き方） */
const yearSlug = (nn, forecast) => (forecast ? `r${Number(nn)}-yosou` : `r${nn}`);
/** II-2-1 → ii2-1・II1 → ii1・III → iii */
const questionSlug = (type) => type.toLowerCase().replace(/^(i+)-?(\d)/, (_, roman, n) => (roman === 'iii' ? `iii-${n}` : `${roman}${n}`));

const PATH_RULES = [
  [/^技術士建設部門\/magazines\/BK-(\d+)_[^/]+\/R(\d{2})(-yosou)?\/(?:article-(II1|II2|III)\.md|(II-1|II-2-\d|III-\d)(?:_[^/]+)?\/article\.md)$/,
    (m) => CONSTRUCTION_SUBJECTS[m[1]] && `bk-${CONSTRUCTION_SUBJECTS[m[1]]}-${yearSlug(m[2], m[3])}-${questionSlug(m[4] ?? m[5])}`],
  [/^技術士建設部門\/magazines\/BK-I_[^/]+\/R(\d{2})\/article\.md$/, (m) => `bk-i-r${m[1]}-required`],
  [/^技術士建設部門\/magazines\/BK-I_[^/]+\/R(\d{2})-yosou-(\d+)\/article\.md$/,
    (m) => `bk-i-${yearSlug(m[1], true)}-${(m[1] === '08' && REQUIRED_FORECAST_THEMES[m[2]]) || m[2].padStart(2, '0')}`],
  [/^技術士上下水道部門\/magazines\/BK-(\d+)_[^/]+\/R(\d{2})(-yosou)?\/article-(II1|II2|III)\.md$/,
    (m) => WATER_SUBJECTS[m[1]] && `pe-water-${WATER_SUBJECTS[m[1]]}-${yearSlug(m[2], m[3])}-${questionSlug(m[4])}`],
  [/^技術士上下水道部門\/magazines\/BK-I_[^/]+\/R(\d{2})(-yosou-(\d+))?\/article\.md$/,
    (m) => `pe-water-required-${yearSlug(m[1], m[2])}${m[3] ? `-${m[3].padStart(2, '0')}` : ''}`],
  [/^技術士総監\/magazines\/総監記述式-設問3国家施策バンク\/([^/]+)\/article\.md$/, (m) => SETSUMON3_THEMES[m[1]] && `setsumon3-${SETSUMON3_THEMES[m[1]]}`],
  [/^RCCM\/magazines\/RCCM問題I-部門別業務経験例\/(\d{2})-[^/]+\/article\.md$/, (m) => `rccm-mondai1-${m[1]}`],
  [/^RCCM\/magazines\/RCCM問題III-2026模範論文集\/(\d{2})-[^/]+\/article\.md$/, (m) => `rccm-mondai3-${m[1]}`],
  [/^測量士\/magazines\/測量士午後-分野別\/(\d{2})-[^/]+\/article\.md$/, (m) => `surveyor-gogo-${m[1]}`],
  [/^舗装\/magazines\/舗装1級-経験記述\/(\d{2})-[^/]+\/article\.md$/, (m) => `pavement-1-keiken-${m[1]}`],
];

const THEMES = { quality: 'quality', safety: 'safety', environment: 'environment', env: 'environment', plan: 'plan', process: 'schedule' };
const TRADEOFFS = { economy: 'economic', safety: 'safety', social: 'social-environment', information: 'information-management', hr: 'human-resource' };

/** campaign と違う id で先に売れている単品（改題されても同じ id に集まるように） */
const SOLD_IDS = {
  'tankan-koutou-taisaku': 'tankan-oral-exam', 'tankan-saijuken-taisaku': 'tankan-retake-analysis', 'calc-problems-6patterns': 'tankan-calc-6patterns',
  'pe-water-supply-keireki': 'pe-water-gyomu-keireki-720', 'essay-r8-forecast-disaster-recovery': 'r8-disaster-recovery-compound',
  'essay-r8-forecast-economic-security': 'r8-economic-security-supply-chain', 'essay-r8-forecast-ai-governance': 'r8-ai-society-info-governance',
  'essay-r8-forecast-infrastructure-maintenance': 'r8-aging-infra-preventive', 'essay-r8-forecast-resource-circulation': 'r8-resource-circulation-supply-chain',
  'essay-r8-forecast-climate-adaptation': 'r8-climate-adaptation-green-infra',
};

const CAMPAIGN_RULES = [
  [/^civil(\d)-(keiken-pack|koji-bank)-koji(\d+)$/, (m) => `civil-${m[1]}-${m[2]}-${m[3]}`],
  [/^essay-(.+)-muni-(r\d+.*)$/, (m) => `essay-${m[1]}-municipality-${m[2]}`],
  [/^civil(\d)-keiken-past-(r\d+)$/, (m) => `civil-${m[1]}-pastexam-essay-${m[2]}`],
  [/^civil(\d)-keiken-combo-([a-z]+)-([a-z]+)$/, (m) => THEMES[m[2]] && THEMES[m[3]] && `civil-${m[1]}-combo-essay-${THEMES[m[2]]}-${THEMES[m[3]]}`],
  [/^civil(\d)-keiken-(quality|safety|environment|plan|process)$/, (m) => `civil-${m[1]}-essay-${THEMES[m[2]]}-complete`],
  [/^civil(\d)-gakka-(.+)$/, (m) => `civil-${m[1]}-gakka-kijutsu-${m[2]}`],
  [/^civil(\d)-(.+)$/, (m) => `civil-${m[1]}-${m[2]}`],
  [/^essay-tradeoff-matrix-([a-z]+)$/, (m) => TRADEOFFS[m[1]] && `tradeoff-${TRADEOFFS[m[1]]}`],
  [/^99-(.+-management)$/, (m) => `tankan-reading-${m[1]}`],
  [/^([a-z0-9][a-z0-9.-]*)$/, (m) => m[1]],
];

const firstHit = (rules, text) => {
  for (const [re, toId] of rules) {
    const m = re.exec(text);
    if (m) return toId(m) || null;
  }
  return undefined;
};

/**
 * 公開中の単品 1 本の productId（`article:` 付き・pure）。決められなければ null。
 * @param {{ path: string, utmCampaign?: string|null }} item state.note-published の 1 件
 * @param {{ catalogId?: string|null, sharedCampaign?: boolean }} [ctx]
 */
export function publishedProductId(item, { catalogId = null, sharedCampaign = false } = {}) {
  if (catalogId) return `article:${catalogId}`;
  const rel = String(item.path ?? '').replace(/^content\/note\//, '').normalize('NFC');
  const byPath = PATH_EXCEPTIONS[rel] ?? firstHit(PATH_RULES, rel);
  const id = byPath !== undefined ? byPath : sharedCampaign || !item.utmCampaign ? null : SOLD_IDS[item.utmCampaign] ?? firstHit(CAMPAIGN_RULES, item.utmCampaign);
  return id ? `article:${id}` : null;
}

const noteKey = (url) => /\/n\/(n[0-9a-f]+)/.exec(String(url ?? ''))?.[1] ?? null;

/** 公開中の有料の単品と productId の組。無料の記事は売上に出ないので含めない */
export function publishedPaidArticles(items, catalogSource) {
  const live = (items ?? []).filter((i) => (!i.status || i.status === 'published') && i.pricing !== 'free');
  const campaigns = new Map();
  for (const { utmCampaign: c } of live) if (c) campaigns.set(c, (campaigns.get(c) ?? 0) + 1);
  const catalog = new Map([...String(catalogSource ?? '').matchAll(/'([^']+)':\s*\{\s*id:\s*'\1',\s*published:\s*true,\s*noteUrl:\s*'([^']+)'/g)]
    .flatMap(([, id, url]) => (noteKey(url) ? [[noteKey(url), id]] : [])));
  return live.map((item) => ({
    item,
    productId: publishedProductId(item, { catalogId: catalog.get(item.noteId ?? noteKey(item.noteUrl)), sharedCampaign: (campaigns.get(item.utmCampaign) ?? 0) > 1 }),
  }));
}

/**
 * 題名（正規化）→ productId の索引。同じ題名の記事が 2 本ある・同じ id が 2 本に付くものは入れない（推定しない）。
 * @returns {Map<string, string>}
 */
export function publishedArticleIndex(items, catalogSource) {
  const rows = publishedPaidArticles(items, catalogSource).filter((r) => r.productId && r.item.title);
  const count = (key) => rows.reduce((m, r) => m.set(key(r), (m.get(key(r)) ?? 0) + 1), new Map());
  const titleOf = (r) => normalizeTitle(r.item.title);
  const titles = count(titleOf);
  const ids = count((r) => r.productId);
  return new Map(rows.filter((r) => titles.get(titleOf(r)) === 1 && ids.get(r.productId) === 1).map((r) => [titleOf(r), r.productId]));
}
