'use client';

import type { ReactNode } from 'react';

/**
 * 保存しないと約束した入力欄を包む枠。送信はしない（中の欄に name を付けない＝URL にも出ない）。
 * Safari は「戻る」の入力の復元を form 側の autocomplete で決め、欄だけに付けても文章が戻る（2026-12-27 に WebKit の E2E で確認）。
 */
export default function DraftForm({ className, children }: { className?: string; children: ReactNode }) {
  return <form autoComplete="off" onSubmit={(e) => e.preventDefault()} className={className}>{children}</form>;
}
