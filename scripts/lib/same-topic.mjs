// 「同じ論点」の判定（scripts/build/build-same-topic-links.mjs と tests/same-topic-links.test.mjs が使う唯一の実装）。
// 論点は問題文の書き出しにある主題（「〜に関する」「〜について」の前）を正規化した文字列。似た語の部分一致では結ばない。
import { stripTags } from './strip-markup.mjs';
import { extractHeadings } from './heading-id.mjs';

const EXPLANATION = /<summary>解答/;

/** 1 ページの設問を取り出す。解説（<summary>解答…）を持つ節だけ。anchor はサイトの見出し ID と同じ */
export function parseQuestions(content) {
  const lines = content.split(/\r?\n/);
  const headings = extractHeadings(content, { minLevel: 2, maxLevel: 6 });
  const found = [];
  let next = 0;
  let inCode = false;
  lines.forEach((line, i) => {
    if (line.trim().startsWith('```')) inCode = !inCode;
    if (inCode || !/^\s*#{2,6}\s+\S/.test(line)) return;
    if (next < headings.length) found.push({ ...headings[next++], line: i });
  });
  const isQuestion = (h) => h.level <= 3 && /(?:問題|問|No\.?)\s*[0-9０-９]|^\s*(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ|IV|III|II|I)\s*[-－‐]\s*\d/.test(h.text);
  const questions = [];
  found.forEach((h, k) => {
    if (!isQuestion(h)) return;
    const end = found.slice(k + 1).find((x) => isQuestion(x) || x.level <= h.level)?.line ?? lines.length;
    const body = lines.slice(h.line + 1, end).join('\n');
    const at = body.search(EXPLANATION);
    if (at < 0) return;
    const asked = body.slice(0, body.lastIndexOf('<details', at));
    questions.push({ anchor: h.id, heading: h.text, stem: stemOf(asked), asked });
  });
  return questions;
}

/** 問題文の 1 行目。出題区分の札・冊子へのリンク・図や表は飛ばす */
export function stemOf(asked) {
  return asked.split('\n').map((l) => l.trim())
    .find((l) => l && !/^(?:[<|!#$\[>-]|\*\*[^*]{0,20}\*\*$|出典|問題\d+〜)/.test(l)) ?? '';
}

// 空欄の枠（［ア］・［　］・（　　））は年度ごとの書き方の違いなので、主題を比べる前に外す
export const plain = (text) => stripTags(text.replace(/［\s*([ア-コ]?)\s*］|[（(]\s+[）)]/g, (_, label) => label ?? '').normalize('NFKC')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'))
  .replace(/[*_「」『』“”"'\s]/g, '')
  .replace(/，/g, ',').replace(/、/g, ',');

// 主題として広すぎて、同じでも論点が同じと言えない語
const GENERIC = new Set(['次の記述', '次の文', '次の文章', '記述', '文章', '建設工事', '土木工事', '施工', '工事', '施工管理', '品質管理', '安全管理', '工程管理', '環境保全',
  'コンクリート', 'コンクリート構造物', 'コンクリート工', 'コンクリートの施工', '土工', '盛土', '盛土の施工', '舗装', '道路', '河川', '鉄筋', '測量', '公共測量', '基礎', '基礎工', '構造物', '材料',
  '建設機械', 'ダム', 'トンネル', '橋', '橋梁', '鉄道', '港湾', '設備', '法令', '機械', 'システム', '情報', 'データ', '環境', 'エネルギー', '科学技術', '技術者', '管理', '計画', '安全', '品質',
  '労働安全衛生法', '建設業法', '道路法', '河川法', '建築基準法', '労働基準法', '気候変動', '地球温暖化', '環境問題', 'セキュリティ', '情報セキュリティ', '情報システム', '海岸工学', '建設環境', '建設環境関係の各種法令など', '我が国', '近年', '一般的な建設工事']);

/** 主題。取れない・広すぎるときは null */
export function subjectOf(stem) {
  let s = plain(stem);
  s = s.replace(/^(?:次の|以下の|下記の)[^,。]{0,12}?(?:のうち|は),/, '');
  const m = /^(.+?)(?:に関する|に関して|についての|について|に係る|の説明(?:として|は|のうち)|の特徴(?:として|は))/.exec(s);
  if (!m) return null;
  s = m[1].replace(/^(?:一般的な|我が国の|我が国における)/, '').replace(/,$/, '').replace(/\([^)]*\)$/, '');
  if (s.length < 3 || s.length > 60 || GENERIC.has(s)) return null;
  // 「次の〜」「下図の〜」は主題ではなく指示
  if (/^(?:次|下|上記|以下|図|表|これら|ある|この|その)/.test(s) || /[。?]/.test(s)) return null;
  if (/^[\x20-\x7e]{1,2}$/.test(s)) return null;
  return s;
}

/** 見出しから番号を除いた題（舗装・建築は見出しに論点の題が付く） */
export function headingTitle(heading) {
  const m = /^(?:問題)?\s*(?:No\.?)?\s*\d+\s+(.+)$/.exec(heading.normalize('NFKC'));
  const t = m && plain(m[1]);
  return t && t.length >= 6 ? t : null;
}

const bigrams = (s) => new Set(Array.from({ length: Math.max(s.length - 1, 0) }, (_, i) => s.slice(i, i + 2)));

/** 別年度の再出題（文面がほぼ同じ）は「同じ問」として扱う */
export function isSameQuestion(a, b) {
  const x = bigrams(plain(a.asked));
  const y = bigrams(plain(b.asked));
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const g of x) if (y.has(g)) both++;
  return (2 * both) / (x.size + y.size) > 0.9;
}
