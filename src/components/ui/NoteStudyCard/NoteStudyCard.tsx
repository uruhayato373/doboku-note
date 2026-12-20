import Image from "next/image";
import { NOTE_LINK_REL } from "@/lib/external-link-rel";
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
  const commonOral = productId === "pe-oral-general-guide";
  const headline = title.startsWith(label + " ") ? title.slice(label.length).trim() : title;
  return (
    <a
      href={href}
      target="_blank"
      rel={NOTE_LINK_REL}
      data-cta="note"
      data-cta-label={trackLabel}
      data-cta-placement={placement}
      className={`focus-ring not-prose group block my-6 ${CTA_STACK_WIDTH} rounded-card-content border border-(--rule-soft) bg-(--paper) p-4 no-underline! hover:shadow-card-hover shadow-card-content dark:border-(--rule)`}
    >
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
            {commonOral ? "技術士第二次試験　総監を除く全部門" : label}
          </span>
          <span className="mt-1 block break-words text-xl font-bold leading-snug text-(--ink)">
            {commonOral ? "口頭試験対策" : headline}
          </span>
        </span>
      </span>
      <span className="mt-3 block text-sm leading-relaxed text-(--ink-body)">
        {description}
      </span>
      <span className="hero-cta-button mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-card-inline px-4 py-3 text-sm font-bold text-white">
        noteで教材の内容を見る <span aria-hidden="true">→</span>
      </span>
    </a>
  );
}
