#!/usr/bin/env node
/**
 * report-psi-regression.mjs — PSI 計測履歴から、重大度の付与と回帰（直近 5 バッチの中央値）を決める（旧 performance-auditor の判定を移した・DN-1242）
 * ---------------------------------------------------------------------------
 * しきい値違反そのもの（field の実害・lab の改善余地・取得失敗率）は scripts/search/psi-threshold-check.mjs（npm run psi-audit:check）が持つ。
 * こちらは履歴を読み、次を機械で決める。改善案の文章化（何を直すか）は出力の JSON を親が読んで行う。
 *
 * 重大度（原則: field で実害を判定し lab で原因を診断する。真実源 measurement-incidents.md「2026-07-27: lab と field の判定原則」）
 *   Critical … field の LCP / INP / CLS のどれかが AVERAGE / SLOW。唯一の根拠は field。lab の単発値では立てない
 *   High     … field が無い（判定材料なし）のに lab の違反か回帰がある。「実害なし」と読ませない
 *   Medium   … field が FAST のときの lab の違反と回帰（改善余地であって障害ではない）
 * 回帰: その URL×strategy の値が存在するバッチだけを集め、直近 5 件の中央値を、その前（最大 5 件）の中央値と比べる。
 *   Performance が 10 以上低下 / LCP が 500ms 以上増加 / CLS が 0.05 以上増加。
 *   直近が 3 件未満・前が 2 件未満なら「判定不能」と数える（「劣化なし」と書かない）。
 * 欠測: バッチごとの計測数が config/psi-urls.txt の URL 数に満たない・error の行を数える（欠測率の把握）。
 * LCP 要素: lcp_element.snippet から打ち手の分岐（lazy な画像 / eager な画像 / テキスト / 不明）を付ける。
 *
 * 使い方: node scripts/reports/report-psi-regression.mjs [--root <repo>] [--json]
 * exit: 0=Critical なし / 1=Critical あり / 2=検査不成立（判定できた計測が 0 件）
 * ---------------------------------------------------------------------------
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { datasetDir, datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { exitCodeOf, readJsonOrNull } from '../lib/run-audit.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { buildPsiReport } from '../lib/psi-report.mjs';

const TAG = '[report-psi-regression]';

export function readPsiBatches(root) {
  const dir = join(root, datasetDir('psi.batch'));
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/.test(f)).sort()
    .map((file) => ({ file, results: readJsonOrNull(join(dir, file))?.results ?? [] }));
}

export function countExpectedUrls(root) {
  const p = join(root, datasetPath('config.psi-urls'));
  if (!existsSync(p)) return 0;
  return readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).length;
}

const isMain = isCliEntry(import.meta.url);
if (isMain) {
  const args = parseCliArgs({ root: { type: 'string' }, json: { type: 'boolean' } });
  const root = args.root ?? REPO_ROOT;
  const cfg = readJsonOrNull(join(root, datasetPath('config.psi-config')));
  const batches = readPsiBatches(root);
  const r = buildPsiReport({ batches, thresholds: cfg?.thresholds, expectedUrls: countExpectedUrls(root) });
  const code = exitCodeOf({ checked: r.judged, fail: r.counts.Critical > 0 ? ['critical'] : [] });
  if (args.json) console.log(JSON.stringify({ check: 'psi-regression', batches: batches.length, ...r, exit: code }, null, 2));
  else {
    for (const i of r.items) {
      const parts = [...i.fieldBad.map((m) => `field ${m} が不良`), ...i.labIssues, ...i.regressions.map((g) => `回帰 ${g.metric} ${g.before}→${g.after}`)];
      console.log(`${TAG} ${i.severity} ${i.url} (${i.strategy}) field=${i.fieldState}: ${parts.join(' / ')}｜LCP要素=${i.lcp.kind}`);
    }
    if (r.missing.length) console.log(`${TAG} 欠測 ${r.missing.length} バッチ×strategy（例 ${r.missing[0].file} ${r.missing[0].strategy}: ${r.missing[0].measured}/${r.missing[0].expected}）`);
    console.log(`${TAG} バッチ ${batches.length} 本・系列 ${r.judged}（回帰判定不能 ${r.unjudgeable}）・Critical ${r.counts.Critical} / High ${r.counts.High} / Medium ${r.counts.Medium}`);
    if (code === 2) console.error(`${TAG} 検査不成立: 判定できた計測が 0 件`);
  }
  process.exit(code);
}
