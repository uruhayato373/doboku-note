/**
 * youtube-longform-exam.mjs — 通常動画の題名の頭【…】・タグ・ハッシュタグに使う資格名を決める。
 *
 * ふつうは動画パックの資格の短い名前を使う。1級と2級などを 1 本で扱う動画（制作見出しが「管工事施工管理技士 試験の全体像」のように
 * まとまりの名前で始まるもの）は、置き場の資格（1級）でなくまとまり（registry の groups）の名前を使う。
 * まとまりを持たない資格（建築）は、1級の正式名から「1級」を外した名前で同じ扱いにする。
 */
import { qualificationLabel, qualificationShortLabel } from './qualification-registry.mjs';

export function longformExamMeta(registry, exam, title, extra) {
  const base = qualificationLabel(registry, exam).replace(/^1級/, '');
  const pair = [exam, exam.replace(/-1$/, '-2')];
  const fallback = exam.endsWith('-1') && registry.qualifications.some((q) => q.id === pair[1]) ? [{ label: base, members: pair }] : [];
  const group = [...Object.values(registry.groups ?? {}), ...fallback].find((g) => g.members.includes(exam) && title.startsWith(`${g.label} `));
  if (group) {
    const short = group.shortLabel ?? group.label;
    return {
      label: group.label,
      tags: [...new Set([group.label, ...group.members.map((id) => qualificationLabel(registry, id)), short])],
      hashtags: [...new Set([short, extra])].map((t) => `#${t.replace(/\s+/g, '')}`).concat('#試験対策').join(' '),
    };
  }
  const label = qualificationShortLabel(registry, exam);
  // 動画タグは「正式名・短い名前」、短い名前が正式名と同じならファミリーの語を足す
  const full = qualificationLabel(registry, exam);
  return { label, tags: [...new Set([full, label, ...(label === full ? [extra] : [])])], hashtags: `#${label.replace(/\s+/g, '')} #${extra} #試験対策` };
}

/** 制作見出しが資格名で始まるときは落とす（【1級土木】1級土木 第一次検定、【測量士補】測量士補｜計算問題 と重なるため） */
export function longformTitle(label, title) {
  const heading = [' ', '｜'].some((sep) => title.startsWith(`${label}${sep}`)) ? title.slice(label.length + 1) : title;
  return `【${label}】${heading}`;
}
