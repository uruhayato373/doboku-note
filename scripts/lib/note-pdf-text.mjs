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
