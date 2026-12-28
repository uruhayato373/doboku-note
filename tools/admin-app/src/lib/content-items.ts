import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry } from '../../../../scripts/lib/content-registry.mjs';
import { loadDriveManifest } from '../../../../scripts/lib/drive-vault.mjs';
import { jstLabel } from '../../../../scripts/lib/jst-date.mjs';
import { listView, readMediaText, workView } from '../../../../scripts/lib/media-review.mjs';
import { examLabel } from './video-board';
import { findRepoRoot } from './repo-root';

/**
 * content-items.ts — `/content/items`（作品と公開の確認画面・read-only）の表示モデル。
 * 判定（素材が手元か Drive か・承認が今の中身と合うか・次のコマンド）は scripts/lib/media-review.mjs が決める。
 * ここは driveManifest を渡して呼ぶのと、preview-metrics の JSON・字幕の中身を画面用に整えるだけ。
 */

export type Availability = 'local' | 'vault' | 'missing';

export interface ItemRow {
  id: string;
  exam: string;
  kind: string;
  format: string | null;
  title: string;
  href: string;
  coverSrc: string | null;
  channels: string[];
  byChannel: Record<string, Record<string, number>>;
  publications: { channel: string; format: string; status: string; stopReason: string | null; month: string | null; publishAtJst: string | null }[];
  flags: string[];
  statusOrder: number;
}

export interface ItemPublicationGroup {
  key: string;
  channel: string;
  format: string;
  label: string;
  tone: 'good' | 'info' | 'warn' | 'bad' | 'neutral';
  count: number;
  dateLabel: string;
}

export interface ItemMedia {
  role: string;
  id: string;
  type?: string;
  sha256?: string;
  bytes: number | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  provenance?: { kind?: string; by?: string; spec?: string; specSha256?: string };
  availability: Availability;
  src: string | null;
  missingRow?: boolean;
}

export interface ItemApproval {
  visual: { status: string; at: string | null; digest: string | null; current: string | null; valid: boolean; reason: string | null };
  final: { by: string | null; at: string | null; contentSha256: string | null; grandfathered: boolean; current: string | null; valid: boolean; reason: string | null };
}

export interface ItemPublication {
  id: string;
  channel: string;
  format: string;
  variant: string | null;
  account: string;
  status: string;
  stopReason: string | null;
  publishAt: string | null;
  publishAtJst: string | null;
  platform: { id?: string; url?: string; privacy?: string } | null;
  copy: { title?: string; description?: string; tags?: string[]; caption?: string; text?: string } | null;
  media: ItemMedia[];
  approval: ItemApproval;
  commands: { label: string; cmd: string }[];
  flags: string[];
}

export interface ItemWork {
  work: { id: string; exam: string; kind: string; format: string | null; definition: string; qa: { avg?: number; blocks?: number; at?: string; by?: string } | null };
  title: string;
  candidateMedia: ItemMedia[];
  channels: { channel: string; publications: ItemPublication[] }[];
}

export interface SubtitleLine { start: string; end: string; text: string }
export interface MetricRow { key: string; value: string }
export interface MediaDetail {
  metrics?: { rows: MetricRow[]; notes: string[] };
  subtitles?: { total: number; lines: SubtitleLine[] };
  textMissing?: boolean;
}

export const FLAG_ORDER = ['要確認', '要復元', '要同期', '承認待ち'] as const;
export { examLabel };
export { itemPublicationGroups, matchingItemPublications } from '../../../../scripts/lib/media-review.mjs';

const driveManifest = () => {
  try {
    return loadDriveManifest();
  } catch {
    return null;
  }
};

/** 文面に題名の無い作品（IG のパックなど）は、定義フォルダの動画パック・storyboard の題名か本文の 1 行目を題名にする */
function definitionTitle(root: string, definition: string | undefined): string | null {
  if (!definition) return null;
  const dir = join(root, definition);
  try {
    // 動画は定義フォルダの直下、IG は carousel / reels の下に置く
    const folders = [dir, ...readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(dir, d.name))];
    for (const folder of folders) {
      for (const file of ['video-pack.json', 'storyboard.json']) {
        const path = join(folder, file);
        if (!existsSync(path)) continue;
        const { title } = JSON.parse(readFileSync(path, 'utf8')) as { title?: unknown };
        if (typeof title === 'string' && title) return title;
      }
      const caption = join(folder, 'caption.txt');
      const first = existsSync(caption) ? readFileSync(caption, 'utf8').split('\n').find((l) => l.trim())?.trim() : undefined;
      if (first) return first.length > 40 ? `${first.slice(0, 40)}…` : first;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadItemList(): { rows: ItemRow[]; counts: { works: number; publications: number } } {
  const root = findRepoRoot();
  const list: { rows: ItemRow[]; counts: { works: number; publications: number } } = listView(root, { driveManifest: driveManifest() });
  const works = loadRegistry(root).works as { id: string; exam: string; definition?: string }[];
  const definitions = new Map(works.map((w) => [`${w.exam}/${w.id}`, w.definition]));
  return {
    ...list,
    rows: list.rows.map((r) => (r.title === r.id ? { ...r, title: definitionTitle(root, definitions.get(`${r.exam}/${r.id}`)) ?? r.id } : r)),
  };
}

export function loadItemWork(exam: string, workId: string): ItemWork | null {
  const root = findRepoRoot();
  const w: ItemWork | null = workView(root, exam, workId, { driveManifest: driveManifest() });
  return w && w.title === w.work.id ? { ...w, title: definitionTitle(root, w.work.definition) ?? w.work.id } : w;
}

const scalar = (v: unknown): string | null =>
  v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'string' ? v : null;

/** preview-metrics の JSON → 数値の表と注意の一覧（形が決まっていないので、スカラーは 2 階層まで平らにし、warn/note/注意を含む配列は注意へ） */
function parseMetrics(text: string): { rows: MetricRow[]; notes: string[] } {
  const rows: MetricRow[] = [];
  const notes: string[] = [];
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { rows, notes: ['preview-metrics が JSON として読めない'] };
  }
  const isNoteKey = (k: string) => /warn|note|caution|issue|注意/i.test(k);
  const walk = (v: unknown, prefix: string, depth: number) => {
    if (v == null || typeof v !== 'object') return;
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (Array.isArray(val)) {
        if (isNoteKey(k)) for (const x of val) notes.push(typeof x === 'string' ? x : JSON.stringify(x));
        else if (val.every((x) => scalar(x) != null)) rows.push({ key, value: val.map(String).join(', ') });
        continue;
      }
      const s = scalar(val);
      if (s != null) {
        if (isNoteKey(k) && typeof val === 'string') notes.push(val);
        else rows.push({ key, value: s });
      } else if (depth < 2) walk(val, key, depth + 1);
    }
  };
  walk(doc, '', 0);
  return { rows, notes };
}

/** .ass の Dialogue 行 → 開始・終了・本文（装飾タグ {..} は除き、\N は改行を空白に） */
function parseAss(text: string): { total: number; lines: SubtitleLine[] } {
  const all: SubtitleLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.startsWith('Dialogue:')) continue;
    const f = raw.slice('Dialogue:'.length).split(',');
    if (f.length < 10) continue;
    all.push({
      start: f[1]!.trim(),
      end: f[2]!.trim(),
      text: f.slice(9).join(',').replace(/\{[^}]*\}/g, '').replace(/\\N/gi, ' ').trim(),
    });
  }
  return { total: all.length, lines: all.slice(0, 50) };
}

/** 作品の公開ごとの preview-metrics と字幕の中身（公開 id → 中身）。素材が手元にも Drive のマウントにも無ければ textMissing */
export async function loadMediaDetails(w: ItemWork): Promise<Record<string, MediaDetail>> {
  const root = findRepoRoot();
  const byId = new Map((loadRegistry(root).media as { id: string }[]).map((m) => [m.id, m]));
  const out: Record<string, MediaDetail> = {};
  for (const c of [...w.channels, { publications: [{ id: 'candidate', media: w.candidateMedia }] }]) {
    for (const p of c.publications) {
      const d: MediaDetail = {};
      for (const m of p.media) {
        if (m.role !== 'preview-metrics' && m.role !== 'subtitles') continue;
        const row = byId.get(m.id);
        const text = row ? await readMediaText(root, row) : null;
        if (text == null) {
          d.textMissing = true;
          continue;
        }
        if (m.role === 'preview-metrics') d.metrics = parseMetrics(text);
        else d.subtitles = parseAss(text);
      }
      out[p.id] = d;
    }
  }
  return out;
}

/** 台帳の UTC の日時（ISO 8601）を画面用の JST「YYYY-MM-DD HH:MM」にする（scripts/lib/jst-date.mjs の jstLabel）。 */
export const fmtJstAt = (value: string | null | undefined): string => jstLabel(value);

const WORK_KINDS: Record<string, string> = { 'video-pack': '動画', 'ig-pack': 'Instagram', 'x-thread': 'X' };
const CHANNELS: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', x: 'X' };
const FORMATS: Record<string, string> = { longform: '通常動画', short: 'ショート', carousel: 'カルーセル', reel: 'リール', compilation: 'まとめ' };

/** 作品の種類の表示名（例: 動画・まとめ）。知らない値は台帳の値のまま出す。 */
export function workKindLabel(kind: string, format?: string | null): string {
  const base = WORK_KINDS[kind] ?? kind;
  return format ? `${base}・${FORMATS[format] ?? format}` : base;
}

/** 公開先の表示名（例: YouTube 通常動画）。X の投稿は形式が 1 つだけなので「X」とだけ出す。 */
export function channelLabel(channel: string, format?: string | null): string {
  const base = CHANNELS[channel] ?? channel;
  return format && format !== 'post' ? `${base} ${FORMATS[format] ?? format}` : base;
}
