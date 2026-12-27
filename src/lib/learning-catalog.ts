import productsData from '../../config/products.json';
import registry from '../../config/qualification-registry.json';
import lineup from '../../config/product-lineup.json';
import { buildExamCards } from './home-exam-cards';
import { getCategoryBySlug, getCategoryHubPath } from './categories';
import { getMagazine, buildMagazineUrl, type MagazineId } from './note-magazines';
import { listedCoconalaServices } from './coconala-services';
import { QUALIFICATION_TO_EXAM_KEY } from './exam-brand';
import { classifyProduct } from './product-classification.mjs';
import { categoryLeadMagazineId } from './magazine-placement';
import { withTensakuDeadline } from './exam-dates';
import { qualificationShortLabel } from './qualification-names';
import { mokujiFor } from './note-mokuji';
import { materialIdentity } from './material-identity';
import { withNoteUtm } from './note-utm';
import { coconalaAffiliateHref } from '@/config/affiliate-creatives';
import { noteCtaImage, noteCtaQualificationTile } from './note-cta-images';

export type LearningProduct = {
  id: string;
  channel: 'note' | 'kindle' | 'coconala';
  title: string;
  /** 対象の部門が 1 つに絞れない教材だけ、対象を書く（資格の見出しだけでは分からない） */
  audience?: string;
  /** 教材の形（口頭試験の教材・単品 / 月額の添削・相談 など） */
  form: string;
  href: string;
  deadline: string;
  /** 添削・相談だけ: 月額（定期購入）か、1本ごとの単発か */
  plan?: 'single' | 'monthly';
};

export type LearningQualification = {
  id: string;
  label: string;
  shortLabel: string;
  siteHref: string;
  noteIndex: { title: string; href: string } | null;
  /** もくじより先に、カードの 2 行目へ直接出す主力の教材（FEATURED_NOTE の資格だけ） */
  featured: LearningProduct | null;
  materials: LearningProduct[];
  support: LearningProduct[];
  /** カードの主力の note の行（主力教材、無ければ教材の目次）に添える完成画像。target は付ける行（商品 id か 'mokuji'） */
  leadImage: { target: string; src: string; width: number; height: number; alt: string } | null;
};

type ProductRecord = {
  id: string;
  channel: string;
  qualification: string;
  catalog: { status?: string; asin?: string; title: string };
};

const groups: Record<string, { members: string[] }> = registry.groups;

/**
 * /links の発信の優先順（2026-10-31 の運営者の決定）。技術士一次→技術士の二次→コンクリート→土木→RCCM の順に先頭へ置き、
 * スマホの 1 画面目は技術士一次にする（e2e/mobile.spec.ts が見る）。ここに無い資格は資格の台帳の順で後ろに続く。
 */
const LINKS_PRIORITY = [
  'pe-first-stage', 'pe-construction', 'pe-comprehensive-management',
  'concrete-engineer', 'concrete-chief-engineer', 'concrete-diagnostician',
  'civil-construction-1', 'civil-construction-2', 'rccm',
];


/** 商品台帳はサーバーで読む。クライアントへ渡すのは公開用の項目だけ。 */
export function buildLearningCatalog(): LearningQualification[] {
  const qualifications = buildExamCards().map((exam) => {
    const qualification = getCategoryBySlug(exam.slug)?.qualification ?? exam.slug;
    const key = QUALIFICATION_TO_EXAM_KEY[qualification];
    const index = key ? mokujiFor(key) : null;
    return {
      id: exam.slug,
      label: exam.label,
      shortLabel: qualificationShortLabel(qualification),
      qualification,
      siteHref: getCategoryHubPath(exam.slug),
      noteIndex: index ? {
        title: index.title,
        href: withNoteUtm(index.noteUrl, 'links', { content: `mokuji-${key}` }),
      } : null,
      scope: [qualification, ...(groups[qualification]?.members ?? [])],
      materials: [] as LearningProduct[],
      support: [] as LearningProduct[],
    };
  });
  const services = new Map(listedCoconalaServices().map((service) => [service.id, service]));

  for (const record of productsData.products as ProductRecord[]) {
    let product: LearningProduct;
    let scope = [record.qualification];
    const base = { id: record.id, deadline: '' };
    if (record.channel === 'note') {
      const note = getMagazine(record.id as MagazineId);
      if (!note || note.retiredAt) continue;
      // 複数資格に対応する口頭対策・共通教材は、既存の分類を使う。
      const cells = classifyProduct(lineup.rules.note, record.id);
      if (cells?.length) scope = cells.map((cell) => cell.split(':')[0]!);
      const identity = materialIdentity(record.id);
      product = {
        ...base, channel: 'note', form: identity?.form ?? '教材', ...(identity && scope.length > 1 ? { audience: identity.audience } : {}), title: note.shortTitle ?? note.title,
        href: buildMagazineUrl(note, `links-${record.id}`),
      };
    } else if (record.channel === 'coconala') {
      const service = services.get(record.id);
      if (!service) continue;
      scope = [...service.examScope];
      product = {
        ...base, channel: 'coconala', title: service.shortTitle ?? service.title,
        plan: service.priceNote?.startsWith('月額') ? 'monthly' : 'single',
        form: service.priceNote?.startsWith('月額') ? '月額の添削・相談' : '1回ごとの添削・相談',
        href: coconalaAffiliateHref(service.serviceUrl),
        deadline: service.examScope.includes('concrete-chief-engineer')
          ? withTensakuDeadline('concrete-chief-engineer', 'exam', '') : '',
      };
    } else if (record.channel === 'kindle') {
      const book = record.catalog;
      if (book.status !== 'live') continue;
      if (!book.asin || !/^[A-Z0-9]{10}$/.test(book.asin)) {
        throw new Error(`公開書籍 ${record.id} の ASIN が不正です`);
      }
      product = {
        ...base, channel: 'kindle', form: '電子書籍', title: book.title,
        href: `https://www.amazon.co.jp/dp/${book.asin}`,
      };
    } else continue;

    const expanded = scope.flatMap((id) => [id, ...(groups[id]?.members ?? [])]);
    const targets = qualifications.filter((exam) => exam.scope.some((id) =>
      expanded.includes(id) || expanded.includes(QUALIFICATION_TO_EXAM_KEY[id] ?? '')));
    if (!targets.length) throw new Error(`公開商品 ${record.id} に対応する資格の入口がありません`);
    for (const exam of targets) {
      (product.channel === 'coconala' ? exam.support : exam.materials).push(product);
    }
  }

  const cards = qualifications.map(({ scope: _scope, qualification: _qualification, ...exam }) => {
    // 先頭の教材は台帳（config/site-cta-surfaces.json・DN-1223）: 試験の前後の季節の商品、単品・パックへ案内する資格はその商品。
    // もくじへ寄せる資格の季節外は先頭を決めず、もくじ（全教材の目次）を先に見せる。
    const lead = categoryLeadMagazineId(exam.id);
    // 既存の主教材を先頭へ。電子書籍も折りたたみの外から選べるようにする。
    const notes = exam.materials.filter((product) => product.channel === 'note');
    const first = exam.materials.find((product) => product.id === lead) ?? notes[0] ?? exam.materials[0];
    const book = exam.materials.find((product) => product.channel === 'kindle');
    const preview = [first, book, ...notes, ...exam.materials].filter((product): product is LearningProduct => !!product);
    const featured = lead ? exam.materials.find((product) => product.id === lead) ?? null : null;
    // 主力の行の画像: 主力教材は商品の完成画像（無ければ資格の画像）、もくじは資格の画像。どちらも無ければ先頭の note 教材
    // 資格の画像は資格トップ（hub-cta）と同じく slug で引く。測量士はまとまりの id（surveying）だと見つからない
    const tile = noteCtaQualificationTile(exam.id);
    const leadTarget = featured ?? (exam.noteIndex ? null : notes[0] ?? null);
    const image = leadTarget ? noteCtaImage(leadTarget.id, 'tile', 'lead') ?? tile : exam.noteIndex ? tile : undefined;
    const leadImage = image ? { target: leadTarget?.id ?? 'mokuji', src: image.src, width: image.width, height: image.height, alt: image.alt } : null;
    return { ...exam, featured, leadImage, materials: [...new Map(preview.map((product) => [product.id, product])).values()] };
  });
  const rank = (id: string) => { const i = LINKS_PRIORITY.indexOf(id); return i === -1 ? LINKS_PRIORITY.length : i; };
  // 優先の資格を先頭へ。それ以外は資格の台帳の順（buildExamCards の順）のまま後ろに続く（sort は安定）
  return cards.sort((a, b) => rank(a.id) - rank(b.id));
}
