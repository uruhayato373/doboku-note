/**
 * stale-browser.mjs — doboku-note の Playwright プロファイルを使う Chrome が残っているかを調べ、持ち主の居ない取り残しだけを閉じる（DN-1316）。
 * ---------------------------------------------------------------------------
 * 背景（2026-11-28）: 土曜の収集（scripts/ops/weekly-collect.mjs）で、playwright-note-profile を使う Chrome が稼働したまま
 *   pre の 8 段と post の note-live が「[playwright-launch] 起動を見送り」で失敗した（ログイン切れではない）。
 *   pid は段ごとに入れ替わっており、取り残し 1 本ではなく、別の作業が同じプロファイルで動いていた可能性が高い。
 *
 * 方針（閉じるのは「誰も操れない取り残し」だけ。それ以外は待って知らせる）:
 *   - 対象は --user-data-dir が doboku-note の Playwright プロファイル置き場の配下にある Chrome の本体（--type= の無いプロセス）だけ。
 *     運営者がふだん使う Chrome（既定のプロファイル）は対象にならない。
 *   - 閉じてよい（orphan）のは、Playwright が起動した印（--remote-debugging-pipe）があり、親プロセスが居ない（ppid 1 か一覧に無い）もの。
 *     Playwright の Node が落ちた後の Chrome は、もう誰もパイプで操れない。
 *   - 親が生きているもの（auth:login で人が操作中・別セッションの note の作業など）は閉じない。親の pid とコマンドを添えて知らせ、待つ。
 *   - 閉じる前に、閉じる対象（pid・プロファイル・起動からの時間）を呼び出し側の記録とログへ出す（closeOrphans の onBeforeClose）。
 *   - win32 は親子の一覧を取らない（土曜の収集は Mac だけ）。一覧が取れないときは null＝判定不能で、何も閉じない。
 * ---------------------------------------------------------------------------
 */
import { spawnSync } from 'node:child_process';

import { profilesRootFor } from './playwright-launch.mjs';
import { browsersUsingProfilesUnder } from './process-list.mjs';

/** ps の etime（[[DD-]HH:]MM:SS）を秒へ。読めなければ null（pure） */
export function parseEtime(text) {
  const m = String(text ?? '').trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return null;
  const [, d = '0', h = '0', min, s] = m;
  return ((Number(d) * 24 + Number(h)) * 60 + Number(min)) * 60 + Number(s);
}

/** `ps -axo pid=,ppid=,etime=,command=` の出力を行へ（pure） */
export function parseProcessTree(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => {
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
      if (!m) return null;
      return { pid: m[1], ppid: m[2], etimeSec: parseEtime(m[3]), command: m[4].trim() };
    })
    .filter(Boolean);
}

/** pid・ppid・経過時間つきのプロセス一覧。win32 と取得失敗は null（判定不能） */
export function listProcessTree({ platform = process.platform, spawn = spawnSync, timeout = 15_000 } = {}) {
  if (platform === 'win32') return null;
  try {
    const r = spawn('ps', ['-axo', 'pid=,ppid=,etime=,command='], { timeout, encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024 });
    if (r.error || r.status !== 0) return null;
    return parseProcessTree(r.stdout);
  } catch {
    return null;
  }
}

/**
 * プロファイル置き場の配下を使う Chrome の本体を、持ち主の有無で分ける（pure）。rows が null なら null。
 * @returns {{ orphans: object[], held: object[] } | null}
 */
export function findStaleBrowsers(rows, profilesRoot, { platform = process.platform } = {}) {
  if (!rows) return null;
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  const hits = browsersUsingProfilesUnder(rows, profilesRoot, { platform });
  const orphans = [];
  const held = [];
  for (const hit of hits ?? []) {
    const row = byPid.get(hit.pid);
    // 描画・GPU などの子（--type=）は本体と一緒に終わるので数えない
    if (!row || /\s--type=/.test(row.command)) continue;
    const parent = row.ppid && row.ppid !== '1' ? byPid.get(row.ppid) : null;
    const entry = {
      pid: row.pid,
      ppid: row.ppid ?? null,
      profile: hit.userDataDir.split(/[\\/]/).filter(Boolean).at(-1) ?? hit.userDataDir,
      userDataDir: hit.userDataDir,
      etimeSec: row.etimeSec ?? null,
      parentCommand: parent ? parent.command.slice(0, 160) : null,
    };
    const automated = /--remote-debugging-pipe\b/.test(row.command);
    if (automated && !parent) orphans.push(entry);
    else held.push(entry);
  }
  return { orphans, held };
}

const minutes = (sec) => (Number.isFinite(sec) ? `${Math.round(sec / 60)} 分` : '不明');

/** 1 本の説明（pure） */
export function describeBrowser(b) {
  const owner = b.parentCommand ? `親 pid ${b.ppid}: ${b.parentCommand.slice(0, 80)}` : `親なし（pid ${b.ppid ?? '?'}）`;
  return `pid ${b.pid}（${b.profile}・起動から ${minutes(b.etimeSec)}・${owner}）`;
}

/** 待っても残った Chrome の知らせ（pure）。「起動を見送り」を含めて、weekly-collect-plan の failureCauses がログイン切れと分けられるようにする */
export function heldNotice(held, waitedMin) {
  return `[stale-browser] 起動を見送り: doboku-note のプロファイルを使う Chrome が ${waitedMin} 分待っても残っている — ${held.map(describeBrowser).join(' / ')}。親の作業が終わるのを待つか、その作業を止めてから --only <段> で取り直す`;
}

/**
 * 取り残し（orphans）を SIGTERM で閉じる。閉じる前に onBeforeClose(entry) を呼んで記録を残す。
 * @returns {{ closed: object[], failed: { pid: string, error: string }[] }}
 */
export function closeOrphans(orphans, { kill = process.kill.bind(process), onBeforeClose = () => {} } = {}) {
  const closed = [];
  const failed = [];
  for (const entry of orphans) {
    onBeforeClose(entry);
    try {
      kill(Number(entry.pid), 'SIGTERM');
      closed.push(entry);
    } catch (e) {
      // 既に終わっていた（ESRCH）は閉じたのと同じ
      if (e?.code === 'ESRCH') closed.push(entry);
      else failed.push({ pid: entry.pid, error: String(e?.message ?? e).slice(0, 160) });
    }
  }
  return { closed, failed };
}

/**
 * 残った Chrome を片付けて、空くまで待つ。取り残しは閉じ、持ち主の居るものは waitMs まで intervalMs ごとに見直す。
 * 依存（一覧・kill・sleep・ログ）は注入できる（テストは実プロセスに触れない）。
 * @returns {Promise<{ status: 'clear'|'held'|'unknown', closed: object[], closeFailed: object[], held: object[], waitedMs: number, notice: string|null }>}
 */
export async function settleStaleBrowsers({
  profilesRoot = profilesRootFor(),
  waitMs = 0,
  intervalMs = 60_000,
  listRows = () => listProcessTree(),
  kill,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = () => {},
  now = () => Date.now(),
} = {}) {
  const closed = [];
  const closeFailed = [];
  const started = now();
  if (!profilesRoot) return { status: 'unknown', closed, closeFailed, held: [], waitedMs: 0, notice: 'プロファイル置き場を解決できず、残った Chrome を調べられない' };
  // 閉じに行くのは 1 本につき 1 回だけ。SIGTERM の後も残る取り残しは、持ち主の居るものと同じく待って知らせる
  const tried = new Set();
  for (;;) {
    const found = findStaleBrowsers(listRows(), profilesRoot);
    if (!found) return { status: 'unknown', closed, closeFailed, held: [], waitedMs: now() - started, notice: 'プロセス一覧を取れず、残った Chrome を調べられない' };
    const fresh = found.orphans.filter((b) => !tried.has(b.pid));
    if (fresh.length) {
      for (const b of fresh) tried.add(b.pid);
      const r = closeOrphans(fresh, { kill, onBeforeClose: (b) => log(`持ち主の居ない取り残しを閉じる: ${describeBrowser(b)} ${b.userDataDir}`) });
      closed.push(...r.closed);
      closeFailed.push(...r.failed);
      // 閉じた Chrome が終わるのを少し待ってから見直す
      await sleep(Math.min(intervalMs, 5_000));
      continue;
    }
    const held = [...found.held, ...found.orphans];
    if (!held.length) return { status: 'clear', closed, closeFailed, held: [], waitedMs: now() - started, notice: null };
    const waited = now() - started;
    if (waited >= waitMs) {
      return { status: 'held', closed, closeFailed, held, waitedMs: waited, notice: heldNotice(held, Math.round(waited / 60_000)) };
    }
    log(`doboku-note のプロファイルを使う Chrome が稼働中。空くのを待つ（${Math.round(waited / 60_000)}/${Math.round(waitMs / 60_000)} 分）: ${held.map(describeBrowser).join(' / ')}`);
    await sleep(intervalMs);
  }
}
