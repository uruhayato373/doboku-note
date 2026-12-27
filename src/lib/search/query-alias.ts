import { qualificationLabel } from '@/lib/qualification-names';

/** 等級の数字と分野だけの略し方（1土木・２舗装・一級管）を、記事の題名と同じ資格名に直す */
const GRADED: Record<string, string> = { 土木: 'civil-construction', 舗装: 'pavement', 管: 'pipe-work', 管工事: 'pipe-work', 建築: 'building-construction' };
const ABBREVIATION = /^([12一二])級?(土木|舗装|管工事|管|建築)$/;

/** 語ごとに直す。資格をまたぐ語（技士・主任・診断士など）は 1 つに決められないので触らない */
export function expandAbbreviations(q: string): string {
  return q.split(' ').map((word) => {
    const match = word.match(ABBREVIATION);
    if (!match) return word;
    const grade = match[1] === '1' || match[1] === '一' ? '1' : '2';
    return qualificationLabel(`${GRADED[match[2]!]}-${grade}`);
  }).join(' ');
}

/** 語に含まれる年度を、過去問のページが持つ年度の印（R6・H30）で返す。無ければ null */
export function examYearInQuery(q: string): string | null {
  const match = q.match(/(令和|平成)\s?(元|\d{1,2})\s?年/) ?? q.match(/(?:^|\s)([RH])(\d{1,2})(?=\s|年|$)/i);
  if (!match) return null;
  const era = match[1] === '令和' || match[1]!.toUpperCase() === 'R' ? 'R' : 'H';
  return `${era}${match[2] === '元' ? 1 : Number(match[2])}`;
}
