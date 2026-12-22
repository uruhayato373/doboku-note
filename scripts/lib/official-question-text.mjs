// 過去問ページで「公式問題の逐語」が続く範囲を求める（表記統一・文体検査の対象から外すため）。
// 使う側: scripts/checks/lint-ja.mjs（prh・表記）と scripts/checks/lint-mdx-mobile.mjs（15-1〜15-3 の文体）。
// 判定はここだけに置く（2026-10-06: 2 か所に別々の判定があり、対象ページと範囲の終わり方が食い違っていた）。
//
// 問題見出しから解説の始まり（<details> か「### 解答・解説・学習」の見出し）までが公式問題の逐語。
//   技術士一次 ## Ⅰ-1-1 ／ 建設部門 ## Ⅰ-1・Ⅱ-1-1 ／ 総監 ## Ⅰ-1-1 ／ 土木施工管理の第1次検定 ## 問題 No.N ／ 第2次検定 ## 問題 N ／ 測量士 午前 ## No.N・午後 ## 必須 No.1 と ### 問A ／ ITパスポート ## 問N
//   1級土木 二次の分野別過去問（secondary-*-past-problems）は年度の見出し ## 令和2年度〔問題1〕・### 令和2年度 No.1 から
// 解説の「N. ＜選択肢の原文＞ 理由」の行頭も同じ原文の引用。原文の表記（「受け入れ」「2か所」「土止め支保工」
// 全角の「Ｈ形鋼」等）は表記統一の対象にしない＝その範囲（行 → 末尾の桁）に出た指摘だけ除く。

import { readFileSync } from 'node:fs';

// 「公式の設問を含むページ」は、記事の frontmatter の `officialQuestions: true` が印（DN-0565）。
// 以前はパスの正規表現（OFFICIAL_QUESTION_PAGE）で決めていたため、正規表現に無い種類のページは黙って対象外になり、
// secondary-*-past-problems は DN-0553 まで設問の転記が commit を止めていた。印は分類データなので、新しい種類のページは
// 印を付ければ対象になる（正規表現を足さない）。置き換え前の 245 ページの集合は tests/official-question-text.test.mjs が固定している。
const OFFICIAL_QUESTION_MARK = /^officialQuestions:[ \t]*true[ \t]*$/m;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

/** MDX 本文（frontmatter を含む全文）が「公式の設問を含むページ」の印を持つか。 */
export function hasOfficialQuestionMark(text) {
  const fm = FRONTMATTER.exec(text);
  return fm !== null && OFFICIAL_QUESTION_MARK.test(fm[1]);
}

/** ファイルを読んで印を見る。読めない・無いファイルは対象外。 */
export function isOfficialQuestionFile(filePath) {
  try {
    return hasOfficialQuestionMark(readFileSync(filePath, 'utf8'));
  } catch {
    return false;
  }
}

const QUESTION_HEADING = /^##\s+(?:[ⅠⅡⅢⅣIVX]+[-－]\d|問題\s*(?:No\.\s*)?\d|問\d|(?:(?:必須|選択)\s*)?No\.\s*\d)/;
// 測量士の午後は 1 題（## 必須 No.1・## 選択 No.2）の中に ### 問A〜 が並び、それぞれに解説が付く（DN-1522）
const SUB_QUESTION_HEADING = /^###\s+問[A-Z](?:\s|$)/;
// 分野別過去問の設問見出し（h2 と h3 がある）。2026-10-07（DN-0553）: 設問文の転記が prh に止められ、図の寸法も直せなかった
const PAST_PROBLEM_HEADING = /^#{2,3}\s+(?:令和|平成)(?:\d+|元)年度/;
const COMMENTARY_START = /^<details\b|^#{2,4}\s+(?:解答|解説|学習)/;

/** 解説の選択肢行のうち、設問の選択肢を引用している長さ（引用でなければ 0）。
 * 設問の文末の「。」を落とした引用（「…2か所設ける ✅」）や、末尾だけ言い換えた引用（「…構造とし，上側鉄筋には…」→「…構造とする ✅」）も
 * 原文の引用として扱う。共通の頭が設問の 8 割に満たなければ自前の解説（言い換え）として表記統一の対象に残す（2026-10-06 primary-h28-a）。 */
const QUOTE_MIN_RATIO = 0.8;
function quotedLength(questionOption, explanation) {
  const q = questionOption.replace(/。$/, '');
  let i = 0;
  while (i < q.length && q[i] === explanation[i]) i++;
  return i >= q.length * QUOTE_MIN_RATIO ? i : 0;
}

/**
 * @param {string} text MDX 本文
 * @returns {Map<number, number>} 行番号（1 始まり）→ 原文が続く最後の桁（1 始まり・行全体なら Infinity）
 */
export function officialTextRanges(text) {
  const ranges = new Map();
  let inQuestion = false;
  let options = new Map();
  text.split(/\r?\n/).forEach((line, index) => {
    if (/^##\s/.test(line) || PAST_PROBLEM_HEADING.test(line)) {
      inQuestion = QUESTION_HEADING.test(line) || PAST_PROBLEM_HEADING.test(line);
      options = new Map();
    }
    if (SUB_QUESTION_HEADING.test(line)) {
      inQuestion = true;
      options = new Map();
    }
    if (COMMENTARY_START.test(line)) inQuestion = false;
    const option = /^([1-5])\.\s+(.+)$/.exec(line);
    if (inQuestion) {
      ranges.set(index + 1, Infinity);
      if (option) options.set(option[1], option[2].trim());
    } else if (option && options.get(option[1])) {
      const quoted = quotedLength(options.get(option[1]), option[2]);
      if (quoted > 0) ranges.set(index + 1, line.indexOf(option[2]) + quoted);
    }
  });
  return ranges;
}

/**
 * 公式問題の逐語が行全体を占める行番号（1 始まり）の集合。対象ページでなければ空。
 * @param {string[]} lines 本文の行（frontmatter を除いていてもよい）
 * @param {boolean} marked そのページが印（hasOfficialQuestionMark）を持つか。呼び出し側が全文から判定して渡す
 */
export function officialQuestionLines(lines, marked) {
  if (!marked) return new Set();
  const ranges = officialTextRanges(lines.join('\n'));
  return new Set([...ranges].filter(([, end]) => end === Infinity).map(([line]) => line));
}

/** 公式問題の逐語の行（行全体）を空行に置き換えた行配列を返す。文体検査（15-x）用。 */
export function blankOfficialQuestionLines(lines, marked) {
  const official = officialQuestionLines(lines, marked);
  // 見出し行は残す（文体検査が節の区切りに使う）
  return official.size === 0 ? lines : lines.map((line, i) => (official.has(i + 1) && !/^#{1,6}\s/.test(line) ? '' : line));
}

/**
 * 機械修正（textlint --fix）の結果から、公式問題の逐語の範囲だけを修正前に戻す（DN-1419）。
 * 2026-12-08: 技術士一次 5 部門の取り込みで全文に `textlint --fix` を当て、prh が問題文の表記
 * （「組み合わせ」「か所」など）を書き換えた。検査（lint-ja）は範囲を外していたが、修正は外していなかった。
 * 行全体が原文の行は修正前の行、解説の引用行は引用部分（先頭〜桁）が修正前と同じときだけ残りの修正を採る。
 * @param {string} original 修正前の全文
 * @param {string} fixed 修正後の全文
 * @returns {string | null} 戻した全文。行数が変わっていて対応が取れなければ null
 */
export function restoreOfficialText(original, fixed) {
  if (!hasOfficialQuestionMark(original)) return fixed;
  const before = original.split(/\r?\n/);
  const after = fixed.split(/\r?\n/);
  if (before.length !== after.length) return null;
  const ranges = officialTextRanges(original);
  return after
    .map((line, i) => {
      const end = ranges.get(i + 1);
      if (end === undefined) return line;
      if (end === Infinity) return before[i];
      return line.slice(0, end) === before[i].slice(0, end) ? line : before[i];
    })
    .join('\n');
}
