export type ShareField =
  | { type: 'enum'; values: readonly string[] }
  | { type: 'number'; min: number; max: number }
  | { type: 'flag' }
  | { type: 'list'; values: readonly string[] };
export type ShareSchema = Record<string, ShareField>;
// 値の型は呼び出し側の schema で決まる（enum は文字列、number は数、flag は真偽、list は配列）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readShareParams(search: string, schema: ShareSchema): Record<string, any>;
export function buildShareUrl(url: string, state: Record<string, unknown>, schema: ShareSchema): string;
export function citationText(input: { title: string; url: string; checkedOn: string; sources: readonly { label: string; href: string }[]; dateLabel?: string }): string;
export function sectionUrl(url: string, id: string): string;
export function shareSections(body: string, headings: readonly { id: string; text: string }[], everyHeading: boolean): { id: string; label: string }[];
