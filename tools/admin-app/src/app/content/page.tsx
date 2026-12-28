import Link from 'next/link';
import { DataTable, type DataTableColumn, type UpTo5, type DataTableRow } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { summarizeChannels } from '@/lib/document-store';
import { rootById, contentChannelLabel } from '@/lib/document-roots';
import { loadKindleSummary } from '@/lib/kindle';

export const dynamic = 'force-dynamic';

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'channel', label: 'チャネル' },
  { key: 'note', label: '内訳', wrap: true },
  { key: 'files', label: 'ファイル', num: true },
  { key: 'size', label: '容量（MB）', num: true },
];

/** 共通の名前が無いフォルダの表示名 */
const EXTRA_LABELS: Record<string, string> = { email: 'メール', registry: '作品の登録' };

/**
 * /content — チャネル一覧（第 1 段）。
 *
 * content は 1 万ファイル規模になるので、**初期表示で本文を 1 つも読まない**。
 * ここで数えるのは件数と bytes（statSync）だけで、ドリルダウンして初めて文書を開く。
 * 記事・note・マガジンの専用ビューは従来どおり /content/articles などが担当する。
 */
export default function ContentPage() {
  const d = rootById('content')!;
  const channels = summarizeChannels(d);
  const hasKindle = channels.some((c) => c.segment === 'kindle');
  // 件数だけを読む（loadKindleView の git log 実行はここでは呼ばない）。
  const kindle = hasKindle ? loadKindleSummary() : null;

  const rows: DataTableRow[] = channels.map((c) => {
    const isKindle = c.segment === 'kindle' && kindle;
    const href = isKindle ? '/content/kindle' : `/content/${encodeURIComponent(`${c.filePrefix}~${c.relDir}`)}`;
    const label = EXTRA_LABELS[c.segment] ?? contentChannelLabel(c.segment);
    const note = isKindle ? `${kindle.total} 冊・販売中 ${kindle.live}${kindle.inReview > 0 ? `・審査中 ${kindle.inReview}` : ''}` : null;
    const mb = Number((c.bytes / 1048576).toFixed(1));
    return {
      id: `${c.filePrefix}/${c.segment}`,
      values: { channel: label, note, files: c.files, size: mb },
      cells: { channel: <Link href={href}>{label}</Link> },
    };
  });

  return (
    <>
      <PageHead title="コンテンツ" />
      <DataTable columns={COLUMNS} rows={rows} emptyText={d.emptyState} />
    </>
  );
}
