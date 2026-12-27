import Image from "next/image";
import { NoteCtaLink } from "@/components/ui/NoteImageCta/NoteImageCta";
import { materialIdentity } from "@/lib/material-identity";
import { CTA_STACK_WIDTH } from "@/lib/cta-stack";

interface Props {
  productId: string;
  href: string;
  label: string;
  title: string;
  description: string;
  placement: string;
  trackLabel: string;
}

export default function NoteStudyCard({
  productId,
  href,
  label,
  title,
  description,
  placement,
  trackLabel,
}: Props) {
  const identity = materialIdentity(productId);
  const headline = title.startsWith(label + " ") ? title.slice(label.length).trim() : title;
  return (
    <NoteCtaLink href={href} trackLabel={trackLabel} placement={placement}
      className={`group block my-6 ${CTA_STACK_WIDTH} bg-(--paper) p-4 no-underline!`}>
      <span className="flex items-center gap-3">
        <Image
          src="/images/character/material-front.webp"
          alt=""
          width={72}
          height={90}
          unoptimized
          className="h-auto w-18 sm:w-20 shrink-0 object-contain"
        />
        <span className="block min-w-0 flex-1">
          <span className="block break-words text-px-13 font-bold text-(--ink-body)">
            {identity?.audience ?? label}
          </span>
          <span className="mt-1 block break-words text-xl font-bold leading-snug text-(--ink)">
            {headline}
          </span>
          {identity && <span className="mt-1 block text-xs text-(--ink-body)">{identity.form}</span>}
        </span>
      </span>
      <span className="mt-3 block text-sm leading-relaxed text-(--ink-body)">
        {description}
      </span>
      <span className="hero-cta-button mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-card-inline px-4 py-3 text-sm font-bold text-white">
        noteで教材の内容を見る <span aria-hidden="true">→</span>
      </span>
    </NoteCtaLink>
  );
}
