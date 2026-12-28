import Link from 'next/link';
import { Section, Stack } from '@/components/layout';
import SectionTabs from '@/components/SectionTabs';
import { PageHead } from '@/components/ui';
import { DataTable, DetailList, DetailSheet, DetailText, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import { rootById } from '@/lib/document-roots';
import { listDocuments } from '@/lib/document-store';
import { jstDateTime } from '@/lib/format';
import { sharedPolicyApplication, sharedPolicyDocs } from '@/lib/shared-policy';
import { documentLink } from '../../../../../../scripts/lib/page-documents.mjs';

export const dynamic = 'force-dynamic';

/**
 * 方針の索引。共通方針（3 プロジェクト共通の写し。正本は Obsidian vault `memos/*SSOT.md`、`npm run policy:sync` で配布し、
 * 手編集しない。一覧の出どころは `.claude/shared-policy/manifest.json`、本文は `/strategy/policy/<NAME>`）と、
 * 戦略文書（docs/strategy 直下。題名＝H1・最終更新＝最後のコミット。開く先は /docs のビューア）を 2 つの表で並べる。
 */
const POLICY_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '文書', wrap: true },
  { key: 'version', label: '版' },
  { key: 'updated', label: '最終更新' },
];
const STRATEGY_COLUMNS: UpTo5<DataTableColumn> = [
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

export default async function SharedPolicyIndexPage() {
  const descriptor = rootById('shared-policy')!;
  const application = sharedPolicyApplication();
  const source = application?.strategySource ? (documentLink(application.strategySource) as { href: string; label: string }) : null;
  const policyRows: DataTableRow[] = sharedPolicyDocs().map((d) => ({
    id: d.name,
    values: { title: d.title, version: d.version, updated: d.updated },
    cells: { title: <Link href={`${descriptor.routeBase}/${d.slug}`}>{d.title}</Link> },
  }));

  return (
    <>
      <PageHead title="方針" />
      <SectionTabs set="policy" current="/strategy/policy" />
      <Stack gap="lg">
        <Section title="共通方針">
          <DataTable columns={POLICY_COLUMNS} rows={policyRows} emptyText={descriptor.emptyState} />
          {application && (
            <p className="m-0 text-sm">
              <DetailSheet trigger={<span className="underline">このプロジェクトへの適用</span>} title="このプロジェクトへの適用">
                <DetailText title="適用" items={[application.application]} />
                <DetailList items={[{ label: '戦略', value: source ? <Link href={source.href}>{source.label}</Link> : null }]} />
              </DetailSheet>
            </p>
          )}
        </Section>
        <Section title="戦略文書">
          <DataTable columns={STRATEGY_COLUMNS} rows={strategyRows()} emptyText="戦略文書がありません" />
        </Section>
      </Stack>
    </>
  );
}
