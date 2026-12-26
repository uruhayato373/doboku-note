import Link from 'next/link';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import { answerStatus, type AnswerStatusInput } from '@/lib/answer-status';

const LINK = 'focus-ring inline-flex min-h-11 items-center font-bold text-(--accent) underline';

/**
 * 解答速報ページの先頭（題名の直下）に置く区画。公式の解答の状態・確かめた日・公式ページ・自己採点への移動を 1 か所にまとめる。
 * 本文（prose）の中に置くので、見出しの大きさと余白を区画の寸法へ戻す。
 * 状態の言い方は src/lib/answer-status.ts。発表・訂正があったら記事の state・checkedOn・detail を書き換える。
 */
export default function AnswerStatus(props: AnswerStatusInput) {
  const { heading, answers, checkedLabel } = answerStatus(props);
  return (
    <MetaCard as="section" padding="compact" ariaLabel="公式の解答の状態" title={heading} lead={<time dateTime={props.checkedOn}>{checkedLabel}</time>} className="[&_h2]:m-0! [&_h2]:text-lg!">
      <p className="mb-2! text-sm leading-7 text-(--ink-body)">{props.detail}{' '}{answers}</p>
      <div className="flex flex-wrap gap-x-5 text-sm">
        {props.jumps.map((jump) => (jump.href.startsWith('#')
          ? <a key={jump.href} className={LINK} href={jump.href}>{jump.label}</a>
          : <Link key={jump.href} className={LINK} href={jump.href}>{jump.label}</Link>))}
        <a className={LINK} href={props.official.href} target="_blank" rel="noopener noreferrer">{props.official.label}（公式）</a>
      </div>
    </MetaCard>
  );
}
