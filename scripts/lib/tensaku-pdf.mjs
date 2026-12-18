/**
 * tensaku-pdf.mjs — 添削・診断の結果 PDF を JSON から作る部品（型・HTML の組み立て・出力の検査。DN-1330）。
 *
 * 入口は scripts/coconala/build-tensaku-pdf.mjs。ここはブラウザも PDF も使わない純関数だけで、
 * 型の検査・答案への印の位置・HTML・出力後の検査（見出しの孤立・番号の一致・外部誘導）を持つ。
 * 氏名・受験番号の欄は、答案の画像を「本文の枠」（answer-images.mjs の frame-N.png。行 1 の上端より上を含まない）に限ることで除く。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { REPO_ROOT } from './repository-paths.mjs';

const lineNo = z.number().int().min(1);
const range = { lineFrom: lineNo, lineTo: lineNo };
const rangeOk = (v) => v.lineFrom <= v.lineTo;

export const TensakuReportSchema = z.object({
  version: z.literal(1),
  title: z.string().min(1),
  qualification: z.string().min(1),
  task: z.string().min(1),
  verdict: z.object({ label: z.string().min(1), summary: z.string().min(1) }),
  findings: z.array(z.object({ no: z.number().int().min(1), heading: z.string().min(1), ...range, quote: z.string(), reason: z.string().min(1) }).refine(rangeOk, '行の範囲が逆')).min(1),
  viewpoints: z.array(z.object({ viewpoint: z.string().min(1), rating: z.string().min(1), comment: z.string() })),
  nextSteps: z.array(z.string().min(1)),
  direction: z.string(),
  extraSections: z.array(z.object({ heading: z.string().min(1), paragraphs: z.array(z.string()) })).default([]),
  answer: z.object({
    lineCount: z.number().int().min(1),
    questions: z.array(z.object({ label: z.string().min(1), ...range }).refine(rangeOk, '行の範囲が逆')).default([]),
    marks: z.array(z.object({ no: z.number().int().min(1), ...range }).refine(rangeOk, '行の範囲が逆')),
  }).optional(),
});

/** 本文に載せてはいけないもの（note・URL。納品物は外部へ誘導しない） */
export const FUNNEL = /\bnote\b|note\.com|https?:\/\/|www\./i;

const textsOf = (r) => [
  r.title, r.qualification, r.task, r.verdict.label, r.verdict.summary, r.direction,
  ...r.findings.flatMap((f) => [f.heading, f.quote, f.reason]),
  ...r.viewpoints.flatMap((v) => [v.viewpoint, v.rating, v.comment]),
  ...r.nextSteps,
  ...r.extraSections.flatMap((s) => [s.heading, ...s.paragraphs]),
  ...(r.answer ? r.answer.questions.map((q) => q.label) : []),
];

/** 入力の検査。型の誤り・番号の不一致・外部誘導・行の範囲外を文にして返す（空なら通る） */
export function validateReport(raw) {
  const parsed = TensakuReportSchema.safeParse(raw);
  if (!parsed.success) return { report: null, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  const r = parsed.data;
  const errors = [];
  const nos = r.findings.map((f) => f.no);
  if (new Set(nos).size !== nos.length) errors.push('指摘の番号が重複している');
  if (r.answer) {
    const marks = r.answer.marks.map((m) => m.no).sort((a, b) => a - b);
    const want = [...nos].sort((a, b) => a - b);
    if (JSON.stringify(marks) !== JSON.stringify(want)) errors.push(`指摘の番号 [${want}] と答案の印の番号 [${marks}] が一致しない`);
    for (const m of [...r.answer.marks, ...r.answer.questions]) {
      if (m.lineTo > r.answer.lineCount) errors.push(`行の範囲 ${m.lineFrom}-${m.lineTo} が行数 ${r.answer.lineCount} を超える`);
    }
  }
  for (const t of textsOf(r)) if (FUNNEL.test(t)) errors.push(`本文に note・URL がある: 「${t.slice(0, 20)}」`);
  return { report: r, errors };
}

export const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const para = (s) => `<p>${escapeHtml(s)}</p>`;

const pct = (v) => `${Math.round(v * 1000) / 10}%`;

/**
 * 行の範囲を、答案画像（本文の枠）に重ねる位置（高さに対する割合）にする。
 * lines は lines-N.json の行（ページ画像の座標）、frame はその本文の枠。
 */
export function overlayBox(lines, frame, lineFrom, lineTo) {
  const first = lines.find((l) => l.no === lineFrom);
  const last = lines.find((l) => l.no === lineTo);
  if (!first || !last) throw new RangeError(`行 ${lineFrom}-${lineTo} の位置が無い`);
  return { top: (first.top - frame.y) / frame.height, height: (last.bottom - first.top) / frame.height };
}

/** 答案の節（画像・黄色の行の印・番号・設問ごとの行数の括弧）。answerCtx = { lines, frame, imageDataUri } */
export function renderAnswer(answer, ctx) {
  const box = (m) => overlayBox(ctx.lines, ctx.frame, m.lineFrom, m.lineTo);
  const marks = answer.marks.map((m) => {
    const b = box(m);
    return `<div class="hl" data-mark="${m.no}" style="top:${pct(b.top)};height:${pct(b.height)}"><span class="no">${m.no}</span></div>`;
  });
  const brackets = answer.questions.map((q) => {
    const b = box(q);
    return `<div class="bracket" data-question="${escapeHtml(q.label)}" style="top:${pct(b.top)};height:${pct(b.height)}">${escapeHtml(q.label)}（${q.lineTo - q.lineFrom + 1}行）</div>`;
  });
  return `<div class="answer"><div class="sheet"><img src="${ctx.imageDataUri}" alt="答案">${marks.join('')}${brackets.join('')}</div></div>`;
}

/** テンプレートに本文を差し込んだ完全な HTML。answerCtx が無ければ答案の節は出さない */
export function renderHtml(report, answerCtx = null, template = loadTemplate()) {
  const body = [];
  body.push(`<h1>${escapeHtml(report.title)}</h1>`);
  body.push(`<div class="meta">${escapeHtml(report.qualification)}</div>`);
  body.push(`<h2>課題</h2>${para(report.task)}`);
  body.push(`<h2>判定</h2><div class="verdict"><div class="label">${escapeHtml(report.verdict.label)}</div>${para(report.verdict.summary)}</div>`);
  body.push('<h2>優先して直したい箇所</h2>');
  for (const f of [...report.findings].sort((a, b) => a.no - b.no)) {
    body.push(`<div class="finding" data-finding="${f.no}"><div class="badge">${f.no}</div><div><h3>${escapeHtml(f.heading)} <span class="range">（${f.lineFrom}〜${f.lineTo}行）</span></h3>${f.quote ? `<div class="quote">${escapeHtml(f.quote)}</div>` : ''}${para(f.reason)}</div></div>`);
  }
  if (report.answer && answerCtx) body.push(`<h2>答案への印</h2>${renderAnswer(report.answer, answerCtx)}`);
  if (report.viewpoints.length) {
    body.push('<h2>観点表</h2><table><tr><th>観点</th><th>評価</th><th>コメント</th></tr>');
    for (const v of report.viewpoints) body.push(`<tr><td>${escapeHtml(v.viewpoint)}</td><td>${escapeHtml(v.rating)}</td><td>${escapeHtml(v.comment)}</td></tr>`);
    body.push('</table>');
  }
  if (report.nextSteps.length) body.push(`<h2>次の一歩</h2><ol>${report.nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`);
  if (report.direction) body.push(`<h2>書き方の方向</h2>${para(report.direction)}`);
  for (const s of report.extraSections) body.push(`<h2>${escapeHtml(s.heading)}</h2>${s.paragraphs.map(para).join('')}`);
  return template.replace('{{TITLE}}', escapeHtml(report.title)).replace('{{BODY}}', () => body.join('\n'));
}

export function loadTemplate() {
  return readFileSync(join(REPO_ROOT, 'scripts/coconala/templates/tensaku-pdf.html'), 'utf8');
}

/** HTML の中の指摘の数・答案の印の数（出力の検査に使う） */
export function countRendered(html) {
  return {
    findings: (html.match(/data-finding="\d+"/g) || []).length,
    marks: (html.match(/data-mark="\d+"/g) || []).length,
  };
}

const norm = (s) => s.replace(/\s+/g, '');

/**
 * 見出しだけがページの最後の行に残っていないか。pageTexts は PDF のページごとのテキスト、headings は h2・h3 の文。
 * ページの最後の行（空行を除く）が見出しの文に一致する（見出しの後ろの文がそのページに無い）ページを返す。
 * @returns {{ page: number, heading: string }[]}
 */
export function findOrphanHeadings(pageTexts, headings) {
  const hs = headings.map(norm).filter(Boolean);
  const out = [];
  pageTexts.forEach((text, i) => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    // ページ番号だけの行などは見ない。最後の行が見出しの全体か、見出しの末尾の一行になっているもの
    const last = norm(lines[lines.length - 1] || '');
    if (!last) return;
    const hit = hs.find((h) => h === last || (last.length >= 4 && h.endsWith(last) && h.length - last.length <= 40));
    if (hit) out.push({ page: i + 1, heading: lines[lines.length - 1] });
  });
  return out;
}

/** 見出しの中身からタグを除いた文字。PDF の行との比較にだけ使う（HTML へは戻さない）。タグの入れ子が残らないよう、変わらなくなるまで除く */
function plainText(inner) {
  let t = inner;
  for (let prev = null; prev !== t;) { prev = t; t = t.replace(/<[^>]*>/g, ''); }
  return t.replace(/[<>]/g, '').replace(/&amp;/g, '&');
}

/** 出力後の検査をまとめる。表示用の文を返す（空なら合格） */
export function inspectOutput({ report, html, pageTexts, maxPages }) {
  const errors = [];
  const c = countRendered(html);
  if (c.findings !== report.findings.length) errors.push(`HTML の指摘が ${c.findings} 件（JSON は ${report.findings.length} 件）`);
  if (report.answer && c.marks !== report.answer.marks.length) errors.push(`答案の印が ${c.marks} 個（JSON は ${report.answer.marks.length} 個）`);
  if (pageTexts) {
    if (pageTexts.length === 0) errors.push('ページ数が 0');
    if (maxPages && pageTexts.length > maxPages) errors.push(`ページ数 ${pageTexts.length} が上限 ${maxPages} を超える`);
    const headings = [...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map((m) => plainText(m[1]));
    for (const o of findOrphanHeadings(pageTexts, headings)) errors.push(`ページ ${o.page} の最後の行が見出しだけ: 「${o.heading}」`);
    const joined = pageTexts.join('\n');
    if (FUNNEL.test(joined)) errors.push('PDF の本文に note・URL がある');
  }
  return errors;
}
