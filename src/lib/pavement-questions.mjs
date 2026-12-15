import { generateHeadingId } from './heading-id.mjs';

const topics = new Set(['設計','材料','施工','維持修繕','管理','法規']);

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
    const original = block.match(/\[問(\d+)を原本で解く[^]*?\]\((https:\/\/www\.dohkenkyo\.or\.jp\/[^)\s]+?\.pdf#page=[1-9]\d*)\)/);
    const pdf = original?.[2];
    const details = block.match(/<details>([\s\S]+?)<\/details>/)?.[1];
    if (!pdf || Number(original?.[1]) !== no || !pdf.includes(String(2018+year)+'_H'+grade+'_i.pdf#page=') || !details) continue;
    const answer = Number(details.match(/\*\*独自解答\s*（([1-4])）\*\*/)?.[1]);
    if (!answer || !/^根拠\s+.*\]\(https:\/\/[^)\s]+\)/m.test(details)) continue;
    const query = block.match(/\]\(\/exam\/pavement\?([^)#]+)#pavement-drill\)/)?.[1];
    if (!query) continue;
    const params = new globalThis.URLSearchParams(query);
    const topic = params.get('topic');
    if (params.get('grade') !== String(grade) || !topic || !topics.has(topic)) continue;
    seen.add(no);
    questions.push({ grade, year, no, title: match[2].trim(), topic, answer, pdf, href: href + '#' + generateHeadingId(heading) });
  }
  return questions;
}

