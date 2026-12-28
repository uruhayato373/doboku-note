// 管理画面の共通部品（shadcn/ui の部品を管理画面の形に束ねたもの）。ページはここと components/ui/* から組み立てる。
// 使い分け: 行の詳細（根拠・説明・メモ・ID）は表に入れず DetailSheet（名前を押すと右から開く）へ／表は DataTable（shadcn の Data Table・並べ替え／絞り込み／ページ送り。1 件の属性の「項目名→値」は KeyValueTable。行ごとに形が違う表だけ TableFrame を直に置く）／区画が並ぶ画面は PanelCard／数字の並びは StatRow（4 つまで）／画面の移動は ScreenTabs（下線のタブ）・画面の中の絞り込みは FilterBar（丸い札）と FilterSelect（選択肢が多いとき）／状態は StatusBadge。
// 商品・記事などを並べる画面の全体は components/list-page.tsx の ListPage（「一覧」の型）で作る。
export { EmptyRow, numCol, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from './table-frame';
export { DataTable, type DataTableColumn, type DataTableRow, type DataTableValue, type UpTo5 } from './data-table';
export { toDataTable, type DataTableCol } from './data-table-cols';
export { FilterBar, FilterChip } from './filter-chips';
export { KeyValueTable } from './key-value-table';
export { PanelCard } from './panel-card';
export { StatRow } from './stat-row';
export { ScreenTabs, type ScreenLink, type ScreenTab } from './screen-tabs';
export { FilterSelect, type FilterOption } from './filter-select';
export { StatCard } from './stat-card';
export { StatusBadge, type Tone } from './status-badge';
export { DetailList, DetailSheet, DetailText } from './detail-sheet';
