import type { Metadata } from 'next';
import ToolPageShell from '@/components/tools/ToolPageShell';
import { DEFAULT_OG_IMAGE } from '@/lib/metadata';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';
import { toolByHref } from '@/lib/tools';
import ReadinessCheckClient from './ReadinessCheckClient';

const tool = toolByHref('/tools/readiness-check');
const TITLE = '独学の準備診断｜1級土木・技術士建設部門で最初に学ぶ単元を確かめる';

export const metadata: Metadata = {
  title: TITLE,
  description: tool.desc,
  alternates: { canonical: tool.href },
  openGraph: {
    type: 'website',
    title: TITLE,
    description: tool.desc,
    url: `${SITE_ORIGIN}${tool.href}`,
    siteName: 'doboku-note',
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: '独学の準備診断 — doboku-note' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: tool.desc, images: [DEFAULT_OG_IMAGE] },
};

export default function ReadinessCheckPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="1級土木施工管理技士と技術士（建設部門）の独学を始める人向けに、学習済みの範囲と例題の答えから、最初に学ぶ単元を示します。"
      affiliate={false}
    >
      <ReadinessCheckClient />
    </ToolPageShell>
  );
}
