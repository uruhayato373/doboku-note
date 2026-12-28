#!/usr/bin/env node
/**
 * check-domains.mjs — 領域（ドメイン）の正本と、それを参照する側の整合を検査する。
 *
 *   1. config/domains.json の id / label が重複なく揃っている
 *   2. 全スキル（.claude/skills/<cat>/<name>/SKILL.md）と全エージェント（.claude/agents/*.md）の
 *      frontmatter に domain: があり、正本の id である
 *   3. docs/**（reviews・handoffs を除く）と .claude/knowledge/reference/*.md が documents で
 *      ちょうど1つの領域に解決できる
 *   4. 各領域のサイドバー画面（nav）の種類が navKinds にあり、URL の画面（tools/admin-app/src/app 配下の page.tsx）が実在する。
 *      左メニュー（sidebar）が nav の画面をちょうど 1 回ずつ置いている
 *   5. pageDocuments（画面→根拠の文書）の画面が実在し、文書が実在し、docs/**（reviews・handoffs を除く）の文書がどれか 1 つ以上の画面に結ばれている
 *      （設計・戦略の文書は管理画面から辿れないと意味がない・2026-11-02 運営者）
 *   6. 年間ロードマップの設定（annual-roadmap.json）が期間と買い場の週数だけを持つ（重点はバックログの [時期:]）
 *   7. 担当（scripts/lib/domain-roles.mjs）: 各領域の roles（決める・判断の場・空白の担い手）、docs/strategy・marketing・products の
 *      持ち主（documentStewards）、記事の型の持ち主（contentStewards）の担当が実在し、全エージェントに role:・target: があり、
 *      同じ役割と対象のエージェントが 2 体以上なら違いが agentOverlaps に書いてある（DN-1241）
 *   8. エージェントの形（DN-1242）: 本文が 150 行以内、判定だけの役（分析・採点・照合・監査）は tools: で書き込みを外す。
 *      model・effort は役割の既定（domain-roles.mjs の ROLE_DEFAULTS）と一致するか、本文に「モデル方針」の理由があること。
 *      今の超過は .claude/config/agent-shape-baseline.json が持ち、増やせない（直したら下げる・消す）
 * バックログの [領域:] は check-backlog-schema が見る。検査した件数を出し、0 件は検査不成立（exit 2）。
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { loadDomains, documentDomain, frontmatterDomain, sidebarErrors } from '../lib/domains.mjs';
import { validateRoles, validateAgentShape, validateAgentDefaults, MODEL_RATIONALE_MARK, agentBodyLines, frontmatterField } from '../lib/domain-roles.mjs';
import { loadRoadmap, validateRoadmap } from '../lib/annual-roadmap.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';

const cfg = loadDomains(ROOT);
const ids = new Set(cfg.domains.map((d) => d.id));
const errors = [];

const labels = cfg.domains.map((d) => d.label);
if (ids.size !== cfg.domains.length || new Set(labels).size !== labels.length) errors.push('domains.json: id か label が重複している');
for (const [key, id] of Object.entries(cfg.documents ?? {})) if (!ids.has(id)) errors.push(`documents["${key}"] = ${id} は領域 id にない`);

const walk = (dir, test) => listFiles(dir, { match: (p) => test(p), followLinks: true, allowMissing: true });
const rel = (p) => relative(ROOT, p).split('\\').join('/');

const defs = [
  ...walk(join(ROOT, '.claude/skills'), (p) => p.endsWith('SKILL.md')),
  ...readdirSync(join(ROOT, '.claude/agents')).filter((n) => n.endsWith('.md')).map((n) => join(ROOT, '.claude/agents', n)),
];
for (const p of defs) {
  const d = frontmatterDomain(readFileSync(p, 'utf8'));
  if (!d) errors.push(`${rel(p)}: frontmatter に domain: が無い`);
  else if (!ids.has(d)) errors.push(`${rel(p)}: domain: ${d} は領域 id にない（${[...ids].join(' / ')}）`);
}

let navViews = 0;
const kinds = new Set(Object.keys(cfg.navKinds ?? {}));
const appDir = join(ROOT, 'tools/admin-app/src/app');
for (const d of cfg.domains) {
  if (!Array.isArray(d.nav) || d.nav.length === 0) errors.push(`${d.id}: nav（サイドバーの画面）が無い`);
  for (const v of d.nav ?? []) {
    navViews++;
    if (!kinds.has(v.kind)) errors.push(`${d.id} / ${v.label}: kind ${v.kind} は navKinds にない`);
    const path = v.href.split('?')[0].replace(/^\//, '').replace(/^domains\/[^/]+$/, 'domains/[id]');
    if (!existsSync(join(appDir, path, 'page.tsx'))) errors.push(`${d.id} / ${v.label}: ${v.href} の画面（app/${path}/page.tsx）が無い`);
  }
}

errors.push(...sidebarErrors(cfg));

const roadmap = loadRoadmap(ROOT);
for (const e of validateRoadmap(roadmap)) errors.push(`annual-roadmap: ${e}`);

const docs = [
  ...walk(join(ROOT, 'docs'), (p) => p.endsWith('.md') && !/[\\/]docs[\\/](reviews|handoffs)[\\/]/.test(p)),
  ...walk(join(ROOT, '.claude/knowledge/reference'), (p) => p.endsWith('.md')),
];
for (const p of docs) if (!documentDomain(cfg, rel(p))) errors.push(`${rel(p)}: domains.json の documents で領域が決まらない`);

const linked = new Set();
let pageLinks = 0;
for (const [page, list] of Object.entries(cfg.pageDocuments ?? {})) {
  const path = page.replace(/^\//, '');
  if (!existsSync(join(appDir, path, 'page.tsx'))) errors.push(`pageDocuments["${page}"]: 画面（app/${path || '.'}/page.tsx）が無い`);
  for (const doc of list) {
    pageLinks++;
    if (!existsSync(join(ROOT, doc))) errors.push(`pageDocuments["${page}"]: 文書 ${doc} が無い`);
    linked.add(doc);
  }
}
const permanentDocs = docs.map(rel).filter((d) => d.startsWith('docs/'));
for (const d of permanentDocs) if (!linked.has(d)) errors.push(`${d}: pageDocuments のどの画面にも結ばれていない（管理画面から辿れない）`);

const agentFiles = defs.filter((p) => p.includes(`${join('.claude', 'agents')}`));
const skillNames = new Set(defs.filter((p) => p.endsWith('SKILL.md')).map((p) => frontmatterField(readFileSync(p, 'utf8'), 'name')).filter(Boolean));
const agents = agentFiles.map((p) => {
  const t = readFileSync(p, 'utf8');
  return { name: frontmatterField(t, 'name'), role: frontmatterField(t, 'role'), target: frontmatterField(t, 'target'), tools: frontmatterField(t, 'tools'), model: frontmatterField(t, 'model'), effort: frontmatterField(t, 'effort'), hasRationale: t.includes(MODEL_RATIONALE_MARK), bodyLines: agentBodyLines(t) };
});
const known = {
  skills: skillNames,
  agents: new Set(agents.map((a) => a.name)),
  scripts: new Set(Object.keys(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts ?? {})),
};
const roleCheck = validateRoles(cfg, known, agents, docs.map(rel));
errors.push(...roleCheck.errors);
const rc = roleCheck.counts;
const SHAPE_BASELINE = '.claude/config/agent-shape-baseline.json';
const shapeBaseline = JSON.parse(readFileSync(join(ROOT, SHAPE_BASELINE), 'utf8'));
errors.push(...validateAgentShape(agents, shapeBaseline, SHAPE_BASELINE));
errors.push(...validateAgentDefaults(agents));
const longBodies = Object.keys(shapeBaseline.bodyLines).length;

console.log(`[check-domains] 領域 ${ids.size} / サイドバー画面 ${navViews} / ロードマップ設定 1 件 / スキル・エージェント ${defs.length} 件 / 文書 ${docs.length} 件（画面に結んだ恒久文書 ${permanentDocs.filter((d) => linked.has(d)).length}/${permanentDocs.length}・結び ${pageLinks} 本）/ 担当: 領域 ${rc.domains}・持ち主が必須の文書 ${rc.stewardDocs}・記事の型 ${rc.contentTypes}・エージェント ${rc.agents}（役割と対象の重複 ${rc.overlaps} 組・本文の上限超えの基準線 ${longBodies} 体・書き込める判定役の基準線 ${shapeBaseline.writeTools.length} 体）を実検査 / 違反 ${errors.length} 件`);
if (defs.length === 0 || docs.length === 0 || navViews === 0 || agents.length === 0 || skillNames.size === 0) {
  console.error('✗ 検査不成立: 対象を 1 件も読めなかった');
  process.exit(2);
}
if (errors.length) {
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log('[check-domains] ✓ 領域の正本と参照側は整合');
