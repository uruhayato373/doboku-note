/** 検索の日次監視の入力（台帳 gsc.daily・ga4.daily・gsc.search-decisions・config.search-monitor）を読む。依存ゼロ。 */
import { readDataset, readDatasetIf } from './dataset-io.mjs';
import { loadRegistry } from './qualification-registry.mjs';
import { qualificationShortLabel } from './qualification-names.mjs';
import { judge, scopeLabel } from './search-monitor.mjs';

export function loadSearchMonitor(root) {
  return {
    config: readDataset(root, 'config.search-monitor'),
    gsc: readDatasetIf(root, 'gsc.daily'),
    ga4: readDatasetIf(root, 'ga4.daily'),
    decisions: readDatasetIf(root, 'gsc.search-decisions'),
  };
}

/** 判定を 1 回。履歴が無ければ state=unknown（例外にしない） */
export function judgeFromRoot(root, opts = {}) {
  const { config, ...input } = loadSearchMonitor(root);
  return judge(input, config, opts);
}

/** 母集団の表示名。資格の入口は正本（qualification-registry）の短い名前で出す */
export function scopeLabeler(root) {
  const registry = loadRegistry(root);
  return (scope) => (scope.startsWith('segment:exam/') ? qualificationShortLabel(registry, scope.slice('segment:exam/'.length)) : scopeLabel(scope));
}
