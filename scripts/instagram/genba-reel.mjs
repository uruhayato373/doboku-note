#!/usr/bin/env node
/**
 * genba-reel.mjs — Instagram の「現場の実務」系列のリールを、台本から描画して投稿待ち（Muse のキュー）へ週 1 本入れる。投稿はしない。
 * 土曜の Mac の収集（scripts/lib/weekly-collect-plan.mjs の ig-genba 段）が --run --commit で回す。方針・停止の基準は config/ig-genba-reels.json。
 *
 *   node scripts/instagram/genba-reel.mjs                     # 台本の検査と、次に何をするかを出す（書かない）
 *   node scripts/instagram/genba-reel.mjs --render <id> --out <dir>   # 1 本を描画する（確認用・キューには入れない）
 *   node scripts/instagram/genba-reel.mjs --run --commit      # 投稿済みの記録 → 判定 → 描画 → Drive → post.json（git の commit は収集がする）
 *
 * npm run ig-genba — Instagram の実務リールの状態と次の 1 本。描画・Drive への配置・投稿待ちへの追加は -- --run --commit
 * 投稿済みの記録は、Muse が毎週起票する「Instagram 週次まとめ」（label muse-weekly・リポの所有者の Issue だけ）の URL から取る。
 * 罠: --run は Drive のマウントと rclone が要るので Mac でだけ通る。描画は同梱フォントだけを使い、どの端末でも同じ絵になる。
 * exit: 0 = 正常（出さない判定を含む）/ 1 = 失敗 / 3 = 人が見る必要がある（承認待ちが長い・基準に届かず止めた・台本の不合格）
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { loadChannelPlan } from '../lib/channel-plan.mjs';
import { renderCharacterFrame } from '../lib/character-framing.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { loadRegistry } from '../lib/content-registry.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { loadDriveManifest } from '../lib/drive-vault.mjs';
import { checkItem, decideNext, findPosted, itemDir, loadGa4Reports, loadItem, registryIdOf } from '../lib/genba-reel.mjs';
import { loadMusePosts, MUSE_QUEUE_DIR, probeVideo } from '../lib/instagram-reel-check.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { readJson, writeJson } from '../lib/json-io.mjs';
import { DESIGN_TOKENS_ROOT, FONTS_ROOT, REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { IG_HANDLE } from '../lib/site-identity.mjs';

const TAG = '[ig-genba]';
const W = 1080;
const H = 1920;
const LEFT = 80;
const TEXT_WIDTH = W - LEFT * 2;
const DRIVE_TRIES = 6;
const DRIVE_WAIT_MS = 60_000;
const { colors } = readJson(DESIGN_TOKENS_ROOT, 'instagram-carousel-tokens.json');
const brand = colors.brand.presets[colors.brand.active];
const FONT = { loadSystemFonts: false, fontFiles: [join(FONTS_ROOT, 'NotoSansJP-Bold.ttf')], defaultFontFamily: 'Noto Sans JP' };
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;

/** 1 行の文字。実際の描画の幅が枠を超えたら描かずに落とす（自動で縮めない） */
function line(text, y, size, fill) {
  const el = `<text x="${LEFT}" y="${y}" font-family="Noto Sans JP" font-weight="700" font-size="${size}" fill="${fill}">${esc(text)}</text>`;
  const box = new Resvg(svg(el), { font: FONT }).getBBox();
  if (!box) throw new Error(`文字を描けない: ${text}`);
  if (box.x + box.width > LEFT + TEXT_WIDTH) throw new Error(`文字が枠を超える（${Math.round(box.width)}/${TEXT_WIDTH}px）: ${text}`);
  return el;
}

/** 1 場面の PNG。文字は Instagram の操作部分と重なる上下（250px・320px）を避け、下に先生の絵を置く */
async function renderScene(item, scene, index) {
  const size = index === 0 ? 104 : 88;
  const lead = size * 1.4;
  const noteTop = 470 + scene.text.length * lead;
  const pose = await renderCharacterFrame(ROOT, { pose: scene.pose, frame: 'full' });
  const width = Math.round((pose.width / pose.height) * 620);
  const body = [
    `<rect width="${W}" height="${H}" fill="${colors.surface.page}"/>`,
    `<rect y="1000" width="${W}" height="${H - 1000}" fill="${brand.tint}"/>`,
    `<rect x="${LEFT}" y="258" width="8" height="48" rx="4" fill="${brand.primary}"/>`,
    line(`　${item.series}`, 296, 40, brand.deep),
    ...scene.text.map((t, i) => line(t, 470 + i * lead, size, index === 0 ? brand.deep : colors.ink.strong)),
    ...(scene.note ?? []).map((t, i) => line(t, noteTop + 20 + i * 58, 40, colors.ink.body)),
    `<image x="${W - LEFT - width}" y="980" width="${width}" height="620" href="data:image/png;base64,${pose.buffer.toString('base64')}"/>`,
    line(`@${IG_HANDLE}`, 1560, 34, brand.deep),
  ];
  return new Resvg(svg(body.join('')), { font: FONT }).render().asPng();
}

/** 無音の MP4（1080×1920・30fps）と、1 場面目のカバーを dir に書く */
async function render(item, dir) {
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'ig-genba-'));
  try {
    const inputs = [];
    for (const [i, scene] of item.scenes.entries()) {
      const png = await renderScene(item, scene, i);
      const path = join(tmp, `${i}.png`);
      writeFileSync(path, png);
      if (i === 0) await sharp(png).jpeg({ quality: 92 }).toFile(join(dir, 'cover.jpg'));
      inputs.push('-loop', '1', '-framerate', '30', '-t', String(scene.seconds), '-i', path);
    }
    const chain = item.scenes.map((_, i) => `[${i}:v]`).join('');
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex', `${chain}concat=n=${item.scenes.length}:v=1,format=yuv420p[v]`,
      '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-movflags', '+faststart', join(dir, 'reel.mp4')], { encoding: 'utf8', timeout: 180_000 });
    if (r.error || r.status !== 0) throw new Error(`ffmpeg が失敗: ${r.error?.message ?? r.stderr}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const want = item.scenes.reduce((n, s) => n + s.seconds, 0);
  const got = probeVideo(join(dir, 'reel.mp4'));
  if (!got || got.width !== W || got.height !== H || Math.abs(got.duration - want) > 0.1) throw new Error(`動画の検査に不合格（期待 ${W}×${H}・${want} 秒）: ${JSON.stringify(got)}`);
  console.log(`${TAG} 描画 ${item.id}: 場面 ${item.scenes.length}・${got.duration} 秒・${got.width}×${got.height}`);
}

const node = (argv) => spawnSync(process.execPath, argv, { cwd: ROOT, stdio: 'inherit' }).status;

/** Drive へ置き、クラウドまで届いたのを確かめて、post.json の media.files を返す */
async function placeOnDrive(folder) {
  const dir = `${MUSE_QUEUE_DIR}/${folder}/`;
  const sync = ['scripts/storage/drive-vault-sync.mjs', '--group', 'ig-muse-queue', '--path', dir];
  if (node([...sync, '--commit']) !== 0) throw new Error('Drive へ置けなかった');
  let ok = false;
  for (let i = 1; i <= DRIVE_TRIES && !ok; i += 1) {
    await new Promise((r) => setTimeout(r, DRIVE_WAIT_MS));
    ok = node([...sync, '--verify', '--deep', '--cloud', '--commit']) === 0;
  }
  if (!ok) throw new Error('Drive のクラウド側で照合できなかった');
  const { entries } = loadDriveManifest();
  return [['reel.mp4', 'video'], ['cover.jpg', 'cover']].map(([name, role]) => {
    const driveFileId = entries[dir + name]?.driveFileId;
    if (!driveFileId) throw new Error(`Drive のファイル ID が無い: ${name}`);
    return { name, role, driveFileId, width: W, height: H };
  });
}

/** Muse の週次まとめに URL が載った投稿待ちを posted にし、コンテンツ台帳を published へ進める */
function recordPosted(policy) {
  const waiting = loadMusePosts(ROOT).filter((p) => policy.items.includes(p.folder) && p.post.status === 'queued');
  if (!waiting.length) return;
  const all = JSON.parse(execFileSync('gh', ['api', 'repos/{owner}/{repo}/issues?labels=muse-weekly&state=all&per_page=50'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  // 公開リポジトリなので、所有者以外が書いた Issue の URL は使わない
  const issues = all.filter((i) => i.author_association === 'OWNER' && /Instagram/.test(i.title));
  console.log(`${TAG} 投稿済みの確認: 投稿待ち ${waiting.length} 件・Muse のまとめ ${issues.length} 件`);
  for (const { folder, post } of waiting) {
    const hit = findPosted(post.title, issues);
    if (!hit) continue;
    writeJson(ROOT, `${MUSE_QUEUE_DIR}/${folder}/post.json`, { ...post, status: 'posted', posted: { at: `${hit.date}T00:00:00+09:00`, permalink: hit.permalink, via: 'muse', note: 'Muse の週次まとめから記録。時刻は載っていないので 0 時とした' } });
    if (node(['scripts/ops/registry.mjs', 'record-instagram-posted', '--folder', folder, '--commit']) !== 0) throw new Error(`台帳へ記録できなかった: ${folder}`);
  }
}

async function queue(item, plannedAt) {
  const dir = join(ROOT, MUSE_QUEUE_DIR, item.id);
  await render(item, dir);
  const files = await placeOnDrive(item.id);
  copyFileSync(join(ROOT, itemDir(item.id), 'caption.txt'), join(dir, 'caption.txt'));
  writeJson(ROOT, `${MUSE_QUEUE_DIR}/${item.id}/post.json`, {
    schemaVersion: 2, status: 'queued', account: `@${IG_HANDLE}`, format: 'reel', plannedAt,
    media: { drive: 'uruhayato373@gmail.com のマイドライブ', folder: `doboku-note/制作物/IGキュー/${item.id}`, files },
    caption: 'caption.txt', title: item.title, registryId: registryIdOf(item.id), source: itemDir(item.id),
    checkBeforeApproval: ['音声の無いリール。画面の文字だけで読める長さかを見る'], posted: null,
  });
  console.log(`${TAG} 投稿待ちに入れた: ${item.id}（予定 ${plannedAt}）`);
}

const args = parseCliArgs({ render: { type: 'string' }, out: { type: 'string' }, run: { type: 'boolean' }, commit: { type: 'boolean' } });
const policy = readDataset(ROOT, 'config.ig-genba-reels');

if (args.render) {
  if (!args.out) throw new Error('--render には --out <dir> が要る');
  await render(loadItem(ROOT, args.render), resolve(args.out));
} else {
  const write = args.run && args.commit;
  if (write && policy.enabled) recordPosted(policy);
  const failed = new Map(policy.items.map((id) => [id, checkItem(ROOT, loadItem(ROOT, id))]).filter(([, e]) => e.length));
  console.log(`${TAG} 台本 ${policy.items.length} 本を検査・不合格 ${failed.size}`);
  for (const [id, errors] of failed) for (const e of errors) console.log(`${TAG}   ✗ ${id}: ${e}`);
  // 不合格の台本は飛ばして次の台本を選ぶ（キューに入ったものは数えるので外さない）
  const posts = loadMusePosts(ROOT);
  const items = policy.items.filter((id) => !failed.has(id) || posts.some((p) => p.folder === id));
  const next = decideNext({ policy: { ...policy, items }, channel: loadChannelPlan(ROOT).channels.instagram, posts, publications: loadRegistry(ROOT).publications, reports: loadGa4Reports(ROOT), today: todayJst() });
  if (next.action !== 'queue') console.log(`${TAG} 今回は入れない: ${next.reason}`);
  else if (!write) console.log(`${TAG} 次に入れる: ${next.id}（予定 ${next.plannedAt}）。書くときは --run --commit`);
  else await queue(loadItem(ROOT, next.id), next.plannedAt);
  if (failed.size || next.warn) process.exitCode = 3;
}
