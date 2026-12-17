#!/usr/bin/env node
// npm run report-agent-usage -- [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--outcomes] [--json] — サブエージェントの起動の記録（~/.claude/usage-log/・hook の record-usage が書く）を集計する。
// エージェントごとの回数・型を省略した呼び出しの割合（general-purpose の明示指定は区別）・呼び出しで明示した model と effort の内訳を出す。読み手は DN-1246（2026-12-16 の前後比較）。
// 罠: 記録はリポジトリの外（DOBOKU_USAGE_LOG_DIR か ~/.claude/usage-log）にあり CI には無い。model・effort・typed は 2026-11-23 以降の記録にだけある
// （それより前は「不明」に数える）。明示が null のときは定義の frontmatter か CLAUDE_CODE_SUBAGENT_MODEL が効いている。
// --outcomes は端末に残る実行記録（~/.claude/projects）から、実際に動いたモデル・所要・出力量・道具の失敗を数える。出すのは数だけで、本文や指示文は出さない。
// 罠: 実行記録は 1 週間ほどで消えるので、月をまたぐ比較には使えない。道具の失敗には、検査が違反を見つけて exit 1 を返した正常な回も入る。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { jstDayOf } from '../lib/jst-date.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { median } from '../lib/stats.mjs';

/** 純関数。records は usage-log の 1 行ずつ。{ agents, total, untyped, models, efforts } */
export function summarizeAgentUsage(records, { since = '', until = '9999' } = {}) {
  // since・until は両端を含む日本時間の日付。起動の記録がない日を稼働ゼロと断定しない。
  const days = new Set();
  const rows = records.filter((r) => {
    if (r?.kind !== 'agent' || !r.at) return false;
    const day = jstDayOf(r.at);
    if (day < since || day > until) return false;
    days.add(day);
    return true;
  });
  const dates = [...days].sort();
  const span = since && until !== '9999' ? 1 + (Date.parse(until) - Date.parse(since)) / 86400000 : null;
  const count = (key) => rows.reduce((m, r) => m.set(key(r), (m.get(key(r)) ?? 0) + 1), new Map());
  const sorted = (m) => [...m].sort((a, b) => b[1] - a[1]);
  return {
    total: rows.length,
    coverage: { first: dates[0] ?? null, last: dates.at(-1) ?? null, activeDays: dates.length, requestedDays: span },
    agents: sorted(count((r) => r.name)),
    untyped: rows.filter((r) => r.typed === false || (r.typed === undefined && r.name === 'general-purpose')).length,
    models: sorted(count((r) => ('model' in r ? r.model ?? '明示なし' : '不明（11-23 より前）'))),
    efforts: sorted(count((r) => ('effort' in r ? r.effort ?? '明示なし' : '不明（11-23 より前）'))),
  };
}

function readRecords(dir) {
  if (!existsSync(dir)) throw new Error(`記録の置き場が無い: ${dir}`);
  const out = [];
  for (const f of readdirSync(dir).filter((n) => /^doboku-note-\d{4}-\d{2}\.jsonl$/.test(n))) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* 壊れた行は数えない */ }
    }
  }
  return out;
}

/** 純関数。1 体分の実行記録（JSONL の行の配列）から、モデル・所要・出力量・道具の失敗を数える。応答が無い記録は null */
export function transcriptOutcome(type, lines) {
  const messages = new Map();
  const times = [];
  let model = null, tools = 0, failed = 0, bareCd = 0;
  for (const o of lines) {
    if (o.timestamp) times.push(Date.parse(o.timestamp));
    const content = Array.isArray(o.message?.content) ? o.message.content : [];
    if (o.type === 'assistant' && o.message?.id) {
      // 1 回の応答は複数行に分かれ、usage は同じ id で繰り返される。id ごとに最後の値だけを数える
      messages.set(o.message.id, o.message.usage?.output_tokens ?? 0);
      if (o.message.model && o.message.model !== '<synthetic>') model = o.message.model;
      tools += content.filter((c) => c.type === 'tool_use').length;
    }
    for (const c of content) {
      if (c.type !== 'tool_result' || !c.is_error) continue;
      failed++;
      if (JSON.stringify(c.content ?? '').includes('BLOCK: 括弧の外の cd')) bareCd++;
    }
  }
  if (!messages.size) return null;
  return {
    type, model, at: new Date(Math.min(...times)).toISOString(), minutes: (Math.max(...times) - Math.min(...times)) / 60000,
    output: [...messages.values()].reduce((a, b) => a + b, 0), tools, failed, bareCd,
  };
}

/** 純関数。エージェント×モデルごとに束ねる */
export function summarizeOutcomes(rows, { since = '', until = '9999' } = {}) {
  const inRange = rows.filter((r) => { const d = jstDayOf(r.at); return d >= since && d <= until; });
  const groups = new Map();
  for (const r of inRange) {
    const key = `${r.type} ${r.model ?? '不明'}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const sum = (list, k) => list.reduce((a, r) => a + r[k], 0);
  const days = inRange.map((r) => jstDayOf(r.at)).sort();
  return {
    total: inRange.length, first: days[0] ?? null, last: days.at(-1) ?? null,
    tools: sum(inRange, 'tools'), failed: sum(inRange, 'failed'), bareCd: sum(inRange, 'bareCd'), bareCdRuns: inRange.filter((r) => r.bareCd).length,
    groups: [...groups].map(([name, list]) => ({
      name, runs: list.length, medianMinutes: Number(median(list.map((r) => r.minutes)).toFixed(1)), medianOutput: Math.round(median(list.map((r) => r.output))), output: sum(list, 'output'), tools: sum(list, 'tools'), failed: sum(list, 'failed'),
    })).sort((a, b) => b.output - a.output),
  };
}

function readTranscripts(root) {
  const rows = [];
  let unreadable = 0;
  const projects = existsSync(root) ? readdirSync(root).filter((n) => n.includes('-doboku-note')) : [];
  const metas = projects.flatMap((n) => readdirSync(join(root, n), { recursive: true })
    .filter((p) => p.includes('/subagents/') && p.endsWith('.meta.json')).map((p) => join(root, n, p)));
  for (const metaPath of metas) {
    try {
      const { agentType } = JSON.parse(readFileSync(metaPath, 'utf8'));
      const lines = readFileSync(metaPath.replace(/\.meta\.json$/, '.jsonl'), 'utf8').split('\n').filter(Boolean)
        .flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); // 実行中の記録は末尾の行が途中で切れる
      const r = transcriptOutcome(agentType ?? '不明', lines);
      if (r) rows.push(r); else unreadable++;
    } catch { unreadable++; }
  }
  return { rows, unreadable };
}

function printOutcomes(args) {
  const { rows, unreadable } = readTranscripts(process.env.DOBOKU_TRANSCRIPT_DIR || join(homedir(), '.claude', 'projects'));
  const s = summarizeOutcomes(rows, args);
  if (s.total === 0) { console.error(`report-agent-usage: 期間内の実行記録が 0 件（集計不成立・読めない記録 ${unreadable} 件）`); process.exitCode = 1; return; }
  if (args.json) { process.stdout.write(JSON.stringify({ ...s, unreadable }, null, 2) + '\n'); return; }
  console.log(`実行記録（JST）: ${s.first}〜${s.last}・${s.total} 体（読めない・消えた記録 ${unreadable} 件）`);
  console.log(`道具の呼び出し ${s.tools} 回・失敗 ${s.failed} 回（${((s.failed / Math.max(1, s.tools)) * 100).toFixed(1)}%）・うち括弧の外の cd ${s.bareCd} 回（${s.bareCdRuns} 体）`);
  for (const g of s.groups) console.log(`  ${g.name}  ${g.runs} 体・中央 ${g.medianMinutes} 分・出力の中央 ${g.medianOutput}・道具の失敗 ${g.failed}/${g.tools}`);
}

function main() {
  const args = parseCliArgs({ since: { type: 'string', default: '' }, until: { type: 'string', default: '9999' }, outcomes: { type: 'boolean' }, json: { type: 'boolean' } });
  if (args.outcomes) { printOutcomes(args); return; }
  const dir = process.env.DOBOKU_USAGE_LOG_DIR || join(homedir(), '.claude', 'usage-log');
  const s = summarizeAgentUsage(readRecords(dir), args);
  if (s.total === 0) { console.error(`report-agent-usage: 期間（${args.since || '最初'}〜${args.until}）の起動の記録が 0 件（集計不成立）`); process.exitCode = 1; return; }
  if (args.json) { process.stdout.write(JSON.stringify(s, null, 2) + '\n'); return; }
  const { first, last, activeDays, requestedDays } = s.coverage;
  console.log(`起動記録あり（JST）: ${first}〜${last} の ${activeDays} 日分${requestedDays ? ' / 指定 ' + requestedDays + ' 日間' : ''}`);
  if (requestedDays && activeDays < requestedDays) console.error('注意: 記録のない日があります。端末移行や欠測の有無を確認してから比較してください。');
  console.log(`report-agent-usage: 起動 ${s.total} 回・型なし ${s.untyped} 回（${((s.untyped / s.total) * 100).toFixed(1)}%）・エージェント ${s.agents.length} 種`);
  console.log(`  model の明示: ${s.models.map(([k, v]) => `${k} ${v}`).join('・')}`);
  console.log(`  effort の明示: ${s.efforts.map(([k, v]) => `${k} ${v}`).join('・')}`);
  for (const [name, n] of s.agents) console.log(`  ${String(n).padStart(4)}  ${name}`);
}

if (isCliEntry(import.meta.url)) main();
