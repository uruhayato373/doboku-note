import type { DocMeta } from '@/lib/docs';

export type DocFaq = { q: string; a: string };

/** frontmatter の faqs（q/a と question/answer の両形式）を q/a に揃え、空の項目を除く。画面と構造化データの共通実装 */
export function normalizeFaqs(faqs: DocMeta['faqs']): DocFaq[] {
  if (!Array.isArray(faqs)) return [];
  return faqs.flatMap((faq) => {
    const q = 'q' in faq ? faq.q : faq.question;
    const a = 'a' in faq ? faq.a : faq.answer;
    return q.trim() && a.trim() ? [{ q, a }] : [];
  });
}
