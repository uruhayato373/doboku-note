'use client';

import { useEffect } from 'react';
import { readResume, saveResume } from '@/lib/resume/store';

/** 見出しに着いてからこの時間とどまったら「学習した」とみなす（目次から飛ぶ途中の一瞬の通過を記録しない） */
const DWELL_MS = 4000;

/**
 * 資格試験の記事で、いま読んでいる見出し（過去問は設問）をこの端末に残す。描画はしない。
 * 残す中身と期限は src/lib/resume/store.ts。設問の解答を開いた・選択肢を選んだときは待たずに残す。
 */
export default function ResumeRecorder({ category, slug, version, lastQuestion }: { category: string; slug: string; version: string; lastQuestion?: string | undefined }) {
  useEffect(() => {
    const storage = () => window.localStorage;
    const article = document.querySelector('article');
    if (!article) return undefined;
    const headings = [...article.querySelectorAll<HTMLElement>('h2[id], h3[id]')];
    let saved = '';
    let timer = 0;
    const save = (id: string | undefined) => {
      const done = Boolean(lastQuestion) && id === lastQuestion;
      const key = `${id ?? ''}|${done}`;
      if (key === saved) return;
      if (saveResume(storage, { c: category, s: slug, r: version, t: Date.now(), ...(id ? { h: id } : {}), ...(done ? { d: 1 as const } : {}) })) saved = key;
    };
    /** 画面の上から 4 割の線より上にある、いちばん下の見出し */
    const current = () => {
      const line = window.innerHeight * 0.4;
      let id: string | undefined;
      for (const h of headings) {
        if (h.getBoundingClientRect().top > line) break;
        id = h.id;
      }
      return id;
    };
    const settle = () => {
      window.clearTimeout(timer);
      const id = current();
      timer = window.setTimeout(() => { if (document.visibilityState === 'visible' && current() === id) save(id); }, DWELL_MS);
    };
    /** 解答を開いた設問は、待たずに残す */
    const act = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest('summary, button, label, input')) return;
      const before = headings.filter((h) => Boolean(h.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1);
      if (before) save(before.id);
    };
    // 開いただけの記事は、残してある続きの位置を先頭で上書きしない。読み進めた（スクロールした・解答を開いた）ときに更新する
    if (!readResume(storage).some((e) => e.s === slug)) settle();
    window.addEventListener('scroll', settle, { passive: true });
    article.addEventListener('click', act);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', settle);
      article.removeEventListener('click', act);
    };
  }, [category, slug, version, lastQuestion]);
  return null;
}
