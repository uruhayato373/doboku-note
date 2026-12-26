/**
 * x-bookmarks.mjs — X のブックマーク台帳（data/x/bookmarks.json）の判定（pure）。
 * 収集の本体は scripts/x/x-bookmarks-collect.mjs、判定の手順は .claude/skills/x-bookmarks/SKILL.md。
 *
 * リポジトリは公開なので、台帳には投稿 ID・相手のハッシュ・Drive の置き場・自分の言葉の判定だけを書く。
 * ブックマークは X 上でも本人にしか見えないので、相手のハンドル・本文・画像・リンク先は Drive にだけ置く。
 */
import { createHash } from 'node:crypto';

/** status のパス（/<handle>/status/<id>）から投稿 ID と相手を取る */
export function statusIdFromHref(href) {
  const m = /^\/([A-Za-z0-9_]+)\/status\/(\d+)$/.exec(String(href || ''));
  return m ? { author: m[1], id: m[2] } : null;
}

/** 投稿 ID に入っている投稿日時（秒まで）。2026-12 の画面は日付の文字しか出さない */
export function postedAtFromId(id) {
  const seconds = Math.floor((Number(BigInt(id) >> 22n) + 1288834974657) / 1000);
  return new Date(seconds * 1000).toISOString();
}

/**
 * 画面に出ている投稿を上から順に読む。page.evaluate に渡してブラウザの中で動かすので、外の変数は使わない。
 * known に無い投稿は「さらに表示」を開いて全文にしてから読む（同じ画面の中で開く）。
 * 引用された投稿は article の入れ子（div[role=link] の中）で、その URL を quoteHref に入れる。
 * @param {string[]} known
 */
export async function extractPosts(known) {
  const IN_POST = 'a, button, [role="link"], [role="button"], [role="group"]';
  const isStatus = (a) => /^\/\w+\/status\/\d+$/.test(a.getAttribute('href'));
  const hrefs = (els) => [...els].map((a) => a.getAttribute('href'));
  const posts = [...document.querySelectorAll('article')].filter((art) => !art.parentElement.closest('article')).map((art) => ({
    art,
    href: hrefs([...art.querySelectorAll('a[href*="/status/"]')].filter((a) => isStatus(a) && !a.closest('[role="link"]')))[0] ?? null,
    body: [...art.querySelectorAll('div[dir="auto"]')].find((el) => !el.closest(IN_POST)) ?? null,
  }));
  const more = posts.filter((p) => p.href && !known.includes(p.href.split('/').pop()))
    .flatMap((p) => [...(p.body?.querySelectorAll('button') ?? [])].filter((b) => b.textContent.trim() === 'さらに表示'));
  for (const button of more) button.click();
  if (more.length) await new Promise((done) => setTimeout(done, 1500));
  return posts.map(({ art, href, body }) => {
    const quote = [...art.querySelectorAll('[role="link"]')].find((el) => el.querySelector('article'));
    // 長文の記事（X の Article）は本文の欄が無く、題名と書き出しがリンクの中に入る
    const article = body ? [] : [...art.querySelectorAll('a div[dir="auto"]')].filter((el) => !el.closest('[role="link"]')).slice(1);
    return {
      href,
      text: body ? body.innerText : article.map((el) => el.innerText).join('\n'),
      linkHrefs: body ? hrefs(body.querySelectorAll('a[href]')) : [],
      cardHrefs: hrefs([...art.querySelectorAll('a[href^="http"]')].filter((a) => !body?.contains(a) && !a.closest('[role="link"], [role="button"]'))),
      images: [...art.querySelectorAll('img[src*="pbs.twimg.com/media/"]')].map((img) => img.src),
      quoteHref: quote ? hrefs([...quote.querySelectorAll('a[href*="/status/"]')].filter(isStatus))[0] ?? null : null,
      truncated: Boolean(body && [...body.querySelectorAll('button')].some((b) => b.textContent.trim() === 'さらに表示')),
    };
  });
}

/** 相手のハンドルのハッシュ（x-reply-candidates の hashUser と同じ作り。台帳どうしで同じ相手を結べる） */
export function authorHash(handle) {
  return createHash('sha256').update(String(handle).toLowerCase()).digest('hex').slice(0, 12);
}

/**
 * 画面で見えた投稿（ブックマークした新しい順）から、台帳に無い分だけを返す。
 * 台帳にある ID に届いたら、それより古い分は取り込み済みなので止める（all のときは止めずに未登録だけを返す）。
 * @param {Array<{id:string}>} seen
 * @param {Set<string>} known
 */
export function takeUntilKnown(seen, known, { all = false } = {}) {
  const fresh = [];
  const ids = new Set();
  for (const item of seen) {
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    if (known.has(item.id)) {
      if (all) continue;
      return { fresh, reachedKnown: true };
    }
    fresh.push(item);
  }
  return { fresh, reachedKnown: false };
}

/** 画像 URL を原寸の形にそろえ、重複を除く（X の画像は ?name=small のように大きさを選べる） */
export function normalizeImageUrls(urls) {
  const out = [];
  for (const raw of urls || []) {
    let u;
    try { u = new URL(raw); } catch { continue; }
    if (u.hostname !== 'pbs.twimg.com' || !u.pathname.startsWith('/media/')) continue;
    u.searchParams.set('name', 'orig');
    if (!u.searchParams.get('format')) u.searchParams.set('format', 'jpg');
    const s = u.toString();
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** 本文の外部リンクを、たどる対象だけに絞る。X 自身のページは外し、t.co の短縮リンクは残す（ブラウザで開いて最終 URL を取る） */
export function externalLinks(hrefs) {
  const out = [];
  for (const raw of hrefs || []) {
    let u;
    try { u = new URL(raw, 'https://x.com'); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (['x.com', 'twitter.com', 'www.x.com', 'mobile.x.com'].includes(u.hostname)) continue;
    const s = u.toString();
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** 取り込んだ週（ISO 週）。X はブックマークした日時を出さないので、取り込んだ週で代える */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * 収集した分を台帳の先頭へ足す。既にある ID は触らない（判定済みの行を収集で上書きしない）。
 * 新しい行は未判定（verdict: "untriaged"）で入り、週次レビューが判定を書く。
 * @param {{bookmarks: object[]}} ledger
 * @param {Array<{id:string,author:string,postedAt?:string|null,driveFolder:string}>} collected 新しい順
 * @param {string} week
 */
export function mergeCollected(ledger, collected, week) {
  const have = new Set(ledger.bookmarks.map((b) => b.id));
  const rows = collected
    .filter((c) => !have.has(c.id))
    .map((c) => ({
      id: c.id,
      authorHash: authorHash(c.author),
      postedAt: c.postedAt ?? null,
      collectedWeek: week,
      driveFolder: c.driveFolder,
      verdict: 'untriaged',
    }));
  return { ...ledger, bookmarks: [...rows, ...ledger.bookmarks] };
}
