import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable, DetailSheet, type DataTableColumn, type UpTo5, type DataTableRow } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { listDirectory, loadDocument } from '@/lib/document-store';
import { rootById, sourceByPrefix } from '@/lib/document-roots';

export const dynamic = 'force-dynamic';

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'name', label: '名前', wrap: true },
  { key: 'size', label: 'KB', num: true },
];

/**
 * /content の第 2 段以降。`{filePrefix}~{相対パス}` で「どのルートの」「どこ」かを持つ。
 *
 * ディレクトリならメタデータだけを列挙し、**バイナリを本文として読まない**。
 * 文書（許可拡張子）のときだけ document-store で読み、root 外は prefix + realpath で弾く。
 */
export default async function ContentDetailPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const head = decodeURIComponent(path[0] ?? '');
  const [prefix, firstSeg] = head.split('~');
  const d = rootById('content')!;
  const src = prefix ? sourceByPrefix(d, prefix) : null;
  if (!src) notFound();

  const rel = [firstSeg, ...path.slice(1).map((s) => decodeURIComponent(s))].filter(Boolean).join('/');
  const listing = listDirectory(src, rel);

  if (listing) {
    const hrefFor = (name: string) =>
      `/content/${encodeURIComponent(head)}/${[...path.slice(1), encodeURIComponent(name)].join('/')}`;
    // README.md があれば本文も出す（GitHub 方式）。空チャネルや自動生成インデックスの
    // ディレクトリで、ファイル名の列挙だけ見せて行き止まりにしないため。
    const readme = listing.files.some((f) => f.name === 'README.md')
      ? loadDocument(src, [...rel.split('/').filter(Boolean), 'README'])
      : null;
    const entries: DataTableRow[] = [
      ...listing.dirs.map((name): DataTableRow => ({
        id: `${name}/`,
        values: { name: `${name}/`, size: null },
        cells: { name: <Link href={hrefFor(name)}>{name}/</Link> },
      })),
      ...listing.files.map((f): DataTableRow => ({
        id: f.name,
        values: { name: f.name, size: Math.max(1, Math.round(f.size / 1024)) },
        cells: f.isDoc ? { name: <Link href={hrefFor(f.name.replace(/\.md$/, ''))}>{f.name}</Link> } : {},
      })),
    ];
    return (
      <>
        <PageHead title={rel.split('/').filter(Boolean).at(-1) ?? prefix!} />
        <nav className="project-crumbs" aria-label="パンくず">
          <Link href="/content">コンテンツ</Link>
        </nav>
        <DataTable columns={COLUMNS} rows={entries} filter="名前で絞り込む" emptyText="空" />
        {readme && (
          <article className="knowledge-document">
            <div dangerouslySetInnerHTML={{ __html: readme.html }} />
          </article>
        )}
      </>
    );
  }

  const document = loadDocument(src, rel.split('/'));
  if (!document) notFound();
  return (
    <>
      <div className="knowledge-detail-head">
        <div>
          <nav className="project-crumbs" aria-label="パンくず">
            <Link href="/content">コンテンツ</Link>
          </nav>
          <h1>{document.title}</h1>
          <DetailSheet trigger="ファイルの場所" title={document.title} description={document.file}>
            {null}
          </DetailSheet>
        </div>
      </div>
      <article className="knowledge-document">
        <div dangerouslySetInnerHTML={{ __html: document.html }} />
      </article>
    </>
  );
}
