import data from '@/config/study-goals.json';

/** 学習の段階。past2 は 1 つの資格トップに問題の入口が 2 つある資格（測量士と測量士補・行政書士） */
const STAGES = ['first', 'past', 'past2', 'written', 'review'] as const;
type StudyStage = 'first' | 'past' | 'written' | 'review';
export interface StudyGoal { readonly key: string; readonly stage: StudyStage; readonly label: string; readonly note: string; readonly href: string }

type Row = { label: string; note: string; href: string };
const GOALS = data.goals as Record<string, Partial<Record<(typeof STAGES)[number], Row>>>;

/** 資格トップの目的ごとの入口。資格に無い段階は返さない（無い理由は study-goals.json の na） */
export function studyGoals(category: string): StudyGoal[] {
  const rows = GOALS[category];
  if (!rows) return [];
  return STAGES.flatMap((key) => {
    const row = rows[key];
    return row ? [{ key, stage: key === 'past2' ? 'past' as const : key, ...row }] : [];
  });
}
