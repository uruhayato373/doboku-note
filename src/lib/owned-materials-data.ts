/** 総監・1級/2級土木の手持ち判定に渡すデータを作る（サーバー専用）。原稿のパスは画面へ渡さず、番号に置き換える。 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import catalog from '../../config/products.json';
import { getMagazine, buildMagazineUrl, type MagazineId } from '@/lib/note-magazines';
import { basisIds, sharedSources, unitsOf, type ProductRow } from '@/lib/owned-materials';

export type OwnedScope = 'pe-comprehensive-management' | 'civil-construction-1' | 'civil-construction-2';
interface OwnedMaterial {
  readonly id: string;
  readonly title: string;
  /** 収録の単位（番号）。null は収録が不明 */
  readonly parts: string[] | null;
  /** 販売中だけ入る。案内を終えた教材は、持っている人が選べるように一覧にだけ残す */
  readonly href: string | null;
}
/** note 以外の媒体で持っている教材。収録は台帳で確かめられる分だけ */
interface OtherMaterial {
  readonly id: string;
  readonly media: 'Kindle' | 'ココナラ';
  readonly title: string;
  /** note の教材と同じ原稿の単位（番号）。null は重なりを確かめられない */
  readonly parts: string[] | null;
  /** 台帳で「同じ中身」とされる note の教材名 */
  readonly same: string[];
}
interface OwnedGoal { readonly label: string; readonly parts: string[] }
export interface OwnedData { readonly materials: OwnedMaterial[]; readonly goals: OwnedGoal[]; readonly others: OtherMaterial[] }

const GOALS: Record<OwnedScope, ReadonlyArray<readonly [string, readonly string[]]>> = {
  'pe-comprehensive-management': [
    ['記述式の型・設問3・予想問題', ['essay-core-pack']],
    ['択一の過去問PDF（平成・令和）', ['tankan-takuitsu-heisei-pdf', 'tankan-takuitsu-reiwa-pdf']],
    ['口頭試験の対策', ['tankan-oral-complete']],
    ['記述式・択一・口頭のすべて', ['essay-complete-pack', 'tankan-oral-complete']],
  ],
  'civil-construction-1': [
    ['第二次の経験記述', ['civil-1-keiken-complete-pack']],
    ['第二次の学科記述', ['civil-1-gakka-kijutsu']],
    ['第二次の直前対策（模試・出題分析・暗記）', ['civil-1-chokuzen-pack']],
    ['第二次のすべて', ['civil-1-niji-marugoto-pack']],
    ['第一次の対策', ['civil-1-ichiji-pack']],
  ],
  'civil-construction-2': [
    ['第二次の経験記述', ['civil-2-koji-bank', 'civil-2-experience-essay', 'civil-2-pastexam-essay']],
    ['第二次の学科記述', ['civil-2-gakka-kijutsu']],
    ['第二次の直前対策（模試・出題分析・暗記）', ['civil-2-chokuzen-pack']],
    ['第二次のすべて', ['civil-2-niji-marugoto-pack']],
    ['第一次の対策', ['civil-2-takuitsu-pdf', 'civil-2-ichiji-tokinaoshi-48']],
  ],
};

type Row = ProductRow & {
  channel: string; qualification: string;
  catalog: { id?: string; title?: string; shortTitle?: string; noteUrl?: string; status?: string; publishedDate?: string; listedAt?: string; notePriceBasis?: string };
};
const products = catalog.products as unknown as Row[];
const rows = new Map(products.map((p) => [p.id, p]));
function kindleSources(bookId: string): string[] {
  const spec = path.join(process.cwd(), 'content/kindle/books', bookId, 'spec.json');
  if (!existsSync(spec)) return [];
  return (JSON.parse(readFileSync(spec, 'utf8')) as { sources?: string[] }).sources ?? [];
}

/** 一度でも売り場に出た Kindle の本と、note と同じ中身のココナラ PDF */
function otherMaterials(scope: OwnedScope, noteUnits: ReadonlySet<string>, code: (unit: string) => string): OtherMaterial[] {
  return products.flatMap((p): OtherMaterial[] => {
    if (p.qualification !== scope) return [];
    const title = p.catalog.shortTitle ?? p.catalog.title ?? p.id;
    if (p.channel === 'kindle' && p.catalog.publishedDate) {
      return [{ id: p.id, media: 'Kindle', title, parts: sharedSources(kindleSources(p.catalog.id!), noteUnits)?.map(code) ?? null, same: [] }];
    }
    if (p.channel === 'coconala' && p.catalog.listedAt && p.catalog.notePriceBasis) {
      // PDF は送った時点の版のままなので、収録の単位としては数えず、同じ中身の note 教材名だけを示す
      const same = basisIds(p.catalog.notePriceBasis).map((id) => rows.get(id)?.catalog.shortTitle ?? rows.get(id)?.catalog.title ?? id);
      return [{ id: p.id, media: 'ココナラ', title, parts: null, same }];
    }
    return [];
  });
}

export function ownedData(scope: OwnedScope): OwnedData {
  const index = new Map<string, string>();
  const code = (unit: string) => {
    if (!index.has(unit)) index.set(unit, String(index.size));
    return index.get(unit)!;
  };
  const materials = products.flatMap((p): OwnedMaterial[] => {
    if (p.channel !== 'note' || p.qualification !== scope || !p.catalog.noteUrl) return [];
    const item = getMagazine(p.id as MagazineId);
    const parts = unitsOf(rows, p.id)?.map(code) ?? null;
    return [{
      id: p.id, title: p.catalog.shortTitle ?? p.catalog.title ?? p.id, parts,
      href: item && !item.retiredAt ? buildMagazineUrl(item, `${scope}-owned-check`) : null,
    }];
  });
  const goalOf = (label: string, ids: readonly string[]): OwnedGoal[] => {
    const parts = ids.map((id) => (rows.has(id) ? unitsOf(rows, id) : null));
    return parts.every((x) => x !== null) ? [{ label, parts: [...new Set(parts.flatMap((x) => x!.map(code)))] }] : [];
  };
  const goals = GOALS[scope].flatMap(([label, ids]) => goalOf(label, ids));
  // 総監は受験者の立場ごとに過去問の答案が分かれる
  if (scope === 'pe-comprehensive-management') {
    for (const p of products) {
      if (/^essay-.+-magazine$/u.test(p.id) && getMagazine(p.id as MagazineId)) goals.push(...goalOf(`立場別の答案｜${p.catalog.shortTitle ?? p.catalog.title}`, [p.id]));
    }
  }
  const noteUnits = new Set(products.flatMap((p) => (p.channel === 'note' && p.qualification === scope ? unitsOf(rows, p.id) ?? [] : [])));
  return { materials, goals, others: otherMaterials(scope, noteUnits, code) };
}

/** 同じ科目で販売中の Kindle が 2 冊以上ある組と、重なる原稿の数。台帳と収録の一覧で分かる分だけ */
export function kindleRanges(qualification: string) {
  const live = products.filter((p) => p.channel === 'kindle' && p.qualification === qualification && p.catalog.status === 'live');
  const books = live.map((p) => {
    const sources = kindleSources(p.catalog.id!);
    const years = [...new Set(sources.flatMap((s) => s.match(/\/R(\d{2})\//u)?.[1] ?? []))].map(Number).sort((a, b) => a - b);
    return { subject: /^kindle-(c-\d+)/u.exec(p.id)?.[1], title: p.catalog.title ?? p.id, sources, years };
  });
  return [...new Set(books.flatMap((b) => b.subject ?? []))].flatMap((subject) => {
    const set = books.filter((b) => b.subject === subject);
    if (set.length < 2) return [];
    const shared = set[0]!.sources.filter((s) => set.slice(1).some((b) => b.sources.includes(s))).length;
    return [{ subject, shared, books: set.map(({ title, years, sources }) => ({ title, years, count: sources.length })) }];
  });
}
