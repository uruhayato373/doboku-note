'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AFFILIATE_LINK_REFERRER_POLICY, AFFILIATE_LINK_REL, AffiliatePrBadge } from '@/components/ui/AffiliateParts';
import { countAnswerChars } from '@/lib/keiken-charcount.mjs';

export interface TensakuOption {
  readonly id: string;
  readonly title: string;
  readonly price: string;
  /** 販売中だけ入る */
  readonly href: string | null;
  /** 販売中でないときの説明 */
  readonly note: string;
  readonly free: { readonly label: string; readonly href: string };
}

const CHECKS = [
  '設問の文を手元にそろえた',
  '答案は自分で書いた（経験していないことを足していない）',
  '具体性: 条件・対象・数値が読み取れる',
  '根拠: そう判断した理由を書いた',
  '因果: 課題と対策と結果がつながっている',
  '字数を解答欄や指定と比べた',
  '見てほしい範囲（設問や心配な点）を決めた',
  '氏名・会社名・工事名など、特定できる情報を消した',
];
const PERSONAL = /[\w.+-]+@[\w-]+\.[\w.]+|0\d{1,4}-?\d{2,4}-?\d{3,4}/u;
const FIELD = 'focus-ring my-2 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-base text-(--ink) dark:border-(--rule-soft)';
const CHOICE = 'flex min-h-11 cursor-pointer items-center gap-2';
const LINK = 'focus-ring flex min-h-11 items-center text-(--accent) underline';

/** 添削を申し込む前の自己点検。点数は出さない。入力は保存も送信もしない */
export default function TensakuPrecheck({ options }: { options: TensakuOption[] }) {
  const [id, setId] = useState('');
  const [timing, setTiming] = useState('normal');
  const [done, setDone] = useState<string[]>([]);
  const [text, setText] = useState('');
  const option = options.find((o) => o.id === id);
  const left = CHECKS.length - done.length;

  return (
    <div className="text-sm leading-6 text-(--ink-body)">
      <label className="block">申し込みを考えているサービス
        <select className={FIELD} value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">サービスを選択</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="font-bold">いつまでに返してほしいか</legend>
        {[['normal', '出品の納期で間に合う'], ['rush', '納期より早く必要'], ['other', '対象の科目・級が無い']].map(([value, label]) => <label key={value} className={CHOICE}>
          <input type="radio" name="tensaku-timing" className="h-4 w-4 accent-(--accent)" checked={timing === value} onChange={() => setTiming(value!)} />{label}
        </label>)}
      </fieldset>
      <label className="block">答案（任意。字数の確認だけに使います）
        <textarea rows={5} autoComplete="off" className={`${FIELD} py-2`} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="text-xs text-(--ink-muted)">{countAnswerChars(text)}字。入力した内容は保存も送信もしません。</p>
      {PERSONAL.test(text) && <p role="alert" className="font-bold text-(--ink)">電話番号やメールアドレスのような文字があります。送る前に消してください。</p>}
      <fieldset className="mt-2">
        <legend className="font-bold">出す前の確認</legend>
        {CHECKS.map((c) => <label key={c} className={CHOICE}>
          <input type="checkbox" autoComplete="off" className="h-4 w-4 shrink-0 accent-(--accent)" checked={done.includes(c)}
            onChange={(e) => setDone(e.target.checked ? [...done, c] : done.filter((d) => d !== c))} />{c}
        </label>)}
      </fieldset>
      <div aria-live="polite" className="mt-3 bg-(--accent-fill) p-3">
        <p>{left ? `まだ確認していない項目が${left}件あります。` : '確認がそろいました。'}</p>
        {!option && <p>サービスを選ぶと、次の進み方を表示します。</p>}
        {option && (timing !== 'normal' || !option.href ? <>
          <p data-precheck="free">{!option.href ? option.note : timing === 'rush' ? '急ぎの受付は約束できません。' : '対象外の答案はお受けできません。'}無料の練習で進めてください。</p>
          <Link className={LINK} href={option.free.href} data-cta="nav" data-cta-label="precheck-free" data-cta-placement="links-tensaku-check">{option.free.label}</Link>
        </> : <>
          <p>{option.title}（{option.price}）</p>
          <p className="flex items-center gap-2 text-xs"><AffiliatePrBadge />受付の状況と納期はココナラの出品ページで確かめてください。</p>
          <a className={`${LINK} font-bold`} href={option.href} target="_blank" rel={AFFILIATE_LINK_REL} referrerPolicy={AFFILIATE_LINK_REFERRER_POLICY}
            data-cta="coconala" data-cta-label={option.id} data-cta-placement="links-tensaku-check">出品ページを見る ↗</a>
          <Link className={LINK} href={option.free.href} data-cta="nav" data-cta-label="precheck-free" data-cta-placement="links-tensaku-check">先に{option.free.label}</Link>
        </>)}
      </div>
    </div>
  );
}
