/**
 * note-pdf-text.mjs — 配布 PDF の文字が、今の原稿から作る PDF と同じかを文の単位で比べる（check-note-pdf-text とテストが使う）。
 * 配布 PDF は Git に無く、原稿だけを直しても PDF は古いまま残る（2026-12-25・DN-1545）。
 */
import { createHash } from 'node:crypto';
import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import remarkHtml from 'remark-html';
import { decodeEntities } from './answer-marks.mjs';

const processor = remark().use(remarkGfm).use(remarkHtml);
const ENTITIES = { lt: '<', gt: '>', quot: '"', amp: '&' };

/** 見た目だけの差（空白・改行・全半角・横棒・空欄の【】）を除く。PDF の折り返しで横棒と長音が入れ替わるので両方とも落とす。 */
export const normalizePdfText = (s) =>
  s.normalize('NFKC').replace(/[\s\u200b]+/g, '').replace(/[【】]/g, '').replace(/[‐‑–—−ー-]/g, '');

/** 原稿の抜粋（extract の md）を、PDF に印字される文の配列にする。短い断片は偶然の一致が多いので見ない。 */
export function pdfSentences(md) {
  const html = String(processor.processSync(md));
  const text = html
    .replace(/\[\[[^\]]*\]\]/g, '\n') // 記入欄マーカーは罫線になり文字では残らない
    .replace(/<[^>]+>/g, '\n')
    .replace(/\*\*/g, '')
    .replace(/&(lt|gt|quot|amp);/g, (_, k) => ENTITIES[k]);
  return [...new Set(decodeEntities(text).split(/[\n。]/).map(normalizePdfText).filter((x) => x.length >= 8))];
}

/** 原稿にあって PDF に無い文。原稿の文を直すか足すと 1 件以上になる。 */
export function missingInPdf(md, pdfText) {
  const pdf = normalizePdfText(pdfText);
  return pdfSentences(md).filter((x) => !pdf.includes(x));
}

/** 基準線に書く印。文そのものは書かない。 */
export const sentenceMark = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

/** 基準線（既知の差）に無い文だけを返す。 */
export const newlyMissing = (missing, known = []) => missing.filter((x) => !known.includes(sentenceMark(x)));

/** 数値・年の書き方。丸数字や見出しの番号は NFKC で数字になるが、文の意味を変える値だけを拾うため単位か年の付く形に限る。 */
const VALUES = /(?:令和|平成)\d+年|R\d{1,2}|\d+(?:\.\d+)?(?:mm|cm|m3|m|%|°C|時間|日|か月|年|kN|N\/mm2)/g;

/** 1級・2級を取り違えた PDF か。冒頭に自分の級が無く、もう一方の級がある。 */
function wrongGrade(pdf, title) {
  const own = normalizePdfText(title).match(/[12]級/)?.[0];
  const head = pdf.slice(0, 200);
  return Boolean(own) && !head.includes(own) && head.includes(own === '1級' ? '2級' : '1級');
}

/**
 * 配布 PDF の古さを分ける。
 *   grade   もう一方の級の PDF が付いている
 *   error   誤りだと確かめた記述（台帳の型）が PDF に残る → 差し替えが要る
 *   number  原稿にある数値・年が PDF のどこにも無い → 人が読んで error か否かを決める
 *   cover   差が題名だけ
 *   wording 言い回しの差
 *   same    差なし
 */
export function classifyPdfDiff({ pdfText, missing, title = '', errors = [] }) {
  const pdf = normalizePdfText(pdfText);
  if (wrongGrade(pdf, title)) return { kind: 'grade', ids: [] };
  const found = errors.filter((e) => pdf.includes(normalizePdfText(e.text)));
  if (found.length) return { kind: 'error', ids: found.map((e) => e.id) };
  if (!missing.length) return { kind: 'same', ids: [] };
  const values = missing.flatMap((s) => s.match(VALUES) ?? []).filter((v) => !pdf.includes(v));
  if (values.length) return { kind: 'number', ids: [...new Set(values)] };
  const heading = normalizePdfText(title);
  return { kind: missing.every((s) => heading.includes(s)) ? 'cover' : 'wording', ids: [] };
}
