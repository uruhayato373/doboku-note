import type { ReactNode } from 'react';
import { Grid } from '@/components/layout';
import { StatCard } from './stat-card';

type Stat = { label: string; value: ReactNode; sub?: ReactNode };

/** 判断に使う数字の並び。1 画面に 4 つまで（5 つ以上は型検査で止まる）。残りは表か詳細へ */
export function StatRow({ items }: { items: [Stat] | [Stat, Stat] | [Stat, Stat, Stat] | [Stat, Stat, Stat, Stat] }) {
  return (
    <Grid min="sm">
      {items.map((s) => (
        <StatCard key={s.label} {...s} />
      ))}
    </Grid>
  );
}
