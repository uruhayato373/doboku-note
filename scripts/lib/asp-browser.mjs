/**
 * asp-browser.mjs — ASP（A8 / もしも）共通のブラウザ操作層（afb は 2026-12-20 に撤退・DN-1511。afb 向けに書いた分岐は汎用のまま残す）
 * ---------------------------------------------------------------------------
 * 汎用部（persistent context / download 捕捉 / debug dump / 一意セレクタ）は
 * `google-console-browser.mjs` が cfg 駆動の汎用関数として実装済みなので **import して再利用**する
 * （`a8-report-browser.mjs` で実証済み・コピーしない）。
 *
 * ここに足すのは ASP 共通の 3 点だけ:
 *   - loadAspConfig / aspBrowserCfg : 設定の読み出しと browser ブロックの正規化
 *   - openAsp                       : 起動 → セッション復元 → ログイン待ち（人間）→ 保存
 *   - ensureTargetSite              : **サイト帰属の確定。失敗は例外**（asp-site-guard に判定を委譲）
 */
import { readFileSync, existsSync } from "node:fs";
import { WEEKLY_COLLECT_ENV } from "./playwright-auth-profile.mjs";
import { datasetPath } from "./datasets.mjs";

import {
  launchContext,
  profileDir,
  authStatePath,
  debugRoot,
  downloadTo,
  dumpFailure,
  findUniqueByLabels,
  makeRunId,
  sha256File,
  maskSecrets,
  startStatusTicker,
} from "./google-console-browser.mjs";
import { assertSiteOrThrow, extractSiteId, SiteAttributionError } from "./asp-site-guard.mjs";
import { withSharedConnection } from "./asp-config.mjs";
import { canLeaveLoginPage, hostsOf } from "./login-wait.mjs";

export {
  launchContext,
  profileDir,
  debugRoot,
  downloadTo,
  dumpFailure,
  findUniqueByLabels,
  makeRunId,
  sha256File,
  maskSecrets,
  startStatusTicker,
  SiteAttributionError,
};

export const ASP_CONFIG_PATH = datasetPath("config.affiliate-asp");

export function loadAspConfig() {
  const cfg = JSON.parse(readFileSync(ASP_CONFIG_PATH, "utf-8"));
  if (!cfg?.asps) throw new Error(`${ASP_CONFIG_PATH}: asps がありません`);
  // A8 の URL・口座・ブラウザの共通部分は a8-report-automation.json が正本（scripts/lib/asp-config.mjs が合成する）
  return withSharedConnection(cfg);
}

/** ASP 設定を取り出す。未知の名前は落とす（typo を黙って通さない）。 */
export function getAsp(cfg, name) {
  const a = cfg.asps[name];
  if (!a) throw new Error(`未知の ASP: ${name}（${Object.keys(cfg.asps).join(" / ")}）`);
  return a;
}

/**
 * google-console-browser の汎用関数は `cfg.browser.*` を見るので、その形に合わせた
 * 薄いアダプタを返す（各 ASP の browser ブロックをそのまま使えるようにする）。
 */
export function aspBrowserCfg(asp) {
  return { browser: asp.browser };
}

const statePath = (asp) => {
  const path = authStatePath(aspBrowserCfg(asp));
  if (!path) throw new Error(`${asp.label}: stateFileName が auth registry にありません`);
  return path;
};

async function restoreSession(ctx, asp) {
  const p = statePath(asp);
  if (!existsSync(p)) return { ok: false, reason: "state-missing" };
  try {
    const st = JSON.parse(readFileSync(p, "utf-8"));
    if (Array.isArray(st.cookies) && st.cookies.length > 0) {
      await ctx.addCookies(st.cookies);
      return { ok: true, cookies: st.cookies.length };
    }
    return { ok: false, reason: "no-cookies" };
  } catch (e) {
    return { ok: false, reason: `parse-error: ${String(e.message).slice(0, 80)}` };
  }
}

const onLoginPage = (page, asp) => new RegExp(asp.reAuthPattern, "i").test(page.url());

/** 口座 ID が描画される（かログイン画面へ移される）まで待つ。A8 は開いたあとで中身を描画し、ログイン画面へも遅れて移る。 */
async function waitForAccountId(page, asp) {
  await page
    .waitForFunction(
      ({ id, reAuth }) => new RegExp(reAuth, "i").test(location.href) || new RegExp(id).test(document.body?.innerText ?? ""),
      { id: asp.accountIdPattern, reAuth: asp.reAuthPattern },
      { timeout: asp.browser.timeoutMs, polling: 500 },
    )
    .catch(() => {});
}

/** ページを開き、判定できる状態になるまで待つ */
async function openAndSettle(page, asp, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: asp.browser.timeoutMs }).catch(() => {});
  if (asp.siteSeparation === "none") await waitForAccountId(page, asp);
  else await page.waitForTimeout(3000);
}

/**
 * ログイン済みか。口座 ID を画面に出す ASP（A8）は、それが見えるまでログイン済みと見なさない。
 * URL だけで決めると、外部のログインページや、ログイン画面へ移される直前の画面を通してしまう（2026-12-31）。
 */
export async function isAspLoggedIn(page, asp) {
  if (onLoginPage(page, asp)) return false;
  return asp.siteSeparation !== "none" || extractSiteId(await visibleText(page, 400000), asp.accountIdPattern) !== null;
}

/**
 * 人のログインを待つ。ログイン後に別ページへ着くと、その場で待っても判定が通らないので判定ページへ移す。
 * 動かすのは ASP のホストに落ち着いたときだけ（一定時間ごとに戻すと、入力中の画面を奪う）。
 */
export async function waitForAspLogin(page, asp, { ready, readyUrl, label }) {
  const stop = startStatusTicker(`${label} ログイン待ち`, 60000);
  const deadline = Date.now() + (asp.browser.loginMaxWaitMs || 600000);
  const loginPattern = new RegExp(asp.reAuthPattern, "i");
  const settledHosts = hostsOf(readyUrl);
  let previousUrl = null;
  try {
    while (Date.now() < deadline) {
      if (await ready(page).catch(() => false)) return;
      await page.waitForTimeout(3000);
      const url = page.url();
      const hasPasswordField = (await page.locator("input[type=password]").count().catch(() => 1)) > 0;
      if (canLeaveLoginPage({ url, previousUrl, hasPasswordField, settledHosts, loginPattern })) {
        console.log(`  [${label}] ログイン後の画面を検知 → 判定ページで再確認`);
        await openAndSettle(page, asp, readyUrl);
      }
      previousUrl = url;
    }
  } finally {
    stop();
  }
}

/**
 * ASP を開き、ログイン済みの page を返す。ログインは人間（自動入力しない）。
 *
 * `asp.browser.sessionPersistsAcrossProcesses === false`（afb）の場合、保存した storageState は
 * 別プロセスで復元できないため **毎回ログインを待つ前提**になる。呼び出し側は
 * 「ログイン → 目的の作業完了」を 1 プロセスで終わらせること。
 *
 * @param {object} opts
 * @param {(page)=>Promise<boolean>} opts.isReady  管理画面に到達したかの判定。
 *   **可視テキストの部分一致で判定しない**こと（読み込み途中のページを通してしまい、
 *   以降の処理が全部空振りする事故が実際に起きた）。固有 DOM の実在で判定する。
 */
export async function openAsp(asp, { isReady, label = "ASP" } = {}) {
  const bcfg = aspBrowserCfg(asp);
  const ctx = await launchContext(bcfg, { headless: asp.browser.headless });
  const session = await restoreSession(ctx, asp);
  const page = ctx.pages()[0] ?? (await ctx.newPage());

  // ready 判定に使うページ。ASP によっては判定用 DOM がホームに無い（afb のサイト切替ウィジェットは
  // 一覧ページにしか出ず、ホームで判定するとログイン済みでも永久に検知できない）。
  const readyUrl = asp.baseUrl + (asp.readyPath ?? asp.homePath);
  const openReadyPage = () => openAndSettle(page, asp, readyUrl);
  await openReadyPage();

  const ready = isReady ?? ((p) => isAspLoggedIn(p, asp));
  if (!(await ready(page).catch(() => false))) {
    // 資格情報（手元は資格情報ストア、CI は Secrets）があれば、同じプロセスの中で 1 回だけログインする。
    // afb は state を別プロセスへ持ち出せないので、これが唯一の自動ログイン経路（DN-0484）。
    const { managedByStats, refreshShared } = await import("./shared-asp-login.mjs");
    const service = asp.browser.authService;
    const shared = managedByStats(service);
    if (shared) {
      // 定期収集は冒頭の auth 段で確認済み。同じ回にパスワードを再送しない。
      const { credentialsBlocked } = await import("./credential-store.mjs");
      if (!credentialsBlocked() && !process.env.CI && !process.env.GITHUB_ACTIONS && process.env[WEEKLY_COLLECT_ENV] !== "1") {
        const status = refreshShared(service, {});
        if (status === "ok") {
          await restoreSession(ctx, asp);
          await openReadyPage();
          if (await ready(page).catch(() => false)) return { ctx, page, session };
        }
      }
      await ctx.close();
      throw new Error(asp.label + ": 共用ログイン切れ。npm run auth:login -- --service " + service);
    }
    const auto = await loginInPage(page, service);
    if (auto.tried) {
      await openReadyPage();
      if (await ready(page).catch(() => false)) {
        console.log(`  [${label}] 資格情報でログインした`);
        await ctx.storageState({ path: statePath(asp) }).catch(() => {});
        return { ctx, page, session };
      }
    }
    // CI では人を待たない（15 分止まらず、理由を付けて即座に失敗する）
    if (process.env.GITHUB_ACTIONS === "true") {
      await ctx.close();
      throw new Error(`${asp.label}: CI で未ログイン（${auto.tried ? "資格情報で入れなかった" : auto.reason}）`);
    }
    if (!auto.tried) console.log(`  [${label}] 自動ログインしない: ${auto.reason}`);
    console.log(`\n■ ブラウザで ${asp.label} にログインしてください（自動入力しません）\n`);
    await waitForAspLogin(page, asp, { ready, readyUrl, label });
    if (!(await ready(page).catch(() => false))) {
      await ctx.close();
      throw new Error(`${asp.label}: ログインを検知できずタイムアウト`);
    }
    await ctx.storageState({ path: statePath(asp) }).catch(() => {});
  }
  return { ctx, page, session };
}

/**
 * 資格情報で 1 回だけログインする（AUTO_LOGIN にセレクタがあり、資格情報が読めるときだけ）。
 * 2FA・CAPTCHA は突破しない（送信後に判定ページへ戻れなければ呼び出し側が失敗にする）。
 * @returns {Promise<{ tried: boolean, reason?: string }>}
 */
async function loginInPage(page, service) {
  const { AUTO_LOGIN, keychainServiceNames, rejectedUserReason, submitLoginForm } = await import("./auth-session-refresh.mjs");
  const { credentialsBlocked, readFirstCredential } = await import("./credential-store.mjs");
  const spec = AUTO_LOGIN[service];
  if (!spec) return { tried: false, reason: "自動ログイン非対応" };
  if (credentialsBlocked()) return { tried: false, reason: "DOBOKU_BLOCK_CREDENTIALS=1 のため資格情報でログインしない" };
  // stats47 と同じ口座の ASP は stats47 の項目も読む（auth-session-refresh と同じ優先順。2026-10-30 まで doboku-note の項目だけを見ていた）
  const cred = readFirstCredential(keychainServiceNames(service));
  if (!cred) return { tried: false, reason: `資格情報が無い（${keychainServiceNames(service).join(" / ")}）` };
  const rejected = rejectedUserReason(service, cred.user);
  if (rejected) return { tried: false, reason: rejected };
  if (!spec.loggedIn(page.url())) {
    // ログイン画面にいなければログイン URL へ（afb は /pa/ → requiredlogin に転送される）
    if (!(await page.locator(spec.password).first().isVisible().catch(() => false))) {
      await page.goto(spec.loginUrl, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(2000);
    }
  }
  await submitLoginForm(page, spec, cred);
  return { tried: true };
}

/** 画面の可視テキスト（判定材料）。長すぎると比較が重いので先頭のみ。 */
export async function visibleText(page, limit = 8000) {
  return (await page.locator("body").innerText().catch(() => "")).replace(/ /g, " ").slice(0, limit);
}

/**
 * Chosen.js のサイト切替を実 UI で行う（afb）。
 *
 * 注意点（実機で踏んだもの）:
 *   - `locator("#a, .b").first()` は **セレクタ順ではなく DOM 順**で選ぶ。
 *     ページには表示件数などの Chosen も居るので、**ID 指定を必ず先に単独で試す**。
 *     これを怠って別ウィジェットを開き、切替が黙って失敗した。
 *   - 切替は非同期でページを差し替えるので、SID が変わるまで待って**確認してから戻る**。
 *   - 1 回で決まらないことがあるため 2 回まで再試行する（それでも駄目なら呼び出し側の assert が落とす）。
 */
async function switchChosenSite(page, asp, targetName, expectedSiteId, attempts = 2) {
  const candidates = String(asp.chosenContainer || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (let i = 0; i < attempts; i++) {
    const cur = extractSiteId(await visibleText(page), asp.siteIdPattern);
    if (cur === String(expectedSiteId)) return true;

    let opened = false;
    for (const sel of candidates) {
      const cont = page.locator(sel).first();
      if (!(await cont.count().catch(() => 0))) continue;
      await cont.click().catch(() => {});
      await page.waitForTimeout(1200);
      // ドロップダウンに目的の項目が出たら「正しいウィジェットを開けた」と判断する
      const opt = page.locator(asp.chosenOption, { hasText: targetName }).first();
      if (await opt.count().catch(() => 0)) {
        await opt.click().catch(() => {});
        opened = true;
        // Chosen の項目を押してもラベルが変わるだけで送信されない（native select に onchange が無い。2026-08-03・
        // 2026-10-30 実測）。元の select を目的のサイトに合わせ、フォームを送信して初めて本文の SID が変わる。
        if (asp.siteSelectName) {
          await page
            .evaluate(
              ({ name, label }) => {
                const s = document.querySelector(`select[name="${name}"]`);
                const o = s && [...s.options].find((x) => x.textContent.includes(label));
                if (!o || !s.form) return false;
                s.value = o.value;
                s.form.submit();
                return true;
              },
              { name: asp.siteSelectName, label: targetName },
            )
            .catch(() => false);
        }
        break;
      }
      // 別ウィジェットを開いてしまったので閉じて次の候補へ
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(300);
    }
    if (!opened) continue;

    // SID が変わるまで待つ。**切替はページ再読込を伴うので、回線が遅いと十数秒では全く足りない**
    //   （1 ページ 1〜1.5 分かかる回線で 12 秒待ちにしていて切替失敗を繰り返した）。
    //   固定ループではなく waitForFunction で「SID が期待値になる」ことを直接待つ。
    const waitMs = asp.browser.siteSwitchWaitMs ?? 90000;
    const ok = await page
      .waitForFunction(
        ({ pattern, expected }) => {
          const t = document.body ? document.body.innerText : "";
          const m = t.match(new RegExp(pattern));
          return m ? (m[1] ?? m[0]) === expected : false;
        },
        { pattern: asp.siteIdPattern, expected: String(expectedSiteId) },
        { timeout: waitMs, polling: 1000 },
      )
      .then(() => true)
      .catch(() => false);
    if (ok) return true;
  }
  return false;
}

/**
 * **サイト帰属を確定する。失敗は例外**（asp-site-guard に判定を委譲）。
 *
 * siteSeparation ごとに「切り替え方」だけが違い、「確認して落とす」部分は共通。
 *   none          … 切替なし（A8）。口座 ID と禁止文字列で判定
 *   url-param     … URL に site パラメータ（もしも）
 *   chosen-widget … Chosen の実 UI クリック（afb）。URL も JS の change も効かない
 *
 * 失敗したときは画面を debugDir に残す（描画の遅れ・ログイン切れ・画面の改修を後から見分けるため）。
 *
 * @throws {SiteAttributionError} 想定サイトを確定できないとき
 * @throws {Error} 開いたあとでログイン画面へ移されたとき
 */
export async function ensureTargetSite(page, asp, rootCfg, opts = {}) {
  try {
    return await confirmTargetSite(page, asp, rootCfg, opts);
  } catch (e) {
    await dumpFailure(page, aspBrowserCfg(asp), `site-${makeRunId()}`, { step: "ensure-target-site", message: e.message }).catch(() => {});
    throw e;
  }
}

async function confirmTargetSite(page, asp, rootCfg, { navigateTo = null } = {}) {
  const targetName = rootCfg.targetSiteName;
  const forbidden = rootCfg.forbiddenSiteText || [];
  const expectedSiteId = asp.sites ? asp.sites[targetName] : null;

  if (asp.siteSeparation === "url-param" && navigateTo) {
    const u = new URL(navigateTo, asp.baseUrl);
    u.searchParams.set(asp.siteParam, expectedSiteId);
    await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: asp.browser.timeoutMs }).catch(() => {});
    await page.waitForTimeout(2500);
  } else if (navigateTo) {
    await page
      .goto(new URL(navigateTo, asp.baseUrl).href, { waitUntil: "domcontentloaded", timeout: asp.browser.timeoutMs })
      .catch(() => {});
    await page.waitForTimeout(2500);
  }

  if (asp.siteSeparation === "chosen-widget") {
    await switchChosenSite(page, asp, targetName, expectedSiteId);
  }

  if (asp.siteSeparation === "none") await waitForAccountId(page, asp);
  if (onLoginPage(page, asp)) {
    throw new Error(`${asp.label}: ログインが必要（ログイン画面へ移された）。npm run auth:refresh -- --service ${asp.browser.authService} で入り直す`);
  }

  const text = await visibleText(page, asp.siteSeparation === "none" ? 400000 : undefined);
  const actualSiteId =
    asp.siteSeparation === "url-param"
      ? new URL(page.url()).searchParams.get(asp.siteParam)
      : asp.siteIdPattern
        ? extractSiteId(text, asp.siteIdPattern)
        : asp.accountIdPattern
          ? extractSiteId(text, asp.accountIdPattern)
          : null;

  // A8 は「サイト」ではなく口座 ID を assert する（サイト切替が存在しないため）
  const expected = asp.siteSeparation === "none" ? asp.accountId : expectedSiteId;

  return assertSiteOrThrow({
    actualSiteId,
    expectedSiteId: expected,
    visibleText: text,
    // A8 のヘッダーは常に stats47 名を出すので、口座 assert では禁止文字列を使わない
    forbiddenText: asp.siteSeparation === "none" ? [] : forbidden,
    expectedSiteName: expected ? null : targetName,
  });
}
