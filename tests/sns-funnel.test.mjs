import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnsFunnel, buildSnsStages, groupByQualificationType, usersCell } from '../scripts/lib/sns-funnel.mjs';

const input = (campaigns, clicks = []) => ({ campaigns, clicks, xNames: new Set(['x-a', 'both', 'x-unpublished']), videoNames: new Set(['pack-a', 'both']) });

test('共有プロフィール・媒体の重複は投稿へ割り振らず、定義済みで行の無いものは 0 にしない', () => {
  const r = buildSnsFunnel(input(
    [{ campaign: 'x-a', sessions: 5 }, { campaign: 'pack-a', sessions: 3 }, { campaign: 'both', sessions: 1 }, { campaign: 'bio-link', sessions: 9 }, { campaign: 'ig-entry-w01', sessions: 2 }, { campaign: '(organic)', sessions: 100 }],
    [{ campaign: 'x-a', eventCount: 2 }],
  ));
  assert.deepEqual(r.rows.map((x) => [x.group, x.campaign, x.sessions, x.noteClicks]), [
    ['ambiguous', 'both', 1, 0], ['instagram', 'ig-entry-w01', 2, 0], ['instagram-shared', 'bio-link', 9, 0], ['x', 'x-a', 5, 2], ['youtube', 'pack-a', 3, 0],
  ]);
  assert.equal(r.definedWithoutRows, 1);
});

test('同じキャンペーンの行が 2 つあれば止める', () => {
  assert.throws(() => buildSnsFunnel(input([{ campaign: 'x-a', sessions: 1 }, { campaign: 'x-a', sessions: 1 }])), /二重/);
});

const meta = new Map([['x-a', { qualification: 'civil-construction-1', type: 'question', firstDate: '2026-12-01' }], ['x-late', { qualification: 'civil-construction-1', type: 'question', firstDate: '2027-01-08' }], ['ig-entry-w01', { qualification: 'civil-construction-1', type: 'instagram', firstDate: null }]]);
const ev = (sessionCampaignName, eventName, eventCount) => ({ sessionCampaignName, eventName, eventCount });

test('訪問と教材クリックの間の段を数え、資格×型は訪問と回数だけを足す', () => {
  const rows = [{ group: 'x', campaign: 'x-a', sessions: 10 }, { group: 'x', campaign: 'x-late', sessions: 2 }, { group: 'x-shared', campaign: 'x-profile', sessions: 4 }];
  const r = buildSnsStages({ rows, events: [ev('x-a', 'quiz_start', 3), ev('x-a', 'answer_reveal', 4), ev('x-a', 'tool_complete', 1), ev('x-a', 'body_link_click', 2)], meta, endDate: '2026-12-24' });
  assert.deepEqual([r[0].stages['演習'], r[0].stages['自己点検（ツール）'], r[0].stages['次の節・ページへ'], r[0].stages['教材クリック']], [7, 1, 2, 0]);
  assert.equal(r[0].dateMismatch, false);
  assert.equal(r[1].dateMismatch, true, '予定日より前の流入は配信日ずれ');
  assert.equal(r[2].qualification, '不明');
  const g = groupByQualificationType(r);
  assert.deepEqual(g.map((x) => [x.type, x.campaigns, x.sessions, x.stages['演習']]), [['question', 2, 12, 7], ['不明', 1, 4, 0]]);
});

test('同じ作品の複数の形式（カルーセルとリール）は 1 つのキャンペーンにまとまり、二重に数えない。イベントが取れないときは 0 にしない', () => {
  const rows = buildSnsFunnel(input([{ campaign: 'ig-entry-w01', sessions: 6 }])).rows;
  assert.equal(rows.length, 1, '形式は utm_campaign で分けられない');
  assert.throws(() => buildSnsStages({ rows, events: [ev('ig-entry-w01', 'quiz_start', 1), ev('ig-entry-w01', 'quiz_start', 1)], meta, endDate: '2026-12-24' }), /二重/);
  const r = buildSnsStages({ rows, events: null, meta, endDate: '2026-12-24' });
  assert.equal(r[0].stages['演習'], null);
  assert.equal(groupByQualificationType(r)[0].stages['演習'], null);
});

test('X のプロフィールのリンクは、Instagram の共有リンクと分ける', () => {
  const r = buildSnsFunnel(input([{ campaign: 'x-profile', sessions: 3 }, { campaign: 'bio-link', sessions: 1 }]));
  assert.deepEqual(r.rows.map((x) => x.group), ['instagram-shared', 'x-shared']);
});

const usersOf = (campaigns) => groupByQualificationType(buildSnsStages({ rows: buildSnsFunnel(input(campaigns)).rows, events: [], meta, endDate: '2026-12-24' }));

test('利用者の列が無い保存データは未取得にし、0 人は 0 のまま出す', () => {
  assert.equal(usersCell(usersOf([{ campaign: 'x-a', sessions: 5 }])[0]), '未取得');
  assert.equal(usersCell(usersOf([{ campaign: 'x-a', sessions: 0, activeUsers: 0 }])[0]), '0');
});

test('キャンペーンをまたぐ利用者は延べと断り、GA4 の重複なしの値があればそれを使う', () => {
  const meta2 = new Map([['x-a', meta.get('x-a')], ['pack-a', meta.get('x-a')]]);
  const rows = buildSnsFunnel(input([{ campaign: 'x-a', sessions: 5, activeUsers: 4 }, { campaign: 'pack-a', sessions: 3, activeUsers: 3 }])).rows;
  const [g] = groupByQualificationType(buildSnsStages({ rows, events: [], meta: meta2, endDate: '2026-12-24' }));
  assert.deepEqual([g.campaigns, g.names.sort(), usersCell(g)], [2, ['pack-a', 'x-a'], '延べ 7']);
  assert.equal(usersCell(g, 5), '5');
  assert.equal(usersCell(g, null), '未取得');
});

test('1 つでも利用者が欠けた組は、残りだけを足さない', () => {
  const rows = [{ group: 'x', campaign: 'x-a', sessions: 1, users: 1 }, { group: 'x', campaign: 'x-late', sessions: 1, users: null }];
  const [g] = groupByQualificationType(buildSnsStages({ rows, events: [], meta, endDate: '2026-12-24' }));
  assert.equal(usersCell(g), '未取得');
});
