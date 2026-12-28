import { type DocMeta } from '@/lib/docs';
import { type DocGroupKey, isCareerDoc } from '@/lib/doc-classifier';
import { type ReferenceItem } from '@/lib/extract-references';
import { type ResolvedPlacement } from '@/lib/affiliate-placement';
import CareerNextStepNav from '@/components/ui/CareerNextStepNav/CareerNextStepNav';
import ExternalReferences from '@/components/ui/ExternalReferences/ExternalReferences';
import ArticleLaws from '@/components/ui/ArticleLaws/ArticleLaws';
import { type ArticleLaw } from '@/lib/article-laws';
import PastExamBacklinks from '@/components/ui/PastExamBacklinks/PastExamBacklinks';
import PeConstructionSubjectLinks from '@/components/ui/PeConstructionSubjectLinks';
import SectionKeywords from '@/components/ui/SectionKeywords';
import PillarNavCard from '@/components/ui/PillarNavCard';
import PillarExamQuestions from '@/components/ui/PillarExamQuestions/PillarExamQuestions';
import RelatedTextbooks from '@/components/ui/RelatedTextbooks/RelatedTextbooks';
import HubCtaBanner from '@/components/ui/HubCtaBanner/HubCtaBanner';
import { type ResolvedHubCta } from '@/lib/hub-cta';
import OffsiteCta from '@/components/ui/OffsiteCta';
import { type OffsiteCtaItem } from '@/lib/offsite-cta';
import TextbookNav from '@/components/ui/TextbookNav/TextbookNav';
import ExamYearNav from '@/components/ui/TextbookNav/ExamYearNav';
import CategoryNavCard from '@/components/ui/CategoryNavCard/CategoryNavCard';
import { categoryNavPlan } from '@/lib/category-nav-plan';
import FAQCard from '@/components/ui/FAQCard/FAQCard';
import SidebarAdBanner from '@/components/ui/SidebarAdBanner/SidebarAdBanner';
import ProgramSplitBanner from '@/components/ui/SidebarAdBanner/ProgramSplitBanner';
import RelatedArticles from '@/components/ui/RelatedArticles';
import TopicHubLinks from '@/components/ui/TopicHubLinks/TopicHubLinks';
import { lawSeriesGroup, resolveArticleEnd } from '@/lib/law-wiring';
import LawPageSections from '@/components/laws/LawPageSections';
import LawStandards from '@/components/laws/LawStandards';
import NextStepNav from '@/components/ui/NextStepNav/NextStepNav';
import AuthorCard from '@/components/ui/AuthorCard/AuthorCard';
import RelatedTools from '@/components/ui/RelatedTools';
import { getRelatedTools } from '@/lib/tools';
import AdSlot from '@/components/ads/AdSlot';
import QualificationBridge from '@/components/ui/QualificationBridge/QualificationBridge';
import { shouldShowQualificationBridge } from '@/config/qualification-bridge';
import ExamStepBridge from '@/components/ui/ExamStepBridge/ExamStepBridge';
import PrimaryNext from '@/components/ui/PrimaryNext/PrimaryNext';
import { resolvePrimaryNext } from '@/lib/primary-next';
import NextInSeries from '@/components/ui/NextInSeries/NextInSeries';
import ExamTopicBridge from '@/components/ui/ExamTopicBridge/ExamTopicBridge';
import { resolveExamTopicQuestion } from '@/lib/exam-topic-bridge';
import { resolveExamStepBridge } from '@/lib/exam-step-bridge';
import { resolveArticleSeriesNav } from '@/lib/next-in-series';
import { resolveNextSteps } from '@/lib/next-step';
import { DISCOVERY_CATEGORIES } from '@/lib/sidebar-discovery';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { isCivilConstructionCategory } from '@/lib/qualification-names';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';

interface ArticleFooterProps {
  readonly imageBanner?: React.ReactNode;
  /** 記事末の転職バナー（config/affiliate-placements.json の article-end のルール。無ければ置かない）。DocPage が解決して渡す */
  readonly endBanner?: ResolvedPlacement | null | undefined;
  /** 記事末バナーに付ける A8 計測ピクセル。本文側で既に 1 発出すページは undefined（1 ページ 1 ピクセル）。 */
  readonly careerPixelSrc?: string | undefined;
  readonly references: ReferenceItem[];
  /** 本文の e-Gov へのリンクから集めた根拠法令（DN-0731）。無ければ出さない */
  readonly laws?: readonly ArticleLaw[];
  readonly category: DocMeta['category'];
  readonly docGroup: DocGroupKey;
  readonly slugStr: string;
  readonly sectionStr: string | undefined;
  readonly meta: DocMeta;
  readonly categoryArticles: DocMeta[];
  /** 全資格・実務を横断した関連記事候補。カテゴリ内ナビとは分離する。 */
  readonly relatedArticles: DocMeta[];
  /** もくじ（L2 索引）タイル。HUB 資格 & 非 career のとき非 null。全 HUB ページの記事末尾に統一表示。 */
  readonly footerMokuji: ResolvedHubCta | null;
  /** 外部チャネル（ココナラ）CTA。高適合ページのみ非空（offsite-cta.ts が解決）。 */
  readonly offsiteCta: readonly OffsiteCtaItem[];
  readonly faqs: { q: string; a: string }[];
  readonly hasCategoryNavCard: boolean;
  /** 記事末の広告を著者情報の前に出す（C3・ad-placement-trials.mjs） */
  readonly adBeforeAuthor?: boolean;
  readonly authorDates: {
    publishedAt?: string;
    updatedAt?: string;
    lastRewrittenAt?: string;
  };
}

/**
 * 記事末セクション（docs/[...slug]/page.tsx から抽出）。
 * category × docGroup ごとに「過去問逆引き／関連テキスト／note CTA／ナビ／FAQ／転職カード／
 * 関連記事／著者」の構成を出し分ける。ロジックは抽出前と不変。
 */
export default function ArticleFooter({
  imageBanner,
  endBanner: endBannerAd = null,
  careerPixelSrc,
  references,
  laws = [],
  category,
  docGroup,
  slugStr,
  sectionStr,
  meta,
  categoryArticles,
  relatedArticles,
  footerMokuji,
  offsiteCta,
  faqs,
  hasCategoryNavCard,
  adBeforeAuthor = false,
  authorDates,
}: ArticleFooterProps) {
  // 記事末の転職広告は小型カード（EXP-043 で B を採用）。2 枚並べ（EXP-048）は本文の枠だけで、記事末は 1 枚。noteの位置・順序・幅は固定する。
  // どのページに出すか（カテゴリ・キャリア記事を除く）は config/affiliate-placements.json の article-end のルールで、DocPage が解決して渡す。
  // pixelSrc は DocPage が渡すときだけ付ける（本文に転職広告が無いページで唯一の発火源＝1 ページ 1 ピクセル）。
  // キャリア記事の記事末は内部導線（CareerNextStepNav）に置き換える（2026-08-21・記事末 975 表示 0 クリック）。
  const isCareer = isCareerDoc(meta);
  const tools = !isCareer && category ? getRelatedTools(category, slugStr) : [];
  const adAfterTools = category === 'civil-practice' && tools.length > 0;
  const multiplex = (
    <div className="mt-10 max-zenn-sp:px-(--article-gutter-sp)"><AdSlot slot="endMultiplex" className={CTA_STACK_CLASS} /></div>
  );
  const examStep = resolveExamStepBridge(category, docGroup, slugStr);
  const examTopic = category === 'civil-practice' ? resolveExamTopicQuestion(slugStr) : null;
  // 記事末の回遊（content-taxonomy.md §6-3）。法令 → テーマ → 関連記事の順に出し、先に出した記事は後ろから外す
  const { lawSiblings, lawTopics, lawPageLinks, lawPage, topicLinks, shownSlugs } = resolveArticleEnd(meta, laws.map((law) => law.lawId), relatedArticles);
  const showSeries = Boolean(slugStr) && !isCareer && docGroup !== 'textbook';
  const seriesOwnGroup = category === 'laws' ? lawSeriesGroup(categoryArticles) : undefined;
  const showNextStep = docGroup === 'guide' && Boolean(category) && !isCareer;
  // 関連記事は、記事末の先の枠（前の記事・次に読む、次のステップ、根拠法令・テーマ）で出した記事を外す。
  // 同じ記事が「次に読む」と関連記事の先頭に 2 度並んでいた（2026-11-26・2級の採点ガイドの「令和8年度 二次の解答例」）
  const series = showSeries ? resolveArticleSeriesNav(category, slugStr, categoryArticles, seriesOwnGroup) : null;
  const nextStepDocs = showNextStep ? resolveNextSteps(category!, categoryArticles, slugStr).flatMap((s) => (s.doc ? [s.doc.slug] : [])) : [];
  // 記事末で 1 件だけ強調する次の学習先。前後の記事・関連記事では同じ記事を重ねない
  const primary = resolvePrimaryNext(meta, categoryArticles, seriesOwnGroup, (slug) => relatedArticles.find((d) => d.slug === slug));
  const primaryNext = 'next' in primary ? primary.next : null;
  const relatedExclude = new Set([...(primaryNext?.doc ? [primaryNext.doc.slug] : []), ...shownSlugs, ...[series?.prev?.slug, series?.next?.slug].filter((s): s is string => Boolean(s)), ...nextStepDocs]);
  const endBanner = endBannerAd ? (
    <ProgramSplitBanner
      alternate={endBannerAd.alternate}
      placement="article-end"
      primary={
        <SidebarAdBanner
          href={endBannerAd.banner.href}
          imageSrc={endBannerAd.banner.imageSrc}
          alt={endBannerAd.banner.alt}
          width={endBannerAd.banner.width}
          height={endBannerAd.banner.height}
          pixelSrc={careerPixelSrc}
          trackLabel={endBannerAd.trackLabel}
          placement="article-end"
        />
      }
    />
  ) : null;

  return (
    <>
      {primaryNext && (
        <div className="mt-8">
          <PrimaryNext next={primaryNext} />
        </div>
      )}
      {slugStr && <ExamYearNav currentSlug={slugStr} categoryArticles={categoryArticles} omit={primaryNext?.doc?.slug} />}
      {/* 前の記事・次に読む 1 本（資格ページと同じ並び＝category-curriculum.json）。教科書・過去問は上の前後ナビが担う */}
      {showSeries && (
        <div className="mt-8">
          <NextInSeries category={category} currentSlug={slugStr} categoryArticles={categoryArticles} ownGroup={seriesOwnGroup} omit={primaryNext?.doc?.slug} />
        </div>
      )}
      {lawPage && <LawPageSections data={lawPage} />}
      {/* 法令ページ → 基準資料（テーマ経由・DN-1221） */}
      {category === 'laws' && (
        <div className="mt-8">
          <LawStandards doc={meta} />
        </div>
      )}
      <RelatedTools tools={tools} />
      {adAfterTools && multiplex}
      {/* 実務記事: 業務経験 → 資格の橋渡し（非受験層の入口・本文には試験文脈を入れない）。どちらも実務記事にだけ出る。
          2026-11-26: 参考資料・根拠法令・転職バナーの下（本文の終わりから約 1,100px）にあり、表示がセッションの 4 分の 1（1,099 / 4,355）
          だったので、前後の記事・関連ツールに続く位置へ上げた。 */}
      {shouldShowQualificationBridge(category, slugStr) && (
        <div className="mt-8">
          <QualificationBridge placement="practice-footer" audience={meta.tags?.includes('地方公共団体') ? 'municipal' : undefined} />
        </div>
      )}
      {/* 実務記事: 読んだ論点が出る 1級土木の過去問を 1 問（exam-topic-bridge.ts）。EXP-012 の橋渡しの下に並べる（2026-11-12〜） */}
      {examTopic && (
        <div className="mt-8">
          <ExamTopicBridge question={examTopic} />
        </div>
      )}
      {/* 参考資料カード（## 参考資料 セクションを抽出したもの。全カテゴリ共通） */}
      {references.length > 0 && (
        <div className="mt-8">
          <ExternalReferences references={references} />
        </div>
      )}
      {/* この記事の根拠法令（本文の e-Gov へのリンクから自動で集める・DN-0731） */}
      {laws.length > 0 && (
        <div className="mt-8">
          <ArticleLaws laws={laws} siblings={lawSiblings} lawTopics={lawTopics} pageLinks={lawPageLinks} />
        </div>
      )}

      {imageBanner}


      {/* PE pillar（5 管理）: この管理の過去問（直近 3 年度の設問へ直接・DN-1220） */}
      {category === 'pe-comprehensive-management' && docGroup === 'pillar' && (
        <div className="mt-8">
          <PillarExamQuestions slug={slugStr} />
        </div>
      )}

      {/* PE keyword: 過去問逆引き + 同セクションキーワード */}
      {category === 'pe-comprehensive-management' && docGroup === 'keyword' && (
        <>
          <div className="mt-8">
            <PastExamBacklinks category={category} currentSlug={slugStr} />
          </div>
          {/* 同セクションのキーワード: モバイル限定（デスクトップではサイドバーの MetaCard で表示済み） */}
          {meta.section && (
            <div className="mt-8 zenn-desktop:hidden">
              <SectionKeywords currentSlug={slugStr} section={meta.section as string} />
            </div>
          )}
          {/* モバイル: 5 管理ピラーナビ（デスクトップではサイドバーで表示済み） */}
          <div className="mt-8 zenn-desktop:hidden">
            <PillarNavCard variant="mobile" currentSection={sectionStr} />
          </div>
        </>
      )}

      {/* PE 建設部門: 84 過去問 ↔ 35 科目キーワード記事の確定的な双方向導線。 */}
      {category === 'pe-construction' && (docGroup === 'pastExam' || docGroup === 'keyword') && (
        <div className="mt-8">
          <PeConstructionSubjectLinks
            currentSlug={slugStr}
            docGroup={docGroup}
            categoryArticles={categoryArticles}
          />
        </div>
      )}

      {/* Civil primary/secondary: 関連テキスト章 (過去問→教材、1級・2級共通) */}
      {isCivilConstructionCategory(category) &&
        (docGroup === 'primary' || docGroup === 'secondary') && (
          <div className="mt-8">
            <RelatedTextbooks currentMeta={meta} categoryArticles={categoryArticles} />
          </div>
        )}

      {/* 技術士第一次試験の過去問: 一次の次は二次（記述式）の入口へ。科目の部門ごとに行き先を分ける（exam-step-bridge.ts）。 */}
      {examStep && (
        <div className="mt-8">
          <ExamStepBridge data={examStep} />
        </div>
      )}

      {/* note 有料マガジン CTA（記事末尾）。全 HUB 資格で「もくじ（L2 索引）」タイル 1 枚に統一（2026-07 統一）。
          個別マガジンタイル（旧・最大 3 誌）は廃止し、個別導線は冒頭/中間 CTA・MDX 内 MagazineCard に一本化。
          文言/価格/リンク先は resolveHubCta が SoT から HTML 駆動（平時=もくじ／直前期=売れ筋商品）。 */}
      {/* もくじタイル（300×250）と転職バナー（300×250）を同寸で横並び。
          片方だけのときは従来どおり中央に 1 枚。高さは items-start で揃えない
          （HubCtaBanner の aspect-6/5 を引き伸ばさないため）。
          justify-center は grid-cols を定義する sm 以上でのみ効かせる — 1 カラムの
          モバイルで付けると暗黙カラムが内容幅に縮み、w-full の子が 18px に潰れる（実測）。 */}
      {footerMokuji && endBanner ? (
        <div className="mt-8 grid items-start gap-4 sm:grid-cols-[300px_300px] sm:justify-center">
          <div className="w-full max-w-[300px]">
            <HubCtaBanner cta={footerMokuji} placement="article-footer" />
          </div>
          <div className="w-full max-w-[300px]">{endBanner}</div>
        </div>
      ) : footerMokuji ? (
        // 1 枚だけのときは転職の横長バナーと同じ幅の横長カード（左に表紙・右に商品名）。幅の正本は cta-stack.ts
        <div className="mt-8 max-zenn-sp:px-(--article-gutter-sp)">
          <div data-cta-stack className={CTA_STACK_CLASS}><HubCtaBanner cta={footerMokuji} placement="article-footer" wide /></div>
        </div>
      ) : endBanner ? (
        <div className="mt-8 flex justify-center">
          <div className="w-full max-w-[300px]">{endBanner}</div>
        </div>
      ) : null}

      {/* キャリア記事: 記事末広告の代わりに内部次行動（柱 + hub）。 */}
      {isCareer && (
        <div className="mt-8">
          <CareerNextStepNav slug={slugStr} />
        </div>
      )}

      {/* 外部チャネル（ココナラ添削）CTA。施工経験記述・総監記述系の高適合ページのみ。
          note もくじ（フル教材）とは別種の「個別添削」「自作キット」導線として並置。listed 商品のみ描画。 */}
      {/* カード型でない区画なので、記事が画面いっぱいになるスマホ幅（≤576px）では記事と同じ余白を付ける（site-visual-review の DN-1109） */}
      <div className="max-zenn-sp:px-(--article-gutter-sp)">
        <OffsiteCta items={offsiteCta} />
      </div>

      {/* Civil 2級 guide（キャリア記事）: 記事末 CTA なし（GKS はサイドバー上部に集約＝1 ページ 1 GKS ピクセル）。
          本文インライン CareerAffiliate（href のみ）は MDX 側で維持。 */}

      {/* 教科書: 前後章ナビ（全資格・textbook_order 順。コンクリート 3 資格の 20 本に無かった・DN-1219） */}
      {docGroup === 'textbook' && (
        <div className="mt-8">
          <TextbookNav currentSlug={slugStr} categoryArticles={categoryArticles} />
        </div>
      )}
      {/* 1級・2級土木: 過去問逆引き（教科書とガイド。ガイドの索引 47 件が未表示だった・DN-1220） */}
      {isCivilConstructionCategory(category) && (docGroup === 'textbook' || docGroup === 'guide') && !isCareer && (
        <div className="mt-8">
          <PastExamBacklinks category={category} currentSlug={slugStr} />
        </div>
      )}

      {/* guide/pillar/secondary/textbook: カテゴリナビカード（モバイル） */}
      {hasCategoryNavCard &&
        category &&
        (DISCOVERY_CATEGORIES.includes(category) || docGroup === 'guide' ||
          docGroup === 'pillar' ||
          docGroup === 'secondary' ||
          docGroup === 'textbook') &&
        // 並べる記事が無い資格・領域（法令・商品の少ない資格のガイド）で空の折りたたみだけが出ていた（2026-11-15）
        categoryNavPlan({ variant: 'mobile', category, currentSlug: slugStr, docGroup, categoryArticles }).length > 0 && (
          /* モバイルでは記事一覧が数千 px になり本文の倍近い高さを占めるため（textbook 実測 5,000px）、
             既定は閉じた details にして、開きたい人だけ展開させる。デスクトップはサイドバーで表示済み。 */
          <Disclosure
            radius="section"
            className="mt-8 zenn-desktop:hidden"
            summaryClassName="text-px-14 font-bold text-(--ink)"
            summary={category === 'civil-practice' ? '関連する実務記事を開く' : 'この資格の記事一覧を開く'}
          >
            <div className="px-3 pb-3">
              <CategoryNavCard
                variant="mobile"
                category={category}
                currentSlug={slugStr}
                docGroup={docGroup}
                categoryArticles={categoryArticles}
              />
            </div>
          </Disclosure>
        )}

      {/* guide（キャリア記事を除く）: 次のステップ導線（演習・テキスト・分野へ）。全ビューポート。
          要点記事の行き止まりを解消し、カテゴリ hub の sec-* アンカー（直前期 note CTA と同居）へ送る。 */}
      {showNextStep && category && (
        <div className="mt-8">
          <NextStepNav category={category} docs={categoryArticles} currentSlug={slugStr} omit={primaryNext?.doc?.slug} />
        </div>
      )}

      {/* よくある質問（frontmatter faqs を持つ記事のみ表示） */}
      {faqs.length > 0 && (
        <div className="mt-8">
          <FAQCard faqs={faqs} />
        </div>
      )}

      {/* 記事末の転職カードは、もくじタイルと並べるため上部（footerMokuji の位置）へ移動した
          （2026-07-28）。FAQ 直後のこの位置には置かない。 */}

      {/* この記事のテーマ（分野・施工管理・法令の軸のテーマへ。他の資格・実務の記事を添える）。キャリア記事には出さない */}
      {topicLinks.length > 0 && (
        <div className="mt-8">
          <TopicHubLinks links={topicLinks} />
        </div>
      )}

      {/* 関連記事（全記事共通・記事末 AuthorCard の前）。関連 2 件未満なら自動で非表示。上の 2 枚で出した記事は外す */}
      <div className="mt-8">
        <RelatedArticles currentMeta={meta} categoryArticles={relatedArticles} exclude={relatedExclude} />
      </div>

      {/* 執筆者・最終更新日（全記事共通・E-A-T 強化） */}
      {!adAfterTools && adBeforeAuthor && multiplex}
      <AuthorCard {...authorDates} />
      {!adAfterTools && !adBeforeAuthor && multiplex}
    </>
  );
}
