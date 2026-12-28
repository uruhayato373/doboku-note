import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jstDayTime } from '../scripts/lib/jst-date.mjs';
import {
  mapExamCalendar,
  mapXCampaign,
  mapXPosts,
  mapIgStatus,
  mapYoutubeSchedule,
  mapBacklogDue,
  mapKindleCatalog,
  reconcileXPlan,
  buildMonthMatrix,
  groupByDay,
  summarize,
} from '../scripts/lib/schedule-events.mjs';

/**
 * schedule-events.mjs の純関数群を inline fixture で固定する。
 * 実データ突合（件数の整合）は npm run schedule-view の目視確認（Step 2 完了条件）で行う。
 */

// --- jstDayTime（jst-date.mjs） -----------------------------------------------

test('jstDayTime: UTC(Z) は前日にずれず JST の翌日へ繰り上がる', () => {
  const r = jstDayTime('2026-06-21T22:50:00.000Z');
  assert.equal(r.date, '2026-06-22');
  assert.equal(r.time, '07:50');
});

test('jstDayTime: +09:00 付きはそのまま JST として読む', () => {
  const r = jstDayTime('2026-08-26T07:15:00+09:00');
  assert.deepEqual(r, { date: '2026-08-26', time: '07:15' });
});

test('jstDayTime: 日粒度(YYYY-MM-DD)はそのまま返し time は null', () => {
  assert.deepEqual(jstDayTime('2026-08-26'), { date: '2026-08-26', time: null });
});

test('jstDayTime: パース不能は null', () => {
  assert.equal(jstDayTime('garbage'), null);
  assert.equal(jstDayTime(''), null);
  assert.equal(jstDayTime(undefined), null);
});

// --- mapExamCalendar -----------------------------------------------------------

test('mapExamCalendar: 過去の試験日でも status は planned のまま（アンカー）', () => {
  const json = {
    exams: {
      'civil-construction-1': {
        label: '1級土木施工管理技術検定',
        events: { first: { label: '第一次検定', date: '2020-01-01' } },
      },
    },
  };
  const { events, skipped } = mapExamCalendar(json, 'config/exam-calendar.json');
  assert.equal(events.length, 1);
  assert.equal(events[0].status, 'planned');
  assert.equal(events[0].channel, 'exam');
  assert.equal(skipped, 0);
});

test('mapExamCalendar: onlyExamIds を渡すと展開中の資格だけを出す（候補資格の日程を運用予定に混ぜない）', () => {
  const json = {
    exams: {
      active: { label: 'A', events: { exam: { label: '試験', date: '2026-11-22' } } },
      candidate: { label: 'C', events: { exam: { label: '試験', date: '2026-11-23' } } },
    },
  };
  const { events } = mapExamCalendar(json, 'config/exam-calendar.json', new Set(['active']));
  assert.deepEqual(events.map((e) => e.ref), ['active/exam']);
  assert.equal(mapExamCalendar(json, 'config/exam-calendar.json').events.length, 2);
});

test('mapExamCalendar: 不正な日付形式の event はスキップして skipped に計上する', () => {
  const json = {
    exams: {
      x: { label: 'X', events: { bad: { label: '不明', date: '未定' }, ok: { label: 'OK', date: '2026-01-01' } } },
    },
  };
  const { events, skipped } = mapExamCalendar(json, 'p');
  assert.equal(events.length, 1);
  assert.equal(skipped, 1);
});

// --- mapXCampaign ----------------------------------------------------------------

test('mapXCampaign: posts[] を plan-slot イベントへ写像する', () => {
  const json = { posts: [{ date: '2026-09-01', time: '07:15', slot: 'A', exam: 'civil-1', type: '共感フック', funnel: 'linkless', topic: '工事経験の選び方' }] };
  const [ev] = mapXCampaign(json, 'content/sns/x/campaigns/2026-09-civil.json', () => '1級土木');
  assert.equal(ev.date, '2026-09-01');
  assert.equal(ev.time, '07:15');
  assert.equal(ev.kind, 'plan-slot');
  assert.equal(ev.channel, 'x');
  assert.equal(ev.label, '1級土木: 工事経験の選び方');
});

// --- mapXPosts -------------------------------------------------------------------

const noTitle = () => '';

test('mapXPosts: 投稿済みは publishedAt(Z) で posted・日付が Z 変換で正しくずれる', () => {
  const posts = [{ folder: '060-x', key: '1', phase: 'posted', publishedAt: '2026-06-21T22:50:00.000Z' }];
  const { events, dateless } = mapXPosts(posts, () => 'T1', 'p', Date.parse('2026-08-26T00:00:00Z'));
  assert.equal(events.length, 1);
  assert.equal(events[0].status, 'posted');
  assert.equal(events[0].date, '2026-06-22');
  assert.equal(events[0].label, 'T1');
  assert.equal(events[0].sourceId, 'x-status');
  assert.equal(events[0].ref, '060-x#1');
  assert.equal(dateless, 0);
});

test('mapXPosts: publishAt が未来なら reserved、過去なら overdue', () => {
  const now = Date.parse('2026-08-26T09:00:00+09:00');
  const future = [{ folder: 'd', key: '1', phase: 'queued', publishAt: '2026-12-01T07:00:00+09:00' }];
  const past = [{ folder: 'd', key: '1', phase: 'submitted', publishAt: '2026-01-01T07:00:00+09:00' }];
  assert.equal(mapXPosts(future, noTitle, 'p', now).events[0].status, 'reserved');
  assert.equal(mapXPosts(past, noTitle, 'p', now).events[0].status, 'overdue');
});

test('mapXPosts: 日時が無い行は除外し dateless に計上、停止した行は予定に出さない', () => {
  const posts = [
    { folder: 'd', key: '1', phase: 'draft' },
    { folder: 'd', key: '2', phase: 'retired', publishAt: '2026-01-01T07:00:00+09:00' },
  ];
  const { events, dateless } = mapXPosts(posts, noTitle, 'p', Date.now());
  assert.equal(events.length, 0);
  assert.equal(dateless, 1);
});

// --- mapIgStatus -------------------------------------------------------------------

test('mapIgStatus: reel（単数形）の object 値が拾われる', () => {
  const json = { reel: { scheduled_at: '2026-12-01T17:00:00.000+09:00' } };
  const now = Date.parse('2026-08-26T09:00:00+09:00');
  const { events } = mapIgStatus('cem/pack-01', json, now);
  assert.equal(events.length, 1);
  assert.equal(events[0].ref, 'cem/pack-01#reel');
  assert.equal(events[0].sourcePath, 'content/sns/instagram/cem/pack-01/status.json');
});

test('mapIgStatus: 文字列値（fail-safe 旧形式）は legacy に計上しイベントを作らない', () => {
  const json = { keyword: 'fail-safe', carousel: 'posted', reels: 'not_started', posted: true };
  const { events, legacy, dateless } = mapIgStatus('cem/keyword-packs/fail-safe', json, Date.now());
  assert.equal(events.length, 0);
  assert.equal(legacy, 2); // carousel: 'posted' と reels: 'not_started' の2キー
  assert.equal(dateless, 0);
});

test('mapIgStatus: posted_at/scheduled_at どちらも無い object は dateless', () => {
  const json = { carousel: { channel: 'business-suite', posted_at: null, scheduled_at: null } };
  const { events, dateless } = mapIgStatus('p', json, Date.now());
  assert.equal(events.length, 0);
  assert.equal(dateless, 1);
});

// --- mapYoutubeSchedule --------------------------------------------------------------

test('mapYoutubeSchedule: published+未来はreserved、published+過去はoverdue（postedにしない）、scheduled+未来はplanned、stoppedは予定にしない', () => {
  const now = Date.parse('2026-08-26T09:00:00+09:00');
  const items = [
    { id: 'x/a/youtube.short', legacyKey: 'a', title: 'A', status: 'published', publishAt: '2026-12-01T07:30:00+09:00' },
    { id: 'x/b/youtube.short', legacyKey: 'b', title: 'B', status: 'published', publishAt: '2026-01-01T07:30:00+09:00' },
    { id: 'x/c/youtube.short', legacyKey: 'c', title: 'C', status: 'scheduled', publishAt: '2026-12-01T07:30:00+09:00' },
    { id: 'x/d/youtube.short', legacyKey: 'd', title: 'D', status: 'stopped', publishAt: '2026-12-01T07:30:00+09:00' },
    { id: 'x/e/youtube.short', legacyKey: 'e', title: 'E', status: 'published', publishAt: null },
  ];
  const { events, skipped } = mapYoutubeSchedule(items, 'p', now);
  assert.equal(events.length, 3);
  assert.equal(skipped, 0);
  const byKey = Object.fromEntries(events.map((e) => [e.ref, e]));
  assert.equal(byKey.a.status, 'reserved');
  assert.equal(byKey.b.status, 'overdue');
  assert.notEqual(byKey.b.status, 'posted');
  assert.equal(byKey.c.status, 'planned');
  assert.match(byKey.b.detail, /DN-0131/);
});

// --- mapBacklogDue -----------------------------------------------------------------

test('mapBacklogDue: due=今日は planned、due=昨日は overdue', () => {
  const cards = [
    { id: 'DN-0001', title: 'today', due: '2026-08-26', line: 1 },
    { id: 'DN-0002', title: 'yesterday', due: '2026-08-25', line: 2 },
    { id: 'DN-0003', title: 'no due', due: null, line: 3 },
  ];
  const events = mapBacklogDue(cards, '2026-08-26');
  assert.equal(events.length, 2);
  const byId = Object.fromEntries(events.map((e) => [e.ref, e]));
  assert.equal(byId['DN-0001'].status, 'planned');
  assert.equal(byId['DN-0002'].status, 'overdue');
});

// --- reconcileXPlan ----------------------------------------------------------------

function planSlot(date, time) {
  return { id: `x-campaign:${date}${time}`, date, time, channel: 'x', kind: 'plan-slot', status: 'planned', label: 'L', detail: null, sourceId: 'x-campaign', sourcePath: 'p', ref: `${date}${time}` };
}
function actualPost(date, time) {
  return { id: `x-status:${date}${time}`, date, time, channel: 'x', kind: 'post', status: 'posted', label: 'A', detail: null, sourceId: 'x-status', sourcePath: 'p', ref: `${date}${time}` };
}

test('reconcileXPlan: 同日に計画3枠+実3件 → 残り0', () => {
  const plans = [planSlot('2026-09-01', '07:15'), planSlot('2026-09-01', '12:10'), planSlot('2026-09-01', '20:00')];
  const actual = [actualPost('2026-09-01', '07:50'), actualPost('2026-09-01', '12:30'), actualPost('2026-09-01', '20:10')];
  const remaining = reconcileXPlan(plans, actual, '2026-08-01');
  assert.equal(remaining.length, 0);
});

test('reconcileXPlan: 計画3枠+実1件（過去日）→ 残り2が overdue', () => {
  const plans = [planSlot('2026-01-01', '07:15'), planSlot('2026-01-01', '12:10'), planSlot('2026-01-01', '20:00')];
  const actual = [actualPost('2026-01-01', '07:50')];
  const remaining = reconcileXPlan(plans, actual, '2026-08-26');
  assert.equal(remaining.length, 2);
  assert.ok(remaining.every((e) => e.status === 'overdue'));
  // 消し込みは時刻昇順なので残るのは 12:10 と 20:00
  assert.deepEqual(remaining.map((e) => e.time).sort(), ['12:10', '20:00']);
});

// --- buildMonthMatrix ----------------------------------------------------------------

test("buildMonthMatrix('2026-09'): 2026-09-01は火曜 → 先頭パディング1個・5行・全日付が存在", () => {
  const rows = buildMonthMatrix('2026-09');
  assert.equal(rows.length, 5);
  assert.equal(rows[0][0], null);
  assert.equal(rows[0][1], '2026-09-01');
  const flat = rows.flat().filter(Boolean);
  assert.equal(flat.length, 30);
  assert.equal(flat[0], '2026-09-01');
  assert.equal(flat[flat.length - 1], '2026-09-30');
});

// --- groupByDay ----------------------------------------------------------------------

test('groupByDay: 同日内は time 昇順、null time は末尾', () => {
  const events = [
    { date: '2026-09-01', time: '20:00' },
    { date: '2026-09-01', time: null },
    { date: '2026-09-01', time: '07:15' },
  ];
  const map = groupByDay(events);
  const times = map.get('2026-09-01').map((e) => e.time);
  assert.deepEqual(times, ['07:15', '20:00', null]);
});

// --- summarize -------------------------------------------------------------------------

test('summarize: channel x status の件数集計', () => {
  const events = [
    { channel: 'x', status: 'posted' },
    { channel: 'x', status: 'posted' },
    { channel: 'x', status: 'overdue' },
    { channel: 'youtube', status: 'overdue' },
  ];
  assert.deepEqual(summarize(events), { x: { posted: 2, overdue: 1 }, youtube: { overdue: 1 } });
});

// --- 領域（domain）と商品・経営・動画の読み取り（2026-09-26） --------------------

test('CHANNEL_DOMAIN: 全チャネルが DOMAINS のどれかに写る', async () => {
  const { CHANNEL_DOMAIN, DOMAINS } = await import('../scripts/lib/schedule-events.mjs');
  const ids = new Set(DOMAINS.map((d) => d.id));
  for (const [ch, dom] of Object.entries(CHANNEL_DOMAIN)) assert.ok(ids.has(dom), `${ch} → ${dom} が未定義の領域`);
  assert.equal(CHANNEL_DOMAIN.note, 'product');
  assert.equal(CHANNEL_DOMAIN.video, 'sns');
  assert.equal(CHANNEL_DOMAIN.experiment, 'strategy');
});

test('mapNoteArticles: 予約は reserved（過ぎたら overdue）、公開は posted、下書きは出さない', async () => {
  const { mapNoteArticles } = await import('../scripts/lib/schedule-events.mjs');
  const ev = mapNoteArticles([
    { rel: 'a/article.md', title: 'A', status: 'reserved', date: '2026-10-01' },
    { rel: 'b/article.md', title: 'B', status: 'reserved', date: '2026-09-01' },
    { rel: 'c/article.md', title: 'C', status: 'published', date: '2026-08-01' },
    { rel: 'd/article.md', title: 'D', status: 'draft', date: '2026-10-01' },
  ], '2026-09-26');
  assert.deepEqual(ev.map((e) => `${e.ref}:${e.status}`), ['a/article.md:reserved', 'b/article.md:overdue', 'c/article.md:posted']);
  assert.ok(ev.every((e) => e.channel === 'note' && e.kind === 'publish'));
});

test('mapExperiments / mapBusinessReviews: 終了した実験は出さず、レビューは資格×頻度ごとに最新だけ', async () => {
  const { mapExperiments, mapBusinessReviews } = await import('../scripts/lib/schedule-events.mjs');
  const ex = mapExperiments([
    { id: 'EXP-1', status: 'running', next_check_date: '2026-10-01', title: 't' },
    { id: 'EXP-2', status: 'done', next_check_date: '2026-10-01' },
    { id: 'EXP-3', status: 'running', next_check_date: '2026-09-01' },
  ], 'x.json', '2026-09-26');
  assert.deepEqual(ex.map((e) => `${e.ref}:${e.status}`), ['EXP-1:planned', 'EXP-3:overdue']);
  const rv = mapBusinessReviews([
    { rel: 'r1', json: { qualification: 'all', cadence: 'monthly', createdAt: '2026-09-01', nextReviewDate: '2026-09-28' } },
    { rel: 'r2', json: { qualification: 'all', cadence: 'monthly', createdAt: '2026-09-20', nextReviewDate: '2026-10-28' } },
  ], '2026-09-26');
  assert.deepEqual(rv.map((e) => e.date), ['2026-10-28']);
});

test('mapVideoStatus: 公開済みは posted、予約だけは reserved（過ぎたら overdue）', async () => {
  const { mapVideoStatus } = await import('../scripts/lib/schedule-events.mjs');
  const ev = mapVideoStatus({ packs: { p: { derivatives: {
    longform: { publishedAt: '2026-09-05T00:40:57Z' },
    shorts: [{ publishAt: '2026-10-01T12:00:00+09:00' }, { publishAt: '2026-09-01T12:00:00+09:00' }],
  } } } }, 's.json', '2026-09-26');
  assert.deepEqual(ev.map((e) => `${e.ref}:${e.status}`), ['p/longform:posted', 'p/shorts/0:reserved', 'p/shorts/1:overdue']);
});

test('mapBacklogDue: カードの [領域:] を予定の領域にする', async () => {
  const { mapBacklogDue } = await import('../scripts/lib/schedule-events.mjs');
  const [ev] = mapBacklogDue([{ id: 'DN-0001', title: 't', due: '2026-10-01', domain: '商品' }], '2026-09-26');
  assert.equal(ev.domain, 'product');
});

test('mapExperiments: 打ち切った実験（abandoned）は次の確認日が残っていても予定に出さない', async () => {
  const { mapExperiments } = await import('../scripts/lib/schedule-events.mjs');
  const ex = mapExperiments([
    { id: 'EXP-A', status: 'abandoned', next_check_date: '2026-10-10', title: '打ち切り' },
    { id: 'EXP-B', status: 'running', next_check_date: '2026-10-10', title: '進行中' },
  ], 'data/business/experiments.json', '2026-10-03');
  assert.deepEqual(ex.map((e) => e.id), ['experiments:EXP-B']);
});

// --- mapKindleCatalog（Kindle の実績と予定） -----------------------------------

test('mapKindleCatalog: 提出日・公開日は実績、plans は予定（過ぎたら overdue）で、価格と操作の名前を出す', () => {
  const ev = mapKindleCatalog([
    { id: 'c-04', title: '土質', publishedDate: '2026-07-27', plans: [
      { action: 'replace-manuscript', date: '2027-02-01' },
      { action: 'reprice', date: '2026-11-01', price: 1650, note: '値下げ' },
    ] },
  ], 'config/products.json', '2026-11-28');
  assert.equal(ev.length, 3);
  const posted = ev.find((e) => e.status === 'posted');
  assert.equal(posted.date, '2026-07-27');
  const plans = ev.filter((e) => e.ref.includes('/plans/'));
  assert.deepEqual(plans.map((e) => [e.date, e.status]), [['2026-11-01', 'overdue'], ['2027-02-01', 'planned']]);
  assert.match(plans[0].label, /価格変更 ¥1,650: 土質/);
  assert.equal(plans[0].detail, '値下げ');
  assert.equal(new Set(ev.map((e) => e.id)).size, 3);
});
