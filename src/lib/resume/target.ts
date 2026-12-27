import type { ResumeEntry } from './store';

/** /resume/<資格>.json の 1 記事。p=公開 URL・t=題名・r=版・q=設問の ID → 表示名・n=次に解く/読む（URL・題名） */
export interface ResumeDoc { readonly p: string; readonly t: string; readonly r: string; readonly q?: Readonly<Record<string, string>>; readonly n?: readonly [string, string] }
export interface ResumeIndex { readonly label: string; readonly docs: Readonly<Record<string, ResumeDoc>> }

export interface ResumeTarget {
  readonly href: string;
  readonly qualification: string;
  readonly title: string;
  readonly action: string;
  readonly done: boolean;
}

/** サイト内の /exam/ 配下だけを行き先にする */
const SAFE = /^\/exam\/[a-z0-9][a-z0-9/-]*$/;

/**
 * 記録 1 件の行き先。記事が無くなった・一覧に無いときは null（呼び出し側が記録を消す）。
 * 設問は、版が同じで一覧に ID があるときだけ直接開く。版が変わっていれば記事の先頭へ（違う問題を黙って開かない）。
 */
export function resumeTarget(entry: ResumeEntry, index: ResumeIndex): ResumeTarget | null {
  const doc = Object.hasOwn(index.docs, entry.s) ? index.docs[entry.s] : undefined;
  if (!doc || !SAFE.test(doc.p)) return null;
  const base = { qualification: index.label };
  if (entry.d && doc.n && /^\/exam\//.test(doc.n[0])) {
    return { ...base, href: doc.n[0], title: doc.n[1], action: `${doc.t}は最後まで進みました。次はこちら`, done: true };
  }
  const same = entry.r === doc.r;
  const question = same && entry.h && doc.q && Object.hasOwn(doc.q, entry.h) ? doc.q[entry.h] : undefined;
  if (doc.q) {
    return { ...base, done: false, title: question ? `${doc.t} ${question}` : doc.t, href: question ? `${doc.p}#${entry.h}` : doc.p, action: question ? 'この問題から再開する' : '最初から開く' };
  }
  // 記事の見出しは、着いた先に無ければ記事の先頭が開くだけなので、版が同じときだけ付ける
  return { ...base, done: false, title: doc.t, href: same && entry.h ? `${doc.p}#${encodeURIComponent(entry.h)}` : doc.p, action: '続きを読む' };
}
