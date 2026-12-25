'use client';

import { useState } from 'react';
import Link from 'next/link';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { withNoteUtm } from '@/lib/note-utm';
import { choosePeOffers, peArticleLabel, peYearLabel, wantedArticles, type PeArticle, type PeKind, type PePlan, type PeRange } from '@/lib/pe-study-offers';
import type { Offer } from '@/lib/study-selection';

export type PeSubjectOffers = {
  key: string;
  label: string;
  /** この科目で選べる教材（必須I・選択科目・年度のセット・パック）。parts は note キー */
  offers: Offer[];
  /** 選択科目の記事 */
  elective: PeArticle[];
  /** 無料で読める直近の過去問ページ */
  samples: { label: string; href: string }[];
};

const PLACEMENT = 'pe-construction-selector';
const RANGES: ReadonlyArray<{ value: PeRange; label: string }> = [
  { value: 'all', label: '必須Iと選択科目を全年度' },
  { value: 'r08', label: '令和8年度の1年分' },
  { value: 'r07', label: '令和7年度の1年分' },
  { value: 'elective', label: '選択科目だけ' },
  { value: 'required', label: '必須Iだけ' },
];
const KINDS: ReadonlyArray<{ value: PeKind; label: string }> = [
  { value: 'both', label: '過去問と予想問題の両方' },
  { value: 'past', label: '過去問だけ（令和3〜8年度）' },
  { value: 'r09', label: '令和9年度の予想問題だけ' },
];
const SELECT = 'focus-ring my-2 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-base text-(--ink) dark:border-(--rule-soft)';
const LINK = 'focus-ring flex min-h-11 items-center font-bold text-(--accent) underline';
const CHECK = 'flex min-h-11 cursor-pointer items-center gap-2';
const BUTTON = 'focus-ring min-h-11 text-(--accent) underline';

/** 年度と種類の組（例: 令和9年度予想）。単品の一覧を小分けにする単位 */
const groupOf = (a: PeArticle) => `${a.year ?? ''}-${a.kind ?? ''}`;

function Plan({ heading, plan, needed, articles }: { heading: string; plan: PePlan; needed: number; articles: ReadonlyMap<string, PeArticle> }) {
  const { offers, singles, overlap, extra, missing } = plan;
  return (
    <div className="mt-3 border-t border-(--rule-soft) pt-3 first:mt-0 first:border-t-0 first:pt-0 dark:border-(--rule-soft)">
      <p className="text-xs text-(--ink-muted)">{heading}</p>
      {offers.map((o) => <a key={o.id} className={LINK} href={o.href} target="_blank" rel={NOTE_LINK_REL}
        data-cta="note" data-cta-label={o.id} data-cta-placement={PLACEMENT}>{o.title}（{o.parts.length}記事）をnoteで確認 ↗</a>)}
      {singles.map((id) => {
        const article = articles.get(id);
        return article && <a key={id} className={LINK} href={withNoteUtm(`https://note.com/dobokunote/n/${id}`, 'magazine', { content: `${PLACEMENT}-single` })}
          target="_blank" rel={NOTE_LINK_REL} data-cta="note" data-cta-label={id} data-cta-placement={PLACEMENT}>単品｜{peArticleLabel(article)}をnoteで確認 ↗</a>;
      })}
      <ul className="list-disc pl-5">
        <li>{missing > 0 ? `足りない${needed}記事のうち${needed - missing}記事だけを足せます` : `足りない${needed}記事がそろいます`}</li>
        {extra > 0 && <li>選んだ範囲のほかに{extra}記事が入っています</li>}
        <li>{overlap ? `すでに持っている記事などと${overlap}記事が重なります` : '購入済みの教材との重なりはありません'}</li>
      </ul>
    </div>
  );
}

/** 単品で買った記事を、年度ごとに選ぶ。閉じている間は一覧を描かない */
function SinglesPicker({ articles, held, onChange }: { articles: PeArticle[]; held: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState('');
  const groups = [...new Map(articles.map((a) => [groupOf(a), `${peYearLabel(a.year)}${a.kind === 'yosou' ? '予想' : ''}`]))].sort(([a], [b]) => (a < b ? 1 : -1));
  const shown = articles.filter((a) => groupOf(a) === group);
  const mine = articles.filter((a) => held.includes(a.id));
  return (
    <div className="mt-2">
      <button type="button" className={BUTTON} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '単品の一覧を閉じる' : '1記事ずつ買った単品も選ぶ'}
      </button>
      {open && <fieldset className="border-l-2 border-(--rule-soft) pl-3 dark:border-(--rule-soft)">
        <legend className="sr-only">単品で購入済みの記事（複数選択可）</legend>
        <label className="block">年度
          <select className={SELECT} value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">年度を選択</option>
            {groups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {shown.map((a) => <label key={a.id} className={CHECK}>
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-(--accent)" checked={held.includes(a.id)}
            onChange={(e) => onChange(e.target.checked ? [...held, a.id] : held.filter((id) => id !== a.id))} />
          {peArticleLabel(a)}
        </label>)}
      </fieldset>}
      {mine.length > 0 && <div>
        <p>選んだ単品（{mine.length}記事）</p>
        <ul>{mine.map((a) => <li key={a.id}>
          <button type="button" className={`${BUTTON} text-left`} onClick={() => onChange(held.filter((id) => id !== a.id))}>{peArticleLabel(a)}を外す</button>
        </li>)}</ul>
      </div>}
    </div>
  );
}

/** 技術士 建設部門: 科目 → 範囲 → 過去問か予想か → 購入済み、の順に絞り、推奨 1 案と比較 1 案を出す。選択は保存も送信もしない */
export default function PeStudyPicker({ required, subjects }: { required: PeArticle[]; subjects: PeSubjectOffers[] }) {
  const [key, setKey] = useState('');
  const [range, setRange] = useState<PeRange>('all');
  const [kind, setKind] = useState<PeKind>('both');
  const [bought, setBought] = useState<string[]>([]);
  const [held, setHeld] = useState<string[]>([]);
  const subject = subjects.find((s) => s.key === key);
  const oneYear = range === 'r07' || range === 'r08';
  const articles = subject ? [...required, ...subject.elective] : [];
  const wanted = subject ? wantedArticles(range, kind, required, subject.elective).map((a) => a.id) : [];
  const result = subject && choosePeOffers(subject.offers, wanted, bought, held, new Set(articles.map((a) => a.id)));
  const byId = new Map(articles.map((a) => [a.id, a]));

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
            <select className={SELECT} value={range} onChange={(e) => setRange(e.target.value as PeRange)}>
              {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          {!oneYear && <label className="block">問題の種類
            <select className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as PeKind)}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </label>}
          <fieldset>
            <legend className="mb-1 font-bold">購入済みの教材（複数選択可）</legend>
            {subject.offers.map((o) => <label key={o.id} className={CHECK}>
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-(--accent)" checked={bought.includes(o.id)}
                onChange={(e) => setBought(e.target.checked ? [...bought, o.id] : bought.filter((id) => id !== o.id))} />
              {o.title}
            </label>)}
          </fieldset>
          <SinglesPicker key={subject.key} articles={articles} held={held} onChange={setHeld} />
          {(bought.length > 0 || held.length > 0) && <button type="button" className={BUTTON}
            onClick={() => { setBought([]); setHeld([]); }}>購入済みの選択をすべて外す</button>}
          <p className="text-xs leading-5 text-(--ink-muted)">収録記事と価格は、購入前にnoteの各ページでご確認ください。選択内容は保存しません。</p>
          <div aria-live="polite" className="mt-3 bg-(--accent-fill) p-3">
            {!wanted.length && <strong>この範囲の教材はまだありません。</strong>}
            {wanted.length > 0 && result.needed === 0 && <strong>必要な範囲はそろっています。追加購入は不要です。</strong>}
            {result.recommended && <Plan heading="選んだ範囲がそろう教材" plan={result.recommended} needed={result.needed} articles={byId} />}
            {result.alternative && <Plan heading={result.alternative.missing ? '小さく始めるなら' : '別の選び方'} plan={result.alternative} needed={result.needed} articles={byId} />}
          </div>
          <p className="mt-3">先に無料で読む:{' '}
            {subject.samples.map((s) => <Link key={s.href} href={s.href} className="focus-ring mr-3 inline-flex min-h-11 items-center text-(--accent) underline"
              data-cta="nav" data-cta-label={s.href} data-cta-placement={PLACEMENT}>{s.label}</Link>)}
          </p>
        </>}
      </div>
    </Disclosure>
  );
}
