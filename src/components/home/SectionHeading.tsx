import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * トップの区画の見出し（資格を選んで学ぶ・実務で調べる・最新の記事）。左に黄色の短い線（黄色は区画見出しの線と主操作だけに使う）、
 * 右に件数などの補足。href があれば見出しをリンクにする（資格の見出しは /exam へ）。
 */
export default function SectionHeading({ children, href, aside, lead, id }: {
  readonly children: ReactNode;
  readonly href?: string;
  readonly aside?: ReactNode;
  readonly lead?: ReactNode;
  readonly id?: string;
}) {
  return (
    <div className="mb-4 sm:mb-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="flex items-center gap-2.5 text-px-22 font-bold leading-snug text-(--ink) sm:text-px-26">
          <span aria-hidden="true" className="h-[0.9em] w-[5px] shrink-0 rounded-[1px] bg-warn" />
          {href
            ? <Link href={href} className="focus-ring rounded-card-inline transition-colors hover:text-(--accent)">{children}</Link>
            : children}
        </h2>
        {aside && <span className="shrink-0 text-px-12 tracking-wider text-(--ink-muted) sm:text-px-13">{aside}</span>}
      </div>
      {lead && <p className="mt-1.5 text-px-14 text-(--ink-muted)">{lead}</p>}
    </div>
  );
}
