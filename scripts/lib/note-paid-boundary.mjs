/**
 * note-paid-boundary.mjs — note 有料記事の境界見出し（paidBoundary）の解決と、添付 PDF の公開後ゲート
 *
 * 境界の優先順位は CLI の --boundary-regex > 原稿 frontmatter の paidBoundary > 既定「試験問題|予想問題」。
 * note-publish と note-attach-file が同じ規則で引く（2026-12-02、note-attach-file だけ既定のまま
 * paidBoundary を読まず、測量士の過去問 PDF の再公開が境界検証 NG＝exit 8 で止まった・DN-1357）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { escapeRegExp } from './regexp-escape.mjs';

export const DEFAULT_PAID_BOUNDARY = '試験問題|予想問題';

/** frontmatter の 1 行の値（引用符を外す）。無ければ ''。 */
export function frontmatterValue(raw, key) {
  const fm = String(raw).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const m = fm.match(new RegExp('^' + escapeRegExp(key) + ':\\s*(?:"(.*?)"|\'(.*?)\'|(.+?))\\s*$', 'm'));
  return (m || []).slice(1).find(Boolean) || '';
}

/** 境界見出しの regex 文字列（H2 innerText の先頭一致に使う）。 */
export function resolvePaidBoundary({ cli = '', paidBoundary = '' } = {}) {
  return cli || paidBoundary || DEFAULT_PAID_BOUNDARY;
}

/**
 * 添付する PDF の置き場（記事 dir か dir/pdf）から、noteId（公開キー）か noteDraftId が一致する
 * article*.md を逆引きする。見つからなければ null。
 */
export function findArticleForNote(fileAbs, noteKey) {
  const dir = dirname(fileAbs).replace(/\\/g, '/');
  const keyRe = new RegExp(`^(?:noteId|noteDraftId):\\s*["']?${escapeRegExp(noteKey)}["']?\\s*$`, 'm');
  for (const d of [...new Set([dir, dir.replace(/\/pdf$/, '')])]) {
    if (!existsSync(d)) continue;
    for (const n of readdirSync(d)) {
      if (!/^article(-[^/\\]+)?\.md$/.test(n)) continue;
      const path = join(d, n);
      const raw = readFileSync(path, 'utf8');
      if (keyRe.test(raw)) return { path, raw };
    }
  }
  return null;
}

/**
 * 境界見出しの先頭一致 regex。境界は「|」区切りの見出しの候補として扱い、各候補は文字どおりに照合する
 * （CLI・原稿から来る文字列を regex として実行しない。「2. コンクリート工」の「.」も文字のまま）。
 */
export function boundaryHeadingRe(boundary) {
  return new RegExp('^(?:' + String(boundary).split('|').map(escapeRegExp).join('|') + ')');
}

/**
 * 有料エリア画面の並びを読む（page.evaluate に渡すので、外の変数を使わない）。添付のカードは tag:'FILE' と
 * ファイル名で返す。リンクカードの URL（…/xxx.pdf）は添付ではない。
 * @returns {{tag:string,text:string}[]}
 */
export function readBoundarySeq() {
  const CARD = 'figure,[embedded-service],[data-name],a[href*="attachments/download"]';
  const textOf = (el) => el.innerText ?? el.textContent ?? '';
  return Array.from(document.querySelectorAll('h1,h2,h3,p,button,[role=button],' + CARD)).flatMap((el) => {
    if (!el.matches(CARD)) return [{ tag: el.tagName, text: textOf(el) }];
    if (el.parentElement?.closest(CARD)) return []; // 入れ子のカードは外側だけ数える
    return textOf(el).split('\n').filter((t) => !/https?:\/\//i.test(t))
      .flatMap((t) => t.match(/\S.*?\.pdf(?![a-z0-9])/i)?.[0] ?? []).map((text) => ({ tag: 'FILE', text: text.normalize('NFC') }));
  });
}

/** 有料記事で無料のまま配る添付のファイル名（frontmatter `freeAttachments`・読点かカンマ区切り）。 */
export const freeAttachmentNames = (raw) => frontmatterValue(raw, 'freeAttachments').split(/[,、]/).map((s) => s.trim().normalize('NFC')).filter(Boolean);

/**
 * ラインより前（無料側）に有料の添付が無いかを判定する（pure）。境界見出しは見ないので、ラインを動かさない更新でも使える。
 * 無料で配ると原稿に書いたもの（freeAttachments）は除く（DN-1461）。添付があるのにラインを読めないときは、
 * どちら側にあるか分からないので NG。添付が並びに 1 つも無ければ OK（files が 0 であることは呼び出し側に見せる）。
 * @param {{tag:string,text:string}[]} seq
 */
export function attachmentSideVerdict(seq, { freeAttachments = [] } = {}) {
  const lineIdx = seq.findIndex((el) => /このラインより先を有料にする/.test(el.text || ''));
  const files = seq.filter((el) => el.tag === 'FILE').length;
  const leakedFiles = seq.slice(0, Math.max(0, lineIdx))
    .filter((el) => el.tag === 'FILE' && !freeAttachments.includes(el.text)).map((el) => el.text);
  return { lineIdx, files, leakedFiles, attachmentsOk: leakedFiles.length === 0 && (lineIdx >= 0 || files === 0) };
}

/**
 * 有料エリア画面の並び（h1/h2/h3/p/button の tag と text）から、ライン「このラインより先を有料にする」が
 * 境界見出しの直前にあるかを判定する（pure）。間に本文が 1 つでもあれば NG。
 * ラインより前に添付があれば、無料で配ると原稿に書いたもの（freeAttachments）を除いて NG（有料の付録の無料漏れ・DN-1461）。
 * @param {{tag:string,text:string}[]} seq
 */
export function boundaryVerdict(seq, boundary, { freeAttachments = [] } = {}) {
  const bre = boundaryHeadingRe(boundary);
  const { lineIdx, files, leakedFiles } = attachmentSideVerdict(seq, { freeAttachments });
  const hIdx = seq.findIndex((el) => el.tag === 'H2' && bre.test((el.text || '').trim()));
  let between = 0;
  if (lineIdx >= 0 && hIdx > lineIdx) {
    for (let i = lineIdx + 1; i < hIdx; i++) {
      const tx = (seq[i].text || '').trim();
      if (tx && !/ラインをこの場所に変更|このラインより先/.test(tx)) between++;
    }
  }
  return { lineIdx, hIdx, between, files, leakedFiles,
    boundaryBeforeExam: lineIdx >= 0 && hIdx > lineIdx && between === 0 && leakedFiles.length === 0 };
}

/**
 * 公開後の添付ゲート（pure）。記事 dir に PDF がある記事は、作者として数えた公開ページの添付が
 * 必要数に届かない、または数えられないときは失敗（exit 9）。
 * @param {{pdfCount:number, liveCount:number|null}} p liveCount=null は数えられなかった
 */
export function pdfAttachmentGate({ pdfCount, liveCount }) {
  if (!pdfCount) return { ok: true, exitCode: 0, reason: 'PDF なし' };
  if (!Number.isInteger(liveCount) || liveCount < 0) {
    return { ok: false, exitCode: 9, reason: '公開ページの添付を数えられない' };
  }
  if (liveCount < pdfCount) return { ok: false, exitCode: 9, reason: `必要な PDF は ${pdfCount} 件、公開ページの添付は ${liveCount} 件` };
  return { ok: true, exitCode: 0, reason: `公開ページの添付 ${liveCount} 件` };
}
