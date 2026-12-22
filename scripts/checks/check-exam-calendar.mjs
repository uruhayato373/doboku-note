#!/usr/bin/env node
// 試験日程の正本（config.exam-calendar）が公式発表の期待値と一致するか、リポジトリの文書に禁止表現・古い日付が残っていないかを検査する。
// 下の expected は公式発表の日付を正本とは別に手で持つ「二重入力の照合」で、意図した重複（SSOT の誤編集・一括置換を止める）。
// 年度更新: 公式ページで確認 → config/exam-calendar.json を直し、同じ値を下の expected へ写す（片方だけでは落ちる）。
// 違反メッセージは「正本」と「expected」のどちらが誤りかを公式ページで確かめてから直す（DN-1177 で二重持ちを点検し維持と決めた）。
// exit 1 = 不一致あり。走査対象 0 ファイルは検査不成立として errors に積む（件数は出力に出る）。pre-commit-dispatch が in-process でも呼ぶ。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { FORBIDDEN, SCAN_ROOTS, findForbidden } from "../lib/exam-calendar-guards.mjs";
import { activeIds, validateQualificationRegistry } from "../lib/qualification-registry.mjs";
import { datasetPath } from "../lib/datasets.mjs";
import { REPO_ROOT as ROOT } from "../lib/repository-paths.mjs";
import { listFiles } from "../lib/fs-walk.mjs";
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const SSOT_PATH = join(ROOT, datasetPath("config.exam-calendar"));
const calendar = JSON.parse(readFileSync(SSOT_PATH, "utf8"));

const expected = {
  "civil-construction-1": {
    applicationOpen: "2027-03-23",
    applicationDeadline: "2027-04-06",
    first: "2027-07-04",
    second: "2026-10-04",
    firstResult: "2027-08-12",
    secondResult: "2027-01-08",
    source: "https://www.jctc.jp/exam/doboku-1/",
  },
  "civil-construction-2": {
    firstEarlyApplicationOpen: "2027-03-03",
    firstEarlyApplicationDeadline: "2027-03-17",
    firstLateApplicationOpen: "2026-07-08",
    firstLateApplicationDeadline: "2026-07-22",
    firstEarly: "2027-06-06",
    firstLate: "2026-10-25",
    second: "2026-10-25",
    firstEarlyResult: "2027-07-06",
    firstLateResult: "2026-12-02",
    secondResult: "2027-02-03",
    source: "https://www.jctc.jp/exam/doboku-2/",
  },
  "pe-comprehensive-management": {
    applicationOpen: "2026-04-01",
    applicationDeadlineWeb: "2026-04-14",
    applicationDeadline: "2026-04-15",
    writtenResult: "2026-11-04",
    finalResult: "2027-03-12",
    written: "2026-07-19",
    writtenSelective: "2026-07-20",
    source: "https://www.engineer.or.jp/c_topics/011/011422.html",
  },
  "pe-construction": {
    applicationOpen: "2026-04-01",
    applicationDeadlineWeb: "2026-04-14",
    applicationDeadline: "2026-04-15",
    writtenResult: "2026-11-04",
    finalResult: "2027-03-12",
    written: "2026-07-20",
    source: "https://www.engineer.or.jp/c_topics/011/011422.html",
  },
  "building-construction-1": {
    applicationOpen: "2027-02-12",
    applicationDeadline: "2027-02-26",
    firstOnlyApplicationDeadline: "2027-04-06",
    first: "2027-07-18",
    firstResult: "2027-08-24",
    second: "2027-10-17",
    secondResult: "2028-01-07",
    source: "https://www.mlit.go.jp/report/press/content/002050476.pdf",
  },
  "building-construction-2": {
    firstEarlyApplicationOpen: "2027-02-05",
    firstEarlyApplicationDeadline: "2027-02-26",
    firstEarly: "2027-06-13",
    firstEarlyResult: "2027-07-13",
    firstLateApplicationOpen: "2027-06-29",
    firstLateApplicationDeadline: "2027-07-27",
    firstLate: "2027-11-14",
    second: "2027-11-14",
    firstLateResult: "2027-12-24",
    secondResult: "2028-02-07",
    source: "https://www.mlit.go.jp/report/press/content/002050476.pdf",
  },
  "pipe-work-1": {
    applicationOpen: "2027-05-06",
    applicationDeadline: "2027-05-20",
    first: "2027-09-05",
    firstResult: "2027-10-08",
    second: "2027-12-05",
    secondResult: "2028-03-01",
    source: "https://www.jctc.jp/exam/kankouji-1/",
  },
  "pipe-work-2": {
    firstEarlyApplicationOpen: "2027-03-03",
    firstEarlyApplicationDeadline: "2027-03-17",
    firstEarlyResult: "2027-07-06",
    firstLateApplicationOpen: "2027-07-13",
    firstLateApplicationDeadline: "2027-07-27",
    firstEarly: "2027-06-06",
    firstLate: "2027-11-21",
    second: "2027-11-21",
    firstLateResult: "2028-01-05",
    secondResult: "2028-03-01",
    source: "https://www.jctc.jp/exam/kankouji-2/",
  },
  "pavement-1": {
    applicationOpen: "2026-02-02",
    applicationDeadline: "2026-02-20",
    exam: "2026-06-28",
    result: "2026-10-28",
    source: "https://dohkenkyo.or.jp/Portals/0/images/shikakushiken/pavement/R08manual_1.pdf",
  },
  "pavement-2": {
    applicationOpen: "2026-02-02",
    applicationDeadline: "2026-02-20",
    exam: "2026-06-28",
    result: "2026-10-28",
    source: "https://dohkenkyo.or.jp/Portals/0/images/shikakushiken/pavement/R08manual_2.pdf",
  },
  "assistant-surveyor": {
    applicationOpen: "2026-12-14",
    applicationDeadline: "2027-01-14",
    exam: "2027-05-16",
    result: "2027-06-24",
    source: "https://www.gsi.go.jp/LAW/R9shiken_00001.html",
  },
  "surveyor": {
    applicationOpen: "2026-12-14",
    applicationDeadline: "2027-01-14",
    exam: "2027-05-16",
    result: "2027-07-08",
    source: "https://www.gsi.go.jp/LAW/R9shiken_00001.html",
  },
  "pe-water-supply": {
    applicationOpen: "2026-04-01",
    applicationDeadlineWeb: "2026-04-14",
    applicationDeadline: "2026-04-15",
    writtenResult: "2026-11-04",
    finalResult: "2027-03-12",
    written: "2026-07-20",
    source: "https://www.engineer.or.jp/c_topics/011/011422.html",
  },
  // ITパスポートは CBT で随時実施され、全国共通の日付が無い（periods に期間の文言だけを置く）。出典 URL だけを照合する
  "it-passport": {
    source: "https://www3.jitec.ipa.go.jp/JitesCbt/index.html",
  },
  // 行政書士（2026-12-12 展開）。試験案内（ウェブ版）の日付と照合する
  "administrative-scrivener": {
    applicationOpen: "2026-07-21",
    applicationDeadline: "2026-08-17",
    applicationDeadlineWeb: "2026-08-24",
    written: "2026-11-08",
    finalResult: "2027-01-27",
    source: "https://gyosei-shiken.or.jp/doc/guide/guide.html",
  },
  // 基本情報・応用情報は CBT で、全国共通の日付を本文に載せない（出典 URL だけを照合する）
  "fundamental-information-engineer": {
    source: "https://www.ipa.go.jp/shiken/kubun/fe.html",
  },
  "applied-information-engineer": {
    source: "https://www.ipa.go.jp/shiken/2026/ap_koudo_sc_kikan.html",
  },
  "pe-fisheries": {
    applicationOpen: "2026-04-01",
    applicationDeadlineWeb: "2026-04-14",
    applicationDeadline: "2026-04-15",
    writtenResult: "2026-11-04",
    finalResult: "2027-03-12",
    written: "2026-07-20",
    source: "https://www.engineer.or.jp/c_topics/011/011422.html",
  },
  "pe-first-stage": {
    applicationOpen: "2026-06-10",
    applicationDeadline: "2026-06-23",
    applicationDeadlineMail: "2026-06-24",
    exam: "2026-11-22",
    source: "https://www.engineer.or.jp/c_topics/011/011423.html",
  },
  "concrete-engineer": {
    applicationOpen: "2026-07-01",
    applicationDeadline: "2026-08-25",
    exam: "2026-11-29",
    result: "2027-01-15",
    source: "https://www.jci-net.or.jp/j/exam/gishi/chart/gs_schedule.html",
  },
  "concrete-chief-engineer": {
    applicationOpen: "2026-07-01",
    applicationDeadline: "2026-08-25",
    exam: "2026-11-29",
    result: "2027-01-15",
    source: "https://www.jci-net.or.jp/j/exam/gishi/chart/gs_schedule.html",
  },
  "concrete-diagnostician": {
    applicationOpen: "2026-12-04",
    applicationDeadline: "2027-02-01",
    exam: "2027-07-25",
    source: "https://www.jci-net.or.jp/j/exam/shindan/",
  },
  rccm: {
    applicationDeadline: "2026-06-10",
    cbtStart: "2026-09-01",
    cbtEnd: "2026-10-31",
    result: "2027-03-01",
    source: "https://www.rccm-cpd.com/rccm/rccmtop.html",
  },
};

const errors = [];
/** 実検査した件数（メッセージに literal を書かない＝検査ゼロを PASS と呼ばないため） */
const inspected = [];
for (const [examId, contract] of Object.entries(expected)) {
  const exam = calendar.exams?.[examId];
  if (!exam) {
    errors.push(`SSOTに ${examId} がありません`);
    continue;
  }
  if (exam.source !== contract.source) {
    errors.push(`${examId}.source が公式URLと一致しません`);
  }
  let n = 0;
  for (const [eventId, date] of Object.entries(contract)) {
    if (eventId === "source") continue;
    n++;
    if (exam.events?.[eventId]?.date !== date) {
      errors.push(`${examId}.${eventId}.date は ${date} である必要があります（正本 ${exam.events?.[eventId]?.date ?? '無し'}。公式ページで確かめ、exam-calendar.json と本ファイルの expected の誤っているほうを直す）`);
    }
  }
  inspected.push({ examId, label: exam.label ?? examId, n });
}
// periods（日付未発表の期間）は label と window の文言が必須。同じ id が events（確定日）にも
// あると「発表済みなのに期間のまま」の二重管理になるので落とす（発表されたら events へ移して消す）。
let periodCount = 0;
for (const [examId, exam] of Object.entries(calendar.exams ?? {})) {
  for (const [periodId, period] of Object.entries(exam.periods ?? {})) {
    periodCount++;
    if (typeof period?.label !== "string" || typeof period?.window !== "string" || !period.window) {
      errors.push(`${examId}.periods.${periodId} は label と window（公式の期間の文言）が必要です`);
    }
    if (exam.events?.[periodId]) {
      errors.push(`${examId}.periods.${periodId} は events にも存在します（日付が発表されたら periods から消す）`);
    }
  }
}
// 資格一覧（qualification-registry.json）・受験者統計（exam-stats.json）・出題形式（exam-formats.json）・
// 商品ラインナップと id が揃っていること。
const readConfig = (id) => JSON.parse(readFileSync(join(ROOT, datasetPath(id)), "utf8"));
const registry = readConfig("config.qualification-registry");
for (const e of validateQualificationRegistry({
  registry,
  calendar,
  examStats: readConfig("config.exam-stats"),
  formats: readConfig("config.exam-formats"),
  refExists: (p) => existsSync(join(ROOT, p)),
})) {
  errors.push(e);
}
// 展開中（active）の資格は本文・商品に日付を載せるので、公式値を上の expected に二重登録して照合する。
// contract が無い active は「検査していない」＝素通りするので明示的に落とす。候補（candidate/declined）は
// 形の検査（validateQualificationRegistry）だけで、本文へ日付を載せる段階で active にして contract を足す。
for (const examId of activeIds(registry)) {
  if (!expected[examId]) {
    errors.push(
      `${examId} は registry で active だが本スクリプトの expected に無い（無検査で素通りする）`,
    );
  }
}

const scanRoots = SCAN_ROOTS;
const textExtensions = new Set([".md", ".mdx", ".json", ".ts", ".mjs"]);
// 除外の前提（実体が在ること）が崩れたら落とす。除外は「実在するから誤記でない」という
// 主張なので、実在しなくなった瞬間に除外自体が誤りになる。
const PATH_LITERAL_ROOTS = [
  { glob: "content/sources/textbook", startsWith: "コンクリート主任技師20", why: "content/sources/textbook/コンクリート主任技師20xx" },
  { glob: "docs/marketing", startsWith: "08_YouTube戦略_コンクリート技士", why: "docs/marketing/08_YouTube戦略_コンクリート技士・主任技士.md" },
];
function walk(dir) {
  return listFiles(dir, {
    match: (_p, name) => !name.startsWith("_archive") && textExtensions.has(extname(name)),
    skipDir: (_p, name) => name.startsWith("_archive"),
  });
}

let scannedFiles = 0;
for (const scanRoot of scanRoots) {
  const absoluteRoot = join(ROOT, scanRoot);
  if (!existsSync(absoluteRoot) || !statSync(absoluteRoot).isDirectory()) continue;
  for (const file of walk(absoluteRoot)) {
    scannedFiles++;
    for (const reason of findForbidden(readFileSync(file, "utf8"))) {
      errors.push(`${relative(ROOT, file)}: ${reason}`);
    }
  }
}
if (scannedFiles === 0) {
  errors.push("走査対象が 0 ファイル（検査不成立。scanRoots を確認）");
}

// PATH_LITERALS の除外は「実在するディレクトリ名だから誤記ではない」という主張。
// その実体が消えたら除外は誤りになり、旧名を指す壊れリンクを覆い隠す（2026-08-13 実発生）。
for (const root of PATH_LITERAL_ROOTS) {
  const dir = join(ROOT, root.glob);
  const exists =
    existsSync(dir) &&
    readdirSync(dir, { withFileTypes: true }).some(
      (e) => (e.isDirectory() || e.isFile()) && e.name.startsWith(root.startsWith),
    );
  if (!exists) {
    errors.push(
      `PATH_LITERALS の除外が古い: ${root.why} は実在しない。除外を消すか、実体に合わせて更新すること`,
    );
  }
}

if (errors.length) {
  console.error("[check-exam-calendar] NG");
  for (const error of errors) console.error(`- ${error}`);
  __exit(1);
}

const totalEvents = inspected.reduce((a, x) => a + x.n, 0);
console.log(
  `[check-exam-calendar] OK: ${calendar.verifiedAt}確認済み — ` +
    `資格 ${inspected.length} 件 / 日付 ${totalEvents} 件を実照合・未発表の期間 ${periodCount} 件を検査、` +
    `${scannedFiles} ファイルを走査（禁止パターン ${FORBIDDEN.length} 種）`,
);
for (const x of inspected) console.log(`  ${x.label}: ${x.n} 件`);
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
