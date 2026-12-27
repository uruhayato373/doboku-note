import { adGuard } from '@/config/ad-guard';
import Link from 'next/link';
import Arrow from '@/components/ui/Arrow/Arrow';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import ThumbTile from '@/components/ui/ThumbTile';
import ContentThumbnail from '@/components/ui/ContentThumbnail';
import type { PrimaryNext as Next } from '@/lib/primary-next';
import { getCardImage } from '@/lib/site-thumbnail';
import { thumbKind, tileFor } from '@/lib/thumb-frame';

const HEADING: Record<Next['kind'], string> = { solve: '次に解く', write: '次に書いて試す', read: '次に読む' };

/**
 * 記事末で 1 件だけ強調する次の学習先（選び方は src/lib/primary-next.ts）。いつも無料のサイト内の記事で、商品・広告は入れない。
 * 前後の記事・関連記事はこの下に従来の大きさで並ぶ。クリックは internal_nav_click（label=primary-next・placement=選び方）。
 */
export default function PrimaryNext({ next }: { next: Next }) {
  const image = next.doc ? getCardImage(next.doc) : undefined;
  const tile = image && tileFor(image, 'small');
  return (
    <MetaCard className={adGuard('next')} trackNav="primary-next" title={HEADING[next.kind]}>
      <Link
        href={next.href}
        data-primary-next={next.rule}
        {...(image ? { 'data-thumb': thumbKind(image, tile) } : {})}
        className="nav-tile focus-ring not-prose group items-center gap-4 border-(--accent) p-3 sm:p-4 dark:border-(--accent)"
      >
        {image && (
          <span data-thumb-frame="" className="relative block h-[50px] w-24 shrink-0 overflow-hidden rounded-card-inline bg-(--bg) sm:h-[76px] sm:w-36">
            {tile ? <ThumbTile tile={tile} /> : <ContentThumbnail src={image.src} fallback={image.fallback} band={null} sizes="(min-width: 640px) 144px, 96px" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-snug text-brand">{next.title}</span>
          <span className="mt-1 block text-xs leading-relaxed text-(--ink-body) sm:text-sm">{next.reason}</span>
        </span>
        <Arrow />
      </Link>
    </MetaCard>
  );
}
