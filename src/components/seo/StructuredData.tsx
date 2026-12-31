import type { DocMeta } from "@/lib/docs";
import { inlinePlainText } from "@/lib/inline-links";

import { AUTHOR } from "@/config/author";
import { CEM_KEYWORD_SET } from "@/config/cem-keyword-set.mjs";
import { CONTACT_EMAIL, SITE_ORIGIN } from "@/config/site-identity.mjs";
import { getCategoryBySlug, getCategoryHubPath, getCategoryLabel } from '@/lib/categories';
import { categoryBreadcrumbHead } from '@/lib/category-breadcrumb';
import { getPublicDocPath } from '@/lib/content-routes';
import { handbookOfDoc, handbookPath } from '@/lib/practice-handbook';
import { normalizeFaqs, type DocFaq } from '@/lib/doc-faqs';
import { docLatestAt, docPublishedAt } from '@/lib/doc-dates';
import { getOgpImageUrl } from '@/lib/r2-image-loader';
import { getSitePhotoUrl } from '@/lib/site-thumbnail';
import { qualificationLabel } from "@/lib/qualification-names";

// キーワード集を持つ資格。名前は registry の正式名から作る（総監だけ版の年を付ける）
const KEYWORD_SET_EDITION: Readonly<Record<string, string>> = {
  "pe-comprehensive-management": ` ${CEM_KEYWORD_SET.year}`,
  "civil-construction-1": "",
  "civil-construction-2": "",
};
const keywordSetName = (category: string | undefined): string =>
  category && category in KEYWORD_SET_EDITION
    ? `${qualificationLabel(category)} キーワード集${KEYWORD_SET_EDITION[category]}`
    : "土木系資格試験 キーワード集";

interface StructuredDataProps {
  type: "article" | "website" | "organization";
  docMeta?: DocMeta;
}

function generateBreadcrumbSchema(
  meta: DocMeta,
  baseUrl: string
) {
  const category = meta.category;

  // 先頭の段（ホームと、資格試験なら領域の入口）は記事の見出しのパンくずと同じ規則（src/lib/category-breadcrumb.ts）
  const items: object[] = categoryBreadcrumbHead(category).map((crumb, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: crumb.label,
    item: crumb.href === "/" ? baseUrl : `${baseUrl}${crumb.href}`,
  }));

  if (category) {
    items.push({
      "@type": "ListItem",
      position: items.length + 1,
      name: getCategoryLabel(category),
      item: `${baseUrl}${getCategoryHubPath(category)}`,
    });
  }

  // 手引き（道路・河川）に入る実務記事は、画面のパンくずと同じく手引きの段を入れる
  const handbook = handbookOfDoc(meta.slug)?.handbook;
  if (handbook) {
    items.push({
      "@type": "ListItem",
      position: items.length + 1,
      name: handbook.title,
      item: `${baseUrl}${handbookPath(handbook)}`,
    });
  }

  items.push({
    "@type": "ListItem",
    position: items.length + 1,
    name: meta.title,
  });

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items,
  };
}

function isKeywordPage(meta: DocMeta): boolean {
  return meta.group === "keyword" || (meta.tags || []).includes("keyword");
}

function generateDefinedTermSchema(meta: DocMeta, baseUrl: string) {
  const slug = meta.slug;
  const category = meta.category;

  return {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: meta.title,
    description: meta.description || meta.title,
    url: `${baseUrl}${getPublicDocPath(slug)}`,
    inDefinedTermSet: {
      "@type": "DefinedTermSet",
      name: keywordSetName(category),
      url: category === "pe-comprehensive-management"
        ? `${baseUrl}${getPublicDocPath(CEM_KEYWORD_SET.articleSlug)}`
        : `${baseUrl}${getCategoryHubPath(category || 'uncategorized')}`,
    },
    inLanguage: "ja-JP",
  };
}

function isExamQuizPage(meta: DocMeta): boolean {
  const tags = meta.tags || [];
  return tags.includes("past-questions");
}

// 構造化データの対象資格名。資格カテゴリの名前は categories.json（qualification-registry.json の正式名を
// npm run sync-qualification-names が書く）から引き、ここに資格名を写さない
function getExamName(category: string | undefined): string {
  return (category && getCategoryBySlug(category)?.label) || "土木系資格試験";
}

function generateFAQSchema(faqs: DocFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((entry) => ({
      "@type": "Question",
      name: entry.q,
      acceptedAnswer: {
        "@type": "Answer",
        // 回答の [題](URL)・**太字** は記法を外した文だけを渡す
        text: inlinePlainText(entry.a),
      },
    })),
    inLanguage: "ja-JP",
  };
}

function generateQuizSchema(meta: DocMeta, baseUrl: string) {
  const slug = meta.slug;
  return {
    "@context": "https://schema.org",
    "@type": "Quiz",
    name: meta.title,
    about: {
      "@type": "Thing",
      name: getExamName(meta.category),
    },
    educationalLevel: "Professional",
    inLanguage: "ja-JP",
    provider: {
      "@type": "Organization",
      name: "doboku-note",
    },
    url: `${baseUrl}${getPublicDocPath(slug)}`,
    learningResourceType: "Practice",
  };
}

export default function StructuredData({ type, docMeta }: StructuredDataProps) {
  const generateStructuredData = () => {
    const baseUrl = SITE_ORIGIN;

    switch (type) {
      case "article":
        if (docMeta) {
          const photo = getSitePhotoUrl(docMeta.category, docMeta.slug);
          return {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            // 検索結果用 seoTitle ではなく、ページ上で見える H1 と一致させる。
            headline: docMeta.title,
            description: docMeta.description || docMeta.title,
            author: {
              "@type": "Person",
              name: AUTHOR.name,
              url: AUTHOR.url,
              jobTitle: AUTHOR.jobTitle,
              knowsAbout: AUTHOR.knowsAbout,
            },
            publisher: {
              "@type": "Organization",
              name: "doboku-note",
              logo: { "@type": "ImageObject", url: `${baseUrl}/logo.png`, width: 1254, height: 1254 },
            },
            datePublished: docPublishedAt(docMeta),
            dateModified: docLatestAt(docMeta),
            mainEntityOfPage: {
              "@type": "WebPage",
              "@id": `${baseUrl}${getPublicDocPath(docMeta.slug)}`,
            },
            articleSection: docMeta.category,
            keywords: docMeta.tags?.join(", "),
            // og:image と同じ記事の ogp.png（公開記事は CI が実在を保証）。check-seo-build の jsonld_recommended_missing（1389 件）を解消する
            // 検索結果は画像を正方形に切るので、文字の無い写真も候補に渡す（題が途中で切れた画像を避ける・DN-1576）
            image: photo ? [getOgpImageUrl(docMeta.slug), photo] : getOgpImageUrl(docMeta.slug),
            inLanguage: "ja-JP",
          };
        }

        return null;

      case "website":
        return {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "doboku-note",
          description: "1級土木施工管理技士・技術士の試験対策サイト",
          url: baseUrl,
          potentialAction: {
            "@type": "SearchAction",
            target: `${baseUrl}/search?q={search_term_string}`,
            "query-input": "required name=search_term_string",
          },
        };

      case "organization":
        return {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "doboku-note",
          description:
            "1級土木施工管理技士・技術士の受験者向け技術ノート・試験対策サイト",
          url: baseUrl,
          sameAs: [
            AUTHOR.twitterUrl,
          ],
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            email: CONTACT_EMAIL,
          },
        };

      default:
        return null;
    }
  };

  const structuredData = generateStructuredData();

  if (!structuredData) return null;

  const meta = docMeta;
  const baseUrl = SITE_ORIGIN;

  // Additional schemas for specific page types
  const quizData = meta && isExamQuizPage(meta)
    ? generateQuizSchema(meta, baseUrl)
    : null;

  const definedTermData = meta && isKeywordPage(meta)
    ? generateDefinedTermSchema(meta, baseUrl)
    : null;

  const breadcrumbData =
    type === "article" && meta
      ? generateBreadcrumbSchema(meta, baseUrl)
      : null;

  const faqEntries = meta ? normalizeFaqs(meta.faqs) : [];
  const faqData = faqEntries.length > 0 ? generateFAQSchema(faqEntries) : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData, null, 2),
        }}
      />
      {quizData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(quizData, null, 2),
          }}
        />
      )}
      {definedTermData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(definedTermData, null, 2),
          }}
        />
      )}
      {breadcrumbData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(breadcrumbData, null, 2),
          }}
        />
      )}
      {faqData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqData, null, 2),
          }}
        />
      )}
    </>
  );
}
