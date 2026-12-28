import Link from 'next/link';
import { StatusBadge } from '@/components/admin';
import { ListPage, type ListColumns, type ListRow } from '@/components/list-page';
import { ATTENTION } from '@/lib/list-view';
import { longformPlanHref } from '@/lib/content-plan-links';
import { channelLabel, examLabel, FLAG_ORDER, itemPublicationGroups, loadItemList, matchingItemPublications, workKindLabel, type ItemRow } from '@/lib/content-items';

export const dynamic = 'force-dynamic';

/**
 * /content/items — 作品と公開の一覧（read-only・content-registry.md「承認」）。
 * 絞り込みは searchParams だけ。行の組み立ては scripts/lib/media-review.mjs の listView。
 */

type Query = { e?: string; c?: string; s?: string; f?: string; m?: string; view?: string };

const flagTone = (f: string) => (f === '要復元' ? 'bad' : f === '承認待ち' ? 'info' : 'warn');
/** 印の画面の言葉（絞り込みの値は台帳の印のまま） */
const flagLabel = (f: string) => (f === '要復元' ? '素材が手元に無い' : f === '要同期' ? '公開後に変わった' : f);
/** 予約の見出し（itemPublicationGroups の label）→ 切り替え */
const BOOKING_VIEWS = [
  { id: 'booked', label: '予約済み', match: (l: string) => l === '予約済み' },
  { id: 'open', label: '未予約', match: (l: string) => l === '未予約' },
  { id: 'done', label: '公開済み', match: (l: string) => l.startsWith('公開済み') },
];

const COLUMNS: ListColumns = [
  { key: 'title', label: '題名', wrap: true },
  { key: 'exam', label: '資格' },
  { key: 'kind', label: '種類' },
  { key: 'booking', label: '予約・公開', wrap: true },
  { key: 'flags', label: '要対応' },
];

function href(now: Query, patch: Query): string {
  const merged = { ...now, ...patch };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/content/items?${s}` : '/content/items';
}

export default async function ItemsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;
  const e = one(sp.e);
  const c = one(sp.c);
  const s = one(sp.s);
  const f = one(sp.f);
  const m = one(sp.m);
  const now: Query = { e: e ?? undefined, c: c ?? undefined, s: s ?? undefined, f: f ?? undefined, m: m ?? undefined, view: one(sp.view) ?? undefined };

  const { rows: all } = loadItemList();
  const publications = (r: ItemRow, skip?: keyof Query): ItemRow['publications'] => matchingItemPublications(r, {
    channel: skip === 'c' ? undefined : c,
    status: skip === 's' ? undefined : s,
    month: skip === 'm' ? undefined : m,
  });
  const match = (r: ItemRow, skip?: keyof Query) =>
    (skip === 'e' || !e || r.exam === e) &&
    (((skip === 'c' || !c) && (skip === 's' || !s) && (skip === 'm' || !m)) || publications(r, skip).length > 0) &&
    (skip === 'f' || !f || r.flags.includes(f));
  const rows = all.filter((r) => match(r));

  const tally = (skip: keyof Query, keysOf: (r: ItemRow) => Iterable<string>) => {
    const m = new Map<string, number>();
    for (const r of all) if (match(r, skip)) for (const k of keysOf(r)) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  const publicationKeys = (r: ItemRow, param: 'c' | 's' | 'm') => new Set(publications(r, param)
    .map((p) => param === 'c' ? p.channel : param === 's' ? p.status : p.month ?? 'undated'));
  const monthLabel = (k: string) => (k === 'undated' ? '予定日未設定' : `${k.slice(0, 4)}年${Number(k.slice(5))}月`);
  const select = (label: string, param: 'e' | 'c' | 'm' | 'f', active: string | null, counts: Map<string, number>, name: (k: string) => string, sort: (a: string, b: string) => number) => ({
    label,
    options: [
      { label: 'すべて', href: href(now, { [param]: undefined }), active: !active },
      ...[...counts.entries()]
        .sort((a, b) => sort(a[0], b[0]))
        .map(([key, count]) => ({ label: name(key), count, href: href(now, { [param]: key }), active: active === key })),
    ],
  });
  const byName = (a: string, b: string) => a.localeCompare(b);
  const selects = [
    select('資格', 'e', e, tally('e', (r) => [r.exam]), examLabel, byName),
    select('公開予定月', 'm', m, tally('m', (r) => publicationKeys(r, 'm')), monthLabel,
      (a, b) => (a === 'undated' ? 1 : b === 'undated' ? -1 : b.localeCompare(a))),
    select('チャネル', 'c', c, tally('c', (r) => publicationKeys(r, 'c')), channelLabel, byName),
    select('要対応の内訳', 'f', f, tally('f', (r) => r.flags), flagLabel,
      (a, b) => (FLAG_ORDER as readonly string[]).indexOf(a) - (FLAG_ORDER as readonly string[]).indexOf(b)),
  ];

  const dataRows: ListRow[] = rows.map((r) => {
    const groups = itemPublicationGroups(publications(r));
    return {
      id: `${r.exam}/${r.id}`,
      views: [
        ...(r.flags.length ? [ATTENTION] : []),
        ...BOOKING_VIEWS.filter((v) => groups.some((g) => v.match(g.label))).map((v) => v.id),
      ],
      values: {
        title: r.title,
        exam: examLabel(r.exam),
        kind: workKindLabel(r.kind, r.format),
        booking: groups.map((g) => `${channelLabel(g.channel, g.format)} ${g.label} ${g.count}件 ${g.dateLabel}`).join(' '),
        flags: r.flags.length,
      },
      cells: {
        title: (
          <span className="flex items-center gap-3">
            {r.coverSrc ? <img src={r.coverSrc} alt="" width={64} loading="lazy" className="hidden w-16 shrink-0 border sm:block" /> : null}
            <Link href={r.href}>{r.title}</Link>
          </span>
        ),
        booking: groups.length ? (
          <div className="space-y-2">
            {groups.map((g) => (
              <div key={g.key}>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-xs text-muted-foreground">{channelLabel(g.channel, g.format)}</span>
                  <StatusBadge tone={g.tone}>{g.label}{g.count > 1 ? ` ${g.count}件` : ''}</StatusBadge>
                </div>
                <div className="text-xs text-muted-foreground">{g.dateLabel}</div>
              </div>
            ))}
          </div>
        ) : '公開予定なし',
        flags: r.flags.length ? (
          <span className="flex flex-wrap gap-1">
            {r.flags.map((x) => <StatusBadge key={x} tone={flagTone(x)}>{flagLabel(x)}</StatusBadge>)}
          </span>
        ) : '—',
      },
    };
  });

  return (
    <ListPage
      title="作品と公開"
      links={[{ label: '通常動画の制作・公開管理', href: longformPlanHref({ e: e ?? undefined, m: m && m !== 'undated' ? m : undefined }) }]}
      href={(v) => href(now, { view: v })}
      view={now.view}
      selects={selects}
      model={{
        columns: COLUMNS,
        rows: dataRows,
        views: BOOKING_VIEWS.map(({ id, label }) => ({ id, label })),
        attention: { checked: `${rows.length} 作品の素材と承認を確認`, problems: [] },
        search: '題名・資格で絞り込む',
      }}
    />
  );
}
