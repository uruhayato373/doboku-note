import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const IG_PRUNE = join(REPO_ROOT, 'scripts/instagram/prune-instagram-video-pack-reels.mjs');
const VIDEO_PRUNE = join(REPO_ROOT, 'scripts/youtube/prune-video-renders.mjs');

function put(root, rel, body = '') {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
}

function hash(body) {
  return createHash('sha256').update(body).digest('hex');
}

function run(script, root, args = [], env = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('Instagram rolling cache: 224件のDrive照合が揃うまでfail-closedし、予約済み・29日枠外だけを削除する', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ig-video-prune-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const manifest = { schemaVersion: 1, entries: {} };
  const verified = [];
  const videos = [];
  const now = Date.now();
  for (let i = 0; i < 224; i += 1) {
    const packId = `pack-${String(i + 1).padStart(3, '0')}`;
    const rel = `content/sns/instagram/video-packs/${packId}/reels/video.mp4`;
    const body = Buffer.from(`video-${i}`);
    const digest = hash(body);
    const publishAt = new Date(now + (i === 0 ? 40 : 7) * 24 * 60 * 60 * 1000).toISOString();
    videos.push(put(root, rel, body));
    put(root, `content/sns/instagram/video-packs/${packId}/reels/meta.json`, JSON.stringify({ sha256: digest, publishAt }));
    put(root, `content/sns/instagram/video-packs/${packId}/status.json`, JSON.stringify({
      reel: { status: i === 1 ? 'scheduled' : 'approved' },
    }));
    manifest.entries[rel] = { group: 'sns-archived-media', sha256: digest, bytes: body.length };
    verified.push(rel);
  }
  put(root, '.claude/state/assets/drive-manifest.json', JSON.stringify(manifest));

  const list = put(root, '.tmp/verified.txt', `${verified.slice(1).join('\n')}\n`);
  const blocked = run(IG_PRUNE, root, ['--verified-list', list]);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /purge gate失敗/);

  writeFileSync(list, `${verified.join('\n')}\n`);
  const dry = run(IG_PRUNE, root, ['--verified-list', list]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /"prune": 2/);
  assert.match(dry.stdout, /"keep": 222/);
  assert.ok(videos.every(existsSync), 'dry-runで実体を削除しない');

  const committed = run(IG_PRUNE, root, ['--verified-list', list, '--commit']);
  assert.equal(committed.status, 0, committed.stderr);
  assert.equal(existsSync(videos[0]), false, '29日枠外を削除');
  assert.equal(existsSync(videos[1]), false, '予約済みを削除');
  assert.equal(existsSync(videos[2]), true, '近日公開の未予約分は保持');
});

test('動画レンダー: Drive台帳とローカルhashを照合し、未公開の通常動画だけを保持する', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'video-render-prune-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  // 状態の正本はコンテンツ台帳（content/registry）。作品 2 本・通常動画の公開 2 件を置く
  const EXAM = 'civil-construction-1';
  const put2 = (rel, doc) => put(root, rel, `${JSON.stringify(doc, null, 2)}\n`);
  put2(`content/registry/works/${EXAM}.json`, {
    schemaVersion: 1, exam: EXAM,
    works: ['rendered', 'scheduled'].map((id) => ({ id, kind: 'video-pack', definition: `content/sns/video-packs/${EXAM}/${id}` })),
  });
  put2(`content/registry/publications/youtube/${EXAM}.json`, {
    schemaVersion: 1, channel: 'youtube', exam: EXAM,
    publications: [
      {
        id: `${EXAM}/rendered/youtube.longform`, work: 'rendered', account: 'youtube:main', format: 'longform', status: 'rendered',
        approval: { by: 'user', at: '2026-10-01T00:00:00.000Z', contentSha256: null, grandfathered: true },
      },
      {
        id: `${EXAM}/scheduled/youtube.longform`, work: 'scheduled', account: 'youtube:main', format: 'longform', status: 'scheduled',
        approval: { by: 'user', at: '2026-10-01T00:00:00.000Z', contentSha256: null, grandfathered: true },
        publishAt: '2026-10-20T11:00:00Z', platform: { id: 'vid1', privacy: 'private' },
      },
    ],
  });

  const specs = [
    ['.tmp/video-render/scheduled/video.mp4', 'scheduled-video'],
    ['.tmp/video-render/scheduled/img/00-cover.png', 'scheduled-cover'],
    ['.tmp/video-render/rendered/video.mp4', 'rendered-video'],
    ['.tmp/video-render/rendered/img/00-cover.png', 'rendered-cover'],
    ['.tmp/video-render/rendered/shorts/q1/shorts.mp4', 'rendered-short'],
  ];
  const manifest = { schemaVersion: 1, entries: {} };
  for (const [rel, text] of specs) {
    const body = Buffer.from(text);
    put(root, rel, body);
    manifest.entries[rel] = { group: 'video-render-artifact', sha256: hash(body), bytes: body.length };
  }
  put(root, '.claude/state/assets/drive-manifest.json', JSON.stringify(manifest));
  const list = put(root, '.tmp/verified.txt', `${specs.map(([rel]) => rel).join('\n')}\n`);

  const badList = put(root, '.tmp/bad-verified.txt', '.tmp/video-render/not-in-manifest/video.mp4\n');
  const blocked = run(VIDEO_PRUNE, root, ['--verified-list', badList]);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /purge gate失敗/);

  const dry = run(VIDEO_PRUNE, root, ['--verified-list', list]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /"prune": 3/);
  assert.match(dry.stdout, /"keep": 2/);
  assert.ok(specs.every(([rel]) => existsSync(join(root, rel))), 'dry-runで実体を削除しない');

  const committed = run(VIDEO_PRUNE, root, ['--verified-list', list, '--commit']);
  assert.equal(committed.status, 0, committed.stderr);
  assert.equal(existsSync(join(root, specs[0][0])), false);
  assert.equal(existsSync(join(root, specs[1][0])), false);
  assert.equal(existsSync(join(root, specs[2][0])), true, 'QA待ち通常動画を保持');
  assert.equal(existsSync(join(root, specs[3][0])), true, 'QA待ちサムネイルを保持');
  assert.equal(existsSync(join(root, specs[4][0])), false, '再生成可能な派生物を削除');
});

// ------------------------------------------------------------------ Drive の重複（--drive）

const EXAM = 'civil-construction-1';
const RENDER = '制作物/動画レンダー';
const MEDIA = '制作物/コンテンツ';

/** Drive の代わりに JSON を読み書きする rclone。ゴミ箱を明示しない delete は失敗させる */
const FAKE_RCLONE = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const file = process.env.FAKE_DRIVE;
const drive = JSON.parse(fs.readFileSync(file, 'utf8'));
const remote = args.at(-1).replace(/^[^:]+:doboku-note\\/?/, '');
const at = args.indexOf('--files-from-raw');
const only = at >= 0 ? new Set(fs.readFileSync(args[at + 1], 'utf8').split('\\n').filter(Boolean)) : null;
const inside = (f) => (!remote || f.path.startsWith(remote + '/')) && (!only || only.has(f.path));
if (args[0] === 'lsjson') {
  const trashed = args.includes('--drive-trashed-only');
  console.log(JSON.stringify(drive.filter((f) => f.trashed === trashed && inside(f)).map((f) => ({
    Path: remote ? f.path.slice(remote.length + 1) : f.path, ID: f.id, Size: f.bytes, Hashes: { md5: f.md5, sha256: f.sha256 } }))));
} else if (args[0] === 'delete' && args.includes('--drive-use-trash=true') && only) {
  for (const f of drive) if (inside(f) && f.path !== process.env.FAKE_STUCK) f.trashed = true;
  fs.writeFileSync(file, JSON.stringify(drive));
} else { console.error('unexpected: ' + args.join(' ')); process.exit(9); }
`;

/** works: { 作品: { longform: [状態…], shorts: { key: 状態 } } }・files: [レンダーのパス, 中身, content-media にも置くか] */
function driveFixture(t, { works, files }) {
  const root = mkdtempSync(join(tmpdir(), 'video-drive-prune-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const json = (rel, doc) => put(root, rel, JSON.stringify(doc));
  json(`content/registry/works/${EXAM}.json`, { schemaVersion: 1, exam: EXAM,
    works: Object.keys(works).map((id) => ({ id, kind: 'video-pack', definition: `content/sns/video-packs/${EXAM}/${id}` })) });
  json(`content/registry/publications/youtube/${EXAM}.json`, { schemaVersion: 1, channel: 'youtube', exam: EXAM,
    publications: Object.entries(works).flatMap(([work, { longform, shorts = {} }]) => [
      ...longform.map((status, i) => ({ id: `${EXAM}/${work}/youtube.longform${i ? `.v${i}` : ''}`, work, account: 'youtube:main', format: 'longform', ...(i ? { variant: `v${i}` } : {}), status })),
      ...Object.entries(shorts).map(([key, status]) => ({ id: `${EXAM}/${work}/youtube.short.${key}`, work, account: 'youtube:main', format: 'short', variant: key, status })),
    ]) });
  const drive = [];
  const manifest = { version: 1, entries: {} };
  const add = (rel, group, vaultPath, body) => {
    const meta = { sha256: hash(body), md5: createHash('md5').update(body).digest('hex'), bytes: Buffer.byteLength(body) };
    manifest.entries[rel] = { group, ...meta };
    drive.push({ path: vaultPath, id: `id-${drive.length}`, trashed: false, ...meta });
  };
  for (const [inside, body, kept] of files) {
    add(`.tmp/video-render/${inside}`, 'video-render-artifact', `${RENDER}/${inside}`, body);
    if (!kept) continue;
    const name = `${EXAM}/${inside.split('/')[0]}/youtube.longform/scene.${hash(body).slice(0, 8)}.png`;
    add(`.tmp/media/${name}`, 'content-media', `${MEDIA}/${name}`, body);
  }
  json('.claude/state/assets/drive-manifest.json', manifest);
  put(root, 'config/drive-vault.json', readFileSync(join(REPO_ROOT, 'config/drive-vault.json')));
  const bin = put(root, 'bin/rclone', FAKE_RCLONE);
  chmodSync(bin, 0o755);
  const driveFile = json('drive.json', drive);
  const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
  return {
    root,
    prune: (args = [], env = {}) => run(VIDEO_PRUNE, root, args, { PATH: `${join(root, 'bin')}:${process.env.PATH}`, FAKE_DRIVE: driveFile, ...env }),
    editDrive: (fn) => { const d = read('drive.json'); fn(d); writeFileSync(driveFile, JSON.stringify(d)); },
    trashed: () => read('drive.json').filter((f) => f.trashed).map((f) => f.path),
    entries: () => Object.keys(read('.claude/state/assets/drive-manifest.json').entries),
    record: () => (existsSync(join(root, '.claude/state/assets/drive-trash.json')) ? read('.claude/state/assets/drive-trash.json').rows : null),
  };
}

test('Drive の重複: 公開が済み、content-media に同じ中身があるものだけをゴミ箱へ入れ、台帳と記録をそろえる', (t) => {
  const f = driveFixture(t, {
    works: {
      done: { longform: ['published', 'stopped'], shorts: { live: 'published', waiting: 'scheduled', halted: 'stopped' } },
      qa: { longform: ['qa_passed'] }, booked: { longform: ['scheduled'] }, revising: { longform: ['published', 'draft'] }, halted: { longform: ['stopped'] },
    },
    files: [
      ['done/video.mp4', 'done-video', true], ['done/wav/01.wav', 'only-here', false], ['done/img/named.png', 'named', true],
      ['done/shorts/live/thumbnail.png', 'live', true], ['done/shorts/waiting/thumbnail.png', 'waiting', true], ['done/shorts/halted/thumbnail.png', 'halted-short', true],
      ['qa/video.mp4', 'qa', true], ['booked/video.mp4', 'booked', true], ['revising/video.mp4', 'revising', true], ['halted/video.mp4', 'halted', true],
      ['unknown/video.mp4', 'unknown', true],
    ],
  });
  put(f.root, 'content/sns/note.json', JSON.stringify({ path: '.tmp/video-render/done/img/named.png' }));
  const before = f.entries();

  const dry = f.prune(['--drive']);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /"trash": 2,/);
  assert.deepEqual(f.trashed(), [], 'dry-run で Drive を変えない');
  assert.deepEqual(f.entries(), before);
  assert.equal(f.record(), null);

  const done = f.prune(['--drive', '--commit']);
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(f.trashed(), [`${RENDER}/done/video.mp4`, `${RENDER}/done/shorts/live/thumbnail.png`]);
  assert.deepEqual(before.filter((rel) => !f.entries().includes(rel)), ['.tmp/video-render/done/video.mp4', '.tmp/video-render/done/shorts/live/thumbnail.png']);
  const [row] = f.record();
  assert.equal(row.sha256, hash('done-video'));
  assert.equal(row.driveFileId, 'id-0');
  assert.match(row.keep, /^\.tmp\/media\/civil-construction-1\/done\//);

  const again = f.prune(['--drive', '--commit']);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(f.record().length, 2, '2 回目は何も足さない');
});

test('Drive の重複: 残す側か消す側をクラウドで照合できなければ、1 件も動かさずに止まる', (t) => {
  const setup = () => driveFixture(t, { works: { done: { longform: ['published'] } }, files: [['done/video.mp4', 'v', true], ['done/img/01.png', 'p', true]] });
  const kept = (d) => d.find((x) => x.path.startsWith(MEDIA));
  const breaks = {
    '残す側が無い': (d) => { kept(d).trashed = true; },
    '残す側の md5 が違う': (d) => { kept(d).md5 = 'x'; },
    '残す側の容量が違う': (d) => { kept(d).bytes += 1; },
    '残す側と同じ名前が 2 つある': (d) => { d.push({ ...kept(d), id: 'other' }); },
    '消す側の中身が台帳と違う': (d) => { d[0].sha256 = 'x'; },
  };
  for (const [name, fn] of Object.entries(breaks)) {
    const f = setup();
    f.editDrive(fn);
    const before = f.trashed();
    const r = f.prune(['--drive', '--commit']);
    assert.equal(r.status, 1, name);
    assert.match(r.stderr, /1 件も動かさずに止めました/, name);
    assert.deepEqual(f.trashed(), before, name);
    assert.equal(f.record(), null, name);
  }
});

test('Drive の重複: ゴミ箱で確かめられなかったものは台帳に残し、失敗で終わる', (t) => {
  const f = driveFixture(t, { works: { done: { longform: ['published'] } }, files: [['done/video.mp4', 'v', true], ['done/img/01.png', 'p', true]] });
  const r = f.prune(['--drive', '--commit'], { FAKE_STUCK: `${RENDER}/done/img/01.png` });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /確認できなかったもの 1 件/);
  assert.deepEqual(f.record().map((row) => row.path), ['.tmp/video-render/done/video.mp4']);
  assert.ok(f.entries().includes('.tmp/video-render/done/img/01.png'));
});

test('Drive で片付けた後の手元の写しは、残した側をクラウドで照合できたときだけ --cloud で消す', (t) => {
  const f = driveFixture(t, { works: { done: { longform: ['published'] }, qa: { longform: ['qa_passed'] } }, files: [['done/video.mp4', 'v', true], ['qa/video.mp4', 'q', false]] });
  const local = put(f.root, '.tmp/video-render/done/video.mp4', 'v');
  assert.equal(f.prune(['--drive', '--commit']).status, 0);
  assert.ok(existsSync(local), '--drive は手元を消さない');
  f.editDrive((d) => { d.find((x) => x.path.startsWith(MEDIA)).md5 = 'x'; });
  assert.equal(f.prune(['--cloud', '--commit']).status, 0);
  assert.ok(existsSync(local), '残した側を照合できなければ消さない');
  f.editDrive((d) => { const k = d.find((x) => x.path.startsWith(MEDIA)); k.md5 = createHash('md5').update('v').digest('hex'); });
  assert.equal(f.prune(['--cloud', '--commit']).status, 0);
  assert.equal(existsSync(local), false);
});
