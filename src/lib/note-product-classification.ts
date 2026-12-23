import lineup from '../../config/product-lineup.json';
import { classifyProduct } from './product-classification.mjs';
import { getMagazine, NOTE_MAGAZINES, type MagazineId } from './note-magazines';

/** 形式は商品のIDで決める。価格・商品名・対象範囲は商品台帳だけが持つ。 */
const MATERIAL_RULES = [
  ['membership', /^civil-membership-/],
  ['oral', /oral/],
  ['reading', /reading-guide$/],
  ['pdf', /takuitsu.*pdf$|^(assistant-surveyor|surveyor-gozen|it-passport|fe|ap|gyosei)-pdf$/],
  ['notes', /anki-note$|ichiji-ronten$|r8-bunseki$|^surveyor-keisan-20$|^pavement-[12]-sentaku-hinshutsu$|^assistant-surveyor-tekeisan-48$|^pavement-2-sentaku-anaume-80$|^pipe-work-setsubi-zenpan-30$|^pipe-work-1-kotei-3$|^pipe-work-2-kotei-tanbun$|^pipe-work-anzen-anaume-40$|^civil-2-ichiji-tokinaoshi-48$|^fe-kamoku-b-note$|^ap-gogo-note$/],
  ['practice', /mock3-pdf$|mix-.*practice$|r8-mc-(40|50)$|takuitsu-yosou-50$|^r8-essay-forecast$/],
  ['written', /^essay-.*-magazine$|-r\d{2}-set$|experience-essay$|pastexam-essay$|combo-essay$|keiken-|koji-bank$|small-infra-|gakka-kijutsu$|essay-reiwa-pack$|essay-mokuji$|^cd-(essay-magazine|structure-case-bank|road-bridge-pack|water-underground-pack|building-facility-pack|problem-[ab]-pack)$|^pe-(construction|water)-.*-magazine$|^rccm-mondai[13]-|^setsumon3-|^tradeoff-|^surveyor-gogo-bunya-magazine$|^surveyor-gogo-tanbun-20$|^pavement-2-keiken$|^pipe-work-sekou-kijutsu-bank$|^pipe-work-1-r8-yosou$|^pipe-work-1-suikou-12$|^gyosei-kijutsu-12$/],
  ['pack', /pack$/],
] as const;

export function classifyNoteProduct(id: string) {
  if (!getMagazine(id as MagazineId)) return null;
  const cells = classifyProduct(lineup.rules.note, id);
  const material = MATERIAL_RULES.find(([, pattern]) => pattern.test(id))?.[0];
  if (!cells?.length || !material) return null;
  const [qualification, stage] = cells[0]!.split(':');
  return { qualification: qualification!, stage: stage!, cells, material, family: `${qualification}-${material}` };
}

/** 商品台帳の対象範囲でページを照合する。複数一致は曖昧な配線として止める。 */
export function matchNoteProductPage(slug: string): MagazineId | null {
  const matches = Object.values(NOTE_MAGAZINES).filter(product =>
    getMagazine(product.id as MagazineId) && product.pageMatch && new RegExp(product.pageMatch).test(slug));
  if (matches.length > 1) throw new Error(`Ambiguous note products for ${slug}: ${matches.map(p => p.id).join(', ')}`);
  return matches[0]?.id as MagazineId | undefined ?? null;
}
