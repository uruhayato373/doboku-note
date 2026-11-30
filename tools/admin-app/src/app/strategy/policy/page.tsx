import Link from 'next/link';
import SectionTabs from '@/components/SectionTabs';
import { DataTable, FilterBar, FilterChip, type DataTableColumn, type DataTableRow } from '@/components/admin';
import { rootById } from '@/lib/document-roots';
import { listDocuments } from '@/lib/document-store';
import { jstDateTime } from '@/lib/format';
import { sharedPolicyApplication, sharedPolicyDocs } from '@/lib/shared-policy';
import { documentLink } from '../../../../../../scripts/lib/page-documents.mjs';

export const dynamic = 'force-dynamic';

/**
 * 3 プロジェクト共通 SSOT（共通事業方針 / SNS リパーパス戦略 / note 記事構成）の索引。
 * 正本は Obsidian vault `memos/*SSOT.md`。ここにあるのは `npm run policy:sync` で配布された写しで、
 * 一覧の出どころは `.claude/shared-policy/manifest.json`（文書ごとの version / updated / 正本パス）。
 * 本文は `/strategy/policy/<NAME>` で読み取り専用表示する。
 * タブ「戦略文書」は docs/strategy 直下の文書の索引（題名＝H1・最終更新＝最後のコミット。開く先は /docs のビューア）。
 */
const TABS = [
  { id: 'policy', label: '共通方針' },
  { id: 'strategy', label: '戦略文書' },
] as const;
const STRATEGY_COLUMNS: DataTableColumn[] = [
  { key: 'title', label: '文書', wrap: true },
  { key: 'updated', label: '最終更新' },
];

/** docs/strategy 直下の文書（許可リストの docs ルートを通す）。索引の README は先頭 */
function strategyRows(): DataTableRow[] {
  const docs = listDocuments(rootById('docs')!).filter((d) => /^strategy\/[^/]+$/.test(d.slug));
  return docs
    .sort((a, b) => Number(b.slug.endsWith('/README')) - Number(a.slug.endsWith('/README')) || a.slug.localeCompare(b.slug, 'ja'))
    .map((d) => ({
      id: d.slug,
      values: { title: d.title, updated: d.modifiedAt },
      cells: {
        title: <Link href={(documentLink(d.file) as { href: string }).href}>{d.title}</Link>,
        updated: jstDateTime(d.modifiedAt, { short: true }),
      },
    }));
}

export default async function SharedPolicyIndexPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const current = tab === 'strategy' ? 'strategy' : 'policy';
  const descriptor = rootById('shared-policy')!;
  const docs = sharedPolicyDocs();
  const application = sharedPolicyApplication();
  const tabs = (
    <FilterBar className="mb-3!">
      {TABS.map((t) => (
        <FilterChip key={t.id} active={t.id === current} href={t.id === 'policy' ? '/strategy/policy' : `/strategy/policy?tab=${t.id}`}>
          {t.label}
        </FilterChip>
      ))}
    </FilterBar>
  );

  if (current === 'strategy') {
    return (
      <section className="page">
        <SectionTabs set="policy" current="/strategy/policy" />
        <h1>戦略文書</h1>
        {tabs}
        <DataTable columns={STRATEGY_COLUMNS} rows={strategyRows()} pageSize={40} emptyText="docs/strategy に文書がありません" />
      </section>
    );
  }

  return (
    <section className="page">
      <SectionTabs set="policy" current="/strategy/policy" />
      <h1>共通方針（Obsidian 正本の写し）</h1>
      <p className="project-rail-meta">
        stats47 / doboku-note / Obsidian vault で共有する判断枠組み。正本は Obsidian vault の <code>memos/*SSOT.md</code>、
        写しは手編集せず <code>policy:sync</code> / <code>policy:check</code> で扱う（規約:{' '}
        <code>.claude/rules/shared-business-policy.md</code>）。
      </p>
      {tabs}
      {application && (
        <div className="mb-4 border-l-2 border-primary pl-3 text-sm">
          <div className="text-xs text-muted-foreground">このリポジトリへの適用</div>
          <p className="m-0">{application.application}</p>
          {application.strategySource && (
            <Link href={(documentLink(application.strategySource) as { href: string; label: string }).href}>
              {(documentLink(application.strategySource) as { href: string; label: string }).label}
            </Link>
          )}
        </div>
      )}

      <div className="knowledge-grid">
        {docs.map((d) => {
          return (
            <Link className="knowledge-card" href={`${descriptor.routeBase}/${d.slug}`} key={d.name}>
              <div className="knowledge-card-meta">
                <span className="chip">v{d.version}</span>
                <span className="chip chip-outline">{d.updated}</span>
              </div>
              <h2>{d.title}</h2>
              <p>{d.summary}</p>
              <code>{descriptor.filePrefix}/{d.name} ← {d.sourcePath}</code>
            </Link>
          );
        })}
      </div>
      {docs.length === 0 && <p className="text-sm text-muted-foreground">{descriptor.emptyState}</p>}
    </section>
  );
}
