import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, BookOpen } from 'lucide-react';
import PageShell from '@/components/layout/PageShell';
import PageHeader from '@/components/layout/PageHeader';
import { WIDE_CONTAINER } from '@/components/layout/container';
import LinksToc from '@/components/links/LinksToc';
import SupportSection from '@/components/links/SupportSection';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import Arrow from '@/components/ui/Arrow/Arrow';
import { AFFILIATE_LINK_REFERRER_POLICY, AFFILIATE_LINK_REL, AffiliatePrBadge, TrackingPixel } from '@/components/ui/AffiliateParts';
import { COCONALA_A8_PIXEL } from '@/config/affiliate-creatives';
import { buildLearningCatalog, type LearningProduct, type LearningQualification } from '@/lib/learning-catalog';
import { sampleGroups } from '@/lib/material-samples';
import { buildPageMetadata } from '@/lib/metadata';
import { externalLinkRel } from '@/lib/external-link-rel';

export const metadata = buildPageMetadata({
  title: '資格別の教材・学習サポート',
  description: '土木・建設系資格の無料学習、note教材、Kindle電子書籍、答案添削・相談を資格別に一覧できます。資格ごとの教材目次や主要教材から、自分に合う学習方法を探せます。',
  path: '/links',
});

const CHANNELS = { note: 'note', kindle: 'Kindle', coconala: 'ココナラ' };
const ROW_CLASS = 'focus-ring flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-(--accent-fill)';

type LeadImage = NonNullable<LearningQualification['leadImage']>;

/** 主力の行の左に置く完成画像（行のリンクの中。新しいリンクは増やさない） */
function LeadThumb({ image }: { image: LeadImage }) {
  return <Image src={image.src} alt="" width={image.width} height={image.height} unoptimized
    className="h-auto w-24 shrink-0 rounded-card-inline border border-(--rule-soft) dark:border-(--rule-soft)" />;
}

function ProductRow({ product, image }: { product: LearningProduct; image?: LeadImage | undefined }) {
  const affiliate = product.channel === 'coconala';
  return (
    <a href={product.href} target="_blank" rel={affiliate ? AFFILIATE_LINK_REL : externalLinkRel(product.href)}
      referrerPolicy={affiliate ? AFFILIATE_LINK_REFERRER_POLICY : undefined}
      data-cta={product.channel === 'kindle' ? undefined : product.channel}
      data-cta-label={product.id} data-cta-placement="links-hub" data-product-id={product.id}
      className={ROW_CLASS}>
      {image && <LeadThumb image={image} />}
      <span className="min-w-0 flex-1">
        <span className="mb-1 flex items-center gap-2 text-xs text-(--ink-muted)">
          <span>{CHANNELS[product.channel]}・{product.form}</span>{affiliate && <AffiliatePrBadge />}
        </span>
        {product.audience && <span className="block text-xs font-bold text-(--ink-body)">{product.audience}</span>}
        <span className="block text-sm font-medium leading-relaxed text-(--ink)">{product.title}</span>
        {product.deadline && <span className="mt-1 block text-xs text-(--ink-muted)">{product.deadline}</span>}
      </span>
      <ArrowUpRight className="h-4 w-4 shrink-0 text-(--accent)" aria-hidden="true" />
    </a>
  );
}

/** 買う前に試せる無料の見本。主な行は増やさず、開閉の中に置く */
function FreeSamples({ exam }: { exam: LearningQualification }) {
  const groups = sampleGroups([...exam.materials, ...exam.support]);
  if (!groups.length) return null;
  return (
    <Disclosure variant="plain" chevron="start" className="border-t border-(--rule-soft) dark:border-(--rule-soft)"
      summaryClassName="px-4 py-3 text-sm text-(--accent) transition-colors hover:bg-(--accent-fill)"
      summary={`買う前に無料で試す（${groups.length}種類）`}>
      <ul className="divide-y divide-(--rule-soft) border-t border-(--rule-soft) dark:border-(--rule-soft)">
        {groups.map((group) => (
          <li key={group.href + group.label}>
            <Link href={group.href} data-cta="nav" data-cta-label={`sample-${exam.id}`} data-cta-placement="links-hub" className={ROW_CLASS}>
              <span className="min-w-0 flex-1">
                <span className="mb-1 block text-xs text-(--ink-muted)">{group.kind}・{group.fit === 'same' ? '教材と同じ範囲' : '教材には入っていない練習例'}</span>
                <span className="block text-sm font-medium leading-relaxed text-(--ink)">{group.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-(--ink-muted)">
                  形を確かめられる教材：{group.products.slice(0, 2).join('、')}{group.products.length > 2 ? ` ほか${group.products.length - 2}点` : ''}
                </span>
              </span>
              <Arrow />
            </Link>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/** 添削の選び方。自習で足りる人には勧めない（受付中のものだけを材料にする） */
function SupportGuide({ support }: { support: LearningProduct[] }) {
  const single = support.some((product) => product.plan === 'single');
  const monthly = support.some((product) => product.plan === 'monthly');
  if (!single && !monthly) return null;
  return (
    <div className="px-4 py-3 text-xs leading-relaxed text-(--ink-muted)">
      <p className="font-bold text-(--ink)">答案を人に見てもらうか迷ったら</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">
        <li>見本と比べて自分で直せる：無料ページと教材で続ける</li>
        {single && <li>どこが弱いか知りたい：1本だけ出す単発（診断は書き換え案が付かない）</li>}
        {monthly && <li>書き直しまで続けて見てほしい：月額（毎月自動で更新、使わない分は繰り越せない）</li>}
      </ul>
    </div>
  );
}

function QualificationCard({ exam }: { exam: LearningQualification }) {
  const mainNote = exam.materials.find((product) => product.channel === 'note');
  const mainBook = exam.materials.find((product) => product.channel === 'kindle');
  // 主力の教材を指定した資格はもくじより先にそれを出す（2026-10-31 の決定）。もくじは全教材の一覧として残す
  const featured = [exam.featured ?? (!exam.noteIndex ? mainNote : undefined), mainBook]
    .filter((product): product is LearningProduct => !!product);
  const remaining = exam.materials.filter((product) => !featured.some((entry) => entry.id === product.id));
  const imageFor = (target: string) => (exam.leadImage?.target === target ? exam.leadImage : undefined);
  const mokujiImage = imageFor('mokuji');

  return (
    <section id={`exam-${exam.id}`} aria-labelledby={`heading-${exam.id}`}
      className="scroll-mt-24 overflow-hidden rounded-card-content border border-(--rule-soft) bg-(--paper) shadow-card-content dark:border-(--rule-soft)">
      <h2 id={`heading-${exam.id}`} className="border-b border-(--rule-soft) bg-(--accent-fill) px-4 py-3 text-base font-bold leading-relaxed text-(--ink) dark:border-(--rule-soft)">
        {exam.label}
      </h2>
      <div className="divide-y divide-(--rule-soft)">
        <Link href={exam.siteHref} data-cta="nav" data-cta-label={`site-${exam.id}`} data-cta-placement="links-hub"
          className={`${ROW_CLASS} text-sm font-bold text-(--accent)`}>
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">無料で学ぶ</span><Arrow />
        </Link>
        {exam.id === 'pe-water-supply' && (
          <Link href={exam.siteHref + '#study-path'} data-cta="nav" data-cta-label={'choose-' + exam.id} data-cta-placement="links-hub"
            className={`${ROW_CLASS} text-sm font-bold text-(--accent)`}>
            <span className="flex-1">口頭試験・申込の教材の違いを見る</span><Arrow />
          </Link>
        )}
        {['pavement', 'surveyor', 'pe-construction', 'pe-comprehensive-management', 'civil-construction-1', 'civil-construction-2'].includes(exam.id) && (
          <Link href={exam.siteHref + '#study-path'} data-cta="nav" data-cta-label={'choose-' + exam.id} data-cta-placement="links-hub"
            className={`${ROW_CLASS} text-sm font-bold text-(--accent)`}>
            <span className="flex-1">購入済みの教材を除いて選ぶ</span><Arrow />
          </Link>
        )}
        {exam.featured && <ProductRow product={exam.featured} image={imageFor(exam.featured.id)} />}
        {exam.noteIndex && (
          <a href={exam.noteIndex.href} target="_blank" rel={externalLinkRel(exam.noteIndex.href)}
            data-cta="note" data-cta-label={`mokuji-${exam.id}`} data-cta-placement="links-hub" className={ROW_CLASS}>
            {mokujiImage && <LeadThumb image={mokujiImage} />}
            <span className="min-w-0 flex-1">
              <span className="mb-1 block text-xs text-(--ink-muted)">note・教材一覧</span>
              <span className="block text-sm font-medium leading-relaxed text-(--ink)">{exam.featured ? '全教材の目次を見る' : '教材の目次を見る'}</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-(--accent)" aria-hidden="true" />
          </a>
        )}
        {featured.filter((product) => product !== exam.featured).map((product) => <ProductRow key={product.id} product={product} image={imageFor(product.id)} />)}
        <SupportGuide support={exam.support} />
        {exam.support.map((product) => <ProductRow key={product.id} product={product} />)}
      </div>
      <FreeSamples exam={exam} />
      {remaining.length > 0 && (
        <Disclosure variant="plain" chevron="start" className="border-t border-(--rule-soft) dark:border-(--rule-soft)"
          summaryClassName="px-4 py-3 text-sm text-(--accent) transition-colors hover:bg-(--accent-fill)"
          summary={`ほかの教材（${remaining.length}件）`}>
          <div className="divide-y divide-(--rule-soft) border-t border-(--rule-soft) dark:border-(--rule-soft)">
            {remaining.map((product) => <ProductRow key={product.id} product={product} />)}
          </div>
        </Disclosure>
      )}
    </section>
  );
}

export default function LinksPage() {
  const catalog = buildLearningCatalog();
  return (
    <PageShell variant="default">
      <div className={`${WIDE_CONTAINER} py-7 sm:py-10`}>
        <PageHeader title="資格別の教材・学習サポート" className="mb-4 sm:mb-6" />
        {/* スマホは 1 行の横スクロール＋「全資格」で展開（資格が 18 に増え、折り返すと 1 画面目が目次で埋まり最初の資格カードに届かなかった・2026-12-12 夜間 E2E）。sm 以上は折り返す */}
        <LinksToc items={catalog.map((exam) => ({ id: exam.id, label: exam.label, shortLabel: exam.shortLabel, count: exam.materials.length + exam.support.length }))} />
        {/* 高さの違うカードを列ごとに上へ詰める（grid の行の高さに引っ張られて短いカードの下が空いていた）。並びは列の上から下へ */}
        <div className="gap-5 md:columns-2 xl:columns-3">
          {catalog.map((exam) => <div key={exam.id} className="mb-5 break-inside-avoid"><QualificationCard exam={exam} /></div>)}
        </div>
        <SupportSection />
        <div className="pt-4 text-sm">
          <Link href="/about" className="focus-ring text-(--accent) hover:underline">運営者について</Link>
        </div>
        <TrackingPixel src={catalog.some((exam) => exam.support.length > 0) ? COCONALA_A8_PIXEL : undefined} />
      </div>
    </PageShell>
  );
}
