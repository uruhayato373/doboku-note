'use client';

import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { useState, useEffect } from 'react';
import { applicationOpen, chooseStudyOffers, type Offer } from '@/lib/study-selection';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import Link from 'next/link';

export function ApplicationNotice({ start, end, date, source }: { start: number; end: number; date: string; source: string }) {
  // 静的配信でも締切を過ぎた案内は残さない。開きっぱなしの画面にも対応。
  const [state, setState] = useState<'open' | 'closed' | null>(null);
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) { setState(null); return; }
      setState(applicationOpen(now, start, end) ? 'open' : now >= start ? 'closed' : null);
      const delay = (now < start ? start : end + 1000) - now;
      if (delay > 0) timer = window.setTimeout(update, Math.min(delay, 86_400_000));
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [start, end]);
  if (!state) return null;
  if (state === 'closed') return (
    <p className="mt-4 border-l-2 border-(--accent) pl-3 text-sm leading-7 text-(--ink-body)">
      <strong>受験申込の受付は終了しました</strong>。次の試験に向けて、測量士補・測量士（午前・午後）の学習を始めましょう。{' '}
      <Link className="focus-ring font-bold text-(--accent) underline" href="/exam/surveyor/guide/start-study">学習の始め方を見る</Link>
    </p>
  );
  return <p className="mt-4 border-l-2 border-(--accent) pl-3 text-sm leading-7 text-(--ink-body)">
    <strong>願書は{date}まで</strong>。郵送は簡易書留で当日消印有効。電子申請は当日23時59分までに納付も済ませてください。{' '}
    <a className="focus-ring font-bold text-(--accent) underline" href={source}>国土地理院の受験案内</a>
  </p>;
}

export type StudyGoal = { label: string; parts: string[]; help: string };

export default function StudyPicker({ scope, offers, goals }: { scope: string; offers: Offer[]; goals: StudyGoal[] }) {
  const [choice, setChoice] = useState('');
  const [bought, setBought] = useState<string[]>([]);
  const goal = goals.find(g => g.label === choice);
  const { selected, unavailable } = chooseStudyOffers(offers, goal?.parts ?? [], bought);
  return <Disclosure summary="持っている教材を除いて選ぶ" variant="plain"
    className="mt-4 border-y border-(--rule-soft) py-2 dark:border-(--rule-soft)"
    summaryClassName="py-2 text-sm font-bold text-(--ink)">
    <div className="pb-3 text-sm leading-6 text-(--ink-body)">
      <label className="block">練習したいこと
        <select className="focus-ring my-2 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-(--ink) dark:border-(--rule-soft)"
          value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">目的を選択</option>
          {goals.map(g => <option key={g.label}>{g.label}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="mb-1 font-bold">購入済みの教材（複数選択可）</legend>
        {offers.map(o => <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-(--accent)" checked={bought.includes(o.id)}
            onChange={event => setBought(event.target.checked ? [...bought, o.id] : bought.filter(id => id !== o.id))} />
          {o.title}
        </label>)}
      </fieldset>
      <p className="text-xs leading-5 text-(--ink-muted)">マガジンの一部を単品で購入した方は、購入前にnoteで各記事の重複をご確認ください。選択内容は保存しません。</p>
      <div aria-live="polite">
        {goal && <div className="mt-3 bg-(--accent-fill) p-3">
          {!selected.length && !unavailable.length ? <strong>必要な範囲はそろっています。追加購入は不要です。</strong> :
            <>
              <p>{goal.help}</p>
              {selected.map(o => <a key={o.id} className="focus-ring flex min-h-11 items-center font-bold text-(--accent) underline" href={o.href}
                target="_blank" rel={NOTE_LINK_REL} data-cta="note" data-cta-label={o.id} data-cta-placement={scope + '-selector'}>{o.title}をnoteで確認 ↗</a>)}
              {unavailable.length > 0 && <p>現在ご案内できない教材があります。無料演習で復習してください。</p>}
            </>}
        </div>}
      </div>
    </div>
  </Disclosure>;
}
