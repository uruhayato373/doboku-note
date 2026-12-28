import { DataTable, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import { Stack } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { findRepoRoot } from '@/lib/repo-root';
import { queryDataset } from '../../../../../../scripts/lib/dataset-query.mjs';

const LIMIT = 50;
const ROW_COLUMNS: UpTo5<DataTableColumn> = [{ key: 'row', label: '行', wrap: true, sortable: false }];
const compact = (row: unknown) => {
  const s = JSON.stringify(row);
  return s.length > 240 ? `${s.slice(0, 240)}…` : s;
};

/**
 * データセットの行を「欄=値」で絞る（DN-0585）。CLI の npm run data -- query と同じ関数（scripts/lib/dataset-query.mjs）を呼ぶ。
 * 行は配列の要素か対応表の各項目（_key がキー）。最新のファイルだけを見る。
 */
export function DatasetQuery({ id, area, domain, q }: { id: string; area: string; domain: string; q?: string }) {
  let result: { files: string[]; rowsPath: string | null; total: number; rows: unknown[] } | null = null;
  let error: string | null = null;
  try {
    result = queryDataset(findRepoRoot(), id, { where: q ? [q] : [], limit: LIMIT });
  } catch (e) {
    error = (e as Error).message;
  }
  const rows: DataTableRow[] = (result?.rows ?? []).map((row, i) => {
    const text = compact(row);
    return { id: String(i), values: { row: text }, cells: { row: <code className="break-all text-xs">{text}</code> } };
  });
  return (
    <Stack>
      <form className="flex max-w-md items-center gap-2">
        <input type="hidden" name="k" value={area} />
        <input type="hidden" name="d" value={domain} />
        <input type="hidden" name="f" value={id} />
        <input type="hidden" name="t" value="rows" />
        <Input name="q" type="search" defaultValue={q ?? ''} placeholder="欄=値" aria-label="絞り込みの条件" />
        <Button type="submit" variant="outline" size="sm">絞る</Button>
      </form>
      {error ? (
        <p className="m-0 text-sm text-muted-foreground">{error}</p>
      ) : (
        <DataTable columns={ROW_COLUMNS} rows={rows} pageSize={LIMIT} emptyText="該当なし" />
      )}
      {result && <p className="m-0 text-xs text-muted-foreground">{result.total} 行{result.total > result.rows.length ? `のうち先頭 ${result.rows.length} 行` : ''}</p>}
    </Stack>
  );
}
