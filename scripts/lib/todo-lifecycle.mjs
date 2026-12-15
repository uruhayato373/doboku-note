/**
 * todo-lifecycle.mjs — task → claim → release → complete の純関数群。
 *
 * 背景: docs/reviews/critical/todo-ui-agent-implementation-operations_批判的レビュー.md
 * 「処方箋3（claimの共通コマンド化）」「処方箋4（完了を1コマンドで閉じる）」の最小実装（最小実装順3）。
 * WIP排他（[進行中]トークンを選定器が除外する）は既に backlog-lib.mjs pickTasks() で実装済み
 * （最小実装順1）。本ファイルはその `[進行中]` トークンを**安全に付け外しする側**を担う。
 *
 * 設計方針:
 *   - `[進行中]` の真偽値は backlog.md のタグ行そのもの（既存 SSOT）に書く。二重管理しない
 *   - owner・開始時刻など「真偽値では表現できない付帯情報」だけを `.claude/state/todo-claims.json`
 *     という薄い補助ストアへ書く（dispatch-log.json と同種の位置づけ）
 *   - complete の commit 判定は「機械的に検証できる項目」だけを自動チェックし、
 *     人間/Agent の判断が要る項目（plan受入条件・ユーザー承認・残件抽出）は
 *     呼び出し側が `--confirm-conditions` で明示するまで進めない
 *     （批判的レビュー「どこか1つでも失敗したらカードとplanを保持し、完了扱いにしない」を守る）
 */
import { readFileSync } from 'node:fs';
import { parseBacklog, parseWhen, WIP_LIMIT } from './backlog-lib.mjs';
import { findCard, detectEol } from '../ops/backlog-edit.mjs';

export const CLAIMS_PATH = '.claude/state/todo-claims.json';

/** claims.json の空スキーマ。 */
export function emptyClaimsStore() {
  return { _schema: { id: 'DN-####', owner: 'claude-code|codex|user', session: 'string', startedAt: 'ISO8601', branch: 'string' }, claims: [] };
}

/** 保存時と検査時は壊れた台帳を「担当なし」に変換しない。 */
export function parseClaimsStore(raw) {
  if (raw == null) return emptyClaimsStore();
  const store = JSON.parse(raw);
  if (!Array.isArray(store?.claims) || store.claims.some((c) => !/^DN-\d{4}$/.test(c?.id))) {
    throw new Error('claims 配列または担当 ID が不正');
  }
  return store;
}

export function claimMismatches(cards, store) {
  const active = new Set(cards.filter(c => c.wip).map(c => c.id));
  const seen = new Set();
  const issues = [];
  for (const { id } of store.claims) {
    if (seen.has(id)) issues.push(id + ' 担当が重複');
    if (!active.has(id)) issues.push(id + ' カードまたは [進行中] が無い');
    seen.add(id);
  }
  for (const id of active) if (!seen.has(id)) issues.push(id + ' [進行中] の担当が無い');
  return issues;
}

export function readClaimsStore(raw) {
  if (raw == null) return emptyClaimsStore();
  try {
    const d = JSON.parse(raw);
    if (!Array.isArray(d.claims)) return emptyClaimsStore();
    return d;
  } catch {
    return emptyClaimsStore();
  }
}

/**
 * タグ行内の `[進行中]` トークンを追加する。
 * @returns {{ok:true, text:string, card:object}|{ok:false, error:string}}
 */
export function addWipToken(text, id) {
  const found = findCard(text, id);
  if (found.error) return { ok: false, error: found.error };
  const { card } = found;
  if (card.wip) return { ok: false, error: `${id} は既に [進行中]（二重claim拒否）` };
  if (!card.hasTagLine) return { ok: false, error: `${id} にタグ行が無い（先に検証:等を含む正規のタグ行を追加すること）` };
  const eol = detectEol(text);
  const lines = text.split(eol);
  const tagLineIdx = findTagLineIndex(lines, card);
  if (tagLineIdx === -1) return { ok: false, error: `${id} のタグ行が見つからない（パース不整合）` };
  lines[tagLineIdx] = lines[tagLineIdx].replace(/\s*$/, '') + ' [進行中]';
  return { ok: true, text: lines.join(eol), card };
}

/**
 * タグ行内の `[進行中]` トークンを除去する。
 * @returns {{ok:true, text:string, card:object}|{ok:false, error:string}}
 */
export function removeWipToken(text, id) {
  const found = findCard(text, id);
  if (found.error) return { ok: false, error: found.error };
  const { card } = found;
  if (!card.wip) return { ok: false, error: `${id} は [進行中] ではない（release対象外）` };
  const eol = detectEol(text);
  const lines = text.split(eol);
  const tagLineIdx = findTagLineIndex(lines, card);
  if (tagLineIdx === -1) return { ok: false, error: `${id} のタグ行が見つからない（パース不整合）` };
  lines[tagLineIdx] = lines[tagLineIdx].replace(/\s*\[進行中\]\s*/, ' ').replace(/\s+$/, '');
  return { ok: true, text: lines.join(eol), card };
}

/** card.startLine から本文開始までの範囲で「タグ: 」行の実際の行 index（0-based）を探す。 */
function findTagLineIndex(lines, card) {
  // startLine はカード見出し行（1-based）。その直後〜endLineの間で最初の「タグ: 」行を探す。
  for (let i = card.startLine; i < card.endLine; i++) {
    if (/^タグ:\s*/.test(lines[i])) return i;
  }
  return -1;
}

/**
 * claim: backlogへ[進行中]を付け、claims.jsonへowner/開始時刻を記録する。
 * @returns {{ok:true, text:string, claimsStore:object}|{ok:false, error:string}}
 */
export function claimTask(text, claimsRaw, id, owner, opts = {}) {
  const store = parseClaimsStore(claimsRaw);
  if (store.claims.some((c) => c.id === id)) {
    return { ok: false, error: `${id} は既に claims.json に記録済み（二重claim拒否・owner=${store.claims.find((c) => c.id === id).owner}）` };
  }
  if (!owner?.trim()) return { ok: false, error: '担当が必要' };
  const cards = parseBacklog(text);
  const card = cards.find((c) => c.id === id);
  if (card?.wait || card?.tier === 'hold' || (opts.month && parseWhen(card?.when)?.start > opts.month)) {
    return { ok: false, error: id + ' は開始前、判断待ちまたは条件待ちです' };
  }
  if (cards.filter((c) => c.wip).length >= WIP_LIMIT || store.claims.length >= WIP_LIMIT) {
    return { ok: false, error: '進行中の上限は ' + WIP_LIMIT + ' 件です' };
  }
  const added = addWipToken(text, id);
  if (!added.ok) return added;
  const startedAt = opts.now || new Date().toISOString();
  store.claims.push({ id, owner, session: opts.session ?? null, startedAt, branch: opts.branch || null });
  return { ok: true, text: added.text, claimsStore: store };
}

export function ownsClaim(store, id, { owner, session }) {
  const claims = store.claims.filter((c) => c.id === id);
  return claims.length === 1 && !!owner && claims[0].owner === owner &&
    (!claims[0].session || claims[0].session === session);
}

/**
 * release: backlogから[進行中]を外し、claims.jsonから記録を消す。
 * @returns {{ok:true, text:string, claimsStore:object}|{ok:false, error:string}}
 */
export function releaseTask(text, claimsRaw, id, opts = {}) {
  const store = parseClaimsStore(claimsRaw);
  if (!ownsClaim(store, id, opts)) return { ok: false, error: id + " の担当またはセッションが一致しません" };
  // 完了済みのカードや、タグだけ外したカードの担当を明示的に解放する。
  if (opts.orphan) {
    if (!opts.reason?.trim()) return { ok: false, error: '--orphan には --reason が必要' };
    const cards = parseBacklog(text);
    if (!cards.some((c) => c.id) || cards.some((c) => c.id === id && c.wip)) {
      return { ok: false, error: 'カードを確認できないか、まだ [進行中] です' };
    }
    if (store.claims.filter(c => c.id === id).length !== 1) return { ok: false, error: '対象の担当が一意ではありません' };
    store.claims = store.claims.filter(c => c.id !== id);
    return { ok: true, text, claimsStore: store, reason: opts.reason };
  }
  const removed = removeWipToken(text, id);
  if (!removed.ok) return removed;
  store.claims = store.claims.filter((c) => c.id !== id);
  return { ok: true, text: removed.text, claimsStore: store, reason: opts.reason || null };
}

/** claim が残ったままとみなす日数（startedAt から。持ち主のいない claim はカードを塞ぐ・DN-1128） */
export const CLAIM_MAX_DAYS = 7;

/**
 * startedAt から maxDays 日を過ぎた claim を返す（純関数）。startedAt が読めない claim も残骸として返す（ageDays: null）。
 * @returns {Array<{id:string, owner:string, startedAt:string|null, ageDays:number|null}>}
 */
export function staleClaims(store, now = new Date(), maxDays = CLAIM_MAX_DAYS) {
  const out = [];
  for (const c of store.claims) {
    const t = Date.parse(c.startedAt);
    const ageDays = Number.isNaN(t) ? null : Math.floor((now.getTime() - t) / 86_400_000);
    if (ageDays === null || ageDays > maxDays) out.push({ id: c.id, owner: c.owner, startedAt: c.startedAt ?? null, ageDays });
  }
  return out;
}

/**
 * complete の dry-run チェック。機械検証できる項目だけを判定し、
 * 人間判断が要る項目は `requiresConfirmation: true` で明示する。
 * @returns {{ok:boolean, id:string, checks:Array<{label:string,pass:boolean|null,detail:string}>}}
 */
export function checkCompleteReadiness(text, claimsRaw, id, { prevention = null, owner, session } = {}) {
  const found = findCard(text, id);
  const checks = [];
  if (found.error) {
    return { ok: false, id, checks: [{ label: 'card-exists', pass: false, detail: found.error }] };
  }
  const { card } = found;
  const store = parseClaimsStore(claimsRaw);
  const claim = store.claims.find((c) => c.id === id);
  checks.push({
    label: 'claimed',
    pass: ownsClaim(store, id, { owner, session }),
    detail: claim ? `担当を照合 owner=${claim.owner} startedAt=${claim.startedAt}` : `${id} はclaimされていない（todo:claim未実行）`,
  });
  checks.push({
    label: 'wip-flag',
    pass: card.wip,
    detail: card.wip ? '[進行中] あり' : '[進行中] が無い（claim状態と不整合の疑い）',
  });
  // 機械検証できない3項目（処方箋4の条件1-3）は常に requiresConfirmation として明示する。
  checks.push({
    label: 'plan-acceptance-and-verification',
    pass: null,
    detail: '要人間/Agent確認: planの受入条件と指定検証コマンドが成功しているか（--confirm-conditionsで明示）',
  });
  checks.push({
    label: 'external-approval',
    pass: null,
    detail: '要人間/Agent確認: 外部操作を含む場合はユーザー承認とライブ実体確認があるか（--confirm-conditionsで明示）',
  });
  checks.push({
    label: 'residual-extracted',
    pass: null,
    detail: '要人間/Agent確認: 残件は別のDN-####へ抽出済みか（--confirm-conditionsで明示）',
  });
  // 不具合は再発防止を決めてから閉じる（prevention は parsePrevention の結果。不具合以外は問わない）
  if (card.kind === '不具合') {
    checks.push({
      label: 'prevention',
      pass: Boolean(prevention?.ok),
      detail: prevention?.ok ? `${prevention.type}:${prevention.ref}` : `不具合は --prevention gate:… / memory:… / doc:… / none:理由 が必須${prevention?.error ? `（${prevention.error}）` : ''}`,
    });
  }
  const hardFails = checks.filter((c) => c.pass === false);
  return { ok: hardFails.length === 0, id, checks, card };
}

/**
 * 不具合を閉じるときの再発防止（2026-10-07〜）。直した不具合が「学び」に変わったかを数えられるようにする。
 *   gate:<npm script か repo 内のパス>  … 機械の検査・テストで止める（CLAUDE.md §9 の決定的ゲート）
 *   memory:<memory の名前>             … エージェントの作業規律として残す（.claude/memory/<名前>.md・feedback / reference）
 *   doc:<repo 内のパス>                … 正典（reference・measurement-incidents など）へ書く
 *   none:<理由>                        … 再発しない・一回きりなど、残すものが無い理由
 * @returns {{ ok: true, type: string, ref: string } | { ok: false, error: string }}
 */
export const PREVENTION_TYPES = ['gate', 'memory', 'doc', 'none'];
export function parsePrevention(raw, { npmScripts = new Set(), pathExists = () => false } = {}) {
  const m = String(raw ?? '').match(/^(gate|memory|doc|none):\s*(.+)$/s);
  if (!m) return { ok: false, error: `--prevention は ${PREVENTION_TYPES.map((t) => `${t}:…`).join(' / ')} のどれか（指定: ${raw ?? 'なし'}）` };
  const [, type, ref] = m;
  const r = ref.trim();
  if (type === 'gate' && !npmScripts.has(r) && !pathExists(r)) return { ok: false, error: `gate:${r} は package.json の scripts にもリポジトリのパスにも無い` };
  if (type === 'doc' && !pathExists(r.split('#')[0])) return { ok: false, error: `doc:${r} のファイルが無い` };
  if (type === 'memory' && !pathExists(`.claude/memory/${r.replace(/\.md$/, '')}.md`)) return { ok: false, error: `memory:${r} が .claude/memory に無い（先に memory を書く）` };
  if (type === 'none' && r.length < 5) return { ok: false, error: 'none: には残すものが無い理由を書く' };
  return { ok: true, type, ref: r };
}

/**
 * monthly.md / weekly.md から完了した ID を外す。
 * その ID だけを指す行は消し、ほかの DN も含む行は残して当該 ID の記述だけ取り除く（DN-1360）。
 * @returns {{ text: string, removed: number, trimmed: number }}
 */
export function removeTaskFromPlanText(text, id) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const sep = '[・、,/]';
  let removed = 0;
  let trimmed = 0;
  const out = [];
  for (const line of text.split(eol)) {
    if (!line.includes(id)) { out.push(line); continue; }
    const others = (line.match(/DN-\d{4}/g) ?? []).filter((x) => x !== id);
    if (!others.length) { removed++; continue; }
    const next = line
      .replace(new RegExp(`${id}${sep}`), '')
      .replace(new RegExp(`${sep}${id}`), '')
      .replace(id, '');
    trimmed++;
    out.push(next);
  }
  return { text: out.join(eol), removed, trimmed };
}
