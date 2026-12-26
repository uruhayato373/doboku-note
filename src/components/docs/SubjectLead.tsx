import Link from 'next/link';
import { getPublicDocPath } from '@/lib/content-routes';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { buildMagazineUrl, getMagazine, type MagazineId } from '@/lib/note-magazines';
import { SUBJECT_LEAD_ENABLED, subjectLeadTargets } from '@/lib/subject-lead-experiment.mjs';

/**
 * 道路・土質及び基礎の記事の冒頭に置く「この科目の過去問と答案例」（DN-1437）。
 * 両方の案のページに計測の印（data-subject-lead-page）を置き、案内は lead の案だけに globals.css が見せる。
 */
export default function SubjectLead({ slug, withProduct = true, enabled = SUBJECT_LEAD_ENABLED }: { readonly slug: string; readonly withProduct?: boolean; readonly enabled?: boolean }) {
  const target = enabled ? subjectLeadTargets(slug) : null;
  const magazine = target ? getMagazine(target.magazineId as MagazineId) : null;
  if (!target || !magazine) return null;
  const link = 'focus-ring flex min-h-11 items-center font-bold text-(--accent) underline';
  return (
    <div data-subject-lead-page={target.subject}>
      <nav data-subject-lead-arm="lead" aria-label="この科目の過去問と答案例" className="mb-6 rounded-card-content border border-(--rule-soft) p-4 dark:border-(--rule-soft)">
        <p className="text-sm font-bold text-(--ink)">{target.label}の{withProduct ? '過去問と答案例' : '過去問'}を見る</p>
        <Link className={link} href={getPublicDocPath(target.pastExamSlug)} data-cta="nav" data-cta-label="subject-lead-past-exam" data-cta-placement="subject-lead">
          令和{Number(target.year!.slice(1))}年度の{target.label}の過去問（無料）
        </Link>
        {withProduct && <a className={link} href={buildMagazineUrl(magazine, `subject-lead-${target.subject}`)} target="_blank" rel={NOTE_LINK_REL}
          data-cta="note" data-cta-label={`${magazine.id}:subject-lead-${target.subject}`} data-cta-placement="subject-lead">
          {target.label}の答案例を note で確かめる ↗
        </a>}
      </nav>
    </div>
  );
}
