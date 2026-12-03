/**
 * standards-mlit-html.mjs — 国土交通省「土木工事共通仕様書（案）」の HTML 版（節ページ）を読み、
 * 章記事（content/site/standards-articles/{agency}/{document}/chapters/*.md）と同じ書式の Markdown にする。
 *
 * なぜ要るか（2026-12-03）: 共通仕様書は国交省が定め、各地方整備局はそれをそのまま載せるか訂正・追加を足すだけ。
 * 近畿版（PDF の読み取り）を基準にしていたので、読者には「近畿の仕様書」に見えていた。国交省は HTML 版を
 * https://www.mlit.go.jp/tec/r08dobokukoujikyoutsuusiyousyo/ に節ごとに出しているので、それを正本にする。
 *
 * 節ページの構造（実機・2026-12-03）:
 *   h3#setsu{B-C-S}（第N節）> h4#jyo-{B-C-S-A}（条）> h5#kou-…（項）> p（本文。箇条は doc-list-marker／doc-list-body）
 *   figure.tbl（表: figcaption＋table.fig-table・rowspan/colspan あり＋注）、figure.fig（図: img＋注＋figcaption）、
 *   figure.formula（式の画像）、figure.inyou（法令などの引用。e-Gov へのリンク付き）、script（JSON-LD）は捨てる。
 * 書式は既存の章記事に合わせる: `## 第N節`・`### 条`・`#### 項`、表は太字の表題＋GFM（結合セルは値を繰り返す・
 * セル内の段落は空白でつなぐ）、図は太字の表題＋`<ArticleImage>`。
 */
import { fromHtml } from 'hast-util-from-html';
import { toText } from 'hast-util-to-text';

const isEl = (node, tag) => node?.type === 'element' && (!tag || node.tagName === tag);
const cls = (node) => {
  const c = node?.properties?.className;
  return Array.isArray(c) ? c : c ? String(c).split(/\s+/) : [];
};
const hasClass = (node, name) => cls(node).includes(name);
const elements = (node) => (node?.children ?? []).filter((child) => child.type === 'element');

/** 見出しや本文の文字（全角空白は半角 1 つへ、連続空白は 1 つへ、前後の空白は落とす） */
export function cleanText(text) {
  return String(text).replace(/[\u3000\t\r\n ]+/gu, ' ').trim();
}

/** 要素の文字。SVG のアイコン（外部リンクの印）は読まない */
function textOf(node) {
  const strip = (n) => ({ ...n, children: (n.children ?? []).filter((c) => !isEl(c, 'svg')).map((c) => (c.type === 'element' ? strip(c) : c)) });
  return cleanText(toText(strip(node), { whitespace: 'normal' }));
}

/** Markdown の地の文として安全にする（MDX の `{` `<`・GFM の表の `|`・リンク記法の `[`） */
export function escapeMarkdown(text, { inTable = false } = {}) {
  let out = text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/</g, '&lt;').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
  if (inTable) out = out.replace(/\|/g, '\\|');
  return out;
}

/**
 * 表（table.fig-table）を行×列の文字に展開する。rowspan/colspan のセルは覆う全マスへ同じ値を入れる
 * （既存の章記事と同じ「値の繰り返し」の書き方）。見出し行は「th scope=col だけの行」を先頭から数える。
 */
export function expandTable(table) {
  const rows = [];
  for (const section of elements(table)) {
    if (isEl(section, 'tr')) rows.push(section);
    else if (['thead', 'tbody', 'tfoot'].includes(section.tagName)) rows.push(...elements(section).filter((r) => isEl(r, 'tr')));
  }
  const grid = [];
  const headerRows = [];
  rows.forEach((tr, r) => {
    grid[r] ??= [];
    let c = 0;
    const cells = elements(tr).filter((cell) => isEl(cell, 'td') || isEl(cell, 'th'));
    // 見出し行: 先頭から続く「td を含まない行」。scope=col が付かない表（1-2-3-1 の土質の分類など）もある
    headerRows[r] = cells.length > 0 && cells.every((cell) => isEl(cell, 'th') && cell.properties?.scope !== 'row' && cell.properties?.scope !== 'rowgroup');
    for (const cell of cells) {
      while (grid[r][c] !== undefined) c += 1;
      const rowSpan = Number(cell.properties?.rowSpan ?? 1) || 1;
      const colSpan = Number(cell.properties?.colSpan ?? 1) || 1;
      const value = elements(cell).some((child) => isEl(child, 'p'))
        ? elements(cell).map((child) => textOf(child)).filter(Boolean).join(' ')
        : textOf(cell);
      for (let dr = 0; dr < rowSpan; dr += 1) {
        grid[r + dr] ??= [];
        for (let dc = 0; dc < colSpan; dc += 1) grid[r + dr][c + dc] = value;
      }
      c += colSpan;
    }
  });
  const width = Math.max(0, ...grid.map((row) => row.length));
  const filled = grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ''));
  let header = 0;
  while (header < filled.length && headerRows[header]) header += 1;
  return { rows: filled, headerRowCount: header };
}

/** 展開した表を GFM にする。見出し行が複数なら列ごとに縦につなぐ（同じ値の繰り返しは 1 つにする） */
export function tableToGfm({ rows, headerRowCount }) {
  if (rows.length === 0) return '';
  const headCount = Math.max(1, headerRowCount);
  const width = rows[0].length;
  const head = Array.from({ length: width }, (_, col) => {
    const parts = [];
    for (let r = 0; r < headCount; r += 1) {
      const value = rows[r][col];
      if (value && parts.at(-1) !== value) parts.push(value);
    }
    return parts.join(' ');
  });
  const body = rows.slice(headerRowCount > 0 ? headerRowCount : 1);
  const line = (cells) => `| ${cells.map((cell) => escapeMarkdown(cell, { inTable: true }) || ' ').join(' | ')} |`;
  return [line(head), `| ${head.map(() => '---').join(' | ')} |`, ...body.map(line)].join('\n');
}

/** 段落の文字。箇条（doc-list-marker＋doc-list-body）は「（1）本文」のように詰める */
function paragraphText(p) {
  const marker = elements(p).find((child) => hasClass(child, 'doc-list-marker'));
  const bodyEl = elements(p).find((child) => hasClass(child, 'doc-list-body'));
  if (marker && bodyEl) return `${textOf(marker)}${textOf(bodyEl)}`;
  return textOf(p);
}

/** 法令の引用（figure.inyou）。e-Gov のリンクは Markdown のリンクとして残す */
function inyouText(figure) {
  return elements(figure).filter((child) => isEl(child, 'p')).map((p) => {
    const parts = [];
    const walk = (node) => {
      if (node.type === 'text') parts.push(escapeMarkdown(cleanText(node.value)));
      else if (isEl(node, 'svg')) return;
      else if (isEl(node, 'a') && /^https:\/\/laws\.e-gov\.go\.jp\//.test(node.properties?.href ?? '')) {
        parts.push(`[${escapeMarkdown(textOf(node))}](${node.properties.href})`);
      } else (node.children ?? []).forEach(walk);
    };
    walk(p);
    return parts.join('').replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}

/** 図・式の画像。`src` は節ページからの相対（./img/…）、`id` は data-figure-id */
function figureImage(figure) {
  let img = null;
  const find = (node) => { if (img) return; if (isEl(node, 'img')) img = node; else (node.children ?? []).forEach(find); };
  find(figure);
  return img ? { src: img.properties.src, alt: img.properties.alt ?? '' } : null;
}

function figureNotes(figure) {
  const notes = [];
  const walk = (node) => {
    if (isEl(node, 'p') && hasClass(node, 'fig-note')) notes.push(paragraphText(node));
    else if (!isEl(node, 'table')) (node.children ?? []).forEach(walk);
  };
  walk(figure);
  return notes.filter(Boolean);
}

/**
 * 節ページ 1 本を読む。
 * @returns {{ section: { number: string, headingText: string }, blocks: Array<object> }}
 *   blocks は出現順: { type: 'jyo'|'kou', number, headingText } / { type: 'p', text } / { type: 'inyou', lines } /
 *   { type: 'table', id, caption, rows, headerRowCount, notes } / { type: 'figure'|'formula', id, caption, image, notes }
 */
export function parseSectionPage(html) {
  const tree = fromHtml(html);
  let main = null;
  const findMain = (node) => {
    if (main) return;
    if (isEl(node) && elements(node).some((child) => isEl(child, 'h3') && child.properties?.dataDocLevel === 'setsu')) main = node;
    else (node.children ?? []).forEach(findMain);
  };
  findMain(tree);
  if (!main) throw new Error('節の見出し（h3[data-doc-level=setsu]）が見つからない');
  const blocks = [];
  let section = null;
  const visit = (node) => {
    if (!isEl(node)) return;
    const level = node.properties?.dataDocLevel;
    if (isEl(node, 'h3') && level === 'setsu') {
      if (!section) section = { number: String(node.properties.dataDocNumber), headingText: textOf(node) };
      return;
    }
    if ((isEl(node, 'h4') && level === 'jyo') || (isEl(node, 'h5') && level === 'kou')) {
      blocks.push({ type: level, number: String(node.properties.dataDocNumber), headingText: textOf(node) });
      return;
    }
    if (isEl(node, 'figure')) {
      const id = node.properties?.dataFigureId ?? null;
      const captionEl = elements(node).find((child) => isEl(child, 'figcaption'));
      const caption = captionEl ? textOf(captionEl) : '';
      if (hasClass(node, 'inyou')) { blocks.push({ type: 'inyou', lines: inyouText(node) }); return; }
      if (hasClass(node, 'tbl')) {
        const table = elements(node).find((child) => isEl(child, 'table'));
        if (table) { blocks.push({ type: 'table', id, caption, ...expandTable(table), notes: figureNotes(node) }); return; }
      }
      const kind = hasClass(node, 'formula') ? 'formula' : 'figure';
      blocks.push({ type: kind, id, caption, image: figureImage(node), notes: figureNotes(node) });
      return;
    }
    if (isEl(node, 'p')) { const text = paragraphText(node); if (text) blocks.push({ type: 'p', text }); return; }
    if (['script', 'style', 'nav', 'footer', 'button', 'svg'].includes(node.tagName)) return;
    elements(node).forEach(visit);
  };
  elements(main).forEach(visit);
  return { section, blocks };
}

/** 「第6節　一般舗装工」→ { number: 6, title: '一般舗装工', headingText: '第6節 一般舗装工' } */
export function splitSectionHeading(headingText) {
  const m = /^第(\d+)節\s*(.*)$/u.exec(cleanText(headingText));
  return m ? { number: Number(m[1]), title: m[2], headingText: `第${m[1]}節 ${m[2]}`.trim() } : { number: null, title: headingText, headingText };
}

/** 「3-2-6-1　一般事項」→ { number: '3-2-6-1', title: '一般事項', headingText: '3-2-6-1 一般事項' } */
export function splitNumberedHeading(headingText) {
  const m = /^([\d-]+)\s*(.*)$/u.exec(cleanText(headingText));
  return m ? { number: m[1], title: m[2], headingText: `${m[1]} ${m[2]}`.trim() } : { number: null, title: headingText, headingText };
}

/** 「1.適用工種」→「1. 適用工種」（既存の章記事の項の見出しに合わせる） */
export function kouHeading(headingText) {
  return cleanText(headingText).replace(/^(\d+)\.\s*/u, '$1. ');
}

/**
 * 節ページの blocks を章記事の Markdown（節の部分）にする。
 * @param {{ section, blocks }} parsed
 * @param {{ imageSrc: (block) => { src: string, width?: number, height?: number } | null }} options
 */
export function renderSectionMarkdown(parsed, { imageSrc }) {
  const out = [`## ${splitSectionHeading(parsed.section.headingText).headingText}`, ''];
  for (const block of parsed.blocks) {
    if (block.type === 'jyo') out.push(`### ${splitNumberedHeading(block.headingText).headingText}`, '');
    else if (block.type === 'kou') out.push(`#### ${kouHeading(block.headingText)}`, '');
    else if (block.type === 'p') out.push(escapeMarkdown(block.text), '');
    else if (block.type === 'inyou') block.lines.forEach((line) => out.push(line, ''));
    else if (block.type === 'table') {
      if (block.caption) out.push(`**${escapeMarkdown(block.caption.replace(/\s+/u, '    '))}**`, '');
      out.push(tableToGfm(block), '');
      block.notes.forEach((note) => out.push(escapeMarkdown(note), ''));
    } else if (block.type === 'figure' || block.type === 'formula') {
      if (block.caption) out.push(`**${escapeMarkdown(block.caption.replace(/\s+/u, ' '))}**`, '');
      const image = block.image ? imageSrc(block) : null;
      if (image) {
        const alt = (block.caption || block.id || '').replace(/"/g, '');
        const size = image.width && image.height ? ` width="${image.width}" height="${image.height}"` : '';
        out.push(`<ArticleImage src="${image.src}" alt="${alt}"${size} size="medium" />`, '');
      }
      block.notes.forEach((note) => out.push(escapeMarkdown(note), ''));
    }
  }
  return out.join('\n');
}
