#!/usr/bin/env node
// check-exam-facts-in-articles.mjs — 記事本文の試験日・合格率を正本と照らす（DN-1177）
// 正本: 試験日 = config/exam-calendar.json、合格率 = config/exam-stats.json。
// 本文（content/site/**/article.mdx）は手書きで、正本と違う値を一般には検出できない（check-exam-calendar は既知の誤記の形だけ）。
// ここは「年度が読め・段階が読め・正本にその年度の値がある」数字だけを照合する（拾い方は scripts/lib/exam-fact-extract.mjs）。
//   - 年度を明記した過去の値（正本にない年度）・読み取れない数字は照合せず、理由別に件数を出す（黙って落とさない）
//   - 照合 0 件は検査不成立（exit 1）。違反があれば exit 1
// 罠: 正本にない年度は照合対象外なので、試験後に結果が公表されたのに exam-stats が前年度のままだと、
//     本文が正しくても誤りでも検出されない（「正本にない年度」の件数が増えたら正本の更新漏れを疑う）。
//     年度更新で先に直すのは config/exam-calendar.json / exam-stats.json。
// 使い方: node scripts/checks/check-exam-facts-in-articles.mjs [--list]（--list は照合対象外の内訳も出す）
import { readJson } from '../lib/json-io.mjs';
import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listSiteMdx } from '../lib/mdx-files.mjs';
import { checkExamDates, checkPassRates } from '../lib/exam-fact-extract.mjs';
import { createOutput, isCliEntry, runAsCli } from '../lib/cli-run.mjs';


export async function run({ argv = process.argv.slice(2), quiet = false } = {}) {
  const out = createOutput({ quiet });
  const verbose = argv.includes('--list');
  const calendar = readJson(ROOT, datasetPath('config.exam-calendar'));
  const stats = readJson(ROOT, datasetPath('config.exam-stats'));
  const examIds = new Set([...Object.keys(calendar.exams ?? {}), ...Object.keys(stats.exams ?? {})]);
  const files = listSiteMdx({ articleOnly: true });
  const tot = { date: { picked: 0, checked: 0, v: [], skipped: {} }, rate: { picked: 0, checked: 0, v: [], skipped: {} } };
  const add = (t, r, file) => {
    t.picked += r.picked;
    t.checked += r.checked;
    for (const v of r.violations) t.v.push({ file, ...v });
    for (const [k, n] of Object.entries(r.skipped)) t.skipped[k] = (t.skipped[k] ?? 0) + n;
  };
  for (const abs of files) {
    const rel = relative(`${ROOT}/content/site`, abs).split(sep).join('/');
    const dir = rel.split('/')[0];
    const text = readFileSync(abs, 'utf8');
    add(tot.date, checkExamDates({ text, dir, calendar }), rel);
    const title = /^title:\s*(.+)$/m.exec(text)?.[1] ?? '';
    add(tot.rate, checkPassRates({ text, dir, stats, examIds, title }), rel);
  }
  out.log(`[check-exam-facts-in-articles] 記事 ${files.length} 本を走査`);
  for (const [name, t] of [['試験日', tot.date], ['合格率', tot.rate]]) {
    out.log(`  ${name}: 拾った ${t.picked} 件 / 照合 ${t.checked} 件 / 違反 ${t.v.length} 件 / 照合対象外 ${t.picked - t.checked} 件`);
    if (verbose) for (const [k, n] of Object.entries(t.skipped)) out.log(`      対象外: ${k} ${n} 件`);
  }
  let code = 0;
  if (tot.date.checked === 0 || tot.rate.checked === 0) {
    out.error('NG: 照合 0 件（検査不成立。拾い方か正本の構造が変わっていないか確認）');
    code = 1;
  }
  const violations = [...tot.date.v.map((v) => ({ ...v, what: '試験日' })), ...tot.rate.v.map((v) => ({ ...v, what: '合格率' }))];
  if (violations.length) {
    out.error('NG: 正本と食い違う記述');
    for (const v of violations) {
      const exp = Array.isArray(v.expected) ? v.expected.join(' / ') : v.expected;
      out.error(`- ${v.what} content/site/${v.file}:${v.line} 本文「${v.text}」${v.found ? `(${v.found})` : ''} 正本: ${exp} [${v.examId ?? v.examIds?.join(',')}]`);
    }
    code = 1;
  }
  if (code === 0) out.log('OK');
  return out.result(code);
}

if (isCliEntry(import.meta.url)) runAsCli(run);
