'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useDeviceToday } from '@/components/quiz/useDeviceToday';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import { readStored, writeStored } from '@/lib/quiz/storage';
import { isAfterResult, parseReview, reviewKey, type NextLink, type ResultNextInput } from '@/lib/result-next';

const LINK = 'focus-ring inline-flex min-h-11 items-center text-(--accent) underline';
const CHOICES = [['forward', '次に進む'], ['review', '苦手を復習'], ['wait', '結果を待つ']] as const;
type Choice = (typeof CHOICES)[number][0];
const storage = () => window.localStorage;

function Links({ items }: { items: readonly NextLink[] }) {
  return <ul className="m-0! list-none p-0!">{items.map((l) => <li key={l.href} className="m-0!">{l.href.startsWith('#') ? <a className={LINK} href={l.href}>{l.label}</a> : <Link className={LINK} href={l.href}>{l.label}</Link>}</li>)}</ul>;
}

/** 選んだ道の行き先を出す。点数は聞かず、選択も復習リストも端末の外へ送らない */
export default function ResultNextView({ id, forward, review, wait, resultDate }: ResultNextInput & { resultDate: string | null }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saved, setSaved] = useState(true);
  const after = isAfterResult(useDeviceToday(), resultDate);
  // 保存した復習リストは表示の後に読む（サーバーの描画とずらさない）
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(parseReview(readStored(storage, reviewKey(id)), review));
  }, [id, review]);

  const save = (next: string[]) => {
    setPicked(next);
    setSaved(writeStored(storage, reviewKey(id), JSON.stringify(next)));
  };
  const toggle = (href: string) => save(picked.includes(href) ? picked.filter((h) => h !== href) : [...picked, href]);
  const mine = review.filter((l) => picked.includes(l.href));

  return (
    <MetaCard as="section" padding="compact" ariaLabel="採点のあとの進み方" title="採点のあとの進み方を選ぶ" className="my-6 [&_h2]:m-0! [&_h2]:text-lg!">
      <p className="mb-2! text-sm leading-7 text-(--ink-body)">点数の入力は要りません。自己採点だけでは合否は決まらないので、いまの気持ちで選んでかまいません。</p>
      <div role="group" aria-label="進み方" className="flex flex-wrap gap-2">
        {CHOICES.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={choice === key} onClick={() => setChoice(key)}
            className={`focus-ring min-h-11 rounded-card-content border px-4 text-sm font-bold ${choice === key ? 'border-(--accent) bg-(--accent-fill) text-(--accent)' : 'border-(--rule) text-(--ink-body) hover:border-(--accent)'}`}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="mt-3 text-sm leading-7 text-(--ink-body)">
        {choice === 'forward' && <Links items={forward} />}
        {choice === 'review' && (
          <fieldset className="m-0 border-0 p-0">
            <legend>復習したいものに印を付けると、下のリストに残ります。</legend>
            {review.map((l) => (
              <label key={l.href} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" autoComplete="off" checked={picked.includes(l.href)} onChange={() => toggle(l.href)} className="h-4 w-4 shrink-0 accent-(--accent)" />{l.label}
              </label>
            ))}
          </fieldset>
        )}
        {choice === 'wait' && (<>
          {after && <p className="m-0!">この年度の合格発表の日は過ぎています。合否は公式の掲載か通知で確かめてください。</p>}
          <Links items={wait} />
        </>)}
      </div>
      {mine.length > 0 && (
        <div className="mt-3 border-t border-(--rule-soft) pt-3 text-sm dark:border-(--rule-soft)">
          <p className="m-0! font-bold text-(--ink)">自分の復習リスト</p>
          <Links items={mine} />
          <p className="m-0! text-xs text-(--ink-muted)">{saved ? 'この端末のブラウザにだけ残ります。' : 'この端末では保存できません。ページを閉じると消えます。'}</p>
          <button type="button" onClick={() => save([])} className={LINK}>リストを消す</button>
        </div>
      )}
    </MetaCard>
  );
}
