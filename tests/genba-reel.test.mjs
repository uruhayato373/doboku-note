// Instagram の「現場の実務」リール: 台本の検査・投稿済みの読み取り・次の 1 本と自動停止の判定
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChannelPlan } from '../scripts/lib/channel-plan.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { checkItem, decideNext, findPosted, loadItem, parseMuseSummary, registryIdOf, weeklyInstagramUsers } from '../scripts/lib/genba-reel.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const real = readDataset(ROOT, 'config.ig-genba-reels');
const policy = { ...real, enabled: true, startOn: '2027-02-01', items: ['a', 'b', 'c', 'd'], trialCount: 4 };
const channel = loadChannelPlan(ROOT).channels.instagram;
const row = (id, over = {}) => ({ id: registryIdOf(id), channel: 'instagram', exam: 'civil-construction-1', format: 'reel', status: 'draft', planSlot: policy.slot, ...over });
const publications = policy.items.map((id) => row(id));
const posted = (folder, day) => ({ folder, post: { status: 'posted', posted: { at: `${day}T00:00:00+09:00` } } });
const report = (startDate, endDate, users) => ({ data: { meta: { startDate, endDate }, rows: users ? [{ sourceMedium: 'instagram / social', activeUsers: users }, { sourceMedium: 'note / referral', activeUsers: 99 }] : [] } });
const decide = (over) => decideNext({ policy, channel, posts: [], publications, reports: [], today: '2027-01-30', ...over });

test('台本は規則に合い、元記事の文が消えた台本・禁止語・字数の外を止める', () => {
  const item = loadItem(ROOT, real.items[0]);
  assert.deepEqual(checkItem(ROOT, item), []);
  const bad = structuredClone(item);
  bad.evidence[0].quote = '元記事に無い文';
  bad.scenes[0].text = ['1級に合格'];
  bad.scenes[1].narration = '短い';
  bad.caption = `別の1行目\n${bad.caption}`;
  const errors = checkItem(ROOT, bad).join('\n');
  for (const want of [/根拠の文が無い/, /使わない語/, /70〜90 字の外/, /1 行目が title と違う/]) assert.match(errors, want);
});

test('Muse の週次まとめから URL を読む。別の題名・URL が割れたものは決めない', () => {
  const body = '| [2027-02-02 リール「型枠、3日たてば外せる？」](https://www.instagram.com/reel/AbC_1-x/) | 62 | 54 |\n| [2027-02-01 カルーセル「別の投稿」](https://www.instagram.com/p/Zzz/) | 1 |';
  assert.equal(parseMuseSummary(body).length, 2);
  assert.deepEqual(findPosted('型枠、3日たてば外せる?', [{ body }]), { date: '2027-02-02', title: '型枠、3日たてば外せる？', permalink: 'https://www.instagram.com/reel/AbC_1-x/' });
  assert.equal(findPosted('無い題名', [{ body }]), null);
  assert.equal(findPosted('型枠、3日たてば外せる？', [{ body }, { body: body.replace('AbC_1-x', 'Other') }]), null);
});

test('土曜に次の火曜の 1 本を入れる。止めている間・承認待ちの間・開始より前は入れない', () => {
  assert.deepEqual(decide({}), { action: 'queue', id: 'a', plannedAt: '2027-02-02T20:30:00+09:00' });
  assert.equal(decide({ policy: { ...policy, enabled: false } }).action, 'stop');
  assert.equal(decide({ today: '2027-01-16' }).action, 'wait');
  const waiting = { folder: 'a', post: { status: 'queued', plannedAt: '2027-02-02T20:30:00+09:00' } };
  assert.equal(decide({ today: '2027-02-06', posts: [waiting] }).warn, false);
  assert.deepEqual(((r) => [r.action, r.warn])(decide({ today: '2027-02-20', posts: [waiting] })), ['wait', true]);
});

test('ほかの投稿で週の上限に達した週は飛ばす。枠の時期を過ぎたら止まる', () => {
  const other = row('x', { status: 'scheduled', publishAt: '2027-02-04T20:30:00+09:00' });
  assert.equal(decide({ publications: [...publications, other] }).plannedAt, undefined);
  assert.equal(decide({ publications: [...publications, other], today: '2027-02-06' }).plannedAt, '2027-02-09T20:30:00+09:00');
  assert.equal(decide({ today: '2027-05-01' }).action, 'stop');
});

test('3 本の後は GA4 の週平均で続けるか決め、届かなければ自動で止まる。本数を出し終えても止まる', () => {
  const posts = [posted('a', '2027-02-02'), posted('b', '2027-02-09'), posted('c', '2027-02-16')];
  const at = (reports) => decide({ posts, reports, today: '2027-02-27' });
  assert.match(at([report('2027-02-05', '2027-02-11', 9)]).reason, /週が足りない/);
  assert.deepEqual(((r) => [r.action, r.warn])(at([report('2027-02-05', '2027-02-11', 4), report('2027-02-12', '2027-02-18', 0)])), ['stop', true]);
  assert.equal(at([report('2027-02-05', '2027-02-11', 4), report('2027-02-12', '2027-02-18', 3)]).id, 'd');
  assert.match(decide({ posts: [...posts, posted('d', '2027-03-02')], today: '2027-03-06' }).reason, /出し終えた/);
});

test('GA4 の週は、始まりが since より前のものと重なる週を足さない', () => {
  const r = weeklyInstagramUsers([report('2027-01-29', '2027-02-04', 50), report('2027-02-06', '2027-02-12', 7), report('2027-02-05', '2027-02-11', 2)], '2027-02-02');
  assert.deepEqual([r.weeks.length, r.average], [1, 2]);
});
