/**
 * schedule-labels.mjs — スケジュールの予定に出す名前（内容が分かる言葉）を作る唯一の場所。
 *
 * フォルダ名・台帳の id（entry-w01-meaning・c1-tensaku-nagare）は人が見ても中身が分からないので、
 * 公開する題名・投稿文の書き出しを既存の原稿から引く。名前を別に持たない（台帳へ題名を書き足さない）。
 * 引けないときは null を返し、呼び出し側が資格と形式の名前に倒す。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry } from './content-registry.mjs';
import { loadRegistry as loadQualifications, qualificationShortLabel } from './qualification-registry.mjs';

const MAX_LABEL = 60;

/** 本文の最初の行（URL・ハッシュタグだけの行は飛ばす）。長ければ切る */
export function firstLine(text, max = MAX_LABEL) {
  const line = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/^(https?:\/\/|#)/.test(l));
  if (!line) return null;
  const chars = [...line];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : line;
}

/** X の計画が使う短い資格 id → 正本の id */
const EXAM_ALIASES = {
  'civil-1': ['civil-construction-1'],
  'civil-2': ['civil-construction-2'],
  'civil-1+2': ['civil-construction-1', 'civil-construction-2'],
  'civil-construction-1-2': ['civil-construction-1', 'civil-construction-2'],
  'concrete-chief': ['concrete-chief-engineer'],
  'pe-comprehensive': ['pe-comprehensive-management'],
};

/** 資格 id → 短い名前。資格に属さないもの（account など）は null */
export function examNamer(registry) {
  return (id) => {
    const names = (EXAM_ALIASES[id] ?? [id]).map((ref) => [ref, qualificationShortLabel(registry, ref)]);
    return !id || names.some(([ref, name]) => name === ref) ? null : names.map(([, name]) => name).join('・');
  };
}

export function loadExamNamer(rootDir) {
  return examNamer(loadQualifications(rootDir));
}

const readIf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** Instagram の投稿フォルダと形式 → 投稿文の書き出し */
export function igTitle(rootDir, packRel, formatKey) {
  const dir = formatKey === 'reel' ? 'reels' : formatKey;
  return firstLine(readIf(join(rootDir, 'content/sns/instagram', packRel, dir, 'caption.txt')));
}

/** 動画パックの id と派生物 → YouTube に出す題名（youtube.json） */
export function videoTitler(rootDir) {
  const works = new Map(loadRegistry(rootDir).works.map((w) => [w.id, w]));
  const cache = new Map();
  return (packId, kind, item) => {
    if (!cache.has(packId)) {
      const definition = works.get(packId)?.definition;
      const text = definition ? readIf(join(rootDir, definition, 'youtube.json')) : null;
      cache.set(packId, text ? JSON.parse(text) : null);
    }
    const youtube = cache.get(packId);
    const title = kind === 'shorts' ? youtube?.shorts?.find((s) => s.key === item?.key)?.title : youtube?.longform?.title;
    return title?.replace(/\s*#Shorts\s*$/i, '') ?? null;
  };
}
