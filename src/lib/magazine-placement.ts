/**
 * 記事 slug → 表示する note マガジンのマッピング (Single Source of Truth)
 *
 * 設計方針:
 * - 完全一致 / Prefix 一致 / 動的パターン (regex) を組み合わせる
 * - 1 ページに複数マガジンを並べることが可能 (例: r07-secondary に 3 ペルソナ全部)
 * - 出し先は `top`（記事冒頭の 1 行 CTA）と `inline`（本文中の中間 CTA）の 2 つだけ
 * - 表示の最終可否は note-magazines.ts の published フラグ + noteUrl 空チェックで決まる
 *   ここでは「どのページに何を出すか」だけを定義する
 *
 * 2026-08-25（DN-0133）: `sidebar`（PC 右ペイン）を廃止した。2026-07 の CTA 統一で
 *   右ペインは もくじタイル＋転職枠へ一本化され、page.tsx が読むのは `.top` と `.inline[0]` だけに
 *   なっていたのに、定義と report-monetization-coverage の集計だけが残っていた
 *   ＝**描画されないものを導線として数える**状態。実測では sidebar に置かれたマガジンは
 *   1 ページを除きすべて inline/top にも入っており、外しても実際の露出は変わらない。
 *   唯一の単独配線だった management-tradeoffs は本文に <MagazineCard> を 3 枚持つ（4.6 参照）。
 */
import { NOTE_LIST_ARTICLES } from './cta-density-policy.mjs';
import type { DocGroupKey } from './doc-classifier';
import { getMagazine, NOTE_MAGAZINES, type MagazineId } from './note-magazines';
import examCalendar from '../../config/exam-calendar.json';
import { matchNoteProductPage } from './note-product-classification';
import { extractReferencesSection } from './extract-references';
import { isAfterExamDay } from './exam-dates';
import { activeSeason, surfaceLeadProductId } from './cta-surfaces';
import { PE_FIRST_STAGE_OTHER_DEPTS, PE_FIRST_STAGE_SUBJECTS } from './pe-first-stage-subjects';
import { pe1PdfCovers, peDeptScopeNotice } from './quiz/pe-first-stage-coverage.mjs';

export interface PlacementSlot {
  readonly magazineId: MagazineId;
  readonly utmContent: string;
}

export interface ResolvedPlacement {
  readonly inline: ReadonlyArray<PlacementSlot>;
  /** 他部門でも使える共通科目だけを案内するときの対象範囲。 */
  readonly scopeNotice?: string;
  // 記事冒頭（本文 prose の前）に出す 1 行テキスト CTA。二次系の高 intent ページのみ設定する。
  // 本文直後の画像カード（end）と重複してよい（形が違い・記事が長いため）。未設定＝冒頭 CTA なし。
  readonly top?: PlacementSlot;
  // 末尾の画像カードを top と別にしたいときだけ設定する（未設定＝top を末尾にも出す）。
  // 建設部門の過去問は口頭試験の時期に冒頭を口頭試験の教材へ替えるが、末尾は科目の模範解答集を残す（DN-0902）。
  readonly end?: PlacementSlot;
  // 2級 施工経験記述の工種別パックを段で見せる面（DN-0971）。設定したページだけ記事冒頭に出す。
  // 「全部」の段は bundle のマガジン（二次まるごと／直前パック）を案内する。
  readonly koshuLadder?: { readonly bundle: PlacementSlot };
}

const EMPTY: ResolvedPlacement = { inline: [] };

/**
 * slug → utm_content 用の短縮識別子。
 * "pe-comprehensive-management-keyword-2026" + "sidebar" → "keyword-2026-sidebar"
 */
function utmContentFor(slug: string, position: string): string {
  const short = slug
    .replace(/^pe-comprehensive-management-/, '')
    .replace(/^civil-construction-1-/, '')
    .replace(/^civil-construction-2-/, '');
  return `${short}-${position}`;
}

function slot(magazineId: MagazineId, slug: string, position: string): PlacementSlot {
  return { magazineId, utmContent: utmContentFor(slug, position) };
}

/**
 * 1級一次ページの主CTAを、試験日のSSOTに合わせて切り替える。
 * 第二次検定当日（JST）までは二次答案、翌日からは次年度の一次学習を案内する。
 */
export function resolveCivil1PrimaryLead(nowMs = Date.now()): MagazineId {
  const secondExamDate = examCalendar.exams['civil-construction-1'].events.second.date;
  const examDayStartMs = Date.parse(`${secondExamDate}T00:00:00+09:00`);
  if (!Number.isFinite(examDayStartMs)) {
    throw new Error('Invalid civil-construction-1.events.second.date in exam-calendar.json');
  }
  const nextDayStartMs = examDayStartMs + 86_400_000;
  return nowMs < nextDayStartMs ? 'civil-1-experience-essay' : 'civil-1-ichiji-ronten';
}

/**
 * 技術士一次の主商品（概要・学習計画・解答速報の冒頭と /links のカード）。試験日での切り替えは
 * config/site-cta-surfaces.json の pe-first-stage（本試験当日までは直前パック、翌日からは過去問 PDF）。
 */
function pe1LeadMagazineId(nowMs = Date.now()): MagazineId {
  return surfaceLeadProductId('pe-first-stage', nowMs) ?? 'pe1-takuitsu-pdf';
}

/**
 * 技術士（建設部門）の口頭試験の教材を出す時期か（DN-0902・EXP-047）。期間は台帳（site-cta-surfaces.json の after-event）。
 * 合格を知った人が最初に開く資格トップと、自分が受けた科目の過去問に出す。ビルド時の日付で決まる。
 */
function isPeConstructionOralSeason(nowMs = Date.now()): boolean {
  return activeSeason('pe-construction', nowMs, 'after-event') !== null;
}

/** 総監の口頭試験の教材を出す時期か。資格トップと令和の記述式の過去問に出す（期間は台帳） */
function isTankanOralSeason(nowMs = Date.now()): boolean {
  return activeSeason('pe-comprehensive-management', nowMs, 'after-event') !== null;
}

/**
 * 資格トップ（/exam/{資格}・サイドバーとスマホの枠）と /links の先頭の商品。試験日での切り替えも含めて
 * config/site-cta-surfaces.json が決める（DN-1223）。もくじへ寄せる資格は季節外なら undefined。
 */
export function categoryLeadMagazineId(category: string, nowMs = Date.now()): MagazineId | undefined {
  return surfaceLeadProductId(category, nowMs);
}

/**
 * 2級二次ページ（年度別・二次の始め方）の冒頭 CTA を、試験日のSSOTに合わせて切り替える。
 * 第二次検定当日（JST）までは直前総仕上げパック、翌日からは二次まるごとパックを案内する。
 *
 * 冒頭は 1 行テキスト CTA で、全資格平均のクリック率は 0.40%（本文カード 6.72%）。中でも高額の
 * まとめ売り（まるごと 0.17%・想定工事バンク 0.15%）が最低で、具体的で安い商品（択一 PDF 等）は
 * 1.4〜2.5% 取れていた（GA4 2026-09-04〜10-01）。直前期は時期に合う直前パックを置く（EXP-014）。
 */
function resolveCivil2SecondaryLead(nowMs = Date.now()): MagazineId {
  const secondExamDate = examCalendar.exams['civil-construction-2'].events.second.date;
  const examDayStartMs = Date.parse(`${secondExamDate}T00:00:00+09:00`);
  if (!Number.isFinite(examDayStartMs)) {
    throw new Error('Invalid civil-construction-2.events.second.date in exam-calendar.json');
  }
  const nextDayStartMs = examDayStartMs + 86_400_000;
  if (nowMs < nextDayStartMs) return 'civil-2-chokuzen-pack';
  // 合格発表を待つ間は、来年も使える単品（学科記述）を冒頭に置く。発表の日から二次まるごと（再受験）へ戻す。
  // 2026-12-26・L3: 二次まるごとの冒頭は 11/27〜12/24 に 394 表示 0 クリック。本文中の二次まるごとは残る。
  const resultMs = Date.parse(`${examCalendar.exams['civil-construction-2'].events.secondResult.date}T00:00:00+09:00`);
  return nowMs < resultMs ? 'civil-2-gakka-kijutsu' : 'civil-2-niji-marugoto-pack';
}

/**
 * 1級管工事の令和8年度の出題予想を出せるか（令和8年度の第二次検定の当日 JST まで・ビルド時の日付で決まる）。
 * 予想は年度限定なので、毎年動く行事 second ではなく令和8年度の日（r8Second）に結ぶ。翌年度の日程が入っても
 * 前年版は戻らない。日付が台帳に無ければ出さない（機器別バンクだけになる）。
 */
function isPipeWorkR8ForecastOpen(nowMs = Date.now()): boolean {
  const events: Record<string, { date?: string } | undefined> = examCalendar.exams['pipe-work-1'].events;
  return /^\d{4}-\d{2}-\d{2}$/.test(events['r8Second']?.date ?? '') && !isAfterExamDay('pipe-work-1', 'r8Second', nowMs);
}

/**
 * pe-comprehensive-management-{r0X}-essay-{persona} → ペルソナ別 magazine。
 */
function matchPersonaEssay(slug: string): MagazineId | null {
  const m = slug.match(/^pe-comprehensive-management-r0[1-9]-essay-(.+)$/);
  if (!m) return null;
  const persona = m[1]!;
  if (persona.startsWith('river-consultant')) return 'essay-river-consultant-magazine';
  if (persona.startsWith('general-contractor')) return 'essay-general-contractor-magazine';
  if (persona.startsWith('road-municipality')) return 'essay-road-municipality-magazine';
  return null;
}

/**
 * pattern-essay-{persona} → ペルソナ別 magazine。
 */
function matchPatternEssay(slug: string): MagazineId | null {
  const m = slug.match(/^pe-comprehensive-management-pattern-essay-(.+)$/);
  if (!m) return null;
  const persona = m[1]!;
  if (persona.startsWith('river-consultant')) return 'essay-river-consultant-magazine';
  if (persona.startsWith('general-contractor')) return 'essay-general-contractor-magazine';
  if (persona.startsWith('road-municipality')) return 'essay-road-municipality-magazine';
  return null;
}

// 「全ペルソナ模範論文」配置用（essay-exam-strategy ハブ + r0X-secondary 年度ハブ）。
// 14 ペルソナ全マガジンを立場別（受注者→発注者）に並べる。これ以前は 3 ペルソナのみで
// 自治体系 10 + コンサル 2 が「サイトから一切送客されない孤立マガジン」だった（2026-06-13 拡張）。
// spoke 個別記事（pattern-essay / r0X-essay）の固定 3 ペルソナ縦串とは別系統。
const ALL_PERSONA_MAGAZINES: readonly MagazineId[] = [
  // 受注者系（ゼネコン・建設コンサル）
  'essay-general-contractor-magazine',
  'essay-river-consultant-magazine',
  'essay-road-consultant-magazine',
  'essay-urban-consultant-magazine',
  // 発注者系（自治体）
  'essay-road-municipality-magazine',
  'essay-river-municipality-magazine',
  'essay-urban-municipality-magazine',
  'essay-sewage-municipality-magazine',
  'essay-water-municipality-magazine',
  'essay-sabo-municipality-magazine',
  'essay-port-municipality-magazine',
  'essay-park-municipality-magazine',
  'essay-procurement-municipality-magazine',
  'essay-standards-municipality-magazine',
] as const;

/**
 * 技術士 建設部門 2次（pe-construction）。
 * 必須科目I・選択科目の過去問ページ（pe-construction-r0X-{required,road,…}）と、その設問ページ
 * （pe-construction-r0X-road-iii-1 のように設問番号を足した slug）と論文の書き方
 * ガイドを、該当する BK 模範解答集へ送客する。公開可否は呼び出し側 getMagazine() で判定
 * （現状 published:false のため CTA は表示されない＝公開時に自動発火）。
 */
function matchPeConstructionEssay(slug: string): MagazineId | null {
  if (/^pe-construction-r0[1-9]-required(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-required-magazine';
  if (/^pe-construction-r0[1-9]-road(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-road-magazine';
  if (/^pe-construction-r0[1-9]-river-coast(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-river-coast-magazine';
  if (/^pe-construction-r0[1-9]-urban-planning(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-urban-planning-magazine';
  if (/^pe-construction-r0[1-9]-geotechnical(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-geotechnical-magazine';
  if (/^pe-construction-r0[1-9]-steel-concrete(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-steel-concrete-magazine';
  if (/^pe-construction-r0[1-9]-construction-planning(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-construction-planning-magazine';
  if (/^pe-construction-r0[1-9]-environment(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-environment-magazine';
  if (/^pe-construction-r0[1-9]-port-airport(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-port-airport-magazine';
  if (/^pe-construction-r0[1-9]-power-civil(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-power-civil-magazine';
  if (/^pe-construction-r0[1-9]-railway(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-railway-magazine';
  if (/^pe-construction-r0[1-9]-tunnel(?:-i{1,3}-[1-4](?:-[1-4])?)?$/.test(slug)) return 'pe-construction-tunnel-magazine';
  // 口頭試験の入口のガイドは、時期によらず建設部門の口頭試験教材へ送客（DN-1081）
  if (slug === 'pe-construction-koutou-shiken') return 'pe-construction-oral-guide';
  // 論文の書き方ガイドは全受験者向けの必須科目I マガジンへ送客
  if (/^pe-construction-(guide-required-essay|pe-secondary-essay-guide|setsumon-bunkai|aimai-hyougen-sahou|suikou-checklist|shiken-toujitsu-tejun|keyword-note-tsukurikata|secondary-study-method|gyoumu-keireki-hyou)$/.test(slug)) {
    return 'pe-construction-required-magazine';
  }
  // 必須科目I の論点になるテーマ記事（海外展開・耐震）と、受験の意味・受かり方を考える記事も入口の必須科目I へ（DN-0890）。
  // ページ単位の検査がもくじタイルを導線に数えていた間、商品の導線が 0 のまま公開されていた。
  if (/^pe-construction-(infra-system-overseas|seismic-damage-lessons|seismic-isolation-damping|public-servant-merit|goukaku-pattern-koumuin)$/.test(slug)) {
    return 'pe-construction-required-magazine';
  }
  return null;
}

/**
 * 2026-05-17 新規マガジン (Series 3/4)。M1「データ駆動戦略」は 2026-05-18 撤回、
 * M2「白書 R7 完全対応集」は 2026-05-25 に完全無料リード磁石へ戦略転換 (SoT 削除)。
 * 配置原則:
 * - r8-essay-forecast (¥2,480): R07 年度ページ + essay-exam-strategy hub
 * - essay-complete-pack / tradeoff-5kanri / setsumon3-policy-bank (2026-06-03 配線):
 *   essay-exam-strategy hub にパイプライン順で追加。完全パックを筆頭の強 CTA に。
 *
 * 注: essay-template-3d「解答テンプレ 3D」(¥2,980) は 2026-06-01 企画中止により配線削除。
 */
const NEW_MAGAZINES = {
  completePack: 'essay-complete-pack' as const,
  corePack: 'essay-core-pack' as const,
  tradeoff5kanri: 'tradeoff-5kanri' as const,
  setsumon3Bank: 'setsumon3-policy-bank' as const,
  r8Forecast: 'r8-essay-forecast' as const,
} satisfies Record<string, MagazineId>;

/**
 * 1級・2級土木 guide ページの journey stage 分類（2026-07-01 再設計）。
 * 検索着地の guide を「一次/学習の上流」「二次隣接（直前）」「career/転職」で出し分けるための集合。
 * bare slug（civil-construction-{1,2}- 接頭辞を除いた部分）で判定する。両級で共通の suffix を使う。
 * - EXAM_PREP: 一次・学習法・試験概要・分野別要点＝早期読者。低コミットの入口商品を lead に、
 *   ¥9,800 完全攻略パック等のハード二次商品は demote（早期読者に二次を正面売りは低転換）。
 * - SECONDARY_ADJACENT: 直前対策＝二次購入 intent が立つ。旗艦パック led を維持（civil-1 のみ実在）。
 * - それ以外（career/年収/転職/比較）: note 二次 CTA を出さない（本文 <CareerAffiliate> ＋ サイドバー
 *   転職枠 resolveDocsCareerSidebarAd が転職導線を担う。memory affiliate-career-only 準拠）。
 */
const CIVIL_EXAM_PREP_GUIDES: ReadonlySet<string> = new Set([
  'guide-strategy',
  'guide-exam-overview',
  'guide-overview',
  'guide-study-plan',
  'guide-study-method',
  'guide-difficulty',
  'guide-four-management',
  'guide-quality-management',
  'guide-schedule-management',
  'guide-law-key-points',
  'guide-earthwork-key-points',
  'guide-concrete-key-points',
  'guide-concrete-maintenance',
  'guide-textbooks',
  // 「重要ポイント」試験系シリーズの配線漏れ是正（2026-07-04）。土工/コンクリ/法規/品質/工程は
  // 既に入っていたが、施工計画・基礎工・安全管理・測量・建設機械・環境保全が欠落し CTA ゼロだった。
  'guide-construction-plan',            // 1級 施工計画の重要ポイント
  'guide-foundation',                   // 1級 基礎工の重要ポイント
  'guide-safety-management',            // 1級・2級 安全管理の重要ポイント（bare 共有）
  'guide-surveying',                    // 1級 測量の重要ポイント
  'guide-machinery',                    // 1級 建設機械の重要ポイント
  'guide-environment-management',       // 1級 環境保全管理の重要ポイント
  'guide-foundation-key-points',        // 2級 基礎工の重要ポイント
  'guide-construction-plan-key-points', // 2級 施工計画の重要ポイント
  // 2級「重要ポイント」専門土木 5 本（2026-09-30 公開）が欠落し CTA ゼロだった（2026-10-02 是正）。
  'guide-dam-tunnel-key-points',        // 2級 ダム・トンネルの重要ポイント
  'guide-river-sabo-key-points',        // 2級 河川・砂防の重要ポイント
  'guide-road-pavement-key-points',     // 2級 道路・舗装の重要ポイント
  'guide-structures-key-points',        // 2級 構造物の重要ポイント
  'guide-water-sewer-key-points',       // 2級 上下水道の重要ポイント
  'keyword-2026',                       // 1級 全分野キーワード索引（GA4 上位着地）
  'guide-1-vs-2',                       // 1級と2級の違い（受験選択＝guide-difficulty と同枠）
  // 2026-10-02: ページ単位の CTA ゼロ検査を入れた際に見つかった 1級の欠落 2 本。
  'guide-demolition',                   // 1級 解体工事の重要ポイント（重要ポイントシリーズ）
  // 2026-10-29（DN-0890）: ページ単位の検査がもくじタイルを導線に数えていたため見逃していた 1級の 3 本。
  'guide-engineer-assignment',          // 1級 技術者の配置（関係法規・建設業法）
  'guide-hydraulics-basics',            // 1級 土木一般の水理
  'guide-structural-mechanics-basics',  // 1級 工学基礎の構造力学
  'guide-vs-pe',                        // 施工管理技士と技術士の違い（受験選択＝guide-1-vs-2 と同枠）
  'guide-goukaku-pattern-koumuin',      // 1級 公務員技術者の合格体験記に共通する型（学習法＝guide-study-method と同枠）
]);

const CIVIL_SECONDARY_ADJACENT_GUIDES: ReadonlySet<string> = new Set([
  'guide-last-minute-2026',
]);

/**
 * slug + docGroup から、表示すべきマガジン配置を解決する。
 * 表示の最終可否 (公開済みか) は呼び出し側で getMagazine() で確認する。
 *
 * 注: essay-mlit-* 7 記事 (2026-05-18 撤回) と mlit-whitepaper-2025 (2026-05-18 撤回) の
 * 配線は削除済み。M2「白書 R7 完全対応集」は 2026-05-25 に完全無料リード磁石へ転換し
 * note 上の単独記事として SNS 集客 → 後続商品送客を担う (詳細:
 * docs/handoffs/2026-05-25-whitepaper-r7-free-lead-magnet.md)。
 */
export function resolvePlacement(
  slug: string,
  docGroup: DocGroupKey,
  isCareer = false,
  manualCards: readonly RenderedNoteCard[] = [],
): ResolvedPlacement {
  // career 記事は note 導線を一切置かない（下の resolvePlacementRaw 0 番と同じ判定を入口でも止める）
  if (isCareer) return EMPTY;
  // 収録範囲が一致する一次PDFを、季節の別段階の商品より先に選ぶ。
  const matchingProduct = matchNoteProductPage(slug);
  const placement = matchingProduct
    ? { top: slot(matchingProduct, slug, 'top'), inline: [] }
    : resolvePlacementRaw(slug, docGroup, isCareer);
  // 共通ルール（DN-0364・2026-09-30）: 個別配線で top を決めていないページは、inline の先頭
  // （公開済みの最初の 1 誌＝その資格の主力）を冒頭にも出す。SNS から着地するキーワード・テキスト・
  // 過去問ページは、本文中間の枠が長文でしか出ず note 導線が本文後半（中央値 69%）だった。
  // 個別に top を置いたページ・career（EMPTY）は変えない。
  const lead = placement.top ?? placement.inline.find((s) => getMagazine(s.magazineId) !== null);
  const manualIds = new Set(manualCards.map(card => card.magazineId));
  const isProductList = NOTE_LIST_ARTICLES.some(page => page.legacySlug === slug);
  const top = manualCards.some(card => card.beforeFirstH2) || (!isProductList && manualCards.length >= 3) || (lead && manualIds.has(lead.magazineId))
    ? undefined : lead;
  return {
    ...(placement.scopeNotice ? { scopeNotice: placement.scopeNotice } : {}),
    ...(top ? { top } : {}),
    inline: manualCards.length >= 2 ? [] : placement.inline.filter(s => !manualIds.has(s.magazineId)),
    ...(placement.end && !manualIds.has(placement.end.magazineId) ? { end: placement.end } : {}),
    ...(placement.koshuLadder ? { koshuLadder: placement.koshuLadder } : {}),
  };
}

export interface RenderedNoteCard {
  /** 有料 NoteLink は商品台帳のIDを持たない。 */
  readonly magazineId: MagazineId | null;
  readonly beforeFirstH2: boolean;
}

/** 参考資料・コメント・コード例を除き、実際に表示する手書き MagazineCard・有料 NoteLink の位置を集める。 */
export function renderedNoteCards(content: string): RenderedNoteCard[] {
  const { strippedContent } = extractReferencesSection(content);
  const body = strippedContent.replace(/\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->|^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '');
  const firstH2 = body.search(/^##\s+/m);
  const cards: RenderedNoteCard[] = [];
  for (const m of body.matchAll(/<(MagazineCard|NoteLink)\b[^>]*>/g)) {
    const beforeFirstH2 = firstH2 < 0 || m.index! < firstH2;
    if (m[1] === 'NoteLink') {
      if (/\bkind=["']product["']/.test(m[0])) cards.push({ magazineId: null, beforeFirstH2 });
    } else {
      const id = m[0].match(/\bid=["']([^"']+)["']/)?.[1] as MagazineId | undefined;
      if (id && getMagazine(id)) cards.push({ magazineId: id, beforeFirstH2 });
    }
  }
  return cards;
}

export function renderedMagazineCardIds(content: string): MagazineId[] {
  return renderedNoteCards(content).flatMap(card => card.magazineId ? [card.magazineId] : []);
}

/** 記事中間の実表示条件を描画と検査で共有する。一次は問題見出しの間で復習を案内する。 */
export function resolveArticleMidNoteSlot(
  placement: ResolvedPlacement, group: DocGroupKey, content: string, isCivilSecondary = false,
): PlacementSlot | null {
  const { strippedContent: body } = extractReferencesSection(content);
  const manualIds = renderedMagazineCardIds(body);
  if (renderedNoteCards(body).length >= 2) return null;
  const h2 = (body.match(/^##\s+/gm) ?? []).length;
  if (group === 'primary') {
    if (h2 < 3 || body.length < 2500 || /<MagazineCard[^>]*placement=["']article-mid["']/.test(body)) return null;
  } else {
    if (!['guide', 'pillar', 'textbook'].includes(group) && !isCivilSecondary) return null;
    if (h2 < 5 || body.length < 8000) return null;
  }
  // 冒頭・本文直後・手書きと異なる商品だけ。一次も冒頭の再掲はしない。
  const excluded = new Set([...manualIds, placement.top?.magazineId, resolveEndNoteSlot(placement, body)?.magazineId]);
  return placement.inline.find(s => getMagazine(s.magazineId) && !excluded.has(s.magazineId)) ?? null;
}

/** 一次の唯一の中間枠を教材が使っていた記事では、note 抑止後も転職枠へ転用しない。 */
export function reservesPrimaryStudySlot(placement: ResolvedPlacement, content: string): boolean {
  const { strippedContent: body } = extractReferencesSection(content);
  return (body.match(/^##\s+/gm) ?? []).length === 3 && body.length >= 2500 &&
    !/<MagazineCard[^>]*placement=["']article-mid["']/.test(body) &&
    Boolean(placement.top && getMagazine(placement.top.magazineId));
}

/** 手書きの商品カードがない記事には、主教材を末尾にも表示する。 */
export function resolveEndNoteSlot(placement: ResolvedPlacement, content: string): PlacementSlot | null {
  if (renderedNoteCards(content).length) return null;
  const end = placement.end ?? placement.top;
  return end && getMagazine(end.magazineId) ? end : null;
}

function resolvePlacementRaw(
  slug: string,
  docGroup: DocGroupKey,
  isCareer = false,
): ResolvedPlacement {
  // 0. career 記事（frontmatter `tags: [career]`）には note 二次 CTA を一切置かない。
  //
  //    「学習意図＝note／キャリア意図＝転職アフィリ」の分離は 2026-07-01 に決めた方針だが、
  //    実装は **civil-construction-1/2 の guide だけ** slug 接頭辞で判定していた（下の 11 番）。
  //    そのため他資格の career 記事はカテゴリ既定の配線へ素通りする。2026-09-22 に
  //    rccm-guide-career-value（RCCM 初の career 記事）を新設したところ、記事冒頭に
  //    rccm-marugoto-pack が出た＝「RCCM を取ると仕事がどう変わるか」を読みに来た転職意図の
  //    読者へ受験対策パックを正面売りする状態だった。
  //
  //    判定を slug 接頭辞ではなく真実源（isCareerDoc = tags に career）へ寄せ、入口 1 箇所で
  //    止める。sidebar-discovery は別途 isCareerDoc で早期 return しており二重には掛からない。
  if (isCareer) return EMPTY;

  // 1. 完全一致: 記述式戦略ハブは精読ガイド + 新規プレミアム + 全 3 ペルソナ模範論文を提示 (強 CTA)
  if (slug === 'pe-comprehensive-management-essay-exam-strategy') {
    // パイプライン順 (完全パック → コアパック → 型 → 設問3 → 予想 → 模範論文 → 精読基礎)。
    // 上段=完全パック¥9,800 を筆頭の強 CTA、下段=コアパック¥5,480 を次点（2段ラダー）。
    return {
      inline: [
        slot(NEW_MAGAZINES.completePack, slug, 'inline-1'),
        slot(NEW_MAGAZINES.corePack, slug, 'inline-2'),
        slot(NEW_MAGAZINES.tradeoff5kanri, slug, 'inline-3'),
        slot(NEW_MAGAZINES.setsumon3Bank, slug, 'inline-4'),
        slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-5'),
        ...ALL_PERSONA_MAGAZINES.map((m, i) => slot(m, slug, `inline-${i + 6}`)),
        slot('tankan-reading-guide', slug, 'inline-tankan'),
      ],
    };
  }

  // 1.5. (廃止) essay-data-2026 + M1「データ駆動戦略」は 2026-05-18 撤回済み

  // 1.6. 受験期 guide 系ハブ（直前対策 / 試験ガイド索引）→ 完全パック + R8 予想 強 CTA。
  //     これらは group:guide のため従来 resolvePlacement が EMPTY に落ち、/links フォールバック
  //     (keyword 限定) も発火せず "無導線" だった。予想・直前需要が実際に着地する高トラフィック
  //     ハブなので明示配線する（2026-06-06: GA4 で last-minute-2026 / exam-index への
  //     予想・直前意図の流入を確認。r8-essay-keyword-forecast hub も最終ステップとして
  //     last-minute-2026 へ送客している）。
  if (
    slug === 'pe-comprehensive-management-last-minute-2026' ||
    slug === 'pe-comprehensive-management-exam-index'
  ) {
    return {
      inline: [
        slot(NEW_MAGAZINES.completePack, slug, 'inline-1'),
        slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-2'),
      ],
    };
  }

  // 1.65. 建設部門 コンピテンシー改訂（令和8年度〜）→ 必須科目I 模範解答集。
  //       W33 レビューで note CTA ゼロと判明（115 users・全ページ 8 位）。改訂の影響を答案で
  //       確かめる面なので、論文ガイド（pe-secondary-essay-guide）と同じ必須科目I へ送る。
  //       本文 4,443 字 / h2 8 で MidCta の下限（h2>=5 かつ 8,000 字）に届かないため top で出す。
  if (slug === 'pe-construction-competency-revision-r8') {
    return {
      top: slot('pe-construction-required-magazine', slug, 'top'),
      inline: [],
    };
  }

  // 出題テーマ分析には本文に科目別の教材がある。総監の用語向けの案内を重ねない。
  if (slug.startsWith('pe-construction-') && slug.endsWith('-exam-themes')) return EMPTY;

  // 1.7. 技術士 建設部門 2次: 必須科目I・道路 過去問 + 論文ガイド → 該当 BK 模範解答集（公開時に発火）
  //      筆記合格発表から 1 月末までは、年度別の過去問（必須I・選択科目）の冒頭に口頭試験の教材を出す（DN-0902）。
  //      論文の書き方ガイドは来年の受験者向けなので出さない。
  const peEssayMag = matchPeConstructionEssay(slug);
  if (peEssayMag) {
    const subject = slot(peEssayMag, slug, 'inline-1');
    const oralTop = /^pe-construction-r0[1-9]-/.test(slug) && isPeConstructionOralSeason();
    return {
      ...(oralTop ? { top: slot('pe-construction-oral-guide', slug, 'top'), end: subject } : {}),
      inline: [subject],
    };
  }

  // 4.2. 総監 択一（過去問1次 r0X-primary / h2X-primary 全 18 本）→ 年代一致の「択一 過去問PDF」。
  //      2026-08-17: 全 18 本が EMPTY に落ちて note CTA ゼロだった。とくに r08-primary は
  //      GA4 全ページ 1 位（481 users・W33 レビュー）でありながら、文脈が完全一致する
  //      択一 過去問PDF ¥980（令和/平成）が published:true のまま **placement から一度も
  //      参照されていない孤立マガジン**になっていた。
  //      **top（冒頭 CTA）で出す**: inline は MidCta の供給源だが、その midEligibleGroup は
  //      guide/pillar/textbook/civil-secondary 限定で pastExam を含まない（page.tsx）。
  //      よって inline を足しても描画されない（concrete 2 件で 2026-07/08 に判明した構造と同じ）。
  const takuitsuMatch = slug.match(/^pe-comprehensive-management-(r0[1-9]|h(?:2[1-9]|30))-primary$/);
  if (takuitsuMatch) {
    const isReiwa = takuitsuMatch[1]!.startsWith('r');
    return {
      top: slot(isReiwa ? 'tankan-takuitsu-reiwa-pdf' : 'tankan-takuitsu-heisei-pdf', slug, 'top'),
      inline: [],
    };
  }

  // 1.8. SNS の着地になる総監 guide/pillar（DN-0364・2026-09-30）。ここは個別配線が無く
  //      もくじタイルが末尾にあるだけだった。学習全体像・合格戦略は精読ガイド、記述式の年度横断は
  //      コアパックを冒頭に出す。
  if (
    slug === 'pe-comprehensive-management-exam-passing-strategy' ||
    slug === 'pe-comprehensive-management-whitepaper-study-map' ||
    slug === 'pe-comprehensive-management-public-servant-comprehensive-merit' ||
    // DN-0890: 受験の意味・順序を考える記事も同じ精読ガイドへ（もくじタイルだけで商品の導線が 0 だった）
    slug === 'pe-comprehensive-management-private-engineer-comprehensive-merit' ||
    slug === 'pe-comprehensive-management-general-vs-comprehensive'
  ) {
    return { top: slot('tankan-reading-guide', slug, 'top'), inline: [] };
  }
  // DN-0890: 択一の頻出論点ランキング（平成21〜令和8 の 720 問）→ 最新年度を含む択一 過去問PDF（令和）
  if (slug === 'pe-comprehensive-management-frequent-topics') {
    return { top: slot('tankan-takuitsu-reiwa-pdf', slug, 'top'), inline: [] };
  }
  if (slug === 'pe-comprehensive-management-essay-pattern-cross-year-application') {
    return { top: slot(NEW_MAGAZINES.corePack, slug, 'top'), inline: [] };
  }

  // 2. pattern-essay-{persona} → 該当ペルソナ模範論文マガジン (ハブ、強 CTA)
  const patternMag = matchPatternEssay(slug);
  if (patternMag) {
    return {
      inline: [
        slot(patternMag, slug, 'inline-1'),
      ],
    };
  }

  // 2.4. r8-essay-keyword-forecast (forecast hub) → R8 予想問題集マガジンへの強 CTA
  //      2026-05-26 改修: 9 テーマ俯瞰 → 6 テーマ俯瞰 + note 各記事への導線役に再設計。
  //      note 無料記事 (n8e92e4673a99) 公開済みに合わせて hub の役割を「予測解説」から
  //      「note 有料マガジン M3 へのリードページ」へ転換した（feedback by user 2026-05-26）。
  if (slug === 'pe-comprehensive-management-r8-essay-keyword-forecast') {
    return {
      inline: [
        slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-1'),
      ],
    };
  }

  // 2.5. r8-essay-theme-{topic} → R8 予想問題 spoke (固定 3 ペルソナ縦串学習、強 CTA)
  //     設計: spoke は固定 3 ペルソナ (ゼネコン/河川コンサル/自治体 道路担当) を縦串展開し、
  //     M3「R8 予想問題集」を主配置する。
  //     （M4「3D マトリクス」副配置は 2026-06-01 企画中止により削除）
  //     真実源: content-principles.md §21 + noteコンテンツ計画.md Red Line #8
  if (/^pe-comprehensive-management-r8-essay-theme-[a-z0-9-]+$/.test(slug)) {
    return {
      inline: [
        slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-1'),
      ],
    };
  }

  // 3. r0X-essay-{persona} 個別年度ペルソナ記事 → 該当ペルソナマガジン (個別記事)
  const personaMag = matchPersonaEssay(slug);
  if (personaMag) {
    return {
      inline: [slot(personaMag, slug, 'inline')],
    };
  }

  // 4. r0X-secondary (年度別 記述式問題ページ) → ペルソナ導線は記事内 <PersonaSelector> に一本化。
  //    記事外は非重複の横断CTA（R07のみ R8予想問題集 → 完全パック → コアパック）+ 精読サイドバー。
  //    旧実装は ALL_PERSONA_MAGAZINES を記事下に全列挙していたが、記事内 PersonaSelector（厳選3）と
  //    二重表示（記事下=公開済14ペルソナ）になり過剰だったため 2026-06-16 撤去（ユーザー判断:
  //    「解答ペルソナ導線は記事内のシンプルリンクに統一」）。ペルソナ単品 CTA は記事内 PersonaSelector が担う。
  //    平成21〜30 の記述式も同じ横断パックへ（DN-0890・令和だけの正規表現で 10 本が導線 0 だった）。
  const secondaryMatch = slug.match(/^pe-comprehensive-management-(r0[1-9]|h2[1-9]|h30)-secondary$/);
  if (secondaryMatch) {
    const isR07 = secondaryMatch[1] === 'r07';
    const inline: PlacementSlot[] = [
      slot(NEW_MAGAZINES.completePack, slug, 'inline-1'),
      slot(NEW_MAGAZINES.corePack, slug, 'inline-2'),
    ];
    if (isR07) {
      inline.unshift(slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-r8'));
    }
    // 筆記合格発表から 1 月末までは、令和の記述式の過去問の冒頭に口頭試験の教材を出す（建設部門の 1.7 と同じ決め方）。
    // 末尾は時期によらず記述式の教材のまま。
    if (/^r0/.test(secondaryMatch[1]!) && isTankanOralSeason()) {
      const subject = inline.find((s) => getMagazine(s.magazineId) !== null);
      return { top: slot('tankan-oral-complete', slug, 'top'), ...(subject ? { end: subject } : {}), inline };
    }
    return {
      inline,
    };
  }

  // 4.5. (廃止) 国土交通白書ハブ記事 (mlit-whitepaper-2025) は 2026-05-18 撤回済み。
  //       M2「白書 R7 完全対応集」は 2026-05-25 に完全無料リード磁石へ転換、note 単独記事化。

  // 4.6. management-tradeoffs (5管理間トレードオフ 横断ガイド) → 自治体 道路担当 magazine
  //     2026-05-28: ユーザ要望により inline を撤回し、本文中の <MagazineCard> 直接配置へ切替。
  //     以後は sidebar だけを placement 経由で維持していたが、その sidebar が描画されなく
  //     なったため 2026-08-25 に空へ。**導線が消えたわけではない** — 本文に
  //     <MagazineCard id="essay-road-municipality-magazine"> が 3 枚あり、そちらが現役。
  if (slug === 'pe-comprehensive-management-management-tradeoffs') {
    return {
      inline: [],
    };
  }

  // 4.7. course-selection-guide（独学か講座か 選び方） → 完全パック + 精読ガイド
  //      「穴を埋めるなら note の完成答案集から」のメッセージと整合させた配線（2026-06-11）。
  if (slug === 'pe-comprehensive-management-course-selection-guide') {
    return {
      inline: [
        slot(NEW_MAGAZINES.completePack, slug, 'inline-1'),
        slot('tankan-reading-guide', slug, 'inline-2'),
      ],
    };
  }

  // 5. pillar → 精読ガイド単独 CTA（M1 撤回 2026-05-18 でエントリー CTA は精読ガイドに一本化）
  if (docGroup === 'pillar') {
    return {
      inline: [slot('tankan-reading-guide', slug, 'inline-1')],
    };
  }

  // 6. keyword / keyword-2026 / keyword-2027
  //    - hub (keyword-2026 / keyword-2027): 精読ガイドをサイドバーにコンテキスト一致 CTA として表示
  //    - 個別キーワード辞書ページ: 単一マガジン直送をやめ、サイドバーは空にして
  //      page.tsx 側で note 有料教材まとめ /links へ誘導するバナーを出す（2026-05-29 改修）。
  //      inline (モバイル) は従来どおり精読ガイドを維持。
  const isKeywordHub = slug === 'pe-comprehensive-management-keyword-2026' || slug === 'pe-comprehensive-management-keyword-2027';
  // 総監だけに限る。建設部門の用語・論点のページも docGroup は keyword で、総監の教材が 23 ページに出ていた（2026-12-27）。
  // 建設部門は本文に科目別・必須科目の教材を手で置いている
  if ((docGroup === 'keyword' && slug.startsWith('pe-comprehensive-management-')) || isKeywordHub) {
    const isHub = isKeywordHub;
    if (isHub) {
      // 受験期最大の入口（GA4 トップ）。**試験後は精読ガイドを先頭**に置く（2026-08-25・DN-0100）。
      //
      // 2026-08 の本試験まではここが「完全パック → R8 予想 → 精読ガイド」で、直前・予想需要を
      // 先に拾う並びだった。試験が終わると R8 予想は「今年の本番用」を訴求する商品ではなくなり、
      // 先頭に置くと年号の古い訴求を最大流入面で出し続けることになる。文脈一致（キーワード索引
      // ＝5管理の用語を引く面）で年号に依存しない精読ガイドを軸へ戻す。
      //
      // 完全パックは次点に残す（記述式を仕上げたい層の受け皿）。R8 予想は inline 末尾へ下げ、
      return {
        inline: [
          slot('tankan-reading-guide', slug, 'inline-1'),
          slot(NEW_MAGAZINES.completePack, slug, 'inline-2'),
          slot(NEW_MAGAZINES.r8Forecast, slug, 'inline-3'),
        ],
      };
    }
    // 2026-09-27（DN-0364）: 本文中の枠は長文記事でしか出ず、SNS から着地するキーワードページで
    // note 商品への導線が実質ゼロ（サイドバーと末尾のもくじだけ）だったため、冒頭（top）にも置く。
    return {
      top: slot('tankan-reading-guide', slug, 'top'),
      inline: [slot('tankan-reading-guide', slug, 'inline-mobile')],
    };
  }

  // 7. 2級土木 施工経験記述 → 2マガジン（過去問年度別 / テーマ別完成答案集）。
  //    年度別ページ(r0X)は過去問が主、guide/examples は完成答案集が主。
  //    published: false の間は getMagazine が null を返し CTA 非表示（防御的）。
  //    （予想問題集 civil-2-yosou-essay は 2026-06-02 退役。環境対策のみ完成答案集へ昇格）
  if (/^civil-construction-2-secondary-r0[1-9]$/.test(slug)) {
    return {
      // 試験日までは直前総仕上げパック、翌日から二次まるごと（resolveCivil2SecondaryLead・EXP-014）
      top: slot(resolveCivil2SecondaryLead(), slug, 'top'),
      inline: [
        // 中間 CTA（inline の先頭で top と別の 1 誌）。冒頭を直前パックへ譲った二次まるごとの面をここで確保する。
        // 試験翌日に top が二次まるごとへ戻ると、中間は次の出題分析に繰り下がる（resolveMidNoteSlot）。
        slot('civil-2-niji-marugoto-pack', slug, 'inline-1'),
        slot('civil-2-r8-bunseki', slug, 'inline-2'), // 出題分析・直前重点（入口・2026-09-17）
        slot('civil-2-koji-bank', slug, 'inline-3'),
        slot('civil-2-gakka-kijutsu', slug, 'inline-4'), // 学科記述（問題2〜9）
        slot('civil-2-anki-note', slug, 'inline-5'), // 直前暗記ノート
        slot('civil-2-pastexam-essay', slug, 'inline-6'),
        slot('civil-2-experience-essay', slug, 'inline-7'),
      ],
    };
  }
  // 7.5b. 2級 経験記述 テーマ別の書き方（secondary-experience-writing-by-theme）→ 想定工事バンク led
  //       （テーマ×工事の完成答案を探す読者。まるごとパックが top を取る面があるので、旗艦単品の面をここで確保・2026-09-17）。
  if (slug === 'civil-construction-2-secondary-experience-writing-by-theme') {
    return {
      top: slot('civil-2-koji-bank', slug, 'top'),
      inline: [
        slot('civil-2-niji-marugoto-pack', slug, 'inline-2'),
        slot('civil-2-experience-essay', slug, 'inline-3'),
      ],
    };
  }
  // 7.5c. 2級 学科記述の対策・採点と部分点（guide）→ 出題分析・直前重点 led（出る順と優先順位を求める読者・2026-09-17）。
  if (slug === 'civil-construction-2-secondary-written-questions-guide' || slug === 'civil-construction-2-secondary-grading-and-partial-credit') {
    return {
      top: slot('civil-2-r8-bunseki', slug, 'top'),
      inline: [
        slot('civil-2-gakka-kijutsu', slug, 'inline-2'), // 学科記述 テーマ別出る順
        slot('civil-2-anki-note', slug, 'inline-3'), // 直前暗記ノート
        slot('civil-2-chokuzen-pack', slug, 'inline-4'),
      ],
    };
  }
  // 7.6. 2級 直前2週間ガイド（secondary-last-two-weeks-plan）→ 直前総仕上げパック led（2026-09-17・模試3回＋暗記＋出題分析 ¥2,480）。
  //      civil-2 は catch-all が無いので明示ブランチ。
  if (slug === 'civil-construction-2-secondary-last-two-weeks-plan') {
    return {
      top: slot('civil-2-chokuzen-pack', slug, 'top'),
      inline: [
        slot('civil-2-niji-marugoto-pack', slug, 'inline-2'), // 二次まるごと（7 点の最上位バンドル）
        slot('civil-2-r8-bunseki', slug, 'inline-3'), // 出題分析・直前重点
        slot('civil-2-anki-note', slug, 'inline-4'), // 直前暗記ノート
        slot('civil-2-r8-mock3-pdf', slug, 'inline-5'), // 予想模試3回
      ],
    };
  }
  if (/^civil-construction-2-secondary-experience-writing-(guide|examples)$/.test(slug)) {
    return {
      // 書き方・例文を探す読者には、検索意図に直結する完成答案集を冒頭に置く（2026-10-02・EXP-014）。
      // 旧 top の二次まるごとは冒頭 1 行 CTA でクリック率 0.17%。完成答案集は本文カードで 8.4%・販売 3 件。
      top: slot('civil-2-experience-essay', slug, 'top'),
      // 工種別パックは段で見せる（工種→悩み→無料の答案1例→教材）。全部の段は、販売0の模試・分析・暗記を束ねた直前パックと二次まるごと（DN-0971）
      koshuLadder: { bundle: slot(resolveCivil2SecondaryLead(), slug, 'koshu-bundle') },
      inline: [
        slot('civil-2-koji-bank', slug, 'inline-2'), // 中間 CTA は従来どおり想定工事バンク
        slot('civil-2-niji-marugoto-pack', slug, 'inline-3'), // 二次まるごと（2026-09-17）
        slot('civil-2-pastexam-essay', slug, 'inline-4'),
      ],
    };
  }
  // 7.5. 2級 二次ブリッジ磁石（二次の始め方）→ 二次ラインの面を提示（経験記述の柱＋完成答案集＋学科＋暗記）。
  //      top-of-funnel の入口記事。civil-2 は catch-all が無いため明示ブランチが必要（2026-07-04 新設）。
  if (slug === 'civil-construction-2-secondary-getting-started') {
    return {
      // 試験日までは直前総仕上げパック、翌日から二次まるごと（resolveCivil2SecondaryLead・EXP-014）
      top: slot(resolveCivil2SecondaryLead(), slug, 'top'),
      inline: [
        slot('civil-2-koji-bank', slug, 'inline-2'),
        slot('civil-2-experience-essay', slug, 'inline-3'),
        slot('civil-2-gakka-kijutsu', slug, 'inline-4'),
        slot('civil-2-anki-note', slug, 'inline-5'),
      ],
    };
  }

  // 8. 1級土木 施工経験記述 → 旗艦（完全攻略パック・最上位）＋ 3マガジン（過去問年度別＋テーマ別5管理＋2テーマ組合せ大全）。
  //    旗艦 civil-1-keiken-complete-pack は landingUrl（無料の想定工事100索引）へ着地させる front-door。
  //    年度別ページ(r0X)は過去問(pastexam)が年度一致で主、テーマ別(experience)・組合せ大全(combo)が副。
  //    guide/examples はテーマ別が主、過去問・組合せ大全が副。published: false の間は CTA 非表示。
  //    （予想問題集 civil-1-yosou-essay は 2026-06-02 退役、combo へ置換）
  if (/^civil-construction-1-secondary-r0[1-9]$/.test(slug)) {
    return {
      top: slot('civil-1-niji-marugoto-pack', slug, 'top'),
      inline: [
        slot('civil-1-chokuzen-pack', slug, 'inline-2'), // 直前総仕上げパック（模試3回＋暗記＋出題分析・2026-09-16）
        slot('civil-1-r8-bunseki', slug, 'inline-3'), // 出題分析・直前重点（入口）→ 下位で上位商品へ
        slot('civil-1-niji-marugoto-pack', slug, 'inline-4'), // 二次まるごと（経験+学科+暗記+模試+分析の最上位バンドル）
        slot('civil-1-keiken-complete-pack', slug, 'inline-5'),
        slot('civil-1-gakka-kijutsu', slug, 'inline-6'), // 学科記述（問題2〜11）
        slot('civil-1-pastexam-essay', slug, 'inline-7'),
        slot('civil-1-experience-essay', slug, 'inline-8'),
        slot('civil-1-combo-essay', slug, 'inline-9'),
      ],
    };
  }
  // 検索意図が「書き方」の guide は、最も地続きの完成答案集を本文中間の主 CTA にする。
  // メンバーシップは L2 もくじへ集約し、冒頭パック＋中間完成答案＋終盤の組合せ大全という
  // 3 段階に絞る（大型 CTA の連打と選択肢過多を避ける）。
  if (slug === 'civil-construction-1-secondary-experience-writing-guide') {
    return {
      top: slot('civil-1-keiken-complete-pack', slug, 'top'),
      inline: [slot('civil-1-experience-essay', slug, 'inline-1')],
    };
  }
  if (slug === 'civil-construction-1-secondary-experience-writing-examples') {
    return {
      top: slot('civil-1-keiken-complete-pack', slug, 'top'),
      inline: [
        slot('civil-1-keiken-complete-pack', slug, 'inline-2'),
        slot('civil-1-niji-marugoto-pack', slug, 'inline-3'), // 経験+学科+暗記の二次まるごと（upsell）
        slot('civil-1-experience-essay', slug, 'inline-4'),
        slot('civil-1-pastexam-essay', slug, 'inline-5'),
        slot('civil-1-combo-essay', slug, 'inline-6'),
      ],
    };
  }

  // 8.4. 1級土木 二次ブリッジ磁石（一次合格 → 二次の始め方）。
  //      一次合格発表 2026-08-13（公式 jctc.jp で確認）直後に着地する top-of-funnel 面で、
  //      本文の主張は「最初の一歩は経験記述の題材を1つ決める」。8.5 の catch-all に落ちると
  //      top が学科記述になり**本文と CTA が食い違う**ため明示分岐する（2級は 7.5 で分岐済み）。
  //      「自分の工種を探せる」完全攻略パックがこの地点の需要に最も近いので top に置く。
  if (slug === 'civil-construction-1-secondary-getting-started') {
    return {
      top: slot('civil-1-keiken-complete-pack', slug, 'top'),
      inline: [
        slot('civil-1-gakka-kijutsu', slug, 'inline-3'),
        slot('civil-1-anki-note', slug, 'inline-4'),
      ],
    };
  }

  // 8.5. 1級土木 secondary テーマ別残余（basics / past-problems 等）→ 3マガジン
  //      secondary-r0X / experience-writing 以外の secondary ページ（分野別）をカバー。
  if (docGroup === 'secondary' && slug.startsWith('civil-construction-1-')) {
    // past-problems 等の分野別二次ページは学科記述（問題2〜11）と直結 → 学科記述セット・暗記を上位に。
    return {
      top: slot('civil-1-gakka-kijutsu', slug, 'top'),
      inline: [
        slot('civil-1-gakka-kijutsu', slug, 'inline-2'), // 学科記述 テーマ別出る順
        slot('civil-1-r8-bunseki', slug, 'inline-3'), // 出題分析・直前重点（入口）
        slot('civil-1-niji-marugoto-pack', slug, 'inline-4'), // 二次まるごと
        slot('civil-1-anki-note', slug, 'inline-5'), // 直前暗記ノート
        slot('civil-1-keiken-complete-pack', slug, 'inline-6'),
        slot('civil-1-pastexam-essay', slug, 'inline-7'),
      ],
    };
  }

  // 10/11. 1級・2級土木 guide（検索着地）→ journey stage で出し分け（2026-07-01 再設計）。
  //   注（2026-07 統一）: 記事末尾の個別マガジンタイルは廃止し、末尾＋サイドバーは資格別「もくじタイル」
  //   （resolveHubCta）に一本化した。placement.inline は記事内 中間 CTA（MidCta）の note 供給源＝
  //   先頭 1 誌としてのみ生きる。top（二次系の冒頭 CTA）はそのまま。ここでは「どの商品を・どの順で」
  //   中間 CTA に出すかを journey stage で決める。
  //   - 一次/学習系（EXAM_PREP）: 早期読者。完成答案集（¥2,480/¥1,980）を soft lead、¥9,800 完全攻略パック等の
  //     ハード二次商品は demote（2026-09-30 の会員制終了後）。
  //   - 二次隣接（SECONDARY_ADJACENT＝直前対策）: 二次購入 intent が立つ高 intent 面。旗艦パック led。
  //   - career/年収/転職・比較（residual）: note 二次 CTA を出さない（EMPTY）。本文 <CareerAffiliate> と
  //     サイドバー転職枠（resolveDocsCareerSidebarAd）が転職導線を担う。二次経験記述¥9,800 を「辞めたい/
  //     年収」読者に正面売りは二重ミスマッチ（2026-07-01 是正・memory affiliate-career-only 準拠）。
  if (
    docGroup === 'guide' &&
    (slug.startsWith('civil-construction-1-') || slug.startsWith('civil-construction-2-'))
  ) {
    const isCivil1 = slug.startsWith('civil-construction-1-');
    const bare = slug.replace(/^civil-construction-[12]-/, '');
    if (CIVIL_EXAM_PREP_GUIDES.has(bare)) {
      const soft: MagazineId = isCivil1 ? 'civil-1-experience-essay' : 'civil-2-experience-essay';
      const flagship: MagazineId = isCivil1 ? 'civil-1-keiken-complete-pack' : 'civil-2-koji-bank';
      // top は無料の精読ガイド（一次・出題頻度順の読み方・2026-09-16 公開）。試験系ガイドの読者は一次学習中が多く、
      // 無料記事で note 側へ回遊させてから一次過去問 PDF・二次商品へつなぐ。
      const readingGuide: MagazineId = isCivil1 ? 'civil-1-reading-guide' : 'civil-2-reading-guide';
      return {
        top: slot(readingGuide, slug, 'top'),
        inline: [
          slot(soft, slug, 'inline-2'),
          slot(flagship, slug, 'inline-3'),
        ],
        // 記事末は一次の有料教材（2026-11-15）。末尾は冒頭と同じ無料の精読ガイドになり、中間の枠は長い記事（h2 5 本以上かつ 8,000 字）
        // でしか出ないので、2級 16 本・1級 7 本で有料の教材が 1 つも出ていなかった。段階は教科書（12 番）と同じく一次に合わせる。
        end: slot(isCivil1 ? 'civil-1-ichiji-ronten' : 'civil-2-takuitsu-pdf', slug, 'end'),
      };
    }
    if (isCivil1 && CIVIL_SECONDARY_ADJACENT_GUIDES.has(bare)) {
      // 直前対策（civil-1 のみ実在）: 直前総仕上げパック led（2026-09-16・模試3回＋暗記＋出題分析 ¥2,980）
      // ＋ 二次まるごと旗艦 ＋ 直前暗記 ＋ 学科記述。
      return {
        top: slot('civil-1-chokuzen-pack', slug, 'top'),
        inline: [
          slot('civil-1-niji-marugoto-pack', slug, 'inline-2'), // 経験+学科+暗記+模試+分析の最上位バンドル
          slot('civil-1-anki-note', slug, 'inline-3'), // 直前暗記ノート（赤シートPDF付）
          slot('civil-1-gakka-kijutsu', slug, 'inline-4'), // 学科記述 テーマ別出る順
          slot('civil-1-keiken-complete-pack', slug, 'inline-5'),
        ],
      };
    }
    // career/年収/転職・比較系 residual → note 二次 CTA なし（転職導線が担う）
    return EMPTY;
  }

  // 12. 1級土木 textbook（一次テキスト学習）→ 一次の教材だけを出す（2026-11-12・SEO 計画 §3）。
  //     読者は第1次検定の学習中で、二次の経験記述（旧 inline-3）は段階が合わず note 送客率 0.28% だった。
  //     無料の精読ガイド → 一次の出る順ノートの順に並べ、記事末にも出る順ノートを 1 枚出す（手書きカードが無い記事だけ）。
  if (docGroup === 'textbook' && slug.startsWith('civil-construction-1-')) {
    return {
      inline: [
        slot('civil-1-reading-guide', slug, 'inline-1'), // 無料 精読ガイド（一次・出題頻度順の読み方・2026-09-16 公開）
        slot('civil-1-ichiji-ronten', slug, 'inline-3'), // 一次の出る順 合格ノート
      ],
      end: slot('civil-1-ichiji-ronten', slug, 'end'),
    };
  }

  // 13. 1級土木 primary（一次過去問）
  //     top が必須。inline だけだと描画されない（page.tsx の midEligibleGroup は
  //     guide/pillar/textbook/civil-secondary 限定で primary を含まないため）。
  //     2026-08-17 まで inline のみで note CTA が実質ゼロだった（同型欠陥 4 度目）。
  //     【季節切替】一次終了後から二次試験当日までは二次商品を lead にし、
  //     翌日から一次の出る順ノートへ戻す。日付は exam-calendar.json がSSOT。
  if (docGroup === 'primary' && slug.startsWith('civil-construction-1-')) {
    return {
      top: slot(resolveCivil1PrimaryLead(), slug, 'top'),
      inline: [
        slot('civil-1-ichiji-ronten', slug, 'inline-1'), // 一次の出る順ノート（不合格→来年再挑戦の層向け）
        slot('civil-1-reading-guide', slug, 'inline-2'), // 無料 精読ガイド（一次・2026-09-16 公開）
        slot('civil-1-experience-essay', slug, 'inline-4'),
      ],
    };
  }

  // 14. 2級土木 primary（一次過去問）→ 完成答案集の軽め CTA
  //     13 と同じ理由で top が必須。2級後期は 2026-10-25。
  if (docGroup === 'primary' && slug.startsWith('civil-construction-2-')) {
    return {
      top: slot('civil-2-reading-guide', slug, 'top'), // 無料 精読ガイド（一次後期 10/25 の入口・2026-09-16 公開）
      inline: [
        slot('civil-2-experience-essay', slug, 'inline-3'),
      ],
    };
  }

  // 9. コンクリート主任技士 小論文 → 小論文 模範答案集マガジン。
  //    小論文対策ガイド(guide-essay)が最も整合する送客元。published: false の間は
  //    getMagazine が null を返し CTA 非表示（防御的）。
  //    2026-08-13: マガジン公開後にライブ実査したところ **CTA が 1 つも出ていなかった**。
  //    診断士で 2026-07-31 に判明したのと同じ構造（下の 10 番のコメント参照）＝
  //    sidebar（当時まだ定義だけ残っていた）は描画されず、concrete 系は非 HUB で
  //    もくじタイルも出ない。本記事は 15,533 字 / h2 6 で inline の条件自体は満たすが、
  //    それでも出なかったため確実に出る **top（冒頭 CTA）** を追加した（診断士と同じ形）。
  //    2026-08-22: 上位版「実務立場別 模範答案集」(cce-essay-persona-pack) を公開。
  //    ただし inline は本文 8,000 字が条件で本ページでは発火しないため、上位版は
  //    **本文の該当節（4テーマを挙げる「テーマの傾向と準備」）に <MagazineCard> を直接置いた**。
  //    top は入口の 5 本セットのままにして、入口→上位のラダーにする（入口→上位ラダー方針）。
  //    2026-09-04: 最上位アンカー cce-marugoto-pack（¥9,800）を新設。top（入口 ¥2,480）は据え置き、
  //    inline を top と同一マガジンの重複から最上位パックへ差し替えて入口→上位→最上位の 3 段にする。
  //    本ページで inline が実際に描画されるかは 2026-08-13 時点で未確認のため、確実に出る導線は
  //    本文末尾の <MagazineCard id="cce-marugoto-pack">（persona-pack と同じ実績のある機構）が担う。
  //    2026-10-01（DN-0461）: 旧版（模範答案集・実務立場別・立場別/テーマ別パック）を note から削除し、
  //    小論文の導線を令和形式テーマ別（cce-essay-reiwa-pack）へ一本化。本文の <MagazineCard> も同じく差し替え。
  //    2026-10-03（DN-0523）: cce-essay-reiwa-pack は 1立場×1テーマの全40答案（¥5,980）へ組み替え。立場別5テーマ・
  //    立場別合格パック（各8誌）は本文で案内し、top は全40答案のまま（8誌から1つを機械的に選べないため）。
  //    2026-10-26: top を全40答案から無料の立場別もくじ（cce-essay-mokuji）へ。GA4（9/24〜10/21）で top の全40答案は
  //    表示 80・クリック 0、押されていたのは本文の立場別カード（11）。もくじは立場ごとの商品へ振り分ける入口で、年度に依らず
  //    試験後も出せる。全40答案は本文中の <MagazineCard>（guide-essay-themes）に残す。
  if (slug === 'concrete-chief-engineer-guide-essay') {
    return {
      top: slot('cce-essay-mokuji', slug, 'top'),
      inline: [slot('cce-marugoto-pack', slug, 'inline-1')],
    };
  }

  // 9.5. コンクリート主任技士の試験概要・傾向・分野別過去問 → R8四肢択一予想50問。
  //      mix-design は分野特化の配合計算12問を優先し、essay は小論文商品を優先する。
  //      published:false の間は slot() が空になり、公開前リンクは露出しない。
  //      2026-09-17: 試験概要・傾向の 2 本は 択一 直前パック（予想50問＋配合計算＋暗記ノート ¥2,980）を top に昇格。
  //      分野別過去問は予想50問のまま。体系テキスト 7 章（mix-design 除く）は直前暗記ノートを top に置く。
  //      2026-10-05（DN-0529）: 分野別の過去問・テキストは択一商品を出す方針を正とし、後段にあった「textbook-production-qc・
  //      primary-construction の top を小論文 全40答案にする」分岐（ここで先に return するため到達しなかった）を消した。
  //      小論文の商品は guide-essay と全40答案の誌面で案内する。
  //      2026-10-26: 本試験日（exam-calendar.json）の翌日からは直前向け（直前パック・予想50問・暗記ノート）をやめ、
  //      来年にも使える商品へ切り替える。概要・傾向は小論文（令和形式は毎年 1 題で年度に依らない・添削の導線と同じ向き）、
  //      分野別の過去問・テキストは年度に依らない配合計算 12 問。ビルド時の Date.now で決まる（次の deploy から反映）。
  const cceAfterExam = isAfterExamDay('concrete-chief-engineer', 'exam');
  if (slug === 'concrete-chief-engineer-guide-overview' || slug === 'concrete-chief-engineer-guide-trends') {
    return {
      top: slot(cceAfterExam ? 'cce-essay-reiwa-pack' : 'cce-takuitsu-chokuzen-pack', slug, 'top'),
      inline: [],
    };
  }
  if (/^concrete-chief-engineer-primary-/.test(slug) && slug !== 'concrete-chief-engineer-primary-mix-design') {
    return {
      top: slot(cceAfterExam ? 'cce-mix-calculation-practice' : 'cce-r8-mc-50', slug, 'top'),
      inline: [],
    };
  }
  if (/^concrete-chief-engineer-textbook-/.test(slug) && slug !== 'concrete-chief-engineer-textbook-mix-design') {
    return {
      top: slot(cceAfterExam ? 'cce-mix-calculation-practice' : 'cce-anki-note', slug, 'top'),
      inline: [],
    };
  }

  // 10. コンクリート診断士 記述式 → 記述式 模範答案集マガジン。
  //     送客元は「記述式の書き方を知りたい人が必ず通る面」に絞る。
  //     - guide-essay: 記述式対策ガイド（最も整合）
  //     - textbook-assessment / textbook-repair: 問題B の答案で中核になる
  //       「評価・予測」と「対策の選定」の解説。読者が答案の書き方を求める地点
  //     2026-07-31: マガジン公開時に「配線はあるのに CTA が 1 つも出ない」ことが判明した。
  //     inline は中間 CTA 経由（h2>=5 かつ本文 8,000 字が条件）だが診断士は最長 7,364 字で
  //     届かず、sidebar（当時まだ定義だけ残っていた）は描画されなかった。
  //     concrete 系は非 HUB 資格でもくじタイルも出ない。よって **top（冒頭 CTA）で出す**。
  //     textbook 2 本は本文の文脈に紐付けたいので MDX 内 <MagazineCard> が担う（top は置かない）。
  if (slug === 'concrete-diagnostician-guide-essay') {
    return {
      top: slot('cd-essay-magazine', slug, 'top'),
      inline: [slot('cd-essay-magazine', slug, 'inline-1')],
    };
  }

  // 10.1. コンクリート診断士 四肢択一の無料演習8回 → 98問PDF。
  //       各回を解いた直後に、8回分をまとめた印刷用教材へつなぐ。
  if (/^concrete-diagnostician-primary-exercise-0[1-8]$/.test(slug)) {
    return { top: slot('cd-takuitsu-98-pdf', slug, 'top'), inline: [] };
  }

  // 10.5. コンクリート主任技士 配合設計 → 配合計算の分野一致商品。
  //       過去問解説／体系解説を読んだ直後に、別数値のオリジナル12問で定着させる。
  //       published:false の間は slot() が空になり、公開前のリンク露出を防ぐ。
  if (
    slug === 'concrete-chief-engineer-primary-mix-design' ||
    slug === 'concrete-chief-engineer-textbook-mix-design'
  ) {
    return {
      top: slot('cce-mix-calculation-practice', slug, 'top'),
      inline: [],
    };
  }

  // 10.6. コンクリート技士 配合・製造品質管理 → 技士専用の計算・JIS判断教材。
  //       無料48問で基礎確認後、複合計算と品質判断を一段深く反復する分野一致導線。
  //       published:false の間は slot() が空になり、公開前リンクは露出しない。
  if (
    slug === 'concrete-engineer-primary-mix-design' ||
    slug === 'concrete-engineer-textbook-mix-design' ||
    slug === 'concrete-engineer-primary-production-qc' ||
    slug === 'concrete-engineer-textbook-production-qc'
  ) {
    return {
      top: slot('ce-mix-jis-practice', slug, 'top'),
      inline: [],
    };
  }
  // 10.7. コンクリート技士 その他の体系テキスト 4 章 → 直前暗記ノート、概要・学習計画 → 択一 直前パック（2026-09-17・wire-ahead）。
  //       予想40問は令和8年度の試験日までの教材なので、試験の翌日からは暗記ノートへ戻す。
  if (/^concrete-engineer-(textbook|primary)-(materials|properties-testing|construction|environment)$/.test(slug)) {
    return { top: slot(isAfterExamDay('concrete-engineer', 'exam') ? 'ce-anki-note' : 'ce-r8-mc-40', slug, 'top'), inline: [] };
  }
  if (/^concrete-engineer-guide-(overview|study-plan)$/.test(slug)) {
    return { top: slot('ce-marugoto-pack', slug, 'top'), inline: [] };
  }
  //   2026-12-20（DN-1492）: 直前パックは令和8年度の試験日までの教材。翌日からは概要・学習計画と同じ年度に依らない全部パックへ。
  if (/^concrete-engineer-guide-(books|difference-chief|eligibility-2026)$/.test(slug)) {
    return { top: slot(isAfterExamDay('concrete-engineer', 'exam') ? 'ce-marugoto-pack' : 'ce-chokuzen-pack', slug, 'top'), inline: [] };
  }
  // 解答速報（令和8年度・DN-1111）: 試験前は直前パック、試験の翌日からは年度に依存しない暗記ノート
  //   （自己採点のあと、来年に向けて復習する読者を受ける。技術士一次の解答速報と同じ切り替え）。
  // 解答速報（令和8年度・主任技士・DN-0872）: 試験前は択一の直前パック、試験の翌日からは年度に依らない小論文の
  //   令和形式テーマ別（概要・傾向と同じ切り替え。小論文は模範解答が出ないので、振り返りのあと書き直す読者を受ける）。
  if (slug === 'concrete-chief-engineer-guide-r08-answers') {
    return { top: slot(cceAfterExam ? 'cce-essay-reiwa-pack' : 'cce-takuitsu-chokuzen-pack', slug, 'top'), inline: [] };
  }
  if (slug === 'concrete-engineer-guide-r08-answers') {
    // 試験後は正答の確認と結果別の案内を先に読み、復習教材は本文の後で選べるようにする。
    if (isAfterExamDay('concrete-engineer', 'exam')) {
      return { end: slot('ce-anki-note', slug, 'review'), inline: [] };
    }
    return { top: slot('ce-chokuzen-pack', slug, 'top'), inline: [] };
  }

  if (/^concrete-diagnostician-guide-(study-method|trends|juken-tejun)$/.test(slug)) {
    return { top: slot('cd-marugoto-pack', slug, 'top'), inline: [] };
  }
  if (/^concrete-diagnostician-textbook-(deterioration|investigation|maintenance|variation)$/.test(slug)) {
    return { top: slot('cd-takuitsu-98-pdf', slug, 'top'), inline: [] };
  }

  // 旧年度・再試験・令和8年度は560問PDF（令和元〜7年度）の収録外。年度に依存しない要点整理へ案内する。
  const pe1Year = /^pe-first-stage-(h(?:2[3-9]|30)|r0[1-8](?:-retry)?)-(basic|aptitude|construction)$/.exec(slug);
  if (pe1Year && !pe1PdfCovers(NOTE_MAGAZINES['pe1-takuitsu-pdf'].pageMatch!, pe1Year[1], pe1Year[2])) {
    return { top: slot('pe1-anki-note', slug, 'top'), inline: [] };
  }
  // 上下水道・水産の専門教材は未発売。全部門共通の基礎・適性だけを対象として案内する。
  if (/^pe-first-stage-(?:(?:h(?:2[3-9]|30)|r0[1-8](?:-retry)?)-water-supply|guide-water-supply-subject)$/.test(slug)) {
    return { top: slot('pe1-anki-note', slug, 'top'), inline: [],
      scopeNotice: peDeptScopeNotice('上下水道') };
  }
  // 建設・上下水道以外の部門の専門科目（水産・衛生工学・経営工学・情報工学・応用理学・環境）も同じ。部門名は slug から引く
  const pe1Dept = /^pe-first-stage-(?:h(?:2[3-9]|30)|r0[1-8](?:-retry)?)-([a-z-]+)$/.exec(slug)?.[1];
  const pe1DeptSubject = PE_FIRST_STAGE_SUBJECTS.find((s) => s.key === pe1Dept && PE_FIRST_STAGE_OTHER_DEPTS.has(s.key));
  if (pe1DeptSubject) {
    const dept = pe1DeptSubject.label;
    return { top: slot('pe1-anki-note', slug, 'top'), inline: [],
      scopeNotice: peDeptScopeNotice(`${dept}部門`) };
  }

  // 11. 高流入なのに note 導線が無かった 5 面（DN-0128・2026-08-25）。
  //     W33/W34/W35 と 3 週続けて Must に挙がり続けた面のうち、実際に未配線だったもの。
  //     （r08-primary と competency-revision-r8 は W33 時点で top 配線済みだったが、
  //      report-monetization-coverage が placement.top を数えていなかったため未配線に見えていた。
  //      レポート側を同日修正済み。）
  //
  //     いずれも **top（冒頭 CTA）** を主に使う。理由は 9・10 と同じ:
  //       - inline（中間 CTA）は midEligibleGroup=guide/pillar/textbook/civil-secondary かつ
  //         h2>=5 かつ本文 8,000 字が条件（page.tsx）。primary は対象外
  //       - concrete 2 資格と技術士一次は非 HUB でもくじタイルも出ない＝top が唯一の置き場
  //     条件を満たす 2 面だけ inline も併記して中間 CTA を発火させる。

  // 一次過去問は商品台帳の pageMatch（収録年度・科目）から共通解決する。
  // 技術士 第一次試験 ガイド（2026-09-17）: 科目ガイド・計算ガイドは直前暗記ノート、概要・学習計画は直前パック（過去問PDF＋暗記）を top。
  // published:false の間は slot() が空になり露出しない（wire-ahead）。
  if (/^pe-first-stage-guide-(basic-subject|aptitude-subject|construction-subject|calculus-numerical-calculation|matrix-vector-calculation|resistance-circuit-calculation)$/.test(slug)) {
    return { top: slot('pe1-anki-note', slug, 'top'), inline: [] };
  }
  // 2026-10-26: 試験日（11/22）の翌日からは「直前」の直前パックをやめ、年度をまたいで使う過去問 PDF へ。
  //   暗記ノートは説明に試験日・年度が無く、旧年度・上下水道ページの理由（年度に依存しない要点整理）も変わらないので据え置く。
  if (slug === 'pe-first-stage-guide-overview' || slug === 'pe-first-stage-guide-study-plan') {
    return { top: slot(pe1LeadMagazineId(), slug, 'top'), inline: [] };
  }
  // 解答速報: 試験前は直前パック、翌日からは自己採点のあとに続けやすい過去問 PDF。
  //   末尾の本文カードは二次の入口（必須科目I）に固定で、一次合格の見込みがある読者を受ける。
  if (slug === 'pe-first-stage-guide-r08-answers') {
    return { top: slot(pe1LeadMagazineId(), slug, 'top'), inline: [] };
  }
  // 合格後のロードマップ: 次の受験段階は建設部門の二次試験なので、入口の必須科目I 模範解答集へ。
  if (slug === 'pe-first-stage-guide-after-pass') {
    return { top: slot('pe-construction-required-magazine', slug, 'top'), inline: [] };
  }

  // コンクリート診断士 試験概要（19users・非HUB で商品到達性ゼロだった）→ 記述式 模範答案集。
  // 本文が「四肢択一40問と記述式」で合否の分かれ目に触れる面。guide / h2=6 / 10,280字 で
  // 中間 CTA の条件（h2>=5・8,000字）を満たすため inline も置く。
  if (slug === 'concrete-diagnostician-guide-overview') {
    return {
      top: slot('cd-marugoto-pack', slug, 'top'),
      inline: [slot('cd-essay-magazine', slug, 'inline-1')],
    };
  }

  // RCCM（2026-09-16 新設・ガイドのみ）: 問題別ガイドは対応する単品（問題III 模範論文集／問題I テンプレ／択一予想50問）、
  //   全体像・学習計画・受験資格・技術士との違いの 4 本は まるごとパック（問題I〜IV 全対応）を top。
  if (slug.startsWith('rccm-')) {
    const product: MagazineId =
      slug === 'rccm-guide-mondai1-keiken-ronbun' ? 'rccm-mondai1-template'
      : slug === 'rccm-guide-mondai2-4-takuitsu' ? 'rccm-takuitsu-yosou-50'
      : slug === 'rccm-guide-mondai3-themes-2026' ? 'rccm-mondai3-magazine'
      : 'rccm-marugoto-pack';
    // 択一ガイドは直前暗記ノート（2026-09-17）を本文中間に添える（top は予想50問のまま）。
    const inline = slug === 'rccm-guide-mondai2-4-takuitsu' ? [slot('rccm-anki-note', slug, 'inline-1')] : [];
    return { top: slot(product, slug, 'top'), inline };
  }

  // 測量士（2026-10-28 に商品を公開・DN-0899）: 午後記述の分野別マガジンを主力にし、
  //   午後記述ガイドと午前の過去問（計算の基礎が重なる）には計算の型20 を本文中間に添える。
  //   2026-12-02: 測量士補（surveyor-primary-*・surveyor-guide-assistant-*）は直前パックと過去問PDF、
  //   午前（surveyor-gozen-*・surveyor-guide-gozen-bunya）は午前の過去問PDFと午前＋午後の合格パック。
  //   新商品は公開前（noteUrl 空）のあいだ getMagazine が null を返すので、そのあいだは従来の午後マガジンを top に残し
  //   （CTA ゼロページを作らない）、公開されたら自動で新しい枠へ切り替わる。
  if (slug.startsWith('surveyor-')) {
    if (slug.startsWith('surveyor-primary-') || slug.startsWith('surveyor-guide-assistant-')) {
      const keisan = slug === 'surveyor-guide-assistant-keisan' || slug.startsWith('surveyor-primary-');
      return {
        top: slot(getMagazine('assistant-surveyor-chokuzen-pack') ? 'assistant-surveyor-chokuzen-pack' : 'surveyor-gogo-bunya-magazine', slug, 'top'),
        inline: [
          slot('assistant-surveyor-pdf', slug, 'inline-1'),
          ...(keisan ? [slot('surveyor-keisan-20', slug, 'inline-2')] : []),
        ],
      };
    }
    if (slug.startsWith('surveyor-gozen-') || slug === 'surveyor-guide-gozen-bunya') {
      return {
        top: slot(getMagazine('surveyor-gozen-pdf') ? 'surveyor-gozen-pdf' : 'surveyor-gogo-bunya-magazine', slug, 'top'),
        inline: [slot('surveyor-gozen-gogo-pack', slug, 'inline-1')],
      };
    }
    const keisan = slug === 'surveyor-guide-gogo-bunya';
    return {
      top: slot(slug === 'surveyor-guide-study-plan' ? 'surveyor-gogo-pack' : 'surveyor-gogo-bunya-magazine', slug, 'top'),
      inline: keisan ? [slot('surveyor-keisan-20', slug, 'inline-1')] : [],
    };
  }

  // ITパスポート（2026-12-11 に商品を公開）: 過去問とガイドの全ページで、直前パック（公開前は過去問PDF）を top、
  //   直前暗記ノートを本文中間に出す。
  if (slug.startsWith('it-passport-')) {
    return {
      top: slot(getMagazine('it-passport-chokuzen-pack') ? 'it-passport-chokuzen-pack' : 'it-passport-pdf', slug, 'top'),
      // 本文中間に出るのは inline の先頭 1 つ。パック公開後は、テクノロジ系の過去問に過去問PDF、ほかは暗記ノートを出し分ける
      inline: getMagazine('it-passport-chokuzen-pack') && slug.endsWith('-technology')
        ? [slot('it-passport-pdf', slug, 'inline-1'), slot('it-passport-anki-note', slug, 'inline-2')]
        : [slot('it-passport-anki-note', slug, 'inline-1')],
    };
  }

  // 基本情報・応用情報（2026-12-12 に過去問PDF とノートを公開）: 全ページで直前パック（公開前は過去問PDF）を top に出し、
  //   本文中間は、科目B・午後のページにノート、ほかのページに過去問PDF を出す（本文中間に出るのは inline の先頭 1 つ）。
  if (slug.startsWith('fundamental-information-engineer-')) {
    const kamokuB = slug.includes('kamoku-b');
    return {
      top: slot(getMagazine('fe-chokuzen-pack') ? 'fe-chokuzen-pack' : 'fe-pdf', slug, 'top'),
      inline: [slot(kamokuB ? 'fe-kamoku-b-note' : 'fe-pdf', slug, 'inline-1')],
    };
  }
  if (slug.startsWith('applied-information-engineer-')) {
    // 午後（secondary）のページは本文中間の枠が無いので、午後ノートは記事末に出す
    const gogo = slug.includes('secondary-') || slug.includes('gogo');
    return {
      top: slot(getMagazine('ap-chokuzen-pack') ? 'ap-chokuzen-pack' : 'ap-pdf', slug, 'top'),
      ...(gogo ? { end: slot('ap-gogo-note', slug, 'end') } : {}),
      inline: [slot(gogo ? 'ap-gogo-note' : 'ap-pdf', slug, 'inline-1')],
    };
  }

  // 行政書士（2026-12-12 に過去問PDF を公開）: 過去問とガイドの全ページで過去問PDF を top に出す。
  // 記述式を含む年度ページは、解き終えたあとの記事末に記述式の演習を出す。
  if (slug.startsWith('administrative-scrivener-')) {
    return {
      top: slot('gyosei-pdf', slug, 'top'),
      ...(slug.endsWith('-tashi-kijutsu') ? { end: slot('gyosei-kijutsu-12', slug, 'end') } : {}),
      inline: [],
    };
  }

  // 舗装の年度別一般試験（1級・2級の r04〜r08）: 解説は無料で読めるので、同じ級の応用試験の選択問題教材を top に1つだけ置く。
  const pavementGeneralExam = /^pavement-grade-([12])-r0[4-8]$/.exec(slug);
  if (pavementGeneralExam) {
    const magazineId = pavementGeneralExam[1] === '1' ? 'pavement-1-sentaku-hinshutsu' : 'pavement-2-sentaku-hinshutsu';
    return {
      scopeNotice: '一般試験の解説はこのページで無料で読めます。以下は同じ級の応用試験で選択問題を練習する方の教材です。',
      top: slot(magazineId, slug, 'top'),
      inline: [],
    };
  }

  // 舗装（2026-10-28 に商品を公開・DN-0899）: 経験記述ガイドは 1級の模範答案集と 2級の模範答案、
  //   選択問題ガイドは頻出論点、全体像・学習計画は 1級の模範答案集を主力に頻出論点を添える。
  if (slug.startsWith('pavement-guide-')) {
    if (slug === 'pavement-guide-keiken-kijutsu') {
      return { top: slot('pavement-1-keiken-magazine', slug, 'top'), inline: [slot('pavement-2-keiken', slug, 'inline-1')] };
    }
    if (slug === 'pavement-guide-sentaku-hinshutsu') {
      return { top: slot('pavement-1-sentaku-hinshutsu', slug, 'top'), inline: [] };
    }
    if (slug === 'pavement-guide-study-plan') {
      return { top: slot('pavement-1-pack', slug, 'top'), inline: [slot('pavement-1-sentaku-hinshutsu', slug, 'inline-1')] };
    }
    return { top: slot('pavement-1-keiken-magazine', slug, 'top'), inline: [slot('pavement-1-sentaku-hinshutsu', slug, 'inline-1')] };
  }

  // 管工事（2026-11-04 に展開中へ昇格・DN-0452）: 第二次検定の施工記述が唯一の商品なので、全ガイドの top に置く。
  // 上下水道部門（DN-0349・0350）: 全受験者が解く必須科目I を上に置き、選択科目のガイドだけ選択科目の教材を上にする。
  if (slug === 'pe-water-supply-guide-sentaku-kamoku') {
    return { top: slot('pe-water-supply-magazine', slug, 'top'), inline: [slot('pe-water-supply-pack', slug, 'inline-1')] };
  }
  if (slug === 'pe-water-supply-guide-study-plan') {
    return { top: slot('pe-water-supply-pack', slug, 'top'), inline: [] };
  }
  if (slug.startsWith('pe-water-supply-guide-')) {
    return { top: slot('pe-water-required-magazine', slug, 'top'), inline: [] };
  }
  // 管工事の主力は両級に使える機器別バンク。1級の令和8年度の出題予想（PC-011）は年度と級が限られる。
  // 第一次検定の年度別過去問（DN-1523）は一次の復習が先なので、冒頭と本文中に出さず記事末で次の段階として案内する。
  if (slug.startsWith('pipe-work-primary-')) {
    return {
      scopeNotice: 'まずはこのページで第一次検定を復習してください。以下は、次の段階の第二次検定（施工記述）で使う教材です。',
      end: slot('pipe-work-sekou-kijutsu-bank', slug, 'end'),
      inline: [],
    };
  }
  // 工程表は本文の無料の例題と解説が先。問題4・5の教材は冒頭に置かず記事末だけにする。
  if (slug === 'pipe-work-guide-kotei-hyo') {
    return { end: slot('pipe-work-sekou-kijutsu-bank', slug, 'end'), inline: [] };
  }
  if (slug.startsWith('pipe-work-')) {
    const bank = slot('pipe-work-sekou-kijutsu-bank', slug, 'top');
    // 出題予想は級が混ざる概要の記事末だけ（冒頭は両級の教材で、級の違いを本文で確かめてから1級向けに進む）
    if (slug === 'pipe-work-guide-overview' && isPipeWorkR8ForecastOpen() && getMagazine('pipe-work-1-r8-yosou')) {
      return { top: bank, end: slot('pipe-work-1-r8-yosou', slug, 'end'), inline: [] };
    }
    return { top: bank, inline: [] };
  }

  return EMPTY;
}

// カテゴリ hub（/category/{slug}）の note CTA は、上位数誌の直リンク列（旧 CATEGORY_MAGAZINES /
// resolveCategoryMagazines）を廃し、資格別リッチ背景×HTML文字＋もくじ集約の resolveHubCta
// （src/lib/hub-cta.ts）へ一本化した（2026-07-06）。旧「季節モード」（resolveSeasonalHubMagazine/
// SEASONAL_HUB）は 2026-07-05 に resolveHubCta へ置き換えて撤去済み。
