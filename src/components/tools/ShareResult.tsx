'use client';

import { useState, useSyncExternalStore } from 'react';
import { TOOL_INPUT, TOOL_LABEL, ToolPanel } from '@/components/tools/ToolParts';
import { citationText } from '@/lib/share-link.mjs';

const BUTTON = 'focus-ring rounded-card-content border border-(--accent) px-4 py-2 text-sm font-bold text-(--accent)';
const noSubscribe = () => () => {};

/** 開いたときの URL の条件（サーバー描画では空）。値を key にして部品を作り直すと、初期値として読める */
export function useInitialSearch() {
  return useSyncExternalStore(noSubscribe, () => window.location.search, () => '');
}

/** 結果・確認票の共有と印刷。コピーできない端末でも、欄の文字を選んで使える */
export default function ShareResult({ title, url, checkedOn, sources, printLabel = '印刷する' }: {
  readonly title: string;
  readonly url: string;
  readonly checkedOn: string;
  readonly sources: readonly { label: string; href: string }[];
  readonly printLabel?: string;
}) {
  const [message, setMessage] = useState('');
  const text = citationText({ title, url, checkedOn, sources });

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('コピーしました。');
    } catch {
      setMessage('コピーできませんでした。下の欄の文字を選んで使ってください。');
    }
  }

  return (
    <ToolPanel spaced className="print:hidden">
      <p className={`${TOOL_LABEL} mb-2`}>共有と印刷</p>
      <p className="mb-3 text-px-12 text-(--ink-muted)">リンクに入るのは、このページで選んだ条件だけです。氏名や勤務先は入りません。</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" className={BUTTON} onClick={() => copy(url)}>リンクをコピー</button>
        <button type="button" className={BUTTON} onClick={() => copy(text)}>出典つきでコピー</button>
        <button type="button" className={BUTTON} onClick={() => window.print()}>{printLabel}</button>
      </div>
      <label htmlFor="share-text" className="sr-only">共有するリンクと出典</label>
      <textarea id="share-text" readOnly rows={4} value={text} onFocus={(e) => e.currentTarget.select()} className={`${TOOL_INPUT} text-px-12!`} />
      <p role="status" className="mt-1 text-px-12 text-(--ink-body)">{message}</p>
    </ToolPanel>
  );
}
