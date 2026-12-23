/**
 * note-reader-links.mjs — 「購入前の読者が辿れる note 内リンク」の唯一の判定。
 *
 * 数えるのは、frontmatter を除き、有料記事なら有料境界の H2 より前にある Markdown のリンク（URL 単独行・
 * リンク記法・参照記法）だけ。管理欄の noteUrl、HTML コメント、コード、有料部分は読者が辿れないので数えない。
 * 行き先は、公開していると分かる note で、同じ資格（共通を含む）で、自分自身でないものだけを有効にする。
 */
import matter from 'gray-matter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { boundaryHeadingRe, resolvePaidBoundary } from './note-paid-boundary.mjs';
import { noteMagazines, magazineKeyOf } from './note-catalog.mjs';
import { classifyProduct } from './product-lineup.mjs';
import { readDataset } from './dataset-io.mjs';
import { NOTE_CONTENT_ROOT, REPO_ROOT } from './repository-paths.mjs';
import { relative } from 'node:path';

const NOTE_LINK = /^https?:\/\/note\.com\/(?:[A-Za-z0-9_]+\/)?[nm]\/([a-z0-9]+)/;
const parser = unified().use(remarkParse).use(remarkGfm);
export const noteIdOf = (url) => NOTE_LINK.exec(url ?? '')?.[1] ?? null;

function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

/**
 * 原稿のうち購入前に読める範囲の note リンクを返す。
 * @returns {{ ok: boolean, reason: string|null, data: object, ownId: string|null, ids: string[] }}
 *   ok=false は判定できない（frontmatter が壊れている・有料境界が無い）。成功扱いにしない
 */
export function readerLinks(raw) {
  let data;
  let content;
  try {
    ({ data, content } = matter(raw));
  } catch {
    return { ok: false, reason: 'frontmatter を読めない', data: {}, ownId: null, ids: [] };
  }
  const ownId = data.noteId || noteIdOf(data.noteUrl) || null;
  const tree = parser.parse(content);
  let end = Infinity;
  if (data.notePricing === 'paid') {
    const head = boundaryHeadingRe(resolvePaidBoundary({ paidBoundary: data.paidBoundary ?? '' }));
    const boundary = tree.children.find((n) => n.type === 'heading' && n.depth === 2
      && head.test(content.slice(n.position.start.offset, n.position.end.offset).replace(/^##\s+/, '')));
    if (!boundary) return { ok: false, reason: '有料境界が分からない', data, ownId, ids: [] };
    end = boundary.position.start.offset;
  }
  const definitions = new Map();
  walk(tree, (n) => { if (n.type === 'definition') definitions.set(n.identifier, n.url); });
  const ids = new Set();
  walk(tree, (n) => {
    if (!n.position || n.position.start.offset >= end) return;
    const url = n.type === 'link' ? n.url : n.type === 'linkReference' ? definitions.get(n.identifier) : null;
    const id = noteIdOf(url);
    if (id) ids.add(id);
  });
  return { ok: true, reason: null, data, ownId, ids: [...ids] };
}

/** どの資格の読者にも適切な行き先・出どころ */
export const ANY_QUALIFICATION = 'any';
const overlaps = (a, b) => a === ANY_QUALIFICATION || b === ANY_QUALIFICATION || a.some((q) => b.includes(q));

/**
 * 購入前に辿れる、自分以外の公開先（同じ資格）があるかを判定する。
 * @param {string} raw
 * @param {{ sourceQuals: string[]|'any'|null, targets: Map<string, string[]|'any'>, require?: string|null }} ctx
 *   require はもくじの id。指定した資格はこのリンクが無ければ戻り先なし
 */
export function backPath(raw, { sourceQuals, targets, require = null }) {
  const read = readerLinks(raw);
  if (!read.ok) return { ok: false, reason: read.reason, valid: [], rejected: [] };
  return judgeLinks(read, { sourceQuals, targets, require });
}

/** 読者が辿れる note の id の並びを判定する（原稿の無い記事は公開ページから拾った id を渡す） */
export function judgeLinks({ ids, ownId }, { sourceQuals, targets, require = null }) {
  const fail = (reason, rejected = []) => ({ ok: false, reason, valid: [], rejected });
  if (!sourceQuals) return fail('原稿の置き場の資格が分からない（note-funnel.json の noteFolders）');
  const valid = [];
  const rejected = [];
  for (const id of ids) {
    const quals = targets.get(id);
    if (id === ownId) rejected.push(`${id}（自分自身）`);
    else if (!quals) rejected.push(`${id}（公開先でない）`);
    else if (!overlaps(sourceQuals, quals)) rejected.push(`${id}（別の資格）`);
    else valid.push(id);
  }
  if (require && require !== ownId && !valid.includes(require)) return fail(`もくじ ${require} が無い`, rejected);
  if (!valid.length) return fail(rejected.length ? `有効な行き先が無い: ${rejected.join('、')}` : 'note へのリンクが無い', rejected);
  return { ok: true, reason: null, valid, rejected };
}

/**
 * 戻り先の不合格を承認待ちの一覧（noteId・理由・確認の条件）と突き合わせる。一覧は減らす方向だけ。
 * @param {{ id: string|null }[]} failures
 * @param {{ noteId?: string, reason?: string, condition?: string }[]} pending
 * @returns {{ waiting: object[], fresh: object[], stale: string[], invalid: object[] }}
 *   waiting＝一覧にある不合格、fresh＝一覧に無い不合格、stale＝もう不合格でないのに残る行、invalid＝欠けた行・重複
 */
export function reconcilePending(failures, pending) {
  const listed = new Set();
  const invalid = [];
  for (const row of pending) {
    if (!row.noteId || !row.reason || !row.condition || listed.has(row.noteId)) invalid.push(row);
    else listed.add(row.noteId);
  }
  const failing = new Set(failures.map((f) => f.id));
  return {
    waiting: failures.filter((f) => listed.has(f.id)),
    fresh: failures.filter((f) => !listed.has(f.id)),
    stale: [...listed].filter((id) => !failing.has(id)),
    invalid,
  };
}

/** 公開している note の行き先と、原稿の置き場ごとの資格を、公開情報の正本から組み立てる */
export function loadNoteDirectory(root = REPO_ROOT) {
  const funnel = readDataset(root, 'config.note-funnel');
  const groups = readDataset(root, 'config.qualification-registry').groups;
  const rules = readDataset(root, 'config.product-lineup').rules.note;
  const index = readDataset(root, 'state.note-published').items;
  const expand = (q) => groups[q]?.members ?? [q];
  const contentRoot = relative(REPO_ROOT, NOTE_CONTENT_ROOT).split('\\').join('/');

  const folders = new Map(Object.entries(funnel.noteFolders ?? {}));
  for (const ex of Object.values(funnel.exams)) folders.set(ex.articleGlob.slice(contentRoot.length + 1), expand(ex.qualification));
  folders.set('共通', ANY_QUALIFICATION);
  /** repo 相対のパス → その原稿の資格 */
  const qualsOfPath = (path) => folders.get(path.slice(contentRoot.length + 1).split('/')[0]) ?? null;

  const targets = new Map();
  const add = (id, quals) => {
    if (!id || !quals) return;
    const before = targets.get(id);
    targets.set(id, before === ANY_QUALIFICATION || quals === ANY_QUALIFICATION ? ANY_QUALIFICATION : [...new Set([...(before ?? []), ...quals])]);
  };
  for (const item of index) add(item.noteId ?? noteIdOf(item.noteUrl), qualsOfPath(item.path));
  const byId = new Map(readDataset(root, 'config.products').products.map((p) => [p.id, p]));
  /** 公開して販売中の note 商品（販売を終えた retiredAt は除く。売り場から外しただけの shelvedAt は含む） */
  const products = [];
  for (const m of noteMagazines(root)) {
    const p = byId.get(m.id);
    if (!p || !m.published || !m.noteUrl || m.retiredAt) continue;
    const shared = (classifyProduct(rules, p.id) ?? []).map((c) => c.split(':')[0]);
    const product = {
      id: m.id,
      noteId: magazineKeyOf(m.noteUrl) ?? noteIdOf(m.noteUrl),
      single: !magazineKeyOf(m.noteUrl),
      shelved: Boolean(m.shelvedAt),
      quals: [...new Set([...expand(p.qualification), ...shared])],
    };
    products.push(product);
    add(product.noteId, product.quals);
  }
  for (const ex of Object.values(funnel.exams)) add(ex.L2.noteId, expand(ex.qualification));
  add(funnel.L1.noteId, ANY_QUALIFICATION);
  return { funnel, targets, products, qualsOfPath };
}
