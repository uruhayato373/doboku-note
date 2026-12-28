import NoteImageCta from "@/components/ui/NoteImageCta/NoteImageCta";
import { noteCtaImage } from "@/lib/note-cta-images";
import { buildMagazineUrl, getMagazine, type MagazineId } from "@/lib/note-magazines";
import { materialIdentity } from "@/lib/material-identity";
import { READING_CONTAINER } from '@/components/layout/container';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';

// 演習画面は結果表示後にしか note 導線が出ず、SSR の HTML には導線が無い（2026-09-27 配線監査 DN-0364・
// 1級は 2026-10-29 の DN-0890）。演習の下に静的な note 商品カードを置く。未公開の商品は出さない。
export default function QuizNoteProducts({
  products,
  placement,
  notice,
}: {
  products: readonly { id: MagazineId; lead: string }[];
  placement: string;
  /** 収録範囲の注意書き（演習で扱う範囲より商品が狭いとき） */
  notice?: string;
}) {
  // 幅は転職の横長バナーとそろえ、上に見出しは付けない（src/lib/cta-stack.ts）。1 件のときは全幅
  return (
    <div className={`${READING_CONTAINER} pb-10`}>
      {notice && <p className="mb-3 text-sm text-(--ink-body)">{notice}</p>}
      <div data-cta-stack className={`${CTA_STACK_CLASS} grid gap-3${products.length > 1 ? ' sm:grid-cols-2' : ''}`}>
        {products.map(({ id, lead }) => {
          const mag = getMagazine(id);
          if (!mag) return null;
          const label = `${id}:${placement}`;
          const image = noteCtaImage(id);
          if (image) return <NoteImageCta key={id} href={buildMagazineUrl(mag, label)} image={image}
            trackLabel={label} placement={placement} />;
          const identity = materialIdentity(id);
          return (
            <a
              key={id}
              href={buildMagazineUrl(mag, label)}
              target="_blank"
              rel="noopener"
              data-cta="note"
              data-cta-label={label}
              data-cta-placement={placement}
              className="focus-ring card-surface-content block p-4 shadow-none transition-colors hover:border-(--accent)"
            >
              {identity && <div className="text-xs text-(--ink-body)">{identity.audience}・{identity.form}</div>}
              <div className="font-bold text-(--ink)">{mag.shortTitle ?? mag.title}</div>
              <div className="text-sm text-(--ink-body) mt-1">{lead}</div>
              <div className="mt-1 text-sm text-(--accent)">note で内容を見る →</div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
