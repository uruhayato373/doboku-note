'use client';

import { useRouter } from 'next/navigation';

/** 月の選択（input type=month）。選ぶと basePath?month=YYYY-MM へ移動する。max は選べる最新月。 */
export default function MonthPicker({ month, max, basePath }: { month: string; max: string; basePath: string }) {
  const router = useRouter();
  return (
    <input
      type="month"
      aria-label="月を選択"
      value={month}
      max={max}
      onChange={(e) => {
        if (e.target.value) router.push(`${basePath}?month=${e.target.value}`);
      }}
      className="h-8 rounded-md border border-input bg-background px-2 text-sm"
    />
  );
}
