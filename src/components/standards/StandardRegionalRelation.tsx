import Link from 'next/link';
import comparisonJson from '@/../content/site/standards-articles/comparison.json';
import { getStandardChapters, standardChapterHeading, standardChapterPath } from '@/lib/standards-articles';
import { getStandardDocument, standardDocumentPath, type StandardDocument } from '@/lib/standards';

/**
 * 共通仕様書の文書ページの冒頭に出す「国交省版（正本）との関係」（2026-12-03・国交省版を正本にした作り直し）。
 *   国交省版 … 各地方整備局がこの版をそのまま使うか、一部を変えているか（局ごと）
 *   同じ局   … 本文が国交省版と同じこと。章は国交省版のページで読む
 *   違う局   … 国交省版と違う章・訂正・追加を差し込んだ章だけを挙げ、それ以外は国交省版
 * 判定は comparison.json（条ごとの比較・build-standards-comparison）。共通仕様書以外の文書には出さない。
 */
type Row = {
  agencyId: string; documentId: string; agencyName: string; status: string;
  changedChapterIds?: string[]; amendedChapterIds?: string[];
};

const rows = (comparisonJson as unknown as { rows: Row[]; baseline: string }).rows;
const [baseAgency = 'mlit', baseDocument = 'common'] = (comparisonJson as unknown as { baseline: string }).baseline.split('/');
const linkClass = 'text-(--accent) underline underline-offset-4';
const boxClass = 'mt-4 mb-8 rounded-card-sm border border-(--rule-soft) px-4 py-3 text-[14px] leading-[1.8] text-(--ink-body) dark:border-(--rule-soft)';

function chapterLinks(row: Row, ids: string[]) {
  const document = getStandardDocument(row.agencyId, row.documentId);
  const chapters = getStandardChapters(row.agencyId, row.documentId).filter((c) => ids.includes(c.chapterId));
  if (!document) return null;
  return chapters.map((chapter, index) => (
    <span key={chapter.chapterId}>
      {index > 0 && '・'}
      <Link href={standardChapterPath(document, chapter)} data-cta="nav" data-cta-label="standards-regional-relation" className={linkClass}>
        {standardChapterHeading(chapter)}
      </Link>
    </span>
  ));
}

export default function StandardRegionalRelation({ document }: { document: StandardDocument }) {
  if (document.role !== 'common') return null;
  const base = getStandardDocument(baseAgency, baseDocument);
  if (!base) return null;
  const isBase = document.agencyId === baseAgency && document.documentId === baseDocument;

  if (isBase) {
    const same = rows.filter((row) => row.status === 'identical' && !(row.amendedChapterIds?.length));
    const differ = rows.filter((row) => (row.status === 'different' || row.status === 'identical') && ((row.changedChapterIds?.length ?? 0) + (row.amendedChapterIds?.length ?? 0)) > 0);
    const separate = rows.filter((row) => row.status === 'different-document-structure');
    return (
      <aside data-standards-regional-relation="base" className={boxClass}>
        <p className="font-bold text-(--ink)">各地方整備局の共通仕様書との関係</p>
        <ul className="mt-1 list-disc pl-5">
          {same.length > 0 && <li>{same.map((row) => row.agencyName.replace('地方整備局', '')).join('・')}地方整備局は、この国交省版と本文が同じです。</li>}
          {differ.map((row) => (
            <li key={row.agencyId}>
              <Link href={standardDocumentPath(row)} className={linkClass}>{row.agencyName}</Link>
              は、{(row.changedChapterIds?.length ?? 0) > 0 ? `${row.changedChapterIds!.length}章で文言が違います` : ''}
              {(row.changedChapterIds?.length ?? 0) > 0 && (row.amendedChapterIds?.length ?? 0) > 0 ? '。また、' : ''}
              {(row.amendedChapterIds?.length ?? 0) > 0 ? `${row.amendedChapterIds!.length}章に局の訂正・追加があります` : ''}
              。ほかの章は国交省版と同じです。
            </li>
          ))}
          {separate.map((row) => (
            <li key={row.agencyId}>
              <Link href={standardDocumentPath(row)} className={linkClass}>{row.agencyName}</Link>
              は、独自の仕様書（構成が違う）を使っています。
            </li>
          ))}
        </ul>
      </aside>
    );
  }

  const row = rows.find((entry) => entry.agencyId === document.agencyId && entry.documentId === document.documentId);
  if (!row || (row.status !== 'identical' && row.status !== 'different')) return null;
  const changed = row.changedChapterIds ?? [];
  const amended = row.amendedChapterIds ?? [];
  const baseLink = <Link href={standardDocumentPath(base)} data-cta="nav" data-cta-label="standards-regional-relation" className={linkClass}>国土交通省の土木工事共通仕様書</Link>;
  if (changed.length === 0 && amended.length === 0) {
    return (
      <aside data-standards-regional-relation="same" className={boxClass}>
        {document.agencyName}の土木工事共通仕様書は、{baseLink}と本文が同じです。章は国交省版のページで読めます。
      </aside>
    );
  }
  return (
    <aside data-standards-regional-relation="differ" className={boxClass}>
      <p>{document.agencyName}の土木工事共通仕様書は、{baseLink}を土台にしています。国交省版と違うのは次の章だけで、ほかの章は国交省版のページで読めます。</p>
      {changed.length > 0 && <p className="mt-1"><span className="font-bold text-(--ink)">文言が違う章：</span>{chapterLinks(row, changed)}</p>}
      {amended.length > 0 && <p className="mt-1"><span className="font-bold text-(--ink)">局の訂正・追加がある章：</span>{chapterLinks(row, amended)}</p>}
    </aside>
  );
}
