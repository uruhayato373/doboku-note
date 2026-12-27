/**
 * 記事末尾の参考資料カード。
 *
 * `## 参考資料` セクションを `extractReferencesSection` で抽出した
 * `ReferenceItem[]` を受け取り、PastExamBacklinks と同じ視覚文法
 * （MetaCard + MetaListItem）で外部リンクのリストを表示する。
 *
 * MDX には書かれない。`src/app/docs/[...slug]/page.tsx` で
 * render-time に注入される。
 */

import type { ReferenceItem } from '@/lib/extract-references';
import { externalLinkRel } from '@/lib/external-link-rel';
import InlineParts, { resolveHref } from '@/components/ui/InlineParts/InlineParts';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import MetaListItem, { META_ROW_LINK } from '@/components/ui/MetaListItem/MetaListItem';

interface ExternalReferencesProps {
  references: ReferenceItem[];
}

export default function ExternalReferences({ references }: ExternalReferencesProps) {
  if (!references || references.length === 0) return null;

  return (
    <MetaCard ariaLabel="参考資料" title="参考資料" lead={<>公的資料・解説記事への外部リンク（{references.length} 件）</>}>
      {/* 題が URL そのものの行はスマホ幅で折り返さずページを横にはみ出させる */}
      <ul className="wrap-anywhere sm:space-y-2">
        {references.map((item, i) => (
          <li key={`${item.url || 'no-url'}-${i}`}>
            {item.parts ? (
              <div>
                <MetaListItem title={<InlineParts parts={item.parts} />} plain />
              </div>
            ) : item.url ? (
              <a
                href={resolveHref(item.url)}
                target="_blank"
                rel={externalLinkRel(resolveHref(item.url))}
                className={META_ROW_LINK}
              >
                <MetaListItem title={item.title} source={item.source} />
              </a>
            ) : (
              <div>
                <MetaListItem title={item.title} source={item.source} plain />
              </div>
            )}
          </li>
        ))}
      </ul>
    </MetaCard>
  );
}
