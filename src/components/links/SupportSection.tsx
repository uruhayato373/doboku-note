/** /links の下部: 添削の返り方の見本と自己点検（H5・O2）、購入後の学習順と訂正の確認状況（L8）。サーバー専用 */
import Link from 'next/link';
import catalog from '../../../config/products.json';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { coconalaAffiliateHref } from '@/config/affiliate-creatives';
import { COCONALA_SERVICES, type CoconalaService } from '@/lib/coconala-services';
import { getPublicDocPath } from '@/lib/content-routes';
import { PRODUCT_STATE_MESSAGES, productStateOf } from '@/lib/product-availability.mjs';
import { AFTER_PURCHASE } from '@/lib/after-purchase';
import { kindleRanges } from '@/lib/owned-materials-data';
import TensakuPrecheck, { type TensakuOption } from './TensakuPrecheck';

const LINK = 'focus-ring flex min-h-11 items-center text-(--accent) underline';
const BOX = 'border-b border-(--rule-soft) dark:border-(--rule-soft)';
const SUMMARY = 'py-3 text-sm font-bold text-(--ink)';

/** 受けている範囲ごとの無料の練習先（記事の slug）。台帳に無い範囲は土木の経験記述へ戻す */
const PRACTICE_DOCS: Partial<Record<CoconalaService['examScope'][number], string>> = {
  'pe-construction': 'pe-construction-guide-required-essay',
  'pe-comprehensive-management': 'pe-comprehensive-management-essay-exam-strategy',
  'concrete-chief-engineer': 'concrete-chief-engineer-guide-essay',
  'pe-water-supply': 'pe-water-supply-guide-hissu-kamoku',
};

function freeOf(service: CoconalaService): TensakuOption['free'] {
  const scope = service.examScope[0]!;
  return { label: '無料の解説と問題で練習する', href: getPublicDocPath(PRACTICE_DOCS[scope] ?? 'civil-construction-2-secondary-experience-writing-examples') };
}

/** 販売中・満枠・一時休止の添削。恒久的に下ろしたサービスは選択肢に出さない */
function tensakuOptions(): TensakuOption[] {
  const rows = new Map(catalog.products.map((p) => [p.id, p]));
  return Object.values(COCONALA_SERVICES).flatMap((service): TensakuOption[] => {
    const state = productStateOf(rows.get(service.id));
    if (state === 'ended' || state === 'unknown') return [];
    return [{
      id: service.id, title: service.shortTitle ?? service.title, price: service.price,
      kind: service.priceNote?.startsWith('月額') ? 'monthly' : 'single', deliver: service.priceNote ?? service.price,
      href: state === 'available' ? coconalaAffiliateHref(service.serviceUrl) : null,
      note: PRODUCT_STATE_MESSAGES[state], free: freeOf(service),
    }];
  });
}

export default function SupportSection() {
  return (
    <div className="mt-8 border-t border-(--rule-soft) dark:border-(--rule-soft)">
      <section id="tensaku-check" aria-label="添削を申し込む前に" className="scroll-mt-24">
        <Disclosure variant="plain" className={BOX} summaryClassName={SUMMARY} summary="添削を申し込む前に: 返るものの見本と自己点検">
          <div className="max-w-2xl pb-4 text-sm leading-6 text-(--ink-body)">
            <p id="tensaku-sample" className="scroll-mt-24 font-bold text-(--ink)">架空の初稿（土木の経験記述）</p>
            <p>「掘削作業では安全に注意して施工した。」</p>
            <p className="mt-2 font-bold text-(--ink)">指摘と理由</p>
            <ul className="list-disc pl-5">
              <li>具体性: どこを、どの深さで掘ったのかが分かりません。</li>
              <li>根拠: 何が起きると考えて注意したのかがありません。</li>
              <li>因果: 対策が書かれておらず、危険とつながりません。</li>
            </ul>
            <p className="mt-2 font-bold text-(--ink)">1本の診断・添削で返るもの</p>
            <p>上のような指摘と、次に直す順番です。書き直した答案の確認は付きません。書き換え案が付くかは出品ごとに違います（土木・総監・上下水道の診断には付きません）。</p>
            <p className="mt-2 font-bold text-(--ink)">月額で続ける場合に加わるもの</p>
            <p>書き換え案と、本人が書き直した答案の再確認です。</p>
            <p className="mt-2 font-bold text-(--ink)">書き直した文の例（架空）</p>
            <p>「深さ〇mの掘削で湧水があり、法面が崩れるおそれがあった。排水溝と集水ますで水位を下げ、作業の前に法面の変状を確認してから掘り進めた。」</p>
            <p className="mt-2 font-bold text-(--ink)">次の課題</p>
            <p>対策が効いたことを何で確かめたかを、1文で足します。</p>
            <Link className={LINK} href="/tools/answer-rewrite" data-cta="nav" data-cta-label="answer-rewrite" data-cta-placement="links-tensaku-check">自分で見本と比べて書き直す</Link>
            <p className="mt-3 border-t border-(--rule-soft) pt-3 font-bold text-(--ink) dark:border-(--rule-soft)">申し込み前の自己点検</p>
            <TensakuPrecheck options={tensakuOptions()} />
          </div>
        </Disclosure>
      </section>
      <section id="kindle-range" aria-label="Kindle の収録範囲と手持ちの重なり" className="scroll-mt-24">
        <Disclosure variant="plain" className={BOX} summaryClassName={SUMMARY} summary="Kindle を買う前に: 手持ちと同じ年度が入っていないか（技術士 建設部門の例）">
          <div className="max-w-2xl pb-4 text-sm leading-6 text-(--ink-body)">
            <p>同じ科目で、年度が重なる本が並んでいることがあります。持っている本の年度と比べてから選んでください。下の一覧は当サイトの台帳で確かめた収録範囲で、売り場の状態は商品ページで確かめてください。</p>
            {kindleRanges('pe-construction').map((range) => <div key={range.subject} className="mt-3">
              <ul className="list-disc pl-5">{range.books.map((b) => <li key={b.title}>{b.title}: 令和{b.years.join('・')}年度の答案{b.count}本</li>)}</ul>
              <p>{range.shared ? `このうち${range.shared}本は、両方の本に入る同じ答案です。` : '重なる答案はありません。'}</p>
            </div>)}
            <p className="mt-3">例: 土質及び基礎の「模範解答集」を持っている人が令和7年度の本を足すと、選択科目の3本は重なり、増えるのは必須科目Iの1本です。施工計画は、令和6〜8年度の本の9本がすべて模範解答集にも入っています。</p>
          </div>
        </Disclosure>
      </section>
      <section id="after-purchase" aria-label="購入した後の学習順" className="scroll-mt-24">
        <Disclosure variant="plain" className={BOX} summaryClassName={SUMMARY} summary="購入した後に: 学習の順番と訂正の確認状況">
          <div className="max-w-2xl pb-4 text-sm leading-6 text-(--ink-body)">
            {AFTER_PURCHASE.map((item) => <div key={item.productId} id={item.anchor} className="scroll-mt-24">
              <p className="mt-3 font-bold text-(--ink)">{item.title}</p>
              <p>学習の順番: {item.order}</p>
              <p data-correction={item.correction.state}>訂正: {item.correction.text}</p>
              {item.correction.records && <Disclosure variant="plain" summary={`訂正の内容と版の確かめ方（${item.correction.checkedAt}に照合）`} summaryClassName="py-2">
                <ul className="list-disc pl-5">
                  {item.correction.records.map((r) => <li key={r.date + r.where} className="mb-2">
                    <span className="font-bold text-(--ink)">{r.where}</span>（{r.date}）<br />{r.fixed}<br />版の確かめ方: {r.check}
                  </li>)}
                </ul>
              </Disclosure>}
              {item.chapters.map((chapter) => <Disclosure key={chapter.label} variant="plain" summary={chapter.label} summaryClassName="py-2">
                <Link className={LINK} href={getPublicDocPath(chapter.doc)} data-cta="nav" data-cta-label={chapter.doc} data-cta-placement="links-after-purchase">{chapter.free}</Link>
                <p>次の復習: {chapter.next}</p>
              </Disclosure>)}
            </div>)}
          </div>
        </Disclosure>
      </section>
    </div>
  );
}
