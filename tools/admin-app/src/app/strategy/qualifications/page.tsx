import { DetailList, DetailSheet, DetailText, StatusBadge, type Tone } from '@/components/admin';
import { ListView, Notice, type ListColumns, type ListRow } from '@/components/list-page';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import SectionTabs from '@/components/SectionTabs';
import UpcomingEvents from '@/components/UpcomingEvents';
import { loadQualificationsView, type QualificationView } from '@/lib/qualifications';
import { monthDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PORTFOLIO_LABEL: Record<string, string> = { active: '展開中', candidate: '候補', declined: '見送り' };
const PORTFOLIO_TONE: Record<string, Tone> = { active: 'good', candidate: 'neutral', declined: 'info' };

/**
 * /strategy/qualifications — 資格一覧（人が見る画面）。展開中を先に出し、候補・見送りは切り替えの後ろ。
 *
 * 正本は config/qualification-registry.json（一覧と展開状態）・exam-calendar.json（日程）・
 * exam-stats.json（受験者数）。出典・照合記録・未確認の理由は正本と `npm run exam-ssot-status`
 * （月次レビュー）が持つので、この画面には出さない。正本の不整合があるときだけ警告を出す。
 * 表は次の試験日と合格発表だけ。区分（一次・二次など）ごとの内訳と合格率は名前を押して開く。
 */
const COLUMNS: ListColumns = [
  { key: 'label', label: '資格', wrap: true },
  { key: 'portfolio', label: '状態' },
  { key: 'exam', label: '次の試験日', sortable: false },
  { key: 'result', label: '次の合格発表', sortable: false },
  { key: 'examinees', label: '受験者数', num: true },
];

export default async function QualificationsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const data = loadQualificationsView();

  return (
    <>
      <PageHead title="資格一覧" />
      <SectionTabs set="market" current="/strategy/qualifications" />
      <Stack>
        {data.errors.length > 0 && (
          <Notice tone="bad" label="確認できない">正本の不整合が {data.errors.length} 件あります</Notice>
        )}
        <ListView
          href={(v) => `/strategy/qualifications?view=${v}`}
          view={view}
          model={{
            columns: COLUMNS,
            rows: data.rows.map(toRow),
            views: Object.entries(PORTFOLIO_LABEL).map(([id, label]) => ({ id, label })),
            search: '資格名で絞り込む',
          }}
        />
        <UpcomingEvents domain="exam" />
      </Stack>
    </>
  );
}

type Line = QualificationView['lines'][number];
const examText = (l: Line) => (l.exam ? monthDay(l.exam.date) : (l.examWindow ?? '—'));
const resultText = (l: Line) => (l.result ? (l.result.date ? monthDay(l.result.date) : (l.result.window ?? '—')) : '—');

/** 区分のうち次に来る日付。日付がまだ無ければ期間の文言、すべて過ぎていれば「—」 */
function next(lines: Line[], pick: (l: Line) => { date?: string | null; past?: boolean } | null | undefined, text: (l: Line) => string) {
  const coming = lines
    .filter((l) => pick(l) && !pick(l)!.past)
    .sort((a, b) => (pick(a)!.date ?? '9999').localeCompare(pick(b)!.date ?? '9999'))[0] ?? lines.find((l) => !pick(l));
  if (!coming) return '—';
  const value = text(coming);
  return value === '—' || !coming.stage ? value : `${coming.stage} ${value}`;
}

function toRow(r: QualificationView): ListRow {
  const exam = next(r.lines, (l) => l.exam, examText);
  const result = next(r.lines, (l) => l.result, resultText);
  return {
    id: r.id,
    views: [r.portfolio],
    values: { label: r.label, portfolio: PORTFOLIO_LABEL[r.portfolio] ?? r.portfolio, exam, result, examinees: r.examineesMax },
    cells: {
      label: (
        <DetailSheet trigger={r.label} title={r.label}>
          {r.lines.map((l) => (
            <section key={l.stage}>
              {l.stage && <h3 className="mb-1 text-sm font-semibold">{l.stage}</h3>}
              <DetailList
                items={[
                  { label: '試験日', value: examText(l) },
                  { label: '合格発表', value: resultText(l) },
                  { label: '受験者数', value: l.examinees },
                  { label: '合格率', value: l.rate },
                ]}
              />
            </section>
          ))}
          <DetailText title="状態の補足" items={[r.portfolioNote]} />
        </DetailSheet>
      ),
      portfolio: <StatusBadge tone={PORTFOLIO_TONE[r.portfolio] ?? 'info'}>{PORTFOLIO_LABEL[r.portfolio] ?? r.portfolio}</StatusBadge>,
    },
  };
}
