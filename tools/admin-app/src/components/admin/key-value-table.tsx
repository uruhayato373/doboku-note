import type { ReactNode } from 'react';
import { TableBody, TableCell, TableFrame, TableHead, TableRow } from './table-frame';

/**
 * 「項目名 → 値」を縦に並べる表（1 件の対象の属性。見出し行は無い）。行の並ぶ一覧は DataTable を使う。
 * 項目名は行の見出し（th scope="row"）。長い値（URL・コマンド・digest）は折り返し、狭い画面で表を押し広げない。
 */
export function KeyValueTable({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <TableFrame>
      <TableBody>
        {items.map(({ label, value }) => (
          <TableRow key={label}>
            <TableHead scope="row" className="w-40 align-top font-normal text-muted-foreground max-sm:w-24 max-sm:whitespace-normal">
              {label}
            </TableHead>
            <TableCell className="whitespace-normal [overflow-wrap:anywhere]">{value}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </TableFrame>
  );
}
