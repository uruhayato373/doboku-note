import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { addDays } from '../scripts/lib/gsc-date-range.mjs';
import { assessData, comparePairs, evaluateEnd, incidentChanges, judge, renderJudgement, replayIncidents, stoppedEvents } from '../scripts/lib/search-monitor.mjs';
import { buildGa4Days, buildGscDays, flashPathsOf, mergeDays, refetchRange } from '../scripts/lib/search-daily.mjs';
import { collect, notifyPlan } from '../scripts/fetch/fetch-search-daily.mjs';
import { exitCodeOf } from '../scripts/checks/check-search-monitor.mjs';
import { monthlySearch, renderSearchReviewSection, searchSectionGaps } from '../scripts/lib/search-review-section.mjs';

const config = JSON.parse(readFileSync(join(REPO_ROOT, 'config/search-monitor.json'), 'utf8')); // path-literal-ok: 本物のしきい値で試す
const START = '2026-11-01';
const t = (clicks, impressions, position) => ({ clicks, impressions, positionSum: impressions * position });
const day = (date, { regular = [100, 1000, 8], flash = [0, 0, 1], mobile = null, desktop = null } = {}) => {
  const r = t(...regular);
  const f = t(...flash);
  const all = { clicks: r.clicks + f.clicks, impressions: r.impressions + f.impressions, positionSum: r.positionSum + f.positionSum };
  return { date, fetchedAt: '2026-12-01T00:00:00.000Z', property: all, devices: { mobile: mobile ? t(...mobile) : all, desktop: desktop ? t(...desktop) : all }, flash: { '/exam/x/guide/r08-answers': f }, segments: { practice: r }, pastExam: t(0, 0, 1) };
};
/** 週ごとの値から履歴を作る */
const history = (weeks, start = START) => ({ schemaVersion: 1, fetchedAt: '2026-12-01T00:00:00.000Z', days: weeks.flatMap((w, i) => Array.from({ length: 7 }, (_, j) => day(addDays(start, i * 7 + j), w))) });
const endOfWeek = (n, start = START) => addDays(start, n * 7 - 1);
const drop = { regular: [40, 600, 12] };

test('速報だけの反動は注意どまりで、案件にしない', () => {
  const h = history([{ flash: [500, 1000, 2] }, { flash: [500, 1000, 2] }, {}]);
  const e = evaluateEnd(h, endOfWeek(3), config);
  assert.equal(e.notices[0].kind, 'flash-concentrated');
  assert.equal(e.hit, false);
  assert.deepEqual(replayIncidents(h, config), []);
});

test('全体が速報で伸びていても、速報以外の悪化を拾う', () => {
  const e = evaluateEnd(history([{}, { ...drop, flash: [900, 3000, 2] }]), endOfWeek(2), config);
  assert.ok(e.all.clicksPct > 0);
  assert.equal(e.hit, true);
  assert.ok(e.notices.some((n) => n.kind === 'regular'));
});

test('端末だけの悪化・順位を保った流入の半減を別の注意として出す', () => {
  const device = evaluateEnd(history([{ mobile: [80, 800, 5] }, { mobile: [30, 700, 9] }]), endOfWeek(2), config);
  assert.deepEqual(device.notices.map((n) => n.scope), ['device:mobile']);
  const half = evaluateEnd(history([{}, { regular: [40, 1000, 8.2] }]), endOfWeek(2), config);
  assert.ok(half.notices.some((n) => n.kind === 'traffic-half'));
  assert.equal(half.hit, false);
});

test('小さい標本は要調査にしない', () => {
  assert.equal(evaluateEnd(history([{ regular: [5, 50, 5] }, { regular: [1, 20, 15] }]), endOfWeek(2), config).hit, false);
});

test('案件は確定日 2 日続いて発生し、同じ履歴の再生で増えず、固定した基準に 3 日続けて戻るまで閉じない', () => {
  const h = history([{}, {}, drop, drop, drop, {}, {}]);
  const all = replayIncidents(h, config);
  assert.equal(all.length, 1);
  assert.equal(all[0].openedEnd, addDays(all[0].firstEnd, 1));
  assert.deepEqual(replayIncidents(h, config), all);
  // 前の週も低いので週の比較では普通に見えるが、案件は続く
  assert.equal(evaluateEnd(h, endOfWeek(5), config).notices.length, 0);
  assert.equal(replayIncidents(h, config, { until: endOfWeek(5) })[0].status, 'open');
  assert.equal(all[0].status, 'recovered');
  assert.ok(all[0].resolvedEnd > endOfWeek(5));
});

test('復旧した後の再発は別の案件、悪化は同じ案件の更新', () => {
  const again = replayIncidents(history([{}, {}, drop, {}, {}, {}, drop]), config);
  assert.equal(again.length, 2);
  const h = history([{}, {}, drop, { regular: [10, 300, 18] }]);
  const changes = incidentChanges(replayIncidents(h, config, { until: endOfWeek(3) }), replayIncidents(h, config));
  assert.deepEqual(changes.map((c) => c.type), ['worsened']);
  assert.deepEqual(incidentChanges(replayIncidents(h, config), replayIncidents(h, config)), []);
});

test('欠けた日を含む期間は判定せず、案件を発生も解除もさせない', () => {
  const h = history([{}, {}, drop, {}, {}]);
  const openAt = replayIncidents(h, config, { until: endOfWeek(3) })[0];
  h.days = h.days.filter((d) => d.date !== endOfWeek(4));
  assert.deepEqual(evaluateEnd(h, addDays(endOfWeek(4), 1), config).missing, [endOfWeek(4)]);
  const after = replayIncidents(h, config, { until: endOfWeek(5) });
  assert.equal(after[0].id, openAt.id);
  assert.equal(after[0].status, 'open');
});

test('人の裁定は根拠つきで案件を閉じる', () => {
  const h = history([{}, {}, drop, drop]);
  const [i] = replayIncidents(h, config);
  const [closed] = replayIncidents(h, config, { decisions: [{ incidentId: i.id, decidedForEnd: endOfWeek(3), close: true, reason: '試験の季節差' }] });
  assert.equal(closed.status, 'closed');
  assert.match(closed.resolution, /季節差/);
});

test('年をまたぐ期間と 3 月の夏時間の切り替えでも 7 日ずつ数える', () => {
  for (const start of ['2026-12-21', '2027-03-08']) {
    const e = evaluateEnd(history([{}, drop], start), endOfWeek(2, start), config);
    assert.equal(e.comparable, true);
    assert.equal(e.all.prev.startDate, start);
    assert.equal(e.all.prev.clicks, 700);
  }
});

test('データの欠け・取得の停止を、検索の悪化と別に出す', () => {
  const h = history([{}, {}, {}]);
  const now = new Date(`${addDays(endOfWeek(3), 3)}T12:00:00Z`);
  h.fetchedAt = new Date(now.getTime() - 3_600_000).toISOString();
  const ga4 = { fetchedAt: h.fetchedAt, days: Array.from({ length: 23 }, (_, i) => ({ date: addDays(START, i), sessions: 100, events: {}, organic: {} })) };
  assert.deepEqual(assessData({ gsc: h, ga4 }, config, now).issues, []);
  const gap = { ...h, days: h.days.filter((d) => d.date !== addDays(endOfWeek(3), -2)) };
  assert.deepEqual(assessData({ gsc: gap, ga4 }, config, now).issues.map((i) => i.kind), ['missing']);
  assert.ok(assessData({ gsc: h, ga4 }, config, new Date(now.getTime() + 60 * 3_600_000)).issues.some((i) => i.kind === 'overdue'));
  assert.equal(assessData({ gsc: null, ga4 }, config, now).issues[0].kind, 'empty');
});

test('訪問はあるのにイベントだけ消えたら計測の停止、訪問ごと減ったら停止とは言わない', () => {
  const now = new Date('2026-12-20T03:00:00Z');
  const make = (sessions) => ({ days: Array.from({ length: 20 }, (_, i) => ({ date: addDays('2026-11-30', i), sessions: i > 16 ? sessions : 100, events: { answer_reveal: i > 16 ? 0 : 30 }, organic: {} })) });
  assert.deepEqual(stoppedEvents(make(100), config, now).map((s) => s.name), ['answer_reveal']);
  assert.deepEqual(stoppedEvents(make(10), config, now), []);
});

test('同じ検索語・同じ URL の組: 重み・被覆・クリック率だけの低下。検索語は返さない', () => {
  const row = (page, query, clicks, impressions, position) => ({ keys: [page, query], clicks, impressions, position });
  const out = comparePairs(
    [row('/a', '語1', 20, 200, 4), row('/b', '語2', 5, 50, 8), row('/c', '語3', 0, 2, 9), row('/f', '速報', 90, 900, 1)],
    [row('/a', '語1', 4, 300, 4.2), row('/b', '語2', 1, 10, 12), row('/c', '語3', 0, 9, 9)],
    { minImpressions: 5, minPageImpressions: 30, ctr: config.ctr, exclude: new Set(['/f']), pathOf: (p) => p },
  );
  assert.equal(out.common, 2);
  assert.ok(Math.abs(out.prevWeightedDelta - (200 * 0.2 + 50 * 4) / 250) < 1e-9);
  assert.deepEqual(out.ctrDrops.map((d) => d.page), ['/a']);
  assert.deepEqual(out.worstPages.map((d) => d.page), ['/b']);
  assert.equal(out.leftTop10, 1);
  assert.ok(!JSON.stringify(out).includes('語'));
});

test('日別の組み立て: 見出しは日ごとに畳み、旧 URL は足し、速報は別にする', () => {
  const r = (keys, clicks, impressions, position) => ({ keys, clicks, impressions, position });
  const base = { property: [r(['2026-12-01'], 9, 100, 5)], devices: [r(['2026-12-01', 'MOBILE'], 9, 100, 5)] };
  const opts = { flashPaths: ['/exam/x/guide/r08-answers'], pathOf: (u) => u.replace('https://e.com', '').replace('/docs/a', '/practice/a').replace(/#.*/, ''), fetchedAt: '2026-12-02T00:00:00.000Z' };
  const [d] = buildGscDays({ ...base, pages: [r(['2026-12-01', 'https://e.com/practice/a'], 3, 50, 4), r(['2026-12-01', 'https://e.com/practice/a#h'], 1, 20, 9), r(['2026-12-01', 'https://e.com/docs/a'], 1, 10, 6), r(['2026-12-01', 'https://e.com/exam/x/guide/r08-answers'], 4, 30, 2)] }, opts);
  assert.deepEqual(d.segments.practice, { clicks: 5, impressions: 60, positionSum: 260 });
  assert.equal(d.flash['/exam/x/guide/r08-answers'].clicks, 4);
  assert.throws(() => buildGscDays({ ...base, pages: [] }, opts), /途中で失敗/);
});

test('GA4 の日別: 検索元別の行動を分け、訪問の無い日をイベントだけで作らない', () => {
  const row = (d, m) => ({ dimensionValues: d.map((value) => ({ value })), metricValues: [{ value: String(m) }] });
  const days = buildGa4Days({ sessions: [row(['20261201', 'bing', 'Organic Search'], 7), row(['20261201', 'x', 'Referral'], 2)], events: [row(['20261201', 'answer_reveal', 'bing', 'Organic Search'], 3), row(['20261202', 'answer_reveal', 'bing', 'Organic Search'], 3)] }, { eventNames: ['answer_reveal'], organicSources: ['bing'], fetchedAt: 'x' });
  assert.equal(days.length, 1);
  assert.equal(days[0].sessions, 9);
  assert.deepEqual(days[0].organic.bing, { sessions: 7, answerReveals: 3, nextNav: 0, noteClicks: 0 });
});

test('速報の一覧は当日ページの台帳から作る', () => {
  assert.deepEqual(flashPathsOf({ entries: [{ page: 'concrete-engineer/guide-r08-answers' }, { page: 'civil-construction-2/guide-r08-secondary-answers' }, { page: 'surveyor/guide-start-study' }] }), ['/exam/civil-construction-2/guide/r08-secondary-answers', '/exam/concrete-engineer/guide/r08-answers']);
});

test('補完: 欠けた日から取り直し、同じ中身の 2 回目は追加 0・変更 0', () => {
  const h = history([{}, {}]);
  const gap = { days: h.days.filter((d) => d.date !== '2026-11-03') };
  const opts = { start: START, end: endOfWeek(2), overlapDays: 4 };
  assert.equal(refetchRange(gap, opts).startDate, '2026-11-03');
  assert.equal(refetchRange(h, opts).startDate, addDays(endOfWeek(2), -3));
  const first = mergeDays(gap, h.days);
  assert.deepEqual([first.added, first.changed], [['2026-11-03'], []]);
  const second = mergeDays({ days: first.days }, h.days.map((d) => ({ ...d, fetchedAt: 'later' })));
  assert.deepEqual([second.added, second.changed, second.unchanged], [[], [], 14]);
  assert.deepEqual(second.days, first.days);
});

test('両方の取得に失敗しても記録を書かず、失敗として返す', async () => {
  const fail = async () => { throw new Error('quota'); };
  const { errors, judged } = await collect({ dryRun: true, fetchers: { gsc: fail, ga4: fail } });
  assert.deepEqual(errors, ['gsc', 'ga4']);
  assert.ok(judged.end);
});

test('通知は発生と悪化だけ。継続中は黙り、全部閉じたら復旧', () => {
  assert.equal(notifyPlan([{ type: 'opened' }], 1), 'open');
  assert.equal(notifyPlan([{ type: 'worsened' }], 1), 'worse');
  assert.equal(notifyPlan([], 1), 'none');
  assert.equal(notifyPlan([{ type: 'closed' }], 0), 'close');
  assert.equal(notifyPlan([{ type: 'closed' }], 1), 'none');
});

test('終了コード: 正常 0・対応必要 1・検査不成立 2。データの検査は悪化で赤くしない', () => {
  const h = history([{}, {}, drop]);
  const j = judge({ gsc: h, ga4: null, decisions: null }, config);
  assert.equal(exitCodeOf(j), 1);
  assert.equal(exitCodeOf({ ...j, data: { issues: [] } }, { data: true }), 0);
  assert.equal(exitCodeOf(judge({ gsc: null }, config)), 2);
  assert.equal(exitCodeOf(judge({ gsc: history([{}, {}]) }, config)), 0);
  assert.match(renderJudgement(j), /要調査 search-drop-/);
});

test('週次の節: 判定 ID・対象の週・案件の担当と再判定日が欠けると完了にならない', () => {
  const gsc = history([{}, {}, drop]);
  const end = endOfWeek(3);
  const args = { gsc, config, windowEnd: addDays(end, -3), reviewEnd: addDays(end, 4) };
  const id = replayIncidents(gsc, config)[0].id;
  const decision = { incidentId: id, decidedForEnd: end, close: false, owner: '検索担当', action: '見る', nextCheckDate: addDays(end, 5), measured: 'm', hypothesis: null, unknown: null, backlog: null, reason: 'r' };
  const decisions = { decisions: [decision] };
  const render = (d) => renderSearchReviewSection(judge({ gsc, ga4: null, decisions: d }, config), { week: '2026-W53', ga4: null }).join('\n');
  const report = `# r\n\n${render(decisions)}\n## 次の節\n`;
  assert.deepEqual(searchSectionGaps(report, { ...args, decisions }), []);
  assert.match(searchSectionGaps(report, { ...args, decisions: null })[0], /担当/);
  assert.match(searchSectionGaps(report.replaceAll(id, 'x'), { ...args, decisions })[0], /記載/);
  assert.match(searchSectionGaps(report, { ...args, decisions, windowEnd: addDays(end, 1), reviewEnd: addDays(end, 8) })[0], /対象の週/);
  assert.match(searchSectionGaps('# r\n', { ...args, decisions })[0], /節/);
  assert.match(searchSectionGaps(report.replace(/判定 search-\S+/, ''), { ...args, decisions })[0], /判定 ID/);
  assert.match(searchSectionGaps(report, { ...args, decisions, gsc: { days: gsc.days.slice(0, -1).filter((d) => d.date !== addDays(end, -3)).concat(gsc.days.at(-1)) } })[0], /不成立/);
  // 次の週に担当を書き直さなければ、前回の未処置として残る
  const later = history([{}, {}, drop, drop]);
  const text = `# r\n${renderSearchReviewSection(judge({ gsc: later, decisions }, config), { week: 'w', ga4: null }).join('\n')}`;
  assert.ok(searchSectionGaps(text, { ...args, gsc: later, decisions, windowEnd: end, reviewEnd: addDays(end, 11) }).some((g) => /担当/.test(g)));
});

test('案件が無く注意だけのときは、注意の行き先を求める', () => {
  const gsc = history([{ flash: [500, 1000, 2] }, {}]);
  const end = endOfWeek(2);
  const text = renderSearchReviewSection(judge({ gsc }, config), { week: 'w', ga4: null }).join('\n');
  const args = { gsc, config, decisions: null, windowEnd: end, reviewEnd: end };
  assert.match(searchSectionGaps(text, args)[0], /注意の行き先/);
  assert.deepEqual(searchSectionGaps(text.replace('- 注意の行き先: ', '- 注意の行き先: 理由（発表日の反動）'), args), []);
});

test('月次は 28 日対前 28 日で比べる', () => {
  const m = monthlySearch(history([{}, {}, {}, {}, drop, drop, drop, drop]), endOfWeek(8));
  assert.equal(m.regular.prev.clicks, 2800);
  assert.equal(m.regular.cur.clicks, 1120);
});
