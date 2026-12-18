/**
 * tensaku-draft-guards.mjs — 資格をまたぐ添削・診断の「下書き」の決定的ゲート（純関数）
 * ---------------------------------------------------------------------------
 * なぜ要るか:
 *   2026-11-26〜28 の総監・建設部門・主任技士の添削は対応するエージェントが無く、運営者が毎回
 *   「採点を断定している」「note やサイトの名前を書きかけた」「答案に無い事実で例を埋めた」を直した。
 *   意味の採点（判定が厳しすぎないか・専門外を断定していないか）は tensaku-qa が担い、
 *   ここは機械で白黒がつくものだけを見る。土木の顧客返信文の検査は tensaku-reply-guards.mjs（別物）。
 *
 * ゲート:
 *   D1 採点の断定   — note-overclaim.mjs の語に、採点者を名乗る・合否を断定する語を足して見る
 *   D2 外への誘導   — URL・note・doboku-note・連絡先（coconala-blog-guards を流用）
 *   D3 引用の実在   — 「」内の文（6字以上）が答案の書き起こし（と任意の問題文）に実在する
 *   D4 判定と観点表 — 全体の判定と、渡された観点すべてに A/B/C と理由がある
 *   D5 組み直し例   — 答案に無い数値が無い・「ご自身の」の注記がある・診断には組み直し例を置かない
 * ---------------------------------------------------------------------------
 */
import { findOverclaims } from './note-overclaim.mjs';
import { assertNoExternalLinks, assertNoContactInfo, BlogGuardError } from './coconala-blog-guards.mjs';
import { normalizeDigits } from './tensaku-reply-guards.mjs';

/** 引用とみなす最小の長さ（これより短い「」は用語・ラベルとして見ない） */
export const MIN_QUOTE_CHARS = 6;

const SELF_ID_RE = /(?:採点者|試験委員|採点官|審査員|選考委員)(?:として|の立場で|の目で)|(?:私|わたし|当方)は(?:採点者|試験委員|採点官|審査員)/g;
const VERDICT_CLAIM_RE = /(?:合格|不合格)(?:確実|間違いなし|は確実)|(?:不合格|合格)(?:になります|となります|です)(?!か)/g;
/** note・サイト名の素の言及。callout の [!note] は除く */
const OFFSITE_NAME_RE = /(?<![A-Za-z!])note(?![A-Za-z])|土木ノート/gi;
const EXAMPLE_HEADING_RE = /^(#{1,6})\s*.*(?:組み直し|書き換え)/;
const BLANK_RE = /〇〇|○○/g;
const NOTE_RE = /ご自身の/;

const squash = (s) => normalizeDigits(s).replace(/\s+/g, '');

/** 「」内の文を取り出す（… や ... で区切った部分は別々に数える） */
export function extractQuotes(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/「([^「」\n]+)」/g)) {
    for (const part of m[1].split(/…+|⋯|\.{3,}|・・・/)) {
      const q = squash(part);
      if (q) out.push({ raw: part.trim(), norm: q, line: String(text).slice(0, m.index).split('\n').length });
    }
  }
  return out;
}

/** 見出し「組み直し／書き換え」から、次の同じか上の階層の見出しまでを本文として返す */
export function extractExampleBlocks(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(EXAMPLE_HEADING_RE);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length) {
      const h = lines[j].match(/^(#{1,6})\s/);
      if (h && h[1].length <= m[1].length) break;
      j++;
    }
    blocks.push({ heading: lines[i].trim(), startLine: i + 1, body: lines.slice(i + 1, j).join('\n') });
  }
  return blocks;
}

/** 数値の一覧。字数・行数・設問番号などの番号は数えない */
export function numberTokens(text) {
  const t = normalizeDigits(text).replace(/[（(]\s*\d+\s*[）)]/g, ' ');
  const out = [];
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)(?!\d)\s*([^\s\d]?)/g)) {
    if (/[字行枚点問章節番段]/.test(m[2])) continue;
    out.push(m[1].replace(/,/g, ''));
  }
  return out;
}

/** 観点表の行 `| 観点 | A/B/C | 理由 |` を読む */
function readAxisRows(text) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.length >= 2) rows.push(cells);
  }
  return rows;
}

/**
 * 下書きを検査する。違反は投げずに配列で返す。
 * @param {string} draft 下書き
 * @param {{transcript?: string|null, extraSources?: string[], axes?: string[], mode?: 'tensaku'|'shindan'}} opts
 *   transcript=答案の書き起こし（D3・D5 用。無ければ両方「未検査」）／axes=観点名（D4 用。空なら未検査）
 */
export function checkDraft(draft, { transcript = null, extraSources = [], axes = [], mode = 'tensaku' } = {}) {
  const text = String(draft ?? '');
  const violations = [];
  const add = (code, message) => violations.push({ code, message });

  // D1
  for (const h of findOverclaims(text)) add('D1_OVERCLAIM', `${h.line} 行目: 採点・決まりの断定 "${h.match}"（${h.rule}）`);
  for (const m of text.matchAll(SELF_ID_RE)) add('D1_SELF_ID', `採点者・試験委員を名乗る言い方: "${m[0]}"`);
  for (const m of text.matchAll(VERDICT_CLAIM_RE)) add('D1_VERDICT_CLAIM', `合否を断定する言い方: "${m[0]}"`);

  // D2
  for (const fn of [assertNoExternalLinks, assertNoContactInfo]) {
    try { fn(text); } catch (e) {
      if (!(e instanceof BlogGuardError)) throw e;
      add(`D2_${e.code}`, e.message.split('\n')[0]);
    }
  }
  for (const m of text.matchAll(OFFSITE_NAME_RE)) add('D2_OFFSITE_NAME', `note・サイトの名前: "${m[0]}"`);

  // D3
  const quotes = extractQuotes(text).filter((q) => [...q.norm].length >= MIN_QUOTE_CHARS);
  const quoteStats = { checked: transcript != null, inspected: 0, grounded: 0 };
  if (transcript != null) {
    const hay = [transcript, ...extraSources].map(squash).join('\n');
    for (const q of quotes) {
      quoteStats.inspected++;
      if (hay.includes(q.norm)) quoteStats.grounded++;
      else add('D3_QUOTE_NOT_FOUND', `${q.line} 行目: 答案・問題文に無い引用 「${q.raw.slice(0, 40)}」`);
    }
    if (quotes.length === 0) add('D3_NO_QUOTES', `引用（${MIN_QUOTE_CHARS} 字以上の「」）が 1 件も無い。優先して直したい箇所は答案の引用で示す`);
  }

  // D4
  const axisStats = { checked: axes.length > 0, expected: axes.length, ok: 0 };
  const overall = text.match(/(?:全体|総合|総評)[^\n:：]{0,8}[:：]\s*\**\s*([ABC])(?![A-Za-z])/);
  if (axes.length > 0) {
    if (!overall) add('D4_NO_OVERALL', '全体の判定（「全体: B」の形）が無い');
    const rows = readAxisRows(text);
    for (const axis of axes) {
      const row = rows.find((c) => c[0].includes(axis));
      if (!row) { add('D4_AXIS_MISSING', `観点表に「${axis}」の行が無い`); continue; }
      const verdict = (row[1] ?? '').replace(/[*\s]/g, '');
      const reason = (row[2] ?? '').trim();
      if (!/^[ABC]$/.test(verdict)) add('D4_AXIS_BAD_VERDICT', `「${axis}」の判定が A/B/C でない: "${row[1] ?? ''}"`);
      else if ([...reason].length < 3) add('D4_AXIS_NO_REASON', `「${axis}」の理由が無い・短すぎる`);
      else axisStats.ok++;
    }
  }

  // D5
  const blocks = extractExampleBlocks(text);
  const exampleStats = { checked: transcript != null, blocks: blocks.length, numbers: 0, blanks: 0 };
  if (mode === 'shindan' && blocks.length > 0) add('D5_REWRITE_IN_SHINDAN', '診断に組み直し・書き換えの例がある（診断は例文を出さない）');
  if (transcript != null) {
    const have = new Set(numberTokens([transcript, ...extraSources].join('\n')));
    for (const b of blocks) {
      exampleStats.blanks += (b.body.match(BLANK_RE) ?? []).length;
      if (!NOTE_RE.test(b.body)) add('D5_NO_NOTE', `${b.startLine} 行目「${b.heading}」に「ご自身の事実に置き換えて」の注記が無い`);
      for (const n of new Set(numberTokens(b.body))) {
        exampleStats.numbers++;
        if (!have.has(n)) add('D5_UNGROUNDED_NUMBER', `${b.startLine} 行目「${b.heading}」の数値 "${n}" が答案・問題文に無い（〇〇の空欄にする）`);
      }
    }
  }

  return { ok: violations.length === 0, violations, stats: { quotes: quoteStats, axes: axisStats, example: exampleStats, mode } };
}

/** プロファイルの「観点（機械検査が読む）: a / b / c」の行から観点名を取る（無ければ空配列） */
export function readAxesFromProfile(profileText) {
  const m = String(profileText ?? '').match(/^観点（機械検査が読む）[:：]\s*(.+)$/m);
  return m ? m[1].split(/\s*[／/、]\s*/).map((s) => s.trim()).filter(Boolean) : [];
}
