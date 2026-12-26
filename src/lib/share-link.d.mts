export type ShareField =
  | { type: 'enum'; values: readonly string[] }
  | { type: 'number'; min: number; max: number }
  | { type: 'flag' }
  | { type: 'list'; values: readonly string[] };
export type ShareSchema = Record<string, ShareField>;
export function readShareParams(search: string, schema: ShareSchema): Record<string, unknown>;
export function buildShareUrl(url: string, state: Record<string, unknown>, schema: ShareSchema): string;
export function citationText(input: { title: string; url: string; checkedOn: string; sources: readonly { label: string; href: string }[] }): string;
