'use client';

import { useRouter } from 'next/navigation';

export type FilterOption = { label: string; href: string; active: boolean; count?: number };

/** 選択肢の多い絞り込み（資格・月など）。URL で切り替える。選択肢が 6 つ以下なら FilterChip を並べる */
export function FilterSelect({ label, options }: { label: string; options: FilterOption[] }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <select
        className="h-7 max-w-56 rounded-md border bg-background px-2 text-xs text-foreground"
        value={options.find((o) => o.active)?.href ?? ''}
        onChange={(e) => router.push(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.href} value={o.href}>
            {o.label}
            {o.count === undefined ? '' : `（${o.count}）`}
          </option>
        ))}
      </select>
    </label>
  );
}
