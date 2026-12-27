/**
 * genba-reel.mjs — Instagram の「現場の実務」系列（現場のなぜ・発注者はここを見ている）の検査と、次に出す 1 本の判定。
 * 方針は config/ig-genba-reels.json、台本は content/sns/instagram/civil-1/genba-<slug>/reels/（storyboard.json・caption.txt）。
 * 判定は純粋関数に集める。描画・Drive・台帳への書き込みは scripts/instagram/genba-reel.mjs。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mondayOf, weekLimit } from './youtube-longform-audit.mjs';
import { jstDayOf } from './jst-date.mjs';
import { igSlotProblems } from './channel-plan-audit.mjs';
import { readJson } from './json-io.mjs';
import { listReports } from './metric-reports.mjs';

export const SERIES = ['現場のなぜ', '発注者はここを見ている'];
export const itemDir = (id) => `content/sns/instagram/civil-1/${id}/reels`;
export const registryIdOf = (id) => `civil-construction-1/c1-${id}/instagram.reel`;
const PROFILE_CTA = 'プロフィールのリンク';
/** 冒頭と本文に出さない語（資格の話は最後の 1 行だけ・保証や価格は書かない） */
const BANNED = /1級|2級|合格|資格|昇給|円|必ず/;
const spoken = (s) => [...s.replace(/[\p{P}\p{S}\s]/gu, '')].length;
const DAY_MS = 86_400_000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function loadItem(root, id) {
  return { id, ...readJson(root, `${itemDir(id)}/storyboard.json`), caption: readFileSync(join(root, itemDir(id), 'caption.txt'), 'utf8') };
}

/** 1 本の台本の問題を返す（空なら合格）。元記事の文（evidence）が消えていたら、事実が変わったとみて出さない */
export function checkItem(root, item) {
  const errors = [];
  const { scenes, caption, title } = item;
  if (!SERIES.includes(item.series)) errors.push(`系列が不正: ${item.series}`);
  if (scenes.length < 3 || scenes.length > 4) errors.push(`場面が 3〜4 でない: ${scenes.length}`);
  const seconds = scenes.reduce((n, s) => n + s.seconds, 0);
  if (seconds < 12 || seconds > 15) errors.push(`尺が 12〜15 秒の外: ${seconds}`);
  const total = scenes.reduce((n, s) => n + spoken(s.narration), 0);
  if (total < 70 || total > 90) errors.push(`語りが 70〜90 字の外: ${total}`);
  if ([...scenes[0].narration].length > 40) errors.push('冒頭の 1 文が 40 字を超える');
  scenes.forEach((s, i) => {
    if (!s.text.length || s.text.length > 2) errors.push(`場面 ${i + 1}: 大きい文字は 1〜2 行`);
    if (i < scenes.length - 1 && BANNED.test([...s.text, ...(s.note ?? []), s.narration].join(''))) errors.push(`場面 ${i + 1}: 使わない語がある`);
  });
  if (caption.split('\n')[0] !== title) errors.push('キャプションの 1 行目が title と違う（投稿済みの照合に使う）');
  if (BANNED.test(caption)) errors.push('キャプションに使わない語がある');
  if (/https?:\/\/|\p{Extended_Pictographic}|\uFFFD/u.test(caption)) errors.push('キャプションに URL・絵文字・文字化けがある');
  if (!caption.includes(PROFILE_CTA)) errors.push(`キャプションに「${PROFILE_CTA}」の案内が無い`);
  if ([...caption].length > 2200) errors.push('キャプションが 2,200 字を超える');
  if (!item.evidence?.length) errors.push('根拠の文（evidence）が無い');
  for (const { article = `civil-practice/${item.article}`, quote } of item.evidence ?? []) {
    const path = join(root, 'content/site', article, 'article.mdx');
    if (!existsSync(path)) errors.push(`元記事が無い: ${article}`);
    else {
      const text = readFileSync(path, 'utf8');
      if (!text.includes(quote)) errors.push(`元記事に根拠の文が無い（書き換わった）: ${article}「${quote.slice(0, 40)}」`);
      if (!/^published: true$/m.test(text)) errors.push(`元記事が公開でない: ${article}`);
    }
  }
  return errors;
}

const norm = (s) => s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');

/** Muse の「Instagram 週次まとめ」の本文から、投稿ごとの日付・題名・URL を読む */
export function parseMuseSummary(body) {
  return [...String(body ?? '').matchAll(/\[(\d{4}-\d{2}-\d{2}) [^「\]]*「([^\]]+)」\]\((https:\/\/www\.instagram\.com\/(?:p|reel)\/[A-Za-z0-9_-]+\/?)\)/g)]
    .map(([, date, title, permalink]) => ({ date, title, permalink }));
}

/** 投稿待ちの 1 本が投稿済みになっていれば、その投稿を返す。題名が 2 つの URL に当たったら決めない（null） */
export function findPosted(title, issues) {
  const hits = issues.flatMap((i) => parseMuseSummary(i.body)).filter((p) => norm(p.title) === norm(title));
  return new Set(hits.map((p) => p.permalink)).size === 1 ? hits[0] : null;
}

/** GA4 の週次（日本・スパム除外）の instagram の利用者。since 以降に始まる、重ならない週だけを足す。0 人の週は行が無いので 0 と数える */
export function weeklyInstagramUsers(reports, since) {
  const weeks = [];
  for (const { data } of [...reports].sort((a, b) => a.data.meta.startDate.localeCompare(b.data.meta.startDate))) {
    const { startDate, endDate } = data.meta;
    if (startDate < since || (weeks.length && startDate <= weeks.at(-1).endDate)) continue;
    const users = data.rows.filter((r) => /^instagram \//.test(r.sourceMedium)).reduce((n, r) => n + r.activeUsers, 0);
    weeks.push({ startDate, endDate, users });
  }
  return { weeks, average: weeks.length ? weeks.reduce((n, w) => n + w.users, 0) / weeks.length : null };
}
export const loadGa4Reports = (root) => listReports(root, 'ga4.source-medium-sns');

/**
 * 次に投稿待ちへ入れる 1 本を決める。{ action: 'queue', id, plannedAt } か { action: 'wait' | 'stop', reason, warn }。
 * @param {{ policy: object, channel: object, posts: {folder:string,post:object}[], publications: object[], reports: object[], today: string }} input
 */
export function decideNext({ policy, channel, posts, publications, reports, today }) {
  if (!policy.enabled) return { action: 'stop', reason: '方針が enabled: false（運営者が開始を決める前か、止めた後）' };
  const mine = posts.filter((p) => policy.items.includes(p.folder));
  const waiting = mine.find((p) => p.post.status !== 'posted');
  if (waiting) {
    const planned = waiting.post.plannedAt ? jstDayOf(waiting.post.plannedAt) : null;
    const late = planned && addDays(planned, policy.waitWarnDays) < today;
    return { action: 'wait', reason: `${waiting.folder} が投稿待ち（予定 ${planned ?? 'なし'}）。投稿されるまで次を足さない`, warn: Boolean(late) };
  }
  const posted = mine.map((p) => p.post.posted.at).sort();
  if (posted.length >= policy.trialCount) return { action: 'stop', reason: `試行の ${policy.trialCount} 本を出し終えた。続けるかは運営者が決める` };
  const rule = policy.continueRule;
  if (posted.length >= rule.afterPosted) {
    const { weeks, average } = weeklyInstagramUsers(reports, jstDayOf(posted[0]));
    if (weeks.length < rule.minWeeks) return { action: 'wait', reason: `判定に要る GA4 の週が足りない（${weeks.length}/${rule.minWeeks}）` };
    if (average < rule.minWeeklyUsers) return { action: 'stop', reason: `Instagram からサイトに来た人が週平均 ${average.toFixed(1)} 人で、基準の ${rule.minWeeklyUsers} 人に届かない（${weeks.length} 週）`, warn: true };
  }
  const done = new Set(mine.map((p) => p.folder));
  const id = policy.items.find((x) => !done.has(x));
  if (!id) return { action: 'stop', reason: '台本が残っていない', warn: true };

  // Muse は月曜に下書きを出すので、投稿日はその次の weekday。ほかの投稿で週の上限に達した週は飛ばす
  const busy = (monday) => new Set([
    ...publications.filter((p) => p.channel === 'instagram' && p.publishAt && ['scheduled', 'published'].includes(p.status)).map((p) => [p.id, p.publishAt]),
    ...posts.filter((p) => p.post.status === 'queued' && p.post.plannedAt).map((p) => [p.post.registryId ?? p.folder, p.post.plannedAt]),
  ].filter(([, at]) => mondayOf(jstDayOf(at)) === monday).map(([key]) => key)).size;
  let day = addDays(today, 2) > policy.startOn ? addDays(today, 2) : policy.startOn;
  while (new Date(`${day}T00:00:00Z`).getUTCDay() !== policy.weekday || busy(mondayOf(day)) >= weekLimit(channel, mondayOf(day))) day = addDays(day, 1);
  if (day > addDays(today, policy.leadDays)) return { action: 'wait', reason: `次に空いている投稿日は ${day}。${policy.leadDays} 日前になったら入れる` };
  const plannedAt = `${day}T${policy.timeJst}:00+09:00`;
  const row = publications.find((p) => p.id === registryIdOf(id));
  const problems = row ? igSlotProblems(channel, row, plannedAt) : [`台帳に行が無い: ${registryIdOf(id)}`];
  if (problems.length) return { action: 'stop', reason: problems.join(' / '), warn: true };
  return { action: 'queue', id, plannedAt };
}
