import { escapeRegExp } from './regexp-escape.mjs';

/** Cloudflare Pages `_redirects` の単純な `*` ルールをpathへ適用する。 */
export function matchWildcardRedirect(pathWithQuery, wildcards = []) {
  const path = String(pathWithQuery || "").split("?")[0];
  for (const rule of wildcards) {
    if (!rule?.from?.includes("*")) continue;
    const parts = rule.from.split("*");
    const pattern = `^${parts.map(escapeRegExp).join("(.*)")}$`;
    const match = path.match(new RegExp(pattern));
    if (!match) continue;
    let capture = 1;
    const target = String(rule.to).replace(/:splat/g, () => match[capture++] || "");
    return { to: target, code: rule.code || 301, matchedRule: rule.from };
  }
  return null;
}

/**
 * `from` の `*`（splat）と `:name`（1 区間）を正規表現にして path へ当て、転送先を組み立てる。当たらなければ null。
 * Cloudflare Pages と同じく `:name` は `/` を含まない 1 区間、`*` は `/` を含む残り全部。
 */
function matchRule(from, to, path) {
  const names = [];
  const pattern = from
    .split(/(\*|:[A-Za-z_][A-Za-z0-9_]*)/)
    .map((part) => {
      if (part === "*") { names.push("splat"); return "(.*)"; }
      if (/^:[A-Za-z_]/.test(part)) { names.push(part.slice(1)); return "([^/]+)"; }
      return escapeRegExp(part);
    })
    .join("");
  const match = path.match(new RegExp(`^${pattern}$`));
  if (!match) return null;
  const captured = new Map();
  names.forEach((name, i) => { if (!captured.has(name)) captured.set(name, match[i + 1] ?? ""); });
  return String(to).replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (whole, name) => (captured.has(name) ? captured.get(name) : whole));
}

/**
 * `_redirects` のテキストに対し、パスがどのルールで何に転送されるかを Cloudflare Pages と同じ規則で解く。
 * ファイルの上にあるルールが勝つ。完全一致（静的）・`*`（splat）・`:placeholder`（1 区間）に対応する。
 * 何にも当たらなければ null。
 */
export function resolveRedirect(text, path) {
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [from, to, code] = line.split(/\s+/);
    if (!from || !to) continue;
    if (!/[*:]/.test(from)) {
      if (from === path) return { to, code: Number(code) || 302, rule: from };
      continue;
    }
    const target = matchRule(from, to, path);
    if (target !== null) return { to: target, code: Number(code) || 302, rule: from };
  }
  return null;
}
