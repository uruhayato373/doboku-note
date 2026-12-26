'use client';

import { useRef, type ComponentProps } from 'react';
import { useHorizontalOverflow } from '../standards/useHorizontalOverflow';

/** 記事の表。横にはみ出すときだけ、スクロール領域をキーボードで操作できるようにする（基準書の表は StandardScrollTable） */
export default function ArticleTable(props: ComponentProps<'table'>) {
  const ref = useRef<HTMLDivElement>(null);
  const overflow = useHorizontalOverflow(ref);
  return (
    <div ref={ref} className="table-scroll focus-ring" tabIndex={overflow ? 0 : undefined} role={overflow ? 'region' : undefined} aria-label={overflow ? '表' : undefined}>
      <table {...props} />
    </div>
  );
}
