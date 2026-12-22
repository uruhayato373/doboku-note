'use client';

import { useState } from 'react';
import Link from 'next/link';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { articlesInRange, choosePeOffers, type PeChoice, type PeRange } from '@/lib/pe-study-offers';
import type { Offer } from '@/lib/study-selection';

export type PeSubjectOffers = {
  key: string;
  label: string;
  /** この科目で選べる教材（必須I・選択科目・年度のセット・パック） */
  offers: Offer[];
  required: string[];
  elective: string[];
  sets: Partial<Record<'r07' | 'r08', string[]>>;
  /** 無料で読める直近の過去問ページ */
  samples: { label: string; href: string }[];
};

const RANGES: ReadonlyArray<{ value: PeRange; label: string }> = [
  { value: 'all', label: '必須Iと選択科目を全年度' },
  { value: 'r08', label: '令和8年度の1年分' },
  { value: 'r07', label: '令和7年度の1年分' },
  { value: 'elective', label: '選択科目だけ' },
  { value: 'required', label: '必須Iだけ' },
];
const SELECT = 'focus-ring my-2 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-base text-(--ink) dark:border-(--rule-soft)';

function ChoiceRow({ heading, choice, needed }: { heading: string; choice: PeChoice; needed: number }) {
  const { offer, overlap, missing } = choice;
  return (
    <div className="mt-3 border-t border-(--rule-soft) pt-3 first:mt-0 first:border-t-0 first:pt-0 dark:border-(--rule-soft)">
      <p className="text-xs text-(--ink-muted)">{heading}</p>
      <a className="focus-ring flex min-h-11 items-center font-bold text-(--accent) underline" href={offer.href}
        target="_blank" rel={NOTE_LINK_REL} data-cta="note" data-cta-label={offer.id} data-cta-placement="pe-construction-selector">{offer.title}をnoteで確認 ↗</a>
      <ul className="list-disc pl-5">
        <li>収録は{offer.parts.length}記事。模範解答と印刷用PDF</li>
        {missing > 0 && <li>選んだ範囲の{needed}記事のうち{needed - missing}記事だけを足せます</li>}
        <li>{overlap ? `購入済みの教材と${overlap}記事が重なります` : '購入済みの教材との重なりはありません'}</li>
      </ul>
    </div>
  );
}

/** 技術士 建設部門: 科目 → 範囲 → 購入済み、の順に絞り、推奨 1 件と比較 1 件を出す。選択は保存しない */
export default function PeStudyPicker({ subjects }: { subjects: PeSubjectOffers[] }) {
  const [key, setKey] = useState('');
  const [range, setRange] = useState<PeRange>('all');
  const [bought, setBought] = useState<string[]>([]);
  const subject = subjects.find((s) => s.key === key);
  const ranges = RANGES.filter((r) => (r.value !== 'r07' && r.value !== 'r08') || subject?.sets[r.value]);
  const current = ranges.some((r) => r.value === range) ? range : 'all';
  const result = subject && choosePeOffers(subject.offers, articlesInRange(current, subject.required, subject.elective, subject.sets), bought);

  return (
    <Disclosure summary="科目と購入済みの教材から選ぶ" variant="plain"
      className="mt-4 border-y border-(--rule-soft) py-2 dark:border-(--rule-soft)" summaryClassName="py-2 text-sm font-bold text-(--ink)">
      <div className="pb-3 text-sm leading-6 text-(--ink-body)">
        <label className="block">選択科目
          <select className={SELECT} value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">科目を選択</option>
            {subjects.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        {subject && result && <>
          <label className="block">練習したい範囲
            <select className={SELECT} value={current} onChange={(e) => setRange(e.target.value as PeRange)}>
              {ranges.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="mb-1 font-bold">購入済みの教材（複数選択可）</legend>
            {subject.offers.map((o) => <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2">
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-(--accent)" checked={bought.includes(o.id)}
                onChange={(e) => setBought(e.target.checked ? [...bought, o.id] : bought.filter((id) => id !== o.id))} />
              {o.title}
            </label>)}
          </fieldset>
          <p className="text-xs leading-5 text-(--ink-muted)">1記事ずつ単品で購入した方は、購入前にnoteで収録記事をご確認ください。価格はnoteの各ページでご確認ください。選択内容は保存しません。</p>
          <div aria-live="polite" className="mt-3 bg-(--accent-fill) p-3">
            {result.needed === 0 && <strong>必要な範囲はそろっています。追加購入は不要です。</strong>}
            {result.recommended && <ChoiceRow heading="選んだ範囲がそろう教材" choice={result.recommended} needed={result.needed} />}
            {result.alternative && <ChoiceRow heading="小さく始めるなら" choice={result.alternative} needed={result.needed} />}
          </div>
          <p className="mt-3">先に無料で読む:{' '}
            {subject.samples.map((s) => <Link key={s.href} href={s.href} className="focus-ring mr-3 inline-flex min-h-11 items-center text-(--accent) underline"
              data-cta="nav" data-cta-label={s.href} data-cta-placement="pe-construction-selector">{s.label}</Link>)}
          </p>
        </>}
      </div>
    </Disclosure>
  );
}
