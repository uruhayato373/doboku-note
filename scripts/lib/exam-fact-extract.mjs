/**
 * exam-fact-extract.mjs — 記事本文から「試験日」「合格率」を拾い、正本と照らす純粋関数（DN-1177）
 * ---------------------------------------------------------------------------
 * 正本: 試験日 = config/exam-calendar.json、合格率 = config/exam-stats.json。
 * 本文は手書きなので、正本と違う値は一般には検出できない。ここは誤検出を減らすため
 * 「年度が読み取れ、段階（一次・二次・前期・後期）が読み取れ、正本にその年度の値がある」ものだけを照合する。
 * 読み取れないものは skipped に理由つきで数える（黙って落とさない）。
 * 使い方: scripts/checks/check-exam-facts-in-articles.mjs
 * ---------------------------------------------------------------------------
 */

/** content/site のディレクトリ名 → 照合する試験 id（グループ型は文中の級・名称で決める） */
export const GROUP_DIRS = {
  pavement: ['pavement-1', 'pavement-2'],
  'building-construction': ['building-construction-1', 'building-construction-2'],
  'pipe-work': ['pipe-work-1', 'pipe-work-2'],
  surveyor: ['surveyor', 'assistant-surveyor'],
};

/** 文中に現れたら「別の資格の話」とみなす語（その資格が dir の候補に無ければ照合しない） */
const ALIASES = [
  [/IT\s*パスポート/, ['it-passport']],
  [/基本情報/, ['fundamental-information-engineer']],
  [/応用情報/, ['applied-information-engineer']],
  [/総合技術監理|総監/, ['pe-comprehensive-management']],
  [/建設部門/, ['pe-construction']],
  [/RCCM/, ['rccm']],
  [/測量士補/, ['assistant-surveyor']],
  [/測量士(?!補)/, ['surveyor']],
  [/舗装/, ['pavement-1', 'pavement-2']],
  [/土木施工/, ['civil-construction-1', 'civil-construction-2']],
  [/建築施工/, ['building-construction-1', 'building-construction-2']],
  [/管工事/, ['pipe-work-1', 'pipe-work-2']],
  [/コンクリート主任技士/, ['concrete-chief-engineer']],
  [/コンクリート技士/, ['concrete-engineer']],
  [/診断士/, ['concrete-diagnostician']],
  [/行政書士/, ['administrative-scrivener']],
  [/技術士第一次|一次試験/, ['pe-first-stage']],
];

export function candidateIds(dir, examIds) {
  if (GROUP_DIRS[dir]) return GROUP_DIRS[dir].filter((id) => examIds.has(id));
  return examIds.has(dir) ? [dir] : [];
}

/** clause に別資格の名前があれば絞り込み・除外する。null = 別資格の話（照合しない） */
function narrowByAlias(text, cands) {
  const named = new Set();
  for (const [re, ids] of ALIASES) if (re.test(text)) ids.forEach((i) => named.add(i));
  if (named.size === 0) return cands;
  const hit = cands.filter((c) => named.has(c));
  return hit.length ? hit : null;
}

const toHalf = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 令和N / 西暦 から年（暦年）。元年 = 1 */
function reiwaToYear(n) {
  return 2018 + (n === '元' ? 1 : Number(n));
}

/** 文の先頭〜pos の間で最後に現れた「年度」の印。{fy: 年度, marker: 'fiscal'|'calendar'} */
export function lastYearMarker(prefix) {
  const re = /令和\s*(\d+|元)\s*年(度?)(?!\s*\d+\s*月)|(20\d\d)\s*年(度?)(?!\s*\d+\s*月)|\bR\s*(\d{1,2})(?!\d)/g;
  let m;
  let last = null;
  while ((m = re.exec(prefix))) {
    if (m[1]) last = reiwaToYear(m[1]);
    else if (m[3]) last = Number(m[3]);
    else if (m[5]) last = 2018 + Number(m[5]);
  }
  return last;
}

/** 文に分ける。表・箇条書きの行は 1 単位。frontmatter・本文とも対象 */
export function splitUnits(text) {
  const units = [];
  let header = null; // 直前の表の見出し行（行の意味づけに使う）
  let prevTable = false;
  text.split(/\r?\n/).forEach((line, i) => {
    const isTable = /^\s*\|/.test(line);
    if (isTable && !prevTable) header = line;
    if (!isTable) header = null;
    prevTable = isTable;
    if (!line.trim()) return;
    if (isTable && /^\s*\|[\s:|-]+\|?\s*$/.test(line)) return;
    if (isTable || /^\s*[-*]\s/.test(line)) {
      units.push({ line: i + 1, text: line, table: isTable, header: isTable && header !== line ? header : null });
      return;
    }
    for (const sent of line.split(/(?<=。)/)) {
      if (sent.trim()) units.push({ line: i + 1, text: sent, table: false, header: null });
    }
  });
  return units;
}

/* ------------------------------------------------------------------ 合格率 */

const PCT = /(約)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:[%％]|パーセント)(?!\s*(?:台|以上|未満|超|前後|程度))/g;

function stageOf(text) {
  // 返り値: { stage: 'first'|'second'|'spring'|'autumn'|null, half: 'Early'|'Late'|null, writtenOrOral: bool }
  const t = toHalf(text);
  const idx = (re) => {
    let last = -1;
    const g = new RegExp(re.source, 'g');
    let m;
    while ((m = g.exec(t))) last = m.index;
    return last;
  };
  const f = idx(/第\s*1\s*次|1\s*次|第一次|一次|学科/);
  const s = idx(/第\s*2\s*次|2\s*次|第二次|二次|実地/);
  const stage = f < 0 && s < 0 ? null : f > s ? 'first' : 'second';
  const e = idx(/前期/);
  const l = idx(/後期/);
  const half = e < 0 && l < 0 ? null : e > l ? 'Early' : 'Late';
  const sp = idx(/春期/);
  const au = idx(/秋期/);
  const season = sp < 0 && au < 0 ? null : sp > au ? 'spring' : 'autumn';
  return { stage, half, season, partial: /筆記|口頭|累計|4\s*〜\s*10\s*月|月度/.test(t) };
}

function gradeOf(text) {
  const t = toHalf(text);
  let last = null;
  const re = /([12])\s*級/g;
  let m;
  while ((m = re.exec(t))) last = m[1];
  return last;
}

function statEntry(stats, examId, fy) {
  const ex = stats.exams?.[examId];
  if (!ex) return null;
  // history は配列（年度ごとの行）。rccm だけ { "2021": {...} } のオブジェクト（キー = 年度）
  const h = ex.history;
  const hist = Array.isArray(h) ? h : Object.entries(h ?? {}).map(([y, r]) => ({ fiscalYear: Number(y), ...r }));
  const rows = [ex.latest, ...hist].filter(Boolean);
  return rows.find((r) => r.fiscalYear === fy) ?? null;
}

function pickRate(entry, st) {
  if (entry.stages) {
    let key = null;
    if (st.season && entry.stages[st.season]) key = st.season;
    else if (st.stage === 'first') {
      if (entry.stages.first) key = 'first';
      else if (st.half && entry.stages[`first${st.half}`]) key = `first${st.half}`;
    } else if (st.stage === 'second' && entry.stages.second) key = 'second';
    return key && typeof entry.stages[key].passRate === 'number' ? { key, rate: entry.stages[key].passRate } : null;
  }
  // 平坦な行（段階なし）に一次・二次・前後期・筆記の語が付いた数字は別の集計なので照合しない
  if (st.stage || st.half || st.season || st.partial) return null;
  return typeof entry.passRate === 'number' ? { key: null, rate: entry.passRate } : null;
}

/**
 * 1 ファイルの本文から合格率を拾い、正本と照らす。
 * @returns {{picked:number, checked:number, violations:object[], skipped:Record<string,number>}}
 */
export function checkPassRates({ text, dir, stats, examIds, title = '' }) {
  const res = { picked: 0, checked: 0, violations: [], skipped: {} };
  const skip = (why) => { res.skipped[why] = (res.skipped[why] ?? 0) + 1; };
  const cands0 = candidateIds(dir, examIds);
  for (const u of splitUnits(text)) {
    if (!u.text.includes('合格率')) continue;
    const re = new RegExp(PCT.source, 'g');
    let m;
    let prevEnd = 0;
    while ((m = re.exec(u.text))) {
      const start = m.index;
      const prefix = u.text.slice(0, start);
      const clause = u.text.slice(prevEnd, start);
      prevEnd = re.lastIndex;
      if (!prefix.includes('合格率')) continue;
      res.picked++;
      if (/[〜～~－-]\s*$/.test(prefix) || /から\s*$/.test(prefix)) { skip('範囲表記'); continue; }
      if (/合格基準|得点率|配点|正答率|基準点/.test(u.text)) { skip('合格基準などの文'); continue; }
      if (/科目別/.test(prefix)) { skip('選択科目ごとの数字'); continue; }
      const fy = lastYearMarker(prefix);
      if (fy == null) { skip('年度が読み取れない'); continue; }
      let cands = narrowByAlias(clause, cands0);
      if (cands === null || cands.length === 0) { skip('別の資格の数字'); continue; }
      if (cands.length > 1) {
        const g = gradeOf(clause) ?? gradeOf(prefix);
        const ctx = /測量士/.test(clause + prefix) ? clause + prefix : title;
        if (dir === 'surveyor' && !/測量士/.test(ctx)) { skip('級・種別が読み取れない'); continue; }
        const kind = (id) => (GROUP_DIRS[dir] && dir === 'surveyor' ? (/測量士補/.test(ctx) ? id === 'assistant-surveyor' : id === 'surveyor') : id.endsWith(`-${g}`));
        cands = g || dir === 'surveyor' ? cands.filter(kind) : [];
        if (cands.length !== 1) { skip('級・種別が読み取れない'); continue; }
      }
      const examId = cands[0];
      const entry = statEntry(stats, examId, fy);
      if (!entry) { skip('正本にない年度'); continue; }
      const st = stageOf(clause.length > 0 && /次|期/.test(clause) ? clause : prefix);
      const pick = pickRate(entry, st);
      if (!pick) { skip('段階が一致しない・曖昧'); continue; }
      const num = Number(m[2]);
      const decimals = (m[2].split('.')[1] ?? '').length;
      const tol = 0.5 * 10 ** -decimals + 1e-9;
      res.checked++;
      if (Math.abs(num - pick.rate) > tol) {
        res.violations.push({ line: u.line, examId, fiscalYear: fy, stage: pick.key, text: `${m[0].trim()}`, expected: pick.rate });
      }
    }
  }
  return res;
}

/* ------------------------------------------------------------------ 試験日 */

const DATE =
  /(?:令和\s*(\d+|元)\s*年(?!度)|(20\d\d)\s*年(?!度))?\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g;

const EXCLUDE_CTX = /確認|公表|訂正|改正|施行|提携|着工|更新|時点|取得|調査|締結|公告|掲載|公開|予約/;

/** 文の先頭〜日付の間で最後に明記された「令和N年度」「YYYY年度」。無ければ null */
function explicitFiscalYear(prefix) {
  const m = [...prefix.matchAll(/令和\s*(\d+|元)\s*年度|(20\d\d)\s*年度/g)].at(-1);
  return m ? (m[1] ? reiwaToYear(m[1]) : Number(m[2])) : null;
}
const fiscalYearOf = (date) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 4 ? 1 : 0);

function eventStage(id) {
  const m = /^(first|second|written|oral)/.exec(id);
  return m ? m[1] : null;
}

/**
 * 1 ファイルの本文から試験日（年が読めるもの）を拾い、calendar の events と照らす。
 */
export function checkExamDates({ text, dir, calendar }) {
  const examIds = new Set(Object.keys(calendar.exams ?? {}));
  const res = { picked: 0, checked: 0, violations: [], skipped: {} };
  const skip = (why) => { res.skipped[why] = (res.skipped[why] ?? 0) + 1; };
  const cands0 = candidateIds(dir, examIds);
  for (const u of splitUnits(text)) {
    const re = new RegExp(DATE.source, 'g');
    let m;
    let prevYear = null;
    let prevEnd = -1;
    let prevWin = '';
    const all = [...u.text.matchAll(new RegExp(DATE.source, 'g'))];
    while ((m = re.exec(u.text))) {
      const idx = all.findIndex((x) => x.index === m.index);
      const month = Number(toHalf(m[3]));
      const day = Number(toHalf(m[4]));
      const before = u.text.slice(0, m.index);
      let year = m[1] ? reiwaToYear(m[1]) : m[2] ? Number(m[2]) : null;
      const joined = prevEnd >= 0 && /^\s*[〜～~－-]\s*$|^\s*から\s*$/.test(u.text.slice(prevEnd, m.index));
      if (year == null) {
        if (joined && prevYear != null) year = prevYear;
        else {
          const fy = lastYearMarker(before);
          if (fy != null) year = month >= 4 ? fy : fy + 1;
        }
      }
      prevYear = year;
      prevEnd = re.lastIndex;
      // 説明語を探す窓: 隣の日付までを超えず、後ろは読点で切る（表の行は行全体）
      const isTable = u.table;
      let win;
      if (isTable) win = u.text;
      else {
        const prevStart = idx > 0 && !joined ? all[idx - 1].index + all[idx - 1][0].length : Math.max(0, m.index - 16);
        const nextStart = idx < all.length - 1 ? all[idx + 1].index : u.text.length;
        let after = u.text.slice(re.lastIndex, Math.min(nextStart, re.lastIndex + 16));
        after = after.split(/[、，。]/)[0];
        win = u.text.slice(Math.max(prevStart, m.index - 16), m.index) + m[0] + after;
      }
      // 最初の語（試験日・合格発表など）を含まない日付は、ここでは日程と見なさない
      if (joined) win = prevWin + win; // 「A から B まで」は範囲の頭の説明語を引き継ぐ
      prevWin = win;
      const kctx = u.header ? `${u.header}${win}` : win;
      const kind = /発表|合否|結果通知/.test(kctx) ? 'result' : /申込|申し込み|受付|締切|出願/.test(kctx) ? 'application' : /試験日|実施|行われ|開催|受検日|受験日|筆記試験|検定\s*[|*]|試験\s*[|*]|検定$/.test(kctx) ? 'exam' : null;
      if (!kind) continue;
      res.picked++;
      if (year == null) { skip('年が読み取れない'); continue; }
      if (EXCLUDE_CTX.test(win)) { skip('確認日・公表・改正などの日付'); continue; }
      if (/採用試験/.test(u.text) && !dir.startsWith('civil-service')) { skip('採用試験の日付'); continue; }
      let cands = narrowByAlias(win, cands0);
      if (cands === null || cands.length === 0) { skip('別の資格の日付'); continue; }
      if (cands.length > 1) {
        const g = gradeOf(win);
        const byGrade = g ? cands.filter((c) => c.endsWith(`-${g}`)) : [];
        if (byGrade.length) cands = byGrade;
      }
      const after1 = u.text.slice(re.lastIndex, re.lastIndex + 12);
      const role =
        joined || /^\s*(?:（[^）]*）)?\s*(?:まで|締切|必着)/.test(after1)
          ? 'deadline'
          : /^\s*(?:（[^）]*）)?\s*(?:から|〜|～|~|より)/.test(after1)
            ? 'open'
            : null;
      const st = stageOf(win);
      if (st.stage && /第\s*[一1]\s*次/.test(toHalf(win)) && /第\s*[二2]\s*次/.test(toHalf(win)) && !isTable) { skip('一次と二次が並ぶ'); continue; }
      const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const found = [];
      for (const id of cands) {
        for (const [eid, ev] of Object.entries(calendar.exams[id].events ?? {})) {
          if (ev.kind !== kind) continue;
          if (kind !== 'application') {
            if (st.stage && eventStage(eid) !== st.stage && !(st.stage === 'first' && eventStage(eid) === 'written')) continue;
            if (st.half && !eid.includes(st.half)) continue;
          } else {
            if (st.half && !eid.includes(st.half)) continue;
            if (role === 'open' && !/Open/.test(eid)) continue;
            if (role === 'deadline' && !/Deadline/.test(eid)) continue;
          }
          found.push({ id, eid, date: ev.date });
        }
      }
      // 「令和8年度の合格発表は令和9年3月3日」のように年度を明記した日付は、正本が次の年度へ進んだあとの同じ年の別の日と比べない
      const fiscal = explicitFiscalYear(before);
      const sameYear = found.filter((f) => f.date.startsWith(`${year}-`) && (fiscal == null || fiscalYearOf(f.date) === fiscal));
      if (sameYear.length === 0) { skip('正本にない年・段階'); continue; }
      // 段階が読めない試験・合格発表は、同じ年に複数ありうるので一致する日があれば可とする。
      // ただし段階なしで 2 件以上ある exam 種別は曖昧
      if (kind !== 'application' && !st.stage && !st.half && sameYear.length > 1) { skip('段階が読み取れない'); continue; }
      res.checked++;
      if (!sameYear.some((f) => f.date === date)) {
        res.violations.push({ line: u.line, examIds: cands, kind, text: m[0].trim(), found: date, expected: sameYear.map((f) => `${f.eid}=${f.date}`) });
      }
    }
  }
  return res;
}
