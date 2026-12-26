import RelatedPages from "@/components/ui/RelatedPages/RelatedPages";
import ToolPageShell from "@/components/tools/ToolPageShell";
import type { Metadata } from "next";
import JukenShikakuClient from "./JukenShikakuClient";
import AffiliateSlot from "@/components/ui/AffiliateSlot/AffiliateSlot";
import { DEFAULT_OG_IMAGE } from "@/lib/metadata";
import { SITE_ORIGIN } from "@/config/site-identity.mjs";
import { READING_CONTAINER } from '@/components/layout/container';
import { toolByHref } from "@/lib/tools";

const tool = toolByHref("/tools/juken-shikaku");
const TITLE = `${tool.title}｜土木施工管理技士・コンクリート技士・主任技士・測量士・RCCM`;
const DESCRIPTION = "土木施工管理技士（1級・2級）、コンクリート技士・主任技士、測量士・測量士補の受験資格を条件から確認。提出書類の一覧の印刷、RCCMは申込の経路と書類の確認票。申込期間と公式の窓口もまとめます。";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/juken-shikaku" },
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_ORIGIN}/tools/juken-shikaku`,
    siteName: "doboku-note",
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: "受験資格チェッカー — doboku-note" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [DEFAULT_OG_IMAGE] },
};

export default function JukenShikakuPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead={
        <>
          <strong className="text-(--ink)">土木施工管理技士・コンクリート技士と主任技士・測量士と測量士補</strong>の受験条件を確認し、提出書類と問い合わせ先を1枚にまとめて印刷できます。当てはまらない経歴は判定せず、公式の窓口を案内します。RCCMは判定せず、申込の経路・書類・締切・窓口の確認票を出します。
        </>
      }
      affiliate={false}
    >
      <JukenShikakuClient related={<RelatedPages heading="試験の全体像を知る" links={[{ href: "/exam/civil-construction-1/guide/exam-overview", title: "1級土木 試験概要", description: "受験資格・科目・合格率・日程をまとめて解説" }, { href: "/exam/civil-construction-2/guide/exam-overview", title: "2級土木 試験概要", description: "受験資格・科目・合格率・日程をまとめて解説" }, { href: "/exam/concrete-engineer/guide/difference-chief", title: "コンクリート技士と主任技士の違い", description: "条件の例から受ける区分を選ぶ" }, { href: "/exam/surveyor/guide/overview", title: "測量士・測量士補の試験概要", description: "違い・日程・合格基準" }]} />} />
      {/* 転職の案内（結果の下に 1 枠。案件は配置ルール） */}
      <AffiliateSlot page={{ pageKind: "tool" }} slot="tool-inline" className={`${READING_CONTAINER} pb-10`} />
    </ToolPageShell>
  );
}
