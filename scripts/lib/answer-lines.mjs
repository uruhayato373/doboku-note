/**
 * answer-lines.mjs — 手書き答案のスキャン画像から、罫線・行の位置・本文の枠を求める純関数（DN-1331）。
 *
 * 入力は 8bit グレースケールの画素（行優先・暗いほど小さい）。画像の読み書きと外部コマンドは
 * scripts/coconala/answer-images.mjs が担い、ここは画素の配列だけを見る（架空の画素でそのまま試験できる）。
 *
 * 考え方: 答案用紙の行は横罫で区切られている。横罫の暗い画素が多い行（＝罫線）を拾い、等間隔の格子に
 * 当てはめて最小二乗で位置を決める。罫線の検出が弱い行（かすれ・書き込みで隠れた行）は格子で補う。
 * 氏名・受験番号の欄は最初の行の上にあるので、本文の枠は「行 1 の上端〜最終行の下端」で切れば外れる。
 */

/** 暗いとみなす画素値の上限（これ未満が暗い） */
export const DARK_LEVEL = 160;
/** 罫線の行とみなす、暗い画素の割合の下限（用紙の横幅に対して） */
export const RULE_MIN_FRACTION = 0.4;
/** 書き起こしの雛形で使う本文の分割数（長い本文を読みやすい高さに分ける） */
export const BODY_PARTS = 3;

/** 行ごとの暗い画素の割合（0〜1）。gray は width*height の Uint8Array 相当 */
export function rowDarkness(gray, width, height, level = DARK_LEVEL) {
  if (gray.length !== width * height) throw new RangeError(`画素数 ${gray.length} が ${width}x${height} と合わない`);
  const out = new Array(height).fill(0);
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let x = 0, i = y * width; x < width; x++, i++) if (gray[i] < level) n++;
    out[y] = n / width;
  }
  return out;
}

/** 割合が下限以上で続く行をひとまとまり（罫線 1 本）にし、その中心の y を返す（太い罫線も 1 本に数える） */
export function detectRuleRows(profile, minFraction = RULE_MIN_FRACTION) {
  const centers = [];
  let start = -1;
  for (let y = 0; y <= profile.length; y++) {
    const on = y < profile.length && profile[y] >= minFraction;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      centers.push((start + y - 1) / 2);
      start = -1;
    }
  }
  return centers;
}

// 偶数個のとき丸めない（間隔は小数になる）ので、stats.mjs の median とは別の定義
const midpoint = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 罫線の間隔（行の高さ）の推定。隣り合う罫線の差のうち、最小に近いもの（抜けた罫線をまたいだ差は倍数になる）の中央値 */
export function estimatePitch(rules) {
  if (rules.length < 2) return null;
  const diffs = [];
  for (let i = 1; i < rules.length; i++) diffs.push(rules[i] - rules[i - 1]);
  const small = Math.min(...diffs);
  // 最小の差の 1.5 倍未満＝1 行分の差。倍数の差（抜けた罫線をまたぐ）は除く
  const singles = diffs.filter((d) => d < small * 1.5);
  return midpoint(singles);
}

/**
 * 罫線の位置を行の格子（上端 top・高さ pitch の lineCount 行）へ当てはめる。
 * 罫線は行の境界なので lineCount + 1 本。検出した罫線の範囲が lineCount 本より短いとき、窓は最初に検出した罫線から始める
 * （先頭の罫線が欠けても、欠けた本数は画像だけからは分からない。補った行は detected=false なので目で確かめる）。検出が lineCount + 1 本より多いとき（用紙の枠・氏名欄の線）は、
 * 格子に乗る罫線がいちばん多い窓を選ぶ。検出の弱い境界は格子で補い、detected=false で返す。
 * @param {number[]} rules 検出した罫線の y（昇順）
 * @param {number} lineCount 行数（既定 38）
 * @returns {{ top: number, pitch: number, lines: {no:number, top:number, bottom:number, detectedTop:boolean, detectedBottom:boolean}[], hits: number } | null}
 */
export function fitLines(rules, lineCount = 38) {
  if (!Number.isInteger(lineCount) || lineCount < 1) throw new RangeError('lineCount は 1 以上の整数');
  const pitch0 = estimatePitch(rules);
  if (!pitch0 || pitch0 <= 0) return null;
  const tol = pitch0 * 0.25;
  // どの罫線を基準にするかで格子に乗る本数が変わる（氏名欄の線のような外れ値が先頭にあると全部ずれる）。乗る本数が最大の基準を選ぶ
  let onGrid = [];
  for (const anchor of rules) {
    const cand = rules
      .map((y) => ({ y, k: Math.round((y - anchor) / pitch0) }))
      .filter((r) => Math.abs(r.y - (anchor + r.k * pitch0)) <= tol);
    if (cand.length > onGrid.length) onGrid = cand;
  }
  if (onGrid.length < 2) return null;
  // lineCount + 1 本の窓（格子番号の連続した範囲）のうち、乗る罫線が最も多い窓
  const kmin = onGrid[0].k;
  const kmax = onGrid[onGrid.length - 1].k;
  let best = { start: kmin, hits: -1 };
  for (let s = kmin; s <= Math.max(kmin, kmax - lineCount); s++) {
    const hits = onGrid.filter((r) => r.k >= s && r.k <= s + lineCount).length;
    if (hits > best.hits) best = { start: s, hits };
  }
  const inWin = onGrid.filter((r) => r.k >= best.start && r.k <= best.start + lineCount);
  // 最小二乗: y = top + (k - start) * pitch
  const n = inWin.length;
  let top;
  let pitch;
  if (n >= 2) {
    const ks = inWin.map((r) => r.k - best.start);
    const mk = ks.reduce((a, b) => a + b, 0) / n;
    const my = inWin.reduce((a, r) => a + r.y, 0) / n;
    let sxy = 0;
    let sxx = 0;
    ks.forEach((k, i) => {
      sxy += (k - mk) * (inWin[i].y - my);
      sxx += (k - mk) ** 2;
    });
    pitch = sxy / sxx;
    top = my - pitch * mk;
  } else {
    pitch = pitch0;
    top = inWin[0].y - (inWin[0].k - best.start) * pitch;
  }
  const detected = new Set(inWin.map((r) => r.k - best.start));
  const lines = [];
  for (let i = 0; i < lineCount; i++) {
    lines.push({
      no: i + 1,
      top: round1(top + i * pitch),
      bottom: round1(top + (i + 1) * pitch),
      detectedTop: detected.has(i),
      detectedBottom: detected.has(i + 1),
    });
  }
  return { top: round1(top), pitch: round1(pitch), lines, hits: n };
}

const round1 = (v) => Math.round(v * 10) / 10;

/** 暗い画素が罫線として並ぶ x の範囲（本文の左右の枠）。rules の行で暗い列の多い x の最小〜最大 */
export function ruleColumnExtent(gray, width, ruleYs, level = DARK_LEVEL, minShare = 0.5) {
  if (ruleYs.length === 0) return null;
  const rows = ruleYs.map((y) => Math.round(y));
  let left = -1;
  let right = -1;
  for (let x = 0; x < width; x++) {
    let n = 0;
    for (const y of rows) if (gray[y * width + x] < level) n++;
    if (n / rows.length >= minShare) {
      if (left < 0) left = x;
      right = x;
    }
  }
  return left < 0 ? null : { left, right };
}

/**
 * 本文の枠（行 1 の上端〜最終行の下端・罫線の左右）。氏名・受験番号の欄は行 1 より上なので含まれない。
 * @returns {{ x:number, y:number, width:number, height:number }}
 */
export function bodyFrame(fit, extent, imageHeight, imageWidth) {
  const y = Math.max(0, Math.floor(fit.lines[0].top));
  const bottom = Math.min(imageHeight, Math.ceil(fit.lines[fit.lines.length - 1].bottom));
  const x = Math.max(0, extent.left);
  const right = Math.min(imageWidth, extent.right + 1);
  return { x, y, width: right - x, height: bottom - y };
}

/** 行を parts 個の連続した塊へ分ける（行数を均等に・余りは前の塊へ）。各塊は行の範囲と切り出す y の範囲 */
export function splitBody(fit, parts = BODY_PARTS) {
  const total = fit.lines.length;
  const p = Math.min(parts, total);
  const base = Math.floor(total / p);
  const extra = total % p;
  const out = [];
  let from = 0;
  for (let i = 0; i < p; i++) {
    const count = base + (i < extra ? 1 : 0);
    const first = fit.lines[from];
    const last = fit.lines[from + count - 1];
    out.push({ part: i + 1, fromLine: first.no, toLine: last.no, top: first.top, bottom: last.bottom });
    from += count;
  }
  return out;
}

/** 行番号つきの書き起こしの雛形（行ごとに空欄）。個人情報を入れない。ページごとに見出しを付ける */
export function transcriptTemplate(pages) {
  const out = ['# 書き起こし（行ごとに記入する）', ''];
  for (const page of pages) {
    out.push(`## ページ ${page.page}`, '');
    for (const l of page.lines) out.push(`${String(l.no).padStart(2, '0')}: `);
    out.push('');
  }
  return out.join('\n');
}

/**
 * 1 ページ分の画素から行の位置・本文の枠・分割を求める（外部コマンドなしの組み立て）。
 * 罫線が 2 本未満で格子を作れないときは null（呼び出し側は「罫線が見つからない」と報告する）。
 */
export function analyzePage(gray, width, height, lineCount = 38) {
  const profile = rowDarkness(gray, width, height);
  const rules = detectRuleRows(profile);
  const fit = fitLines(rules, lineCount);
  if (!fit) return null;
  const ruleYs = fit.lines.filter((l) => l.detectedTop).map((l) => l.top);
  const extent = ruleColumnExtent(gray, width, ruleYs.length ? ruleYs : rules);
  if (!extent) return null;
  return {
    width,
    height,
    detectedRules: rules.length,
    pitch: fit.pitch,
    top: fit.top,
    lines: fit.lines,
    frame: bodyFrame(fit, extent, height, width),
    parts: splitBody(fit),
  };
}
