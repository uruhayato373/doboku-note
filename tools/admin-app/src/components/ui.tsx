import { FilterSelect, StatusBadge, type Tone } from '@/components/admin';
import type { SnapshotFile } from '@/lib/snapshots';
import { ageInDays } from '@/lib/snapshots';
import { num } from '@/lib/format';

/** ページ見出し。 */
export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="page-head">
      <div className="page-head-copy">
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
      </div>
    </div>
  );
}

/** スナップショットの鮮度バッジ（CI 週次: 8 日超で遅延=赤、なし=neutral）。 */
export function Freshness({ snapshot }: { snapshot: SnapshotFile | null }) {
  if (!snapshot) return <StatusBadge tone="info">スナップショットなし</StatusBadge>;
  const age = ageInDays(snapshot);
  const tone: Tone = age === null ? 'info' : age > 8 ? 'bad' : age > 1 ? 'warn' : 'good';
  const label =
    age === null ? snapshot.stamp : age <= 0 ? '本日' : `${age}日前`;
  return (
    <StatusBadge tone={tone} title={snapshot.file}>
      {label}
    </StatusBadge>
  );
}

/**
 * スナップショット履歴ピッカー（?snapshot= を切り替える FilterSelect）。
 * 同じ日の取得は最新の1件にまとめる（同じ日付が並ぶと見分けられない）。ファイル名は出さない。
 */
export function SnapshotPicker({
  basePath,
  files,
  current,
  keep,
}: {
  basePath: string;
  files: SnapshotFile[];
  current: string;
  /** 履歴を選んでも保つクエリ（タブなど） */
  keep?: Record<string, string>;
}) {
  const byDay = files.filter((f, i) => files.findIndex((g) => g.stamp.slice(0, 10) === f.stamp.slice(0, 10)) === i);
  if (byDay.length <= 1) return null;
  return (
    <FilterSelect
      label="取得日"
      options={byDay.slice(0, 12).map((f) => ({
        label: f.stamp.slice(0, 10),
        href: `${basePath}?${new URLSearchParams({ ...keep, snapshot: f.file })}`,
        active: f.file === current,
      }))}
    />
  );
}

/** 数値整形ヘルパ。 */
export const fmt = {
  int: (n: number) => num(Math.round(n)),
  pct: (r: number) => (r * 100).toFixed(1) + '%',
  dec: (n: number, d = 1) => n.toFixed(d),
  dur: (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}分${s.toString().padStart(2, '0')}秒`;
  },
};
