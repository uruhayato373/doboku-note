import { generateHeadingId } from './heading-id.mjs';

const topics = new Set(['設計','材料','施工','維持修繕','管理','法規']);

/** 「根拠」は設問の要点を直接述べた資料。「参考資料」は解説の一部だけを支える資料（2026-12 の全500問の照合で分けた） */
export const BASIS_LINE = /^(?:根拠|参考資料（この資料だけでは答えは決まりません）)\s+.*\]\(https:\/\/[^)\s]+\)/m;

/**
 * 年度の記事を唯一の解答源にする。原本・根拠・分野のどれかがない設問は採点しない。
 * @param {string} raw
 * @param {1|2} grade
 * @param {number} year
 * @param {string} href
 */
export function parsePavementQuestions(raw, grade, year, href) {
  const seen = new Set();
  const questions = [];
  for (const block of raw.replace(/\r\n?/g, '\n').split(/^## /m).slice(1)) {
    const heading = block.split('\n', 1)[0];
    const match = heading.match(/^問題 No\.(\d+)\s+(.+)$/);
    if (!match) continue;
    const no = Number(match[1]);
    if (seen.has(no) || no < 1 || no > (grade === 1 ? 60 : 40)) continue;
    // 保留・不備がある設問を、後続の同番号の解答で上書きしない。
    seen.add(no);
    const original = block.match(/^\[問(\d+)を原本で解く[^\]\n]*\]\((https:\/\/www\.dohkenkyo\.or\.jp\/[^?#)\s]*\.pdf#page=[1-9]\d*)\)/m);
    const pdf = original?.[2];
    const details = block.match(/<details>([\s\S]+?)<\/details>/)?.[1];
    if (!pdf || Number(original?.[1]) !== no || !details || details.includes('判定保留')) continue;
    if (pdf.split('#')[0].split('/').at(-1) !== (2018 + year) + '_H' + grade + '_i.pdf') continue;
    const answers = [...details.matchAll(/\*\*独自解答\s*（([1-4])）\*\*/g)];
    if (answers.length !== 1 || !BASIS_LINE.test(details)) continue;
    const answer = Number(answers[0][1]);
    const query = block.match(/\]\(\/exam\/pavement\?([^)#]+)#pavement-drill\)/)?.[1];
    if (!query) continue;
    const params = new globalThis.URLSearchParams(query);
    const topic = params.get('topic');
    if (params.get('grade') !== String(grade) || !topic || !topics.has(topic)) continue;
    questions.push({ grade, year, no, title: match[2].trim(), topic, answer, pdf, href: href + '#' + generateHeadingId(heading) });
  }
  return questions;
}
