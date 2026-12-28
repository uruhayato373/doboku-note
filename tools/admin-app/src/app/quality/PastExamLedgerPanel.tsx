import { DataTable, DetailList, DetailSheet, StatusBadge, type DataTableColumn, type UpTo5, type DataTableRow } from '@/components/admin';
import { Section } from '@/components/layout';
import { pastExamLedgerSummary } from '@/lib/past-exam-ledger';
import docMeta from '../../../../../src/config/doc-meta-index.json';

const LEDGER_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'label', label: '資格' },
  { key: 'total', label: '問題', num: true },
  { key: 'done', label: '本文の照合', num: true },
  { key: 'official', label: '公式正答の確認', num: true },
  { key: 'noSource', label: '原典なし', num: true },
];
const PENDING_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'label', label: '資格' },
  { key: 'article', label: '記事', wrap: true },
  { key: 'done', label: '照合済み / 問題', num: true },
  { key: 'noSource', label: '原典なし', num: true },
];
const pct = (n: number, d: number) => (d ? `${Math.floor((n / d) * 100)}%` : '—');
const docs = (docMeta as unknown as { docs: Record<string, { title?: string; shortTitle?: string }> }).docs;
const titleOf = (article: string) => {
  const d = docs[article.replace(/\//g, '-')];
  return d?.shortTitle ?? d?.title ?? article;
};

/** 過去問の照合（問題台帳）。資格ごとの照合率と、照合が終わっていない記事 */
export default function PastExamLedgerPanel() {
  const exams = pastExamLedgerSummary();
  const pending = exams.flatMap((e) => e.articles.filter((a) => a.done < a.total).map((a) => ({ ...a, label: e.label })));
  const ledgerRows: DataTableRow[] = exams.map((e) => {
    const done = (e.transcription.verified ?? 0) + (e.transcription.fixed ?? 0);
    const official = e.answer.official ?? 0;
    return {
      id: e.qualification,
      values: { label: e.label, total: e.total, done, official, noSource: e.sourceMissing.question },
      cells: {
        label: (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DetailSheet trigger={e.label} title={e.label}>
              <DetailList items={[{ label: '原典なしの問題', value: e.sourceMissing.question }, { label: '正答の資料なし', value: e.sourceMissing.answer }]} />
            </DetailSheet>
            {e.present ? null : <StatusBadge tone="bad">記録なし</StatusBadge>}
          </span>
        ),
        done: <StatusBadge tone={done === e.total && e.total ? 'good' : done ? 'warn' : 'bad'}>{done}（{pct(done, e.total)}）</StatusBadge>,
        official: `${official}（${pct(official, e.total)}）`,
      },
    };
  });
  const pendingRows: DataTableRow[] = pending.map((a) => ({
    id: a.article,
    values: { label: a.label, article: titleOf(a.article), done: a.done, noSource: a.noSource },
    cells: { done: `${a.done} / ${a.total}` },
  }));
  return (
    <>
      <DataTable columns={LEDGER_COLUMNS} rows={ledgerRows} />
      {pending.length ? (
        <Section title={`照合が終わっていない記事 ${pending.length} 本`}>
          <DataTable columns={PENDING_COLUMNS} rows={pendingRows} filter="資格・記事で絞り込む" />
        </Section>
      ) : null}
    </>
  );
}
