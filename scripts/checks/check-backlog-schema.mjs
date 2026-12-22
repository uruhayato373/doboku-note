/**
 * backlog スキーマゲート — .claude/todo/backlog.md の機械読取契約が壊れていないかを検査する。
 *
 * 背景: タグ行の token は admin TODO ボードと /backlog-sweep の選定を駆動する。値が語彙から
 *   外れても旧実装は黙って category に化けさせるか捨てていたため、誰も気づかないまま
 *   カテゴリ語彙が凡例 6 種に対し実体 14 種へ散った。`[検証:cmd]` に至っては実在しない
 *   npm script を指していても sweep が「検証したつもり」で完了扱いにできた（§9 の検査ゼロ PASS）。
 *
 * 検査は必ず parseBacklog() の構造化出力を読む。**生 grep しない** — 凡例のテンプレ行や
 * カード本文の prose に `[検証:cmd]` 等が現れ、偽陽性が出る。
 *
 * 全量モード（既定）:
 *   1. 未知キーの token（[実行者:x] のような打ち間違い。廃止済み [実行:] もここで error）が無い
 *   2. [種類:] が KINDS の語彙内（null は移行中のみ許容）
 *   3. 🔴 高・🟡 中は [時期:] 必須（when-missing）、[期日:] があれば期日の月を [時期:] に含める（when-due）。
 *      いつやるかの正本は [時期:] だけで、見出しは重要度（2026-09-26〜）
 *   4. カテゴリが CANONICAL_CATEGORIES ∪ baseline の語彙内
 *   5. [検証:cmd] が package.json の scripts に実在する
 *   5b. 起票の入口: INTAKE_FROM 以降のカードは不具合か期日ものだけ（例外は本文に理由・lib/backlog-intake.mjs）
 *   6. 生 `### ` 行数 == カード数 + orphan 数（パーサ退行・フェンス事故の検知）
 *   7. tools/admin-app/src/lib/todo.ts が backlog-lib を import し、自前のタグ分解を持たない
 *
 * --staged モード（追加行のみ・ラチェット。既存分の返済は強制しない）:
 *   8. 完了 prose の混入（backlog.md:5「完了したタスクはセクションごと削除する」の違反）
 *   9. 新規カードの token 必須（タグ: 行 / [種類:] / [起票:]）— ラチェット
 *  10. .claude/todo/ に 4 層以外の .md が追加された（影のバックログの新規発生）
 *
 * Usage:
 *   node scripts/checks/check-backlog-schema.mjs            全量
 *   node scripts/checks/check-backlog-schema.mjs --staged   staged の追加行も検査（pre-commit）
 *   node scripts/checks/check-backlog-schema.mjs --json     機械可読
 *
 * exit: 0 合格 / 1 違反 / 2 検査不成立（backlog 不在・カード 0 件・package.json 不読）
 * 緊急回避: SKIP_BACKLOG_SCHEMA=1 または git commit --no-verify
 *
 * 真実源: .claude/todo/backlog.md 冒頭の凡例 ／ .claude/knowledge/reference/information-architecture.md
 *
 * npm run check-backlog-schema — backlog タグ行の語彙・[検証:]の実在・ID(DN-####)必須/重複・完了 prose の混入（pre-commit --staged ＋ quality:audit）
 */
import { invalidEstimate } from '../lib/backlog-priority.mjs';
import { INTAKE_FROM, intakeProblem } from '../lib/backlog-intake.mjs';
import { readFileSync, existsSync, readdirSync, writeSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { completedIdsFromDispatchLog } from '../lib/handoff-extraction.mjs';
import { loadDomains } from '../lib/domains.mjs';
import {
  parseBacklog,
  WAIT_KINDS,
  findOrphanHeadings,
  KINDS,
  CANONICAL_CATEGORIES,
  TODO_LAYER_FILES,
  DOBOKU_ID_PATTERN,
  parseWhen,
  TODO_DIR,
} from '../lib/backlog-lib.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as ROOT, TODO_ROOT, AGENT_CONFIG_ROOT } from '../lib/repository-paths.mjs';
import { exitWith, runMain, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

const BACKLOG = join(TODO_ROOT, 'backlog.md');
const BASELINE = join(AGENT_CONFIG_ROOT, 'backlog-vocab-baseline.json');
// 表示・git の pathspec・ステージ内容の照合に使う、リポジトリルートからの相対パス
const BACKLOG_REL = relative(ROOT, BACKLOG).split('\\').join('/');
const BASELINE_REL = relative(ROOT, BASELINE).split('\\').join('/');
const TODO_LAYERS = TODO_LAYER_FILES;
/**
 * [検証:] に書くと check-backlog-verify が毎回「検査不成立」になる script と、その理由。
 * 週次の完了ゲート（weekly-review-completion）は検査不成立が 1 本でもあると閉じない（2026-11-21 に 4 枚が該当）。
 */
export const UNFIT_VERIFY = new Map([
  ['site-visual-review', 'サブコマンドが要り、引数なしは必ず exit 2。site-visual-review:status を書く'],
  ['standards-visual-review', 'サブコマンドが要り、引数なしは必ず exit 2。standards-visual-review:status を書く'],
  ['quality:audit:ci', 'git 管理外の配布 EPUB が無い worktree では kindle-format などが exit 2。カードの完了を判定する個別の check-* を書く'],
]);

/** 完了を「報告」する形。allowlist はこれから完了させるための記述で backlog にあるべきもの。 */
const DONE_PATTERNS = [
  { re: /\[!(done|success)\]/, why: '完了 callout' },
  { re: /~~[^~]+~~\s*(→|:|：)?\s*\*{0,2}完了/, why: '取り消し線 + 完了' },
  { re: /(実施完了|対応完了|完了しました|完了済み（20)/, why: '完了報告の定型句' },
  { re: /^\s*[-*]\s+\[x\]\s/i, why: 'チェック済みボックス' },
];
const DONE_ALLOW = /完了条件|完了したら|完了検知|完了率|完了まで|完了時|完了判定/;

export function validateCards(cards, orphans, opts) {
  const { rawHeadingCount, npmScripts, allowedCategories, domainLabels } = opts;
  const v = [];
  const at = (c) => `${BACKLOG_REL}:${c.line}`;

  // ID は 2026-08-18 に必須化（monthly/weekly と docs/ の恒久文書が ID で結線するため）。
  const seenIds = new Map();
  for (const c of cards) {
    if (!c.id) {
      v.push({ rule: 'id-missing', at: at(c), msg: `「${c.title.slice(0, 40)}」に ID が無い（\`### [DN-####] タイトル\`）` });
    } else if (!DOBOKU_ID_PATTERN.test(c.id)) {
      v.push({ rule: 'id-format', at: at(c), msg: `ID「${c.id}」は DN-#### 形式でない` });
    } else if (seenIds.has(c.id)) {
      v.push({ rule: 'id-duplicate', at: at(c), msg: `ID「${c.id}」が L${seenIds.get(c.id)} と重複` });
    }
    if (invalidEstimate(c.body)) v.push({ rule: 'priority-estimate', at: at(c), msg: '本文先頭の優先見積は「優先見積: 収益1〜5 工数1/2/4 判断理由」の形式にする' });
    if (c.id) seenIds.set(c.id, c.line);
    for (const u of c.unknownKeys ?? []) {
      // [実行:] は 2026-08-26 に軸ごと廃止（単独で回せるかは選定側モデルが本文で判断）。
      // TAG_KEYS から外れたので unknownKeys に落ち、ここで再導入を止める。
      v.push({ rule: 'unknown-key', at: at(c), msg: `未知の token キー [${u.raw}]（語彙: ${Object.keys({ 種類: 1, 検証: 1, 起票: 1, 期日: 1, 領域: 1, 時期: 1, 待ち: 1, 再開: 1 }).join('/')}${u.key === '実行' ? '。[実行:] 軸は 2026-08-26 廃止' : ''}）` });
    }
    // [領域:] は全カード必須（2026-09-26〜。サイドバー・スケジュールと同じ領域で束ねる）。
    if (domainLabels) {
      if (!c.domain) v.push({ rule: 'domain-missing', at: at(c), msg: `「${c.title.slice(0, 40)}」に [領域:] が無い（${[...domainLabels].join(' / ')}）` });
      else if (!domainLabels.has(c.domain)) v.push({ rule: 'domain', at: at(c), msg: `[領域:${c.domain}] は語彙外（正本: ${datasetPath('config.domains')}）` });
    }
    if (c.wait || c.resume) {
      const waitTokens = c.tokens.filter((s) => /^(待ち|再開)[:：]/.test(s));
      if (!WAIT_KINDS.includes(c.wait) || !c.resume || c.wip || waitTokens.length !== 2) {
        v.push({ rule: 'wait', at: at(c), msg: '待ちは承認・ログイン・観測・外部作業の1つと再開条件を対で指定する。進行中との併用不可' });
      }
    }
    if (c.when && !parseWhen(c.when)) {
      v.push({ rule: 'when', at: at(c), msg: `[時期:${c.when}] は YYYY-MM か YYYY-MM..YYYY-MM（開始 ≦ 終了）で書く` });
    }
    // いつやるかの正本は [時期:]（2026-09-26〜）。見出しは重要度だけを表す。月間は [時期:] から導出するので、
    // 🔴 高・🟡 中に時期が無いと月間・週間に一度も出てこない（2026-09-26 に 28 枚が漏れていた）。
    if (!c.when && (c.tier === 'high' || c.tier === 'mid')) {
      v.push({ rule: 'when-missing', at: at(c), msg: `「${c.title.slice(0, 40)}」に [時期:] が無い（🔴 高・🟡 中は必須。月間・週間に出てこない）` });
    }
    // 期日があるのに時期がその月を含まないと、期日の月の月間に出てこない
    if (c.due && /^\d{4}-\d{2}-\d{2}$/.test(c.due)) {
      const w = c.when ? parseWhen(c.when) : null;
      const m = c.due.slice(0, 7);
      if (!w) v.push({ rule: 'when-due', at: at(c), msg: `[期日:${c.due}] があるのに [時期:] が無い（${m} を含む [時期:] を付ける）` });
      else if (m < w.start || m > w.end) v.push({ rule: 'when-due', at: at(c), msg: `[期日:${c.due}] の月 ${m} が [時期:${c.when}] に入っていない` });
    }
    if (c.kind && !KINDS.includes(c.kind)) {
      v.push({ rule: 'kind', at: at(c), msg: `[種類:${c.kind}] は語彙外（${KINDS.join(' / ')}）` });
    }
    for (const cat of [c.category, ...(c.extraCategories ?? [])]) {
      if (cat && cat !== '未分類' && !allowedCategories.has(cat)) {
        v.push({ rule: 'category', at: at(c), msg: `カテゴリ「${cat}」は語彙外（正典: ${CANONICAL_CATEGORIES.join(' / ')}）` });
      }
    }
    // 起票した後に観測待ちへ移すのは正しい操作なので、待ちは起票のとき（todo-add）だけ見る
    const intake = c.filed >= INTAKE_FROM && intakeProblem({ ...c, wait: null });
    if (intake) v.push({ rule: 'intake', at: at(c), msg: `${c.id ?? c.title}: ${intake}` });
    if (c.verify && !npmScripts.has(c.verify)) {
      v.push({ rule: 'verify', at: at(c), msg: `[検証:${c.verify}] は origin/develop の package.json に無い＝sweep が「検証したつもり」になる（script を足す PR を先にマージするか、マージ後にカードへ書く。fetch 済みか（git fetch origin develop）も確かめる）` });
    } else if (c.verify && UNFIT_VERIFY.has(c.verify)) {
      v.push({ rule: 'verify-unfit', at: at(c), msg: `[検証:${c.verify}] は check-backlog-verify が毎回「検査不成立」になり、週次の完了ゲートが閉じない（${UNFIT_VERIFY.get(c.verify)}）` });
    }
  }

  // 優先度（🔴🟡🟢🟣）の見出しの外にあるカードは admin にも sweep にも出ない（2026-09-26: 凡例の表の
  // 「## 🔴 高」の直後へ誤挿入した 16 枚が、件数の突合だけでは素通りした）
  for (const o of orphans) {
    v.push({ rule: 'orphan', at: `${BACKLOG_REL}:${o.line}`, msg: `「${o.title.slice(0, 40)}」が優先度の見出し（## 🔴/🟡/🟢/🟣）の外にある` });
  }
  if (rawHeadingCount !== cards.length + orphans.length) {
    v.push({
      rule: 'parser',
      at: BACKLOG_REL,
      msg: `生 ### ${rawHeadingCount} 行 ≠ カード ${cards.length} + orphan ${orphans.length}（パーサ退行・フェンス事故を疑う）`,
    });
  }
  return v;
}

/**
 * @param addedLines staged で追加された行
 * @param addedTodoFiles 追加された 4 層以外の .md
 * @param cards parseBacklog の出力（新規カードの token 必須チェック用）
 */
/**
 * 計画の層の契約（2026-09-26〜）。月間は [時期:] が今月を含むカードから導出するので monthly.md に
 * タスク表を置かない。weekly.md の表に書いた ID はバックログに実在すること（削除済みカードの残骸を止める）。
 * @param {{ monthly: string, weekly: string }} texts 各ファイルの本文（無ければ空文字）
 * @param {Set<string>} backlogIds
 */
export function validateLayers(texts, backlogIds) {
  const v = [];
  (texts.monthly ?? '').split(/\r?\n/).forEach((l, i) => {
    if (/^\s*\|/.test(l) && /DN-\d{4}/.test(l)) {
      v.push({ rule: 'monthly-table', at: `.claude/todo/monthly.md:${i + 1}`, msg: 'monthly.md にタスク表を置かない（月間は [時期:] が今月を含むカードから自動で決まる。カードの [時期:] を直す）' });
    }
  });
  (texts.weekly ?? '').split(/\r?\n/).forEach((l, i) => {
    if (!/^\s*\|/.test(l)) return;
    for (const id of l.match(/DN-\d{4}/g) ?? []) {
      if (!backlogIds.has(id)) v.push({ rule: 'weekly-ref', at: `.claude/todo/weekly.md:${i + 1}`, msg: `${id} はバックログに無い（完了・削除したカードの行を weekly.md から消す）` });
    }
  });
  return v;
}

export function validateStagedLines(addedLines, addedTodoFiles, cards = [], knownTitles = null) {
  const v = [];
  // 新規カードは token を揃える（ラチェット＝既存カードの欠落は返済を強制しない）。
  // docstring には rule 9 として書かれていたが 2026-08-18 まで未実装だった。
  // [起票:] を必須に含めるのは、手入力ゆえ 91 枚中 61 枚で欠落し、鮮度検査 S5 が
  // 構造的に発火しなくなっていたため（git blame での補完は partial clone がコールドだと
  // 打ち切られるので、補完に頼らず入口で埋める）。
  const addedHeadings = new Set(
    addedLines.filter((l) => /^###\s+/.test(l.text)).map((l) => l.line),
  );
  for (const c of cards) {
    if (!addedHeadings.has(c.line)) continue;
    // 見出し行の**書き換え**（ID 付番のような一括変更）は diff 上は追加行に見えるが新規カードではない。
    // HEAD 側に同じタイトルがあれば既存カード扱いにする（2026-08-18 の ID 移行で 61 件の
    // 偽陽性が出たため。ゲートを緩めるのではなく「新規」の判定を実体に合わせる）。
    if (knownTitles && knownTitles.has(c.title)) continue;
    const missing = [];
    if (!c.hasTagLine) missing.push('タグ: 行');
    else {
      if (!c.kind) missing.push('[種類:]');
      if (!c.filed) missing.push('[起票:]');
    }
    if (missing.length) {
      v.push({
        rule: 'new-card-tokens',
        at: `${BACKLOG_REL}:${c.line}`,
        msg: `新規カード「${c.title.slice(0, 40)}」に ${missing.join(' / ')} が無い`,
      });
    }
  }
  for (const { file, line, text } of addedLines) {
    if (DONE_ALLOW.test(text)) continue;
    for (const p of DONE_PATTERNS) {
      if (p.re.test(text)) {
        v.push({
          rule: 'done-prose',
          at: `${file}:+${line}`,
          msg: `${p.why}: ${text.trim().slice(0, 60)}`,
        });
        break;
      }
    }
  }
  for (const f of addedTodoFiles) {
    v.push({ rule: 'todo-layer', at: f, msg: '.claude/todo/ は annual/monthly/weekly/backlog の 4 層のみ（影のバックログ）' });
  }
  return v;
}

function gitStaged(args) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, encoding: 'utf8' });
  } catch {
    return null;
  }
}

/** RESEED（旧カードを消して新 ID で起こし直す）で、完了の記録なしに消えてよいカードの数 */
export const MAX_UNRECORDED_REMOVALS = 2;

/**
 * HEAD から消えたカードのうち、完了の記録（dispatch-log）に無いものを返す。上限を超えたら違反。
 * 置き換えのつもりで書き換えたスクリプトが、改行コードの違いで区切りを見失い、後ろのカードを全部消した（2026-11-10。
 * 3,300 行・数十枚。たまたま参照切れの検査が止めた）。消えたカードはそのものを数えて止める。
 */
export function validateRemovedCards(headIds, stagedIds, completedIds, max = MAX_UNRECORDED_REMOVALS) {
  const staged = new Set(stagedIds);
  const removed = [...new Set(headIds)].filter((id) => id && !staged.has(id) && !completedIds.has(id));
  if (removed.length <= max) return [];
  return [{
    rule: 'removed-cards', at: BACKLOG_REL,
    msg: `完了の記録（dispatch-log）の無いカードが ${removed.length} 枚消えている（上限 ${max}）: ${removed.slice(0, 8).join(', ')}${removed.length > 8 ? ' ほか' : ''}。書き換えの範囲を確かめる（終了は npm run backlog -- done / sweep / merge / drop）`,
  }];
}

/**
 * [検証:<script>] の照合先。未マージの feature ブランチの package.json で pre-commit が通り、台帳だけ先に develop へ入って
 * CI が赤くなった（台帳だけの push は CI を起こさない）。origin/develop の package.json にある script だけ合格にする。
 * origin/develop を読めないときは作業ツリーの package.json に戻し、notice で伝える。
 */
export function resolveScriptNames({ readDevelop, readWorktree }) {
  try {
    return { names: new Set(Object.keys(JSON.parse(readDevelop()).scripts ?? {})), source: 'origin/develop', notice: null };
  } catch {
    const names = new Set(Object.keys(JSON.parse(readWorktree()).scripts ?? {}));
    return { names, source: 'worktree', notice: '[check-backlog-schema] origin/develop の package.json を読めないため、作業ツリーの package.json で [検証:] を照合した（develop に未マージの script も通る）' };
  }
}

function main(argv = process.argv.slice(2)) {
  if (process.env.SKIP_BACKLOG_SCHEMA === '1') {
    console.log('[check-backlog-schema] SKIP_BACKLOG_SCHEMA=1 のためスキップ');
    exitWith(0);
  }
  const STAGED = argv.includes('--staged');
  const JSON_OUT = argv.includes('--json');

  const backlogPath = BACKLOG;
  if (!existsSync(backlogPath)) {
    console.error(`✗ 検査不成立: ${BACKLOG_REL} が無い`);
    exitWith(2);
  }
  let resolved;
  try {
    resolved = resolveScriptNames({
      readDevelop: () => execFileSync('git', ['show', 'origin/develop:package.json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }),
      readWorktree: () => readFileSync(join(ROOT, 'package.json'), 'utf8'),
    });
  } catch {
    console.error('✗ 検査不成立: package.json を読めない（[検証:] の実在を確かめられない）');
    exitWith(2);
  }
  if (resolved.notice) console.log(resolved.notice);

  const text = readFileSync(backlogPath, 'utf8');
  const cards = parseBacklog(text);
  const orphans = findOrphanHeadings(text);
  if (!cards.length) {
    console.error('✗ 検査不成立: カードを 1 件も抽出できなかった（パース契約の破損を疑う）');
    exitWith(2);
  }

  const baseline = existsSync(BASELINE)
    ? JSON.parse(readFileSync(BASELINE, 'utf8'))
    : { categories: {} };
  const allowedCategories = new Set([...CANONICAL_CATEGORIES, ...Object.keys(baseline.categories ?? {})]);

  const violations = validateCards(cards, orphans, {
    rawHeadingCount: (text.match(/^### /gm) ?? []).length,
    npmScripts: resolved.names,
    allowedCategories,
    domainLabels: new Set(loadDomains(ROOT).domains.map((d) => d.label)),
  });

  const readLayer = (f) => (existsSync(join(ROOT, TODO_DIR, f)) ? readFileSync(join(ROOT, TODO_DIR, f), 'utf8') : '');
  violations.push(...validateLayers(
    { monthly: readLayer('monthly.md'), weekly: readLayer('weekly.md') },
    new Set(cards.map((c) => c.id).filter(Boolean)),
  ));

  // 構造アサーション: admin が自前のタグ分解へ戻っていないか（2 実装の再分岐を止める）
  const todoTs = join(ROOT, 'tools/admin-app/src/lib/todo.ts');
  if (existsSync(todoTs)) {
    const src = readFileSync(todoTs, 'utf8');
    if (!src.includes('backlog-lib.mjs')) {
      violations.push({ rule: 'admin-parser', at: 'tools/admin-app/src/lib/todo.ts', msg: 'backlog-lib.mjs を import していない（パーサの二重実装に戻っている）' });
    }
  }

  let stagedChecked = 0;
  if (STAGED) {
    const diff = gitStaged(['diff', '--cached', '-U0', '--', BACKLOG_REL]);
    const addedLines = [];
    if (diff) {
      let ln = 0;
      for (const l of diff.split('\n')) {
        const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
        if (h) { ln = Number(h[1]); continue; }
        if (l.startsWith('+') && !l.startsWith('+++')) { addedLines.push({ file: BACKLOG_REL, line: ln, text: l.slice(1) }); ln += 1; }
      }
    }
    stagedChecked = addedLines.length;
    const names = gitStaged(['diff', '--cached', '--name-only', '--diff-filter=A']) ?? '';
    const addedTodoFiles = names
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => /^\.claude\/todo\/[^/]+\.md$/.test(s) && !TODO_LAYERS.includes(s.split('/').pop()));
    let knownTitles = null;
    const headRaw = gitStaged(['show', `HEAD:${BACKLOG_REL}`]);
    if (headRaw) knownTitles = new Set(parseBacklog(headRaw).map((c) => c.title));
    violations.push(...validateStagedLines(addedLines, addedTodoFiles, cards, knownTitles));
    if (headRaw) {
      const logPath = join(ROOT, datasetPath('state.dispatch-log'));
      const completed = completedIdsFromDispatchLog(existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : null);
      violations.push(...validateRemovedCards(parseBacklog(headRaw).map((c) => c.id), cards.map((c) => c.id), completed));
    }
  }

  // 検査ゼロを PASS と呼ばない（§9）: 対象数と実検査数を必ず出す
  const summary = `[check-backlog-schema] カード ${cards.length} 件${STAGED ? ` / staged 追加行 ${stagedChecked} 行` : ''} を実検査 / 違反 ${violations.length} 件`;

  if (JSON_OUT) {
    writeSync(1, JSON.stringify({ cards: cards.length, stagedChecked, violations }, null, 2) + '\n');
    exitWith(violations.length ? 1 : 0);
  }

  console.log(summary);
  if (!violations.length) {
    console.log('[check-backlog-schema] ✓ タグ行の語彙・検証コマンド・パーサ契約はすべて健全');
    exitWith(0);
  }
  for (const v of violations) console.error(`  [${v.rule}] ${v.at}  ${v.msg}`);
  console.error(
    '\n語彙は .claude/todo/backlog.md 冒頭の凡例が真実源。既存の別名カテゴリは ' +
      `${BASELINE_REL} に理由付きで登録して漸減させる（新規の語彙外は増やさない）。\n` +
      '緊急回避: SKIP_BACKLOG_SCHEMA=1\n',
  );
  exitWith(1);
}

// import 時に CLI を走らせない（テストから validateCards だけ使うため）
/** pre-commit-dispatch が in-process で呼ぶ入口（process.exit を呼ばず { code } を返す・DN-0688） */
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runMain(main, argv);
}

if (isCliEntry(import.meta.url)) runAsCli(run);
