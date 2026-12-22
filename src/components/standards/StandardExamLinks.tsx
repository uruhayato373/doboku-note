import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import { qualificationShortLabel } from '@/lib/qualification-names';
import { getStandardExamLinks } from '@/lib/standards-exam-links-resolver';

/**
 * 条の項の本文の後に置く「この条文を使う過去問」。原典の本文と見分けられるよう枠で囲み、当サイトの案内だと書く。
 * 差し込む位置は src/lib/standards-exam-links-resolver.ts の withExamLinks。クリックは internal_nav_click（label=standards-exam-question）。
 */
export default function StandardExamLinks({ number, item }: { number: string; item: string }) {
  const links = getStandardExamLinks(number, Number(item));
  if (links.length === 0) return null;
  return (
    <aside
      aria-label={`${number} 第${item}項を使う過去問`}
      data-standards-exam-links={`${number}/${item}`}
      data-cta="nav"
      data-cta-label="standards-exam-question"
      className="not-prose my-5 rounded-card-sm border border-(--rule-soft) px-4 py-3 dark:border-(--rule-soft)"
    >
      <p className="text-sm font-bold text-(--ink)">この条文を使う過去問</p>
      {/* 本文（prose-blog）の中に置くので、本文のリストの余白とリンクの下線を外して行の一覧の見た目にそろえる */}
      <LinkRowList className="my-1! list-none! pl-0! [&_a]:no-underline! [&_li]:my-0!">
        {links.map((link) => (
          <LinkRow
            key={link.href}
            href={link.href}
            eyebrow={`${qualificationShortLabel(link.category)} ${link.paper}`}
            title={`No.${link.question} ${link.topic}`}
            description={`選択肢${link.choice}の根拠がこの項です`}
          />
        ))}
      </LinkRowList>
      <p className="mt-1 text-px-12 leading-[1.7] text-(--ink-muted)">当サイトが現行の版と照合した対応です。出題当時の版とは条番号や文言が異なる場合があります。</p>
    </aside>
  );
}
