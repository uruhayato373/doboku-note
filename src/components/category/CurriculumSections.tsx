import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import { type DocMeta } from '@/lib/docs';
import { type ResolvedCurriculum } from '@/lib/category-curriculum';
import { DocCard, OgpThumbRow } from '@/components/category/CategorySections';
import { getPublicDocPath } from '@/lib/content-routes';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import CardRail from '@/components/ui/CardRail';
import AdSlot from '@/components/ads/AdSlot';
import { withFeedAds } from '@/lib/feed-ads';
import { feedAdBudget } from '@/lib/feed-ads-budget';

// カテゴリページの「体系（受験ガイド / 分野別 / テキスト章）」をテキスト目次調のリストで見せる共有コンポーネント群。
// カード（DocCard）でなくリストにすることで、章立て・出題分野の体系が一目で分かり情報密度を上げる。
// editorial トークンのみ使用（生 hex なし・rounded/shadow 直書きなし）。真実源: .claude/knowledge/design-system/design-system.md §3。

/** 目次リストの1ブロック（見出し＋所属記事）。volume は冊（テキスト2分冊）をまとめる eyebrow。
 *  intro は章の入口に据える「要点」記事（本文 docs の前・「要点」マーカーで区別して表示）。 */
export type CurriculumBlockView = {
  id?: string | undefined;
  label?: string | undefined;
  volume?: string | undefined;
  /** 紙テキストの章番号ラベル（例 "第1章"）。collapsible 章の summary 左に表示。省略時は非表示。 */
  chapterNo?: string | undefined;
  intro?: DocMeta[] | undefined;
  docs: DocMeta[];
};

/** セクション枠（h2 ヘッダ＝既存 DocSection と同一様式・`sec-*` アンカー維持）。 */
export function CurriculumSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string | undefined;
  /** 呼び出し側の互換のため残置（表示はしない）。件数バッジは 2026-07 撤去。 */
  count?: number | undefined;
  children: React.ReactNode;
}) {
  return (
    <section id={`sec-${id}`} className="scroll-mt-24">
      <div className="mb-6">
        <h2 className="font-serif text-px-22 sm:text-px-26 font-black text-(--ink)">{title}</h2>
        {description && <p className="text-px-14 text-(--ink-muted) mt-1">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function CurriculumRow({ doc, marker }: { doc: DocMeta; marker: React.ReactNode }) {
  return (
    <LinkRow
      href={getPublicDocPath(doc.slug)}
      title={doc.shortTitle || doc.title}
      description={doc.subtitle}
      marker={<span className="flex min-w-6 shrink-0 items-center justify-center" aria-hidden>{marker}</span>}
      tone="ink"
      data={{ 'data-cta': 'nav', 'data-cta-label': 'curriculum-list' }}
    />
  );
}

/** 1 ブロック内の行（章頭の要点 → 本文 docs）。開閉カード内・フラット双方で共有。 */
function ChapterRows({ block, numbered, thumbnails, previewFirst = false, adKey }: { block: CurriculumBlockView; numbered: boolean; thumbnails: boolean; previewFirst?: boolean; adKey?: string | undefined }) {
  // 広告は adKey があるとき（畳まれない一覧）だけ。開閉の中身（Disclosure）には置かない
  const budget = adKey ? feedAdBudget() : undefined;
  if (thumbnails) {
    return (
      <div className="nav-list"><ul className="nav-grid" data-cta="nav" data-cta-label="curriculum-thumbs">
        {(budget ? withFeedAds([...(block.intro ?? []), ...block.docs], { key: adKey!, budget }) : [...(block.intro ?? []), ...block.docs].map((item, index) => ({ kind: 'item' as const, item, index }))).map(e => e.kind === 'ad' ? (
          <AdSlot key={e.key} as="li" slot="inFeedThumb" className="border-b border-(--rule-soft) py-4" />
        ) : (
          <OgpThumbRow key={e.item.slug} doc={e.item} headingLevel={block.label ? 'h4' : 'h3'} />
        ))}
      </ul></div>
    );
  }
  return (
    <LinkRowList framed>
      {/* 章の入口: 要点まとめ（本文の前・「要点」マーカーで区別） */}
      {(block.intro ?? []).map((doc) => (
        <CurriculumRow
          key={doc.slug}
          doc={doc}
          marker={<span className="font-mono text-px-10 font-bold text-(--accent)">要点</span>}
        />
      ))}
      {(budget ? withFeedAds(block.docs, { key: adKey!, budget }) : block.docs.map((item, index) => ({ kind: 'item' as const, item, index }))).map(e => {
        if (e.kind === 'ad') return <AdSlot key={e.key} as="li" slot="inFeedText" className="py-2" />;
        const doc = e.item;
        const i = e.index;
        return previewFirst && i === 0 ? (
        <OgpThumbRow key={doc.slug} doc={doc} headingLevel={block.label ? 'h4' : 'h3'} />
      ) : (
        <CurriculumRow
          key={doc.slug}
          doc={doc}
          marker={
            numbered ? (
              <span className="font-mono text-px-11 tabular-nums text-(--ink-muted)">
                {String(i + 1).padStart(2, '0')}
              </span>
            ) : (
              <span className="block h-1.5 w-1.5 rounded-[1px] bg-(--accent) opacity-60" />
            )
          }
        />
        );
      })}
    </LinkRowList>
  );
}

/**
 * ブロック群を目次調リストで描画する。
 * - numbered: 連番マーカー（テキスト章目次）。ブロックごとに 01 から振り直す。
 * - 非 numbered: 小さな四角マーカー（分野別）。
 * - volume が前ブロックと変われば冊 eyebrow を挿入。
 * - collapsible: 章（label あり）を <details> 開閉カードにする。畳めば章タイトルだけが並び「体系が一目」、
 *   開けば章内リストへドリルダウン。JS 不要（ネイティブ details）。FAQCard と同じ group/open パターン。
 */
export function CurriculumList({
  blocks,
  numbered = false,
  collapsible = false,
  thumbnails = false,
  previewFirst = false,
  cardAdKey,
}: {
  blocks: CurriculumBlockView[];
  numbered?: boolean;
  collapsible?: boolean;
  /** 記事選択に OGP と説明を添える。章の順序と見出しは維持する。 */
  thumbnails?: boolean;
  previewFirst?: boolean;
  /** 開閉カードの並びの間にも広告を挟む（実務トップの棚。カードを閉じた一覧には、中の行の広告が無いため） */
  cardAdKey?: string;
}) {
  const visible = blocks.filter((b) => b.docs.length > 0 || (b.intro?.length ?? 0) > 0);
  return (
    <div className={collapsible ? 'space-y-3' : 'space-y-6'}>
      {previewFirst && <nav aria-label="工種から探す" className="flex flex-wrap gap-2">
        {visible.map((block, i) => <a key={i} href={`#practice-field-${i}`} className="focus-ring rounded-card-inline border border-(--rule-soft) bg-(--paper) px-3 py-3 text-sm text-(--ink) hover:bg-(--accent-fill)">{block.label ?? 'その他'}</a>)}
      </nav>}
      {(cardAdKey ? withFeedAds(visible, { key: cardAdKey, first: 5, budget: feedAdBudget() }) : visible.map((item, index) => ({ kind: 'item' as const, item, index }))).map((e) => {
        if (e.kind === 'ad') return <AdSlot key={e.key} as="div" slot="inFeedText" className="py-2" />;
        const { item: block, index: bi } = e;
        const showVolume = !!block.volume && block.volume !== visible[bi - 1]?.volume;
        const count = (block.intro?.length ?? 0) + block.docs.length;
        return (
          <div key={block.id ?? block.label ?? bi} id={previewFirst ? `practice-field-${bi}` : undefined} className="scroll-mt-24">
            {showVolume && (
              /* 分冊見出し（章をまとめる上位区切り）。章タイトル(18px)より一段控えめな
                 13px 太字＋区切り罫線で「ここから別の分冊」を示す（旧: mono 11px muted で
                 章より弱く階層が逆転していた）。2 冊目以降は上に余白を足す。 */
              <div className={`mb-3 flex items-center gap-3${bi > 0 ? ' mt-6' : ''}`}>
                <span className="shrink-0 text-px-13 font-bold text-(--ink-body)">{block.volume}</span>
                <span aria-hidden="true" className="h-px flex-1 bg-(--rule-soft)" />
              </div>
            )}
            {collapsible && block.label ? (
              // E-1: 章番号(mono accent) + タイトル + N記事 + 右端シェブロン（1行）。
              // 章の中身は開いて確認する（閉状態のトピックプレビューは冗長のため撤去）。
              <Disclosure
                summary={
                  <span className="flex min-w-0 items-center gap-3">
                    {block.chapterNo && (
                      <span className="shrink-0 font-mono text-px-11 font-bold tracking-wider text-(--accent)">
                        {block.chapterNo}
                      </span>
                    )}
                    {/* 章番号の無い区分名（実務の棚）は手がかりが題だけなので、切らずに折り返す */}
                    <span className={`min-w-0 ${block.chapterNo ? 'truncate ' : ''}font-serif text-lg font-bold text-(--ink)`}>{block.label}</span>
                  </span>
                }
                meta={<span className="font-mono text-px-11 tabular-nums text-(--ink-muted)">{count}記事</span>}
              >
                <div className="border-t border-(--rule-soft) px-4">
                  <ChapterRows block={block} numbered={numbered} thumbnails={thumbnails} />
                </div>
              </Disclosure>
            ) : (
              <>
                {block.label && (
                  <h3 className="font-serif text-lg font-bold text-(--ink) mb-1 border-b border-(--rule-soft) pb-2">
                    {block.label}
                  </h3>
                )}
                <ChapterRows block={block} numbered={numbered} thumbnails={thumbnails} previewFirst={previewFirst} adKey={`${block.label ?? 'block'}-${bi}`} />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** キャリアレールに出す最大枚数。超過分は <details> の目次リストに畳む（内部リンクは保持）。 */
const CAREER_RAIL_MAX = 10;

/**
 * キャリア・転職セクション。注目→残りの順の横スクロールカードレール（全カテゴリ共通）。
 * featured/rest は resolveCurriculum が career タグから解決済み（画像は使わない）。
 * ハブは入口数本の役割に留め、テールの発見は記事ページの RelatedArticles / 検索が担う
 * （キャリア記事は career タグ共有で関連モジュールが自動相互リンクする）。
 */
export function CareerSection({
  featured,
  rest,
  title = 'キャリア・転職',
  description,
}: {
  featured: DocMeta[];
  rest: DocMeta[];
  title?: string;
  description?: string | undefined;
}) {
  // 注目→残りの順で 1 本の横スクロールカードレールに統合（全カテゴリ共通）。
  // 二次的な回遊セクションのため全件を縦積みせず、次カードを覗かせる rail で畳む。
  // 大量カテゴリ（1級=26本等）はレールを CAREER_RAIL_MAX で打ち切り、超過分を
  // <details> の目次リストへ（リンクは DOM に残る＝クロール/内部リンク維持）。
  const cards = [...featured, ...rest];
  if (cards.length === 0) return null;
  const railCards = cards.slice(0, CAREER_RAIL_MAX);
  const overflow = cards.slice(CAREER_RAIL_MAX);
  return (
    <CurriculumSection id="career" title={title} description={description} count={cards.length}>
      <CardRail ariaLabel="キャリア記事カード">
        {railCards.map((doc) => (
          <DocCard key={doc.slug} doc={doc} />
        ))}
      </CardRail>
      {overflow.length > 0 && (
        // テキスト章アコーディオン（CurriculumList collapsible）と同型の 1 行 summary
        <Disclosure
          className="mt-4"
          summary={<span className="block truncate font-serif text-lg font-bold text-(--ink)">その他のキャリア記事</span>}
          meta={<span className="font-mono text-px-11 tabular-nums text-(--ink-muted)">{overflow.length}記事</span>}
        >
          <div className="border-t border-(--rule-soft) px-4">
            <CurriculumList blocks={[{ docs: overflow }]} />
          </div>
        </Disclosure>
      )}
    </CurriculumSection>
  );
}

/**
 * 受験ガイド節（資格の一覧ビューで共通）。config に未割当の記事（追記漏れ・新規記事）も合流させ、
 * 一覧から黙って落ちるのを防ぐ。記事が 0 件なら何も描かない。
 */
export function ExamGuideSection({ curriculum }: { curriculum: ResolvedCurriculum }) {
  const docs = [...(curriculum.examGuide?.docs ?? []), ...curriculum.unassigned];
  if (docs.length === 0) return null;
  return (
    <CurriculumSection id="guide" title={curriculum.examGuide?.title ?? '受験ガイド'} description={curriculum.examGuide?.description} count={docs.length}>
      <CurriculumList blocks={[{ docs }]} thumbnails />
    </CurriculumSection>
  );
}
