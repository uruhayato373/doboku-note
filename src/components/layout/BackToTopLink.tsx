'use client';

import type { MouseEvent } from 'react';
import { WIDE_CONTAINER } from './container';

/**
 * 本文とフッターの間に置く「ページの先頭へ」。画面に固定しない（右下の固定ボタンは、スクロールの途中で広告の枠に重なっていた・2026-12-26）。
 * JS が動くときは URL に #top を残さずに戻し（GA4 のページが分かれる）、キーボードの現在地も先頭へ移す。
 */
export default function BackToTopLink() {
  const toTop = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'instant' });
    const header = document.querySelector('header');
    header?.setAttribute('tabindex', '-1');
    header?.focus({ preventScroll: true });
  };
  return (
    <div className={`${WIDE_CONTAINER} mt-10 flex justify-center`}>
      <a href="#top" onClick={toTop} className="focus-ring inline-flex min-h-11 items-center gap-2 px-4 text-sm text-(--ink-body) transition-colors hover:text-(--accent)">
        <span aria-hidden="true">↑</span>ページの先頭へ
      </a>
    </div>
  );
}
