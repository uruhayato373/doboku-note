import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickYoutubeWeek, renderYoutubeResultsSection, stockCandidates, youtubeSectionGaps } from '../scripts/lib/youtube-week-results.mjs';
import { weeklyReviewCompletion } from '../scripts/lib/weekly-review-completion.mjs';
import { datasetPath } from '../scripts/lib/datasets.mjs';

// 2026-12-27: 数字は毎週たまるのに、読んだ判断がどこにも残らなかった。判断の欄を出し、空のままでは週次を完了にしない
const period = { startDate: '2026-12-28', endDate: '2027-01-03' };
const video = (exam, id, views, { kind = 'longform', search = 0, sec = 120 } = {}) => ({
  publicationId: `${exam}/${id}/youtube.${kind}`, videoId: id, packId: id, kind, state: views == null ? 'no-data' : 'measured',
  views, averageViewDurationSec: views == null ? null : sec, averageViewPercentage: views == null ? null : 40,
  trafficSources: search ? [{ type: 'YT_SEARCH', views: search }] : [],
});
const record = (startDate, endDate, videos) => ({ period: { startDate, endDate }, videos });
const cur = { date: '2027-01-01', record: record('2026-12-03', '2026-12-30', [
  video('a', 'a1', 60, { search: 30 }), video('a', 'a2', 30, { sec: 60 }), video('b', 'b1', 5), video('b', 'b2', null), video('a', 's1', 200, { kind: 'short', sec: 20 }),
]) };
const prev = { date: '2026-12-25', record: record('2026-11-26', '2026-12-23', [video('a', 'a1', 100, { search: 70 }), video('b', 'b1', 4)]) };
const ctx = { dates: ['2026-12-25', '2027-01-01'], recordOf: (d) => (d === cur.date ? cur.record : null), period };
const render = (c = cur, p = prev) => renderYoutubeResultsSection(c, p, { latestDate: '2026-12-25', stock: [] }).join('\n');

test('記録の選び方: この週の最新と、7 日前に最も近いもの。離れすぎた記録とは比べない', () => {
  assert.deepEqual(pickYoutubeWeek(['2027-01-01', '2026-12-25', '2026-12-18'], period), { current: '2027-01-01', previous: '2026-12-25' });
  assert.deepEqual(pickYoutubeWeek(['2027-01-01', '2026-12-26', '2026-12-16'], period), { current: '2027-01-01', previous: '2026-12-26' });
  assert.deepEqual(pickYoutubeWeek(['2027-01-01', '2026-12-18'], period), { current: '2027-01-01', previous: null });
  assert.deepEqual(pickYoutubeWeek(['2026-12-25', '2027-01-08'], period), { current: null, previous: null });
});

test('節: 再生・視聴時間・検索を前の窓と並べ、値なしは 0 にせず本数で出す', () => {
  const out = render();
  assert.match(out, /計測 youtube-2027-01-01（2026-12-03〜2026-12-30 の 28 日。比べる窓は 2026-11-26〜2026-12-23）/);
  // 60 回×120 秒＋30 回×60 秒＝2.5 時間・平均 100 秒
  assert.match(out, /\| a・通常動画 \| 1→2 \| 100→90 \| 3\.3→2\.5 \| 2:00→1:40 \| 70→30 \|/);
  assert.match(out, /\| Shorts（全資格） \| —→1 \| —→200 \|/);
  assert.match(out, /値なし（API に行が無い）1 本/);
  assert.match(out, /a1（a1）: 100→60（-40）/);
  assert.match(render(cur, null), /前との比較は未取得[\s\S]*\| a・通常動画 \| —→2 \| —→90 \|/);
});

test('判断は 50 回以上の区分だけに求め、空のままなら未完', () => {
  const out = render();
  assert.match(out, /- 判断［a］a・通常動画: \n- 判断［shorts］Shorts（全資格）: \n- 判断できない（28 日の再生が 50 回未満）: b・通常動画 5 回/);
  assert.deepEqual(youtubeSectionGaps(out, ctx).map((g) => /判断 (\S+?)（/.exec(g)?.[1]), ['a', 'shorts']);
});

const filled = (a, s = '続ける — 平均視聴が前と同じ') => render().replace('a・通常動画: \n', `a・通常動画: ${a}\n`).replace('Shorts（全資格）: \n', `Shorts（全資格）: ${s}\n`);

test('続けるは理由だけ、直す・やめるは行き先まで要る。行を消しても通らない', () => {
  assert.deepEqual(youtubeSectionGaps(filled('続ける — 検索が減ったのは試験が終わったため'), ctx), []);
  assert.deepEqual(youtubeSectionGaps(filled('直す — 冒頭で離れる → 振り分け: DN-1006'), ctx), []);
  assert.match(youtubeSectionGaps(filled('やめる — 見られていない'), ctx)[0], /行き先/);
  assert.match(youtubeSectionGaps(filled('続ける'), ctx)[0], /判断 a/);
  assert.match(youtubeSectionGaps(filled('続ける — x').replace(/- 判断［a］.*\n/, ''), ctx)[0], /判断 a/);
  assert.match(youtubeSectionGaps('## 別の節\n', ctx)[0], /節/);
  assert.match(youtubeSectionGaps(filled('続ける — x').replace('youtube-2027-01-01', 'youtube-2026-12-25'), ctx)[0], /対象の週/);
});

test('この週の記録が無いときは未取得と書き、行き先を求める', () => {
  const none = { ...ctx, dates: ['2026-12-25'] };
  const out = render(null, null);
  assert.match(out, /未取得: この週の記録が無い（最新は 2026-12-25/);
  assert.equal(youtubeSectionGaps(out, none).length, 1);
  assert.deepEqual(youtubeSectionGaps(out.replace('行き先: ', '行き先: 定常（次の金曜に取り直す）'), none), []);
});

test('完了検査: 開始週から節を見て、前の週は求めない', () => {
  const files = new Map([
    ['.claude/config/review-wiring.json', JSON.stringify({ cadences: { weekly: { checks: [], procedure: [{ sections: ['YouTube の成績と判断'], since: '2026-W53' }] } } })],
    ['docs/reviews/weekly/2026-W53-review.md', `# 週次レビュー 2026-W53\n\n${render()}`],
    [datasetPath('youtube.analytics', { date: '2027-01-01' }), JSON.stringify(cur.record)],
  ]);
  const reader = { read: (p) => files.get(p) ?? null, list: (d) => [...files.keys()].filter((p) => p.startsWith(`${d}/`)) };
  const due = weeklyReviewCompletion('2026-W53', reader);
  assert.equal(due.expected, 6);
  assert.equal(due.checked, 6);
  assert.equal(due.missing.filter((m) => m.startsWith('YouTube の判断')).length, 2);
  assert.ok(!weeklyReviewCompletion('2026-W52', reader).missing.some((m) => m.includes('YouTube')));
});

test('保管中の動画: 試験の近い順に並べ、全行に推すか保管の理由を求める。行を消しても通らない', () => {
  const publications = [
    { id: 'a/x/youtube.longform', exam: 'a', work: 'x', title: '題A', stocked: true },
    { id: 'b/y/youtube.longform', exam: 'b', work: 'y', title: '題B', stocked: true },
    { id: 'b/z/youtube.longform', exam: 'b', work: 'z', title: '作りかけ', stocked: false },
  ];
  const calendar = { exams: { a: { events: { e: { kind: 'exam', label: '本試験', date: '2027-07-04' }, old: { kind: 'exam', label: '前回', date: '2026-07-05' } } }, b: { events: { e: { kind: 'exam', label: '一次', date: '2027-03-01' } } } } };
  const stock = stockCandidates({ publications, entries: [{ publicationId: 'a/x/youtube.longform', action: 'new', slot: 's', deadline: '2027-06-01' }], slots: [{ id: 's', window: { from: '2027-04', to: '2027-06' } }], calendar, today: '2027-01-02' });
  assert.deepEqual(stock.map((s) => [s.pack, s.next.date, s.next.weeks, s.deadline, s.season]), [['b/y', '2027-03-01', 8, null, null], ['a/x', '2027-07-04', 26, '2027-06-01', '2027-04〜2027-06']]);
  const draft = renderYoutubeResultsSection(cur, prev, { stock }).join('\n');
  assert.match(draft, /保管中の動画 2 本/);
  assert.match(draft, /候補［a\/x］題A（a・本試験 2027-07-04 まで 26 週・期限 2027-06-01・向く時期 2027-04〜2027-06・同じ資格の通常動画の再生 90 回）/);
  const stockOnly = (t) => youtubeSectionGaps(t, ctx).filter((g) => g.startsWith('保管中'));
  assert.equal(stockOnly(draft).length, 2);
  const done = draft.replace(/^(- 候補［b\/y］.*回）): $/m, '$1: 推す — 同じ資格の再生が多い（90 回）: 試験まで 8 週').replace(/^(- 候補［a\/x］.*回）): $/m, '$1: 保管 — 申込の後に出す');
  assert.deepEqual(stockOnly(done), []);
  assert.match(stockOnly(done.replace(/^- 候補［b\/y］.*\n/m, ''))[0], /2 本のうち 1 行/);
  // 台帳を読めなかった下書きを、そのまま完了にしない
  assert.equal(stockOnly(renderYoutubeResultsSection(cur, prev).join('\n')).length, 1);
  // 計測が無い週も候補は選ぶ
  assert.match(renderYoutubeResultsSection(null, null, { stock }).join('\n'), /候補［a\/x］.*再生 — 回）/);
  assert.match(renderYoutubeResultsSection(cur, prev, { stock: [] }).join('\n'), /保管中の動画 0 本/);
});
