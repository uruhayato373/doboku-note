import { extractHeadings } from './heading-id.mjs';

const EXAM_LINK =
  /(?<!!)\[[^\]\n]*\]\(\/exam\/administrative-scrivener\/primary\/([a-z]+\d+-(?:houreitou|kiso|tashi-kijutsu))#問題(\d+)\)/g;
const FENCE = /^\s*(?:```|~~~)/;
const H2 = /^##(?!#)[ \t]+(.*?)[ \t]*$/;
const SAFE_HREF = /^\/exam\/administrative-scrivener\/textbook\/[a-z0-9-]+#[\p{L}\p{N}_・ー-]+$/u;

/**
 * @typedef {{ exam: string, number: number, heading: string, anchor: string }} StudyRef
 * @typedef {{ number: number, heading: string, href: string }} StudyLink
 */

/**
 * Extracts links to past exam questions, grouped by the H2 section they appear under.
 * Links before the first H2, external links, images, and other qualifications are ignored.
 * @param {string} markdown
 * @returns {StudyRef[]}
 */
export function studyRefs(markdown) {
  const refs = [];
  const headings = extractHeadings(markdown, { maxLevel: 2 });
  let index = 0;
  let section;
  let fenced = false;
  for (const line of String(markdown).split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const h = H2.exec(line);
    if (h) {
      section = headings[index++];
      continue;
    }
    if (!section) continue;
    for (const m of line.matchAll(EXAM_LINK)) {
      refs.push({ exam: m[1], number: Number(m[2]), heading: section.text, anchor: section.id });
    }
  }
  return refs;
}

/** Escapes text so it is inert inside MDX link text. */
function escapeMdx(text) {
  return text.replace(/\s+/g, ' ').trim().replace(/[\\`*_{}[\]<>()#|~&]/g, '\\$&');
}

/**
 * Appends "review in the textbook" links just before the closing </details> of each
 * `## 問題N` section. Only local textbook paths are accepted; duplicates and links already
 * present in the section are skipped; questions without </details> are left untouched.
 * @param {string} markdown
 * @param {StudyLink[]} refs
 * @returns {string}
 */
export function addStudyLinks(markdown, refs) {
  if (!Array.isArray(refs) || refs.length === 0) return markdown;
  const byNumber = new Map();
  for (const r of refs) {
    const heading = typeof r?.heading === 'string' ? escapeMdx(r.heading) : '';
    const href = r?.href;
    if (!Number.isInteger(r?.number) || !heading) continue;
    if (typeof href !== 'string' || !SAFE_HREF.test(href)) continue;
    const list = byNumber.get(r.number) ?? [];
    if (!list.some((l) => l.href === href)) list.push({ heading, href });
    byNumber.set(r.number, list);
  }
  if (byNumber.size === 0) return markdown;

  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  const inserts = new Map();
  let fenced = false;
  let cur = null;
  const finish = (end) => {
    if (!cur || cur.close < 0) return;
    const text = lines.slice(cur.start, end).join('\n');
    const add = (byNumber.get(cur.number) ?? []).filter((l) => !text.includes(`](${l.href})`));
    if (add.length) {
      inserts.set(cur.close, add.map((l) => `[復習「${l.heading}」](${l.href})`));
    }
  };
  lines.forEach((line, i) => {
    if (FENCE.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    if (/^##(?!#)/.test(line)) {
      finish(i);
      const m = /^##[ \t]+問題(\d+)[ \t]*$/.exec(line);
      cur = m ? { number: Number(m[1]), start: i, close: -1 } : null;
    } else if (cur && /^\s*<\/details>\s*$/.test(line)) {
      cur.close = i;
    }
  });
  finish(lines.length);

  const out = [];
  lines.forEach((line, i) => {
    const add = inserts.get(i);
    if (add) {
      if (out.length && out[out.length - 1].trim() !== '') out.push('');
      out.push(add.join(eol + eol), '');
    }
    out.push(line);
  });
  return out.join(eol);
}
