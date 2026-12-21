/**
 * 写真の下帯を出す幅の決まり（DN-1514・2026-12-21 表示監査）。帯の文字は枠の幅で大きさが決まる（ContentThumbnail: 10px〜18px・5.6cqw、左右の余白 5cqw ずつ）ので、
 * 文字の幅（全角 1・半角 0.6 の概算）から「この幅以上の枠なら収まる」最小の枠の内幅を求め、その幅からだけ帯を出す（CSS のコンテナクエリ）。
 * 狭い枠で正式な名前が収まらないときは台帳の短い名前（short）を出し、それも収まらなければ帯を省く（写真と隣の題名が残る）。文字を小さくして詰めない。
 *
 * 枠の型: small＝96px の記事末・右の欄（帯を出さない）／list＝124〜204px の一覧（収まる幅だけ）／card＝上に画像のカード（出す）。
 */
export type BandFrame = 'small' | 'list' | 'card';

const MIN_FONT = 10;
const MAX_FONT = 18;
const FONT_RATIO = 0.056;
const PAD_RATIO = 0.1;

/** 文字の幅（em）。ASCII は 0.6・それ以外は 1、実測（2026-12-21 の幅の全件検査で概算の最大 1.016 倍）に 3% の余裕を足す */
function bandTextEm(text: string): number {
  return [...text].reduce((sum, ch) => sum + (/[\x20-\x7e]/.test(ch) ? 0.6 : 1), 0) * 1.03;
}

/** 帯の文字が収まる最小の枠の内幅（px）。収まらなければ Infinity */
export function bandMinWidth(text: string): number {
  const em = bandTextEm(text);
  const room = 1 - PAD_RATIO;
  // 枠が狭いうちは文字 10px 固定・広がると 5.6cqw で大きくなり、18px で頭打ち
  const atMin = (em * MIN_FONT) / room;
  if (atMin * FONT_RATIO <= MIN_FONT) return Math.ceil(atMin) + 2;
  if (em * FONT_RATIO <= room) return Math.ceil(MIN_FONT / FONT_RATIO) + 2;
  return Math.ceil((em * MAX_FONT) / room) + 2;
}

// Tailwind が拾えるよう、コンテナクエリの境界は完全なクラス文字列で持つ（内幅の段階）
const STEPS = [0, 100, 110, 122, 130, 140, 150, 166, 178, 186, 202, 240, 320] as const;
type Step = (typeof STEPS)[number];
const SHOW_FROM: Record<Step, string> = {
  0: 'flex', 100: 'hidden @min-[100px]:flex', 110: 'hidden @min-[110px]:flex', 122: 'hidden @min-[122px]:flex', 130: 'hidden @min-[130px]:flex',
  140: 'hidden @min-[140px]:flex', 150: 'hidden @min-[150px]:flex', 166: 'hidden @min-[166px]:flex', 178: 'hidden @min-[178px]:flex',
  186: 'hidden @min-[186px]:flex', 202: 'hidden @min-[202px]:flex', 240: 'hidden @min-[240px]:flex', 320: 'hidden @min-[320px]:flex',
};
const SHOW_BETWEEN: Partial<Record<Step, Partial<Record<Step, string>>>> = {
  0: { 100: 'flex @min-[100px]:hidden', 110: 'flex @min-[110px]:hidden', 122: 'flex @min-[122px]:hidden', 130: 'flex @min-[130px]:hidden', 140: 'flex @min-[140px]:hidden', 150: 'flex @min-[150px]:hidden', 166: 'flex @min-[166px]:hidden', 178: 'flex @min-[178px]:hidden', 186: 'flex @min-[186px]:hidden', 202: 'flex @min-[202px]:hidden', 240: 'flex @min-[240px]:hidden', 320: 'flex @min-[320px]:hidden' },
  100: { 110: 'hidden @min-[100px]:flex @min-[110px]:hidden', 122: 'hidden @min-[100px]:flex @min-[122px]:hidden', 130: 'hidden @min-[100px]:flex @min-[130px]:hidden', 140: 'hidden @min-[100px]:flex @min-[140px]:hidden', 150: 'hidden @min-[100px]:flex @min-[150px]:hidden', 166: 'hidden @min-[100px]:flex @min-[166px]:hidden', 178: 'hidden @min-[100px]:flex @min-[178px]:hidden', 186: 'hidden @min-[100px]:flex @min-[186px]:hidden', 202: 'hidden @min-[100px]:flex @min-[202px]:hidden', 240: 'hidden @min-[100px]:flex @min-[240px]:hidden', 320: 'hidden @min-[100px]:flex @min-[320px]:hidden' },
  110: { 122: 'hidden @min-[110px]:flex @min-[122px]:hidden', 130: 'hidden @min-[110px]:flex @min-[130px]:hidden', 140: 'hidden @min-[110px]:flex @min-[140px]:hidden', 150: 'hidden @min-[110px]:flex @min-[150px]:hidden', 166: 'hidden @min-[110px]:flex @min-[166px]:hidden', 178: 'hidden @min-[110px]:flex @min-[178px]:hidden', 186: 'hidden @min-[110px]:flex @min-[186px]:hidden', 202: 'hidden @min-[110px]:flex @min-[202px]:hidden', 240: 'hidden @min-[110px]:flex @min-[240px]:hidden', 320: 'hidden @min-[110px]:flex @min-[320px]:hidden' },
  122: { 130: 'hidden @min-[122px]:flex @min-[130px]:hidden', 140: 'hidden @min-[122px]:flex @min-[140px]:hidden', 150: 'hidden @min-[122px]:flex @min-[150px]:hidden', 166: 'hidden @min-[122px]:flex @min-[166px]:hidden', 178: 'hidden @min-[122px]:flex @min-[178px]:hidden', 186: 'hidden @min-[122px]:flex @min-[186px]:hidden', 202: 'hidden @min-[122px]:flex @min-[202px]:hidden', 240: 'hidden @min-[122px]:flex @min-[240px]:hidden', 320: 'hidden @min-[122px]:flex @min-[320px]:hidden' },
};

const stepAtLeast = (px: number): Step | null => STEPS.find((s) => s >= px) ?? null;

export interface BandSpan { readonly text: string; readonly className: string }

/** 枠の型と帯の文字から、出す帯（1〜2 個・コンテナクエリのクラスつき）を返す。空なら帯を出さない */
export function bandPlan(band: { text: string; short?: string | undefined }, frame: BandFrame): BandSpan[] {
  if (frame === 'small') return [];
  const full = stepAtLeast(bandMinWidth(band.text));
  if (frame === 'card') return [{ text: band.text, className: full === null ? 'hidden' : SHOW_FROM[full] }];
  if (full === null) return [];
  const short = band.short ? stepAtLeast(bandMinWidth(band.short)) : null;
  if (short === null || short >= full) return [{ text: band.text, className: SHOW_FROM[full] }];
  const between = SHOW_BETWEEN[short]?.[full];
  return between
    ? [{ text: band.short!, className: between }, { text: band.text, className: SHOW_FROM[full] }]
    : [{ text: band.text, className: SHOW_FROM[full] }];
}

/**
 * 96px の小型枠では写真の帯を省くので、帯にしか無い識別の語（「トンネル（山岳工法）」の「山岳工法」）を題名の隣に補う。
 * 帯の文字が題名を含み、それより長いときだけ（帯が別の言い回しの見出しなら補わない・同じ語を二重に出さない）
 */
export function bandSupplement(title: string, band: { text: string } | null | undefined): string | null {
  if (!band) return null;
  const text = band.text.trim();
  if (!text.startsWith(title) || text.length <= title.length) return null;
  // 語の切れ目（括弧・中黒・空白）で続くときだけ。「盛土の施工と締固め」の「の施工…」のような文の続きは補わない
  if (!/^[（(・\s]/.test(text.slice(title.length))) return null;
  const rest = text.slice(title.length).replace(/^[（(・\s]+|[）)\s]+$/g, '');
  return rest || null;
}
