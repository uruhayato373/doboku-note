/**
 * note-paid-line-check.mjs — 有料エリア画面を読み、公開・更新してよいかを決める共通の検査（DN-1357）。
 *
 * note-live-publish・note-append-cta・note-convert-to-paid が「更新する」を押す前に呼ぶ。
 * boundary を渡すと、ラインが境界見出しの直前にあることと、無料側に添付が漏れていないことを見る。
 * 渡さなければ（ラインを動かさない更新）、添付の漏れだけを見る。判定は note-paid-boundary.mjs の純関数。
 */
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { REPO_ROOT } from './repository-paths.mjs';
import { articleNoteId, walkArticles } from './note-attachments.mjs';
import { attachmentSideVerdict, boundaryVerdict, freeAttachmentNames, readBoundarySeq } from './note-paid-boundary.mjs';

/** 原稿の freeAttachments（無料で配る添付のファイル名）を noteId から引く。原稿が無ければ空＝漏れとして止める側に倒す。 */
export function freeAttachmentsOf(noteId, { root = REPO_ROOT } = {}) {
  for (const file of walkArticles(join(root, 'content/note'))) {
    const raw = readFileSync(file, 'utf8');
    if (articleNoteId(raw) === noteId) return freeAttachmentNames(raw);
  }
  return [];
}

/**
 * @param {import('playwright').Page} page 有料エリア設定の画面
 * @returns {Promise<{ok:boolean, lineIdx:number, files:number, leakedFiles:string[]}>}
 */
export async function checkPaidLine(page, noteId, { boundary = '', tag = '[boundary]', root = REPO_ROOT } = {}) {
  const seq = await page.evaluate(readBoundarySeq);
  const judge = (freeAttachments) => (boundary ? boundaryVerdict(seq, boundary, { freeAttachments }) : attachmentSideVerdict(seq, { freeAttachments }));
  let verdict = judge([]);
  // 原稿を探すのは無料側に添付があったときだけ（ふだんは 1,000 本近い原稿を読まない）
  if (verdict.leakedFiles.length) verdict = judge(freeAttachmentsOf(noteId, { root }));
  console.log(`${tag} boundary verify:`, JSON.stringify(verdict));
  if (verdict.leakedFiles.length) {
    console.error(`${tag} 添付が有料ラインより前（無料側）にある: ${verdict.leakedFiles.join('、')}。無料で配るものなら原稿の freeAttachments に書く。`);
  } else if (verdict.files && verdict.lineIdx < 0) {
    console.error(`${tag} 添付はあるが有料ラインの位置を読めず、有料側にあると確かめられない。`);
  }
  return { ...verdict, ok: boundary ? verdict.boundaryBeforeExam : verdict.attachmentsOk };
}
