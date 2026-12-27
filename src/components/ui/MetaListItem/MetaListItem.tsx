/**
 * MetaCard 内のリスト行（→ 矢印 + タイトル + スペース区切りで出典）。
 *
 * 「過去問逆引き」「参考資料」など `→ + リンクタイトル + 補助情報` の
 * 共通行レイアウトを 1 箇所に集約。リンクラッパー（next/link or <a>）は
 * 呼び出し側で `className={META_ROW_LINK}` として被せる前提。
 *
 * group-hover で blue が deep blue + underline に変化する。
 * 出典は title の直後にスペース区切り（gray + xs）で配置するため、
 * 1 行スキャンでタイトル＋出典がセットで読める。
 *
 * 利用例:
 *   // 内部リンク（過去問逆引き）
 *   <Link href={...} className={META_ROW_LINK}>
 *     <MetaListItem title={<>{year} <span className="text-(--ink-body)">{question}</span></>} />
 *   </Link>
 *
 *   // 外部リンク（参考資料）
 *   <a href={url} target="_blank" rel="noopener noreferrer" className={META_ROW_LINK}>
 *     <MetaListItem title={title} source={source} />
 *   </a>
 *
 *   // リンクなし（書籍参照等）
 *   <div>
 *     <MetaListItem title={title} source={source} plain />
 *   </div>
 */

import type { ReactNode } from 'react';
import Arrow from '@/components/ui/Arrow/Arrow';

/** 行を包むリンクの様式。スマホでは指で押せる高さ（44px）を取る */
export const META_ROW_LINK = 'group max-sm:flex max-sm:min-h-11 max-sm:items-center sm:block';

interface MetaListItemProps {
  title: ReactNode;
  /** タイトル直後にスペース区切りで表示する出典・組織名（任意） */
  source?: ReactNode;
  /** リンク無し（gray、hover効果なし）にする場合 true */
  plain?: boolean;
}

export default function MetaListItem({ title, source, plain = false }: MetaListItemProps) {
  const titleClassName = plain
    ? 'text-(--ink-body)'
    : 'text-(--accent) group-hover:text-(--accent) group-hover:underline';

  return (
    <div className="flex items-baseline gap-2 text-sm">
      <Arrow className="text-(--ink-muted) leading-tight" />
      <span className="min-w-0">
        <span className={titleClassName}>{title}</span>
        {source && (
          <>
            {' '}
            <span className="text-xs text-(--ink-muted)">{source}</span>
          </>
        )}
      </span>
    </div>
  );
}
