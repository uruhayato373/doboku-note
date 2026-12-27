/**
 * 過去問の「解答・解説」の開閉に目印を付ける rehype プラグイン（2026-11-26）。
 *
 * 本文の <details><summary>解答・解説</summary> と、中の「**正答：3**」の段落を CSS で見分けられるようにする
 * （MDX は書き換えない。summary の文言は AnalyticsProvider の answer_reveal の判定に使っているので変えない）。
 *   - summary が「解答」で始まる details に data-answer を付ける → 押せるボタンの見た目（globals.css）
 *   - その中の、太字の「正答：」で始まる段落に data-answer-key を付ける → 正答のバッジの見た目
 *
 * MDX の <details> は JSX（mdxJsxFlowElement）として届くので、hast の element と両方を見る。
 *
 * gate: true のページ（src/config/answer-gate.json・2026-11-26）は、解説を正答の選択肢の理由だけに絞る。
 *   解答の中の 5 項目の番号つきリストから正答の項目だけを残し（番号は start で保つ）、<ExamPoint> を外して
 *   <answerupsell> を置く（DocPage の components が導線の部品に解決する）。途中式などリスト以外の段落は残す。
 *   正答が番号で取れない・5 項目のリストが無い問題は何も消さない（正答の無い採点対象外の問題など）。
 */
import { adGuard } from '@/config/ad-guard';
import { questionHeadings } from './exam-question-number';
import { visit } from 'unist-util-visit';
import type { Root, Properties } from 'hast';

type JsxAttribute = { type: 'mdxJsxAttribute'; name: string; value?: unknown };
type AnyNode = {
  type: string;
  tagName?: string;
  name?: string | null;
  value?: string;
  properties?: Properties;
  attributes?: JsxAttribute[];
  children?: AnyNode[];
};

const ANSWER_SUMMARY = /^解答/;
const ANSWER_KEY = /^正答\s*[：:]/;

function tagOf(node: AnyNode): string | null {
  if (node.type === 'element') return node.tagName ?? null;
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') return node.name ?? null;
  return null;
}

function textOf(node: AnyNode): string {
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(textOf).join('');
}

function mark(node: AnyNode, name: 'data-answer' | 'data-answer-key'): void {
  if (node.type === 'element') {
    node.properties = { ...(node.properties ?? {}), [name === 'data-answer' ? 'dataAnswer' : 'dataAnswerKey']: '' };
    return;
  }
  node.attributes = [...(node.attributes ?? []), { type: 'mdxJsxAttribute', name, value: '' }];
}

const ANSWER_NUMBER = /^正答\s*[：:]\s*(\d)/;

/** 正答の選択肢の理由だけを残し、ExamPoint を導線に替える。絞れたら true */
function gateAnswer(node: AnyNode, key: AnyNode | undefined): boolean {
  const correct = Number(ANSWER_NUMBER.exec(key ? textOf(key).trim() : '')?.[1] ?? 0);
  if (!correct) return false;
  const children = node.children ?? [];
  const list = children.find((c) => tagOf(c) === 'ol' && (c.children ?? []).filter((li) => tagOf(li) === 'li').length === 5);
  if (!list) return false;
  const items = (list.children ?? []).filter((li) => tagOf(li) === 'li');
  list.children = [items[correct - 1]!];
  if (list.type === 'element') list.properties = { ...(list.properties ?? {}), start: correct };
  else list.attributes = [...(list.attributes ?? []), { type: 'mdxJsxAttribute', name: 'start', value: String(correct) }];
  const upsell: AnyNode = { type: 'element', tagName: 'answerupsell', properties: {}, children: [] };
  const point = children.findIndex((c) => tagOf(c) === 'ExamPoint');
  if (point >= 0) children.splice(point, 1, upsell);
  else children.push(upsell);
  return true;
}

const SKIP_INTENTS = 'google-anno-skip';
const QUESTION_BLOCKS = new Set(['p', 'ol', 'ul', 'table', 'div', 'blockquote', 'pre']);

function addClass(node: AnyNode, name: string): void {
  if (node.type === 'element') {
    const classes = node.properties?.className ?? [];
    node.properties = { ...node.properties, className: [...(Array.isArray(classes) ? classes : [String(classes)]), name] };
    return;
  }
  const attr = node.attributes?.find((a) => a.name === 'className');
  if (!attr) (node.attributes ??= []).push({ type: 'mdxJsxAttribute', name: 'className', value: name });
  else if (typeof attr.value === 'string') attr.value = [attr.value, name].join(' ');
}

/** 本文直下だけを走査する。リストの子もまとめて保護し、解説内のリストや広告枠には触れない。 */
function markQuestions(nodes: AnyNode[]): void {
  let inQuestion = false;
  let compulsory = false;
  let hasSubquestions = false;
  for (const node of nodes) {
    const tag = tagOf(node);
    if (!tag) continue;
    if (tag === 'h2' || tag === 'h3') {
      const text = textOf(node).trim();
      // 総合技術監理の必須科目では、1つの問題が複数の節にまたがる。
      if (tag === 'h2') {
        compulsory = text === '必須科目' || (compulsory && !/解答|論文設計|解説|出典/.test(text));
        // 応用情報の「設問1」配下は「(1)」「空欄 a」なども小問の始まり。
        hasSubquestions = /^設問[0-9０-９]+$/.test(text);
      }
      // 分野別ページでは h3 が年度別ページの h2 と同じ設問番号を持つ。
      inQuestion = compulsory || hasSubquestions || questionHeadings([{ id: '', text, level: 2 }]).length > 0;
      continue;
    }
    if (!inQuestion) continue;
    const paragraph = tag === 'p' ? textOf(node).trim() : '';
    if (tag === 'details' || ANSWER_KEY.test(paragraph) || /^IPA\s*の解答例/.test(paragraph) || paragraph.includes('問題文が掲載されていないため')) {
      inQuestion = false;
      compulsory = false;
      continue;
    }
    if (QUESTION_BLOCKS.has(tag) && !paragraph.startsWith('出典')) addClass(node, SKIP_INTENTS);
  }
}

export type AnswerRevealOptions = { gate?: boolean; questions?: boolean };

export default function rehypeAnswerReveal(options: AnswerRevealOptions = {}) {
  return (tree: Root) => {
    if (options.questions) markQuestions(tree.children as AnyNode[]);
    visit(tree, (raw) => {
      const node = raw as unknown as AnyNode;
      if (tagOf(node) !== 'details') return;
      const children = node.children ?? [];
      const summary = children.find((c) => tagOf(c) === 'summary');
      if (!summary || !ANSWER_SUMMARY.test(textOf(summary).trim())) return;
      mark(node, 'data-answer');
      addClass(node, adGuard('answer'));
      const key = children.find((c) => tagOf(c) === 'p' && ANSWER_KEY.test(textOf(c).trim()));
      if (key) mark(key, 'data-answer-key');
      if (options.gate) gateAnswer(node, key);
    });
  };
}

