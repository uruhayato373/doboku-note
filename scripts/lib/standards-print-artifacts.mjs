/**
 * standards-print-artifacts.mjs — 基準書の版面に混ざる印刷用の文字と、長音「ー」の化けを取り除く（DN-1564）。
 *
 * 原典（content/site/standards-library/）は版面のテキスト層の逐語なので書き換えず、章記事を作る側で除く。
 *   1. 組版ファイル名（`25802(CS)15.indd　2`）・`（白　紙）`・`（本文なし）` … 出力の Markdown から除く。
 *      原本照合で組み直した表（content/sources/standards/tables）の版面にも入っているので、入力側では除かない
 *      （版面のハッシュ＝組み直しの鍵が変わる）
 *   2. 印刷ページ番号 … 物理ページと番号の差がほかのページと揃うものだけを除く（表の数値・項番と区別する根拠）。
 *      組み直した表が番号を単独の text にした分は、出力の番号だけの行を folioTokens で落とす
 *   3. 長音の化け（`コンクリ-ト`） … 前後の文字を「ー」にした並びが全文ライブラリに実在する箇所と、
 *      ライブラリに正しい綴りが無い語の一覧（KNOWN_WORDS）だけを直す
 */

// ---- 1. 組版ファイル名・白紙・本文なし ------------------------------------------

const RE_INDD = /(?:印刷管理情報[：:][\s　]*)?25802[\s　]*[(（]CS[)）][\s　]*[0-9０-９]*\.[\s　]*indd(?:[\s　]+[0-9０-９]{1,3}(?![0-9０-９.．]))?/g;
const BLANK = '[（(][\\s　]*白[\\s　]*紙[\\s　]*[）)]';
const NOBODY = '[（(][\\s　]*本[\\s　]*文[\\s　]*な[\\s　]*し[\\s　]*[）)]';
const RE_ARTIFACT = new RegExp(`${RE_INDD.source}|${BLANK}|${NOBODY}`, 'g');
/** 除いた後に残るのが記法と印刷ページ番号だけなら、行ごと落とす（`171（白紙）`・`**（白紙）**`） */
const RE_LEFTOVER = /^[\s　]*(?:(?:[>#-]+|\*\*)[\s　]*)*(?:[0-9]{1,4})?[\s　]*(?:\*\*)?[\s　]*$/;

/** 生成器が「図を入れ終えたら落とす行」に付ける印（印刷ページ番号だけの行は図の置き場所に使う） */
export const DROP_LINE = '\u0001';

/** @param {Set<string>} [folios] この章の印刷ページ番号（folioTokens）。それだけの行が出力に残っていれば落とす */
export function removePrintArtifacts(markdown, folios = new Set()) {
  const out = [];
  let dropped = false;
  let inCode = false;
  for (const line of markdown.split('\n')) {
    if (line.endsWith(DROP_LINE)) { dropped = true; continue; }
    // 原本照合で組み直した表は番号を単独の text にしている（版面では本文と同じ行・空白の形も違う）
    if (!inCode && folios.has(folioKey(line))) { dropped = true; continue; }
    let text = line.replace(RE_ARTIFACT, '');
    if (text !== line) {
      if (RE_LEFTOVER.test(text)) { dropped = true; continue; }
      text = text.replace(/[\s　]+$/, '');
    }
    if (text.startsWith('```')) inCode = !inCode;
    if (dropped && text === '') {
      // 落とした行の前後の空行が 2 本続かないようにする
      if (out.length && out.at(-1) !== '') out.push('');
      continue;
    }
    if (dropped && !inCode && joinAcrossGap(out, text)) { dropped = false; continue; }
    dropped = false;
    out.push(text);
  }
  // 中身が無くなったコードブロックは囲みごと落とす
  return out.join('\n').replace(/^```text\n(?:[\s　]*\n)*```\n(?:\n)?/gm, '').replace(/\n{2,}$/, '\n');
}

const RE_PLAIN_PARAGRAPH = /^(?![|`#<{>]|- |\*\*)\S/;

/**
 * 印刷用の行を落とした所で文が切れていれば、前の段落につなぐ（`…に供する場合で示` ⏎ `（白紙）` ⏎ `す必要がある…`）。
 * 出所の目印（SourceRef）は飛び越す。条件は check-standard-articles の「文の途中で段落が切れていない」と同じ
 */
function joinAcrossGap(out, line) {
  if (!RE_PLAIN_PARAGRAPH.test(line)) return false;
  let at = out.length - 1;
  while (at >= 0 && (out[at] === '' || out[at].startsWith('<SourceRef '))) at -= 1;
  const prev = out[at];
  if (prev === undefined || !RE_PLAIN_PARAGRAPH.test(prev)) return false;
  const afterComma = /[、，]$/.test(prev) && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(line);
  const midSentence = /^[ぁ-ゖ、。ー）」』】〕］]/.test(line) && !/[。）」』：]$/.test(prev) && !/^ここで[、，]/.test(line);
  if (!afterComma && !midSentence) return false;
  out[at] = `${prev}${line}`;
  if (out.at(-1) === '') out.pop();
  out.push('');
  return true;
}

// ---- 2. 印刷ページ番号 ----------------------------------------------------------

const DASH = '[-－―‐−–ー]';
const RE_FOLIO_DASHED = new RegExp(`^[\\s　]*${DASH}[\\s　]*([0-9０-９]{1,4})[\\s　]*${DASH}[\\s　]*$`);
const RE_FOLIO_PAIR = new RegExp(`^[\\s　]*([0-9０-９]{1,2}|[Ⅰ-Ⅹ])[\\s　]*${DASH}[\\s　]*([0-9０-９]{1,4})[\\s　]*$`);
const RE_FOLIO_BARE = /^[\s　]*([0-9０-９]{1,4})[\s　]*$/;
/** 横棒で挟まない番号は、版面の下端（最後の 3 行）か、横向きの頁で番号が先に読まれる 1 行目だけを候補にする */
const TAIL_LINES = 3;

function folioOf(line) {
  let m = line.match(RE_FOLIO_DASHED);
  if (m) return { style: 'dashed', number: Number(m[1].normalize('NFKC')), anywhere: true };
  m = line.match(RE_FOLIO_PAIR);
  if (m) return { style: `pair:${m[1].normalize('NFKC')}`, number: Number(m[2].normalize('NFKC')) };
  m = line.match(RE_FOLIO_BARE);
  return m ? { style: 'bare', number: Number(m[1].normalize('NFKC')) } : null;
}

/**
 * 印刷ページ番号と言える行を返す。根拠は「同じ形で、番号と PDF のページの差が同じ行が、前後 3 ページ以内の
 * ほかの 2 ページ以上にもある」こと。表の数値や項番は、ページが 1 進むごとに 1 増える並びにならない。
 * @param {{ page: number, lines: string[] }[]} pages
 * @returns {Map<number, string[]>} ページ → 除く行（前後の空白を除いた文字列・版面の順）
 */
export function findSequentialFolios(pages) {
  const candidates = [];
  const folios = new Map();
  for (const { page, lines } of pages) {
    const content = lines.filter((line) => line.trim() !== '');
    // 番号 1 行しか無いページは白紙の頁で、その番号は印刷の番号（本文ではない）
    if (content.length === 1 && folioOf(content[0])?.style === 'bare') folios.set(page, [content[0].trim()]);
    content.forEach((line, index) => {
      const folio = folioOf(line);
      const atEdge = index >= content.length - TAIL_LINES || (index === 0 && folio?.style === 'bare');
      if (!folio || (!folio.anywhere && !atEdge)) return;
      candidates.push({ page, text: line.replace(/^[\s　]+|[\s　]+$/g, ''), key: `${folio.style}|${folio.number - page}` });
    });
  }
  const pagesByKey = new Map();
  for (const { page, key } of candidates) pagesByKey.set(key, (pagesByKey.get(key) ?? new Set()).add(page));
  for (const { page, text, key } of candidates) {
    const near = [...pagesByKey.get(key)].filter((other) => other !== page && Math.abs(other - page) <= 3);
    if (near.length >= 2) folios.set(page, [...(folios.get(page) ?? []), text]);
  }
  return folios;
}

const folioKey = (text) => text.replace(/[\\\s　]/g, '');

/**
 * 出力に残る番号の行を落とすための、章の印刷ページ番号（横棒で挟むか「章-頁」の形だけ）。
 * 根拠は「同じ形で番号と PDF のページの差が同じ行が、文書の 2 ページ以上にある」こと。章のページでは、
 * 行の全部か、行の左右の端で 2 字以上の空白で本文と分かれた番号を数える（版面の余白に刷られた番号）。
 * @param {{ page: number, lines: string[] }[]} pages 文書の全ページ
 * @param {Iterable<number>} chapterPages 章の PDF ページ
 * @returns {Set<string>}
 */
export function folioTokens(pages, chapterPages) {
  const seen = new Map();
  for (const { page, lines } of pages) {
    const content = lines.filter((line) => line.trim() !== '');
    content.forEach((line, index) => {
      const folio = folioOf(line);
      if (!folio || folio.style === 'bare' || (!folio.anywhere && index < content.length - TAIL_LINES)) return;
      const key = `${folio.style}|${folio.number - page}`;
      seen.set(key, (seen.get(key) ?? new Set()).add(page));
    });
  }
  // 「章-頁」の形は、白紙の頁を飛ばすと差が 1 ずれる（章扉の 25-1 の次が 25-3）ので、前後 1 の差も根拠に数える
  const established = ({ style, number }, page) => {
    const offsets = style === 'dashed' ? [0] : [-1, 0, 1];
    return new Set(offsets.flatMap((d) => [...(seen.get(`${style}|${number - page + d}`) ?? [])])).size >= 2;
  };
  const wanted = new Set(chapterPages);
  const tokens = new Set();
  for (const { page, lines } of pages) {
    if (!wanted.has(page)) continue;
    for (const line of lines) {
      const parts = line.trim().split(/[\s　]{2,}/);
      for (const part of [line.trim(), parts[0], parts.at(-1)]) {
        const folio = folioOf(part);
        if (folio && folio.style !== 'bare' && established(folio, page)) tokens.add(folioKey(part));
      }
    }
  }
  return tokens;
}

/**
 * 1 つの表の組み直しの中で、組版の行の頁番号が切れて残った数だけの部品（`26` と `20 − 26` が同じ版面にある）。
 * @param {string[]} texts 組み直しの text 部品
 * @returns {Set<string>}
 */
export function splitPageNumbers(texts) {
  const paged = new Set(texts.map((text) => text.match(RE_FOLIO_PAIR)?.[2]).filter(Boolean));
  return new Set(texts.map((text) => text.trim()).filter((text) => paged.has(text)));
}

// ---- 3. 長音の化け --------------------------------------------------------------

const RE_KATAKANA_RUN = /[ァ-ヺー]+/g;
/** カタカナの直後の横棒を持つ語。型式番号（`ア-1`・`モ-A`）は除く */
const RE_BROKEN_WORD = new RegExp(`[ァ-ヺー]+(?:[-－―‐−–](?![0-9０-９A-Za-zＡ-Ｚａ-ｚ])[ァ-ヺー]*)+`, 'g');
const BEFORE = 3;
const AFTER = 2;

/**
 * 全文ライブラリに正しい綴りが無い（化けた形でしか出てこない）語。長い語を先に置く。
 * 化けの横棒と版面の字間の空白を許して当て、横棒だけを「ー」にする
 */
const KNOWN_WORDS = [
  'オーバーコンパクション', 'ロールコーディング', 'ポリイソシアート', 'スカリファイヤー', 'エアースプレー', 'カセイソーダー',
  'プラニメーター', 'トレーサビリティ', '[ベべ]ースプレート', 'スライドルール', 'チームリーダー', 'トラクターモア',
  'コンクリート', 'プレロード', 'プロクター', 'クロメート', 'フォーラム', 'パトロール', 'クリヤー', 'ペーサー',
  'セミナー', 'チーム', 'データ', 'フ ロー',
];
const DASH_CHARS = '[-－―‐−–]';
const RE_KNOWN = KNOWN_WORDS.map((word) => new RegExp(
  word.match(/\[[^\]]+\]|./gu).map((ch) => (ch === 'ー' ? `(?:ー|${DASH_CHARS})` : ch)).join('[ 　]*'), 'g'));
const RE_DASH_CHAR = new RegExp(DASH_CHARS, 'g');
const repairKnownWords = (text) => RE_KNOWN.reduce((out, re) => out.replace(re, (word) => word.replace(RE_DASH_CHAR, 'ー')), text);

/**
 * 全文ライブラリの本文から長音の直し方を作る。横棒を「ー」にした前後の並び（前 3 字・後 2 字まで）が
 * どこかの本文のカタカナ語に実在するときだけ直す。区切りの横棒（`プラスチック－メタクリル`・
 * `デザイン－道路…`）は、その並びの語が無いので残る。
 * @param {Iterable<string>} texts
 * @returns {(text: string) => string}
 */
export function chouonRepairer(texts) {
  const runs = new Set();
  for (const text of texts) for (const run of text.match(RE_KATAKANA_RUN) ?? []) runs.add(run);
  const corpus = `\n${[...runs].join('\n')}\n`;
  const cache = new Map();
  const repair = (word) => {
    const chars = [...word];
    for (let i = 0; i < chars.length; i += 1) {
      if (/[ァ-ヺー]/.test(chars[i])) continue;
      let head = i;
      while (head > 0 && i - head < BEFORE && /[ァ-ヺー]/.test(chars[head - 1])) head -= 1;
      let tail = i + 1;
      while (tail < chars.length && tail - i - 1 < AFTER && /[ァ-ヺー]/.test(chars[tail])) tail += 1;
      const before = chars.slice(head, i).join('');
      const after = chars.slice(i + 1, tail).join('');
      // 後ろは 2 字で当たらなければ 1 字で見る（`スリ-ブソケット` は `スリーブ` まで実在する）。
      // 前が 1 字（`ア－ウ` のような範囲と区別しにくい）は、語の頭から実在するときだけ
      const tails = after ? [after, after[0]] : [''];
      const found = before.length >= 2
        ? tails.some((part) => corpus.includes(`${before}ー${part}`))
        : after !== '' && corpus.includes(`\n${before}ー${after}`);
      if (found) chars[i] = 'ー';
    }
    return chars.join('');
  };
  return (text) => repairKnownWords(text).replace(RE_BROKEN_WORD, (word) => {
    if (!cache.has(word)) cache.set(word, repair(word));
    return cache.get(word);
  });
}
