#!/usr/bin/env node
/**
 * report-product-funnel.mjs — 商品ごとに「案内の表示 → 販売先クリック → 販売」を販売先の ID で並べる（DN-0947・EXP-052）。
 *
 * 入力: 最新の GA4 レポート product-referrals（fetch-ga4-cta-clicks --by-product）と、その窓の月の販売台帳
 *   data/business/product-sales/（npm run product-sales）。書き込みはしない（標準出力だけ）。
 * クリック率は表示 100 件未満なら出さない。販売は暦月の値で、GA4 の窓とはずれる（アトリビューションではない）。
 *
 * Usage:
 *   npm run report-product-funnel                       # 全商品
 *   npm run report-product-funnel -- --product mfa3fcffdd85d   # 販売先の ID か自社の商品 ID で絞る
 *   npm run report-product-funnel -- --json
 *   npm run report-product-funnel -- --reconcile ce-chokuzen-pack       # note の 2 つの数え方の差を置き場所で内訳にする
 *   npm run report-product-funnel -- --zero-click 300                   # 表示が 300 以上でクリック 0 の商品×置き場所（L3）
 * exit: 0 / 2 = 取得がまだ無い（未デプロイ・未取得）
 */
import { buildProductFunnel, buildProductIndex } from '../lib/product-sales.mjs';
import { affiliateMatEntries } from '../lib/affiliate-catalog-mats.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { reconcileProductCta } from '../lib/note-funnel-efficiency.mjs';
import { listReports } from '../lib/metric-reports.mjs';
import { readJson, readJsonIf } from '../lib/json-io.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ product: { type: 'string' }, json: { type: 'boolean' }, reconcile: { type: 'string' }, 'zero-click': { type: 'string' } });
const latest = listReports(ROOT, 'ga4.product-referrals')[0];
if (!latest) {
  console.error('[report-product-funnel] GA4 の product-referrals がまだ無い（本番デプロイの後、週次の fetch-metrics が取る）');
  process.exit(2);
}
const { startDate, endDate } = latest.data.meta;
const months = [];
for (let m = startDate.slice(0, 7); m <= endDate.slice(0, 7); ) {
  months.push(m);
  const [y, mo] = m.split('-').map(Number);
  m = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
}
const ledgers = months.map((month) => readJsonIf(ROOT, datasetPath('business.product-sales', { month })) ?? { month, coverage: {}, rows: [] });
const index = buildProductIndex(readJson(ROOT, datasetPath('config.products')).products, affiliateMatEntries(readJson(ROOT, datasetPath('affiliate.catalog')), readJsonIf(ROOT, datasetPath('config.affiliate-mats'))?.mats ?? []));
const funnel = buildProductFunnel({ report: latest.data, ledgers, index });
if (args.reconcile) {
  const destinationIds = index.toDestination.get(args.reconcile) ?? [];
  const labels = listReports(ROOT, 'ga4.cta-clicks-by-label', { windowKind: 'days' }).find((r) => r.data.meta.startDate === startDate && r.data.meta.endDate === endDate);
  if (!destinationIds.length || !labels) {
    console.error(`[report-product-funnel] 突き合わせられない: ${destinationIds.length ? `同じ窓（${startDate}〜${endDate}）の cta-clicks-by-label が無い` : `${args.reconcile} の販売先が商品の正本に無い`}`);
    process.exit(2);
  }
  console.log(JSON.stringify({ window: { startDate, endDate }, sources: [latest.ref, labels.ref], ...reconcileProductCta({ referralRows: latest.data.rows, labelRows: labels.data.rows, productId: args.reconcile, destinationIds }) }, null, 2));
  process.exit(0);
}
if (args.zeroClick) {
  const min = Number(args.zeroClick);
  const groups = funnel.rows.flatMap((r) => Object.entries(r.placements).map(([placement, v]) => ({ r, placement, ...v })));
  const hit = groups.filter((g) => g.impressions >= min && g.clicks === 0).sort((a, b) => b.impressions - a.impressions);
  console.log(`GA4 ${startDate}〜${endDate}・検査 ${groups.length} 組のうち表示 ${min} 以上・クリック 0 は ${hit.length} 組`);
  for (const g of hit) console.log(`${g.r.productId ?? g.r.destinationId} / ${g.placement}: 表示 ${g.impressions}・同じ商品の他の面のクリック ${g.r.clicks}`);
  process.exit(0);
}
// 商品でない note の案内記事（総合案内 L1・資格のもくじ L2・config/note-funnel.json）は「商品台帳に無い」と並べない。
// 2026-11-15 の週次で「台帳外の note リンク 6 件」と申し送られたが、正体はこの案内記事と本文の無料記事だった（DN-1222）
const noteFunnel = readJsonIf(ROOT, datasetPath('config.note-funnel')) ?? {};
const guideTitles = new Map([
  ...(noteFunnel.L1 ? [[noteFunnel.L1.noteId, noteFunnel.L1.title]] : []),
  ...Object.values(noteFunnel.exams ?? {}).flatMap((e) => (e.L2 ? [[e.L2.noteId, e.L2.title]] : [])),
]);
const unlistedLabel = (r) => (r.destination === 'note' && guideTitles.has(r.destinationId)
  ? `案内記事・無料: ${guideTitles.get(r.destinationId)}` : r.destination === 'note' ? '商品台帳に無い・無料記事か未登録' : '商品台帳に無い');
if (args.product) funnel.rows = funnel.rows.filter((r) => r.destinationId === args.product || r.productId === args.product);

if (args.json) {
  console.log(JSON.stringify({ source: latest.ref, ...funnel }, null, 2));
} else {
  console.log(`GA4 ${startDate}〜${endDate}（${latest.ref}）・販売は暦月 ${months.join('・')}`);
  const fmt = (s) => (s.status === 'sold' ? `${s.count ?? '?'}件 ¥${s.amountYen.toLocaleString('ja-JP')}${s.provisional ? '(暫定)' : ''}` : s.status === 'measured-zero' ? '0件' : '未計測');
  for (const r of funnel.rows) {
    const ctr = r.ctr === null ? '—' : `${(r.ctr * 100).toFixed(2)}%`;
    console.log(`${r.destination}:${r.destinationId}（${r.productId ?? unlistedLabel(r)}）表示 ${r.impressions}・クリック ${r.clicks}・率 ${ctr}・販売 ${months.map((m) => `${m} ${fmt(r.sales[m])}`).join(' / ')}`);
  }
  console.log('\n販売先ごとに取れる数字（取れないものは 0 と読まない）:');
  for (const [name, d] of Object.entries(funnel.destinations)) {
    console.log(`- ${name}: 販売先の閲覧＝${d.view}／手取＝${d.net}／販売記録 ${d.ledger.map((l) => `${l.month} ${l.state}${l.updatedAt ? `（${l.updatedAt} 取得）` : ''}`).join('・')}`);
  }
  console.log('数え方: 表示は販売先リンクの半分以上が 1 秒続けて見えた回数、クリックは横・下部・一覧を含む全リンク。report-note-funnel-efficiency は案内の箱が半分見えた瞬間に数え、横と下部を含まないので、同じ商品でも一致しない（2026-12-26 に内訳で照合。漏れではない）。');
  if (!funnel.rows.length) console.log('（行が無い。awaiting-data なら本番に届く前）');
}
