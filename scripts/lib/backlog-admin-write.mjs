/**
 * backlog-admin-write.mjs — 管理画面からバックログの状態を手元の台帳へ保存するときの関門（DN-1482）。
 * 既定は閲覧のみ。書き込みは、起動時に環境変数で有効にしたうえで、操作ごとにここで確かめる:
 *   送信元（この Mac のブラウザから直接。Tailscale などの中継は通さない）／合言葉／操作と入力の制約／
 *   画面が読んだ版と今の版の一致／同じ送信の繰り返し。
 * 保存は CLI と同じ transact（backlog-transaction.mjs）だけを通し、任意のコマンド・パス・Git の引数は受け取らない。
 * 書くのは手元のファイルだけで、git の commit・push はしない。終了（done・merge・drop）・起票・再発は扱わない。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { WAIT_KINDS, parseWhen } from './backlog-lib.mjs';
import { DIRECT_OPS } from './backlog-operations.mjs';
import { transact } from './backlog-transaction.mjs';

export const WRITE_ENV = 'DOBOKU_ADMIN_BACKLOG_WRITE';
export const ADMIN_OWNER = '運営者';
export const ADMIN_SESSION = 'admin-ui';

export class WriteRefused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const refuse = (status, message) => { throw new WriteRefused(status, message); };

/** 台帳一式の版。画面が読んだ時点と保存する時点で同じかを比べる。 */
export function ledgerVersion(texts) {
  const hash = createHash('sha256');
  for (const key of Object.keys(texts).sort()) hash.update(key + '\0' + texts[key] + '\0');
  return hash.digest('hex').slice(0, 16);
}
export const readLedger = paths => Object.fromEntries(Object.entries(paths).map(([k, p]) => [k, readFileSync(p, 'utf8')]));

const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/;
const LOOPBACK_ADDR = /^(?:127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;

/**
 * この Mac のブラウザから直接来た要求か。Tailscale serve などの中継は Host が外向きの名前になり、
 * 転送元や Tailscale の見出しが付くので、どれか 1 つでも当たれば閲覧だけに落とす。
 * @param {{get(name:string):string|null, keys?():Iterable<string>}} headers
 */
export function localRequest(headers) {
  const host = headers.get('host') ?? '';
  if (!LOOPBACK_HOST.test(host)) return { ok: false, reason: 'この Mac の 127.0.0.1 から開いた画面だけが保存できます' };
  const forwardedHost = headers.get('x-forwarded-host');
  if (forwardedHost && forwardedHost !== host) return { ok: false, reason: '中継を経由した要求は保存できません' };
  const forwarded = (headers.get('x-forwarded-for') ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (forwarded.some(addr => !LOOPBACK_ADDR.test(addr))) return { ok: false, reason: '別の端末からの要求は保存できません' };
  const names = headers.keys ? [...headers.keys()] : ['tailscale-user-login', 'tailscale-user-name', 'tailscale-headers-info'].filter(n => headers.get(n));
  if (names.some(n => n.toLowerCase().startsWith('tailscale-'))) return { ok: false, reason: 'Tailscale 経由の要求は保存できません' };
  return { ok: true, host };
}

/** 画面に保存の操作を出してよいか（閲覧の要求に対して）。 */
export function writeAvailable({ enabled, headers }) {
  if (!enabled) return { ok: false, reason: '閲覧のみで起動しています（保存するには ' + WRITE_ENV + '=1 を付けて起動し直す）' };
  return localRequest(headers);
}

/** 保存の要求を通してよいか。通せないときは WriteRefused を投げる。 */
export function authorize({ enabled, headers, token }) {
  if (!enabled) refuse(403, '閲覧のみで起動しています');
  const local = localRequest(headers);
  if (!local.ok) refuse(403, local.reason);
  const origin = headers.get('origin');
  if (origin !== 'http://' + local.host) refuse(403, '送信元が管理画面ではありません');
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') refuse(403, '別のサイトからの要求は受け付けません');
  if (!/^application\/json\b/.test(headers.get('content-type') ?? '')) refuse(415, '形式が違います');
  const sent = headers.get('x-backlog-token') ?? '';
  if (!token || sent.length !== token.length || !timingEqual(sent, token)) refuse(403, '画面を開き直してください（合言葉が一致しません）');
}
function timingEqual(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const TIERS = ['高', '中', '低', '判断待ち'];
const line = (value, label, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\r\n\[\]]/.test(value)) refuse(400, label + ' は 1 行・' + max + ' 字以内で、角括弧を使わずに書いてください');
  return value.trim();
};

/** ブラウザから届いた入力を、決めた形だけに絞る。知らない項目は拒む。 */
export function parseChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) refuse(400, '入力が読めません');
  const allowed = new Set(['op', 'id', 'reason', 'wait', 'resume', 'tier', 'due', 'when', 'version', 'requestId', 'confirm']);
  const unknown = Object.keys(body).filter(k => !allowed.has(k));
  if (unknown.length) refuse(400, '受け付けない項目があります ' + unknown.join(', '));
  const { op, id } = body;
  if (!DIRECT_OPS.includes(op)) refuse(400, 'この操作は画面から保存できません');
  if (typeof id !== 'string' || !/^DN-\d{4}$/.test(id)) refuse(400, 'ID は DN-#### です');
  if (typeof body.version !== 'string' || !/^[0-9a-f]{16}$/.test(body.version)) refuse(400, '画面の版がありません');
  const args = {};
  const only = (...keys) => {
    const extra = ['reason', 'wait', 'resume', 'tier', 'due', 'when'].filter(k => body[k] != null && body[k] !== '' && !keys.includes(k));
    if (extra.length) refuse(400, 'この操作では使わない項目があります ' + extra.join(', '));
  };
  if (op === 'claim') only();
  if (['release', 'resume', 'observe'].includes(op)) { only('reason'); args.reason = line(body.reason, '理由', 300); }
  if (op === 'wait') {
    only('reason', 'wait', 'resume');
    if (!WAIT_KINDS.includes(body.wait)) refuse(400, '待ちの理由は ' + WAIT_KINDS.join('・'));
    args.wait = body.wait;
    args.resume = line(body.resume, '再開条件', 200);
    if (!/確認\s*\d{4}-\d{2}-\d{2}/.test(args.resume)) refuse(400, '再開条件に「確認 YYYY-MM-DD」を入れてください');
    args.reason = line(body.reason, '理由', 300);
  }
  if (op === 'update') {
    only('reason', 'tier', 'due', 'when');
    args.reason = line(body.reason, '理由', 300);
    if (body.tier) { if (!TIERS.includes(body.tier)) refuse(400, '優先度は ' + TIERS.join('・')); args.tier = body.tier; }
    if (body.due) { if (body.due !== 'none' && !/^\d{4}-\d{2}-\d{2}$/.test(body.due)) refuse(400, '期日は YYYY-MM-DD か none'); args.due = body.due; }
    if (body.when) { if (typeof body.when !== 'string' || !parseWhen(body.when)) refuse(400, '時期は YYYY-MM か YYYY-MM..YYYY-MM'); args.when = body.when; }
    if (!args.tier && !args.due && !args.when) refuse(400, '優先度・期日・時期のどれかを指定してください');
  }
  const requestId = body.requestId;
  if (body.confirm && (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/.test(requestId))) refuse(400, '送信の番号がありません');
  return { op, id, args, version: body.version, confirm: body.confirm === true, requestId };
}

/**
 * 変更案の確認（confirm なし）と保存（confirm あり）。seen は処理済みの送信の番号（プロセスの間だけ持つ）。
 * @param {{root:string, common:string, paths:Record<string,string>, validate:()=>void, today:string, branch?:string, commitSha?:string, seen:Set<string>}} env
 */
export function applyChange(env, change) {
  const { op, id, args, version, confirm, requestId } = change;
  const current = ledgerVersion(readLedger(env.paths));
  if (current !== version) refuse(409, '台帳が画面を開いたあとに変わっています。読み込み直してから、もう一度確かめてください');
  if (confirm && env.seen.has(requestId)) refuse(409, 'この送信は処理済みです。読み込み直して結果を確かめてください');
  if (confirm) env.seen.add(requestId);
  try {
    const result = transact({ root: env.root, common: env.common, paths: env.paths, validate: env.validate }, op, id, {
      ...args, owner: ADMIN_OWNER, session: ADMIN_SESSION, today: env.today, commit: confirm, diff: true,
      branch: env.branch, commitSha: env.commitSha ?? null,
    });
    return { saved: confirm, op, id, files: result.files, changes: result.changes, event: result.event ?? null,
      version: confirm ? ledgerVersion(readLedger(env.paths)) : version };
  } catch (error) {
    if (confirm) env.seen.delete(requestId);
    if (error instanceof WriteRefused) throw error;
    if (error.code === 'EEXIST') refuse(409, 'ほかの更新が進行中です。少し待って読み込み直してください');
    refuse(422, error.message);
  }
}
