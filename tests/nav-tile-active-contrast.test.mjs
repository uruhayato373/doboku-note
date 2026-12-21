// A タイル（.nav-tile）を押している間の補足の文字の濃さ（DN-1517）。
// 押下の面は資格色 12%（--fade）で、補足の文字（--ink-muted）のままだと明 4.18・暗 4.16 まで下がり 4.5 を割った。
// 押下中だけ --ink-muted を --ink-body へ差し替えるので、その規則が消えないこと、
// 差し替え先が両テーマで押下の面より十分濃いことを確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/globals.css', import.meta.url), 'utf8');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = ([r, g, b]) => {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, pa) => a.map((v, i) => v * pa + b[i] * (1 - pa));

test('押下中の .nav-tile は補足の文字を --ink-body へ差し替える', () => {
  assert.match(css, /\.nav-tile:active\s*\{[^}]*--ink-muted:\s*var\(--ink-body\)/);
});

test('差し替え先の --ink-body は、どの資格色の押下の面（12%）でも 4.5 以上', () => {
  const tokens = (block) => Object.fromEntries([...block.matchAll(/--(paper|ink-body):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], hex(m[2])]));
  const light = tokens(css.slice(css.indexOf('--ink: #181a1f') - 400, css.indexOf('--ink: #181a1f') + 400));
  const dark = tokens(css.slice(css.indexOf('--ink: #ececea') - 400, css.indexOf('--ink: #ececea') + 400));
  assert.ok(light.paper && light['ink-body'] && dark.paper && dark['ink-body'], '明暗の --paper・--ink-body を読めない');
  // 資格色の代表（最も明るい黄系・最も暗い紺系）と accent で、最も厳しい面を作る
  const keys = ['#f59e0b', '#eab308', '#1e3a8a', '#2a5f96', '#93b8e0', '#dc2626', '#16a34a'].map(hex);
  for (const [name, t] of [['明', light], ['暗', dark]]) {
    const worst = Math.min(...keys.map((k) => ratio(t['ink-body'], mix(k, t.paper, 0.12))));
    assert.ok(worst >= 4.5, `${name}: ${worst.toFixed(2)}`);
  }
});
