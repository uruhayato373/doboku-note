import { SITE_ORIGIN } from "@/config/site-identity.mjs";

/**
 * 無料ツールのページの構造化データ（WebApplication）。過去問の演習ツールは記事（Article）でも一覧（CollectionPage）でも
 * ないので、無料で使える学習用の Web アプリとして出す。記事は StructuredData.tsx、資格の入口は HubStructuredData.tsx。
 * 件数・年度の範囲は呼び出し側が quiz-summary から渡す（ここに数字を書かない）。
 */
export default function ToolStructuredData({
  path,
  name,
  description,
  about,
}: {
  path: string;
  name: string;
  description: string;
  /** 対象の試験名（例: 1級土木施工管理技士 第一次検定） */
  about?: string;
}) {
  const url = `${SITE_ORIGIN}${path}`;
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": url,
    url,
    name,
    description,
    inLanguage: "ja",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "JPY" },
    ...(about ? { about: { "@type": "Thing", name: about } } : {}),
    isPartOf: { "@type": "WebSite", name: "doboku-note", url: SITE_ORIGIN },
    publisher: { "@type": "Organization", name: "doboku-note", url: SITE_ORIGIN },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />;
}
