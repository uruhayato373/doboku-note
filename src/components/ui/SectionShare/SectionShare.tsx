'use client';

import { useId, useState } from 'react';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { citationText, sectionUrl } from '@/lib/share-link.mjs';

const BUTTON = 'focus-ring min-h-11 rounded-card-content border border-(--accent) px-4 text-sm font-bold text-(--accent)';
const FIELD = 'focus-ring mt-1 block w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) p-2 text-base text-(--ink) dark:border-(--rule-soft)';

type Section = { id: string; label: string };

/** 記事の見出し（問題・表）へのリンクと出典をコピーする。リンクは正規 URL と見出しだけで作る */
export default function SectionShare({ title, url, updatedOn, sections, sources, subject }: {
  title: string; url: string; updatedOn: string; sections: readonly Section[]; sources: readonly { label: string; href: string }[]; subject: string;
}) {
  const [picked, setPicked] = useState(sections[0]!.id);
  const [message, setMessage] = useState('');
  const fieldId = useId();
  const section = sections.find((s) => s.id === picked) ?? sections[0]!;
  const link = sectionUrl(url, section.id);
  const text = citationText({ title: `${title}「${section.label}」`, url: link, checkedOn: updatedOn, sources, dateLabel: '更新' });

  // 開いたときに、いま見ている問題・表（見出しが画面の上端を過ぎた最後のもの）を選んでおく
  const pickCurrent = () => {
    const passed = sections.filter((s) => { const el = document.getElementById(s.id); return el !== null && el.getBoundingClientRect().top < 120; });
    const hash = decodeURIComponent(window.location.hash.slice(1));
    setPicked(sections.find((s) => s.id === hash)?.id ?? passed.at(-1)?.id ?? sections[0]!.id);
  };
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('コピーしました。');
    } catch {
      setMessage('コピーできませんでした。下の欄の文字を選んで使ってください。');
    }
  };

  return (
    <Disclosure summary={`${subject}へのリンクと出典をコピー`} className="not-prose my-6 text-sm print:hidden"
      onToggle={(e) => { if (e.currentTarget.open) pickCurrent(); }}>
      <div className="px-4 pb-4 text-(--ink-body)">
        <label htmlFor={`${fieldId}-s`} className="block font-bold text-(--ink)">共有する{subject}</label>
        <select id={`${fieldId}-s`} value={section.id} onChange={(e) => { setPicked(e.target.value); setMessage(''); }} className={FIELD}>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <div className="my-3 flex flex-wrap gap-2">
          <button type="button" className={BUTTON} onClick={() => copy(link)}>リンクをコピー</button>
          <button type="button" className={BUTTON} onClick={() => copy(text)}>出典つきでコピー</button>
        </div>
        <label htmlFor={`${fieldId}-t`} className="sr-only">共有するリンクと出典</label>
        <textarea id={`${fieldId}-t`} readOnly rows={4} value={text} onFocus={(e) => e.currentTarget.select()} className={FIELD} />
        <p role="status" className="mt-1 text-xs">{message}</p>
      </div>
    </Disclosure>
  );
}
