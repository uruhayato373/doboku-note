/**
 * standards-revision-impact — 同じ発行機関の旧版と新版を条ごとに比べ、読み直す記事・過去問を拾う（判定だけ。何も書き換えない）。
 * 発行機関どうしの違いは standards-article-compare.mjs の compareArticles と台帳が扱う。条の切り分けと正規化は同じ部品を使う。
 */
import { splitArticles } from './standards-article-compare.mjs';

/** 番号の移動とみなす本文の最短の長さ（正規化後）。短い定型文（「～の規定による」など）は別の条とも一致するため */
const MIN_MOVE_CHARS = 40;

/** 分割とみなす文の最短の長さと、旧条の文のうち新しい条に見つかる割合 */
const MIN_SENTENCE_CHARS = 20;
const SPLIT_COVERAGE = 0.8;

const contentOf = (article) => `${article.signature.text}\n${article.signature.cells.join('|')}`;
const titleOf = (article) => article.heading.normalize('NFKC').replace(/^\D*\d+-\d+-\d+-\d+\s*/u, '').replace(/\s/gu, '');

const sentencesOf = (article) => article.signature.text.split(/[。\n]/u).filter((x) => x.length >= MIN_SENTENCE_CHARS);

/**
 * 旧条の文が 2 本以上の条に分かれて残っていれば、その番号を返す（1 本の条で足りるなら分割ではない）。
 * 旧版の時点で別の条にもあった文は数えない（「設計図書によらなければならない」などの定型文を分割先と取り違えるため）。
 */
function splitTargets(number, article, before, after) {
  const others = [...before].filter(([other]) => other !== number).map(([, other]) => other.signature.text);
  const sentences = sentencesOf(article).filter((x) => !others.some((text) => text.includes(x)));
  if (sentences.length < 2) return [];
  const hits = [...after].map(([number, next]) => ({ number, found: sentences.filter((x) => next.signature.text.includes(x)) })).filter((x) => x.found.length);
  if (hits.length < 2 || hits.some((x) => x.found.length === sentences.length)) return [];
  const covered = new Set(hits.flatMap((x) => x.found));
  return covered.size / sentences.length >= SPLIT_COVERAGE ? hits.map((x) => x.number) : [];
}

/**
 * @param {Map<string, string|null>} oldChapters 章 ID → Markdown（読めなかった章は null）
 * @param {Map<string, string|null>} newChapters
 * @returns {{ articles: Map<string, { state: 'same'|'changed'|'moved'|'split'|'unidentified'|'removed'|'added', to?: string|string[], title: string }>, compared: number, failedChapters: string[] }}
 */
export function diffEditions(oldChapters, newChapters) {
  const failedChapters = [...new Set([...oldChapters, ...newChapters].filter(([, markdown]) => markdown === null).map(([id]) => id))];
  const collect = (chapters) => new Map([...chapters]
    .filter(([id]) => !failedChapters.includes(id))
    .flatMap(([, markdown]) => [...splitArticles(markdown)]));
  const before = collect(oldChapters);
  const after = collect(newChapters);
  const isSame = (number) => before.has(number) && after.has(number)
    && contentOf(before.get(number)) === contentOf(after.get(number)) && titleOf(before.get(number)) === titleOf(after.get(number));

  // 移動の候補は、同じ番号のまま残った条を除いた新版の条のうち、本文が一致する 1 本だけ
  const byContent = new Map();
  for (const [number, article] of after) {
    if (isSame(number) || article.signature.text.length < MIN_MOVE_CHARS) continue;
    const content = contentOf(article);
    byContent.set(content, [...(byContent.get(content) ?? []), number]);
  }
  const articles = new Map();
  const movedTo = new Set();
  for (const [number, article] of before) {
    const title = article.heading;
    const candidates = (byContent.get(contentOf(article)) ?? []).filter((to) => to !== number);
    let to;
    if (isSame(number)) articles.set(number, { state: 'same', title });
    else if (candidates.length === 1) {
      articles.set(number, { state: 'moved', to: candidates[0], title });
      movedTo.add(candidates[0]);
    } else if (candidates.length > 1) {
      // 同じ本文の条が複数あり、どれが移動先か決められない。推測で 1 本に絞らない
      articles.set(number, { state: 'unidentified', to: candidates, title });
    } else if ((to = splitTargets(number, article, before, after)).length) {
      articles.set(number, { state: 'split', to, title });
      for (const target of to) movedTo.add(target);
    } else articles.set(number, { state: after.has(number) ? 'changed' : 'removed', title });
  }
  for (const [number, article] of after) {
    if (!before.has(number) && !movedTo.has(number)) articles.set(number, { state: 'added', title: article.heading });
  }
  return { articles, compared: before.size, failedChapters };
}

const NUMBER = /\d+-\d+-\d+-\d+/gu;

/**
 * 記事 1 本から、文書 document への参照を拾う。条は #アンカー、無ければリンクの文字の条番号で特定する。
 * @returns {Array<{ href: string, line: number, question: number|null, articles: string[], scope: string }>}
 */
export function standardReferences(mdx, document) {
  const link = new RegExp(`\\[([^\\]]*)\\]\\((?:https?://(?:www\\.)?doboku-note\\.com)?(/standards/${document}/(\\d+-\\d+(?:-\\d+)?)(?:#([^)\\s]+))?)\\)`, 'gu');
  const references = [];
  let question = null;
  mdx.split('\n').forEach((text, index) => {
    const heading = /^## +(?:問題 No\.(\d+))?/u.exec(text);
    if (heading) question = heading[1] ? Number(heading[1]) : null;
    for (const [, label, href, scope, anchor] of text.matchAll(link)) {
      const articles = (anchor ?? '').match(/^\d+-\d+-\d+-\d+/u) ?? label.match(NUMBER) ?? [];
      references.push({ href, line: index + 1, question, articles: [...articles], scope });
    }
  });
  return references;
}

const REASON = {
  changed: () => '条の本文か題名が変わった',
  moved: (entry) => `条番号が ${entry.to} へ移った可能性`,
  split: (entry) => `条が ${entry.to.join('・')} に分かれた可能性`,
  unidentified: (entry) => `同じ本文の条が ${entry.to.join('・')} にあり、移動先を決められない（未同定）`,
  removed: () => '条が無くなった（削除か、内容を変えて移動）',
};

/** 参照 1 本が読み直しの対象なら理由を返す。条を特定できない参照は、範囲内で変わった条の数を示す。 */
export function referenceImpact(reference, { articles, failedChapters }) {
  const chapterId = reference.scope.split('-').slice(0, 2).join('-');
  if (failedChapters.includes(chapterId)) return { kind: 'unread', reasons: ['章を読めず、比べていない'] };
  if (reference.articles.length) {
    const reasons = reference.articles.flatMap((number) => {
      const entry = articles.get(number);
      if (!entry) return [`${number}: 旧版に条が見つからない`];
      return REASON[entry.state] ? [`${number}: ${REASON[entry.state](entry)}`] : [];
    });
    return reasons.length ? { kind: 'article', reasons } : null;
  }
  const touched = [...articles].filter(([number, entry]) => number.startsWith(`${reference.scope}-`) && entry.state !== 'same');
  return touched.length ? { kind: 'scope', reasons: [`${reference.scope} の中で ${touched.length} 条が変わった（リンクに条番号が無く、対象の条は本文で確かめる）`] } : null;
}
