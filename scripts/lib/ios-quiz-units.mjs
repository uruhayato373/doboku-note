/**
 * ios-quiz-units — iOS アプリの「単元別」と模試に使う、単元と解答枠の割り当て（docs/products/02_iOS択一アプリ試作方針.md §4.3）。
 *
 * 土木の第一次検定と総監の択一は、データに科目を持たない。出題の並びは年度を通じて同じなので、問題番号から単元を決める
 * （2026-12-29 に 1級 18 年度・2級 18 回の問題文と照らして境目を確かめた。並びが変わった年度は、下の表に足すまで書き出しが止まる）。
 * unit は学習の単元（アプリの subject）、block は本番の解答枠（必須・選択の区切り。模試が解答数を数える単位）。
 */

/** [最後の番号, 単元, 解答枠] を番号順に並べた表 */
const C1_A61 = [[5, 'earthwork', 'general'], [11, 'concrete-work', 'general'], [15, 'foundation', 'general'], [20, 'structure', 'special'], [26, 'river', 'special'], [32, 'road', 'special'], [36, 'dam-tunnel', 'special'], [40, 'coast-port', 'special'], [45, 'railway', 'special'], [49, 'water', 'special'], [61, 'law', 'law']];
const C1_B_EARLY = [[5, 'common', 'management'], [14, 'plan', 'management'], [25, 'safety', 'management'], [32, 'quality', 'management'], [35, 'environment', 'management']];
const C1_B_MID = [[4, 'common', 'management'], [13, 'plan', 'management'], [24, 'safety', 'management'], [31, 'quality', 'management'], [35, 'environment', 'management']];
const C1_B_R03 = [[4, 'common', 'management'], [6, 'plan', 'management'], [13, 'safety', 'management'], [16, 'quality', 'management'], [20, 'environment', 'management'], [27, 'plan', 'applied'], [31, 'safety', 'applied'], [35, 'quality', 'applied']];
const C2_HEAD = [[4, 'earthwork', 'general'], [8, 'concrete-work', 'general'], [11, 'foundation', 'general'], [14, 'structure', 'special'], [18, 'river', 'special'], [22, 'road', 'special'], [24, 'dam-tunnel', 'special'], [26, 'coast-port', 'special'], [29, 'railway', 'special'], [31, 'water', 'special'], [42, 'law', 'law'], [46, 'common', 'management']];
const C2_61_EARLY = [...C2_HEAD, [51, 'plan', 'management'], [55, 'safety', 'management'], [59, 'quality', 'management'], [61, 'environment', 'management']];
const C2_61_R03 = [...C2_HEAD, [47, 'plan', 'management'], [49, 'safety', 'management'], [51, 'quality', 'management'], [53, 'environment', 'management'], [57, 'plan', 'applied'], [59, 'safety', 'applied'], [61, 'quality', 'applied']];
/** 令和6年度から先頭に工学基礎 5 問が入り、以降の番号が 5 つずれた */
const withBasics = (table) => [[5, 'basics', 'basics'], ...table.map(([last, unit, block]) => [last + 5, unit, block])];
const CEM = [[8, 'economy', 'all'], [16, 'human', 'all'], [24, 'information', 'all'], [32, 'safety', 'all'], [40, 'environment', 'all']];

const CIVIL_LABELS = {
  basics: '工学基礎', earthwork: '土工', 'concrete-work': 'コンクリート', foundation: '基礎工', structure: '鋼・コンクリート構造物', river: '河川・砂防', road: '道路・舗装',
  'dam-tunnel': 'ダム・トンネル', 'coast-port': '海岸・港湾', railway: '鉄道・地下構造物・塗装', water: '上下水道', law: '法規',
  common: '測量・契約・機械', plan: '施工計画・工程管理', safety: '安全管理', quality: '品質管理', environment: '環境保全・建設副産物',
};
const CEM_LABELS = { economy: '経済性管理', human: '人的資源管理', information: '情報管理', safety: '安全管理', environment: '社会環境管理' };

const yearNumber = (code) => {
  const m = /^([hr])(\d+)/.exec(code);
  return m ? Number(m[2]) + (m[1] === 'h' ? 1988 : 2018) : NaN;
};

/** その試験・年度・問題冊子の割り当て表 */
function tableOf(exam, year, part) {
  const y = yearNumber(year);
  if (exam === 'cem') return CEM;
  if (exam === 'civil-1') {
    if (part === 'A') return y >= 2024 ? withBasics(C1_A61) : C1_A61;
    if (part === 'B') return y >= 2021 ? C1_B_R03 : y >= 2012 ? C1_B_MID : C1_B_EARLY;
  }
  if (exam === 'civil-2') return y >= 2024 ? withBasics(C2_61_R03) : y >= 2021 ? C2_61_R03 : C2_61_EARLY;
  return null;
}

/** 問題 ID の末尾の番号 */
export const questionNumber = (id) => Number(/(\d+)$/.exec(id)?.[1]);

/**
 * データセットに単元（subject・subjectLabel）と解答枠（block）を付ける（純関数）。技術士第一次試験は科目を持つので、
 * 解答枠だけを付ける（基礎科目は群ごと、ほかは科目ごと）。番号の合計が表と食い違う年度は problems に入れる。
 */
export function withUnits(ds) {
  const problems = [];
  if (ds.exam === 'pe-first-stage') {
    const questions = ds.questions.map((q) => {
      const group = /-basic-[^-]+-(\d)-\d+$/.exec(q.id)?.[1];
      if (q.subject === 'basic' && !group) problems.push(`${q.id}: 基礎科目の群を読めない`);
      return { ...q, block: group ? `basic-${group}` : q.subject };
    });
    return { dataset: { ...ds, questions }, problems };
  }
  const labels = ds.exam === 'cem' ? CEM_LABELS : CIVIL_LABELS;
  const counts = new Map();
  const booklet = new Map();
  const questions = ds.questions.map((q) => {
    const part = ds.exam === 'civil-1' ? q.part : '';
    const table = tableOf(ds.exam, q.year, part);
    const no = questionNumber(q.id);
    const row = table?.find(([last]) => no <= last);
    if (!row) {
      problems.push(`${q.id}: 単元の表に無い番号`);
      return q;
    }
    const key = `${q.year}/${part}`;
    booklet.set(key, { size: (booklet.get(key)?.size ?? 0) + 1, expected: table.at(-1)[0] });
    counts.set(row[1], (counts.get(row[1]) ?? 0) + 1);
    return { ...q, subject: row[1], subjectLabel: labels[row[1]], block: row[2] };
  });
  // 2級の正答が複数の問題のように、出題から外れて欠けることはあるが、表より多いことは無い
  for (const [key, { size, expected }] of booklet) if (size > expected || size < expected - 2) problems.push(`${key}: ${size} 問（表は ${expected} 問）`);
  const subjects = Object.keys(labels).filter((u) => counts.has(u)).map((u) => ({ subject: u, subjectLabel: labels[u], count: counts.get(u) }));
  return { dataset: { ...ds, subjects, questions }, problems };
}
