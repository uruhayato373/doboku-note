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
];
