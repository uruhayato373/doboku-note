import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHEETS, SOURCES, buildSheet } from '../src/lib/site-checksheet.mjs';

const text = (sheet) => sheet.rows.map((r) => `${r.item} ${r.standard}`).join('\n');

test('取り外しの参考値は部材の面で変わる', () => {
  for (const [face, v] of [['thick', '3.5'], ['thin', '5.0'], ['bottom', '14.0']]) assert.match(text(buildSheet('formwork', { face })), new RegExp(`${v} N/mm²`));
});

test('圧送の時間の限度は外気温 25℃ の境で、配管径は粗骨材で変わる', () => {
  assert.match(text(buildSheet('pumping', { temp: 'le25', agg: '20' })), /打ち終わりまで 2時間以内/);
  assert.match(text(buildSheet('pumping', { temp: 'gt25', agg: '40' })), /打ち終わりまで 1.5時間以内/);
  assert.match(text(buildSheet('pumping', { agg: '40' })), /125A以上/);
});

test('圧接の外観の値は SD490 と熱間押抜法で変わる', () => {
  assert.match(text(buildSheet('splice', { method: 'gas', steel: 'sd345' })), /ふくらみの直径 鉄筋径の1\.4倍以上/);
  assert.match(text(buildSheet('splice', { method: 'gas', steel: 'sd490' })), /ふくらみの直径 鉄筋径の1\.5倍以上/);
  assert.doesNotMatch(text(buildSheet('splice', { method: 'gas', finish: 'push' })), /ふくらみの直径/);
});

test('すべての条件の組合せで、行の根拠が出典にある。未知の値は先頭の選択肢', () => {
  let checked = 0;
  for (const [sheet, def] of Object.entries(SHEETS)) {
    const combos = Object.entries(def.conditions).reduce((acc, [k, c]) => acc.flatMap((a) => Object.keys(c.options).map((o) => ({ ...a, [k]: o }))), [{}]);
    for (const values of combos) {
      for (const r of buildSheet(sheet, values).rows) { assert.ok(SOURCES[r.source], `${sheet} ${r.item}`); checked += 1; }
    }
  }
  assert.ok(checked > 100);
  assert.equal(buildSheet('splice', { method: 'x' }).title, '鉄筋の重ね継手 確認票');
});
