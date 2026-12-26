/**
 * 2カラムレイアウト（本文 + 右サイドバー）の単一定義。
 *
 * docs 記事・category ページ・standards ライブラリが個別に手書きしていた
 *   <div className="max-w-[1280px] mx-auto ... flex gap-* relative"><main>…</main><aside>…</aside></div>
 * を 1 箇所に集約する（2026-07 余白リデザインで新設）。
 *
 * レイアウト値の真実源はこのファイルのみ:
 * - 外枠 cap: max-w-[1280px]
 * - カラム間 gap: gap-10（40px）。flush-mobile（記事）は --shell-gap（993px で 24px → 1280px で 40px）
 * - サイドバー: w-[316px]（300px バナー + 内側 padding 16px を等倍で収める）・zenn-desktop（≥993px）でのみ表示
 * サイドバー幅・gap・外枠 cap を変えるときはここだけを変更する（各ページに複製しない）。
 * ドキュメント: .claude/knowledge/design-system/design-system.md §3
 *
 * gutter（外周余白）は 2 系統:
 * - 'flush-mobile' : docs 記事用。≤576px は外周 0（記事カードをフルブリードさせるため）、それより広い幅は --shell-gutter（16px → 40px の傾斜・globals.css）
 * - 'default'      : category / standards 等。サイト共通の px-4 sm:px-6 lg:px-10
 */

import type { ReactNode } from 'react';

type Gutter = 'flush-mobile' | 'default';

const GUTTERS: Record<Gutter, string> = {
  'flush-mobile': 'zenn-sp:px-(--shell-gutter)',
  default: 'px-4 sm:px-6 lg:px-10',
};

interface TwoColumnShellProps {
  /** 外周 gutter。既定 'default' */
  gutter?: Gutter;
  /**
   * 本文列の要素。既定 'main'（docs 記事・category が PageShell variant='article' と組み、
   * このシェルが landmark を供給する形）。
   *
   * 'div' は、ページ側が **PageShell variant='default' の <main> の内側で** このシェルを使うとき。
   * standards がこれで、band 見出し（H1）をシェルの外＝<main> の直下に置きたいので landmark は
   * PageShell 側が持つ。ここで両方が <main> を出すと入れ子になって HTML として不正になり
   * （1 文書 1 main）、SSR 検査の <main> 数え上げも狂う。
   */
  as?: 'main' | 'div';
  /** <main> への追加クラス（縦 padding の差分吸収用）。既定 'py-10' */
  mainClassName?: string;
  /** 右サイドバーの中身。<aside> 要素・幅（w-[316px]）・表示制御（≥993px）はシェルが所有する */
  aside?: ReactNode;
  /** 左の列（実務の手引きの目次）。1400px 以上だけ出し、そのときだけ外枠を広げて本文の幅を保つ */
  lead?: ReactNode;
  /** 記事の右欄を本文の高さに伸ばし、下の回遊を分散する。 */
  stretchAside?: boolean;
  children: ReactNode;
}

export default function TwoColumnShell({
  gutter = 'default',
  as = 'main',
  mainClassName = 'py-10',
  aside,
  lead,
  stretchAside = false,
  children,
}: TwoColumnShellProps) {
  const Body = as;
  return (
    <div className={`max-w-[1280px] ${lead ? 'handbook:max-w-[1520px]' : ''} mx-auto ${GUTTERS[gutter]} flex ${gutter === 'flush-mobile' ? 'gap-(--shell-gap)' : 'gap-10'} relative`}>
      {lead && <div className="hidden w-[240px] shrink-0 py-10 handbook:block">{lead}</div>}
      {/* 上端揃えの不変条件: aside の py-10 は main の上 padding（既定 mainClassName='py-10'、
          category は 'pt-8 sm:pt-10'＝≥993px で 40px）と同値であること。ここが唯一の縦位置供給源。
          main/aside の先頭要素に独自 margin-top を持たせない（先頭が下がって上端がズレる）。 */}
      <Body className={`flex-1 min-w-0 ${mainClassName}`}>{children}</Body>
      {aside && (
        <aside data-shell-aside className={`hidden ${stretchAside ? 'zenn-desktop:flex flex-col' : 'zenn-desktop:block'} w-[316px] shrink-0 py-10`}>{aside}</aside>
      )}
    </div>
  );
}
