import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import { CurriculumSection } from '@/components/category/CurriculumSections';
import docMetaIndex from '@/config/doc-meta-index.json';
import { getPublicDocPath } from '@/lib/content-routes';
import roadmapData from '@/config/pe-construction-roadmap.json';

type RoadmapStep = {
  id: string;
  label: string;
  summary: string;
  docs: string[];
  links?: { href: string; label: string }[];
};
type IndexedDoc = { title: string; shortTitle?: string; published?: boolean };
const docIndex = (docMetaIndex as { docs: Record<string, IndexedDoc> }).docs;
const roadmap = roadmapData as { title: string; description: string; steps: RoadmapStep[] };

/**
 * 建設部門の資格トップの「受かるまでの地図」（DN-1352）。一次 → 必須・選択 → 業務内容の詳細 → 口頭の順に、
 * 段ごとの記事と教材への入口を並べる。段の中身は src/config/pe-construction-roadmap.json（価格は持たない）。
 * 公開されていない記事は出さない（段に何も残らなければ段ごと出さない）。
 */
export default function PeConstructionRoadmap() {
  const steps = roadmap.steps
    .map((step) => {
      const docs = step.docs.flatMap((slug) => {
        const doc = docIndex[slug];
        return doc && doc.published !== false ? [{ slug, title: doc.shortTitle || doc.title }] : [];
      });
      return { ...step, docs, links: step.links ?? [] };
    })
    .filter((step) => step.docs.length + step.links.length > 0);
  if (steps.length === 0) return null;

  return (
    <CurriculumSection id="roadmap" title={roadmap.title} description={roadmap.description}>
      <ol className="space-y-8" data-cta="nav" data-cta-label="pe-construction-roadmap">
        {steps.map((step, index) => (
          <li key={step.id}>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[13px] font-bold tabular-nums text-(--accent)" aria-hidden>
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="font-serif text-[18px] font-black text-(--ink)">{step.label}</h3>
            </div>
            <p className="mt-1 text-[14px] leading-7 text-(--ink-body)">{step.summary}</p>
            <LinkRowList className="mt-2 border-t border-(--rule-soft)">
              {step.docs.map((doc) => (
                <LinkRow
                  key={doc.slug}
                  href={getPublicDocPath(doc.slug)}
                  title={doc.title}
                  tone="ink"
                  arrow
                  data={{ 'data-cta': 'nav', 'data-cta-label': `roadmap-${step.id}` }}
                />
              ))}
              {step.links.map((link) => (
                <LinkRow
                  key={link.href + link.label}
                  href={link.href}
                  title={link.label}
                  tone="ink"
                  arrow
                  data={{ 'data-cta': 'nav', 'data-cta-label': `roadmap-${step.id}` }}
                />
              ))}
            </LinkRowList>
          </li>
        ))}
      </ol>
    </CurriculumSection>
  );
}
