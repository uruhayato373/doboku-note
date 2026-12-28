import Link from 'next/link';
import { DetailList, DetailSheet, StatusBadge, type Tone } from '@/components/admin';
import type { ListColumns, ListModel, ListRow } from '@/components/list-page';
import { loadKindleView, type KindleBookView } from '@/lib/kindle';
import { ATTENTION } from '@/lib/list-view';
import { yen } from '@/lib/format';

/** status → StatusBadge の tone。判定していない状態を緑にしない。 */
function statusTone(status: string): Tone {
  if (status === 'live') return 'good';
  if (status === 'in_review') return 'warn';
  if (status === 'ready') return 'neutral';
  if (status === 'rejected') return 'bad';
  if (status === 'unpublished') return 'neutral';
  return 'info';
}

/** 予定の 1 行（例: 2027-05-01 出版 ¥1,650） */
function planText(p: KindleBookView['plans'][number]): string {
  return `${p.done ? '済み ' : ''}${p.date} ${p.actionLabel}${p.price ? ` ${yen(p.price)}` : ''}${p.note ? `（${p.note}）` : ''}`;
}

function contentsList(b: KindleBookView) {
  if (!b.contents) return <span className="text-muted-foreground">spec なし（ビルダーの theme で作る本）</span>;
  if (!b.contents.length) return <span className="text-muted-foreground">0 本</span>;
  const total = b.contents.reduce((s, c) => s + c.chars, 0);
  return (
    <div className="text-xs">
      <p>{b.contents.length} 本・{total.toLocaleString('ja-JP')} 字</p>
      <ol className="list-decimal pl-5">
        {b.contents.map((c) => (
          <li key={c.path} className={c.missing ? 'project-warning-text' : undefined}>
            {c.heading}（{c.missing ? 'ファイルが無い' : `${c.chars.toLocaleString('ja-JP')} 字`}）<br />
            <span className="text-muted-foreground">{c.path}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function freshnessLabel(f: KindleBookView['freshness']): string {
  if (f === 'fresh') return '出品した版のまま';
  if (f === 'stale') return '出品後に元の原稿が変わった';
  return '判定できない';
}

function fmtBytes(n: number): string {
  if (n <= 0) return '0 KB';
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

const COLUMNS: ListColumns = [
  { key: 'book', label: '書籍', wrap: true },
  { key: 'price', label: '価格', num: true },
  { key: 'status', label: '状態' },
  { key: 'plan', label: '次の予定' },
  { key: 'royalty', label: '受取の累計', num: true },
];

/** 人が動く必要のある理由。無ければ null */
function issueOf(b: KindleBookView): string | null {
  if (b.status === 'rejected') return '差し戻し';
  return b.nextPlan?.overdue ? '予定日を過ぎた' : null;
}

function bookRow(b: KindleBookView): ListRow {
  const issue = issueOf(b);
  const title = b.title || b.id;
  return {
    id: b.id,
    views: [b.status, ...(issue ? [ATTENTION] : []), ...(b.status === 'live' && b.freshness === 'stale' ? ['stale'] : [])],
    values: {
      book: `${title} ${b.id} ${b.asin ?? ''}`,
      price: b.priceJpy ?? null,
      status: issue ?? b.statusLabel,
      plan: b.nextPlan ? `${b.nextPlan.date} ${b.nextPlan.actionLabel}` : null,
      royalty: b.royaltyMonths.length ? b.royaltyTotal : null,
    },
    cells: {
      book: (
        <DetailSheet trigger={title} title={title} description={b.id}>
          <DetailList
            items={[
              // eslint-disable-next-line @next/next/no-img-element
              { label: '表紙', value: b.coverUrl ? <img src={b.coverUrl} alt="" width={120} loading="lazy" /> : null },
              { label: 'シリーズ', value: b.seriesName ? `${b.seriesName}${b.seriesVolume != null ? `（第${b.seriesVolume}巻）` : ''}` : null },
              { label: '状態', value: `${b.statusLabel}（${b.status}）` },
              { label: '価格・受取率', value: `${yen(b.priceJpy)}${b.royaltyRate != null ? `・${Math.round(b.royaltyRate * 100)}%` : ''}` },
              { label: '予定', value: b.plans.length ? <ul className="text-xs">{b.plans.map((p, i) => <li key={i}>{planText(p)}</li>)}</ul> : null },
              { label: '置き換え（この本が引き継ぐ旧本）', value: b.supersedes.length ? b.supersedes.join(', ') : null },
              { label: '置き換え（この本を引き継ぐ巻）', value: b.supersededBy.length ? b.supersededBy.join(', ') : null },
              { label: '収録記事', value: contentsList(b) },
              {
                label: '月ごとの受取',
                value: b.royaltyMonths.length ? (
                  <ul className="text-xs">
                    {b.royaltyMonths.map((m) => <li key={m.month}>{m.month}: {yen(m.royalty)}（電子書籍 {yen(m.ebook)}・KENP {yen(m.kenp)}）{m.estimated ? '・推計' : ''}</li>)}
                    <li>累計 {yen(b.royaltyTotal)}</li>
                  </ul>
                ) : null,
              },
              { label: '版', value: b.version },
              { label: '版の履歴', value: b.versionHistory.length ? <ul className="text-xs">{b.versionHistory.map((v, i) => <li key={i}>{v.date} v{v.version}: {v.change}</li>)}</ul> : null },
              { label: '価格の履歴', value: b.priceHistory.length ? <ul className="text-xs">{b.priceHistory.map((v, i) => <li key={i}>{Object.entries(v).map(([k, x]) => `${k}=${String(x)}`).join('・')}</li>)}</ul> : null },
              { label: 'ASIN', value: b.amazonUrl ? <a href={b.amazonUrl} target="_blank" rel="noreferrer">{b.asin}</a> : (b.asin ?? b.draftAsin) },
              { label: 'EPUB', value: b.epubExists ? fmtBytes(b.epubBytes) : null },
              { label: '提出日', value: b.submittedDate },
              { label: '公開日', value: b.publishedDate },
              { label: '原稿', value: freshnessLabel(b.freshness) },
              { label: 'プレビュー', value: <Link href={`/content/kindle/${encodeURIComponent(b.id)}`}>開く</Link> },
            ]}
          />
        </DetailSheet>
      ),
      price: yen(b.priceJpy),
      status: <StatusBadge tone={issue ? 'bad' : statusTone(b.status)}>{issue ?? b.statusLabel}</StatusBadge>,
      royalty: b.royaltyMonths.length ? yen(b.royaltyTotal) : '—',
    },
  };
}

/** 販売状態の Kindle。予定は正本の catalog.plans[] を出すだけで、KDP への操作はしない */
export async function kindleList(): Promise<ListModel> {
  const { books, freshnessState, royalties } = await loadKindleView();
  const live = books.filter((b) => b.status === 'live');
  const unknown = live.filter((b) => b.freshness === 'unknown').length;
  const missing = (royalties?.perBook ?? []).filter((b) => !b.inCatalog);
  return {
    columns: COLUMNS,
    rows: books.map(bookRow),
    views: [
      { id: 'in_review', label: '審査中' },
      { id: 'live', label: '販売中' },
      { id: 'stale', label: '差し替え候補', note: `出品した後に元の原稿が変わった本。ほかに判定できない本が ${unknown} 冊ある` },
      { id: 'ready', label: '出品できる' },
      { id: 'draft', label: '制作中' },
      { id: 'unpublished', label: '販売停止' },
    ],
    attention: {
      checked: `${books.length} 冊の予定日の遅れと差し戻しを確認`,
      problems: [
        ...(freshnessState === 'pending' ? ['差し替え候補を計算中（30 秒ほど）。後で開き直す'] : freshnessState === 'failed' ? ['差し替え候補を判定できなかった'] : []),
        ...(missing.length ? [`売れているのに台帳に無い本: ${missing.map((b) => b.title).join('、')}`] : []),
      ],
    },
    search: '書籍名・ASIN で絞り込む',
  };
}
