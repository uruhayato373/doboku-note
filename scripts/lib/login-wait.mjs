/**
 * login-wait.mjs — 人がログインしている間、画面を動かしてよいかの判定（auth:login と ASP のログイン待ちで共用）
 * ---------------------------------------------------------------------------
 * 「ログイン URL の形に当たらない＝ログイン済み」と見なして確認ページへ移すと、外部のログインページ
 * （A8 は /login → /sso/login → 別ホスト）の入力中に画面を奪う（2026-12-31・DN-1169）。
 * ログインを終えて着くホストに落ち着いたときだけ、確認ページへ移してよい。
 */

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
};

/** URL の一覧 → ホストの一覧（重複と読めない URL を除く） */
export const hostsOf = (...urls) => [...new Set(urls.map(hostOf).filter(Boolean))];

/**
 * @param {object} p
 * @param {string} p.url 今の URL
 * @param {string|null} p.previousUrl 前回見たときの URL（転送の途中を避けるため、続けて同じ URL のときだけ動かす）
 * @param {boolean} [p.hasPasswordField] パスワード欄が出ているか
 * @param {string[]} p.settledHosts ログインを終えたあとに着くホスト
 * @param {RegExp} p.loginPattern ログイン画面の URL の形
 */
export function canLeaveLoginPage({ url, previousUrl, hasPasswordField = false, settledHosts, loginPattern }) {
  return url === previousUrl && !hasPasswordField && !loginPattern.test(url) && settledHosts.includes(hostOf(url));
}
