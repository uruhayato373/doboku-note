/** Results emitted by note-update-body; daily quota is a bounded deferral, never a successful update. */
export function parseNoteSyncRun(text) {
  const result = {};
  let cur = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^\[(article|skip)\] (n[0-9a-f]+)/);
    if (m) { cur = m[2]; result[cur] = m[1] === 'skip' ? `skip: ${line.slice(0, 160)}` : null; continue; }
    const timeout = line.match(/^\[TIMEOUT\] (n[0-9a-f]+)\s/);
    if (timeout && timeout[1] === cur && result[cur] !== 'ok') {
      result[cur] = line.slice(0, 160);
      continue;
    }
    const deferred = line.match(/^\[DEFER\] (n[0-9a-f]+) attachment-daily-limit/);
    if (deferred) { result[deferred[1]] = 'attachment-daily-limit'; continue; }
    if (!cur || result[cur]?.startsWith?.('skip')) continue;
    if (/^\[OK\]/.test(line)) result[cur] = 'ok';
    else if (/^\[(FAIL|ABORT|ERROR)\]|ABORT:/.test(line) && result[cur] !== 'ok') result[cur] ||= line.slice(0, 160);
  }
  return result;
}

/**
 * 起動の関所（scripts/lib/playwright-launch.mjs の LaunchGuardError）がブラウザの起動を見送った印。
 * 子プロセスは記事の行を 1 行も出さずに終わるので、印が無いと全記事が「結果なし」の失敗に見えた
 * （空きメモリ LOW_MEMORY は DN-0954。2026-11-28 は別の Chrome が稼働中の BROWSER_ALREADY_RUNNING で同じことが起きた・DN-1316）。
 */
export function launchBlockedReason(text) {
  const m = text.match(/空きメモリ (\d+)MB < 閾値 (\d+)MB/);
  if (m || /LOW_MEMORY/.test(text)) return `low-memory: 空きメモリ不足でブラウザを起動しなかった${m ? `（${m[1]}MB < 閾値 ${m[2]}MB）` : ''}`;
  if (/BROWSER_ALREADY_RUNNING|プロファイルを使う Chrome が既に稼働中/.test(text)) return 'browser-busy: doboku-note のプロファイルを使う Chrome が稼働中でブラウザを起動しなかった（ログイン切れではない）';
  return null;
}

export function classifyNoteSyncRun(items, text) {
  const results = parseNoteSyncRun(text);
  const launchBlocked = launchBlockedReason(text);
  const updated = [], failed = [], deferred = [], remaining = [];
  // 子プロセスがエディタを閉じて [done] を出した場合だけ、未着手の末尾を別プロセスに回す。
  // 出力欠落・別の記事の開始・中断した本人は再送の根拠にしない。
  const timeoutIndex = items.findIndex(item => results[item.noteId]?.startsWith('[TIMEOUT]'));
  const done = text.match(/^\[done\] ok=(\d+) fail=(\d+) skip=(\d+) deferred=(\d+) \/ (\d+)\s*$/m);
  const resume = timeoutIndex >= 0 && !launchBlocked && done && done.index > text.lastIndexOf('[TIMEOUT]') &&
    Number(done[5]) === items.length && done.slice(1, 5).reduce((sum, n) => sum + Number(n), 0) === timeoutIndex + 1 &&
    items.slice(0, timeoutIndex + 1).every(x => results[x.noteId]) &&
    items.slice(timeoutIndex + 1).every(x => !Object.hasOwn(results, x.noteId));
  const limitIndex = items.findIndex((item) => results[item.noteId] === 'attachment-daily-limit');
  for (const [index, item] of items.entries()) {
    const result = results[item.noteId];
    const entry = { path: item.path, parts: item.parts };
    if (resume && limitIndex < 0 && index > timeoutIndex) remaining.push(item);
    else if (result === 'ok') updated.push(entry);
    else if (limitIndex >= 0 && index >= limitIndex && (!result || result === 'attachment-daily-limit')) {
      deferred.push({ ...entry, reason: 'attachment-daily-limit' });
    } else if (launchBlocked && !result) deferred.push({ ...entry, reason: launchBlocked }); // 起動していないので失敗に数えず次回へ
    else failed.push({ ...entry, reason: result || '結果なし（連続失敗で中断された可能性）' });
  }
  return { updated, failed, deferred, remaining, attempted: Object.keys(results).length, dailyLimit: limitIndex >= 0, launchBlocked };
}

/**
 * 選んだ記事がすべて「更新・失敗・次回へ」のどれか 1 つに入っているかを照合する（DN-1357）。
 * 途中で止めた回に、記録のどこにも出ない記事があると「残り 0」に見えて次回の確認から漏れる。
 * @returns {{ ok: boolean, missing: any[], duplicated: string[], unexpected: string[] }} missing は選んだのに行き先の無い記事そのもの
 */
export function reconcileNoteSync(selected, { updated = [], failed = [], deferred = [] }) {
  const seen = new Map();
  for (const x of [...updated, ...failed, ...deferred]) seen.set(x.path, (seen.get(x.path) ?? 0) + 1);
  const want = new Set(selected.map((x) => x.path));
  const missing = selected.filter((x) => !seen.has(x.path));
  const duplicated = [...seen].filter(([, n]) => n > 1).map(([path]) => path);
  const unexpected = [...seen.keys()].filter((path) => !want.has(path));
  return { ok: !missing.length && !duplicated.length && !unexpected.length, missing, duplicated, unexpected };
}
