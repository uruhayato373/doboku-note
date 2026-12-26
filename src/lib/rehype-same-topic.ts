/**
 * 同じ論点へのリンクを本文に差し込む rehype プラグイン。行き先は生成物 src/config/same-topic-links.json が決める
 * （scripts/build/build-same-topic-links.mjs）。クライアントの JS は増やさない（素の <a>。戻るで元の問へ戻れる）。
 *   q: 各問の解説（<details data-answer>）の末尾。rehypeAnswerReveal より後に置く
 *   s: 教科書の節（H2）の末尾
 */
import type { Element, Root, RootContent } from 'hast';

export type SameTopicLink = readonly [href: string, label: string];
export type SameTopicOptions = { q?: Record<string, SameTopicLink>; s?: Record<string, SameTopicLink> };

function linkNode([href, label]: SameTopicLink, lead: string, placement: string): Element {
  return {
    type: 'element',
    tagName: 'p',
    properties: {},
    children: [
      { type: 'text', value: lead },
      {
        type: 'element',
        tagName: 'a',
        properties: { href, dataCta: 'nav', dataCtaLabel: 'same-topic', dataCtaPlacement: placement },
        children: [{ type: 'text', value: label }],
      },
    ],
  };
}

type Node = { type: string; tagName?: string; name?: string | null; properties?: Record<string, unknown>; attributes?: { name: string }[]; children?: Node[] };

/** MDX に手書きした <details> は JSX（mdxJsxFlowElement）で届くので両方を見る */
const isAnswer = (node: Node) => (node.tagName === 'details' && 'dataAnswer' in (node.properties ?? {}))
  || (node.name === 'details' && Boolean(node.attributes?.some((a) => a.name === 'data-answer')));

function findAnswer(node: Node): Node | null {
  if (isAnswer(node)) return node;
  for (const child of node.children ?? []) {
    const found = findAnswer(child);
    if (found) return found;
  }
  return null;
}

export default function rehypeSameTopic({ q = {}, s = {} }: SameTopicOptions = {}) {
  return (tree: Root) => {
    const out: RootContent[] = [];
    let question: SameTopicLink | undefined;
    let section: SameTopicLink | undefined;
    const endSection = () => {
      if (section) out.push(linkNode(section, 'この節の論点の過去問：', 'textbook-section-end'));
      section = undefined;
    };
    for (const node of tree.children) {
      const id = node.type === 'element' && /^h[23]$/.test(node.tagName) ? String(node.properties?.id ?? '') : '';
      if (id) {
        if (node.type === 'element' && node.tagName === 'h2') {
          endSection();
          section = s[id];
          question = q[id];
        } else {
          question = q[id] ?? question;
        }
      } else if (question) {
        const answer = findAnswer(node as Node);
        if (answer) {
          (answer.children ??= []).push(linkNode(question, '同じ論点の別の年度の問題：', 'question-explanation') as Node);
          question = undefined;
        }
      }
      out.push(node);
    }
    endSection();
    tree.children = out;
  };
}
