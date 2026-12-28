import { redirect } from 'next/navigation';
import { VideoAnnualPlan } from '@/components/video-annual-plan';
import { PageHead } from '@/components/ui';
import { findRepoRoot } from '@/lib/repo-root';
import { loadLongformPlan } from '../../../../../../../scripts/lib/youtube-longform-plan.mjs';
import { loadRoadmap, monthsOf, examTimeline } from '../../../../../../../scripts/lib/annual-roadmap.mjs';
import { readDataset } from '../../../../../../../scripts/lib/dataset-io.mjs';

export const dynamic = 'force-dynamic';

/** 通常動画の制作・予約管理。年間ロードマップの期間・試験日程を参照する。 */
export default async function LongformPage({ searchParams }: { searchParams: Promise<{ m?: string; e?: string; library?: string; s?: string; tab?: string }> }) {
  const sp = await searchParams;
  if (sp.tab === 'slots') redirect('/plan/roadmap?tab=channels');
  const root = findRepoRoot();
  const cfg = loadRoadmap(root);
  const months = monthsOf(cfg.period) as string[];
  const month = months.includes(sp.m ?? '') ? sp.m : undefined;
  let board: ReturnType<typeof loadLongformPlan> | null = null;
  let error: string | null = null;
  try { board = loadLongformPlan(root); } catch (e) { error = (e as Error).message; }
  const calendar = readDataset(root, 'config.exam-calendar');
  const videoExams = new Set(board?.rows.map((r) => r.exam) ?? []);
  const exams = examTimeline(calendar, [...videoExams], cfg.period, cfg.buyWindowWeeks);
  const periods = Object.entries(calendar.exams as Record<string, { periods?: Record<string, { label: string; window: string }> }>)
    .filter(([id]) => videoExams.has(id))
    .flatMap(([exam, q]) => Object.values(q.periods ?? {}).map((p) => ({ exam, ...p })));

  return <>
    <PageHead title="通常動画の制作・公開管理" />
    {board ? <VideoAnnualPlan board={board} months={months} exams={exams} periods={periods} month={month} exam={sp.e} library={sp.library === '1'} view={sp.s} tab={sp.tab} />
      : <p className="text-sm">動画の計画を読めない: {error}</p>}
  </>;
}
