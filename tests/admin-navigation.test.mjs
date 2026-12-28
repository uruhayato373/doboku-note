import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sidebarErrors } from '../scripts/lib/domains.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

/**
 * DN-0103 Phase 01: admin ナビの channel-registry 契約を固定する。
 *
 * channel-registry.ts は fs を import しない純粋モジュール（Nav.tsx が Client Component
 * から直接 import できることが前提）なので、tsx 経由で直接評価できる。
 * Nav.tsx 自体は 'use client' コンポーネントで React レンダリングテスト基盤が無いため、
 * ここではソース文字列で「発信」の残存とグループ構成を固定する。
 */

function tsx(code) {
  const cli = join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  return execFileSync(process.execPath, [cli, '-e', code], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

test('channel id は重複しない', () => {
  const out = tsx(`
    import { ADMIN_CHANNELS } from './tools/admin-app/src/lib/channel-registry.ts';
    process.stdout.write(JSON.stringify(ADMIN_CHANNELS.map((c) => c.id)));
  `);
  const ids = JSON.parse(out);
  assert.deepEqual(ids, [...new Set(ids)]);
});

test('enabled channel の href は空欄でなく、href(+query) の複合key で重複しない', () => {
  const out = tsx(`
    import { enabledChannels } from './tools/admin-app/src/lib/channel-registry.ts';
    const tabs = enabledChannels().flatMap((c) => c.tabs);
    process.stdout.write(JSON.stringify(tabs.map((t) => ({
      href: t.href,
      key: t.href + '|' + JSON.stringify(t.query ?? {}),
    }))));
  `);
  const tabs = JSON.parse(out);
  for (const t of tabs) assert.ok(t.href && t.href.length > 0, 'href が空欄');
  const keys = tabs.map((t) => t.key);
  assert.deepEqual(keys, [...new Set(keys)], `href+query の複合key が重複: ${JSON.stringify(keys)}`);
});

test('kindle channel は専用画面タブ + ファイルタブを持つ', () => {
  const out = tsx(`
    import { channelById } from './tools/admin-app/src/lib/channel-registry.ts';
    const kindle = channelById('kindle');
    process.stdout.write(JSON.stringify({
      enabled: kindle?.enabled,
      sourcePath: kindle?.sourcePath,
      tabs: kindle?.tabs.map((t) => ({ href: t.href, match: t.match })),
    }));
  `);
  assert.deepEqual(JSON.parse(out), {
    enabled: true,
    sourcePath: 'content/kindle',
    tabs: [
      { href: '/product/status?ch=kindle', match: '/product/status' },
      { href: '/content/content~kindle', match: '/content/content~kindle' },
    ],
  });
});

test('X / Instagram の gallery/sns タブは query だけが異なり、pathname だけでは排他評価できる', () => {
  const out = tsx(`
    import { channelById } from './tools/admin-app/src/lib/channel-registry.ts';
    const x = channelById('x')!.tabs.find((t) => t.match === '/gallery/sns');
    const ig = channelById('instagram')!.tabs.find((t) => t.match === '/gallery/sns');
    process.stdout.write(JSON.stringify({ x: x?.query, ig: ig?.query }));
  `);
  const r = JSON.parse(out);
  assert.deepEqual(r.x, { ch: 'x' });
  assert.deepEqual(r.ig, { ch: 'instagram' });
  assert.notDeepEqual(r.x, r.ig);
});

test('contentSegmentLabel は sns/sources のような 1:1 でない物理セグメントもラベルを返す', () => {
  const out = tsx(`
    import { contentSegmentLabel } from './tools/admin-app/src/lib/channel-registry.ts';
    process.stdout.write(JSON.stringify({
      site: contentSegmentLabel('site'),
      note: contentSegmentLabel('note'),
      coconala: contentSegmentLabel('coconala'),
      kindle: contentSegmentLabel('kindle'),
      sns: contentSegmentLabel('sns'),
      sources: contentSegmentLabel('sources'),
      unknown: contentSegmentLabel('does-not-exist'),
    }));
  `);
  const r = JSON.parse(out);
  assert.equal(r.site, 'サイト');
  assert.equal(r.note, 'note');
  assert.equal(r.coconala, 'ココナラ');
  assert.equal(r.kindle, 'Kindle');
  assert.equal(r.sns, 'SNS');
  assert.equal(r.sources, '原典・入力資料');
  assert.equal(r.unknown, 'does-not-exist');
});

test('サイドバーは領域の正本（domains.json）から描き、Nav.tsx に項目を直書きしない', () => {
  const src = readFileSync(join(ROOT, 'tools/admin-app/src/components/Nav.tsx'), 'utf8');
  assert.ok(!/const GROUPS/.test(src) && !/channelTrees/.test(src), 'グループ・チャネルの枝を Nav.tsx に直書きしない');
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config/domains.json'), 'utf8'));
  for (const d of cfg.domains) assert.ok(d.nav?.length, `${d.id} に nav が無い`);
});

test('既存の判断画面はすべてサイドバーのどこか 1 か所に置かれている', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config/domains.json'), 'utf8'));
  const full = cfg.domains.flatMap((d) => d.nav.map((v) => v.href));
  assert.equal(new Set(full).size, full.length, '同じ画面（クエリ込み）がサイドバーに 2 回ある');
  // 計画の層（/todo?f=monthly 等）は同じ画面のクエリ違いなので、パスは重複してよい
  const hrefs = [...new Set(full.map((h) => h.split('?')[0]))];
  // サイドバー 1 項目の中のタブ（SectionTabs）で開く画面は matchAlso に載る（検索・資格と市場・方針）
  const tabbed = cfg.domains.flatMap((d) => d.nav.flatMap((v) => v.matchAlso ?? []));
  const reachable = [...hrefs, ...tabbed];
  for (const href of [
    '/', '/strategy/policy', '/metrics/business/weekly', '/metrics/business/monthly', '/strategy/channels', '/strategy/qualifications', '/content/ledger', '/content/lineup',
    '/sales', '/product/status', '/affiliate', '/affiliate/placements', '/affiliate/programs', '/metrics/gsc', '/metrics/ga4',
    '/metrics/psi', '/sns', '/metrics/video', '/gallery/characters', '/schedule', '/todo',
    '/plans', '/quality', '/knowledge', '/agents', '/skills', '/content/lifecycle', '/content', '/materials',
  ]) {
    assert.equal(reachable.filter((h) => h === href).length, 1, `${href} がサイドバー（またはその中のタブ）にちょうど 1 回ない`);
  }
  // 文書（/docs）はサイドバーに置かず、各領域ページの文書欄から開く（2026-09-27・domains.json の navRules）
  assert.ok(!hrefs.includes('/docs'), '/docs はサイドバーに置かない');
  // 旧「分析概観」（/metrics）はトップ（KPI）へ転送した（2026-09-27）
  assert.ok(!hrefs.includes('/metrics'), '/metrics はサイドバーに置かない');
});

test('左メニュー（sidebar）は台帳の画面をちょうど 1 回ずつ置き、漏れ・重複・未知を止める', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config/domains.json'), 'utf8'));
  assert.deepEqual(sidebarErrors(cfg), []);
  const broken = JSON.parse(JSON.stringify(cfg));
  const items = broken.sidebar[0].items;
  const [lost] = items.splice(1, 1);
  items.push({ label: 'x', screens: ['/', '/no-such'] });
  const errors = sidebarErrors(broken).join('\n');
  assert.match(errors, new RegExp(`${lost.screens[0]} がメニューのどこにも無い`));
  assert.match(errors, /\/ が 2 回ある/);
  assert.match(errors, /\/no-such が domains/);
});

test('現在地: 下の階層の画面・クエリ違いの層・タブの中の画面を正しい項目に当てる', () => {
  const out = tsx(`
    import { sidebarGroups } from './tools/admin-app/src/lib/domains.ts';
    import { findActive } from './tools/admin-app/src/components/nav-active.ts';
    const g = sidebarGroups();
    const at = (url) => { const u = new URL(url, 'http://x'); const a = findActive(g, u.pathname, u.searchParams); return a ? a.item.label + '/' + a.tab.label : null; };
    process.stdout.write(JSON.stringify(['/', '/metrics/kpi', '/todo', '/todo?f=weekly', '/content', '/content/ledger', '/content/kindle/A-01', '/affiliate', '/affiliate/pages', '/sns/x/plans', '/ops/store?k=data&d=site', '/domains/sns', '/strategy/market', '/docs'].map(at)));
  `);
  assert.deepEqual(JSON.parse(out), [
    'ホーム/ホーム', 'ホーム/ホーム', 'タスク/バックログ', 'タスク/週間', 'データ/ファイル', 'コンテンツ台帳/コンテンツ台帳', '販売状態/販売状態', 'アフィリエイト/成果',
    'アフィリエイト/ページ別の広告', 'SNS/投稿状況', 'データ/データ', 'データ/領域の概要', '資格と市場/資格と市場', null,
  ]);
});
