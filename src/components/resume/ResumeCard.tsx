'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import Arrow from '@/components/ui/Arrow/Arrow';
import { parseSession } from '@/lib/quiz/select';
import { quizStorageKeys, readStored } from '@/lib/quiz/storage';
import { clearResume, readResume, removeResume, setResumeEnabled, RESUME_KEY, RESUME_OFF_KEY, type ResumeEntry } from '@/lib/resume/store';
import { resumeTarget, type ResumeIndex, type ResumeTarget } from '@/lib/resume/target';

interface Quiz { readonly exam: string; readonly label: string; readonly href: string }
const storage = () => window.localStorage;
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** 途中で止めた 3 問など（演習の記録。src/lib/quiz）。解き終えた組は続きではないので出さない */
function pausedQuiz(quizzes: readonly Quiz[]): ResumeTarget | null {
  for (const quiz of quizzes) {
    const session = parseSession(readStored(storage, quizStorageKeys(quiz.exam).quick));
    if (!session) continue;
    const rest = session.ids.filter((id) => !(id in session.answers)).length;
    if (rest > 0) return { href: quiz.href, qualification: quiz.label, title: '過去問の演習', action: `残り${rest}問から再開する`, done: false };
  }
  return null;
}

/** 返事が来ないまま「確かめています」を出し続けない。古いブラウザ（AbortSignal.timeout なし）は待つだけ */
const giveUp = () => ('timeout' in AbortSignal ? AbortSignal.timeout(6000) : null);

async function latestTarget(entries: readonly ResumeEntry[]): Promise<ResumeTarget | null> {
  const indexes = new Map<string, ResumeIndex | null>();
  // 記事が無くなっていたら、その記録を消して次に新しい記録へ（読むのは多くて 3 資格）
  for (const entry of entries.slice(0, 5)) {
    if (!indexes.has(entry.c)) {
      if (indexes.size >= 3) break;
      const res = await fetch(`/resume/${entry.c}.json`, { signal: giveUp() });
      if (!res.ok && res.status !== 404) return null;
      indexes.set(entry.c, res.ok ? await res.json() as ResumeIndex : null);
    }
    const index = indexes.get(entry.c);
    const target = index ? resumeTarget(entry, index) : null;
    if (target) return target;
    removeResume(storage, entry.s);
  }
  return null;
}

/** 前回の続き 1 件。category を渡すと、その資格の記録だけを見る */
export default function ResumeCard({ slotId, category, quizzes }: { slotId: string; category?: string | undefined; quizzes: readonly Quiz[] }) {
  const [target, setTarget] = useState<ResumeTarget | null>(null);
  const [notice, setNotice] = useState('');
  const show = useCallback((on: boolean) => { const slot = document.getElementById(slotId); if (slot) slot.hidden = !on; }, [slotId]);

  const load = useCallback(() => {
    if (readStored(storage, RESUME_OFF_KEY)) { show(false); return undefined; }
    const entries = readResume(storage).filter((e) => !category || e.c === category);
    const quiz = pausedQuiz(quizzes);
    if (!quiz && entries.length === 0) { show(false); return undefined; }
    show(true);
    let active = true;
    // 一覧を読めない（通信が切れた・6 秒返事が無い）ときは枠を閉じる。記録は残す
    Promise.resolve(quiz ?? latestTarget(entries)).catch(() => null).then((next) => { if (active) { setTarget(next); if (!next) show(false); } });
    return () => { active = false; };
  }, [category, quizzes, show]);

  // サイト内の移動ではスクリプトが動かないので、ここでも描画の前に枠を開け閉めする
  useClientLayoutEffect(() => {
    let stop = load();
    const again = () => { stop?.(); stop = load(); };
    const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === RESUME_KEY || e.key === RESUME_OFF_KEY) again(); };
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) again(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShow);
    return () => { stop?.(); window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', onShow); };
  }, [load]);

  const clear = () => { clearResume(storage, quizzes.map((quiz) => quiz.exam)); setTarget(null); setNotice('続きの履歴を消しました。演習の正誤と復習の記録は残っています。'); };
  const stop = () => {
    const ok = setResumeEnabled(storage, false);
    setTarget(null);
    setNotice(ok ? 'これからは続きを保存しません。プライバシーポリシーの画面で元に戻せます。' : 'この端末では設定を保存できませんでした。');
  };

  return (
    <section aria-label="前回の続き" data-cta="nav" data-cta-label={category ? 'resume-category' : 'resume-home'} data-pagefind-ignore="" className="google-anno-skip">
      {notice ? <p role="status" className="rounded-card-inline border border-(--rule-soft) bg-(--paper) dark:border-(--rule-soft) flex min-h-20 items-center p-4 text-sm leading-6 text-(--ink-body)">{notice}</p> : (
        <div className="rounded-card-inline border border-(--rule-soft) bg-(--paper) dark:border-(--rule-soft) border-l-4 border-l-(--accent) p-3 sm:p-4">
          {target ? (
            <Link href={target.href} prefetch={false} className="focus-ring group flex min-h-14 items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-(--ink-body)">前回の続き・{target.qualification}</span>
                <span className="block truncate font-bold text-(--ink) group-hover:text-(--accent)">{target.title}</span>
                <span className="block truncate text-xs text-(--ink-body)">{target.action}</span>
              </span>
              <Arrow className="text-(--accent)" />
            </Link>
          ) : (
            <p className="flex min-h-14 items-center text-sm text-(--ink-body)">前回の続きを確かめています</p>
          )}
          <Disclosure variant="plain" chevron="start" summary="この端末に保存しています" className="mt-1 text-xs text-(--ink-body)">
            <p className="leading-5">読んだ記事と問題番号だけを、このブラウザに90日まで残します（途中の演習は解き終えるまで）。この履歴はほかの端末やサイトの運営者に送りません。</p>
            <div className="mt-1 flex flex-wrap gap-x-5">
              <button type="button" onClick={clear} className="focus-ring min-h-11 font-bold text-(--accent) underline underline-offset-4">履歴を消す</button>
              <button type="button" onClick={stop} className="focus-ring min-h-11 font-bold text-(--accent) underline underline-offset-4">再開履歴を保存しない</button>
            </div>
          </Disclosure>
        </div>
      )}
    </section>
  );
}
