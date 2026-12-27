import { adGuard } from '@/config/ad-guard';
import Link from 'next/link';
import catalog from '../../../../config/products.json';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { getPublicDocPath } from '@/lib/content-routes';
import { getMagazine, type MagazineId } from '@/lib/note-magazines';
import { PRACTICE_SAMPLES, type PracticeSampleData, type PracticeSampleId } from '@/lib/practice-samples';
import { PRODUCT_STATE_MESSAGES, productStateOf } from '@/lib/product-availability.mjs';
import AnswerPad from './AnswerPad';

type Row = { id: string; channel: string; includes?: string[]; members?: string[]; catalog: { title?: string; shortTitle?: string; price?: string } };
const rows = new Map((catalog.products as unknown as Row[]).map((p) => [p.id, p]));
const LINK = 'focus-ring flex min-h-11 items-center text-(--accent) underline';
const SUMMARY = 'py-2 font-bold text-(--ink)';
const BOX = 'mt-2 border-y border-(--rule-soft) dark:border-(--rule-soft)';

/** 置き場の名前を読める形にする。R08-yosou-1 → 令和8年度 予想1、00-出題傾向分析 → 出題傾向分析 */
const folderLabel = (name: string) => name.replace(/^\d\d-/u, '')
  .replace(/^R0?(\d+)/u, '令和$1年度').replace(/-yosou-?/u, ' 予想');

/** 収録の一覧。束ねている商品の名前と、記事の置き場の名前（年度・テーマ） */
function contentsOf(row: Row): string[] {
  return [
    ...(row.includes ?? []).map((id) => rows.get(id)?.catalog.shortTitle ?? rows.get(id)?.catalog.title ?? id),
    ...(row.members ?? []).flatMap((ref) => (ref.endsWith('/article.md') ? [folderLabel(ref.split('/').at(-2)!)] : [])),
  ];
}

export default function PracticeSample({ id }: { id: PracticeSampleId }) {
  const sample: PracticeSampleData = PRACTICE_SAMPLES[id];
  const row = rows.get(sample.productId);
  const state = productStateOf(row);
  const magazine = state === 'available' ? getMagazine(sample.productId as MagazineId) : null;
  const placement = `practice-sample-${id}`;
  return (
    <aside id={`practice-${id}`} aria-label={sample.title} data-practice-sample={id}
      className={`${adGuard('practice')} not-prose my-8 scroll-mt-24 rounded-card-content border border-(--rule-soft) bg-(--paper) p-4 text-sm leading-7 text-(--ink-body) dark:border-(--rule-soft)`}>
      <p className="text-xs text-(--ink-muted)">無料の練習</p>
      <p className="font-bold text-(--ink)">{sample.title}</p>
      <p className="text-xs text-(--ink-muted)">{sample.source}</p>
      <p className="mt-2 text-(--ink)">{sample.question}</p>
      <Disclosure summary="考え方を開く" variant="plain" className={BOX} summaryClassName={SUMMARY}>
        <ul className="list-disc pb-3 pl-5">{sample.hints.map((h) => <li key={h}>{h}</li>)}</ul>
      </Disclosure>
      <AnswerPad />
      <Disclosure summary="見本で足りない点を確かめる" variant="plain" className={BOX} summaryClassName={SUMMARY}>
        <div className="pb-3">
          {sample.model.map((m) => <p key={m} className="mb-2">{m}</p>)}
          <p className="font-bold text-(--ink)">自分の文章にあるか確かめる</p>
          {sample.checks.map((c) => <label key={c} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" autoComplete="off" className="h-4 w-4 shrink-0 accent-(--accent)" />{c}
          </label>)}
        </div>
      </Disclosure>
      {sample.revision && <Disclosure summary="直す前と直した後を見比べる（架空の答案）" variant="plain" className={BOX} summaryClassName={SUMMARY}>
        <dl className="space-y-2 pb-3">
          <div><dt className="font-bold text-(--ink)">直す前</dt><dd>{sample.revision.before}</dd></div>
          <div><dt className="font-bold text-(--ink)">直した後</dt><dd>{sample.revision.after}</dd></div>
          <div><dt className="font-bold text-(--ink)">直した理由</dt><dd>{sample.revision.why}</dd></div>
        </dl>
      </Disclosure>}
      <p className="mt-3 font-bold text-(--ink)">次に進む（買わずに続けてもかまいません）</p>
      <Link className={LINK} href={getPublicDocPath(sample.again.doc) + (sample.again.hash ? `#${sample.again.hash}` : '')}
        data-cta="nav" data-cta-label={`again-${id}`} data-cta-placement={placement}>{sample.again.label}</Link>
      {sample.ownedHref && <Link className={LINK} href={sample.ownedHref} data-cta="nav" data-cta-label={`owned-${id}`} data-cta-placement={placement}>今ある教材で足りるか確かめる</Link>}
      <Link className={LINK} href="/links#tensaku-check" data-cta="nav" data-cta-label={`tensaku-check-${id}`} data-cta-placement={placement}>添削を頼む前の自己点検をする</Link>
      {row && magazine ? (
        <Disclosure summary="教材の収録内容を確認する" variant="plain" className={BOX} summaryClassName={SUMMARY}>
          <div className="pb-3">
            <p className="font-bold text-(--ink)">{magazine.title}</p>
            <p>価格: {magazine.price}</p>
            <p>収録:</p>
            {contentsOf(row).length > 0 ? <ul className="list-disc pl-5">{contentsOf(row).map((c) => <li key={c}>{c}</li>)}</ul> : <p>{magazine.description}</p>}
            <p className="mt-2">使い方: {sample.usage}</p>
            <p className="mt-2">この教材が合わない人</p>
            <ul className="list-disc pl-5">{sample.notFor.map((n) => <li key={n}>{n}</li>)}</ul>
            <p className="mt-2 text-xs text-(--ink-muted)">案内の更新日: {sample.updatedAt}。価格と収録は購入前にnoteで確かめてください。合格を保証するものではありません。</p>
            {/* 購入カードは同じ記事の下にある。商品への外部リンクを1ページに2つ置かない（check-cta-density） */}
            <p className="mt-2 font-bold text-(--ink)">商品ページは、この記事の下にある教材の案内から開けます。</p>
          </div>
        </Disclosure>
      ) : (
        <p data-product-state={state} className="mt-2">{PRODUCT_STATE_MESSAGES[state]}上の無料の練習と解説で学習を続けてください。</p>
      )}
    </aside>
  );
}
