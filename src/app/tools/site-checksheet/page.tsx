import type { Metadata } from 'next';
import ToolPageShell from '@/components/tools/ToolPageShell';
import { DEFAULT_OG_IMAGE } from '@/lib/metadata';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';
import { toolByHref } from '@/lib/tools';
import SiteChecksheetClient from './SiteChecksheetClient';

const tool = toolByHref('/tools/site-checksheet');
const TITLE = '施工の確認票｜型枠の取り外し・ポンプ圧送・鉄筋継手をA4で印刷';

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
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: '施工の確認票 — doboku-note' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: tool.desc, images: [DEFAULT_OG_IMAGE] },
};

export default function SiteChecksheetPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="型枠・支保の取り外し、コンクリートのポンプ圧送、鉄筋の継手について、条件を選ぶと基準値と根拠を並べた確認票ができます。印刷して現場で書き込んでください。"
      affiliate={false}
    >
      <SiteChecksheetClient />
    </ToolPageShell>
  );
}
