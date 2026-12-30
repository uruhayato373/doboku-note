#!/usr/bin/env node
/**
 * note-sync-routine.mjs — 土曜の Mac の収集（weekly-collect の note-sync 段）が回す note の記事単位の同期
 * ---------------------------------------------------------------------------
 * note の記事は、本文・カバー・タグを別々に直すたびにエディタを開いて「更新する」を押すことになる。この週次は、
 * 1 週間にたまった変更を記事ごとにまとめ、**1 記事につき 1 回の更新**で note へ反映する。
 * なぜ Mac か: note への書き込みはログインしたブラウザでしかできず、CI は読み取りだけに限っている
 * （playwright-auth-profile は CI の投稿系スクリプトにプロファイルを渡さない）。判定は CI の check-note-sync と共通。
 *
 * 1 回の実行でやること（scripts/ops/weekly-collect.mjs が収集用 worktree＝最新の develop で呼ぶ）:
 *   0. 手元に残る配布 PDF を Drive の控えの台帳と照合し、違う版は脇へよける（旧版を貼り直さない・DN-1558）
 *   1. 反映計画（scripts/lib/note-sync-plan.mjs）＋ note 上の今のカバー → 記事ごとの未反映の部品（本文・カバー・タグ）
 *   2. 文の書き換えと段落の追加だけの記事は、note-patch-body で変えた箇所だけを直す（本文を消さないので PDF 添付に触れず、
 *      添付の上げ直しも取り寄せも要らない。判定は lib/note-patch-plan.mjs・--dry-run で内訳が出る）。直せなければ 3・4 へ回す
 *   3. 全文を貼り直す記事のうち、配布 PDF が手元に無いものは Drive vault から取り寄せる（添付を貼り直すため）
 *   4. note-update-body --sync で記事ごとに 1 回だけ更新（カバー → 本文 → タグ → 更新する → API で確認 → 台帳へ記録）
 *   5. マガジンのカバー（記事とは別の設定画面）も同じ判定で登録する
 *   6. 記事カバーは private R2、マガジンカバーは Drive vault へ保存し、台帳と実行記録を develop へ push する
 *   止まっている記事（中断・会員特典の公開範囲未指定など）は触らず、管理画面の /content/note-sync に理由と直し方が出る。
 *
 * CLI（専用 worktree のルートで実行する。ブランチに乗った HEAD では --dry-run 以外を拒否する）:
 *   node scripts/note/note-sync-routine.mjs                 # 本番（更新・commit・push）
 *   node scripts/note/note-sync-routine.mjs --dry-run       # 計画だけ（note に触らない）。どの checkout でも可
 *   node scripts/note/note-sync-routine.mjs --max 100       # 1 回に更新する記事の上限（既定 200・マガジンは全件）
 *   node scripts/note/note-sync-routine.mjs --deadline-min 270
 *       # 開始から N 分で区切る。実測の 1 記事あたりの時間から締め切りまでに終わる分だけ更新し、残りは翌週へ回す
 *       # （段の上限で打ち切られると実行記録も台帳も残らない。2026-10-24 は 180 分で打ち切られた）
 *   node scripts/note/note-sync-routine.mjs --no-push       # commit まで
 *   node scripts/note/note-sync-routine.mjs --only 'content/note/1級・2級土木/1級土木/'
 *       # 記事をパスの先頭で絞る（試験直前にその資格だけ先に流す）。マガジンのカバーは触らない。note から読むのも対象の記事だけ
 *   node scripts/note/note-sync-routine.mjs --magazines-only
 *       # マガジンのカバーだけ登録する（記事は読まない・触らない）
 * exit: 0 = 正常終了（対象なし・日次上限待ちは件数を別記）/ 1 = どこかで失敗・要ログイン
 * ---------------------------------------------------------------------------
 *
 * npm run note-sync-routine — note の記事単位の同期。土曜の収集の後段（`weekly-collect` の note-sync 段）が収集用 worktree（`.claude/worktrees/weekly-collect`）で回す。`scripts/note/note-sync-routine.mjs` が、直近90日の単品販売額とマガジンの均等配分額の合計が高い順に最大 200 記事（土曜の段は `--max 50 --deadline-min 270`）を `note-update-body --sync` で 1 記事 1 回更新し（配布 PDF は Drive から取り寄せる）、マガジンのカバーも登録して、台帳・実行記録（`data/note/sync-log.json`）・R2・Drive を更新して develop へ push する。日次添付上限 90・締め切り（`--deadline-min`。実測の 1 記事あたりの時間から終わる分だけ更新する）・Drive が読めない（取り寄せが 3 件続けて失敗し、再起動しても続く。PDF の要る記事だけ）分は deferred として次回へ保留する。画像の挿入・エディタの読み込みの一時的な失敗は単発で 1 回だけやり直す。SIGTERM を受けたら次の記事を始めずに記録して終わる（2026-10-24 は 180 分で打ち切られて記録も残らなかった）。前提は note にログイン済みのプロファイル。計画だけ見るなら `npm run note-sync-routine -- --dry-run`（どの checkout でも可）。本番はブランチに乗った HEAD では拒否するので、運営者が端末で取り直すときは収集用 worktree で `node scripts/ops/weekly-collect.mjs --only note-sync`。試験直前に 1 資格だけ先に流すなら収集用 worktree で `node scripts/note/note-sync-routine.mjs --only 'content/note/1級・2級土木/1級土木/'`（同じ手順・マガジンのカバーは触らない）。マガジンのカバーだけなら `--magazines-only`（記事は読まない）。マガジンは記事の連続失敗では止めず、止めるのはログイン切れだけ（account ゲートの exit 2 は同じ誌を 1 回だけやり直し、2 回続けて 2 のときだけ止める。DN-0568）。手で `note-update-body --list` を流さない（PDF 取り寄せ・台帳 push・二重起動の防止を通らない）。罠: 見た目を変えたら `note-cover-tokens.json` の `designVersion` を上げないとカバーは再登録されない。上げると全件が数週に分けて登録し直される。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { loadNoteCoverInventory } from '../lib/note-cover-inventory.mjs';
import { renderNoteCharacterCover } from '../lib/note-character-cover.mjs';
import { fetchCreatorMagazines } from '../lib/note-api.mjs';
import {
  designVersions, fetchLiveArticles, fetchLiveMagazines, planCoverWork, readLedger, recordCover, sameImage, writeLedger,
} from '../lib/note-cover-live.mjs';
import { buildSyncPlan, countPlan, orderForRun, withLiveCovers } from '../lib/note-sync-plan.mjs';
import { classifyPatchRun, planPatches } from '../lib/note-patch-route.mjs';
import { readSyncSignals } from '../lib/note-sync-priority.mjs';
import { classifyNoteSyncRun, reconcileNoteSync } from '../lib/note-sync-results.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { NOTE_CREATOR } from '../lib/site-identity.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { lastLines, runAccountGated, runWithRetry } from '../lib/note-sync-save.mjs';
import { runNodeMerged } from '../lib/spawn-merged-output.mjs';
import { setAsideStalePdfs } from '../lib/note-pdf-freshness.mjs';
import { DRIVE_FAIL_LIMIT, driveState, fitCount, isTransientFailure, perArticleMs } from '../lib/note-sync-budget.mjs';

const TAG = '[note-sync]';
const args = process.argv.slice(2);
const VALUE_FLAGS = ['--max', '--deadline-min', '--only'];
const unknown = args.filter((arg, i) => !['--dry-run', '--no-push', '--magazines-only', ...VALUE_FLAGS].includes(arg) && !VALUE_FLAGS.includes(args[i - 1]));
if (unknown.length) { console.error(`${TAG} 知らない引数: ${unknown.join(' ')}。note に触らず終える（使い方は冒頭コメント）`); process.exit(2); }
const DRY = args.includes('--dry-run');
const NO_PUSH = args.includes('--no-push');
const MAX = Number(args[args.indexOf('--max') + 1]) || 200;
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
if (args.includes('--only') && !ONLY) { console.error('--only にはパスの先頭（例: content/note/1級・2級土木/1級土木/）が要る'); process.exit(2); }
const MAGAZINES_ONLY = args.includes('--magazines-only');
if (ONLY && MAGAZINES_ONLY) { console.error('--only と --magazines-only は同時に使えない'); process.exit(2); }
const DEADLINE_MIN = args.includes('--deadline-min') ? Number(args[args.indexOf('--deadline-min') + 1]) : null;
if (args.includes('--deadline-min') && !(DEADLINE_MIN > 0)) { console.error('--deadline-min には分（正の数）が要る'); process.exit(2); }
// 締め切りの手前で区切れるよう、1 回の note-update-body に渡す記事を小さく保つ（25 だと 1 塊に 90 分かかった）
const CHUNK = 10;
// Drive の取り寄せ 1 件の上限。読み取りが停滞すると 1 件に数分かかったうえで失敗した（2026-10-24）
const PULL_TIMEOUT_MS = 180_000;
const WORK = join(ROOT, '.tmp/note-sync-routine');
const SYNC_LOG = datasetPath('note.sync-log');
const STATE_PATHS = [
  '.claude/state/note-republish-hashes.json', '.claude/state/note-update-aborted.json', '.claude/state/note-attach-done.json',
  '.claude/state/note-attachment-loss.json', SYNC_LOG, '.claude/state/assets/manifest.json', '.claude/state/assets/drive-manifest.json',
];

const problems = [];
const startedMs = Date.now();
const deadline = DEADLINE_MIN ? startedMs + DEADLINE_MIN * 60_000 : null;
// 段の上限で止められた（weekly-collect が SIGTERM を送る）ときは、次の塊を始めずに実行記録と台帳を書いて終わる
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { if (!stopping) console.error(`${TAG} ${sig} を受けた。次の記事を始めずに記録して終わる`); stopping = true; });
}
const git = (a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
// stdout と stderr は書かれた順のまま集める（つなぐと ABORT が最後の記事に結び付く・DN-1301）
const node = (a, log, timeout) => {
  const r = runNodeMerged(a, { cwd: ROOT, log, timeout });
  if (r.timedOut) return { status: 124, out: `${r.out}\n[note-sync] ${Math.round(timeout / 1000)} 秒で打ち切り（Drive の読み取りの停滞を疑う）` };
  return { status: r.status ?? 1, out: r.out };
};
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
function notify(message) {
  if (process.platform !== 'darwin') return;
  spawnSync('osascript', ['-e', `display notification "${message}" with title "doboku-note note 同期"`]);
}

// 人の checkout で本番を走らせると、今いるブランチへ台帳を commit してしまう
if (!DRY && git(['symbolic-ref', '-q', 'HEAD']).status === 0) {
  console.error(`${TAG} ブランチに乗った HEAD では本番を実行しない（収集用 worktree で動かす: node scripts/ops/weekly-collect.mjs --only note-sync）。--dry-run は可`);
  process.exit(1);
}

// Drive 本体が止まっていると、マウントの読み出しが全部 ETIMEDOUT になる（2026-10-04 の週次・DN-0567）。
// 最初の取り寄せの前に 1 回だけ確かめ、止まっていれば起動して待つ。
let driveChecked = false;
function ensureDriveRunning() {
  if (driveChecked || process.platform !== 'darwin') return;
  driveChecked = true;
  if (spawnSync('pgrep', ['-f', 'Google Drive.app/Contents/MacOS/Google Drive']).status === 0) return;
  console.log(TAG + ' Google Drive の本体が止まっていたので起動して 60 秒待つ');
  spawnSync('open', ['-a', 'Google Drive']);
  spawnSync('sleep', ['60']);
}

// Drive 本体が動いていても読み取りが止まることがある（2026-10-24 の週次で取り寄せ 33 件が数分ずつかかって失敗）。
// 連続で失敗したら 1 回だけ本体を再起動して待つ。
function restartDrive() {
  if (process.platform !== 'darwin') return;
  console.log(`${TAG} Drive の取り寄せが ${DRIVE_FAIL_LIMIT} 件続けて失敗したので、Google Drive を再起動して 60 秒待つ`);
  spawnSync('osascript', ['-e', 'quit app "Google Drive"']);
  spawnSync('sleep', ['5']);
  spawnSync('open', ['-a', 'Google Drive']);
  spawnSync('sleep', ['60']);
}

const pullPdf = (item) => node(['scripts/storage/drive-vault-sync.mjs', '--pull', '--path', item.pdfPullPath || `${dirname(item.path)}/`, '--commit'], null, PULL_TIMEOUT_MS);
const pullWhy = (out) => out.split('\n').filter((l) => /FAIL|vault に無い|コピー失敗|台帳と違う|マウント|打ち切り|ETIMEDOUT/.test(l)).slice(0, 2).join(' / ').trim().slice(0, 300);

/** 1 つの記事一覧を note-update-body に渡し、かかった時間と出力を返す */
function runUpdate(chunk) {
  mkdirSync(WORK, { recursive: true });
  const list = join(WORK, `list-${stamp()}.txt`);
  writeFileSync(list, chunk.map((x) => x.path).join('\n') + '\n');
  const t0 = Date.now();
  const run = node(['scripts/note/note-update-body.mjs', '--sync', '--list', list, '--commit', '--max-consecutive-fail', '5'], list.replace(/\.txt$/, '.log'));
  return { ...run, ms: Date.now() - t0 };
}

/** 部分更新に回せる記事を note-patch-body に渡し、結果の JSON（開けなければ null）とかかった時間を返す */
function runPatches(inputs) {
  mkdirSync(WORK, { recursive: true });
  const file = join(WORK, `patch-${stamp()}.json`); const out = file.replace(/\.json$/, '-result.json');
  writeFileSync(file, JSON.stringify({ items: inputs }, null, 2) + '\n');
  const t0 = Date.now();
  node(['scripts/note/note-patch-body.mjs', '--patches', relative(ROOT, file), '--out', relative(ROOT, out), '--commit'], file.replace(/\.json$/, '.log'));
  return { results: existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null, ms: Date.now() - t0 };
}

async function syncArticles(planned) {
  // 文の書き換え・段落の追加だけの記事は、本文を消さずに直す（PDF 添付を上げ直さない）
  const { patches } = planPatches(ROOT, planned);
  console.log(`${TAG} 部分更新で足りる記事 ${patches.size} / 本文を直す記事 ${planned.filter((x) => x.parts.includes('body')).length}（残りは全文の貼り直し）`);
  const items = planned.slice();
  const updated = []; const failed = []; const deferred = []; let attempted = 0;
  const defer = (list, reason) => deferred.push(...list.map((item) => ({ path: item.path, parts: item.parts, reason })));
  // 1 記事あたりの見込みは、この実行で更新を試みた記事数と note-update-body にかかった時間から出す
  let spentMs = 0; let tried = 0;
  let drive = { consecutive: 0, restarted: false, down: false };
  let i = 0;
  while (i < items.length) {
    if (stopping) { defer(items.slice(i), 'stopped'); return { updated, failed, deferred, attempted, stopped: true }; }
    const n = fitCount({ now: Date.now(), deadline, perMs: perArticleMs({ articles: tried, elapsedMs: spentMs }), max: CHUNK });
    if (n < 1) {
      defer(items.slice(i), 'time-budget');
      console.log(`${TAG} 締め切り（開始から ${DEADLINE_MIN} 分）までに次の記事が終わらない見込みなので区切る（更新 ${updated.length}・失敗 ${failed.length}・翌週へ ${items.length - i}）`);
      return { updated, failed, deferred, attempted, stopped: true };
    }
    let slice = items.slice(i, i + n);
    i += slice.length;
    const small = slice.filter((x) => patches.has(x.path));
    if (small.length) {
      const run = runPatches(small.map((x) => patches.get(x.path)));
      const r = classifyPatchRun(small, run.results);
      for (const x of small) patches.delete(x.path); // 部分更新は 1 回だけ試す
      updated.push(...r.updated); failed.push(...r.failed);
      const done = r.updated.length + r.failed.length;
      spentMs += run.ms; tried += done; attempted += done;
      console.log(`${TAG} 部分更新 ${small.length} 本: 反映 ${r.updated.length}・失敗 ${r.failed.length}・全文の貼り直しへ ${r.rest.length}`);
      const rest = new Map(r.rest.map((x) => [x.path, x]));
      const kept = slice.filter((x) => !small.includes(x) || rest.has(x.path)).map((x) => rest.get(x.path) ?? x);
      items.splice(i - slice.length, slice.length, ...kept);
      i -= slice.length - kept.length;
      slice = kept;
    }
    // 本文を上げ直す記事の配布 PDF を Drive から取り寄せる。取り寄せられなかった記事は note へ送らない
    // （送ると note-update-body が「添付がローカルに無い」で 1 本ずつ失敗し、5 本続くと残り全部が止まる。
    //   2026-10-04 の週次は BK-01 道路の 7 本でこれに当たり、以降の記事とマガジンが反映されなかった）
    // Drive が読めないと分かったら、PDF の要る記事は翌週へ回し、要らない記事の更新は続ける
    const chunk = [];
    for (const item of slice) {
      if (item.needsPdfPull) {
        if (drive.down) { defer([item], 'drive-unavailable'); continue; }
        ensureDriveRunning();
        let r = pullPdf(item);
        drive = driveState(drive, r.status === 0);
        if (drive.restart) {
          restartDrive();
          drive = { ...drive, restart: false, restarted: true, consecutive: 0 };
          r = pullPdf(item);
          drive = driveState(drive, r.status === 0);
        }
        if (r.status !== 0) {
          const why = pullWhy(r.out);
          if (drive.down) {
            problems.push(`Drive から配布 PDF を読めない（再起動しても ${drive.consecutive} 件続けて失敗）。原因は同じ回の drive 段（scripts/checks/check-drive-readable.mjs）の結果を見る。PDF の要る記事は翌週へ回した${why ? `（${why}）` : ''}`);
            defer([item], 'drive-unavailable');
          } else {
            failed.push({ path: item.path, parts: item.parts, reason: `配布 PDF を取り寄せられない${why ? `: ${why}` : ''}` });
          }
          continue;
        }
      }
      chunk.push(item);
    }
    if (!chunk.length) continue;
    const run = runUpdate(chunk);
    spentMs += run.ms;
    if (run.status === 2) { // account gate（dobokunote 未ログイン）
      problems.push('note にログインできていない（account gate で停止）');
      notify('note のログインが切れています。同期を止めました');
      defer([...chunk, ...items.slice(i)], 'logged-out');
      return { updated, failed, deferred, attempted, stopped: true, loggedOut: true };
    }
    const results = classifyNoteSyncRun(chunk, run.out);
    tried += chunk.length - results.remaining.length;
    if (results.remaining.length) {
      // 中断した本人を含めず、締切・Drive・ログインの検査を次の塊でも通す。
      const finished = slice.filter(item => !results.remaining.includes(item));
      items.splice(i - slice.length, slice.length, ...finished, ...results.remaining);
      i -= results.remaining.length;
      console.log(TAG + ' 時間切れ後の未着手 ' + results.remaining.length + ' 件を次の処理に戻した');
    }
    updated.push(...results.updated); deferred.push(...results.deferred);
    attempted += results.attempted;
    // 画像の挿入・エディタの読み込みの一時的な失敗は、単発で 1 回だけ流し直す（note-update-body の案内どおり）
    for (const f of results.failed) {
      const item = chunk.find((x) => x.path === f.path);
      const now = Date.now();
      if (!item || !isTransientFailure(f.reason) || stopping || fitCount({ now, deadline, perMs: perArticleMs({ articles: tried, elapsedMs: spentMs }), max: 1 }) < 1) { failed.push(f); continue; }
      const retry = runUpdate([item]);
      spentMs += retry.ms; tried += 1;
      const again = classifyNoteSyncRun([item], retry.out);
      if (again.updated.length) { updated.push(...again.updated); console.log(`${TAG} 一時的な失敗を単発でやり直して反映: ${item.path}`); }
      else failed.push({ ...f, reason: `単発でやり直しても失敗: ${again.failed[0]?.reason ?? f.reason}` });
    }
    if (results.dailyLimit) {
      defer(items.slice(i), 'attachment-daily-limit');
      console.log(`${TAG} 添付の日次上限で停止（更新 ${updated.length}・失敗 ${failed.length}・翌日以降 ${deferred.length}）。残りは次回の反映計画に残す`);
      return { updated, failed, deferred, attempted, stopped: true };
    }
    if (results.launchBlocked) {
      // 起動の関所（空きメモリ・別の Chrome が稼働中）が起動を見送った。続けても同じなので、残りを次回へ回して止める（失敗には数えない・DN-0954・DN-1316）
      const busy = results.launchBlocked.startsWith('browser-busy');
      defer(items.slice(i), busy ? 'browser-busy' : 'low-memory');
      problems.push(busy
        ? '起動見送り（ログイン切れではない）: doboku-note のプロファイルを使う Chrome が稼働中でブラウザを起動できず、残りの記事を次回へ回した（その作業が終わってから取り直す）'
        : '空きメモリ不足でブラウザを起動できず、残りの記事を次回へ回した（Claude Desktop・Chrome を閉じて取り直す）');
      console.log(`${TAG} ${busy ? '別の Chrome が稼働中' : '空きメモリ不足'}で停止（更新 ${updated.length}・失敗 ${failed.length}・次回へ ${deferred.length}）`);
      return { updated, failed, deferred, attempted, stopped: true };
    }
    console.log(`${TAG} 記事 ${i}/${items.length}（更新 ${updated.length}・失敗 ${failed.length}・翌週へ ${deferred.length}・1 記事 ${(perArticleMs({ articles: tried, elapsedMs: spentMs }) / 60_000).toFixed(1)} 分）`);
    if (/\[ABORT\] \d+ 本連続で失敗/.test(run.out)) { defer(items.slice(i), 'consecutive-failures'); problems.push('記事の更新が連続で失敗したので残りを止めた（note 側の変更・レート制限を疑う）'); return { updated, failed, deferred, attempted, stopped: true }; }
  }
  return { updated, failed, deferred, attempted, stopped: false };
}

async function liveMagazine(noteKey) {
  try {
    return (await fetchCreatorMagazines(NOTE_CREATOR)).find((m) => m.key === noteKey);
  } catch {
    await new Promise((r) => setTimeout(r, 5000));
    return (await fetchCreatorMagazines(NOTE_CREATOR)).find((m) => m.key === noteKey);
  }
}

async function syncMagazines(items, byKey, design) {
  const updated = []; const failed = [];
  const ledger = readLedger();
  for (const item of items) {
    const target = byKey.get(item.key);
    const dir = target.imagePath.replace(/\/_cover\.png$/, '');
    try {
      const { buffer } = await renderNoteCharacterCover(ROOT, target.input);
      const dest = join(ROOT, target.imagePath);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest + '.tmp', buffer); renameSync(dest + '.tmp', dest);
    } catch (error) { failed.push({ key: item.key, reason: `生成失敗: ${error.message}` }); continue; }
    // account ゲートの exit 2 は同じ誌を 1 回だけやり直し、2 回続けて 2 のときだけログイン切れとして止める（DN-0568）
    const run = runAccountGated(() => node(['scripts/note/note-magazine-cover.mjs', '--key', item.noteKey, '--dir', dir, '--commit'], join(WORK, `mag-${item.noteKey}-${stamp()}.log`)));
    if (run.loggedOut) { problems.push(`note にログインできていない（account gate で 2 回続けて停止: ${item.key}）`); notify('note のログインが切れています。同期を止めました'); break; }
    if (run.attempts > 1 && run.status === 0) console.log(`${TAG} マガジン ${item.key}: account gate の一時的な失敗をやり直しで通過`);
    if (run.status !== 0) { failed.push({ key: item.key, reason: `登録失敗（exit ${run.status}）` }); continue; }
    // 登録後の確認で一覧を読む。会社 PC のプロキシは一時的に 407 を返すので 1 回だけ読み直し、それでも読めなければ
    // その誌だけ失敗にして次へ進む（例外で全体が落ちると台帳が push されない。2026-10-07 に 40 誌目で落ちた）
    let live;
    try {
      live = await liveMagazine(item.noteKey);
    } catch (error) {
      failed.push({ key: item.key, reason: `登録後の確認で一覧を読めない: ${String(error.message).slice(0, 120)}` });
      continue;
    }
    if (!live?.cover || sameImage(live.cover, item.liveUrl)) { failed.push({ key: item.key, reason: '登録後も画像 URL が変わらない' }); continue; }
    recordCover(ledger, target, { design: design.magazine, noteKey: item.noteKey, liveUrl: live.cover, sha256: createHash('sha256').update(readFileSync(join(ROOT, target.imagePath))).digest('hex') });
    writeLedger(ROOT, ledger);
    updated.push({ key: item.key });
  }
  return { updated, failed };
}

function appendSyncLog(entry) {
  const p = join(ROOT, SYNC_LOG);
  const log = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { runs: [] };
  log.runs = [entry, ...(log.runs || [])].slice(0, 12); // 直近 12 回（週次レビューと管理画面が読む）
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(log, null, 2) + '\n');
}

function commitAndPush() {
  git(['add', '--', ...STATE_PATHS.filter((p) => existsSync(join(ROOT, p)))]);
  if (git(['diff', '--cached', '--quiet']).status === 0) return;
  const c = git(['commit', '-q', '-m', 'chore(note-sync): 週次の記事単位の同期を台帳へ記録 [skip ci]']);
  if (c.status !== 0) { problems.push(`commit 失敗: ${c.stderr || c.stdout}`); return; }
  if (NO_PUSH) return;
  for (let i = 0; i < 3; i++) {
    git(['fetch', '-q', 'origin', 'develop']);
    if (git(['rebase', '-q', 'origin/develop']).status !== 0) { git(['rebase', '--abort']); problems.push('develop への rebase が衝突した'); return; }
    if (git(['push', '-q', 'origin', 'HEAD:develop']).status === 0) return;
  }
  problems.push('develop へ push できなかった');
}

// ---- 1. 計画
const startedAt = new Date().toISOString();
// 計画の前に、Drive の控えと違う版の配布 PDF を脇へよける。残すと旧版を「変わった PDF」と見て note へ貼り直す（DN-1558）
if (!MAGAZINES_ONLY) {
  const aside = setAsideStalePdfs(ROOT, join(WORK, `stale-pdf-${stamp()}`), { dryRun: DRY });
  console.log(`${TAG} 手元の配布 PDF ${aside.checked} 件を Drive の控えと照合: 違う版 ${aside.stale.length} 件${aside.stale.length ? (DRY ? '（本番ではよけてから計画する。下の計画はよける前の値）' : `を ${relative(ROOT, WORK)}/ へよけた`) : ''}`);
}
const plan = MAGAZINES_ONLY ? { items: [] } : await buildSyncPlan(ROOT);
const { targets } = await loadNoteCoverInventory(ROOT);
const byKey = new Map(targets.map((t) => [t.key, t]));
const design = designVersions(ROOT);
// --only のときは対象の記事だけを note から読む（全件の読み込みは週次の全件同期だけでよい）。
// 全件だと約 900 件 × 250ms 待ち＋会社 PC のプロキシで 10 分超かかり、40 本の反映が始まらなかった（2026-10-07）。
// 集計（counts）と実行記録の plan も対象の範囲だけになる（記録には only を残す）。
const scope = ONLY ? plan.items.filter(i => i.path.startsWith(ONLY)) : plan.items;
const liveArticles = MAGAZINES_ONLY ? {} : await fetchLiveArticles(ONLY ? targets.filter((t) => t.key.startsWith(ONLY)) : targets);
withLiveCovers(plan, liveArticles);
const counts = countPlan(scope);
const articles = MAGAZINES_ONLY ? [] : orderForRun(plan.items, readSyncSignals(ROOT), ONLY).slice(0, MAX);
const ledger = readLedger();
// --only はマガジンのカバーを触らないので、マガジンの一覧も読まない
const liveMagazines = ONLY ? {} : await fetchLiveMagazines(ROOT, targets, ledger);
const magPlan = planCoverWork({ targets: ONLY ? [] : targets.filter((t) => t.kind === 'magazine'), ledger, design, liveArticles: {}, liveMagazines });
console.log(`${TAG} 記事${ONLY ? `（${ONLY} の範囲）` : ''}: 反映済み ${counts.synced} / 反映待ち ${counts.ready}（今回 ${articles.length}${ONLY ? `・${ONLY} のみ` : ''}）/ 止まっている ${counts.blocked} ${JSON.stringify(counts.blockers)}`);
console.log(`${TAG} 部品: ${JSON.stringify(counts.parts)} / PDF 取り寄せ ${counts.pdfPull} / マガジン 要登録 ${magPlan.pending.length}・保留 ${magPlan.hold.length}`);

if (DRY) {
  const { patches, reasons } = planPatches(ROOT, articles);
  console.log(`${TAG} 本文を消さずに直せる記事 ${patches.size} / 全文の貼り直し ${reasons.size}`);
  for (const [path, reason] of reasons) console.log(`  全文: ${path}（${reason}）`);
  for (const x of articles.slice(0, 30)) console.log(`  #${x.rank} ${x.path}（単品 ${x.priority.directYen ?? "—"}・マガジン按分 ${x.priority.magazineShareYen ?? "—"}・前月PV ${x.priority.pageViews ?? "—"}・${x.parts.join('・')}${x.needsPdfPull ? '・PDF 取り寄せ' : ''}）`);
  process.exit(0);
}

// ---- 2〜4. 更新
const art = articles.length ? await syncArticles(articles) : { updated: [], failed: [], deferred: [], attempted: 0, stopped: false };
// マガジンは記事と別の設定画面なので、記事の連続失敗（PDF 欠落など）では止めない。止めるのはログイン切れだけ。
// 以前は art.stopped で飛ばしており、BK-01 道路の PDF 欠落が毎週マガジン 38 誌の登録を止めていた（2026-10-07）。
const mag = art.loggedOut || stopping || !magPlan.pending.length ? { updated: [], failed: [] } : await syncMagazines(magPlan.pending, byKey, design);

// ---- 5. 保存・記録
// 保存は冪等なので 1 回だけ再試行し、落ちたら理由（出力の末尾）を problems とログへ残す（DN-0763）
const save = (args, label) => {
  const r = runWithRetry(() => node(args));
  if (r.status === 0) return;
  console.error(`${TAG} ${label}の出力（末尾・${r.attempts} 回試行）:`);
  for (const l of lastLines(r.out)) console.error(`  ${l}`);
  problems.push(`${label}（${r.reason}）`);
};
if (art.updated.some((x) => x.parts.includes('cover'))) {
  save(['scripts/storage/asset-offload.mjs', '--group', 'note-cover-png', '--include-untracked', '--skip-existing', '--commit'], '記事カバーを R2 へ保存できなかった（asset-offload）');
}
if (mag.updated.length) {
  save(['scripts/storage/drive-vault-sync.mjs', '--group', 'note-magazine-cover-png', '--commit'], 'マガジンカバーを Drive へ保存できなかった（drive-vault-sync）');
}
// 選んだ記事が更新・失敗・次回へのどれにも無い、または 2 か所にあるときは、記録を成功に見せない（DN-1357）
const tally = reconcileNoteSync(articles, art);
if (tally.missing.length) art.deferred.push(...tally.missing.map((x) => ({ path: x.path, parts: x.parts, reason: 'unaccounted' })));
if (!tally.ok) problems.push(`同期の件数が合わない（選んだ ${articles.length}・行き先なし ${tally.missing.length}・二重 ${tally.duplicated.length}・対象外 ${tally.unexpected.length}）`);
appendSyncLog({
  startedAt, finishedAt: new Date().toISOString(),
  plan: { synced: counts.synced, ready: counts.ready, blocked: counts.blocked, blockers: counts.blockers, ...(ONLY ? { only: ONLY } : {}), ...(MAGAZINES_ONLY ? { magazinesOnly: true } : {}) },
  articles: { selected: articles.length, attempted: art.attempted, updated: art.updated, failed: art.failed, deferred: art.deferred },
  magazines: { attempted: magPlan.pending.length, updated: mag.updated, failed: mag.failed },
  problems,
});
commitAndPush();

console.log(`${TAG} 更新 記事 ${art.updated.length}/${articles.length}・マガジン ${mag.updated.length}/${magPlan.pending.length}`);
if (art.deferred.length) {
  const by = Object.entries(art.deferred.reduce((m, d) => ({ ...m, [d.reason]: (m[d.reason] ?? 0) + 1 }), {}));
  const label = { 'attachment-daily-limit': '添付の日次上限', 'time-budget': '締め切り', 'drive-unavailable': 'Drive が読めない', stopped: '止められた', 'logged-out': 'ログイン切れ', 'consecutive-failures': '連続失敗で停止', unaccounted: '行き先なし' };
  console.log(`${TAG} 未反映 ${art.deferred.length} 記事は次回へ回す（${by.map(([r, n]) => `${label[r] ?? r} ${n}`).join('・')}）`);
}
if (art.failed.length || mag.failed.length || problems.length) {
  for (const f of [...art.failed, ...mag.failed].slice(0, 20)) console.error(`${TAG} ✗ ${f.path || f.key}: ${f.reason}`);
  for (const p of problems) console.error(`${TAG} ✗ ${p}`);
  if (!problems.some((p) => p.includes('ログイン'))) notify(`note 同期で ${art.failed.length + mag.failed.length + problems.length} 件の問題（管理画面 /content/note-sync）`);
  process.exit(1);
}
