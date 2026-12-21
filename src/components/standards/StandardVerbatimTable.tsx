'use client';

import { isValidElement, useId, useRef, type ComponentProps } from 'react';
import { useHorizontalOverflow } from './useHorizontalOverflow';

/** 原本の空白・改行を保った表。帯は常に描き（CLS を出さない）、はみ出す場合だけ操作案内の文言にする。 */
export default function StandardVerbatimTable(props: ComponentProps<'pre'>) {
  const preRef = useRef<HTMLPreElement>(null);
  // XML の記載例（```xml・DN-1516）は表ではないので帯と読み上げの名前を変える
  const sample = isValidElement<{ className?: string }>(props.children) && (props.children.props.className ?? '').includes('language-xml');
  const hintId = useId();
  const overflow = useHorizontalOverflow(preRef);

  return (
    <div className="standard-verbatim-table not-prose my-6 overflow-hidden rounded-card-content border border-(--rule-soft) bg-(--paper) dark:border-(--rule)">
      {/* 見出しの帯は最初から置いて高さを確保し、文言だけを切り替える（表示後に差し込むと下が押し下がり CLS になる） */}
      <div id={hintId} className="flex items-center gap-2 border-b border-(--rule-soft) bg-(--accent-fill) px-4 py-2 text-px-13 text-(--ink-body) dark:border-(--rule)">
        {overflow ? (
          <>
            <span aria-hidden="true">↔</span> 左右にスクロールして{sample ? '読む' : '表を読む'}
          </>
        ) : sample ? (
          '原典の記載例（改行は原本のまま）'
        ) : (
          '原典の表（空白・改行は原本のまま）'
        )}
      </div>
      <pre
        {...props}
        ref={preRef}
        tabIndex={overflow ? 0 : props.tabIndex}
        aria-label={sample ? '原典の記載例' : '原典の表・一覧'}
        aria-describedby={overflow ? hintId : undefined}
        className={`standard-verbatim focus-ring ${props.className ?? ''}`}
      />
    </div>
  );
}
