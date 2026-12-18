/**
 * 経営事項審査（経審）の技術職員数値と、評点 Z1 への換算（/tools/keishin-gijutsusha-score の純ロジック）。
 * 画面は src/app/tools/keishin-gijutsusha-score/KeishinGijutsushaClient.tsx。
 *
 * 出典（2026-12-18 確認。令和8年7月1日以降の申請に適用される内容）:
 * - 区分と持ち点（6・5・4・3・2・1 点）・1 人が数えられる業種は 2 まで:
 *   国土交通省「経営事項審査の事務取扱いについて」（平成20年1月31日国総建第269号。令和8年2月6日国不建第177号で改正・同年7月1日適用）
 *   第 2 の 2(1) ロ・ハ  https://www.mlit.go.jp/tochi_fudousan_kensetsugyo/const/content/001982607.pdf
 * - 技術職員数値から評点 Z1（別表第四）への換算:
 *   国土交通省「工事請負業者の資格を定める場合の総合点数の算定要領」別表 2（最終改正 令和8年6月23日国会公契第6号）
 *   https://www.mlit.go.jp/page/content/002008531.pdf  点数の小数点以下は切り捨て。最高 2,335 点。
 * - Z = 0.8 × Z1 + 0.2 × Z2 （同要領 第 3 の 2 第二号）、P = 0.25X1 + 0.15X2 + 0.20Y + 0.25Z + 0.15W
 *   https://www.mlit.go.jp/tochi_fudousan_kensetsugyo/const/content/001982604.pdf（経営事項審査の主な改正事項）
 * - 令和8年国土交通省告示第262号の改正は主に W（社会性等）で、技術職員の持ち点・Z1 の換算は変わらない
 *   https://www.mlit.go.jp/tochi_fudousan_kensetsugyo/const/content/001982605.pdf
 */

/** 技術職員の区分（持ち点の高い順）。key は画面の入力欄の識別子 */
export const STAFF_CLASSES = [
  { key: 'kanri', label: '1級監理受講者', points: 6, note: '1級の資格があり、監理技術者資格者証の交付を受け、講習を受講した日の翌年から5年以内の人' },
  { key: 'first', label: '1級技術者', points: 5, note: '1級の施工管理技士・技術士などで、1級監理受講者でない人' },
  { key: 'assistant', label: '監理技術者補佐', points: 4, note: '1級技士補など（1級技術者でない人）' },
  { key: 'skilled', label: '基幹技能者等', points: 3, note: '登録基幹技能者・建設キャリアアップシステムのレベル4の技能者で、上の区分でない人' },
  { key: 'second', label: '2級技術者', points: 2, note: '2級の施工管理技士など、合格で主任技術者になれる資格の人（レベル3の技能者を含む）' },
  { key: 'other', label: 'その他の技術者', points: 1, note: '実務経験などで主任技術者になれる人' },
];

/** 評点 Z1 の上限（技術職員数値 15,500 以上） */
export const Z1_MAX = 2335;

/** 1 区分の人数の上限（入力の暴走止め） */
export const MAX_COUNT = 9999;

/** 別表 2。[技術職員数値の下限, 係数の分子, 分母, 加える数]。点数 = floor(分子 × 数値 ÷ 分母 + 加える数) */
export const Z1_TABLE = [
  [11930, 62, 3570, 2065],
  [9180, 63, 2750, 1998],
  [7060, 62, 2120, 1939],
  [5430, 62, 1630, 1876],
  [4180, 63, 1250, 1808],
  [3210, 63, 970, 1747],
  [2470, 62, 740, 1686],
  [1900, 62, 570, 1624],
  [1460, 63, 440, 1558],
  [1130, 63, 330, 1488],
  [870, 62, 260, 1434],
  [670, 63, 200, 1367],
  [510, 62, 160, 1318],
  [390, 63, 120, 1247],
  [300, 62, 90, 1183],
  [230, 63, 70, 1119],
  [180, 62, 50, 1040],
  [140, 62, 40, 984],
  [110, 63, 30, 907],
  [85, 63, 25, 860],
  [65, 62, 20, 810],
  [50, 62, 15, 742],
  [40, 63, 10, 633],
  [30, 63, 10, 633],
  [20, 62, 10, 636],
  [15, 63, 5, 508],
  [10, 62, 5, 511],
  [5, 63, 5, 509],
  [0, 62, 5, 510],
];

/** 人数の入力を 0〜MAX_COUNT の整数にそろえる（空・負・小数・数でない値は 0 か切り捨て） */
export function sanitizeCount(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_COUNT);
}

/** 区分ごとの人数 → 技術職員数値（人数 × 持ち点の合計） */
export function staffValue(counts) {
  return STAFF_CLASSES.reduce((sum, c) => sum + sanitizeCount(counts?.[c.key]) * c.points, 0);
}

/** 技術職員数値 → 評点 Z1 */
export function z1Score(value) {
  const v = Number.isFinite(value) && value > 0 ? value : 0;
  if (v >= 15500) return Z1_MAX;
  const row = Z1_TABLE.find(([lower]) => v >= lower);
  const [, num, den, add] = row;
  return Math.floor((num * v) / den + add);
}

/** Z1 の変化が総合評定値 P に与える目安（Z2 が同じとき ΔP ≈ 0.25 × 0.8 × ΔZ1） */
export function pEffectOfZ1(deltaZ1) {
  return deltaZ1 * 0.25 * 0.8;
}

/** 区分 from の人が 1 人 to の区分に上がったときの、数値・Z1 の変化。from の人数が 0 なら null */
export function promotion(counts, from, to) {
  const fromClass = STAFF_CLASSES.find((c) => c.key === from);
  const toClass = STAFF_CLASSES.find((c) => c.key === to);
  if (!fromClass || !toClass || sanitizeCount(counts?.[from]) < 1) return null;
  const before = staffValue(counts);
  const after = before - fromClass.points + toClass.points;
  const z1Before = z1Score(before);
  const z1After = z1Score(after);
  return { valueBefore: before, valueAfter: after, z1Before, z1After, deltaValue: after - before, deltaZ1: z1After - z1Before, deltaP: pEffectOfZ1(z1After - z1Before) };
}
