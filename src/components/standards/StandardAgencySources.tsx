import StandardRegionalRelation, { isStandardBaseDocument } from '@/components/standards/StandardRegionalRelation';
import type { StandardDocument } from '@/lib/standards';

const linkClass = 'inline-flex min-h-11 items-center text-(--accent) underline underline-offset-4';

/**
 * 機関ページの見出しのすぐ下に置く、共通仕様書の公式の原典と国交省版との関係（DN-1519）。
 * 「◯◯地方整備局 共通仕様書」で来た人が、一覧や広告を越えずに原典と本文のある版へ進めるようにする。
 * 国交省の機関ページには関係を出さない（各局の一覧は文書ページに出る）。説明は 60 字以内（check-standards-density）。
 */
export default function StandardAgencySources({ document }: { document: StandardDocument }) {
  return (
    <div data-standards-agency-sources>
      <ul className="flex flex-wrap gap-x-5 text-px-14">
        <li><a href={document.landing} target="_blank" rel="noopener noreferrer" className={linkClass}>公式の原典ページ</a></li>
        {document.sourceUrl && document.sourceKind !== 'html' && (
          <li><a href={document.sourceUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>公式の原本PDF</a></li>
        )}
      </ul>
      {!isStandardBaseDocument(document) && <StandardRegionalRelation document={document} />}
    </div>
  );
}
