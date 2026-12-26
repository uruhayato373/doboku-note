/**
 * built-links.mjs — 書き出した HTML の内部リンクの判定（依存ゼロの純関数）
 * 読み手: scripts/checks/check-built-links.mjs・tests/built-links.test.mjs
 */
import { escapeRegExp } from './regexp-escape.mjs';
const ENTITIES = { '&amp;': '&', '&quot;': '"', '&#x27;': "'", '&#39;': "'", '&lt;': '<', '&gt;': '>' };
const unescapeHtml = (s) => s.replace(/&(?:amp|quot|#x27|#39|lt|gt);/g, (m) => ENTITIES[m]);
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** HTML から <a href> の値と、見出し先になる id の集合を取り出す。script・style の中は読まない */
export function parsePage(html) {
  const links = [];
  const ids = new Set();
  // script・style は中身ごと 1 つの一致として読み飛ばす
  for (const [tag, skip] of html.matchAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<[a-z][^>]*>/gi)) {
    if (skip) continue;
    const id = tag.match(/\sid="([^"]+)"/);
    if (id) ids.add(unescapeHtml(id[1]));
    if (!/^<a\b/i.test(tag)) continue;
    const href = tag.match(/\shref="([^"]*)"/);
    if (href) links.push(unescapeHtml(href[1]));
    const name = tag.match(/\sname="([^"]+)"/);
    if (name) ids.add(unescapeHtml(name[1]));
  }
  return { links, ids };
}

/** _redirects の転送元（固定と、* や :name を含む動的な指定）に当たれば転送先を、当たらなければ null を返す関数 */
export function redirectMatcher(text) {
  const exact = new Map();
  const patterns = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^(\/\S*)\s+(\S+)(?:\s+30[1278])?\s*$/);
    if (!m) continue;
    if (!/[*:]/.test(m[1])) exact.set(m[1].replace(/(.)\/$/, '$1'), m[2]);
    else patterns.push([new RegExp(`^${m[1].split(/(\*|:[a-z_]+)/i).map((part) => (part === '*' ? '.*' : part.startsWith(':') ? '[^/]+' : escapeRegExp(part))).join('')}$`), m[2]]);
  }
  return (path) => exact.get(path) ?? patterns.find(([re]) => re.test(path))?.[1] ?? null;
}

/**
 * リンク 1 本の判定。
 * @param {string} href
 * @param {string} from リンクを置いたページの公開パス
 * @param {{ origin: string, pages: Map<string, { ids: Set<string> }>, isFile: (path: string) => boolean, redirects: (path: string) => string|null }} site
 * @returns {{ kind: 'ok'|'fix'|'excluded'|'unjudged', reason?: string, target?: string }}
 */
export function judgeLink(href, from, site) {
  if (!href) return { kind: 'fix', reason: '空の href', target: from };
  if (!URL.canParse(href, site.origin + from)) return { kind: 'fix', reason: 'URL として読めない', target: href };
  const url = new URL(href, site.origin + from);
  if (!/^https?:$/.test(url.protocol)) return { kind: 'excluded', reason: 'mailto・tel など' };
  if (url.origin !== site.origin) return { kind: 'excluded', reason: '外部サイト' };
  const path = decode(url.pathname).replace(/(.)\/$/, '$1');
  const hash = decode(url.hash.slice(1));
  const target = `${path}${hash ? `#${hash}` : ''}`;
  if (path.startsWith('/api/')) return { kind: 'unjudged', reason: 'API' };
  const page = site.pages.get(path);
  if (!page) {
    const to = site.redirects(path);
    // 別のホスト（画像・データの保管先）へ逃がす指定は、置き場の都合の転送で、書き換える先がページに無い
    if (to && /^https?:\/\//.test(to) && !to.startsWith(`${site.origin}/`)) return { kind: 'excluded', reason: '外部の保管先へ転送' };
    if (to) return { kind: 'fix', reason: '転送を挟む', target };
    return site.isFile(path) ? { kind: 'ok' } : { kind: 'fix', reason: '行き先が無い', target };
  }
  if (!hash || hash === 'top' || page.ids.has(hash)) return { kind: 'ok' };
  if (hash.startsWith(':~:')) return { kind: 'unjudged', reason: 'テキスト指定の移動' };
  return { kind: 'fix', reason: '見出しが無い', target };
}
