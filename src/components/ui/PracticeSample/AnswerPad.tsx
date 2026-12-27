'use client';

import { useCallback, useId, useState } from 'react';
import { countAnswerChars } from '@/lib/keiken-charcount.mjs';
import DraftForm from '@/components/ui/DraftForm/DraftForm';
import { useClearOnRestore } from '@/hooks/useClearOnRestore';

/** 下書き欄。入力は画面の中だけで使い、保存も送信もしない（URL にも解析にも渡さない） */
export default function AnswerPad() {
  const [text, setText] = useState('');
  const id = useId();
  useClearOnRestore(useCallback(() => setText(''), []));
  return (
    <DraftForm className="mt-3">
      <label htmlFor={id} className="block font-bold text-(--ink)">自分で書く</label>
      <textarea id={id} rows={6} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)}
        className="focus-ring mt-1 block w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) p-2 text-base text-(--ink) dark:border-(--rule-soft)" />
      <p className="text-xs text-(--ink-muted)">{countAnswerChars(text)}字。入力した内容は保存も送信もしません。ページを離れると消えます。</p>
    </DraftForm>
  );
}
