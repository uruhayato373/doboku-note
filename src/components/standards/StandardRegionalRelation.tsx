import Link from 'next/link';
import comparisonJson from '@/../content/site/standards-articles/comparison.json';
import { getStandardDocument, standardDocumentPath, type StandardDocument } from '@/lib/standards';

/**
 * 共通仕様書の文書ページの冒頭に出す「国交省版（正本）との関係」（2026-12-03・国交省版を正本にした作り直し）。
 *   国交省版 … 各地方整備局がこの版をそのまま使うか、一部を変えているか（局ごと）
 *   同じ局   … 本文が国交省版と同じこと。章は国交省版のページで読む
 *   違う局   … 国交省版と違う章だけを局の版で載せること（章ごとの印は文書ページの章の一覧・standardChapterRegionalLabel）
 * 判定は comparison.json（条ごとの比較・build-standards-comparison）。共通仕様書以外の文書は、参考資料にだけ本体への案内を出す。
 */
type Row = {
  agencyId: string; documentId: string; agencyName: string; status: string;
  changedChapterIds?: string[]; amendedChapterIds?: string[];
};

const rows = (comparisonJson as unknown as { rows: Row[]; baseline: string }).rows;
const [baseAgency = 'mlit', baseDocument = 'common'] = (comparisonJson as unknown as { baseline: string }).baseline.split('/');
const linkClass = 'text-(--accent) underline underline-offset-4';
const boxClass = 'mt-4 mb-8 rounded-card-sm border border-(--rule-soft) px-4 py-3 text-px-14 leading-[1.8] text-(--ink-body) dark:border-(--rule-soft)';

/** 比較の基準（国交省版の共通仕様書）か */
export function isStandardBaseDocument(document: StandardDocument): boolean {
  return document.agencyId === baseAgency && document.documentId === baseDocument;
}

export default function StandardRegionalRelation({ document }: { document: StandardDocument }) {
  if (document.role !== 'common') {
    // 参考資料は仕様書の本体を探す人も着くので、同じ局の本体へ案内する
    const main = document.title.includes('参考資料') ? getStandardDocument(document.agencyId, 'common') : null;
    if (!main) return null;
    return (
      <aside data-standards-regional-relation="reference" className={boxClass}>
        <Link href={standardDocumentPath(main)} data-cta="nav" data-cta-label="standards-regional-relation" className={linkClass}>土木工事共通仕様書の本体</Link>は別の文書です。ここは参考資料です。
      </aside>
    );
  }
  const base = getStandardDocument(baseAgency, baseDocument);
  if (!base) return null;
  const isBase = isStandardBaseDocument(document);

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
        {baseLink}と本文が同じです。章は国交省版のページで読めます。
      </aside>
    );
  }
  // 一覧の前の説明は短く（check-standards-density の proseBeforeContent・60 字以下）。章ごとの違いは章の一覧の印で示す
  return (
    <aside data-standards-regional-relation="differ" className={boxClass}>
      {baseLink}と違う章だけを局の版で載せ、ほかは国交省版へ案内します。
    </aside>
  );
}
