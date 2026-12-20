import { buildMagazineUrl, getMagazine, type MagazineId } from './note-magazines';

/**
 * 2級土木 施工経験記述の「工種別パック」を、工種 → 悩み → 無料の答案1例 → 教材の順で見せる段（DN-0971）。
 * 並びと悩みの文言だけをここに持ち、価格・名称・公開状態は note-magazines（config/products.json 由来）から読む。
 * 未公開・棚外しのパックは getMagazine() が null を返すので自動で段から消える。
 */
export interface KoshuRung {
  readonly magazineId: MagazineId;
  /** 読者が自分の仕事として選ぶ工種名 */
  readonly koshu: string;
  /** その工種で答案を書くときに詰まりやすい点 */
  readonly trouble: string;
}

export const CIVIL2_KOSHU_RUNGS: readonly KoshuRung[] = [
  { magazineId: 'civil-2-keiken-local-road-pack', koshu: '市町村道の維持修繕', trouble: '交通規制中の安全と、舗装の品質をどう書き分けるか' },
  { magazineId: 'civil-2-keiken-paving-pack', koshu: '舗装の新設・修繕', trouble: '温度・転圧の品質管理を、自分の数値で書けない' },
  { magazineId: 'civil-2-keiken-earthwork-slope-pack', koshu: '土工・造成・法面', trouble: '締固め・排水・法面の安全を工程と両立して書く' },
  { magazineId: 'civil-2-keiken-concrete-foundation-pack', koshu: 'コンクリート構造物・基礎', trouble: '打設・養生の品質と、掘削まわりの安全の書き方' },
  { magazineId: 'civil-2-keiken-river-disaster-pack', koshu: '河川・砂防・災害復旧', trouble: '出水期の工程と、仮設の安全をどう書くか' },
  { magazineId: 'civil-2-keiken-water-drainage-pack', koshu: '上下水道・管工事', trouble: '管の据付精度と、埋設物・掘削の安全の書き方' },
  { magazineId: 'civil-2-keiken-bridge-repair-pack', koshu: '橋梁・構造物の補修', trouble: '補修の品質確認と、高所・供用中の安全の書き方' },
  { magazineId: 'civil-2-keiken-port-coast-pack', koshu: '港湾・漁港・海岸', trouble: '海象に左右される工程と、水上作業の安全' },
  { magazineId: 'civil-2-keiken-agri-forest-pack', koshu: '農業土木・林道', trouble: '山間部の施工条件を、品質・工程にどう結ぶか' },
  { magazineId: 'civil-2-keiken-park-private-pack', koshu: '公園・公共施設・民間外構', trouble: '小規模工事で3管理を書き分ける材料が足りない' },
];

export interface ResolvedKoshuRung extends KoshuRung {
  readonly href: string;
  readonly price: string | undefined;
  readonly trackLabel: string;
}

/** 公開中のパックだけを、計測ラベル付きの URL で返す。 */
export function resolveKoshuRungs(utmPrefix: string): ResolvedKoshuRung[] {
  return CIVIL2_KOSHU_RUNGS.flatMap((rung) => {
    const magazine = getMagazine(rung.magazineId);
    if (!magazine) return [];
    const utm = `${utmPrefix}-${rung.magazineId.replace(/^civil-2-keiken-|-pack$/g, '')}`;
    return [{ ...rung, href: buildMagazineUrl(magazine, utm), price: magazine.price, trackLabel: `${rung.magazineId}:${utm}` }];
  });
}
