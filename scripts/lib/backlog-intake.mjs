/**
 * 起票の入口の判定（純関数）。運営者決定「起票は不具合と期日ものだけ」（todo-standards.md §1-3）を、
 * どの経路（file・growth-triage・自動起票・手書き）で積んでも同じ規則で止める。
 * なぜ要るか: 規約が文章だけだったため、2026-11-24〜12-22 の起票 221 枚のうち 130 枚が規約の外だった。
 */
import { DEFECT_KIND } from './backlog-lib.mjs';

/** この日以降に起票されたカードへ check-backlog-schema が当てる。それ以前のカードは返済を求めない。 */
export const INTAKE_FROM = '2026-12-28';

/** 例外の理由（運営者の指示など）を本文に残す行。再発の起こし直しは「再発元」の行で通す。 */
const EXCEPTION = /^\*{0,2}(?:起票の例外\*{0,2}[:：　]\s*\S|再発元\*{0,2}[:：　]\s*\S)/m;

/** @returns {string|null} 起票できない理由。null なら起票してよい */
export function intakeProblem({ kind, due, wait, body }) {
  if (EXCEPTION.test(body ?? '')) return null;
  if (wait === '観測') {
    return '数字を待つだけのカードは起票しない。実装したカードを done --effect-due YYYY-MM-DD で閉じるか、実験の台帳（/nsm-experiment）に判定日を書く';
  }
  if (kind !== DEFECT_KIND && !due) {
    return `[種類:${kind}] で期日が無いものは起票しない（todo-standards.md §1-3）。今直すか、関連するカードへ observe で足すか、月次レビューの「改善の候補」へ回す`;
  }
  return null;
}

const bigrams = (title) => {
  const t = String(title).replace(/[\s（）()「」『』、。・/]/g, '');
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
};

/** 題名が似た未完了のカード（近い順に最大 3 枚）。しきい値は 2026-12-22 の 140 枚で、同じ作業の組が残る値にした。 */
export function similarCards(cards, title, min = 0.3) {
  const a = bigrams(title);
  return cards
    .map((c) => {
      const b = bigrams(c.title);
      const shared = [...a].filter((g) => b.has(g)).length;
      return { id: c.id, title: c.title, score: a.size + b.size ? (2 * shared) / (a.size + b.size) : 0 };
    })
    .filter((c) => c.score >= min)
    .sort((x, y) => y.score - x.score)
    .slice(0, 3);
}
