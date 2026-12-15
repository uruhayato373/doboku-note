'use client';

import { useState } from 'react';
import Disclosure from '@/components/ui/Disclosure/Disclosure';

type Q = { t: string; q: string; u: string; a: number; f: string; w: string };
const QS: Q[] = [
  { t: '距離の平均', q: '同じ距離を等精度で3回測り、125.342 m、125.348 m、125.345 m を得ました。平均値をmm単位で答えてください。', u: 'mm', a: 125345, f: '(125.342 + 125.348 + 125.345) ÷ 3 = 125.345 m = 125345 mm', w: '等精度の観測値は重みが等しいので、単純平均が最確値です。' },
  { t: '標高の計算', q: '標高35.420 mの既知点に立てた標尺の後視が1.538 m、未知点の前視が0.962 mでした。未知点の標高をmで答えてください。', u: 'm', a: 35.996, f: '35.420 + 1.538 − 0.962 = 35.996 m', w: '標高 = 既知点標高 + 後視 − 前視。後視で器械高を求め、前視を引きます。' },
  { t: '角度の平均', q: '同じ角を等精度で3回測り、45°12′18″、45°12′24″、45°12′21″ を得ました。平均の秒を答えてください。', u: '秒', a: 21, f: '(18 + 24 + 21) ÷ 3 = 21″', w: '度・分が同じなので秒だけを平均すれば足ります。等精度なので単純平均です。' },
  { t: '距離の平均', q: '同じ距離を等精度で3回測り、87.215 m、87.219 m、87.220 m を得ました。平均値をmm単位で答えてください。', u: 'mm', a: 87218, f: '(87.215 + 87.219 + 87.220) ÷ 3 = 87.218 m = 87218 mm', w: '等精度の観測値は単純平均を最確値とします。最後にmをmmへ直します。' },
  { t: '標高の計算', q: '標高48.075 mの既知点の後視が0.874 m、未知点の前視が1.629 mでした。未知点の標高をmで答えてください。', u: 'm', a: 47.32, f: '48.075 + 0.874 − 1.629 = 47.320 m', w: '標高 = 既知点標高 + 後視 − 前視。前視が大きいので未知点は低くなります。' },
  { t: '角度の平均', q: '同じ角を等精度で3回測り、112°36′42″、112°36′51″、112°36′45″ を得ました。平均の秒を答えてください。', u: '秒', a: 46, f: '(42 + 51 + 45) ÷ 3 = 46″', w: '度・分が共通なので秒だけを単純平均します。' },
];

const btn = 'focus-ring min-h-11 rounded-card-inline border border-(--rule-soft) px-4 text-sm font-bold text-(--ink)';

function judge(raw: string, answer: number) {
  const s = raw.trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[．。]/g, '.').replace(/[－−]/g, '-');
  return /^-?\d+(\.\d+)?$/.test(s) && Number(s) === answer;
}

export default function SurveyPractice() {
  const [i, setI] = useState(0);
  const [val, setVal] = useState('');
  const [res, setRes] = useState<boolean | null>(null);
  const [show, setShow] = useState(false);
  const p = QS[i];
  if (!p) return null;
  const go = (n: number) => { setI(n); setVal(''); setRes(null); setShow(false); };
  return (
    <Disclosure variant="plain" summary="測量士補の手計算を試す" className="mt-4 border-y border-(--rule-soft) py-2" summaryClassName="py-2 text-sm font-bold text-(--ink)">
      <div className="pb-3 text-sm leading-6 text-(--ink-body)">
        <p className="text-xs">平均と標高を手計算する自作問題です。入力は保存・送信されません。</p>
        <p className="mt-2 font-bold">第{i + 1}問 / {QS.length}問：{p.t}</p>
        <p>{p.q}</p>
        <label className="mt-2 flex flex-wrap items-center gap-2">答え
          <input type="text" inputMode="decimal" value={val} onChange={e => { setVal(e.target.value); setRes(null); setShow(false); }}
            className="focus-ring min-h-11 w-full max-w-40 rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-(--ink)" />
          <span>{p.u}</span>
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => setRes(judge(val, p.a))}>自己採点</button>
          <button type="button" className={btn} onClick={() => setShow(true)}>答えと式を表示</button>
          <button type="button" className={btn} onClick={() => go(i < QS.length - 1 ? i + 1 : 0)}>{i < QS.length - 1 ? '次へ' : '最初へ'}</button>
        </div>
        <div aria-live="polite" className="mt-2">
          {res !== null && <p className="font-bold">{res ? '正解です。' : '数字と単位を確かめて、もう一度計算してみましょう。'}</p>}
          {show && <p>答え：{p.a} {p.u}<br />式：{p.f}<br />理由：{p.w}</p>}
        </div>
      </div>
    </Disclosure>
  );
}
