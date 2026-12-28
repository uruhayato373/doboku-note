import { FilterSelect } from '@/components/admin';

/** 月の選択。選ぶと basePath?month=YYYY-MM へ移動する。max は選べる最新月（そこから 24 か月分を並べる）。 */
export default function MonthPicker({ month, max, basePath }: { month: string; max: string; basePath: string }) {
  const [y, m] = max.split('-').map(Number) as [number, number];
  const months = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
  if (!months.includes(month)) months.push(month);
  return (
    <FilterSelect
      label="月"
      options={months.map((v) => ({ label: `${v.slice(0, 4)}年${Number(v.slice(5))}月`, href: `${basePath}?month=${v}`, active: v === month }))}
    />
  );
}
