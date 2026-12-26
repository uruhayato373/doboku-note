/**
 * note-draft-guard.mjs — 公開中の記事に「公開されていない下書き」が残っているとき、編集画面を開く前に止める（DN-1534）。
 *
 * なぜ: 下書きがある記事は、エディタが公開版ではなく下書きを開く。その上でカバー・タグ・価格・末尾の案内だけを変えて
 * 「更新する」を押しても、下書きの本文（全文置換が途中で止まった版・追記する前の版など）がそのまま公開される。
 * 止めていたのは note-patch-body だけで、部分更新のほかの処理は素通りだった（2026-12-25）。
 *
 * 使い方: エディタへ移る直前に `await requireNoStrayDraft(ctx, noteId)`。下書きが残る・読めないときは例外にして、開かずに終える。
 * 本文をまるごと原稿で置き換える更新（note-update-body の body）は、下書きの中身を使わないので対象外。
 * 復旧: 編集画面で下書きと公開版の差を見て、要る変更だけを原稿へ写してから下書きを片付ける（手順は .claude/knowledge/reference/note-correction-procedure.md「残った下書きの片付け」）。
 */
import { readNoteAsAuthor } from './note-tag-editor.mjs';

/**
 * 著者として読んだ API の data を、下書きの判定に渡す形にする。has_draft が応答に無ければ null のまま
 * （false に丸めると「下書きなし」として先へ進む・DN-1552）。
 */
export function authorBodyState(d) {
  return {
    body: d.body || '',
    status: d.status ?? null,
    hasDraft: typeof d.has_draft === 'boolean' ? d.has_draft : null,
    separator: d.separator || null,
  };
}

/** @param {{ status?: string|null, hasDraft?: boolean|null } | null} note readNoteAsAuthor の戻り値 */
export function strayDraftVerdict(note) {
  if (!note) return { ok: false, reason: '記事の状態を読めない（ログイン切れ・note の制限）。下書きの有無が分からないので開かない' };
  if (note.status === 'draft') return { ok: true, reason: null }; // 未公開の記事は下書きそのものを直す
  if (typeof note.hasDraft !== 'boolean') return { ok: false, reason: '下書きの有無が API の応答に無い。分からないので開かない' };
  if (note.hasDraft) return { ok: false, reason: '公開されていない下書きが残っている。このまま更新すると下書きの本文が公開される' };
  return { ok: true, reason: null };
}

export async function requireNoStrayDraft(ctx, noteId, { read = readNoteAsAuthor, hint = null } = {}) {
  const v = strayDraftVerdict(await read(ctx, noteId));
  if (!v.ok) throw new Error(`stray-draft ${noteId}: ${v.reason}${hint ? `（${hint}）` : ''}`);
}
