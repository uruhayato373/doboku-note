import ts from 'typescript';
import { extractHeadings } from './heading-id.mjs';

// note 導線を静的に描く部品と、導線になるのに要る属性。部品は import 先のファイル名で見分ける。
//   NoteImageCta: 完成画像の CTA
//   QuizNoteProducts: 過去問演習の下の商品カード（src/app/tools/kakomon-quiz/QuizNoteProducts.tsx・サーバー部品で NoteImageCta か <a data-cta="note"> を描く）
const STATIC_NOTE_CTA_COMPONENTS = [
  { module: /^@\/components\/ui\/NoteImageCta\/NoteImageCta$/, required: ['href', 'trackLabel', 'placement'] },
  { module: /(^|\/)QuizNoteProducts$/, required: ['products', 'placement'] },
];

/** toolsのサーバーページ内のnoteリンクを判定する。コメントやclient-onlyは数えない。 */
export function hasStaticToolNoteCta(source) {
  const file = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  if (file.statements.some(s => ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression) && s.expression.text === 'use client')) return false;
  const requiredByName = new Map();
  for (const s of file.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    const kind = STATIC_NOTE_CTA_COMPONENTS.find(c => c.module.test(s.moduleSpecifier.text));
    const name = s.importClause?.name?.text;
    if (kind && name) requiredByName.set(name, kind.required);
  }
  let found = false;
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attrs = node.attributes.properties.filter(ts.isJsxAttribute);
      const attr = name => attrs.find(a => a.name.getText(file) === name);
      const tag = node.tagName.getText(file);
      if (tag === 'a' && attr('data-cta')?.initializer?.text === 'note') found = true;
      if (requiredByName.get(tag)?.every(name => attr(name)?.initializer)) found = true;
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return found;
}

/**
 * note 導線を置かないと決めたツール（パスの完全一致・理由つき）。ここに無いツールは静的な note 導線が必須。
 * 用途に合う公開中の教材ができたら行を消す（DN-1565）。
 */
export const TOOLS_WITHOUT_NOTE_CTA = new Map([
  ['/tools/study-plan', '複数の資格を選ぶ計算ツールで、教材を1つに決められない'],
  ['/tools/trench-legal-check', '現場実務の法令確認ツール。practice と同じく note 導線を置かない'],
]);

/** 商品が「早い位置にある」とみなす本文の割合。 */
export const EARLY_RATIO = 0.5;

const CARD = /<(?:MagazineCard\b[^>]*?\bid=["']([^"']+)["']|NoteLink\b(?=[^>]*\bkind=["']product["']))[^>]*>/g;
// 過去問の設問見出し（## 問題 No.1 ／ ## Ⅰ-1-1 ／ ## II-1）
const QUESTION = /^(?:問題\s*No\.?\s*\d+|[ⅠⅡⅢIVX]+-\d+(?:-\d+)?)(?:\s|$)/;
const MIN_QUESTIONS = 5;

/**
 * 記事の手書き商品カードに、SNS から来た読者が早く着けるか。次のどれかを満たせば ok。
 *   1. カード自体が本文の前半にある
 *   2. 本文の前半に、カードのある節（下位の見出しを含む）へのページ内リンクがある
 *   3. 過去問の本編で、カードが最後の設問より後にある（解答と解説が先。設問の間には商品を挟まない）
 * 描画されない商品（isLive が false）はカードに数えない。
 *
 * @param {string} body frontmatter を除いた本文
 * @param {{ isLive?: (id: string) => boolean, isPastExam?: boolean }} [opts]
 * @returns {{ ok: boolean, note: string }}
 */
export function judgeArticleCards(body, { isLive = () => true, isPastExam = false } = {}) {
  const text = body.replace(/\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->/g, m => ' '.repeat(m.length));
  const cards = [...text.matchAll(CARD)].filter(m => !m[1] || isLive(m[1])).map(m => m.index);
  if (!cards.length) return { ok: false, note: '表示できる商品カードがない（末尾の枠だけ）' };
  const limit = text.length * EARLY_RATIO;
  const pct = at => `${Math.round((at / text.length) * 100)}%`;
  if (cards[0] <= limit) return { ok: true, note: `手書き商品カード ${pct(cards[0])}` };

  // extractHeadings は本文順に返すので、行頭の見出しを同じ順に突き合わせて位置を得る
  let from = 0;
  const heads = extractHeadings(text).map(h => {
    const m = new RegExp(`^#{${h.level}}\\s`, 'gm');
    m.lastIndex = from;
    const at = m.exec(text).index;
    from = at + 1;
    return { ...h, at };
  });
  const sectionEnd = i => heads.slice(i + 1).find(h => h.level <= heads[i].level)?.at ?? text.length;
  for (const m of text.slice(0, limit).matchAll(/\]\(#([^)\s]+)\)/g)) {
    const i = heads.findIndex(h => h.id === decodeURIComponent(m[1]));
    if (i >= 0 && cards.some(at => at > heads[i].at && at < sectionEnd(i))) {
      return { ok: true, note: `${pct(m.index)} の位置から「${heads[i].text}」へのページ内リンク` };
    }
  }

  if (isPastExam) {
    const questions = heads.filter(h => QUESTION.test(h.text));
    if (questions.length >= MIN_QUESTIONS && questions.at(-1).at < cards[0]) {
      return { ok: true, note: `過去問 ${questions.length} 問の解説の後に商品カード` };
    }
  }
  return { ok: false, note: `商品カードが本文後半（${pct(cards[0])}）だけで、前半からのページ内リンクもない` };
}
