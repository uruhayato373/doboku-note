import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * 本文中の条文の参照（「第1編1-1-1-22」など）のリンク。見た目は本文の通常のリンク（prose-blog の a）のまま。
 * クリックは internal_nav_click（label=standards-clause）。置き換えは src/lib/standards-clause-resolver.ts。
 */
export default function StandardClauseLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} data-cta="nav" data-cta-label="standards-clause">
      {children}
    </Link>
  );
}
