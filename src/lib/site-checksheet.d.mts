export type SheetKey = 'formwork' | 'pumping' | 'splice';
export const CHECKED_ON: string;
export const SOURCES: Record<string, { label: string; version: string; href: string }>;
export const NOTE_FIELDS: readonly { key: string; label: string }[];
export const TERM_SECTIONS: Record<SheetKey, readonly { path: string; heading: string; label: string; href: string }[]>;
export const SHEETS: Record<SheetKey, { label: string; conditions: Record<string, { label: string; options: Record<string, string> }> }>;
export function conditionKeys(sheet: SheetKey, values: Record<string, string>): string[];
export function normalizeValues(sheet: SheetKey, values?: Record<string, string>): Record<string, string>;
export function buildSheet(sheet: SheetKey, input: Record<string, string>): { title: string; scope: string; conditions: string[]; rows: { item: string; standard: string; source: string }[]; records: string[] };
