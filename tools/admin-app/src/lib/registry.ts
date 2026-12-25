import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import matter from 'gray-matter';
import { repoPath } from './repo-root';
import { listFiles } from '../../../../scripts/lib/fs-walk.mjs';
import { toPosix } from '../../../../scripts/lib/posix-path.mjs';

/**
 * registry.ts — .claude/agents/*.md と .claude/skills/**\/SKILL.md の
 * frontmatter をパースして一覧化する。
 * frontmatter 破損はページを落とさず errors[] に集約する。
 */

export interface AgentEntry {
  name: string;
  description: string;
  model: string | null;
  tools: string | null;
  domain: string | null; // 事業の領域 id（config/domains.json）
  role: string | null; // 役割（config/domains.json の agentRoles）
  target: string | null; // 対象（config/domains.json の agentTargets）
  file: string; // repo-relative
}

export interface SkillEntry {
  name: string;
  description: string;
  category: string; // SKILL.md の frontmatter category
  domain: string | null; // 事業の領域 id（config/domains.json）
  file: string; // repo-relative
}

export interface RegistryResult<T> {
  items: T[];
  errors: string[];
}

function firstLine(s: unknown): string {
  return String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadAgents(): RegistryResult<AgentEntry> {
  const dir = repoPath('.claude', 'agents');
  const items: AgentEntry[] = [];
  const errors: string[] = [];
  if (!existsSync(dir)) return { items, errors };
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    const abs = join(dir, f);
    try {
      const { data } = matter(readFileSync(abs, 'utf8'));
      items.push({
        name: String(data.name ?? f.replace(/\.md$/, '')),
        description: firstLine(data.description),
        model: data.model ? String(data.model) : null,
        tools: data.tools ? String(data.tools) : null,
        domain: data.domain ? String(data.domain) : null,
        role: data.role ? String(data.role) : null,
        target: data.target ? String(data.target) : null,
        file: '.claude/agents/' + f,
      });
    } catch (e) {
      errors.push(`${f}: ${(e as Error).message}`);
    }
  }
  return { items, errors };
}

/** skills/ 配下を再帰走査して SKILL.md を集める。 */
function findSkillFiles(root: string): string[] {
  return listFiles(root, { allowMissing: true, match: (_p: string, name: string) => name === 'SKILL.md' });
}

export function loadSkills(): RegistryResult<SkillEntry> {
  const root = repoPath('.claude', 'skills');
  const items: SkillEntry[] = [];
  const errors: string[] = [];
  for (const abs of findSkillFiles(root).sort()) {
    const rel = toPosix(relative(repoPath(), abs));
    try {
      const { data } = matter(readFileSync(abs, 'utf8'));
      const category = data.category ? String(data.category) : 'その他'; // SKILL.md の frontmatter（置き場は .claude/skills/<名前>/ の 1 階層）
      items.push({
        name: String(data.name ?? rel.split('/').slice(-2, -1)[0] ?? rel),
        description: firstLine(data.description),
        category,
        domain: data.domain ? String(data.domain) : null,
        file: rel,
      });
    } catch (e) {
      errors.push(`${rel}: ${(e as Error).message}`);
    }
  }
  return { items, errors };
}
