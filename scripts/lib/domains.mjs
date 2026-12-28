/**
 * domains.mjs — 事業の領域（ドメイン）の正本 `config/domains.json` を読む唯一の実装。
 *
 * サイドバーの並び・バックログの [領域:]・スケジュール・スキル/エージェントの frontmatter `domain:`・
 * 文書の割り当て（documents＝パス接頭辞、長い一致が優先）は全てここを経由して領域 id に解決する。
 * 画面の根拠の文書（pageDocuments＝画面のパス→文書、長い一致が優先）も ここで引く（管理画面の見出しの右の「文書」）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { datasetPath } from './datasets.mjs';
import { matchPageDocuments } from './page-documents.mjs';

export const DOMAINS_PATH = datasetPath('config.domains');

export function loadDomains(root) {
  return JSON.parse(readFileSync(join(root, DOMAINS_PATH), 'utf8'));
}

/** 領域 id → 定義。ラベル（例「商品」）でも引ける（バックログは日本語で書くため）。 */
export function domainIndex(cfg) {
  const byKey = new Map();
  for (const d of cfg.domains) {
    byKey.set(d.id, d);
    byKey.set(d.label, d);
  }
  return byKey;
}

/** 文書パス（リポジトリ相対）→ 領域 id。一致しなければ null。 */
export function documentDomain(cfg, path) {
  const p = path.split('\\').join('/');
  let best = null;
  for (const [key, id] of Object.entries(cfg.documents ?? {})) {
    const hit = key.endsWith('/') ? p.startsWith(key) : p === key;
    if (hit && (!best || key.length > best.key.length)) best = { key, id };
  }
  return best?.id ?? null;
}

/** 画面のパス（クエリを除く）→ その画面の根拠の文書（判定は page-documents.mjs の 1 か所）。一致しなければ空の配列。 */
export function pageDocuments(cfg, pathname) {
  return matchPageDocuments(cfg.pageDocuments, pathname);
}

/** frontmatter の `domain:` を読む（無ければ null）。 */
export function frontmatterDomain(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const line = m?.[1].split(/\r?\n/).find((l) => /^domain:/.test(l));
  return line ? line.slice('domain:'.length).trim() : null;
}

/** 左メニュー（sidebar）と画面の台帳（domains[].nav）の食い違い。台帳の画面はメニューにちょうど 1 回ずつ置く（純関数）。 */
export function sidebarErrors(cfg) {
  const errors = [];
  const screens = new Set(cfg.domains.flatMap((d) => (d.nav ?? []).map((v) => v.href)));
  const placed = (cfg.sidebar ?? []).flatMap((g) => g.items.flatMap((i) => i.screens));
  for (const href of new Set(placed)) {
    if (!screens.has(href)) errors.push(`sidebar: ${href} が domains[].nav に無い`);
    if (placed.filter((h) => h === href).length > 1) errors.push(`sidebar: ${href} が 2 回ある`);
  }
  for (const href of screens) if (!placed.includes(href)) errors.push(`sidebar: ${href} がメニューのどこにも無い（画面へ辿れない）`);
  return errors;
}
