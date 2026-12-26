/**
 * 計算の段階別演習（/tools/calc-steps）の問題と判定。前提 → 式の選択 → 数値 → 単位 → 丸め を 1 段ずつ判定する。
 * 数値・材料はすべて学習用の架空の条件。実際の配合・施工の判断には使わない。
 * 期待値は問題の条件から下の関数で計算し、tests/calc-steps.test.mjs が別に手計算した値と突き合わせる。
 */

/** 0 以下・数でない分母は計算しない（null） */
export function safeDivide(numerator, denominator) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null;
  return numerator / denominator;
}

/** 単位セメント量 C [kg/m³] = 単位水量 W ÷ 水セメント比 */
export const cementContent = (water, wcPercent) => safeDivide(water, wcPercent / 100);
/** 骨材の絶対容積 [L] = 1000 − 水 − セメント − 空気 */
export function aggregateVolume(water, cement, cementDensity, airPercent) {
  const cementVolume = safeDivide(cement, cementDensity);
  return cementVolume === null ? null : 1000 - water - cementVolume - 1000 * (airPercent / 100);
}
/** 単位細骨材量 S [kg/m³] = 骨材の絶対容積 [L] × s/a × 表乾密度 [g/cm³] */
export const fineAggregate = (volume, saPercent, density) => volume * (saPercent / 100) * density;
/** 圧縮強度 [N/mm²] = 最大荷重 [kN]×1000 ÷ (π×(直径[mm]/2)²) */
export const compressiveStrength = (loadKn, diameterMm) => safeDivide(loadKn * 1000, Math.PI * (diameterMm / 2) ** 2);
/** 部材の質量 [t] = 長さ[m] × 高さ[m] × 厚さ[mm]/1000 × 単位体積質量[t/m³] */
export const memberMass = (length, height, thicknessMm, density) => length * height * (thicknessMm / 1000) * density;
/** 混和剤の容積 [L] = セメント量[kg/m³] × 量[m³] × 添加率 ÷ 密度[kg/L] */
export const admixtureLitres = (cement, volume, percent, density) => safeDivide(cement * volume * (percent / 100), density);

/** 一周の角度 [秒] */
const TURN = 360 * 3600;
const isAngle = (s) => Number.isFinite(s) && s >= 0 && s < TURN;
const isAmount = (v) => Number.isFinite(v) && v >= 0;

/** 度・分・秒を秒にする。度は 0〜359、分は 0〜59、秒は 60 未満。外れたら null */
export function dmsToSeconds(d, m, s) {
  const ok = Number.isInteger(d) && d >= 0 && d < 360 && Number.isInteger(m) && m >= 0 && m < 60 && s >= 0 && s < 60;
  return ok ? d * 3600 + m * 60 + s : null;
}

/** 水平角 1 対回の平均 [秒]。正位・反位それぞれ「右目標の読定値 − 左目標の読定値」（負なら 360° を足す）を平均する */
export function horizontalMean(rightFrom, rightTo, leftFrom, leftTo) {
  if (![rightFrom, rightTo, leftFrom, leftTo].every(isAngle)) return null;
  let a = (rightTo - rightFrom + TURN) % TURN;
  let b = (leftTo - leftFrom + TURN) % TURN;
  // 0° をはさんで分かれた 2 つの値は、小さい方に 360° を足してから平均する
  if (Math.abs(a - b) > TURN / 2) {
    if (a < b) a += TURN;
    else b += TURN;
  }
  return ((a + b) / 2) % TURN;
}

/** 天頂角 z [秒] = (r − l + 360°) ÷ 2。z が 0〜180° に入らない読定の組は null */
export function zenithAngle(r, l) {
  if (!isAngle(r) || !isAngle(l)) return null;
  const z = (r - l + TURN) / 2;
  return z >= 0 && z <= TURN / 2 ? z : null;
}

/** 高度定数 K [秒] = r + l − 360°（符号つき） */
export const heightConstant = (r, l) => (isAngle(r) && isAngle(l) ? r + l - TURN : null);

/** 出荷時温度の下限 [℃] = 承諾を得た温度 − 25（土木工事共通仕様書の変動の範囲 ±25℃） */
export const dischargeLowerLimit = (approved) => (Number.isFinite(approved) && approved >= 25 ? approved - 25 : null);
/** 締固め度 [%] = 現場の密度 ÷ 基準密度 × 100 */
export const compactionPercent = (field, base) => (isAmount(field) ? safeDivide(field * 100, base) : null);
/** 混合物の質量 [t] = 幅[m] × 延長[m] × 厚さ[cm]/100 × 密度[t/m³]（割増しなし） */
export const mixMass = (width, length, thicknessCm, density) =>
  [width, length, thicknessCm, density].every(isAmount) ? width * length * (thicknessCm / 100) * density : null;

export function roundTo(value, decimals) {
  const f = 10 ** decimals;
  return Math.round(value * f + 1e-9) / f;
}

/**
 * 入力欄の文字列を 0 以上の数にする。全角の数字・小数点・桁区切りは受け付ける。
 * @returns {{ ok: true, value: number } | { ok: false, reason: string }}
 */
export function parseAnswer(raw) {
  const text = String(raw).normalize('NFKC').replace(/[−‐―ー]/g, '-').replace(/。/g, '.').replace(/[,\s]/g, '');
  if (!text) return { ok: false, reason: '数値を入力してください。' };
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(text)) return { ok: false, reason: '数字だけを入力してください（式や単位は入れません）。' };
  const value = Number(text);
  if (value < 0 || text.startsWith('-')) return { ok: false, reason: 'この問題の答えは負の値になりません。引く順番と符号を確かめてください。' };
  return { ok: true, value };
}

const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance + 1e-9;

/** 「数値」の段。丸める前の値でも、正しく丸めた値でも通す。 */
export function judgeValue(step, raw) {
  const parsed = parseAnswer(raw);
  if (!parsed.ok) return { ok: false, why: parsed.reason };
  const { value } = parsed;
  const tolerance = 0.5 * 10 ** -step.decimals;
  if (near(value, step.expected, tolerance)) return { ok: true, why: '' };
  const trap = (step.traps ?? []).find((t) => near(value, t.value, tolerance));
  if (trap) return { ok: false, why: trap.why };
  if (value > 0) {
    const k = Math.round(Math.log10(value / step.expected));
    if (k !== 0 && near(value / 10 ** k, step.expected, Math.max(tolerance, step.expected * 0.005))) {
      return { ok: false, why: `桁がずれています（正しい値の${k > 0 ? `${10 ** k}倍` : `${10 ** -k}分の1`}）。${step.scaleHint}` };
    }
  }
  return { ok: false, why: '値が合いません。選んだ式に、問題の条件を単位をそろえて入れ直してください。' };
}

/** 「丸め」の段。指定の桁に四捨五入した値だけを通す。 */
export function judgeRounding(step, raw) {
  const parsed = parseAnswer(raw);
  if (!parsed.ok) return { ok: false, why: parsed.reason };
  const { value } = parsed;
  const answer = roundTo(step.exact, step.decimals);
  if (near(value, answer, 0)) return { ok: true, why: '' };
  const place = step.decimals === 0 ? '整数' : `小数第${step.decimals}位まで`;
  const f = 10 ** step.decimals;
  if (near(value, Math.floor(step.exact * f) / f, 0)) return { ok: false, why: `切り捨てになっています。${place}に四捨五入します。` };
  if (near(value, Math.ceil(step.exact * f) / f, 0)) return { ok: false, why: `切り上げになっています。${place}に四捨五入します。` };
  if (!near(value, roundTo(value, step.decimals), 0)) return { ok: false, why: `桁が細かすぎます。この問題の答えは${place}です。` };
  return { ok: false, why: `指定は${place}への四捨五入です。丸める前の値から丸め直してください。` };
}

const choice = (label, ok, why = '') => ({ label, ok, why });

function build({ id, title, text, premise, formula, value, unit, rounding, explain }) {
  return {
    id, title, text, explain,
    answer: roundTo(value.expected, rounding),
    unit: unit.find((u) => u.ok).label,
    steps: [
      { id: 'premise', label: '前提', kind: 'choice', prompt: premise[0], choices: premise.slice(1) },
      { id: 'formula', label: '式の選択', kind: 'choice', prompt: '使う式を選んでください。', choices: formula },
      { id: 'value', label: '数値', kind: 'number', prompt: value.prompt, decimals: rounding, expected: value.expected, traps: value.traps, scaleHint: value.scaleHint },
      { id: 'unit', label: '単位', kind: 'choice', prompt: '答えの単位を選んでください。', choices: unit },
      { id: 'rounding', label: '丸め', kind: 'number', prompt: `答えを${rounding === 0 ? '整数' : `小数第${rounding}位まで`}に四捨五入してください。`, decimals: rounding, exact: value.expected },
    ],
  };
}

export const TOPICS = [
  {
    id: 'mix',
    title: 'コンクリートの配合計算',
    questions: [
      build({
        id: 'mix-cement', title: '単位セメント量', rounding: 0,
        text: '単位水量 168 kg/m³、水セメント比 55 % の配合で、単位セメント量を求めます。',
        premise: ['水セメント比は何と何の比ですか。', choice('水の容積 ÷ セメントの容積', false, '水セメント比は容積ではなく質量の比です。'), choice('水の質量 ÷ セメントの質量', true), choice('セメントの質量 ÷ 水の質量', false, '分子と分母が逆です。これはセメント水比（C/W）です。')],
        formula: [choice('C = W × (W/C)', false, 'W/C を掛けるとセメントが水より少なくなります。W/C = W ÷ C を C について解きます。'), choice('C = W ÷ (W/C)', true), choice('C = (W/C) ÷ W', false, '分子と分母が逆です。W を W/C で割ります。')],
        value: { prompt: '単位セメント量を計算してください。', expected: cementContent(168, 55), traps: [{ value: 168 * 0.55, why: 'W に W/C を掛けています。W ÷ 0.55 です。' }, { value: 168 / 55, why: '55 % を 55 のまま割っています。0.55 に直します。' }], scaleHint: '55 % は 0.55 です。' },
        unit: [choice('kg/m³', true), choice('L/m³', false, 'L は容積の単位です。単位セメント量はコンクリート 1 m³ 当たりの質量で表します。'), choice('t/m³', false, '同じ質量でも、t で表すと数値が 1000 分の 1 になります。'), choice('%', false, '% は比の単位です。求めたのは量です。')],
        explain: '168 ÷ 0.55 = 305.45… → 305 kg/m³',
      }),
      build({
        id: 'mix-volume', title: '骨材の絶対容積', rounding: 0,
        text: 'コンクリート 1 m³ について、単位水量 165 kg、単位セメント量 320 kg（密度 3.16 g/cm³）、空気量 4.5 % とします。骨材（細骨材＋粗骨材）の絶対容積を求めます。水の密度は 1.00 g/cm³ とします。',
        premise: ['1 m³ の内訳として正しいものを選んでください。', choice('水＋セメント＋骨材＋空気の容積の合計が 1000 L', true), choice('水＋セメント＋骨材の質量の合計が 1000 kg', false, '1 m³ は容積です。質量の合計は 1000 kg になりません。'), choice('水＋セメント＋骨材の容積の合計が 1000 L（空気は数えない）', false, '空気量も 1 m³ の中の容積です。')],
        formula: [choice('Va = 1000 − W − C − 空気量', false, 'セメントは質量のまま引けません。密度で割って容積にします。'), choice('Va = 1000 − W/1.00 − C×3.16 − 1000×空気量', false, '容積は質量 ÷ 密度です。掛けてはいけません。'), choice('Va = 1000 − W/1.00 − C/3.16 − 1000×空気量', true)],
        value: { prompt: '骨材の絶対容積を計算してください。', expected: aggregateVolume(165, 320, 3.16, 4.5), traps: [{ value: 1000 - 165 - 320 / 3.16, why: '空気量の 45 L を引いていません。' }, { value: 1000 - 165 - 320 / 3.16 - 4.5, why: '空気量 4.5 % を 4.5 L として引いています。1000 L の 4.5 % は 45 L です。' }, { value: 1000 - 165 - 320 - 45, why: 'セメントを質量のまま引いています。320 ÷ 3.16 が容積です。' }], scaleHint: '1 m³ は 1000 L です。' },
        unit: [choice('kg', false, '求めたのは容積です。質量にするには密度を掛けます。'), choice('L', true), choice('m³', false, 'この値を m³ で表すと 1000 分の 1 の数値になります。'), choice('%', false, '% は割合の単位です。求めたのは容積です。')],
        explain: '1000 − 165 − 320 ÷ 3.16（101.27）− 45 = 688.73… → 689 L',
      }),
      build({
        id: 'mix-fine', title: '単位細骨材量', rounding: 0,
        text: '骨材の絶対容積 690 L/m³、細骨材率（s/a）42 %、細骨材の表乾密度 2.60 g/cm³ のとき、単位細骨材量を求めます。',
        premise: ['細骨材率（s/a）は何の割合ですか。', choice('細骨材の質量 ÷ 骨材全体の質量', false, 's/a は質量ではなく絶対容積の割合です。'), choice('細骨材の容積 ÷ コンクリート全体の容積', false, '分母はコンクリート全体ではなく骨材全体です。'), choice('細骨材の絶対容積 ÷ 骨材全体の絶対容積', true)],
        formula: [choice('S = Va × (s/a) × ρs', true), choice('S = Va × (s/a) ÷ ρs', false, '質量は容積 × 密度です。割ってはいけません。'), choice('S = Va × (1 − s/a) × ρs', false, '1 − s/a は粗骨材の割合です。')],
        value: { prompt: '単位細骨材量を計算してください。', expected: fineAggregate(690, 42, 2.6), traps: [{ value: 690 * 0.42, why: '細骨材の容積（L）で止まっています。表乾密度を掛けて質量にします。' }, { value: 690 * 0.58 * 2.6, why: '粗骨材の割合（58 %）を使っています。' }, { value: 690 * 0.42 / 2.6, why: '密度で割っています。質量は容積 × 密度です。' }], scaleHint: '42 % は 0.42、2.60 g/cm³ は 2.60 kg/L です。' },
        unit: [choice('L/m³', false, '密度を掛けたので、容積ではなく質量になっています。'), choice('g/m³', false, 'L × kg/L は kg です。'), choice('kg/m³', true), choice('%', false, '% は割合の単位です。')],
        explain: '690 × 0.42 × 2.60 = 753.48 → 753 kg/m³',
      }),
    ],
  },
  {
    id: 'unit',
    title: '単位換算',
    questions: [
      build({
        id: 'unit-strength', title: '圧縮強度', rounding: 1,
        text: '直径 100 mm の円柱供試体が、最大荷重 250 kN で破壊しました。圧縮強度を求めます。',
        premise: ['圧縮強度の計算で使う断面はどれですか。', choice('直径 100 mm の円の面積', true), choice('直径 100 mm × 高さ 200 mm の面積', false, '荷重を受けるのは円形の端面です。'), choice('半径 100 mm の円の面積', false, '100 mm は直径です。半径は 50 mm です。')],
        formula: [choice('σ = P ÷ (π × d²)', false, '円の面積は π × (d/2)² です。'), choice('σ = P ÷ (π × (d/2)²)', true), choice('σ = P × (π × (d/2)²)', false, '応力は荷重を面積で割ります。')],
        value: { prompt: '圧縮強度を N/mm² で計算してください（kN を N に直します）。', expected: compressiveStrength(250, 100), traps: [{ value: 250000 / (Math.PI * 100 ** 2), why: '直径を半径として使っています。半径は 50 mm です。' }, { value: 250000 / (100 * 200), why: '供試体の側面の寸法で割っています。端面の円の面積で割ります。' }], scaleHint: '1 kN は 1000 N です。' },
        unit: [choice('kN/mm²', false, '荷重を N に直して計算した値なので、kN/mm² ではありません。'), choice('N/m²', false, '面積を mm² で計算したので、N/mm² です。N/m²（Pa）なら 100 万倍の数値になります。'), choice('N/mm²', true), choice('kg/m³', false, 'これは密度の単位です。')],
        explain: '250000 N ÷ (π × 50²) = 31.83… → 31.8 N/mm²',
      }),
      build({
        id: 'unit-mass', title: '部材の質量', rounding: 1,
        text: '長さ 6 m、高さ 2.5 m、厚さ 250 mm のコンクリート壁の質量を t で求めます。単位体積質量は 2.35 t/m³ とします。',
        premise: ['計算の前にそろえるものはどれですか。', choice('厚さ 250 mm を 0.25 m に直す', true), choice('長さと高さを mm に直し、密度はそのまま使う', false, '密度が t/m³ なので、寸法は m にそろえます。'), choice('厚さ 250 mm を 2.5 m に直す', false, '1 m は 1000 mm です。250 mm は 0.25 m です。')],
        formula: [choice('質量 = 長さ × 高さ × 厚さ ÷ 単位体積質量', false, '質量は体積 × 単位体積質量です。'), choice('質量 = 長さ × 高さ × 単位体積質量', false, '厚さが抜けていて、体積になっていません。'), choice('質量 = 長さ × 高さ × 厚さ × 単位体積質量', true)],
        value: { prompt: '質量を t で計算してください。', expected: memberMass(6, 2.5, 250, 2.35), traps: [{ value: 6 * 2.5 * 0.25, why: '体積（m³）で止まっています。2.35 t/m³ を掛けます。' }, { value: 6 * 2.5 * 0.25 / 2.35, why: '単位体積質量で割っています。掛けます。' }], scaleHint: '250 mm は 0.25 m です。kg ではなく t で答えます。' },
        unit: [choice('kg', false, 't/m³ を掛けたので t です。kg なら 1000 倍の数値になります。'), choice('t', true), choice('m³', false, 'm³ は体積の単位です。'), choice('kN', false, 'kN は力の単位です。問題は質量を聞いています。')],
        explain: '6 × 2.5 × 0.25 = 3.75 m³、3.75 × 2.35 = 8.8125 → 8.8 t',
      }),
      build({
        id: 'unit-admixture', title: '混和剤の容積', rounding: 2,
        text: '単位セメント量 320 kg/m³ のコンクリートを 1.5 m³ 練ります。混和剤をセメント質量の 0.9 % 使い、混和剤の密度は 1.06 g/mL です。必要な混和剤を L で求めます。',
        premise: ['添加率 0.9 % は何に対する割合ですか。', choice('コンクリート 1.5 m³ の質量', false, '問題の添加率はセメント質量に対する割合です。'), choice('使うセメントの質量（320 kg/m³ × 1.5 m³）', true), choice('1 m³ 分のセメントの質量（320 kg）', false, '練る量は 1.5 m³ です。セメントも 1.5 m³ 分で考えます。')],
        formula: [choice('容積 = セメント質量 × 0.009 ÷ 密度', true), choice('容積 = セメント質量 × 0.009 × 密度', false, '容積は質量 ÷ 密度です。'), choice('容積 = セメント質量 × 0.9 ÷ 密度', false, '0.9 % は 0.009 です。')],
        value: { prompt: '必要な混和剤を L で計算してください。', expected: admixtureLitres(320, 1.5, 0.9, 1.06), traps: [{ value: 320 * 1.5 * 0.009, why: '質量（kg）で止まっています。密度で割って容積にします。' }, { value: 320 * 0.009 / 1.06, why: '1 m³ 分になっています。練る量は 1.5 m³ です。' }, { value: 320 * 1.5 * 0.009 * 1.06, why: '密度を掛けています。容積は質量 ÷ 密度です。' }], scaleHint: '0.9 % は 0.009、1.06 g/mL は 1.06 kg/L です。' },
        unit: [choice('mL', false, 'kg ÷ (kg/L) は L です。mL なら 1000 倍の数値になります。'), choice('kg', false, '密度で割ったので、質量ではなく容積です。'), choice('L', true), choice('L/m³', false, '1.5 m³ 全体に使う量を求めています。')],
        explain: '320 × 1.5 × 0.009 = 4.32 kg、4.32 ÷ 1.06 = 4.075… → 4.08 L',
      }),
    ],
  },
  {
    id: 'survey',
    title: '測角と読定',
    questions: [
      build({
        id: 'survey-horizontal', title: '水平角の平均', rounding: 0,
        text: '水平角を1対回観測しました。正位は左の目標A 0°01′20″、右の目標B 52°34′50″、反位はA 180°01′30″、B 232°35′07″です。水平角の平均値は52°33′に何秒を足した値ですか。秒の整数に四捨五入します。',
        premise: ['正位の水平角はどう求めますか。', choice('Bの読定値 − Aの読定値', true), choice('Aの読定値 ＋ Bの読定値', false, '読定値は目盛の位置です。2方向のはさむ角は差で求めます。'), choice('Bの読定値だけ', false, 'Aの読定値が0°ちょうどではないので、差し引きます。')],
        formula: [choice('平均 = 正位の差 ＋ 反位の差', false, '足すと角が2倍になります。2で割ります。'), choice('平均 = (正位の差 ＋ 反位の差) ÷ 2', true), choice('平均 = (正位の読定値 ＋ 反位の読定値) ÷ 2', false, '反位の読定値は約180°ずれています。先に同じ望遠鏡の向きどうしで差を取ります。')],
        value: { prompt: '秒の値を計算してください。', expected: horizontalMean(dmsToSeconds(0, 1, 20), dmsToSeconds(52, 34, 50), dmsToSeconds(180, 1, 30), dmsToSeconds(232, 35, 7)) % 60, traps: [{ value: 30, why: '正位の差だけになっています。反位の差と平均します。' }, { value: 37, why: '反位の差だけになっています。正位の差と平均します。' }, { value: 67, why: '2つの秒を足したままです。2で割ります。' }], scaleHint: '答えは秒の部分だけです。' },
        unit: [choice('度', false, '聞いているのは秒の部分です。'), choice('分', false, '聞いているのは秒の部分です。'), choice('秒', true), choice('%', false, '% は割合の単位です。')],
        explain: '正位 52°33′30″、反位 52°33′37″、平均 52°33′33.5″ → 34 秒',
      }),
      build({
        id: 'survey-zenith', title: '天頂角', rounding: 0,
        text: '鉛直角を観測し、望遠鏡の正位で r = 88°15′36″、反位で l = 271°44′35″ を読定しました。天頂角 z は88°15′に何秒を足した値ですか。秒の整数に四捨五入します。',
        premise: ['天頂角はどこから測る角ですか。', choice('水平面', false, '水平面から測るのは高低角です。高低角は 90° − z です。'), choice('真上（天頂）の方向', true), choice('北の方向', false, '北から右回りに測るのは方向角や方位角です。')],
        formula: [choice('z = (r ＋ l) ÷ 2', false, 'r ＋ l は約360°になり、目標の高さに関係なく約180°になります。'), choice('z = (r − l ＋ 360°) ÷ 2', true), choice('z = r ＋ l − 360°', false, 'これは高度定数 K の式です。')],
        value: { prompt: '秒の値を計算してください。', expected: zenithAngle(dmsToSeconds(88, 15, 36), dmsToSeconds(271, 44, 35)) % 60, traps: [{ value: 36, why: '正位の読定値のままです。反位の読定値も使います。' }, { value: 11, why: '高度定数 K（r ＋ l − 360°）になっています。' }], scaleHint: '答えは秒の部分だけです。' },
        unit: [choice('度', false, '聞いているのは秒の部分です。'), choice('秒', true), choice('ラジアン', false, '度分秒で読定した値です。'), choice('m', false, '角の値で、長さではありません。')],
        explain: 'r − l ＋ 360° = 176°31′01″、2で割って 88°15′30.5″ → 31 秒',
      }),
      build({
        id: 'survey-constant', title: '高度定数', rounding: 0,
        text: '鉛直角を観測し、正位で r = 91°20′40″、反位で l = 268°39′32″ を読定しました。高度定数 K を秒で求めます。',
        premise: ['器械の誤差や読定のずれがないとき、r ＋ l はいくつになりますか。', choice('360°', true), choice('180°', false, '鉛直角の正位と反位の読定値は、足すと360°になる関係です。'), choice('0°', false, '読定値は0°から360°の正の値です。')],
        formula: [choice('K = r − l', false, '差は天頂角の計算に使います。'), choice('K = (r ＋ l) ÷ 2', false, '360° からのずれを求めます。'), choice('K = r ＋ l − 360°', true)],
        value: { prompt: '高度定数を秒で計算してください。', expected: heightConstant(dmsToSeconds(91, 20, 40), dmsToSeconds(268, 39, 32)), traps: [{ value: 6, why: '2で割っています。高度定数は r ＋ l − 360° そのものです。' }, { value: 72, why: '秒の 40 と 32 を足しただけです。360°00′00″ からの差を求めます。' }], scaleHint: '1分は60秒です。' },
        unit: [choice('秒', true), choice('分', false, '12分ではなく12秒です。'), choice('度', false, '角の小さなずれは秒で表します。'), choice('mm', false, '角の値で、長さではありません。')],
        explain: '91°20′40″ ＋ 268°39′32″ − 360° = 12″ → 12 秒',
      }),
    ],
  },
  {
    id: 'pavement',
    title: '舗装の温度と締固め',
    questions: [
      build({
        id: 'pave-discharge', title: '出荷温度の下限', rounding: 0,
        text: '加熱アスファルト混合物の排出時（出荷時）の温度として165℃の承諾を得ました。土木工事共通仕様書では、温度の変動は承諾を得た温度の±25℃の範囲内とします。下限は何℃ですか。',
        premise: ['±25℃の基準になる温度はどれですか。', choice('承諾を得た排出時（出荷時）の温度', true), choice('敷均し時の下限の110℃', false, '110℃は敷均したときの混合物の温度で、出荷時の変動の基準ではありません。'), choice('当日の気温', false, '気温は施工の可否の条件で、変動の基準ではありません。')],
        formula: [choice('下限 = 承諾を得た温度 − 25', true), choice('下限 = 承諾を得た温度 ＋ 25', false, 'これは上限です。'), choice('下限 = 承諾を得た温度 × 0.75', false, '25 は割合ではなく温度の幅（℃）です。')],
        value: { prompt: '下限の温度を計算してください。', expected: dischargeLowerLimit(165), traps: [{ value: 190, why: '上限（＋25℃）になっています。' }, { value: 110, why: '敷均し時の下限です。出荷時は承諾を得た温度から25℃を引きます。' }], scaleHint: '温度は℃のまま引きます。' },
        unit: [choice('℃', true), choice('%', false, '幅は割合ではなく温度です。'), choice('分', false, '時間の単位です。'), choice('t', false, '質量の単位です。')],
        explain: '165 − 25 = 140 → 140 ℃',
      }),
      build({
        id: 'pave-compaction', title: '締固め度', rounding: 1,
        text: '現場で求めた密度が 2.310 g/cm³、基準密度が 2.400 g/cm³ です。締固め度（%）を小数第1位まで求めます。',
        premise: ['分子と分母の単位はどうしますか。', choice('同じ単位（g/cm³）にそろえる', true), choice('分子だけ t に直す', false, '単位が違うと比になりません。'), choice('そろえなくてよい', false, '同じ単位の比だから % で表せます。')],
        formula: [choice('締固め度 = 基準密度 ÷ 現場の密度 × 100', false, '分子と分母が逆です。'), choice('締固め度 = 現場の密度 ÷ 基準密度 × 100', true), choice('締固め度 = 現場の密度 − 基準密度', false, '差ではなく比で表します。')],
        value: { prompt: '締固め度を計算してください。', expected: compactionPercent(2.31, 2.4), traps: [{ value: compactionPercent(2.4, 2.31), why: '分子と分母が逆です。' }, { value: 2.31 / 2.4, why: '100を掛けていません。' }], scaleHint: '% は比に100を掛けます。' },
        unit: [choice('g/cm³', false, '密度どうしの比なので単位は打ち消し合います。'), choice('%', true), choice('℃', false, '温度の単位です。'), choice('t', false, '質量の単位です。')],
        explain: '2.310 ÷ 2.400 × 100 = 96.25 → 96.3 %',
      }),
      build({
        id: 'pave-mass', title: '混合物の質量', rounding: 1,
        text: '幅 3.5 m、延長 200 m、厚さ 5 cm の層に使う混合物の質量（t）を、密度 2.35 t/m³ として小数第1位まで求めます。材料の割増しは含めません。',
        premise: ['計算の前にそろえるものはどれですか。', choice('厚さ 5 cm を 0.05 m に直す', true), choice('厚さ 5 cm を 0.5 m に直す', false, '1 m は 100 cm です。'), choice('幅と延長を cm に直し、密度はそのまま使う', false, '密度が t/m³ なので寸法は m にそろえます。')],
        formula: [choice('質量 = 幅 × 延長 × 厚さ ÷ 密度', false, '質量は体積 × 密度です。'), choice('質量 = 幅 × 延長 × 密度', false, '厚さが抜けていて体積になっていません。'), choice('質量 = 幅 × 延長 × 厚さ × 密度', true)],
        value: { prompt: '質量を t で計算してください。', expected: mixMass(3.5, 200, 5, 2.35), traps: [{ value: 35, why: '体積（m³）で止まっています。密度を掛けます。' }], scaleHint: '5 cm は 0.05 m です。' },
        unit: [choice('kg', false, 't/m³ を掛けたので t です。'), choice('m³', false, '体積の単位です。'), choice('t', true), choice('%', false, '割合の単位です。')],
        explain: '3.5 × 200 × 0.05 = 35 m³、35 × 2.35 = 82.25 → 82.3 t',
      }),
    ],
  },
];
