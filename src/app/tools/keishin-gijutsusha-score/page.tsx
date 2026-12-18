import type { Metadata } from "next";
import KeishinGijutsushaClient from "./KeishinGijutsushaClient";
import { DEFAULT_OG_IMAGE } from "@/lib/metadata";
import { SITE_ORIGIN } from "@/config/site-identity.mjs";
import RelatedPages from "@/components/ui/RelatedPages/RelatedPages";
import ToolPageShell from "@/components/tools/ToolPageShell";
import { toolByHref } from "@/lib/tools";

const tool = toolByHref("/tools/keishin-gijutsusha-score");

export const metadata: Metadata = {
  // title template `%s | doboku-note` で自動付与されるため "doboku-note" は重ねない
  title: "経審 技術職員数値の計算ツール｜1級・2級の社員が増えると点数はいくつ上がるか",
  description:
    "経営事項審査（経審）の技術職員数値と評点Z1を、1級監理受講者・1級技術者・監理技術者補佐・基幹技能者・2級・その他の人数から計算。2級の社員が1級を取ったときの増え方も表示。国土交通省の告示・通知に基づく目安で、登録不要・無料。",
  alternates: { canonical: "/tools/keishin-gijutsusha-score" },
  openGraph: {
    type: "website",
    title: tool.title,
    description: "区分ごとの人数から、経審の技術職員数値と評点Z1を計算。資格を取ったときの差も確認できます。",
    url: `${SITE_ORIGIN}/tools/keishin-gijutsusha-score`,
    siteName: "doboku-note",
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: "経審 技術職員数値の計算ツール — doboku-note" }],
  },
  twitter: {
    card: "summary_large_image",
    title: tool.title,
    description: "社員が1級を取ると、経審の技術職員の点数はいくつ増えるか。目安をその場で計算します。",
    images: [DEFAULT_OG_IMAGE],
  },
};

export default function KeishinGijutsushaScorePage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead={
        <>
          資格の区分ごとの人数を入れると、経審の<strong className="text-(--ink)">技術職員数値</strong>と<strong className="text-(--ink)">評点 Z1</strong>を計算します。2級の社員が1級を取ったとき、数値がいくつ増えるかも表示します。結果は<strong className="text-(--ink)">目安</strong>で、実際の点数は審査で決まります。
        </>
      }
    >
      <KeishinGijutsushaClient
        related={
          <RelatedPages
            heading="経審と、資格の取り方を知る"
            links={[
              { href: "/practice/keishin-bidder-qualification", title: "経営事項審査と入札の資格", description: "総合評定値Pの内訳と、技術職員の数え方を解説" },
              { href: "/practice/eigyosho-gijutsusha-shikaku", title: "営業所技術者になれる資格と実務経験", description: "許可と経審で数える資格の範囲を土木系業種ごとに確認" },
              { href: "/exam/civil-construction-1", title: "1級土木施工管理技士 試験対策", description: "第一次検定・第二次検定の過去問と解説" },
              { href: "/exam/civil-construction-2", title: "2級土木施工管理技士 試験対策", description: "社員がまず受ける2級の過去問と解説" },
            ]}
            toolsIndex="現場管理値の計算ツールをまとめて見る"
          />
        }
      />
    </ToolPageShell>
  );
}
