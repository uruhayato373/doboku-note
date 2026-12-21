import type { ReactNode } from 'react';
import Link from 'next/link';
import Eyebrow from '@/components/ui/Eyebrow/Eyebrow';
import NavChevron from '@/components/ui/NavChevron/NavChevron';

/**
 * 区切り線の文字の行（1 行 1 リンク）＝行き先のカードの B。項目の多い一覧（右の欄の文字の一覧・資格トップのカリキュラム・人気の順位・基準書の文書と章・テーマの記事の行）が使う。
 * 一覧の枠は LinkRowList（ul・区切り線）。外枠 1 つで囲む一覧は framed（右の欄の MetaCard の中など、既に枠がある所は framed にしない）。
 * 行は高さ 44px 以上（押しやすさ）・題名は 2 行まで。右端は共通の右シェブロン（読み上げない）。2026-11-17 に手書きの行 約 12 か所をここへまとめ、2026-12-21 に B の見た目へそろえた。
 */
type LinkRowProps = {
  readonly href: string;
  readonly title: ReactNode;
  /** 題名の上の小さな見出し（発行機関・テーマ・記事の種類など） */
  readonly eyebrow?: ReactNode | undefined;
  /** 題名の下の説明（2 行まで） */
  readonly description?: ReactNode | undefined;
  /** 左の目印（順位・連番・資格の色の線） */
  readonly marker?: ReactNode | undefined;
  /** 右端の補足（件数など）。シェブロンと一緒に出せる */
  readonly meta?: ReactNode | undefined;
  /** 右端のシェブロン。既定で出す。行の中に別の矢印がある所だけ false */
  readonly arrow?: boolean;
  /** 題名の色。accent: 右の欄など小さな一覧／ink: 本文の幅の一覧（ホバーで accent。読みやすい濃さのまま） */
  readonly tone?: 'accent' | 'ink';
  /** 題名を明朝にする（人気の順位） */
  readonly serif?: boolean;
  /** 題名の段（一覧ページの見出しの並びに合わせる） */
  readonly headingLevel?: 'h3' | 'h4' | 'h5';
  /** いま見ているページの行。リンクにせず太字で出す（aria-current="page"） */
  readonly current?: boolean;
  /** li に付ける属性（絞り込みで隠す hidden など） */
  readonly hidden?: boolean;
  /** 計測の属性（data-cta-label など）。そのままリンクへ付ける */
  readonly data?: Readonly<Record<`data-${string}`, string>>;
};

const COLUMNS = {
  1: '',
  2: 'min-[680px]:grid-cols-2',
  3: 'min-[680px]:grid-cols-2 lg:grid-cols-3',
} as const;

/**
 * 行の一覧。framed で外枠 1 つ＋行ごとの区切り線（B）。columns は framed のときの列数（680px で 2 列・1024px で 3 列）。
 * 右の欄など狭い所は 1 列のまま使う。
 */
export function LinkRowList({ children, className = '', as: List = 'ul', data, framed = false, columns = 1 }: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly as?: 'ul' | 'ol';
  readonly data?: Readonly<Record<`data-${string}`, string>>;
  readonly framed?: boolean;
  readonly columns?: 1 | 2 | 3;
}) {
  if (framed) {
    return (
      <div className={`nav-list ${className}`}>
        <List {...data} className={`nav-grid grid-cols-1 ${COLUMNS[columns]}`}>{children}</List>
      </div>
    );
  }
  return <List {...data} className={`divide-y divide-(--rule-soft) ${className}`}>{children}</List>;
}

export default function LinkRow({ href, title, eyebrow, description, marker, meta, arrow = true, tone = 'accent', serif = false, headingLevel, current = false, hidden, data }: LinkRowProps) {
  const Title = headingLevel ?? 'span';
  const color = current ? 'font-bold text-(--ink)' : tone === 'ink' ? 'font-medium text-(--ink) group-hover:text-(--accent)' : 'font-medium text-(--accent) group-hover:underline';
  const body = <>
    {marker}
    <div className="min-w-0 flex-1">
      {eyebrow && <Eyebrow variant="plain">{eyebrow}</Eyebrow>}
      <Title className={`line-clamp-2 block ${color}${serif ? ' font-serif' : ''}`}>{title}</Title>
      {description && <span className="mt-0.5 line-clamp-2 block text-px-13 text-(--ink-muted)">{description}</span>}
    </div>
    {meta && <span className="shrink-0 text-xs text-(--ink-muted)">{meta}</span>}
    {arrow && !current && <NavChevron className={meta ? 'ml-0' : ''} />}
  </>;
  const row = 'link-row flex min-h-11 items-center gap-3 py-2 text-sm';
  return (
    <li hidden={hidden}>
      {current
        ? <span aria-current="page" className={row}>{body}</span>
        : <Link href={href} {...data} className={`focus-ring group nav-chevron-host ${row} transition-colors`}>{body}</Link>}
    </li>
  );
}
