'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { questionBarState } from '@/lib/question-bar.mjs';
import { QuestionChipList, QuestionNextLinkRow, type QuestionChipItem, type QuestionNextLinks } from './QuestionChips';

/**
 * 年度別過去問の上端の追従バー（PC・スマホ共通・2026-11-26）。冒頭の目次（#question-jump）が画面の上へ外れたら、
 * 本文の列の幅で画面の上端に「いまの問題／全何問」と「番号を選ぶ」を出し、押すと群と番号・前後の年度・演習アプリが開く。
 *
 * - 記事の枠は overflow:hidden なので position:sticky は効かない。fixed にして、幅と左端は本文の列（[data-question-column]）に合わせる。
 * - 広告の枠（手動・自動広告とも）には重ねない。枠が近づく前に引っ込め、過ぎたら戻す。最後の設問の解説が終わったら出さない
 *   （判定は src/lib/question-bar.mjs・2026-12-26 の全ページ診断で、記事末と本文中の枠に重なっていた）。
 * - いまの問題は、見出しが画面の上端から OFFSET_PX より上にある最後の問題。
 */
const OFFSET_PX = 160;
const AD_SELECTOR = '[data-adsense], ins.adsbygoogle, .google-auto-placed';

/** 最後の設問の解説が終わる要素。設問の後ろの H2（出典・まとめなど）、無ければ本文の末尾の目印 */
function findEnd(column: HTMLElement | null, items: readonly QuestionChipItem[]): Element | null {
  const last = document.getElementById(items.at(-1)?.id ?? '');
  const after = last && [...(column?.querySelectorAll('h2[id]') ?? [])].find((h) => last.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
  return after || document.querySelector('[data-note-reading-end]');
}

/** バーと横に重なる、見えている広告の上端と下端 */
function visibleAds(box: { left: number; right: number }) {
  return [...document.querySelectorAll(AD_SELECTOR)].flatMap((el) => {
    const r = el.getBoundingClientRect();
    if (r.height < 1 || r.right <= box.left || r.left >= box.right || r.bottom <= 0 || r.top >= window.innerHeight) return [];
    return getComputedStyle(el).visibility === 'hidden' ? [] : [{ top: r.top, bottom: r.bottom }];
  });
}

export default function QuestionStickyBar({ items, links }: { items: readonly QuestionChipItem[]; links: QuestionNextLinks }) {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [panelMax, setPanelMax] = useState(0);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const frame = useRef(0);
  const barRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const anchor = document.getElementById('question-jump');
    const column = anchor?.closest<HTMLElement>('[data-question-column]') ?? null;
    const end = findEnd(column, items);
    const update = () => {
      frame.current = 0;
      if (!anchor || !column) return;
      const { left, right, width } = column.getBoundingClientRect();
      setBox((prev) => (prev?.left === left && prev.width === width ? prev : { left, width }));
      let index = 0;
      for (let i = 0; i < items.length; i++) {
        const el = document.getElementById(items[i]!.id);
        if (el && el.getBoundingClientRect().top <= OFFSET_PX) index = i;
        else if (el) break;
      }
      setCurrentIndex(index);
      const next = questionBarState({
        anchorBottom: anchor.getBoundingClientRect().bottom,
        endTop: end?.getBoundingClientRect().top ?? Infinity,
        barHeight: toggleRef.current?.offsetHeight ?? 0,
        viewportHeight: window.innerHeight,
        ads: visibleAds({ left, right }),
      });
      setPanelMax(next.panelMax);
      setVisible(next.visible);
      if (!next.visible) {
        setOpen(false);
        // バーの中を操作していた人の現在地を、消える前に読んでいた設問へ移す
        if (barRef.current?.contains(document.activeElement)) {
          const heading = document.getElementById(items[index]?.id ?? '');
          heading?.setAttribute('tabindex', '-1');
          heading?.focus({ preventScroll: true });
        }
      }
    };
    const schedule = () => {
      if (!frame.current) frame.current = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    // 解説の開閉や広告の配信で本文の高さが変わると、スクロールしなくても枠の位置が動く
    const observer = new ResizeObserver(schedule);
    if (column) observer.observe(column);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [items]);

  const close = useCallback(() => setOpen(false), []);

  // Safari の既定では Tab がリンクを飛ばし、フォーカスがバーの外へ出る。どこにあっても Escape で閉じる
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      toggleRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!visible || !box) return null;
  const current = items[currentIndex];
  return (
    <div
      ref={barRef}
      className="fixed top-2 z-40"
      style={{ left: box.left, width: box.width }}
      data-cta="nav"
      data-cta-label="question-bar"
    >
      <div className="rounded-card-section border border-(--rule-soft) bg-(--paper) shadow-card-hover dark:border-(--rule-soft)">
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls="question-bar-panel"
          onClick={() => setOpen((v) => !v)}
          className="focus-ring flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left"
        >
          <span className="text-px-14 text-(--ink)">
            問 <span className="font-mono font-bold tabular-nums">{current?.label}</span>
            <span className="ml-2 text-px-12 text-(--ink-muted)">{currentIndex + 1} / {items.length}</span>
          </span>
          <span className="text-px-13 font-bold text-(--accent)">
            番号を選ぶ <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </span>
        </button>
        {open && (
          <div id="question-bar-panel" style={{ maxHeight: panelMax }} className="space-y-3 overflow-y-auto border-t border-(--rule-soft) px-4 py-3 dark:border-(--rule-soft)">
            <QuestionChipList items={items} currentId={current?.id} onPick={close} />
            <QuestionNextLinkRow {...links} onPick={close} labelPrefix="question-bar" />
          </div>
        )}
      </div>
    </div>
  );
}
