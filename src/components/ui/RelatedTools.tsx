import MetaCard from '@/components/ui/MetaCard/MetaCard';
import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import type { getRelatedTools } from '@/lib/tools';

export default function RelatedTools({ tools, compact = false }: { tools: ReturnType<typeof getRelatedTools>; compact?: boolean }) {
  if (!tools.length) return null;
  return <MetaCard className={compact ? 'mt-3' : 'mt-8'} padding={compact ? 'compact' : 'default'} ariaLabel="関連する無料ツール" trackNav="article-tools" title="無料ツールで確認する">
    <LinkRowList className="mt-2">{tools.map(tool => <LinkRow key={tool.href} href={tool.href} title={tool.title} arrow />)}</LinkRowList>
  </MetaCard>;
}
