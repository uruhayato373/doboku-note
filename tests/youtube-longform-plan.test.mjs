import test from 'node:test';
import assert from 'node:assert/strict';
import { joinLongformPlan, loadLongformPlan, loadPlanAudit } from '../scripts/lib/youtube-longform-plan.mjs';
import { auditLongformPlan, cycleCapacity, inventoryState, mondayOf, scriptQueue, slotProblems, summarizeInventory, weekLimit, shortsSlotFill } from '../scripts/lib/youtube-longform-audit.mjs';
import { ConfigChannelAnnualPlan } from '../scripts/lib/dataset-schemas-content.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
const root = REPO_ROOT;
const period = { start: '2026-10', end: '2027-09' };
const pub = { id: 'q/work/youtube.longform', exam: 'q', work: 'work', title: '動画', status: 'qa_passed' };
const entry = { id: 'finish', exam: 'q', publicationId: pub.id, action: 'finish', priority: 'P1', note: '図を確認' };

test('企画は日付を持たず、日付は台帳の予約と公開実績からだけ出す（JST）', () => {
  const plan = { entries: [entry] };
  const original = structuredClone(plan);
  const idea = joinLongformPlan(plan, [pub], period).rows[0];
  assert.deepEqual([idea.actual, idea.date, idea.deadline], [null, null, null]);
  const scheduled = { ...pub, status: 'scheduled', publishAt: '2026-10-25T23:00:00Z' };
  const row = joinLongformPlan(plan, [scheduled], period).rows[0];
  assert.equal(row.date, '2026-10-26');
  const published = { ...scheduled, status: 'published', platform: { publishedAt: '2026-10-26T23:00:00Z' } };
  assert.equal(joinLongformPlan(plan, [published], period).rows[0].date, '2026-10-27');
  assert.deepEqual(plan, original);
});
test('公開IDの参照切れ・資格混同・重複制作は失敗する', () => {
  assert.throws(() => joinLongformPlan({ entries: [entry] }, [], period), /参照不整合/);
  assert.throws(() => joinLongformPlan({ entries: [{ ...entry, exam: 'other' }] }, [pub], period), /参照不整合/);
  assert.throws(() => joinLongformPlan({ entries: [entry, { ...entry, id: 'duplicate' }] }, [pub], period), /重複/);
});
test('再案内は公開日を上書きせず、元動画の公開前は保留する', () => {
  const reuse = { ...entry, action: 'reuse', target: '2027-04-09' };
  const b = joinLongformPlan({ entries: [reuse] }, [{ ...pub, status: 'scheduled', publishAt: '2026-10-25T11:00:00Z' }], period);
  assert.equal(b.rows.find((r) => r.action === 'reuse').date, '2027-04-09');
  assert.match(b.rows.find((r) => r.action === 'reuse').warning, /未公開/);
  assert.equal(b.rows.find((r) => r.action === 'scheduled').date, '2026-10-25');
});
test('停止・失敗を公開準備完了として扱わず、未配分の動画も隠さない', () => {
  for (const status of ['stopped', 'failed', 'qa_blocked']) assert.match(joinLongformPlan({ entries: [entry] }, [{ ...pub, status }], period).rows[0].warning, /保留/);
  assert.equal(joinLongformPlan({ entries: [] }, [pub], period).rows[0].action, 'unplanned');
});
test('期限のある企画は、期限を過ぎるか、21 日を切って保管に入っていなければ注意を出す。保管に入れば消える', () => {
  const due = { ...entry, deadline: '2026-11-20' };
  const warn = (p, today) => joinLongformPlan({ entries: [due] }, [p], period, today).rows[0].warning;
  assert.equal(warn(pub, '2026-10-29'), null);
  assert.match(warn(pub, '2026-10-31'), /21 日を切って/);
  assert.equal(warn({ ...pub, stocked: true }, '2026-10-31'), null);
  assert.match(warn({ ...pub, stocked: true }, '2026-11-21'), /期限を過ぎた/);
  assert.equal(warn({ ...pub, status: 'scheduled', publishAt: '2026-11-19T03:00:00Z' }, '2026-11-21'), null);
});
test('一覧の並び: 予約・公開の日付順 → 保管中 → 期限の近い企画 → 優先度', () => {
  const e = (id, extra = {}) => ({ id, exam: 'q', publicationId: `q/${id}/youtube.longform`, action: 'new', priority: 'P2', note: 'メモ', ...extra });
  const p = (id, extra = {}) => ({ ...pub, id: `q/${id}/youtube.longform`, work: id, ...extra });
  const plan = { entries: [e('idea-p3', { priority: 'P3' }), e('idea-p1', { priority: 'P1' }), e('due', { deadline: '2027-06-01' }), e('stocked'), e('booked')] };
  const pubs = [p('idea-p3'), p('idea-p1'), p('due'), p('stocked', { stocked: true }), p('booked', { status: 'scheduled', publishAt: '2027-01-19T03:15:00Z' })];
  assert.deepEqual(joinLongformPlan(plan, pubs, period, '2026-12-27').rows.map((r) => r.id), ['booked', 'stocked', 'due', 'idea-p1', 'idea-p3']);
});
test('企画に日付を書く・同じ企画ID・試験日の複製・棚の本数を型で拒否する', () => {
  const p = readDataset(root, 'config.channel-annual-plan');
  assert.equal(ConfigChannelAnnualPlan.safeParse(p).success, true);
  for (const extra of [{ target: '2027-03-01' }, { start: '2027-03-01' }, { ready: '2027-03-01' }]) {
    assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, entries: [{ ...p.entries[0], ...extra }] }).success, false, JSON.stringify(extra));
  }
  assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, entries: [{ ...p.entries[0], deadline: '2027-03-01' }] }).success, true);
  assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, entries: [{ ...p.entries[0], action: 'reuse' }] }).success, false, '再案内は日付が要る');
  assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, slots: [{ ...p.slots[0], count: 2 }, ...p.slots.slice(1)] }).success, false);
  assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, entries: [p.entries[0], p.entries[0]] }).success, false);
  assert.equal(ConfigChannelAnnualPlan.safeParse({ ...p, examDates: {} }).success, false);
});
test('実台帳の通常動画を全件表示し、活動中の動画に未配分を残さない。期間は年間台帳から取得', () => {
  const b = loadLongformPlan(root, '2026-10-11');
  assert.ok(b.inventory >= 20);
  assert.equal(new Set(b.rows.filter((r) => r.publicationId).map((r) => r.publicationId)).size, b.inventory);
  // 停止した公開も履歴として表示するが、次の制作日を決める対象にはしない。
  assert.equal(b.rows.filter((r) => r.action === 'unplanned' && r.status !== 'stopped').length, 0);
  for (const r of b.rows.filter((r) => r.action === 'unplanned' && r.status === 'stopped')) {
    assert.equal(r.actual, null);
    assert.match(r.warning, /保留/);
  }
  assert.deepEqual(b.period, readDataset(root, 'config.annual-roadmap').period);
  console.log(`通常動画: 対象 ${b.inventory} / 照合 ${new Set(b.rows.filter((r) => r.publicationId).map((r) => r.publicationId)).size}`);
});

const cycle = { window: { from: '2026-11', to: '2027-10' }, enforceFrom: '2026-11-16', reviewAt: '2027-02-05', weeklyMax: 2, peakWeeklyMax: 3, peaks: [{ window: { from: '2026-12', to: '2026-12' }, why: '山場' }] };
const reason = { reader: '読者', harm: 'A', value: '価値', demand: '未検証', evidence: ['docs/x.md:1'], next: '次' };
const slot = { id: 's', exam: 'q', format: 'f', title: '枠', role: 'attract', window: { from: '2026-11', to: '2026-12' }, anchors: ['first'], primaryCta: { kind: 'note-magazine', targets: ['t'] }, reuse: 'new', reuseNote: '新規', reason };
const row = { id: 'a', exam: 'q', action: 'new', title: '企画', slot: 's', priority: 'P1', note: 'メモ' };
const input = (over = {}) => ({
  plan: { cycle, slots: [slot], entries: [row] }, publications: [], revisions: [],
  formats: [{ id: 'f', status: 'active', ctaKinds: ['note-magazine'], decision: null }],
  calendar: { exams: { q: { events: { first: { date: '2026-07-05', kind: 'exam' } } } } },
  exists: () => true, hasTarget: () => true, ...over,
});
const audit = (over, today = '2026-11-16') => auditLongformPlan(input(over), today);

test('計画どおりなら違反 0 件で、対象数と実検査数を返す', () => {
  const r = audit();
  assert.deepEqual([r.errors, r.targets, r.checked, r.planned], [[], 1, 1, 1]);
  assert.equal(r.capacity, cycleCapacity(cycle));
});
test('計画にない動画を止める。上限を数え始める前の公開は既存の資産として通す', () => {
  const stray = { id: 'q/x/youtube.longform', exam: 'q', status: 'scheduled', publishAt: '2026-11-20T11:30:00Z' };
  assert.match(audit({ publications: [stray] }).errors.join(), /計画にない動画/);
  const old = { ...stray, status: 'published', platform: { publishedAt: '2026-11-03T11:30:00Z' } };
  assert.deepEqual(audit({ publications: [old] }).errors, []);
  assert.equal(audit({ publications: [{ ...stray, status: 'stopped' }] }).errors.length, 0);
});
test('棚なしの企画・資格違いを止める。企画の本数は縛らない', () => {
  const plan = (entries, slots = [slot]) => ({ plan: { cycle, slots, entries } });
  const many = audit(plan([1, 2, 3, 4, 5].map((n) => ({ ...row, id: `e${n}` }))));
  assert.deepEqual([many.errors, many.warnings, many.planned], [[], [], 5], '同じ棚に何本あっても、日付が無いので週の上限にも掛からない');
  assert.match(audit(plan([{ ...row, slot: undefined }])).errors.join(), /枠に入っていない/);
  assert.match(audit(plan([{ ...row, exam: 'other' }])).errors.join(), /枠と資格が違う/);
});
test('週の上限は改訂版も数え、山場の週だけ増やす', () => {
  // 週の上限は、公開・予約した本数だけで数える（企画は日付を持たない・2026-12-27）
  const booked = (days) => {
    const entries = days.map((d, i) => ({ ...row, id: `r${i}`, publicationId: `q/r${i}/youtube.longform` }));
    return { plan: { cycle, slots: [slot], entries }, publications: entries.map((e, i) => ({ id: e.publicationId, exam: 'q', status: 'scheduled', publishAt: `${days[i]}T03:15:00Z` })) };
  };
  assert.match(audit(booked(['2026-11-17', '2026-11-19', '2026-11-20'])).errors.join(), /週の上限の超過: 2026-11-16 の週 3 本/);
  assert.deepEqual(audit(booked(['2026-12-08', '2026-12-09', '2026-12-10'])).errors, [], '山場の週は 3 本まで');
  const base = { id: 'q/y/youtube.longform', exam: 'q', status: 'published', platform: { publishedAt: '2026-10-10T11:00:00Z' } };
  const revision = { id: `${base.id}.v2`, revisionOf: base.id, exam: 'q', status: 'scheduled', publishAt: '2026-11-18T11:30:00Z' };
  const old = { ...row, id: 'old', publicationId: base.id, slot: undefined };
  const two = booked(['2026-11-17', '2026-11-20']);
  assert.match(audit({ publications: [base, ...two.publications], revisions: [revision], plan: { cycle, slots: [slot], entries: [old, ...two.plan.entries] } }).errors.join(), /週の上限の超過/);
  assert.match(audit({ publications: [base], revisions: [revision], plan: { cycle, slots: [slot], entries: [row] } }).errors.join(), /計画にない改訂版/);
  assert.equal(mondayOf('2026-11-22'), '2026-11-16');
  assert.equal(weekLimit(cycle, '2026-11-30'), 2);
  assert.equal(weekLimit(cycle, '2026-12-07'), 3);
});
test('枠の参照切れを止め、未採用の型は違反でなく採否待ちに出す', () => {
  assert.match(audit({ formats: [] }).errors.join(), /型が無い/);
  assert.match(audit({ formats: [{ id: 'f', status: 'rejected', ctaKinds: [], decision: null }] }).errors.join(), /やらないと決めた型/);
  assert.match(audit({ formats: [{ id: 'f', status: 'active', ctaKinds: ['links-hub'], decision: null }] }).errors.join(), /取らない主 CTA/);
  assert.match(audit({ hasTarget: () => false }).errors.join(), /主 CTA の宛先が無い/);
  assert.match(audit({ exists: () => false }).errors.join(), /根拠の文書が無い/);
  assert.match(audit({ calendar: { exams: { q: { events: {} } } } }).errors.join(), /試験日程に無い行事/);
  const r = audit({ formats: [{ id: 'f', status: 'proposed', ctaKinds: ['note-magazine'], decision: 'DN-0600' }] });
  assert.deepEqual(r.errors, []);
  assert.match(r.pending[0], /DN-0600/);
});
test('見直し日を過ぎたら要対応に出す。壁時計では違反にしない', () => {
  const r = audit({}, '2027-02-06');
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /見直し日/.test(w)));
});
test('棚の時期は目安: 出した日が外でも何も言わない。期限のある企画だけ、遅れを要対応に出す（2026-12-27）', () => {
  const id = 'q/a/youtube.longform';
  const run = (entry, pub, today) => audit({ plan: { cycle, slots: [slot], entries: [{ ...row, publicationId: id, ...entry }] }, publications: [{ id, exam: 'q', status: 'qa_passed', ...pub }] }, today);
  const outside = run({}, { status: 'scheduled', publishAt: '2027-08-03T03:15:00Z' }, '2027-01-31');
  assert.deepEqual([outside.errors, outside.warnings], [[], []]);
  assert.deepEqual(run({}, {}, '2027-01-31').warnings, [], '期限の無い企画は、いつまで作っていても遅れにしない');
  const due = { deadline: '2027-01-20' };
  assert.deepEqual(run(due, {}, '2026-12-29').warnings, []);
  assert.match(run(due, {}, '2026-12-30').warnings.join(), /期限まで 21 日を切って保管に入っていない/);
  assert.deepEqual(run(due, { stocked: true }, '2026-12-30').warnings, []);
  assert.match(run(due, { stocked: true }, '2027-01-21').warnings.join(), /期限を過ぎた/);
  assert.match(run(due, { status: 'scheduled', publishAt: '2027-01-25T03:15:00Z' }, '2026-12-30').warnings.join(), /期限より後の公開/);
  assert.deepEqual(run(due, {}, '2027-01-21').errors, [], '壁時計では違反にしない');
});
test('棚卸しは実体が消えた停止行を公開に数えず、未制作の企画も数える', () => {
  assert.equal(inventoryState({ status: 'stopped', platform: { privacy: 'public' } }), 'stopped');
  assert.equal(inventoryState({ status: 'qa_passed', media: { video: 'v' } }), 'stock');
  // 承認だけでは YouTube に予約が入っていない。予約済みに数えない（DN-1066）
  assert.equal(inventoryState({ status: 'approved', media: { video: 'v' } }), 'stock');
  assert.equal(inventoryState({ status: 'scheduled', media: { video: 'v' } }), 'scheduled');
  assert.equal(inventoryState({ status: 'qa_passed', media: {} }), 'unbuilt');
  const t = summarizeInventory([{ exam: 'q', intent: 'howto', status: 'published' }], [{ exam: 'q', action: 'new', title: '企画' }]);
  assert.deepEqual(t.map((r) => [r.type, r.published, r.unbuilt]), [['howto', 1, 0], ['企画のみ', 0, 1]]);
});
test('関門の判定: 計画にない動画と棚なしを返し、棚の時期の外・改訂版・上限の開始前は通す', () => {
  const plan = { cycle, slots: [slot], entries: [{ ...row, publicationId: 'p' }, { ...row, id: 'old', slot: undefined, publicationId: 'o' }] };
  assert.deepEqual(slotProblems(plan, { id: 'p' }).problems, []);
  assert.deepEqual(slotProblems(plan, { id: 'p' }, '2027-05-01').problems, [], '棚の時期は目安で、出す日を縛らない');
  assert.match(slotProblems(plan, { id: 'none' }).problems[0], /計画にない動画/);
  assert.deepEqual(slotProblems(plan, { id: 'p.v2', revisionOf: 'p' }).problems, []);
  assert.deepEqual(slotProblems(plan, { id: 'o' }, '2026-11-01').problems, []);
  assert.match(slotProblems(plan, { id: 'o' }).problems[0], /枠に入っていない/);
});
test('実際の計画と台帳で違反 0 件。成功指標に登録者数を入れず、2027 年度の試験日を写さない', () => {
  const { plan, audit: r, inventory } = loadPlanAudit(root, '2026-11-06');
  assert.ok((plan.cycle.rebuildUntil || r.targets > 0) && r.checked === r.targets, `対象 ${r.targets} / 照合 ${r.checked}`);
  assert.deepEqual(r.errors, []);
  assert.ok(inventory.length > 0);
  assert.ok(plan.metrics.notSuccess.includes('登録者数'));
  assert.deepEqual(plan.metrics.primary, ['youtubeCampaignClicks', 'averageViewPercentage']);
  assert.ok(plan.cycle.reviewAt > plan.updatedAt);
  for (const s of plan.slots) for (const k of ['reader', 'harm', 'value', 'demand', 'next']) assert.ok(s.reason[k]);
  assert.doesNotMatch(JSON.stringify(plan.slots), /2027-\d{2}-\d{2}/);
  console.log(`年間の枠: 対象 ${r.targets} / 照合 ${r.checked} / 枠 ${r.slots} / 本数 ${r.planned} / 週の上限の合計 ${r.capacity}`);
});

test('ショートは親の枠の上限まで。枠の無い親からは作らない', () => {
  const plan = {
    slots: [{ id: 'a', shorts: { count: 1 } }, { id: 'b' }],
    entries: [
      { publicationId: 'x/one/youtube.longform', slot: 'a', action: 'finish' },
      { publicationId: 'x/two/youtube.longform', slot: 'b', action: 'finish' },
    ],
  };
  assert.deepEqual(shortsSlotFill(plan, [{ pack: 'x/one', key: 'k1' }]), { fill: { a: 1 }, errors: [], warnings: [] });
  assert.match(shortsSlotFill(plan, [{ pack: 'x/one', key: 'k1' }, { pack: 'x/one', key: 'k2' }]).errors.join(), /枠の超過/);
  assert.match(shortsSlotFill(plan, [{ pack: 'x/two', key: 'k1' }]).errors.join(), /割り当てが無い/);
  assert.match(shortsSlotFill(plan, [{ pack: 'x/none', key: 'k1' }]).errors.join(), /割り当てが無い/);
  const stocked = shortsSlotFill(plan, [{ pack: 'x/two', key: 'k1', stocked: true }]);
  assert.deepEqual(stocked.errors, []);
  assert.match(stocked.warnings.join(), /割り当てが無い/);
});

test('主CTAがサイト記事の動画は targetPath で枠の宛先と照合する', () => {
  const path = 'content/site/civil-practice/construction-inspection-types/article.mdx';
  const siteSlot = { ...slot, primaryCta: { kind: 'site-article', targets: [path] } };
  const pub = (targetPath) => ({ id: 'q/a/youtube.longform', exam: 'q', status: 'qa_passed', primaryCta: { kind: 'site-article', targetPath } });
  const run = (targetPath) => auditLongformPlan(input({
    plan: { cycle, slots: [siteSlot], entries: [{ ...row, publicationId: 'q/a/youtube.longform' }] },
    publications: [pub(targetPath)],
    formats: [{ id: 'f', status: 'active', ctaKinds: ['site-article'], decision: null }],
  }), '2026-11-16');
  assert.ok(!run(path).warnings.some((w) => w.includes('主 CTA を枠に合わせる')), '枠の宛先と同じ記事なら注意を出さない');
  assert.ok(run('content/site/civil-practice/other/article.mdx').warnings.some((w) => w.includes('主 CTA を枠に合わせる')), '枠に無い記事なら注意を出す');
});

test('台本待ちは公開行の無い企画と QA で止まった行を、期限のある企画 → 優先度の順に出す（DN-1069）', () => {
  const e = (id, extra = {}) => ({ ...row, id, ...extra });
  const plan = { entries: [
    e('p3', { priority: 'P3' }),
    e('p1'),
    e('due-far', { priority: 'P3', deadline: '2027-06-01' }),
    e('due-near', { priority: 'P2', deadline: '2026-12-05' }),
    e('built', { publicationId: 'q/built/youtube.longform' }),
    e('blocked', { priority: 'P2', publicationId: 'q/blocked/youtube.longform' }),
    e('reuse', { action: 'reuse', target: '2026-11-01' }),
  ] };
  const pubs = [{ id: 'q/built/youtube.longform', status: 'qa_passed' }, { id: 'q/blocked/youtube.longform', status: 'qa_blocked' }];
  const q = scriptQueue(plan, pubs, '2026-11-16');
  assert.deepEqual(q.map((r) => [r.id, r.state, r.overdue]), [['due-near', 'script', true], ['due-far', 'script', false], ['p1', 'script', false], ['blocked', 'qa-blocked', false], ['p3', 'script', false]]);
});

test('企画だけのパックを台帳に登録した下書きの行は、台本ができるまで台本待ちに残る（2026-11-23）', () => {
  const e = (id, extra = {}) => ({ ...row, id, ...extra });
  const plan = { entries: [
    e('idea', { publicationId: 'q/idea/youtube.longform' }),
    e('written', { publicationId: 'q/written/youtube.longform' }),
  ] };
  const pubs = [{ id: 'q/idea/youtube.longform', status: 'draft' }, { id: 'q/written/youtube.longform', status: 'draft' }];
  const hasScript = (id) => id === 'q/written/youtube.longform';
  assert.deepEqual(scriptQueue(plan, pubs, '2026-11-23', { hasScript }).map((r) => [r.id, r.state]), [['idea', 'script']]);
  assert.deepEqual(scriptQueue(plan, pubs, '2026-11-23').map((r) => r.id), ['idea', 'written'], '確かめる手段を渡さなければ下書きを落とさない');
});

test('ショートの決まり: 親が公開・予約に進んでから、1 本につき上限まで。枠の外は試行の上限まで', () => {
  const plan = {
    shortsRule: { parentStatus: ['published', 'scheduled'], perLongform: 2, trial: { max: 3 } },
    slots: [{ id: 'a', shorts: { count: 1 } }],
    entries: [{ publicationId: 'x/slotted/youtube.longform', slot: 'a', action: 'finish' }],
  };
  const pubs = [
    { id: 'x/live/youtube.longform', status: 'published' },
    { id: 'x/rev/youtube.longform.fix', revisionOf: 'x/rev/youtube.longform', status: 'scheduled' },
    { id: 'x/draft/youtube.longform', status: 'qa_passed' },
    { id: 'x/slotted/youtube.longform', status: 'published' },
  ];
  const ok = shortsSlotFill(plan, [{ pack: 'x/live', key: 'k1' }, { pack: 'x/live', key: 'k2' }, { pack: 'x/rev', key: 'k1' }, { pack: 'x/slotted', key: 'k1' }], pubs);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.trial, 3);
  assert.deepEqual(ok.fill, { a: 1 });
  assert.match(shortsSlotFill(plan, [{ pack: 'x/draft', key: 'k1' }], pubs).errors.join(), /在庫に進んでいない/);
  // 在庫まで作ってよい親の状態（stockParentStatus）を決めれば、内容QAの合格の親から在庫を作れる（公開は liveParents が止める・2026-11-11）
  const stockPlan = { ...plan, shortsRule: { ...plan.shortsRule, stockParentStatus: ['qa_passed', 'approved', 'scheduled', 'published'] } };
  assert.deepEqual(shortsSlotFill(stockPlan, [{ pack: 'x/draft', key: 'k1' }], pubs).errors, []);
  assert.match(shortsSlotFill(plan, [1, 2, 3].map((n) => ({ pack: 'x/live', key: `k${n}` })), pubs).errors.join(), /1 本あたりのショートの超過/);
  assert.match(shortsSlotFill(plan, [{ pack: 'x/live', key: 'k1' }, { pack: 'x/live', key: 'k2' }, { pack: 'x/rev', key: 'k1' }, { pack: 'x/rev', key: 'k2' }], pubs).errors.join(), /試行の超過/);
  assert.match(shortsSlotFill(plan, [{ pack: 'x/slotted', key: 'k1' }, { pack: 'x/slotted', key: 'k2' }], pubs).errors.join(), /枠の超過/);
  assert.deepEqual(shortsSlotFill(plan, [{ pack: 'x/draft', key: 'k1', stocked: true }], pubs).errors, []);
});

test('在庫の前倒しの期間は、週の上限を frontLoad にする（2026-11-12）', async () => {
  const { inFrontLoad } = await import('../scripts/lib/youtube-longform-audit.mjs');
  const cycle = { weeklyMax: 2, peakWeeklyMax: 3, peaks: [], frontLoad: { from: '2026-11-13', to: '2027-01-31', weeklyMax: 14 } };
  assert.equal(inFrontLoad(cycle, '2026-11-12'), false);
  assert.equal(inFrontLoad(cycle, '2026-11-13'), true);
  assert.equal(weekLimit(cycle, '2026-11-09'), 14, '期間に掛かる週');
  assert.equal(weekLimit(cycle, '2027-02-01'), 2);
});
