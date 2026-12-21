#!/usr/bin/env node
/**
 * site-width-census.mjs — 静的ビルドの全公開ページを 24 幅 × light/dark で読み取り専用に実測する。
 * 用途: 改修の前後で別ビルドを同じ条件で測り、横はみ出し・写真帯の溢れ・表/数式の局所スクロール・コントラスト不足を比べる。
 * 使い方: npm run site-width-census -- --base http://localhost:3025 --out .tmp/width-census/before [--extra-from-out out] [--resume]
 *   [--concurrency 6] [--limit N] [--paths /a,/b] [--widths 320,375] [--contrast-widths 375,993,1280] [--js]
 *   比較: npm run site-width-census -- --compare .tmp/width-census/before --out .tmp/width-census/after  → <out>/compare.md
 * 罠: 画像・外部ホスト・計測通信は全部遮断（レイアウトは CSS 依存）。既定は JS 無効で、dark クラスは読込後に evaluate で付ける。
 *   1 ページ 1 テーマを 1 回だけ読み込み、幅は setViewportSize で切り替える（再読込しない）。
 *   /404 と /__census-404__ は 404 を想定したページなので status ≥400 でも誤りにしない。
 *   コントラストは背景が画像/グラデ/不透明な祖先なしのものを「unresolved」に分けて数える（合否に混ぜない）。
 *   resume の粒度は URL × テーマ。エラー行は再実行で測り直す。末尾の未完 JSON 行は切り戻す。
 * exit 0=成立 / 1=対象ゼロ・実測ゼロ・取得失敗が支配的 / 2=base 到達不能・ブラウザ起動失敗。
 */
/* global console, process, URL, document, window, getComputedStyle, NodeFilter, setTimeout, fetch */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { guardBrowserLaunch, mergeLeanOptions } from '../lib/playwright-launch.mjs';
import { fetchFailDominant } from '../lib/inconclusive-gate.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { BLOCK } from './site-layout-census.mjs';

export const DEFAULT_WIDTHS = [320, 375, 389, 390, 400, 401, 576, 577, 639, 640, 641, 767, 768, 769, 899, 900, 992, 993, 1023, 1024, 1279, 1280, 1535, 1536];
export const THEMES = ['light', 'dark'];
export const CONTRAST_WIDTHS = [375, 993, 1280];
export const AREAS = ['共通', '資格一覧', '試験記事', '法令', '実務', '公的基準', 'ツール', 'テーマ'];
export const PROBE_404 = '/__census-404__';
const EXPECTED_ERROR_PATHS = new Set(['/404', PROBE_404]);
const HEIGHT = 844;

// ───────── 純粋ヘルパー ─────────
/** パスを正規化する（query/hash・index.html・.html・末尾スラッシュを除く。ルートは '/'）。 */
export function normalizePath(p) {
  let s = String(p).split('#')[0].split('?')[0];
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/{2,}/g, '/');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s || '/';
}

/** sitemap 由来と out 由来を正規化パスで重複排除。sitemap の表記（スラッシュ有無）を取得用に優先する。 */
export function mergePaths({ sitemap = [], outOnly = [], always = [] }) {
  const map = new Map();
  const fromSitemap = new Set(), fromOut = new Set();
  let duplicates = 0;
  const add = (raw, bucket) => {
    const n = normalizePath(raw);
    if (map.has(n)) duplicates++;
    else map.set(n, raw.split('#')[0]);
    if (bucket) bucket.add(n);
  };
  for (const p of sitemap) add(p, fromSitemap);
  for (const p of outOnly) {
    const n = normalizePath(p);
    if (!fromSitemap.has(n)) fromOut.add(n);
    add(p);
  }
  for (const p of always) add(p);
  const entries = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return {
    paths: entries.map(([norm, fetchPath]) => ({ path: norm, fetchPath })),
    counts: { fromSitemap: fromSitemap.size, outOnly: fromOut.size, duplicatesRemoved: duplicates, total: entries.length },
  };
}

/** 8 領域への分類。 */
export function classifyArea(path) {
  const segs = normalizePath(path).split('/').filter(Boolean);
  const [head] = segs;
  if (!head) return '共通';
  if (head === 'exam') return segs.length <= 2 ? '資格一覧' : '試験記事';
  if (head === 'laws') return '法令';
  if (head === 'practice') return '実務';
  if (head === 'standards') return '公的基準';
  if (head === 'tools') return 'ツール';
  if (head === 'topics') return 'テーマ';
  return '共通';
}

/** out/ 内の html ファイルの相対パスが対象か（_next・pagefind・_ 始まり・index.txt などを除く）。 */
export function isCandidateHtml(rel) {
  if (!/\.html$/.test(rel)) return false;
  const segs = rel.split('/');
  if (segs.some(s => s === '_next' || s === 'pagefind' || s.startsWith('_'))) return false;
  return true;
}
export const isRedirectHtml = html => /<meta[^>]+http-equiv=["']?refresh/i.test(html);

export function walkHtml(outDir) {
  return listFiles(outDir, { ext: '.html', skipDir: (_path, name) => name === '_next' || name === 'pagefind' })
    .map((full) => relative(outDir, full).split('\\').join('/'))
    .filter((rel) => isCandidateHtml(rel) && !isRedirectHtml(readFileSync(join(outDir, rel), 'utf8').slice(0, 4000)))
    .map((rel) => `/${rel}`);
}

// 色計算（[r,g,b,a]、r/g/b は 0-255、a は 0-1）
export function blend(fg, bg) {
  const a = fg[3] ?? 1;
  return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat(1);
}
const channel = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function contrastRatio(fg, bg) {
  const [a, b] = [luminance(fg), luminance(bg)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** 大きい文字: 24px 以上、または 18.66px 以上で太さ 700 以上。 */
export const isLargeText = (px, weight) => px >= 24 || (px >= 18.66 && weight >= 700);
export const contrastThreshold = (px, weight) => (isLargeText(px, weight) ? 3 : 4.5);
export const toHex = c => `#${c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** layers: 手前→奥の背景色。最後が不透明でなければ null（未解決）。 */
export function flattenLayers(layers) {
  if (!layers?.length || (layers.at(-1)[3] ?? 1) < 1) return null;
  let acc = layers.at(-1);
  for (let i = layers.length - 2; i >= 0; i--) acc = blend(layers[i], acc);
  return acc;
}
/** ブラウザから返った重複排除済みエントリを評価し、不合格と未解決を返す。 */
export function evaluateContrast(entries, limit = 30) {
  let checked = 0, unresolved = 0, pass = 0;
  const failures = [];
  for (const e of entries) {
    const n = e.count ?? 1;
    const bg = e.unresolved ? null : flattenLayers(e.layers);
    if (!bg) { unresolved += n; continue; }
    const fg = (e.fg[3] ?? 1) < 1 ? blend(e.fg, bg) : e.fg;
    const ratio = contrastRatio(fg, bg);
    checked += n;
    if (ratio < contrastThreshold(e.size, e.weight)) {
      if (failures.length < limit) failures.push({ path: e.path, text: e.text, fg: toHex(fg), bg: toHex(bg), ratio: Math.round(ratio * 100) / 100, size: e.size, weight: e.weight, count: n });
    } else pass += n;
  }
  return { checked, pass, unresolved, failures };
}

/** rows.jsonl の本文を読む。末尾の未完行だけ許容し、有効部分の本文を返す。 */
export function parseRowsText(text) {
  const lines = text.split('\n'), rows = [];
  let valid = '';
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    try { rows.push(JSON.parse(lines[i])); valid += `${lines[i]}\n`; }
    catch (e) { if (i !== lines.length - 1) throw e; return { rows, valid, truncated: true }; }
  }
  return { rows, valid, truncated: false };
}
export function readRowsFile(file, repair = false) {
  if (!existsSync(file)) return [];
  const { rows, valid, truncated } = parseRowsText(readFileSync(file, 'utf8'));
  if (repair && truncated) writeFileSync(file, valid);
  return rows;
}
export const rowKey = r => `${r.path}\t${r.theme}`;
export const latestRows = rows => [...new Map(rows.map(r => [rowKey(r), r])).values()];

// ───────── 集計 ─────────
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const bump = (obj, k, n = 1) => { obj[k] = (obj[k] ?? 0) + n; };
const localOver = m => (m.tables?.over ?? 0) + (m.katex?.over ?? 0);

export function summarize(allRows, meta = {}) {
  const rows = latestRows(allRows);
  const failed = [];
  let conditionsTotal = 0, successful = 0;
  const pageOv = { pages: new Set(), conditions: 0, byTheme: {}, byWidth: {}, examples: [] };
  const band = { pages: new Set(), frames: 0, byWidth: {}, totalBands: 0, totalThumbFrames: 0, totalOmitted: 0, examples: [] };
  const table = { pages: new Set(), frames: 0, byWidth: {}, tableFrames: 0, katexFrames: 0 };
  const con = { conditions: 0, checked: 0, unresolved: 0, failureCount: 0, groups: new Map() };
  const areas = Object.fromEntries(AREAS.map(a => [a, { pages: new Set(), conditions: 0, successful: 0, pageOverflowConditions: 0, bandOverflowFrames: 0, tableOverflowFrames: 0, contrastFailures: 0 }]));
  for (const r of rows) {
    const area = areas[r.area ?? classifyArea(r.path)];
    area.pages.add(r.path);
    const ws = r.plannedWidths ?? Object.keys(r.widths ?? {}).map(Number);
    conditionsTotal += ws.length; area.conditions += ws.length;
    if (r.error) { for (const w of ws) failed.push({ path: r.path, theme: r.theme, width: w, error: r.error }); continue; }
    for (const w of ws) {
      const m = r.widths?.[w];
      if (!m || m.error) { failed.push({ path: r.path, theme: r.theme, width: w, error: m?.error ?? '未計測' }); continue; }
      successful++; area.successful++;
      if (m.pageOverflow > 1) {
        pageOv.pages.add(r.path); pageOv.conditions++; area.pageOverflowConditions++;
        bump(pageOv.byTheme, r.theme); bump(pageOv.byWidth, w);
        if (pageOv.examples.length < 30) pageOv.examples.push({ path: r.path, theme: r.theme, width: w, px: m.pageOverflow });
      }
      band.totalBands += m.bands.total; band.totalThumbFrames += m.thumbs; band.totalOmitted += m.omitted;
      if (m.bands.over) {
        band.pages.add(r.path); band.frames += m.bands.over; area.bandOverflowFrames += m.bands.over; bump(band.byWidth, w, m.bands.over);
        if (band.examples.length < 20) band.examples.push({ path: r.path, theme: r.theme, width: w, ...m.bands.examples[0] });
      }
      const lo = localOver(m);
      table.tableFrames += m.tables?.over ?? 0; table.katexFrames += m.katex?.over ?? 0;
      if (lo) { table.pages.add(r.path); table.frames += lo; area.tableOverflowFrames += lo; bump(table.byWidth, w, lo); }
      if (m.contrast) {
        con.conditions++; con.checked += m.contrast.checked; con.unresolved += m.contrast.unresolved;
        for (const f of m.contrast.failures) {
          con.failureCount += f.count ?? 1; area.contrastFailures += f.count ?? 1;
          const key = `${r.theme}|${f.path}|${f.fg}|${f.bg}`;
          if (!con.groups.has(key)) con.groups.set(key, { theme: r.theme, component: f.path, fg: f.fg, bg: f.bg, pages: new Set(), count: 0, minRatio: f.ratio, examples: [] });
          const g = con.groups.get(key);
          g.pages.add(r.path); g.count += f.count ?? 1; g.minRatio = Math.min(g.minRatio, f.ratio);
          if (g.examples.length < 3 && !g.examples.some(e => e.path === r.path)) g.examples.push({ path: r.path, text: f.text, ratio: f.ratio, size: f.size });
        }
      }
    }
  }
  const groups = [...con.groups.values()].map(g => ({ ...g, pages: g.pages.size, _paths: undefined })).sort((a, b) => b.pages - a.pages || b.count - a.count);
  const probe = rows.find(r => r.path === PROBE_404 && r.theme === 'light');
  return {
    meta,
    pagesMeasured: new Set(rows.map(r => r.path)).size,
    conditions: { total: conditionsTotal, successful, failedCount: failed.length, failed },
    probe404Status: probe?.status ?? null,
    pageOverflow: { pages: pageOv.pages.size, conditions: pageOv.conditions, byTheme: pageOv.byTheme, byWidth: pageOv.byWidth, examples: pageOv.examples },
    bands: { pages: band.pages.size, framesOverflow: band.frames, byWidth: band.byWidth, totalBands: band.totalBands, totalThumbFrames: band.totalThumbFrames, totalOmitted: band.totalOmitted, examples: band.examples },
    tables: { pages: table.pages.size, frames: table.frames, tableFrames: table.tableFrames, katexFrames: table.katexFrames, byWidth: table.byWidth },
    contrast: { conditions: con.conditions, checked: con.checked, unresolved: con.unresolved, failureCount: con.failureCount, groupCount: groups.length, groups: groups.slice(0, 500) },
    areas: Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, { ...v, pages: v.pages.size }])),
  };
}

/** 2 つの rows 集合の比較（before → after）。 */
export function compareRows(beforeRows, afterRows) {
  const b = latestRows(beforeRows), a = latestRows(afterRows);
  const sb = summarize(b), sa = summarize(a);
  const frames = (rows, width) => {
    const m = new Map();
    for (const r of rows) {
      if (r.error) continue;
      const w = r.widths?.[width];
      if (w && !w.error) m.set(r.path, (m.get(r.path) ?? 0) + localOver(w));
    }
    return m;
  };
  const pathsOf = rows => new Set(rows.map(r => r.path));
  const pb = pathsOf(b), pa = pathsOf(a);
  const common = [...pb].filter(p => pa.has(p)).sort();
  const perUrl = [];
  for (const path of common) {
    const entry = { path };
    let changed = false;
    for (const w of [577, 993]) {
      const x = frames(b, w).get(path) ?? 0, y = frames(a, w).get(path) ?? 0;
      entry[`w${w}`] = { before: x, after: y, delta: y - x };
      if (x !== y) changed = true;
    }
    if (changed) perUrl.push(entry);
  }
  const keys = s => new Set(s.contrast.groups.map(g => `${g.theme}|${g.component}|${g.fg}|${g.bg}`));
  const kb = keys(sb);
  const newContrast = sa.contrast.groups.filter(g => !kb.has(`${g.theme}|${g.component}|${g.fg}|${g.bg}`));
  const metric = (name, f) => ({ name, before: f(sb), after: f(sa) });
  return {
    metrics: [
      metric('実測条件', s => s.conditions.successful), metric('失敗条件', s => s.conditions.failedCount),
      metric('pageOverflow>1 の条件', s => s.pageOverflow.conditions), metric('pageOverflow>1 のページ', s => s.pageOverflow.pages),
      metric('写真帯 溢れフレーム', s => s.bands.framesOverflow), metric('写真帯 総数', s => s.bands.totalBands),
      metric('帯なし設計フレーム', s => s.bands.totalOmitted), metric('サムネ枠 総数', s => s.bands.totalThumbFrames),
      metric('表/数式 局所溢れフレーム', s => s.tables.frames), metric('表/数式 局所溢れページ', s => s.tables.pages),
      metric('コントラスト不合格 件数', s => s.contrast.failureCount), metric('コントラスト不合格 グループ', s => s.contrast.groupCount),
    ],
    perUrl: perUrl.sort((x, y) => Math.abs(y.w993.delta) + Math.abs(y.w577.delta) - Math.abs(x.w993.delta) - Math.abs(x.w577.delta)),
    commonCount: common.length,
    onlyBefore: [...pb].filter(p => !pa.has(p)).sort(),
    onlyAfter: [...pa].filter(p => !pb.has(p)).sort(),
    newContrast,
  };
}

// ───────── レポート ─────────
const mdTable = (head, rowsArr) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rowsArr.map(r => `| ${r.join(' | ')} |`)].join('\n');
const byWidthLine = (obj, widths) => widths.filter(w => obj[w]).map(w => `${w}:${obj[w]}`).join(' ') || 'なし';

export function renderReport(s, widths = DEFAULT_WIDTHS) {
  const m = s.meta ?? {};
  const out = ['# サイト幅実測', ''];
  out.push(`- 対象ページ ${m.targetPages ?? s.pagesMeasured}（sitemap ${m.fromSitemap ?? '?'}・out のみ ${m.outOnly ?? '?'}・重複除去 ${m.duplicatesRemoved ?? '?'}）`);
  out.push(`- 条件 = ページ × 幅 × テーマ = ${s.conditions.total}・実測成功 ${s.conditions.successful}・失敗 ${s.conditions.failedCount}`);
  out.push(`- 404 プローブ（${PROBE_404}）の status: ${s.probe404Status ?? '未計測'}`);
  out.push('', '単位: 「条件」は URL×幅×テーマ、「フレーム」は条件内の要素の観測数（条件をまたいで足し上げ）。', '');
  out.push('## 領域別', '', mdTable(['領域', 'ページ', '条件', '成功', 'pageOverflow条件', '写真帯溢れ', '表/数式局所溢れ', 'コントラスト不合格'],
    AREAS.map(a => { const v = s.areas[a]; return [a, v.pages, v.conditions, v.successful, v.pageOverflowConditions, v.bandOverflowFrames, v.tableOverflowFrames, v.contrastFailures]; })));
  out.push('', '## ページ全体の横はみ出し（scrollWidth − innerWidth > 1）', '',
    `- ページ ${s.pageOverflow.pages}・条件 ${s.pageOverflow.conditions}`,
    `- テーマ別: ${Object.entries(s.pageOverflow.byTheme).map(([k, v]) => `${k}:${v}`).join(' ') || 'なし'}`,
    `- 幅別: ${byWidthLine(s.pageOverflow.byWidth, widths)}`);
  for (const e of s.pageOverflow.examples.slice(0, 15)) out.push(`  - ${e.path} (${e.theme}, ${e.width}px, +${e.px}px)`);
  out.push('', '## 写真帯（[data-thumb-band]）', '',
    `- 総数 ${s.bands.totalBands}・サムネ枠 ${s.bands.totalThumbFrames}・帯なし設計 ${s.bands.totalOmitted}`,
    `- 溢れ: ページ ${s.bands.pages}・フレーム ${s.bands.framesOverflow}`, `- 幅別: ${byWidthLine(s.bands.byWidth, widths)}`);
  for (const e of s.bands.examples.slice(0, 10)) out.push(`  - ${e.path} (${e.theme}, ${e.width}px) "${e.text}" ${e.scrollWidth}/${e.clientWidth}`);
  out.push('', '## 表・数式の局所スクロール（許容・別計上）', '',
    `- ページ ${s.tables.pages}・フレーム ${s.tables.frames}（.table-scroll ${s.tables.tableFrames} / .katex-display ${s.tables.katexFrames}）`, `- 幅別: ${byWidthLine(s.tables.byWidth, widths)}`);
  out.push('', '## コントラスト', '',
    `- 測定条件 ${s.contrast.conditions}・検査テキスト ${s.contrast.checked}・未解決（画像/グラデ/背景なし）${s.contrast.unresolved}・不合格 ${s.contrast.failureCount}・グループ ${s.contrast.groupCount}`, '');
  if (s.contrast.groups.length) {
    out.push(mdTable(['テーマ', '要素', 'fg', 'bg', 'ページ', '件数', '最小比', '例'],
      s.contrast.groups.slice(0, 60).map(g => [g.theme, `\`${g.component}\``, g.fg, g.bg, g.pages, g.count, g.minRatio, g.examples.map(e => `${e.path} "${e.text}"`).slice(0, 2).join('<br>')])));
  }
  out.push('', '## 失敗条件', '');
  if (!s.conditions.failedCount) out.push('なし');
  const byErr = new Map();
  for (const f of s.conditions.failed) { const k = `${f.path}|${f.theme}|${f.error}`; byErr.set(k, (byErr.get(k) ?? 0) + 1); }
  for (const [k, n] of [...byErr].slice(0, 100)) { const [p, t, e] = k.split('|'); out.push(`- ${p} (${t}) ×${n}: ${e}`); }
  return `${out.join('\n')}\n`;
}

export function renderCompare(c, labels = { before: 'before', after: 'after' }) {
  const out = ['# 幅実測の比較', '', `before = ${labels.before} / after = ${labels.after}`, '', '## 指標', '',
    mdTable(['指標', 'before', 'after', '差'], c.metrics.map(x => [x.name, x.before, x.after, x.after - x.before])),
    '', `## URL 別: 表/数式 局所溢れフレームの増減（577 / 993px・共通 ${c.commonCount} URL 中 変化あり ${c.perUrl.length}）`, ''];
  out.push(c.perUrl.length ? mdTable(['URL', '577 before→after', '993 before→after'], c.perUrl.slice(0, 200).map(e => [e.path, `${e.w577.before}→${e.w577.after} (${e.w577.delta >= 0 ? '+' : ''}${e.w577.delta})`, `${e.w993.before}→${e.w993.after} (${e.w993.delta >= 0 ? '+' : ''}${e.w993.delta})`])) : '変化なし');
  out.push('', `## 片側のみの URL`, '', `- before のみ ${c.onlyBefore.length}${c.onlyBefore.length ? `: ${c.onlyBefore.slice(0, 30).join(', ')}` : ''}`, `- after のみ ${c.onlyAfter.length}${c.onlyAfter.length ? `: ${c.onlyAfter.slice(0, 30).join(', ')}` : ''}`);
  out.push('', `## 新規のコントラスト不合格（after にだけある ${c.newContrast.length} グループ）`, '');
  if (c.newContrast.length) out.push(mdTable(['テーマ', '要素', 'fg', 'bg', 'ページ', '最小比', '例'], c.newContrast.slice(0, 60).map(g => [g.theme, `\`${g.component}\``, g.fg, g.bg, g.pages, g.minRatio, g.examples.map(e => e.path).slice(0, 2).join('<br>')])));
  else out.push('なし');
  return `${out.join('\n')}\n`;
}

export function runExitCode({ target, measured, failed, connectionError = false }) {
  if (connectionError) return 2;
  return !target || !measured || fetchFailDominant(failed, target) ? 1 : 0;
}

// ───────── ブラウザ内計測 ─────────
/** ブラウザ内だけで呼ぶ。1 幅分の測定。opts.contrast が真ならコントラストも測る。 */
export function measureInPage(opts) {
  const vis = el => {
    if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const doc = document.documentElement;
  const out = { pageOverflow: doc.scrollWidth - window.innerWidth };
  const over = el => el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 1;
  const sample = el => ({ text: el.textContent.trim().slice(0, 60), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
  const bands = [...document.querySelectorAll('[data-thumb-band], a[data-thumb] span.absolute.inset-x-0.bottom-0.truncate')].filter(vis);
  const overBands = bands.filter(over);
  out.bands = { total: bands.length, over: overBands.length, examples: overBands.slice(0, 3).map(sample) };
  out.thumbs = [...document.querySelectorAll('a[data-thumb]')].filter(vis).length;
  out.omitted = [...document.querySelectorAll('[data-thumb-band-omitted]')].filter(vis).length;
  const scroller = sel => {
    const els = [...document.querySelectorAll(sel)].filter(vis), o = els.filter(over);
    return { total: els.length, over: o.length, examples: o.slice(0, 3).map(sample) };
  };
  out.tables = scroller('.table-scroll');
  out.katex = scroller('.katex-display');
  if (!opts.contrast) return out;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgbaCache = new Map();
  const rgba = str => {
    if (rgbaCache.has(str)) return rgbaCache.get(str);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = str;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const v = [d[0], d[1], d[2], Math.round((d[3] / 255) * 1000) / 1000];
    rgbaCache.set(str, v);
    return v;
  };
  const resolved = new Map();
  // 背景: 不透明に届くまでの色層。画像/グラデに先に当たる・不透明に届かないなら unresolved。
  const resolve = el => {
    if (!el) return { unresolved: true, layers: [] };
    if (resolved.has(el)) return resolved.get(el);
    const cs = getComputedStyle(el);
    const opacityBad = Number(cs.opacity) < 1;
    let res;
    if (cs.backgroundImage !== 'none') res = { unresolved: true, layers: [] };
    else {
      const bg = rgba(cs.backgroundColor);
      if (bg[3] >= 1) res = { unresolved: false, layers: [bg] };
      else {
        const up = resolve(el.parentElement);
        res = bg[3] > 0 ? { unresolved: up.unresolved, layers: [bg, ...up.layers] } : up;
      }
    }
    res = { ...res, opacityBad: opacityBad || (el.parentElement ? resolve(el.parentElement).opacityBad : false) };
    resolved.set(el, res);
    return res;
  };
  const sig = el => {
    const parts = [];
    for (let n = el, i = 0; n && n !== document.body && i < 3; n = n.parentElement, i++) {
      const cls = [...n.classList].slice(0, 2).map(c => c.slice(0, 24)).join('.');
      parts.unshift(n.tagName.toLowerCase() + (cls ? `.${cls}` : ''));
    }
    return parts.join(' > ');
  };
  const visCache = new Map();
  const visible = el => { if (!visCache.has(el)) visCache.set(el, vis(el)); return visCache.get(el); };
  const entries = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent.trim();
    const el = node.parentElement;
    if (!text || !el || el.closest('svg,script,style,noscript,[hidden],[aria-hidden="true"]') || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const res = resolve(el);
    if (res.opacityBad) continue;
    const cs = getComputedStyle(el);
    const fg = rgba(cs.color), size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10) || 400;
    const path = sig(el);
    const key = JSON.stringify([path, fg, res.layers, res.unresolved, size, weight]);
    const hit = entries.get(key);
    if (hit) hit.count++;
    else if (entries.size < 3000) entries.set(key, { path, text: text.slice(0, 40), fg, layers: res.layers, unresolved: res.unresolved || !res.layers.length || res.layers.at(-1)[3] < 1, size, weight, count: 1 });
  }
  out.contrastEntries = [...entries.values()];
  return out;
}

// ───────── 取得 ─────────
async function fetchText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}
/** sitemap（index なら子も）を読み、base 上のパスに直す。 */
export async function loadSitemapPaths(base, getText = fetchText) {
  const seen = new Set(), paths = [];
  const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const visit = async url => {
    if (seen.has(url)) return;
    seen.add(url);
    const xml = await getText(url);
    if (!/<(?:\w+:)?(?:urlset|sitemapindex)\b/.test(xml)) throw new Error(`sitemap XML ではない: ${url}`);
    const isIndex = /<(?:\w+:)?sitemapindex\b/.test(xml);
    for (const m of xml.matchAll(/<(?:\w+:)?loc>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*<\/(?:\w+:)?loc>/gs)) {
      const u = new URL(decode(m[1].trim()), url);
      if (isIndex) await visit(new URL(u.pathname + u.search, base).href);
      else paths.push(u.pathname + u.search);
    }
  };
  await visit(new URL('/sitemap.xml', base).href);
  return paths;
}

async function measurePageTheme(browser, base, task, opts) {
  const origin = new URL(base).origin;
  const base0 = { url: new URL(task.fetchPath, base).href, path: task.path, theme: task.theme, area: classifyArea(task.path), plannedWidths: opts.widths };
  let context;
  try {
    context = await browser.newContext({ viewport: { width: opts.widths[0], height: HEIGHT }, deviceScaleFactor: 1, javaScriptEnabled: opts.js, colorScheme: task.theme, serviceWorkers: 'block', locale: 'ja-JP' });
    await context.route('**/*', route => {
      const req = route.request(), u = req.url();
      if (BLOCK.test(u) || req.resourceType() === 'image' || new URL(u).origin !== origin) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    const response = await page.goto(base0.url, { waitUntil: 'load', timeout: 45000 });
    const status = response?.status() ?? null;
    const expected = EXPECTED_ERROR_PATHS.has(task.path);
    const row = { ...base0, status };
    if (!status || (status >= 400 && !expected)) return { ...row, error: `HTTP ${status}` };
    // JS 無効のページでは addStyleTag がページを閉じる（2026-12-21 実測）。evaluate で style 要素を足す
    await page.evaluate(css => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }, '*,*::before,*::after{content-visibility:visible!important;scroll-behavior:auto!important;transition:none!important;animation:none!important}');
    await page.evaluate(dark => { document.documentElement.classList.toggle('dark', dark); }, task.theme === 'dark');
    // JS 無効のページではページ側のタイマーが動かず fonts.ready の待ちが終わらないことがある。待ちの上限は Node 側で持つ
    await Promise.race([page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => false), new Promise(r => setTimeout(r, 15000))]);
    row.title = await page.title();
    row.hasMain = await page.evaluate(() => Boolean(document.querySelector('main')));
    if (!row.hasMain && !expected) return { ...row, error: '<main> が無い' };
    row.widths = {};
    for (const w of opts.widths) {
      try {
        await page.setViewportSize({ width: w, height: HEIGHT });
        const contrast = opts.contrastWidths.includes(w);
        const m = await page.evaluate(measureInPage, { contrast });
        if (m.contrastEntries) { m.contrast = evaluateContrast(m.contrastEntries); delete m.contrastEntries; }
        row.widths[w] = m;
      } catch (e) { row.widths[w] = { error: e.message }; }
    }
    return row;
  } catch (e) {
    return { ...base0, status: null, error: e.message };
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

const parseList = (s, f = Number) => String(s).split(',').map(x => x.trim()).filter(Boolean).map(f);

export async function main(argv = process.argv.slice(2)) {
  const flags = parseCliArgs({
    help: { type: 'boolean' }, base: { type: 'string', default: 'http://localhost:3025' }, out: { type: 'string' },
    resume: { type: 'boolean' }, concurrency: { type: 'integer', default: 6 }, limit: { type: 'integer', default: 0 },
    paths: { type: 'string', default: '' }, widths: { type: 'string', default: DEFAULT_WIDTHS.join(',') },
    'contrast-widths': { type: 'string', default: CONTRAST_WIDTHS.join(',') }, 'extra-from-out': { type: 'string', default: '' },
    compare: { type: 'string', default: '' }, js: { type: 'boolean' },
  }, argv);
  if (flags.help) {
    console.log('Usage: npm run site-width-census -- --base URL --out DIR [--resume] [--concurrency 6] [--limit N] [--paths /a,/b] [--widths 320,375] [--contrast-widths 375,993,1280] [--extra-from-out out] [--js]\n       npm run site-width-census -- --compare BEFORE_DIR --out AFTER_DIR');
    return 0;
  }
  if (!flags.out) throw new Error('--out が必要');
  const dir = resolve(flags.out);
  mkdirSync(dir, { recursive: true });
  if (flags.compare) {
    const before = readRowsFile(join(resolve(flags.compare), 'rows.jsonl')), after = readRowsFile(join(dir, 'rows.jsonl'));
    if (!before.length || !after.length) { console.log(`比較不成立: before ${before.length} 行・after ${after.length} 行`); return 1; }
    writeFileSync(join(dir, 'compare.md'), renderCompare(compareRows(before, after), { before: resolve(flags.compare), after: dir }));
    console.log(`compare.md を書いた（before ${before.length} 行・after ${after.length} 行）`);
    return 0;
  }
  const widths = parseList(flags.widths), contrastWidths = parseList(flags.contrastWidths);
  if (!widths.length || widths.some(w => !Number.isInteger(w) || w < 200) || flags.concurrency < 1 || flags.limit < 0) throw new Error('widths/concurrency/limit が不正');
  const file = join(dir, 'rows.jsonl');
  if (!flags.resume && existsSync(file)) throw new Error('rows.jsonl が既存。--resume か別の --out を使ってください');
  const finish = (rows, targetTasks, meta, error = null, connectionError = false) => {
    const summary = summarize(rows, meta);
    const okTasks = latestRows(rows).filter(r => !r.error).length;
    const failedTasks = latestRows(rows).length - okTasks + Math.max(0, targetTasks - latestRows(rows).length);
    writeFileSync(join(dir, 'summary.json'), `${JSON.stringify({ ...summary, error, connectionError }, null, 2)}\n`);
    writeFileSync(join(dir, 'report.md'), renderReport(summary, widths));
    console.log(`対象ページ ${meta.targetPages ?? 0}・タスク（ページ×テーマ）${targetTasks}・実測成功タスク ${okTasks}・失敗 ${failedTasks}・条件 成功 ${summary.conditions.successful}/${summary.conditions.total}`);
    return runExitCode({ target: targetTasks, measured: summary.conditions.successful, failed: failedTasks, connectionError });
  };

  let sitemapPaths = [], outOnly = [];
  if (flags.paths) sitemapPaths = parseList(flags.paths, String);
  else {
    try { sitemapPaths = await loadSitemapPaths(flags.base); }
    catch (e) { console.error(`sitemap 取得不能: ${e.message}`); return finish([], 0, {}, e.message, true); }
  }
  if (flags.extraFromOut) outOnly = walkHtml(resolve(flags.extraFromOut));
  const merged = mergePaths({ sitemap: sitemapPaths, outOnly, always: flags.paths ? [] : ['/search', '/404', PROBE_404] });
  let pages = merged.paths;
  if (flags.limit) pages = pages.slice(0, flags.limit);
  const meta = { targetPages: pages.length, fromSitemap: merged.counts.fromSitemap, outOnly: merged.counts.outOnly, duplicatesRemoved: merged.counts.duplicatesRemoved, widths, themes: THEMES, js: Boolean(flags.js), base: flags.base };
  writeFileSync(join(dir, 'urls.json'), `${JSON.stringify({ ...meta, paths: pages }, null, 2)}\n`);
  console.log(`対象ページ ${pages.length}（sitemap ${meta.fromSitemap}・out のみ ${meta.outOnly}・重複除去 ${meta.duplicatesRemoved}）`);

  const old = flags.resume ? latestRows(readRowsFile(file, true)) : [];
  const results = new Map(old.map(r => [rowKey(r), r]));
  const tasks = pages.flatMap(p => THEMES.map(theme => ({ ...p, theme })));
  const pending = tasks.filter(t => { const r = results.get(rowKey(t)); return !r || r.error; });
  if (!pending.length) return finish([...results.values()].filter(r => tasks.some(t => rowKey(t) === rowKey(r))), tasks.length, meta);

  let browser;
  try { guardBrowserLaunch(); const { chromium } = await import('playwright'); browser = await chromium.launch(mergeLeanOptions({ headless: true })); }
  catch (e) { console.error(`ブラウザ起動失敗: ${e.message}`); return finish([...results.values()], tasks.length, meta, e.message, true); }
  let cursor = 0, done = 0;
  const opts = { widths, contrastWidths, js: Boolean(flags.js) };
  const worker = async () => {
    while (cursor < pending.length) {
      const task = pending[cursor++];
      const row = await measurePageTheme(browser, flags.base, task, opts);
      appendFileSync(file, `${JSON.stringify(row)}\n`);
      results.set(rowKey(row), row);
      if (++done % 50 === 0) console.log(`進捗 ${done}/${pending.length}`);
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(flags.concurrency, pending.length) }, worker)); }
  finally { await browser.close(); }
  const wanted = new Set(tasks.map(rowKey));
  return finish([...results.values()].filter(r => wanted.has(rowKey(r))), tasks.length, meta);
}

if (isCliEntry(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(e => { console.error(e.message); console.log('対象 0・実測 0（検査不成立）'); process.exitCode = 1; });
}
