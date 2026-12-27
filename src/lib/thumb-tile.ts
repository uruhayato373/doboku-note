import stats from '../../config/exam-stats.json';
import calendar from '../../config/exam-calendar.json';
import tokens from '../../scripts/assets/design-tokens/note-cover-tokens.json';
import { examYearIn, parseExamYear } from '@/lib/exam-year.mjs';
import {
  ACTIVITY_TAGS, CEM_CHAPTER_ICONS, CEM_SECTIONS, IT_FIELDS, LAW_TILES, OBJECT_TAGS, PE_CONSTRUCTION_SUBJECTS, PE_FIRST_SUBJECTS, TILE_SPECS, YEAR_PARTS,
  type TileIcon,
} from '@/config/thumb-tiles';

/**
 * 一覧の小さな画像を、写真や OGP の縮小でなく記事の意味から描く（意味タイル・ThumbTile.tsx が SVG にする）。
 * 96px 幅でも年度・区分・分野を見分けられるようにするためのもので、文字は題名の繰り返しでなく「見分ける 1 語」だけを持つ。
 * 決め方の順: 記事ごとの指定（src/config/thumb-tiles.ts）→ 年度（slug の年度コード）→ 総監の用語の節 → 法令の短い名前 → 実務のタグ。
 * 題名の部分一致では決めない。どれにも当たらなければ null（写真 → OGP → 文字だけの行、の従来の順）。
 */
export type ThumbTile =
  | { readonly kind: 'year'; readonly year: string; readonly parts: readonly string[]; readonly color: string; readonly tone: 'solid' | 'soft' }
  | { readonly kind: 'compare'; readonly left: string; readonly right: string; readonly colors: readonly [string, string]; readonly sub: string; readonly arrow: boolean }
  | { readonly kind: 'rate'; readonly head: string; readonly period: string; readonly rows: readonly RateRow[]; readonly colors: readonly string[] }
  | { readonly kind: 'steps'; readonly head: string; readonly steps: readonly string[]; readonly count: number; readonly color: string }
  | { readonly kind: 'calendar'; readonly month: string; readonly label: string; readonly color: string }
  | { readonly kind: 'law'; readonly lines: readonly string[]; readonly sub: string; readonly color: string }
  | { readonly kind: 'mark'; readonly icon: TileIcon; readonly label: string; readonly sub?: string; readonly color: string };

interface RateRow { readonly label: string; readonly points: readonly { readonly year: string; readonly rate: number }[] }

export interface TileDoc {
  readonly slug: string;
  readonly category?: string | undefined;
  readonly group?: string | undefined;
  readonly section?: string | undefined;
  readonly tags?: readonly string[] | undefined;
}

type StageStat = { passRate?: number | null };
type YearStat = StageStat & { year: string; stages?: Record<string, StageStat> };
type ExamStat = { latest?: YearStat; history?: YearStat[] | Record<string, unknown> };

const examStats = (stats as unknown as { exams: Record<string, ExamStat> }).exams;
const examEvents = (calendar as unknown as { exams: Record<string, { events: Record<string, { date: string }> } | undefined> }).exams;
const examTokens = Object.values(tokens.exams as Record<string, unknown>) as { qualification?: string; base?: string }[];
/** 資格に結び付かない側の中立の色（比較の片側）と、合格率の 2 本目の線 */
const NEUTRAL = '#475569';
const SECOND_LINE = '#B45309';

const colorOf = (qualification: string | undefined) => examTokens.find((e) => qualification && e.qualification === qualification)?.base ?? NEUTRAL;

/** 検証済みの合格率だけを古い順に並べる。値が無い年度は点を打たない（0 にしない） */
function passRates(exam: string, stage?: string): RateRow['points'] {
  const stat = examStats[exam];
  if (!stat?.latest) return [];
  const years = [...(Array.isArray(stat.history) ? stat.history : []), stat.latest];
  return years
    .map((y) => ({ year: y.year, rate: stage ? y.stages?.[stage]?.passRate : y.passRate }))
    .filter((p): p is { year: string; rate: number } => typeof p.rate === 'number')
    .sort((a, b) => Number(a.year.slice(1)) - Number(b.year.slice(1)));
}

const shortYear = (code: string) => {
  const y = parseExamYear(code)!;
  return `${y.era === 'r' ? 'R' : 'H'}${y.year}`;
};

/** 年度の後ろの区分。null は表に無い区分（検査が止める） */
function yearParts(category: string, key: string, code: string): readonly string[] | null {
  const family = key.replace(code, '*');
  const fixed = YEAR_PARTS[`${category}/${family}`];
  if (fixed) return fixed;
  if (category === 'pe-construction') {
    const m = family.match(/^\*-(.+?)(?:-(i{1,3}(?:-\d+)+))?$/);
    const subject = m && PE_CONSTRUCTION_SUBJECTS[m[1]!];
    return subject ? [m[2] ? `${subject} ${m[2].replace(/^i+/, (s) => s.toUpperCase())}` : subject] : null;
  }
  if (category === 'pe-first-stage') {
    const m = family.match(/^\*-(retry-)?(.+)$/);
    const subject = m && PE_FIRST_SUBJECTS[m[2]!];
    return subject ? (m[1] ? ['再試験', subject] : [subject]) : null;
  }
  return null;
}

/** 応用情報・基本情報の旧制度（r05h＝春期・r05a＝秋期）。年度と期が 1 語に続く */
function seasonParts(key: string): { code: string; parts: readonly string[]; tone: 'solid' | 'soft' } | null {
  const m = key.match(/^(primary|secondary)-([rh]\d{2})([ah])-(.+)$/);
  if (!m) return null;
  const season = m[3] === 'h' ? '春期' : '秋期';
  if (m[1] === 'primary') return IT_FIELDS[m[4]!] ? { code: m[2]!, parts: [`${season} 午前`, IT_FIELDS[m[4]!]!], tone: 'solid' } : null;
  const q = m[4]!.match(/^q(\d{2})$/);
  return q ? { code: m[2]!, parts: [`${season} 午後`, `問${Number(q[1])}`], tone: 'soft' } : null;
}

/** 記述・第 2 次・午後は淡い面、それ以外は濃い面（同じ年度の区分を色の濃さでも見分ける。文字も必ず添える） */
const isWritten = (category: string, key: string) =>
  /(^|-)secondary(-|$)|kijutsu|^gogo-/.test(key) || category === 'pe-construction';

function yearTile(category: string, key: string, color: string): ThumbTile | null {
  const seasonal = seasonParts(key);
  if (seasonal) return { kind: 'year', year: shortYear(seasonal.code), parts: seasonal.parts, color, tone: seasonal.tone };
  const code = examYearIn(key);
  const parts = code && yearParts(category, key, code);
  return code && parts ? { kind: 'year', year: shortYear(code), parts, color, tone: isWritten(category, key) ? 'soft' : 'solid' } : null;
}

function specTile(id: string, color: string): ThumbTile | null {
  const spec = TILE_SPECS[id];
  if (!spec) return null;
  switch (spec.kind) {
    case 'compare':
      return { kind: 'compare', left: spec.left.text, right: spec.right.text, colors: [colorOf(spec.left.color), colorOf(spec.right.color)], sub: spec.sub, arrow: spec.arrow ?? false };
    case 'steps':
      return 'count' in spec
        ? { kind: 'steps', head: spec.head, steps: [], count: spec.count, color }
        : { kind: 'steps', head: spec.head, steps: spec.steps, count: spec.steps.length, color };
    case 'calendar': {
      const date = examEvents[spec.exam]?.events[spec.event]?.date;
      return date ? { kind: 'calendar', month: `${Number(date.slice(5, 7))}月`, label: spec.label, color } : null;
    }
    case 'rate': {
      const rows = spec.rows.map((r) => ({ label: r.label, points: passRates(r.exam, r.stage) }));
      const years = [...new Set(rows.flatMap((r) => r.points.map((p) => p.year)))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
      if (years.length === 0 || rows.some((r) => r.points.length === 0)) return null;
      return { kind: 'rate', head: spec.head ?? '合格率', rows, period: years.length > 1 ? `${years[0]}〜${years.at(-1)}` : years[0]!, colors: [color, SECOND_LINE] };
    }
    default:
      return { kind: 'mark', icon: spec.icon, label: spec.label, ...(spec.sub ? { sub: spec.sub } : {}), color };
  }
}

function tagTile(tags: readonly string[], color: string): ThumbTile | null {
  const object = OBJECT_TAGS.find(([tag]) => tags.includes(tag));
  const activity = ACTIVITY_TAGS.find(([tag]) => tags.includes(tag));
  const main = object ?? activity;
  if (!main) return null;
  return { kind: 'mark', icon: main[1], label: main[2], ...(object && activity ? { sub: activity[2] } : {}), color };
}

/** 記事の意味タイル。color は呼び出し側（site-thumbnail の帯の色）と同じもの */
export function thumbTileOf(doc: TileDoc, color: string): ThumbTile | null {
  const category = doc.category;
  if (!category) return null;
  const key = doc.slug.startsWith(`${category}-`) ? doc.slug.slice(category.length + 1) : doc.slug;
  const spec = specTile(`${category}/${key}`, color);
  if (spec) return spec;
  const year = yearTile(category, key, color);
  if (year) return year;
  if (category === 'pe-comprehensive-management' && doc.group === 'keyword' && doc.section && CEM_SECTIONS[doc.section]) {
    return { kind: 'mark', icon: CEM_CHAPTER_ICONS[doc.section.split('.')[0]!]!, label: CEM_SECTIONS[doc.section]!, sub: '用語', color };
  }
  if (category === 'laws') {
    const law = LAW_TILES[key];
    return law ? { kind: 'law', lines: law.lines, sub: law.field, color } : null;
  }
  return category === 'civil-practice' ? tagTile(doc.tags ?? [], color) : null;
}
