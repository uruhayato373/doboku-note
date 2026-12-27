#!/usr/bin/env node
/**
 * youtube-daily-release.mjs — 運営者が出すと決めた通常動画とショート（台帳 config.video-auto-publish の release）を、毎日予約へ進める（2026-11-12・2026-12-27 運営者の決定）。
 * 順番の判定は scripts/lib/youtube-daily-release.mjs。書き込みは既存の CLI（video-factory・registry・shorts-factory）だけで行う。
 * 手順と罠: .claude/knowledge/reference/video-factory.md「毎日の予約」
 *
 *   npm run youtube-daily -- queue          # 今日の作業の一覧（書かない）
 *   npm run youtube-daily -- run            # 関連動画の済んだショートの予約 → 通常動画 → ショートの投稿（非公開）
 *
 * run は先に、公開日時を過ぎた投稿済みのショート（queue の expired）へ空き枠を付け直す（registry retime-short・DN-1354）。
 * Studio の関連動画は API で設定できないので、queue の needRelated をブラウザで設定し、
 * `npm run registry -- record-related` で記録してから run を流す（毎晩、親の 20:30 の公開の後）。
 * run は他のセッションと作業ツリーを共有しない専用の worktree で回す（develop へ commit・push する）。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry } from '../lib/content-registry.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { shortsStatus } from '../lib/shorts-factory.mjs';
import { dispatchAndWatch } from '../lib/publish-sync.mjs';
import { readPolicy } from '../lib/video-publish-gate.mjs';
import { nextShortPublishAt } from '../lib/shorts-release.mjs';
import { findRenderWorkspace, releaseQueue, shortRestoreArgs } from '../lib/youtube-daily-release.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { parseWorktreeList } from '../lib/disk-hygiene.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { loadLocalEnv } from '../lib/local-env.mjs';

const command = process.argv[2] ?? 'queue';
// R2 への配置（registry stage-youtube・stage-youtube-renders-r2）は環境変数の資格情報を読む。子の工程へ引き継ぐため最初に読み込む
loadLocalEnv();

function queue({ longformPerDay } = {}) {
  const policy = readPolicy(ROOT);
  const reg = loadRegistry(ROOT);
  const stocked = shortsStatus(ROOT).filter((s) => s.stage === 'stocked');
  return releaseQueue({
    publications: reg.publications, stocked, plan: readDataset(ROOT, 'config.channel-annual-plan'),
    today: todayJst(), hold: policy.hold, release: policy.release.packs, releaseShorts: policy.release.shorts, longformPerDay: longformPerDay ?? (policy.uploadPriority === 'longform' ? Infinity : policy.slot.maxPerDay),
  });
}

const node = (script, ...rest) => {
  const r = spawnSync(process.execPath, [join(ROOT, script), ...rest], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${script} ${rest.slice(0, 3).join(' ')}: ${(r.stderr || r.stdout).trim().split('\n').slice(-4).join(' / ')}`);
  return r.stdout;
};
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const lastJson = (text) => JSON.parse(text.slice(text.lastIndexOf('\n{') + 1));

/** 台帳の書き込みを develop へ出す。専用の worktree なので、書いた置き場だけを明示して commit する */
function pushRegistry(message) {
  const paths = ['content/registry', 'content/sns/video-packs', datasetPath('state.ai-image-review-ledger')];
  if (!git('status', '--porcelain', '--', ...paths).trim()) return;
  git('add', '-u', '--', ...paths);
  git('commit', '-m', message, '--', ...paths);
  git('pull', '--rebase', 'origin', 'develop');
  git('push', 'origin', 'HEAD:develop');
}

/** youtube-single-publish の publish を 1 本流して完了を待つ（同時実行のグループは待機を 1 本しか持たない） */
function runPublishWorkflow(pub, digest) {
  const { run, status } = dispatchAndWatch(ROOT, { pub, digest });
  git('pull', '--rebase', 'origin', 'develop');
  if (status !== 0) throw new Error(`${pub}: 投稿のワークフローが失敗（run ${run}）`);
}

/**
 * 関門の「完成動画の照合」（media verify-render）は描画の作業場 .tmp/video-render/<作品> を読む。描画した checkout にしか無いので、専用の worktree に
 * 無ければ、メインの作業ツリーとほかの worktree の順に探して複製する（worktree で描いてメインへ写し忘れ、3 回止まった・DN-1533）
 */
function ensureRenderWorkspace(work) {
  const here = join(ROOT, '.tmp/video-render', work);
  if (existsSync(join(here, 'render-manifest.json'))) return;
  const roots = parseWorktreeList(git('worktree', 'list', '--porcelain')).map((w) => w.path);
  const source = findRenderWorkspace(roots, work, existsSync);
  if (!source) throw new Error(`${work}: 描画の作業場（.tmp/video-render）が無い。worktree ${roots.length} か所を探した。Drive にあれば drive-vault-sync -- --pull --group video-render-artifact --commit、無ければ描き直す`);
  cpSync(source, here, { recursive: true });
  copiedRenders.push(here);
}

// 複製した描画の作業場は投稿の後に消す。残すと check-drive-vault が「手元にしか無い」と数える（正本はメインの作業ツリー・2026-11-12）
const copiedRenders = [];

/** 在庫のショート 1 本を、準備 → 方針の承認 → 完成の検査 → R2 → 非公開の投稿まで進める */
function releaseShort(item, policy) {
  const reg = loadRegistry(ROOT);
  let row = reg.publications.find((p) => p.id === item.pub);
  if (!row) {
    node('scripts/ops/registry.mjs', 'import-video-pack', '--pack-dir', `content/sns/video-packs/${item.pack}`, '--only-new', '--commit');
    row = loadRegistry(ROOT).publications.find((p) => p.id === item.pub);
    if (!row) throw new Error(`${item.pub}: 公開行を作れなかった`);
  }
  if (row.status === 'draft' || (row.status === 'qa_passed' && !row.publishAt)) {
    const publishAt = nextShortPublishAt(reg.publications, row, policy, { notBefore: item.notBefore });
    node('scripts/ops/registry.mjs', 'prepare-short', '--pub', row.id, '--publish-at', publishAt, '--commit');
  }
  row = loadRegistry(ROOT).publications.find((p) => p.id === item.pub);
  if (row.status === 'qa_passed') node('scripts/ops/registry.mjs', 'auto-approve-short', '--pub', row.id);
  row = loadRegistry(ROOT).publications.find((p) => p.id === item.pub);
  if (row.status === 'approved') node('scripts/ops/registry.mjs', 'mark-rendered', '--pub', row.id, '--commit');
  node('scripts/youtube/shorts-factory.mjs', 'restore', '--pack', item.pack, '--key', item.key);
  node('scripts/ops/registry.mjs', 'stage-youtube', '--pub', item.pub, '--commit');
  const { digest, blockers } = lastJson(node('scripts/ops/registry.mjs', 'publish-youtube', '--pub', item.pub, '--phase', 'upload'));
  if (blockers.length) throw new Error(`${item.pub}: ${blockers.join(', ')}`);
  pushRegistry(`content(video): ショート ${item.pub} を方針で承認し、非公開で投稿する`);
  runPublishWorkflow(item.pub, digest);
}

/**
 * 関連動画を記録したショートを予約する（投稿済みなので割当を使わない）。
 * digest は手元の動画（.tmp/media）を読む。前の晩に投稿した素材は専用の worktree に残らないことがあるので Drive から戻す（2026-11-13・2 本が動画が無いで落ちた）
 */
function scheduleShort(pub) {
  const { pack, key } = shortRestoreArgs(pub);
  node('scripts/youtube/shorts-factory.mjs', 'restore', '--pack', pack, '--key', key);
  const { digest, blockers } = lastJson(node('scripts/ops/registry.mjs', 'publish-youtube', '--pub', pub, '--phase', 'upload'));
  if (blockers.length) throw new Error(`${pub}: ${blockers.join(', ')}`);
  pushRegistry(`content(video): ショート ${pub} の関連動画を記録する`);
  runPublishWorkflow(pub, digest);
}

function run() {
  if (git('status', '--porcelain', '--untracked-files=no').trim()) throw new Error('作業ツリーに未コミットの変更がある。専用の worktree で回す');
  git('pull', '--rebase', 'origin', 'develop');
  const policy = readPolicy(ROOT);
  const replaced = queue().toReplace;
  if (replaced.length) {
    for (const pack of replaced) node('scripts/youtube/video-factory.mjs', 'unapprove', '--pack', pack);
    pushRegistry(`content(video): 前倒しの前に承認した通常動画 ${replaced.length} 本の承認を外し、空き枠から日時を付け直す`);
  }
  let q = queue();
  const done = [], failed = [];
  const attempt = (kind, id, fn) => { try { fn(); done.push(`${kind} ${id}`); } catch (e) { failed.push({ kind, id, error: e.message.slice(0, 800) }); } };
  // 関連動画を設定できないまま公開日時を過ぎた投稿済みのショートは、空き枠へ日時を付け直す（関連動画が未記録なら Studio で設定してから次の実行で予約・DN-1354）
  for (const pub of q.expired) attempt('retime-short', pub, () => { node('scripts/ops/registry.mjs', 'retime-short', '--pub', pub, '--commit'); pushRegistry(`content(video): ショート ${pub} の公開日時を付け直す`); });
  // 関連動画を記録済みの行は、付け直した日時で同じ実行の予約に進む
  if (q.expired.length) q = queue();
  for (const pub of q.toSchedule) attempt('schedule-short', pub, () => scheduleShort(pub));
  if (q.longforms.length) {
    const packs = q.longforms.map((l) => l.pack).join(',');
    attempt('longform', packs, () => {
      for (const l of q.longforms) ensureRenderWorkspace(l.pack.split('/')[1]);
      const rows = JSON.parse(node('scripts/youtube/video-factory.mjs', 'schedule', '--packs', packs));
      for (const r of rows.filter((x) => !x.ok)) failed.push({ kind: 'longform-gate', id: r.pack, error: r.failed });
      const ok = rows.filter((x) => x.ok).map((x) => x.pack);
      // wire が書いた文面（youtube.json）を先に出す。publish は台帳だけを commit して pull するので、残ると止まる
      pushRegistry('content(video): 前倒しの予約で通常動画の公開日時を決め、方針で承認する');
      // 投稿の digest は手元の動画（.tmp/media）を読む。専用の worktree には無いので Drive から戻す
      for (const pack of ok) node('scripts/storage/media.mjs', 'pull', '--work', pack, '--commit');
      if (ok.length) node('scripts/youtube/video-factory.mjs', 'publish', '--packs', ok.join(','));
    });
  }
  // 通常動画の予約で親が増えたので、ショートの候補を数え直す
  for (const dir of copiedRenders.splice(0)) rmSync(dir, { recursive: true, force: true });
  // 投稿の時刻（times.uploaded）は CI が develop に書く。取り込んでから割当の残りを数える（数え漏れでショートを割当の外へ流しかけた・2026-11-12）
  git('pull', '--rebase', 'origin', 'develop');
  // 通常動画は済んだので、割当の残りを全部ショートに回す
  for (const item of queue({ longformPerDay: 0 }).shorts) attempt('short', item.pub, () => releaseShort(item, policy));
  const after = queue();
  console.log(JSON.stringify({ done, failed, needRelated: after.needRelated, expired: after.expired, remaining: after.remaining }, null, 2));
  if (failed.length) process.exit(1);
}

const commands = { queue: () => console.log(JSON.stringify(queue(), null, 2)), run };
if (!commands[command]) { console.error('Usage: npm run youtube-daily -- queue|run'); process.exit(2); }
await commands[command]();
