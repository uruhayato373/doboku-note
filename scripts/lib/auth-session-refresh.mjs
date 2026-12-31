/**
 * auth-session-refresh.mjs の判定と認証メタデータの共通処理。ブラウザ・資格情報の値には触れない。
 *
 * 仕組みは stats47 の `scripts/measurement/refresh-session.mjs` を doboku-note の認証基盤
 * （OS 標準 auth root・account assert）へ移したもの。ログイン画面の
 * セレクタは stats47 の実測値をそのまま使う。
 */
import { chmodSync, copyFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { ensureAuthDirectories, loadAuthRegistry, resolveMetadataPath, resolveStatePath } from './playwright-auth-profile.mjs';
import { REPO_ROOT } from './repository-paths.mjs';
import { writeJson } from './json-io.mjs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * OS の資格情報ストア（Mac キーチェーン / Windows 資格情報マネージャー）で自動ログインできるサービス。
 * - shared: stats47 と共用する口座。stats47 が毎日保存する state を先に取り込み、doboku-note からの
 *   ログインは state が切れているときだけにする（同じ口座へ両方から毎日ログインしない）。キーチェーンも
 *   stats47 の項目を代わりに使ってよい。
 * - sharedCredential: state は共用しないが、口座は stats47 と同じなので、キーチェーンは stats47 の項目を代わりに使ってよい
 *   （いま使うサービスは無い。2026-12-20 に撤退した afb が使っていた）。
 * - どちらでもないサービスは doboku-note 専用の項目だけを使う（別口座の資格情報で入らない）。
 */
export const AUTO_LOGIN = Object.freeze({
  a8: {
    shared: true,
    // 2026-12-08 にログイン方法が変わり、トップの ID 欄は無くなった。auth.a8.net の画面でメールアドレスとパスワードを入れる
    // （2026-12-31 に公開のログイン画面で確認。stats47 の LOGIN.a8 と同じ）。信頼した端末でなければ確認コードを求められ、そこは人が通す
    loginUrl: 'https://media-console.a8.net/login',
    user: '#kc-form-login input[name=username]',
    password: '#kc-form-login input[name=password]',
    submit: '#kc-login',
    challengeSelector: 'input[autocomplete="one-time-code"], input[name=otp], #otp',
    // 切り替え前の ID（メディア ID など）は必ず失敗するので送らない
    acceptsUser: (user) => user.includes('@'),
    // /sso-migration（切り替えの案内）と /sso/callback（戻りの途中）は、入れた状態ではない
    loggedIn: (url) => /^https:\/\/media-console\.a8\.net\//.test(url) && !/re-authentication|\/login|\/sso/i.test(url),
  },
  moshimo: {
    shared: true,
    get loginUrl() { return loadAuthRegistry({ cwd: REPO_ROOT }).services.moshimo.loginUrl; },
    user: '#login-form input[name=account]',
    password: '#login-form input[name=password]',
    submit: '#login-form input[name=login]',
    loggedIn: (url) => /af\.moshimo\.com\/af\//.test(url) && !/\/login|signin/i.test(url),
  },
  kdp: {
    shared: false,
    get loginUrl() { return loadAuthRegistry({ cwd: REPO_ROOT }).services.kdp.loginUrl; },
    user: 'input[name=email]',
    next: 'input#continue',
    password: 'input[name=password]',
    remember: 'input[name=rememberMe]',
    submit: 'input#signInSubmit',
    // Amazon は headless を bot とみなして CAPTCHA を出しやすい（stats47 実測）
    headed: true,
    loggedIn: (url) => /kdp(reports)?\.amazon\.co\.jp\//.test(url) && !/\/ap\/(signin|mfa|cvf)/.test(url),
    challengeUrl: /\/ap\/(mfa|cvf)|\/errors\/validateCaptcha/,
  },
  // note・ココナラは doboku-note 専用口座。セレクタは 2026-09-28 にログイン画面の DOM で確認した。
  // ログイン成否の最終判定は statusAuthService（口座名の本文一致 assert）が行う。
  // note は 2026-11 までに入力欄の name を外し、readonly の欄をクリックで書ける形にした（2026-11-24 に DOM で確認）。
  // 欄を見つけられず何も入れずに送信して失敗していたので、ラベルに結んだ 2 つの欄を順番で指す。
  note: {
    shared: false,
    loginUrl: 'https://note.com/login',
    user: ':nth-match(input[aria-labelledby], 1)',
    password: ':nth-match(input[aria-labelledby], 2)',
    submit: 'button[type=submit]',
    loggedIn: (url) => /^https:\/\/(editor\.)?note\.com\//.test(url) && !/\/login|\/signup/.test(url),
  },
  // ログイン画面は不可視の reCAPTCHA（v3・size=invisible）を常に埋め込む。2026-10-01 の headless での送信は
  // ログイン画面へ戻された（拒否の文言は未記録）ため、KDP と同じく画面ありで送る。
  coconala: {
    shared: false,
    loginUrl: 'https://coconala.com/login',
    user: '#UserLoginEmail',
    password: '#UserLoginPassword',
    remember: '#loginEmailSave',
    submit: 'form[action*="/login"] button[type=submit]',
    headed: true,
    loggedIn: (url) => /^https:\/\/coconala\.com\//.test(url) && !/\/login|\/signup/.test(url),
  },
});

export const KEYCHAIN_PREFIX = 'doboku-note-auth-';
export const SHARED_KEYCHAIN_PREFIX = 'stats47-measurement-';

/** 探す資格情報の項目名（優先順）。Mac・Windows とも同じ名前。 */
export function keychainServiceNames(service) {
  const spec = AUTO_LOGIN[service];
  if (!spec) return [];
  return spec.shared || spec.sharedCredential ? [`${KEYCHAIN_PREFIX}${service}`, `${SHARED_KEYCHAIN_PREFIX}${service}`] : [`${KEYCHAIN_PREFIX}${service}`];
}

/** stats47 と共用する state の置き場（stats47 側の `.local/playwright-*-state.json` の symlink 先）。 */
export function sharedStatePath(service, env = process.env, home = homedir()) {
  if (!AUTO_LOGIN[service]?.shared) return null;
  const dir = env.DOBOKU_SHARED_ASP_SESSIONS || join(home, '.local', 'share', 'asp-sessions');
  return join(dir, `${service}-state.json`);
}

// 後方互換: テストと既存の呼び出し元のため credential-store から再輸出する。
export { parseKeychainAccount } from './credential-store.mjs';

const CHALLENGE_TEXT = /認証コード|ワンタイム|確認コード|私はロボットではありません|画像認証|2段階認証|文字を入力してください/;

/**
 * ログイン送信後の画面に人の確認（CAPTCHA・2FA）が出ているか（純関数）。frames はページの iframe（src・見えるか）。
 * 不可視の reCAPTCHA（size=invisible の anchor。v3 の印）はログイン画面に常にあるので数えない
 * （2026-10-01 ココナラ: 送信が拒まれてログイン画面へ戻っただけで human_required と判定し、原因を隠した）。
 * 数えるのは、見えている reCAPTCHA のチェックボックス・画像の問題（bframe）・hCaptcha・Turnstile と、確認コード等の文言。
 */
export function detectChallenge({ frames = [], text = '' } = {}) {
  const challengeFrame = frames.some(({ src = '', visible }) => visible && (
    (/recaptcha/.test(src) && (/\/bframe/.test(src) || (/\/anchor/.test(src) && !/[?&]size=invisible/.test(src))))
    || /hcaptcha\.com|challenges\.cloudflare\.com|turnstile/.test(src)
  ));
  return challengeFrame || CHALLENGE_TEXT.test(text);
}

/**
 * 送信後の画面に人の確認が出ているか。確認コードの欄が分かっているサービス（A8）は、パスワード欄が残る画面の文言では判定しない
 * （A8 のログイン画面は「確認コードの入力を省略できます」を常に出すので、ID/PW の誤りを確認コード待ちと取り違える）。
 */
export function needsHuman(service, { frames = [], text = '', hasPassword = false, hasCodeField = false } = {}) {
  if (hasCodeField) return true;
  const ignoreText = hasPassword && !!AUTO_LOGIN[service]?.challengeSelector;
  return detectChallenge({ frames, text: ignoreText ? '' : text });
}

/** 保存してある ID が、いまのログイン画面で使える形か（使えなければ送らない理由を返す） */
export function rejectedUserReason(service, user) {
  const accepts = AUTO_LOGIN[service]?.acceptsUser;
  if (!accepts || accepts(String(user ?? ''))) return null;
  return `保存してある ID がメールアドレスではない。${service} の新しいログイン方法のメールアドレスとパスワードに更新する（ID/PW は送っていない）`;
}

/** ログイン画面に出た文言を記録用に整える（メールアドレスは伏せる・200 字まで）。 */
export function maskLoginText(text) {
  return String(text ?? '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<メール>').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** ログイン送信後の画面を ok / human_required / login_failed に分ける。 */
export function classifyLoginOutcome(service, { url, hasPassword, hasChallenge }) {
  const spec = AUTO_LOGIN[service];
  if (spec.loggedIn(url ?? '') && !hasPassword) return 'ok';
  if (hasChallenge || spec.challengeUrl?.test(url ?? '')) return 'human_required';
  return 'login_failed';
}

/**
 * 共用 state を取り込むか。共用側が新しいときだけ上書きする（doboku-note 側で後から取った state を
 * 古い共用 state で潰さない）。cookie が 1 件も無い共用 state は取り込まない。
 */
export function decideSharedImport({ sharedMtimeMs, localMtimeMs, sharedCookieCount }) {
  if (!Number.isFinite(sharedMtimeMs)) return { import: false, reason: 'shared-missing' };
  if (!(sharedCookieCount > 0)) return { import: false, reason: 'shared-empty' };
  if (Number.isFinite(localMtimeMs) && localMtimeMs >= sharedMtimeMs) return { import: false, reason: 'local-newer' };
  return { import: true, reason: 'shared-newer' };
}

/**
 * ログイン画面に ID/PW を入れて送信する（1 画面と、メール → 次へ → パスワードの 2 段階の両方）。
 * 呼び出し側は 1 回だけ呼ぶ（失敗しても繰り返さない）。cred をログへ出さない。
 */
export async function submitLoginForm(page, spec, cred) {
  const allowed = spec === AUTO_LOGIN.a8 ? ['https://auth.a8.net']
    : spec === AUTO_LOGIN.kdp ? ['https://www.amazon.co.jp', 'https://kdp.amazon.co.jp', 'https://kdpreports.amazon.co.jp']
    : [new URL(spec.loginUrl).origin];
  const check = () => {
    const url = new URL(page.url());
    if (!allowed.includes(url.origin) || spec.challengeUrl?.test(url.href)) throw new Error('本人確認または想定外の入力先のため停止');
  };
  check();
  const visible = (sel) => page.locator(sel).first().isVisible().catch(() => false);
  // readonly で描いて、クリックで外す欄がある（note）。fill は書ける状態を待って止まるので先にクリックする。
  if (await visible(spec.user)) {
    await page.locator(spec.user).first().click();
    check();
    await page.locator(spec.user).first().fill(cred.user);
    if (spec.next && await visible(spec.next)) {
      await page.locator(spec.next).first().click();
      await page.waitForSelector(spec.password, { state: 'visible', timeout: 30000 }).catch(() => {});
    }
  }
  if (!(await visible(spec.password))) return;
  await page.locator(spec.password).first().click();
  check();
  await page.locator(spec.password).first().fill(cred.password);
  if (spec.remember && await visible(spec.remember)) await page.locator(spec.remember).first().check().catch(() => {});
  check();
  await page.locator(spec.submit).first().click();
  await page.waitForLoadState('domcontentloaded', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
}

export const AUTH_RETRY_MS = 7 * 86_400_000;

/** 未知の印は安全側で停止。画面側の error だけ 7 日後に再試行する。 */
export function failMarkDecision({ markText, markMtimeMs, nowMs = Date.now() }) {
  if (markText == null) return { retry: true, reason: 'no-mark' };
  const reason = String(markText).trim().split(/\s+/)[1] ?? 'unknown';
  return { retry: reason === 'error' && Number.isFinite(markMtimeMs) && nowMs - markMtimeMs >= AUTH_RETRY_MS, reason };
}

export function failMarkPath(service, options = {}) {
  return join(dirname(resolveMetadataPath(service, options)), `${service}.autologin-failed`);
}
export function clearAuthFailure(service, options = {}) {
  const path = failMarkPath(service, options);
  rmSync(path, { force: true });
  rmSync(`${path}.png`, { force: true });
  rmSync(undeterminedCountPath(service, options), { force: true });
}

/** 判定できなかった失敗（画面の読み違い・一時的なエラー）を続けて何回まで許すか。stats47 の UNDETERMINED_LIMIT と同じ */
export const UNDETERMINED_LIMIT = 2;
export function undeterminedCountPath(service, options = {}) {
  return join(dirname(resolveMetadataPath(service, options)), `${service}.undetermined-count`);
}

/**
 * 自動ログインが通らなかったとき、失敗印を書くか。2FA・CAPTCHA（human_required）と ID/PW 不通（login_failed）は 1 回で印を書く
 * （アカウントロックと別口座の混入を避ける）。それ以外（error など判定できないもの）は続けて UNDETERMINED_LIMIT 回目で印を書く。
 */
export function decideFailureMark(status, previousCount = 0) {
  if (status === 'human_required' || status === 'login_failed') return { mark: true, count: 0 };
  const count = previousCount + 1;
  return { mark: count >= UNDETERMINED_LIMIT, count };
}
export function lastStatusPath(service, options = {}) {
  return join(dirname(resolveMetadataPath(service, options)), `${service}.last-status.json`);
}
export function recordAuthStatus(service, result, options = {}) {
  const path = lastStatusPath(service, options);
  writeJson(dirname(path), `${service}.last-status.json`, {
    status: result.status, checkedAt: new Date().toISOString(), reason: result.reason ?? null,
  });
  chmodSync(path, 0o600);
  if (result.status === 'authenticated') clearAuthFailure(service, options);
  return { ok: result.status === 'authenticated', service, ...result };
}
export function authMtimeMs(path) {
  try { return statSync(path).mtimeMs; } catch { return NaN; }
}
/** stats47 の新しい state だけ取り込む。dryRun はファイルを書かない。 */
export function importSharedState(service, options = {}, { dryRun = false } = {}) {
  const shared = sharedStatePath(service, options.env, options.homeDir);
  const local = resolveStatePath(service, options);
  if (!shared || !local) return { import: false, reason: 'not-shared' };
  let sharedCookieCount = 0;
  try { sharedCookieCount = JSON.parse(readFileSync(shared, 'utf8')).cookies?.length ?? 0; } catch { /* 無い・壊れている */ }
  const decision = decideSharedImport({ sharedMtimeMs: authMtimeMs(shared), localMtimeMs: authMtimeMs(local), sharedCookieCount });
  if (decision.import && !dryRun) {
    ensureAuthDirectories(service, options);
    copyFileSync(shared, local);
    try { chmodSync(local, 0o600); } catch { /* best-effort */ }
  }
  return decision;
}
