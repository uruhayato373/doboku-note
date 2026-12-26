import { TOOLS } from "@/lib/tools";
import PageShell from "@/components/layout/PageShell";
import PageHeader from "@/components/layout/PageHeader";
import SectionBlock from "@/components/layout/SectionBlock";
import LinkTile from "@/components/ui/LinkTile/LinkTile";
import Pill from "@/components/ui/Pill/Pill";
import { BookOpen, FlaskConical, HardHat } from "lucide-react";
import type { Metadata } from "next";
import { DEFAULT_OG_IMAGE } from "@/lib/metadata";
import { SITE_ORIGIN } from "@/config/site-identity.mjs";
import AffiliateSlot from "@/components/ui/AffiliateSlot/AffiliateSlot";

export const metadata: Metadata = {
  title: "無料ツール一覧｜土木・技術士の試験対策",
  description:
    "土木施工管理技士・技術士の受験対策とキャリア整理に使える無料Webツール集。過去問演習、施工経験記述の文字数、受験資格、経験の棚卸しなどをその場で使えます。",
  alternates: { canonical: "/tools" },
  openGraph: {
    type: "website",
    title: "無料ツール一覧｜土木施工管理技士 受験対策 — doboku-note",
    description: "経験記述の文字数チェック・受験資格判定・過去問ミニ演習など、土木施工管理技士の受験対策に使える無料web ツール集。",
    url: `${SITE_ORIGIN}/tools`,
    siteName: "doboku-note",
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: "無料ツール一覧 — doboku-note" }],
  },
};


const TOOL_GROUPS = [
  { id: 'exam', title: '受験・演習・キャリア', icon: BookOpen },
  { id: 'concrete', title: 'コンクリートの計算', icon: FlaskConical }, // qualification-ssot: allow ツール名で資格名ではない
  { id: 'construction', title: '施工・安全・原価', icon: HardHat },
];
const toolGroup = (href: string) => /concrete-|water-content/.test(href) ? 'concrete' : /sling-|trench-|rebar-|cost-|checksheet/.test(href) ? 'construction' : 'exam';
const FLOWS: Record<string, string> = {
  'kakomon-quiz': '年度・問題を選ぶ → 解答・復習', 'pe-first-stage': '科目・年度を選ぶ → 解答・復習', // qualification-ssot: allow 操作手順の説明で資格名ではない
  'juken-shikaku': '資格・経路 → 条件と提出書類', 'career-check': '工種・立場・経験 → 強みの整理',
  'calc-steps': '条件 → 式 → 数値 → 単位 → 丸め',
  'answer-rewrite': '初稿と改稿 → 変更箇所と自己点検',
  'oral-practice': '質問に回答 → 掘り下げ → 振り返り',
  'study-plan': '試験日・学習時間 → 今週の目安',
  'gyoumu-worksheet': '経験を記入 → 面接の想定 → 印刷',
  'lesson-sheets': '教材と用紙を選ぶ → 印刷',
  'keiken-charcount': '答案を入力 → 解答欄との字数比較', 'concrete-time-check': '外気温・時刻 → 時間の限度',
  'concrete-pump-plan': '打込み量・ルート → 台数・圧送距離', 'sling-tension': '荷重・角度 → 張力',
  'trench-legal-check': '深さ・地山 → 確認すべき基準', 'concrete-maturity': '気温・日数 → 積算温度',
  'rebar-splice-check': '径・寸法 → 継手の適合確認', 'cost-structure': '費用の内訳 → 構成比', 'keishin-gijutsusha-score': '資格の区分ごとの人数 → 技術職員数値・評点',
  'water-content': '水セメント比・セメント量 → 水量',
  'site-checksheet': '作業の条件 → 印刷する確認票',
  'readiness-check': '既習の範囲・例題の答え → 最初に学ぶ単元',
};

export default function ToolsIndexPage() {
  return (
    <PageShell variant="default">
      <PageHeader
        variant="band"
        width="860"
        breadcrumb={[{ label: "ホーム", href: "/" }, { label: "無料ツール" }]}
        title="無料ツール"
        lead="受験対策と現場の計算・確認に使える、その場で動く無料ツールをまとめています。すべて登録不要・無料です。"
      />

      <SectionBlock width="860" space="sm">
        <nav aria-label="ツールの用途" className="mb-8 flex flex-wrap gap-3">{TOOL_GROUPS.map(g=><a key={g.id} href={`#tools-${g.id}`} className="focus-ring rounded-card-inline border border-(--rule-soft) px-4 py-3 text-sm text-(--ink)">{g.title}</a>)}</nav>
        {TOOL_GROUPS.map(g => <section key={g.id} id={`tools-${g.id}`} className="mb-10 scroll-mt-24">
          <h2 className="mb-4 flex items-center gap-3 text-xl font-bold text-(--ink)"><g.icon aria-hidden="true" size={24} />{g.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
          {TOOLS.filter(t => toolGroup(t.href) === g.id).map((t) => (
            <LinkTile
              key={t.href}
              href={t.href}
              size="lg"
              eyebrow={<Pill variant="tag" size="xs" className="uppercase tracking-wider">{t.tag}</Pill>}
              title={t.title}
              description={t.desc}
              headingLevel="h3"
            >
              <span className="mt-4 block border-t border-(--rule-soft) pt-3 text-sm font-medium text-(--accent)">{FLOWS[t.href.split('/').at(-1)!]}</span>
            </LinkTile>
          ))}
        </div>
        </section>)}
      </SectionBlock>
      {/* 転職の案内（ページ末に 1 枠。案件は配置ルール）。上のツールの並び（幅 860）と同じ左端にそろえる（2026-10-31 まで幅 760 で中央に寄っていた） */}
      <SectionBlock width="860" space="sm">
        <AffiliateSlot page={{ pageKind: "tool" }} slot="tool-end" className="pb-10" />
      </SectionBlock>
    </PageShell>
  );
}
