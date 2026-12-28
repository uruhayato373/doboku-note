import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterSelect, type DataTableColumn, type DataTableRow, type FilterOption, type UpTo5 } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { Input } from '@/components/ui/input';
import { listDocuments, matchesQuery } from '@/lib/document-store';
import { type RootDescriptor } from '@/lib/document-roots';
import { loadProjectEntries } from '@/lib/project';
import {
  DOCUMENT_TYPES,
  DOC_RETENTIONS,
  DOCUMENT_TYPE_LABELS,
  DOC_CHANNEL_LABELS,
  DOC_RETENTION_LABELS,
} from '@/lib/doc-taxonomy';

/**
 * ルート descriptor 1 つ分の一覧ビュー（read-only）。
 *
 * /docs・/knowledge・/plans が同じ実装を通る。題名・領域・更新日の表で、要約やファイルは「概要」に置く。Markdown が SSOT で、HTML はリクエスト時に
 * 生成して保存しない。編集導線は持たない（詳細画面の VS Code リンクのみ）。
 *
 * `docs` ルートは `category` を領域（先頭ディレクトリ・project.ts の sectionLabel）として使い、
 * 目的・保持区分（documentType/retention）の絞り込みを足す（DN-0103 Phase 02）。チャネルの絞り込みは
 * 出さない（frontmatter に channel を持つ docs が 0 本で、全件「横断」になるため）。
 * /knowledge・/plans は taxonomy を持たないため、この 2 props を渡さなければ従来どおり動く。
 */
interface DocModel {
  file: string;
  href: string;
  title: string;
  summary: string;
  area: string;
  modifiedAt: string;
  extra: { label: string; value: string | null }[];
}

/** 一覧は更新の新しい順（日付は git の最終コミット日。同日は題名順）。 */
const newestFirst = (a: { modifiedAt: string; title: string }, b: { modifiedAt: string; title: string }) =>
  b.modifiedAt.localeCompare(a.modifiedAt) || a.title.localeCompare(b.title, 'ja');

export function DocRootView({
  descriptor,
  query,
  category,
  documentType = '',
  retention = '',
}: {
  descriptor: RootDescriptor;
  query: string;
  category: string;
  /** docs ルートだけが意味を持つ。他ルートでは常に空文字で無視される。 */
  documentType?: string;
  retention?: string;
}) {
  const isDocs = descriptor.id === 'docs';
  const areaLabel = isDocs ? '領域' : '分類';

  const docEntries = isDocs ? loadProjectEntries() : null;
  const plainEntries = isDocs ? null : listDocuments(descriptor);
  const totalCount = (docEntries ?? plainEntries ?? []).length;

  const categories: { value: string; label: string }[] = docEntries
    ? [...new Map(docEntries.map((e) => [e.section, e.sectionLabel])).entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, label]) => ({ value, label }))
    : [...new Set((plainEntries ?? []).map((e) => e.category))].sort().map((c) => ({ value: c, label: c }));

  const docs: DocModel[] = docEntries
    ? docEntries
        .filter((e) => {
          if (!matchesQuery(e.searchText, query)) return false;
          if (category && e.section !== category) return false;
          if (documentType && e.documentType !== documentType) return false;
          if (retention && e.retention !== retention) return false;
          return true;
        })
        .sort(newestFirst)
        .map((e) => ({
          file: e.file,
          href: `${descriptor.routeBase}/${e.slug}`,
          title: e.title,
          summary: e.summary,
          area: e.sectionLabel,
          modifiedAt: e.modifiedAt.slice(0, 10),
          extra: [
            { label: '目的', value: DOCUMENT_TYPE_LABELS[e.documentType] },
            { label: '保持区分', value: DOC_RETENTION_LABELS[e.retention] },
            { label: 'チャネル', value: e.channel.map((c) => DOC_CHANNEL_LABELS[c]).join('・') || null },
          ],
        }))
    : (plainEntries ?? [])
        .filter((e) => (!category || e.category === category) && matchesQuery(e.searchText, query))
        .sort(newestFirst)
        .map((e) => ({
          file: e.file,
          href: `${descriptor.routeBase}/${e.slug}`,
          title: e.title,
          summary: e.summary,
          area: e.category,
          modifiedAt: e.modifiedAt.slice(0, 10),
          extra: [{ label: '大きさ', value: `${Math.max(1, Math.round(e.size / 1024))} KB` }],
        }));

  /** 今の絞り込みを保ったまま 1 つだけ差し替えた URL */
  const params = { q: query, category, documentType, retention };
  const hrefWith = (key: keyof typeof params, value: string) => {
    const next = new URLSearchParams(Object.entries({ ...params, [key]: value }).filter(([, v]) => v));
    return next.size ? `${descriptor.routeBase}?${next}` : descriptor.routeBase;
  };
  const options = (key: keyof typeof params, list: { value: string; label: string }[]): FilterOption[] =>
    [{ value: '', label: 'すべて' }, ...list].map((o) => ({ label: o.label, href: hrefWith(key, o.value), active: params[key] === o.value }));

  const columns: UpTo5<DataTableColumn> = [
    { key: 'title', label: '題名', wrap: true },
    { key: 'area', label: areaLabel },
    { key: 'updated', label: '更新日' },
  ];
  const rows: DataTableRow[] = docs.map((d) => ({
    id: d.file,
    values: { title: d.title, area: d.area, updated: d.modifiedAt },
    cells: {
      title: (
        <span className="inline-flex flex-wrap items-center gap-x-3">
          <Link href={d.href} className="underline-offset-4 hover:underline">{d.title}</Link>
          <DetailSheet trigger={<span className="text-muted-foreground">概要</span>} title={d.title} description={d.area}>
            <DetailText title="概要" items={[d.summary || '説明はありません。']} />
            <DetailList items={[...d.extra, { label: 'ファイル', value: <code className="break-all text-xs">{d.file}</code> }]} />
          </DetailSheet>
        </span>
      ),
    },
  }));

  return (
    <>
      <PageHead title={descriptor.label} sub={`${docs.length} / ${totalCount} 件`} />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <form className="w-full max-w-xs">
          {Object.entries({ category, documentType, retention }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
          <Input key={query} name="q" type="search" defaultValue={query} placeholder="題名・本文を検索して Enter" aria-label={`${descriptor.label}を検索`} />
        </form>
        {categories.length > 1 && <FilterSelect label={areaLabel} options={options('category', categories)} />}
        {isDocs && (
          <>
            <FilterSelect label="目的" options={options('documentType', DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABELS[t] })))} />
            <FilterSelect label="保持区分" options={options('retention', DOC_RETENTIONS.map((r) => ({ value: r, label: DOC_RETENTION_LABELS[r] })))} />
          </>
        )}
      </div>

      <DataTable columns={columns} rows={rows} emptyText={totalCount === 0 ? descriptor.emptyState : '一致する文書はありません。'} />
    </>
  );
}
