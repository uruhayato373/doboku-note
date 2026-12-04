import test from 'node:test'
import assert from 'node:assert/strict'
import { applyKindleSchedule, buildKindleSchedule, publishQueue, slotWeekStart, weeklyLimitErrors } from '../scripts/lib/kindle-schedule.mjs'

const volume = (id, status = 'ready', date = '2026-11-30') => ({ id, status, plans: [{ action: 'publish', date }] })
const books = () => [
  volume('s-01', 'draft'), volume('b-r0204'), volume('c-05-r0305'), volume('c-04-r0305', 'draft'), volume('i-11'), volume('i-03'),
  volume('c-04-r07', 'in_review'), volume('d-r04', 'in_review'),
  { id: 'c-04', status: 'live', supersededBy: ['c-04-r0305'], plans: [{ action: 'replace-manuscript', date: '2027-03-01' }] },
  { id: 'held', status: 'ready', plans: [] },
]

test('枠の週は日曜始まり', () => {
  assert.equal(slotWeekStart('2026-12-01'), '2026-11-29')
  assert.equal(slotWeekStart('2026-12-06'), '2026-12-06')
})

test('出す順は系列の順（制作中の巻も系列の位置）。予定の無い巻は入れない', () => {
  assert.deepEqual(publishQueue(books()).map((b) => b.id), ['s-01', 'c-04-r0305', 'c-05-r0305', 'b-r0204', 'i-03', 'i-11'])
})

test('建設部門二次は施工計画（c-06）から。科目の中は新しい年度から', () => {
  assert.deepEqual(publishQueue([volume('c-04-r0608'), volume('c-06-r0305'), volume('c-06-r0608')]).map((b) => b.id), ['c-06-r0608', 'c-06-r0305', 'c-04-r0608'])
})

test('測量士は本をまたいで新しい年度の巻から。年度の無い午後は最後', () => {
  assert.deepEqual(publishQueue([volume('s-03'), volume('s-02-r0405'), volume('s-01-r0405'), volume('s-02-r0608'), volume('s-01-r0608')]).map((b) => b.id), ['s-01-r0608', 's-02-r0608', 's-01-r0405', 's-02-r0405', 's-03'])
})

test('年号をまたぐ系列も新しい年度から（令和が平成より先）', () => {
  assert.deepEqual(publishQueue([volume('b-h2628'), volume('b-h29r01'), volume('b-r0204')]).map((b) => b.id), ['b-r0204', 'b-h29r01', 'b-h2628'])
})

test('今週の枠を使い切っていれば翌週の月曜から週 2 冊ずつ。今の本の差し替えは置き換える巻が出た翌週', () => {
  const rows = books()
  const schedule = buildKindleSchedule(rows, '2026-12-01')
  assert.deepEqual([...schedule.publish], [
    ['s-01', '2026-12-07'], ['c-04-r0305', '2026-12-07'], ['c-05-r0305', '2026-12-14'], ['b-r0204', '2026-12-14'], ['i-03', '2026-12-21'], ['i-11', '2026-12-21'],
  ])
  assert.deepEqual([...schedule.followUps], [['c-04', '2026-12-14']])
  applyKindleSchedule(rows, schedule)
  assert.deepEqual(weeklyLimitErrors(rows), [])
})

test('今週の枠が残っていれば今日の予定にする', () => {
  const schedule = buildKindleSchedule([volume('c-04-r0305')], '2026-12-09')
  assert.equal(schedule.publish.get('c-04-r0305'), '2026-12-09')
})

test('週の枠を超える予定を出す', () => {
  const errors = weeklyLimitErrors([volume('d-r01'), volume('d-r02'), volume('d-r03')])
  assert.equal(errors.length, 1)
  assert.match(errors[0], /3 冊/)
})
