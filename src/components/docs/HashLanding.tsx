'use client';

import { useEffect } from 'react';

/** 戻る・進むで来た時刻。モジュールは記事を最初に開いたときに読まれ、以後は残る */
let poppedAt = -Infinity;
let landed = false;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { poppedAt = performance.now(); });

/** 高さが落ち着くまで合わせ直す長さ */
const SETTLE_MS = 1200;

/**
 * サイト内のリンクで設問（#問題-no14）へ移ったとき、見出しを画面の上に着かせる。
 * スマホの過去問は画面外の段落を仮の高さで並べる（globals.css の data-offscreen-render）ので、着地の直後に周りが実寸へ置き換わり、
 * 見出しが 200px 以上うしろへずれる。直接開いたときはブラウザが合わせ直し、戻る・進むは元の位置へ復帰するので、どちらも触らない。
 */
export default function HashLanding() {
  useEffect(() => {
    const documentLoad = !landed && new URL(performance.getEntriesByType('navigation')[0]?.name ?? 'about:blank').pathname === window.location.pathname;
    landed = true;
    const heading = window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (documentLoad || !heading || performance.now() - poppedAt < 3000) return undefined;
    const until = performance.now() + SETTLE_MS;
    const controller = new AbortController();
    const stop = () => controller.abort();
    // 読む人が動かし始めたら手を出さない
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(type, stop, { passive: true, signal: controller.signal });
    let top = Infinity;
    const align = () => {
      if (controller.signal.aborted || performance.now() > until) return stop();
      const now = heading.getBoundingClientRect().top;
      if (Math.abs(now - top) > 1) {
        heading.scrollIntoView({ block: 'start', behavior: 'instant' });
        top = heading.getBoundingClientRect().top;
      }
      window.setTimeout(align, 50);
    };
    align();
    return stop;
  }, []);
  return null;
}
