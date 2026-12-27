import TitleText from '@/components/ui/TitleText/TitleText';
import StudyRoutes from './StudyRoutes';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Breadcrumb from '@/components/ui/Breadcrumb/Breadcrumb';
import PageShell from '@/components/layout/PageShell';
import TwoColumnShell from '@/components/layout/TwoColumnShell';
import { getCategoryBySlug, getCategoryHubPath } from '@/lib/categories';
import { getDocsMetaByCategory } from '@/lib/docs';
import HubStructuredData from '@/components/seo/HubStructuredData';
import { groupDocs } from '@/lib/category-groups';
import { DocCard, DocSection } from '@/components/category/CategorySections';
import { PopularShowcase, PopularRanking } from '@/components/category/PopularSections';
import { getPopularDocs } from '@/lib/popular';
import { limitFeedAds } from '@/lib/feed-ads-budget';
import { usesAdPlacement } from '@/lib/ad-placement-trials.mjs';
import { categorySidebarContinuation } from '@/lib/category-sidebar-continuation';
import RailStack from '@/components/ui/RailStack/RailStack';
import RailFollow from '@/components/ui/RailFollow/RailFollow';
import {
  CivilConstructionView,
  ConcreteView,
  PracticeView,
  PeFirstStageView,
  PeComprehensiveView,
  PeConstructionView,
} from '@/components/category/CategoryViews';
import HubCtaBanner from '@/components/ui/HubCtaBanner/HubCtaBanner';
import AuthorProfile from '@/components/ui/AuthorProfile/AuthorProfile';
import { resolveHubCta } from '@/lib/hub-cta';
import { resolveOffsiteCta } from '@/lib/offsite-cta';
import { buildLearningCatalog } from '@/lib/learning-catalog';
import { categoryBreadcrumbHead } from '@/lib/category-breadcrumb';
import OffsiteCta from '@/components/ui/OffsiteCta/OffsiteCta';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';
import ResponsiveAffiliateBanner from '@/components/ui/SidebarAdBanner/ResponsiveAffiliateBanner';
import ProgramSplitBanner from '@/components/ui/SidebarAdBanner/ProgramSplitBanner';
import { pixelFor, resolvePlacements } from '@/lib/affiliate-placement';
import ResumeSlot from '@/components/resume/ResumeSlot';
import { resumeQuizzes } from '@/lib/resume/quizzes';
import CategoryJumpNav from '@/components/category/CategoryJumpNav';
import CategoryStudyNav from '@/components/category/CategoryStudyNav';
import CategoryTopics from '@/components/category/CategoryTopics';
import { SidebarProduct } from '@/components/ui/SidebarDiscovery';
import { ConcreteEngineerStudy, ConcreteEngineerProduct, ConcreteEngineerRelated } from '@/components/category/ConcreteEngineerResources';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import SectionAdBreak from '@/components/ui/SectionAdBreak/SectionAdBreak';

// グループ化レイアウトは categories.json の layout.view を持つカテゴリだけ（持たないものはフラットグリッド・DN-0793）

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cat = getCategoryBySlug(slug);

  if (!cat) {
    notFound();
  }

  if (usesAdPlacement('category-feed', { slug: `category:${slug}` })) limitFeedAds(1);

  const allDocs = await getDocsMetaByCategory(slug);
  const docs = allDocs.filter(d => d.published !== false && !d.tags?.includes('模範論文') && !d.hideFromCategory);

  const view = cat?.layout?.view;
  const groups = view ? groupDocs(docs, slug) : null;

  // よく読まれている記事（GA4 実アクセス上位・直近 28 日）。特集ショーケース top3 ＋ サイドバー人気ランキング top5。
  // 計測実績のある記事のみ・データ未生成や該当なしは空配列＝各コンポーネントで graceful 非表示。
  const popularDocs = getPopularDocs(docs, 5);

  // 転職アフィリ（資格別セグメント）。PC は右サイドバー、モバイルは記事カードの隙間（グループ境界）に置く。
  // どの案件を出すかは config/affiliate-placements.json のルール（資格トップのサイドバーとモバイルに 1 枠ずつ）。
  // ピクセルは PC サイドバー側だけ（cta-placements の pixelPriority。モバイルは href のみ）。
  const placements = resolvePlacements({ pageKind: 'category', category: slug });
  const sidebarAd = placements['category-sidebar'] ?? null;
  const mobileAd = placements['category-mobile'] ?? null;
  const sidebarPixel = pixelFor(placements, sidebarAd ? ['category-sidebar'] : []);
  // note CTA（資格別リッチ背景×HTML文字）。幅広面はもくじへ集約、直前期は特定商品へ直リンク。
  // 本文・PC サイドバー・モバイルの 3 面に同一内容を出し、utm で面分離する（旧 上位3誌直リンクを廃止し
  // 「もくじ集約」に一本化・2026-07）。HUB 非対応資格（concrete/一次）は null → 非表示。
  // note もくじ CTA は面ごとに 1 つずつ（重複回避）: PC=右サイドバー（hubCtaSidebar）／モバイル=見出し直後
  // （hubCtaMobile）。2026-07-06 は「記事一覧の手前に販売タイルを割り込ませない」で最下部に置いたが、
  // SNS から着地する入口でスマホの note 導線が最下部（86〜89%）・転職広告が先になっていたため、
  // 2026-09-27（DN-0364）に見出し直後へ移した。utm で面分離。
  const hubCtaSidebar = resolveHubCta(slug, { utmSuffix: 'sb' });
  const hubCtaMobile = resolveHubCta(slug, { utmSuffix: 'mob' });
  // ココナラ（自社出品・A8 経由）。記事末尾と同じ部品で、資格トップでは見出し直後に出す。
  const offsiteCta = resolveOffsiteCta(slug);
  // 資格トップの商品の枠は 1 枚だけなので、この資格の教材の全部は /links の資格別の節で見せる（教材が 1 つも無い資格には出さない）
  const learning = buildLearningCatalog().find((exam) => exam.id === slug);
  const hasLearningList = Boolean(learning && learning.materials.length + learning.support.length > 0);
  // もくじタイルを持たない資格のうち、スマホで note 商品を見出し直後へ出す資格（それ以外は一覧の最下部）。
  // 主任技士は資格トップが直前期の入口で、最下部だと本試験までに読まれない（DN-0703）。
  const productFirstOnMobile = slug === 'concrete-chief-engineer' && !hubCtaMobile;
  // スマホで note が一覧の最下部に出る資格（もくじタイルが無く、見出し直後にも出さない）は、転職広告を一覧の途中に挟むと
  // note より先になる（2026-10-31 の撮影: コンクリート系・舗装・測量・RCCM・技術士一次で広告 約 1,000px／note 1,700〜4,500px）。
  // その資格は転職広告を note の後ろ（最下部）へ回す。
  const mobileAdsAfterNote = !hubCtaMobile && !productFirstOnMobile;
  // モバイル本文中の visible バナー（pixelSrc を渡さない＝PC サイドバー側が唯一の発火源）。
  // 各案件を 1 枚ずつの node にしてビューのグループ境界に分散配置する（カードの隙間に「両方」）。
  const mobileSplit = mobileAd ? (
    <ProgramSplitBanner
      alternate={mobileAd.alternate}
      placement="category-mobile"
      primary={
        <ResponsiveAffiliateBanner placement={mobileAd} withPixel={false} only="mobile" />
      }
    />
  ) : null;
  const mobileCareerAds = mobileAd
    ? [
        <div key={mobileAd.ruleId} data-cta-stack className={`zenn-desktop:hidden my-10 ${CTA_STACK_CLASS}`}>
          {mobileSplit}
        </div>,
      ]
    : [];

  // 右サイドバー（PC ≥993px・TwoColumnShell の aside prop へ渡す）。上から
  // 技士は学習→教材→関連リンクを先頭にまとめる。他資格は演習・復習ナビ。
  // note（もくじ CTA か商品・PC 唯一の note 面・utm -sb）→ 運営者プロフィール（E-E-A-T）→
  // 転職アフィリ（当ページ唯一のピクセル発火源）→ 人気記事ランキング。
  // 2026-10-31: 本番の配置の撮影で、総監・建設部門・1 級・2 級は転職広告（385〜640px）が note もくじ（1,300〜1,600px）より上、
  // 他の資格は note のバナーと転職広告が 10px ほどで接していた。学習のページは note を主導線にする方針（affiliate-operations.md §6）
  // に合わせて note を先に出し、運営者プロフィールを挟んで転職広告を置く。
  // 本文の区画の切れ目（SectionAdBreak）。スマホの 1 つ目に転職バナー。AdSense は自動広告に任せる（2026-11-23）。
  // note が一覧の下にある資格（mobileAdsAfterNote）は、スマホでは切れ目に転職を出さない（最下部へ回す）。
  const mobileAffiliate = mobileSplit && !mobileAdsAfterNote ? (
    <div data-cta-stack className={CTA_STACK_CLASS}>{mobileSplit}</div>
  ) : null;
  const sectionBreaks = [
    <SectionAdBreak key="section-break-1" mobile={mobileAffiliate} />,
  ];
  // 上の束の下に、人気・新着の記事と転職バナーの組を並べる（記事数が少ない資格は 0 組。DN-1218 段 3）。
  const railGroups = categorySidebarContinuation(docs, popularDocs);
  const categorySidebar = (
    <RailStack
      groups={railGroups}
      follow={<RailFollow />}
      data={{ 'data-category-sidebar': '' }}
      items={[
        ...(slug === 'concrete-engineer'
          ? [
              { kind: 'nav' as const, node: <ConcreteEngineerStudy /> },
              // 台帳（site-cta-surfaces.json）でもくじタイルが出る間は、計算・JIS 演習の単品を重ねない
              { kind: 'note' as const, node: !hubCtaSidebar && <ConcreteEngineerProduct placement="category-sidebar" /> },
              { kind: 'nav' as const, node: <ConcreteEngineerRelated /> },
            ]
          : [{ kind: 'nav' as const, node: <CategoryStudyNav category={slug} /> }]),
        { kind: 'note', node: slug !== 'concrete-engineer' && !hubCtaSidebar && <SidebarProduct category={slug} placement="category-sidebar" /> },
        { kind: 'note', node: hubCtaSidebar && <HubCtaBanner cta={hubCtaSidebar} placement="category-sidebar" /> },
        { kind: 'author', node: <AuthorProfile variant="sidebar" /> },
        { kind: 'career', node: sidebarAd && (
          <ProgramSplitBanner
            alternate={sidebarAd.alternate}
            placement="category-sidebar"
            primary={
              <ResponsiveAffiliateBanner placement={sidebarAd} withPixel={sidebarPixel?.slot === 'category-sidebar'} only="pc" />
            }
          />
        ) },
        { kind: 'nav', node: popularDocs.length > 0 && <PopularRanking items={popularDocs} /> },
      ]}
    />
  );

  return (
    <PageShell variant="article">
        <HubStructuredData path={getCategoryHubPath(slug)} name={cat.label} description={cat.description ?? cat.subtitle} docs={docs} />
        {/* 学習の入口を本文と右列の先頭に置く。note CTA はモバイルでは記事一覧の下に表示。 */}
        <TwoColumnShell gutter="default" mainClassName="pt-8 sm:pt-10 pb-10" stretchAside aside={categorySidebar}>
            {/* 左メインカラム全体を 1 枚の白カードに統一（グレー地に白サーフェス・角丸ゼロの
                エディトリアル面）。見出し・人気記事・各セクションを同一カード内に載せ、内側は
                リスト/テーブル/フラットタイルで構成してカード内カードを避ける（2026-07 A-1）。 */}
            <MetaCard padding="none" as="div" className="px-5 sm:px-8 lg:px-10 pb-8 sm:pb-10">
            {/* カテゴリ見出し（縮小版・H1/パンくず/説明は SEO のため維持。CATEGORY チップは
                パンくずと重複のため削除） */}
            <div className="pt-6 sm:pt-8 pb-5 border-b border-(--rule-soft)">
              <Breadcrumb
                className="mb-2"
                items={[
                  // 資格試験の資格は「ホーム › 資格試験 › 資格名」。実務・法令は 2 段（src/lib/category-breadcrumb.ts）
                  ...categoryBreadcrumbHead(slug),
                  { label: cat.label },
                ]}
              />
              <h1 className="font-serif font-bold text-balance [word-break:auto-phrase] tracking-tight text-(--ink) text-px-24 sm:text-px-28 leading-[1.3] mb-2">
                <TitleText>{cat.label}</TitleText>
              </h1>
              <p className="text-px-15 leading-[1.8] text-pretty [word-break:auto-phrase] text-(--ink-body) max-w-[60ch]">{cat.subtitle}</p>
            </div>
            {cat.area === 'exam' && <ResumeSlot category={slug} quizzes={resumeQuizzes(slug)} className="pt-4" />}
            <CategoryJumpNav category={slug} />
            <StudyRoutes category={slug} />
            {hubCtaMobile && (
              // 幅はココナラ・転職バナーとそろえる（src/lib/cta-stack.ts）。360px の中央寄せはタブレット幅で下のココナラ（全幅）とずれた
              <div data-cta-stack className={`zenn-desktop:hidden mt-6 ${CTA_STACK_CLASS}`}>
                <HubCtaBanner cta={hubCtaMobile} placement="category-mobile" wide />
              </div>
            )}
            {productFirstOnMobile && (
              <div data-cta-stack className={`zenn-desktop:hidden mt-6 ${CTA_STACK_CLASS}`}>
                <SidebarProduct category={slug} placement="category-mobile" />
              </div>
            )}
            <OffsiteCta items={offsiteCta} />
            {hasLearningList && (
              <p className="mt-4 text-sm" data-cta="nav" data-cta-label="category-links-hub">
                <Link href={`/links#exam-${slug}`} className="focus-ring inline-flex min-h-11 items-center font-bold text-(--accent) hover:underline">
                  この資格の教材一覧を見る
                </Link>
              </p>
            )}
            <div className="pt-8 text-px-17 leading-[1.9]">
          {docs.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-(--ink-muted) text-lg">
                このカテゴリにはまだコンテンツがありません。
              </p>
            </div>
          ) : groups ? (
            <div className="space-y-16">
              {view === 'civil-1' ? (
                <CivilConstructionView category="civil-construction-1" groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'civil-2' ? (
                <CivilConstructionView category="civil-construction-2" groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'pe-first-stage' ? (
                <PeFirstStageView groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'pe-comprehensive' ? (
                <PeComprehensiveView groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'pe-construction' ? (
                <PeConstructionView groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'concrete' ? (
                <ConcreteView groups={groups} sectionBreaks={sectionBreaks} />
              ) : view === 'practice' ? (
                <PracticeView groups={groups} sectionBreaks={sectionBreaks} />
              ) : (
                <>
                  {groups.map(group => (
                    <DocSection key={group.title} group={group} />
                  ))}
                  {/* 専用ビューの無い資格（建築など）も区画の切れ目を出す（スマホは転職枠・2026-10-07・EXP-018／PC は AdSense） */}
                  {sectionBreaks[0]}
                </>
              )}
            </div>
          ) : (
            /* Default flat grid for other categories */
            <>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {docs.map(doc => (
                  <DocCard key={doc.slug} doc={doc} />
                ))}
              </div>
              {sectionBreaks[0]}
            </>
          )}
            {popularDocs.length > 0 && (
              <div className="mt-10"><PopularShowcase items={popularDocs.slice(0, 2)} /></div>
            )}
            {/* 資格 → 横断テーマの向きの回遊（記事 → テーマは記事末の「この記事のテーマ」）。キャリア記事は数えない */}
            <CategoryTopics docs={docs.filter((d) => !d.tags?.includes('career'))} />
            </div>
            </MetaCard>

            {slug === 'concrete-engineer' && <div className="zenn-desktop:hidden mt-8 space-y-3">
              {!hubCtaMobile && <ConcreteEngineerProduct placement="category-mobile" />}
              <ConcreteEngineerRelated />
            </div>}
            {slug !== 'concrete-engineer' && !hubCtaMobile && !productFirstOnMobile && <div className="zenn-desktop:hidden mt-8"><SidebarProduct category={slug} placement="category-mobile" /></div>}
            {mobileAdsAfterNote && mobileCareerAds}
        </TwoColumnShell>
    </PageShell>
  );
}
