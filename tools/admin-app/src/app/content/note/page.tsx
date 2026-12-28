import { DetailList, DetailSheet, ScreenTabs, StatusBadge } from '@/components/admin';
import { ListView, type ListColumns, type ListRow } from '@/components/list-page';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import FunnelPanel from './FunnelPanel';
import {
  magazineLabelIndex,
  noteArticles,
  noteRepoRelPath,
  type NoteArticle,
} from '@/lib/content';
import { ATTENTION } from '@/lib/list-view';
import { noteSyncPlanFromIndex, type SyncItem, type SyncPart } from '@/lib/note-sync';

export const dynamic = 'force-dynamic';

/**
 * note 記事一覧（読み取り専用）。最初は要対応（反映が止まっている・テーマが未分類）だけを出し、
 * 記事区分・テーマ・価格・マガジンは表の上の選択で絞る。
 *
 * マガジンの絞り込みは `noteMagazine`（商品への所属ラベル）だけを使う。`noteSeries`（編集上の系列）とは
 * 集計単位が違うので畳み込まない（DN-0125）。
 */

type Query = { e?: string; t?: string; p?: string; s?: string; m?: string };

/**
 * 「マガジン未設定」を表す facet キー。ラベルは frontmatter の生値なので衝突しない接頭辞を使う。
 * どの商品にも属さない記事を洗い出すのが用途（827 本中 129 本ある）。
 */
const NO_MAGAZINE = '__none';

/**
 * テーマの絞り込み（DN-0437）。以前は content/note 直下のフォルダ名を「資格」として出していたため、
 * 資格のフォルダに置いた転職・キャリアの記事が資格の件数に混ざっていた。テーマは
 * scripts/lib/content-theme.mjs（config/content-themes.json）が決める。未分類は赤で出す。
 */
const NO_THEME = '__none';

const PART_LABEL: Record<SyncPart, string> = { body: '本文', cover: 'カバー', tags: 'タグ', title: '題名' };

/** 導線マーカー（原稿の `<!-- cta:<id> -->`）のうち、表で見せるもの。それ以外は数だけ出す。 */
const CTA_LABEL: Record<string, string> = { 'coconala-custom': 'ココナラ', 'pack-top': 'パック' };

const PRICING: { key: string; label: string }[] = [
  { key: 'paid', label: '有料' },
  { key: 'free', label: '無料' },
  { key: 'membership', label: 'メンバーシップ' },
];

const CONTENT_TYPES: { key: string; label: string }[] = [
  { key: 'product', label: '商品' },
  { key: 'index', label: 'もくじ' },
  { key: 'learning', label: '学習記事' },
  { key: 'career', label: 'キャリア' },
  { key: 'editorial', label: '一般・雑談' },
];

const COLUMNS: ListColumns = [
  { key: 'title', label: 'タイトル', wrap: true },
  { key: 'theme', label: 'テーマ' },
  { key: 'pricing', label: '価格' },
  { key: 'published', label: '公開' },
  { key: 'sync', label: '同期' },
];

function href(q: Query, patch: Partial<Query>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...q, ...patch })) if (value) params.set(key, value);
  const search = params.toString();
  return search ? '/content/note?' + search : '/content/note';
}

function countBy(items: NoteArticle[], pick: (item: NoteArticle) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = pick(item);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

const TABS = [
  { id: 'articles', label: '記事', href: '/content/note' },
  { id: 'funnel', label: '導線', href: '/content/note?view=funnel' },
];
const LINKS = [{ label: '反映の状況', href: '/content/note-sync' }];

export default async function ContentNotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const funnel = sp.view === 'funnel';
  return (
    <>
      <PageHead title="note 記事" />
      <Stack>
        <ScreenTabs tabs={TABS.map((t) => ({ label: t.label, href: t.href, active: (t.id === 'funnel') === funnel }))} links={LINKS} />
        {funnel ? <FunnelPanel /> : <Articles sp={sp} />}
      </Stack>
    </>
  );
}

function Articles({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;
  const exam = one(sp.e);
  const contentType = one(sp.t);
  const pricing = one(sp.p);
  const state = one(sp.s);
  const magazine = one(sp.m);
  const now: Query = {
    e: exam ?? undefined,
    t: contentType ?? undefined,
    p: pricing ?? undefined,
    s: state ?? undefined,
    m: magazine ?? undefined,
  };

  const all = noteArticles();
  const plan = noteSyncPlanFromIndex();
  const syncByPath = new Map<string, SyncItem>(plan.items.map((s) => [s.path, s]));
  const syncOf = (i: NoteArticle) => syncByPath.get(noteRepoRelPath(i.rel)) ?? null;
  const syncedPaths = new Set(plan.syncedPaths);

  const matchExam = (i: NoteArticle) => !exam || (exam === NO_THEME ? !i.theme : i.theme === exam);
  const matchContentType = (i: NoteArticle) => !contentType || i.contentType === contentType;
  const matchPricing = (i: NoteArticle) => !pricing || i.pricing === pricing;
  const matchMagazine = (i: NoteArticle) =>
    !magazine ? true : magazine === NO_MAGAZINE ? !i.magazine : i.magazine === magazine;

  const items = all.filter((i) => matchExam(i) && matchContentType(i) && matchPricing(i) && matchMagazine(i));

  // 選択肢の件数は「自分以外の絞り込みを適用した後」で数える。全体数を出すと、0 件のはずの選択肢が大きい数字で並ぶ
  const select = (label: string, param: keyof Query, active: string | null, options: { key: string; label: string; count: number }[]) => ({
    label,
    options: [
      { label: 'すべて', href: href(now, { [param]: undefined }), active: !active },
      ...options
        .filter((o) => o.count > 0 || o.key === active)
        .map((o) => ({ label: o.label, count: o.count, href: href(now, { [param]: o.key }), active: active === o.key })),
    ],
  });
  const examCounts = countBy(all.filter((i) => matchContentType(i) && matchPricing(i) && matchMagazine(i)), (i) => i.theme ?? NO_THEME);
  const typeCounts = countBy(all.filter((i) => matchExam(i) && matchPricing(i) && matchMagazine(i)), (i) => i.contentType);
  const pricingCounts = countBy(all.filter((i) => matchExam(i) && matchContentType(i) && matchMagazine(i)), (i) => i.pricing);
  const magazineCounts = countBy(all.filter((i) => matchExam(i) && matchContentType(i) && matchPricing(i)), (i) => i.magazine ?? NO_MAGAZINE);
  const themeLabels = new Map(all.map((i) => [i.theme ?? NO_THEME, i.theme ? i.themeLabel : '未分類']));
  // ラベルは `BK-01` のような社内コードもあるので、note-magazines.ts の shortTitle へ解決して出す。
  const magIndex = magazineLabelIndex();
  const byCount = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const selects = [
    select('テーマ', 'e', exam, byCount(examCounts).map(([key, count]) => ({ key, label: themeLabels.get(key) ?? key, count }))),
    select('記事区分', 't', contentType, CONTENT_TYPES.map((type) => ({ ...type, count: typeCounts.get(type.key) ?? 0 }))),
    select('価格', 'p', pricing, PRICING.map((p) => ({ ...p, count: pricingCounts.get(p.key) ?? 0 }))),
    select('マガジン', 'm', magazine, byCount(magazineCounts).map(([key, count]) => ({ key, count, label: key === NO_MAGAZINE ? 'マガジンなし' : magIndex.get(key)?.title ?? key }))),
  ];

  const rows: ListRow[] = items.map((i) => {
    const sync = syncOf(i);
    const blocked = plan.ok && sync?.status === 'blocked';
    const blockerLabel = sync?.blocker ? plan.blockers[sync.blocker]?.label ?? sync.blocker : null;
    const typeLabel = CONTENT_TYPES.find((type) => type.key === i.contentType)?.label ?? i.contentType;
    const pricingLabel = i.pricing === 'paid' ? '有料' : i.pricing === 'free' ? '無料' : i.pricing === 'membership' ? '会員' : '—';
    const ctaLabels = i.ctas.filter((c) => CTA_LABEL[c]).map((c) => CTA_LABEL[c]);
    const isSynced = syncedPaths.has(noteRepoRelPath(i.rel));
    const syncLabel = !plan.ok ? null
      : blocked ? '止まっている'
        : sync?.status === 'ready' ? sync.parts.map((p) => PART_LABEL[p]).join('・')
          : i.published && isSynced ? '反映済み' : null;
    return {
      id: i.rel,
      views: [
        ...(blocked || !i.theme ? [ATTENTION] : []),
        i.published ? 'published' : 'unpublished',
        ...(plan.ok && sync?.status === 'ready' ? ['ready'] : []),
        ...(blocked ? ['blocked'] : []),
      ],
      values: {
        title: i.title,
        theme: i.theme ? i.themeLabel : '未分類',
        pricing: pricingLabel,
        published: i.published ? '公開' : '未公開',
        sync: syncLabel,
      },
      cells: {
        title: (
          <DetailSheet trigger={i.title} title={i.title} description={i.rel}>
            <DetailList
              items={[
                { label: '記事区分', value: typeLabel },
                { label: 'マガジン', value: i.magazine },
                { label: '導線', value: ctaLabels.join('・') },
                { label: '止まっている理由', value: blocked ? blockerLabel : null },
                { label: 'note', value: i.noteUrl ? <a href={i.noteUrl} target="_blank" rel="noopener noreferrer">公開記事を開く</a> : null },
              ]}
            />
          </DetailSheet>
        ),
        theme: i.theme ? <span className="text-muted-foreground">{i.themeLabel}</span> : <StatusBadge tone="bad">未分類</StatusBadge>,
        pricing: <StatusBadge tone={i.pricing === 'paid' ? 'info' : i.pricing === 'free' ? 'good' : 'neutral'}>{pricingLabel}</StatusBadge>,
        published: <StatusBadge tone={i.published ? 'good' : 'warn'}>{i.published ? '公開' : '未公開'}</StatusBadge>,
        sync: syncLabel ? (
          <StatusBadge tone={blocked ? 'bad' : sync?.status === 'ready' ? 'warn' : 'good'}>{syncLabel}</StatusBadge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
      },
    };
  });

  return (
    <ListView
      href={(v) => href(now, { s: v })}
      view={state ?? undefined}
      selects={selects}
      model={{
        columns: COLUMNS,
        rows,
        views: [
          { id: 'published', label: '公開' },
          { id: 'unpublished', label: '未公開' },
          { id: 'ready', label: '反映待ち' },
          ...(state === 'blocked' ? [{ id: 'blocked', label: '止まっている' }] : []),
        ],
        attention: { checked: `${items.length} 本の反映とテーマを確認`, problems: plan.ok ? [] : ['note への反映の状況を読めない'] },
        search: 'タイトル・テーマで絞り込む',
      }}
    />
  );
}
