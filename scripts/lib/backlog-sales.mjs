// 直近の販売台帳だけを参照し、未取得月の売上を推計しない。
import { datasetPath } from './datasets.mjs';
import { readJsonIf } from './json-io.mjs';
import { REPO_ROOT } from './repository-paths.mjs';
import { saleEvidence } from './backlog-priority.mjs';

export function recentSales(today) {
  const [year, m] = today.split('-').map(Number);
  const ledgers = [];
  for (let i = 0; i < 3; i++) {
    const month = new Date(Date.UTC(year, m - 1 - i, 1)).toISOString().slice(0, 7);
    const ledger = readJsonIf(REPO_ROOT, datasetPath('business.product-sales', { month }));
    if (ledger) {
      if (ledger.month !== month) throw new Error('販売台帳の年月不一致 ' + month);
      ledgers.push(ledger);
    }
  }
  return saleEvidence(ledgers);
}
