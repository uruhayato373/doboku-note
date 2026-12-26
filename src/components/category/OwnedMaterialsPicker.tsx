'use client';

import { useState } from 'react';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { judgeOwned } from '@/lib/owned-materials';
import type { OwnedData } from '@/lib/owned-materials-data';

const SELECT = 'focus-ring my-2 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-base text-(--ink) dark:border-(--rule-soft)';
const CHECK = 'flex min-h-11 cursor-pointer items-center gap-2';
const BOX = 'h-4 w-4 shrink-0 accent-(--accent)';

/** 手持ちの教材で足りるかを調べる。選択は画面の中だけで使い、保存も送信もしない */
export default function OwnedMaterialsPicker({ scope, materials, goals, others }: OwnedData & { scope: string }) {
  const [goal, setGoal] = useState('');
  const [bought, setBought] = useState<string[]>([]);
  const [otherMedia, setOtherMedia] = useState(false);
  const target = goal === '' ? undefined : goals[Number(goal)];
  const mine = materials.filter((m) => bought.includes(m.id));
  const elsewhere = others.filter((m) => bought.includes(m.id));
  const all = [...mine, ...elsewhere];
  const toggle = (id: string, on: boolean) => setBought(on ? [...bought, id] : bought.filter((x) => x !== id));
  const offers = materials.flatMap((m) => m.href && m.parts && !bought.includes(m.id) ? [{ id: m.id, title: m.title, href: m.href, parts: m.parts }] : []);
  const result = target && judgeOwned(offers, target.parts, all.flatMap((m) => m.parts ?? []), otherMedia || all.some((m) => !m.parts));
  const placement = `${scope}-owned-check`;

  return (
    <Disclosure summary="手持ちの教材で足りるか調べる" variant="plain"
      className="mt-4 border-y border-(--rule-soft) py-2 dark:border-(--rule-soft)" summaryClassName="py-2 text-sm font-bold text-(--ink)">
      <div className="pb-3 text-sm leading-6 text-(--ink-body)">
        <label className="block">そろえたい範囲
          <select className={SELECT} value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">範囲を選択</option>
            {goals.map((g, i) => <option key={g.label} value={i}>{g.label}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="mb-1 font-bold">持っているnoteの教材（複数選択可）</legend>
          <div className="max-h-72 overflow-y-auto">
            {materials.map((m) => <label key={m.id} className={CHECK}>
              <input type="checkbox" className={BOX} checked={bought.includes(m.id)}
                onChange={(e) => toggle(m.id, e.target.checked)} />
              <span>{m.title}{!m.href && '（現在は案内していません）'}{!m.parts && '（収録は不明）'}</span>
            </label>)}
          </div>
        </fieldset>
        {others.length > 0 && <fieldset className="mt-2">
          <legend className="mb-1 font-bold">持っているKindle・ココナラの教材（複数選択可）</legend>
          <div className="max-h-56 overflow-y-auto">
            {others.map((m) => <label key={m.id} className={CHECK}>
              <input type="checkbox" className={BOX} checked={bought.includes(m.id)} onChange={(e) => toggle(m.id, e.target.checked)} />
              <span>{m.media}：{m.title}{!m.parts && !m.same.length && '（noteとの重なりは不明）'}</span>
            </label>)}
          </div>
        </fieldset>}
        <label className={CHECK}>
          <input type="checkbox" className={BOX} checked={otherMedia} onChange={(e) => setOtherMedia(e.target.checked)} />
          <span>一覧にない教材（印刷物など）も持っている</span>
        </label>
        <p className="text-xs leading-5 text-(--ink-muted)">収録はサイトの商品台帳で数えています。Kindleは原稿が同じ記事だけを重なりとして数え、版の新旧までは比べていません。購入後に収録が変わることがあるため、購入前にnoteの各ページで確かめてください。</p>
        {elsewhere.filter((m) => m.same.length).map((m) => <p key={m.id} className="mt-2 text-xs leading-5 text-(--ink-muted)">
          {m.media}の「{m.title}」は、noteの「{m.same.join('」「')}」と同じ中身の扱いです。重ねて買わないようご注意ください（後から増えた年度や改訂はPDFに入りません）。
        </p>)}
        <div aria-live="polite" className="mt-3 bg-(--accent-fill) p-3">
          {!result && <span>範囲を選ぶと判定します。</span>}
          {result?.status === 'enough' && <strong>必要な範囲はそろっています。追加購入は不要です。</strong>}
          {result?.status === 'unknown' && <><strong>重なりは不明です。</strong>
            <p>収録を確かめられない教材は、この画面では照合していません。お手元の目次と、noteの収録一覧を見比べてから決めてください。</p></>}
          {result?.status === 'none' && <strong>販売中の教材ではこの範囲を案内できません。無料の解説と過去問で学習を続けてください。</strong>}
          {result?.status === 'buy' && result.plan && <>
            <p className="text-xs text-(--ink-muted)">足りない分を足せる教材</p>
            {result.plan.offers.map((o) => <a key={o.id} className="focus-ring flex min-h-11 items-center font-bold text-(--accent) underline" href={o.href}
              target="_blank" rel={NOTE_LINK_REL} data-cta="note" data-cta-label={o.id} data-cta-placement={placement}>{o.title}をnoteで確認 ↗</a>)}
            <ul className="list-disc pl-5">
              <li>{result.plan.missing ? `足りない${result.needed}点のうち${result.needed - result.plan.missing}点を足せます` : `足りない${result.needed}点がそろいます`}</li>
              {result.plan.extra > 0 && <li>選んだ範囲のほかに{result.plan.extra}点が入っています</li>}
              <li>{result.plan.overlap ? `持っている教材などと${result.plan.overlap}点が重なります` : '持っている教材との重なりはありません'}</li>
            </ul>
          </>}
        </div>
      </div>
    </Disclosure>
  );
}
