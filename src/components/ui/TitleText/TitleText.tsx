import type { ReactNode } from 'react';
import { titleWords } from '@/lib/phrase-break';

/** 題名の文字。語の途中で折らない（src/lib/phrase-break.ts）。見出しの側は [word-break:auto-phrase] を付ける */
export default function TitleText({ children }: { children: ReactNode }) {
  if (typeof children !== 'string') return children;
  return titleWords(children).map((w, i) => (w.keep ? <span key={i} className="whitespace-nowrap">{w.text}</span> : w.text));
}
