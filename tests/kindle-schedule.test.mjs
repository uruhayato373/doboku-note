import test from 'node:test'
import assert from 'node:assert/strict'
import { applyKindleSchedule, buildKindleSchedule, publishQueue, slotWeekStart, weeklyLimitErrors } from '../scripts/lib/kindle-schedule.mjs'

const volume = (id, status = 'ready', date = '2026-11-30') => ({ id, status, plans: [{ action: 'publish', date }] })
const books = () => [
  volume('b-r06'), volume('c-05-r07'), volume('c-04-r03'), volume('c-04-r06'), volume('e-02-h26', 'draft'),
  volume('c-04-r07', 'in_review'), volume('d-r04', 'in_review'),
  { id: 'c-04', status: 'live', supersededBy: ['c-04-r03', 'c-04-r06', 'c-04-r07'], plans: [{ action: 'replace-manuscript', date: '2027-03-01' }] },
]

test('枠の週は日曜始まり', () => {
  assert.equal(slotWeekStart('2026-12-01'), '2026-11-29')
  assert.equal(slotWeekStart('2026-12-06'), '2026-12-06')
})

test('出す順は建設部門二次（科目ごとに新しい年度から）が先、制作中は最後', () => {
  assert.deepEqual(publishQueue(books()).map((b) => b.id), ['c-04-r06', 'c-04-r03', 'c-05-r07', 'b-r06', 'e-02-h26'])
})

test('年号をまたぐ系列も新しい年度から（令和が平成より先）', () => {
  assert.deepEqual(publishQueue([volume('b-h29'), volume('b-r01'), volume('b-r06')]).map((b) => b.id), ['b-r06', 'b-r01', 'b-h29'])
})

test('今週の枠を使い切っていれば翌週の月曜から週 2 冊ずつ。今の本の差し替えは置き換える巻が出た翌週', () => {
  const rows = books()
  const schedule = buildKindleSchedule(rows, '2026-12-01')
  assert.deepEqual([...schedule.publish], [
    ['c-04-r06', '2026-12-07'], ['c-04-r03', '2026-12-07'], ['c-05-r07', '2026-12-14'], ['b-r06', '2026-12-14'], ['e-02-h26', '2026-12-21'],
  ])
  assert.deepEqual([...schedule.followUps], [['c-04', '2026-12-14']])
  applyKindleSchedule(rows, schedule)
  assert.deepEqual(weeklyLimitErrors(rows), [])
})

test('今週の枠が残っていれば今日の予定にする', () => {
  const schedule = buildKindleSchedule([volume('c-04-r06')], '2026-12-09')
  assert.equal(schedule.publish.get('c-04-r06'), '2026-12-09')
})

test('週の枠を超える予定を出す', () => {
  const errors = weeklyLimitErrors([volume('d-r01'), volume('d-r02'), volume('d-r03')])
  assert.equal(errors.length, 1)
  assert.match(errors[0], /3 冊/)
})
