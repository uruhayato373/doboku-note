// 土木ノートの親エージェント用。会話ログを開かず、明示した要約だけをGit外の端末内に保存する。
// UserPromptSubmit → save (stdin JSON) → Stop。未記録なら番号だけを残す。停止は DN_SESSION_HANDOFF=off。
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');
const labels = { title: '主題', decision: '判断と理由', work: '実施', checks: '検証・未確認', next: '次の条件', refs: '参照' };
const unsafe = /[\p{Cc}\u2028\u2029]|@|https?:\/\/|-----BEGIN|(?:sk-|gh[pousr]_|xox[baprs]-)[\w-]{10,}|AKIA[A-Z0-9]{16}|(?:password|api[_-]?key|token|cookie|authorization|secret|パスワード)\s*["']?\s*[:=：]|bearer\s+\S+/iu;
const pattern = /^[a-f0-9]{24}\.md$/;

function storage() {
  const survey = join(homedir(), 'Documents', 'ChatGPT', 'doboku-note');
  const dir = existsSync(survey) ? join(survey, '引き継ぎ') : join(homedir(), '.local', 'share', 'doboku-note', 'handoffs');
  for (let p = dir; p !== dirname(p); p = dirname(p)) {
    if (existsSync(join(p, '.git')) || (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())) throw Error();
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function checkFile(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!stat.isFile() || stat.nlink !== 1) throw Error();
  return true;
}

function append(path, entry) {
  const keys = Object.keys(labels);
  if (Object.keys(entry).length !== keys.length) throw Error();
  const values = keys.map(k => {
    const v = entry[k];
    if (typeof v !== 'string' || !v.trim() || unsafe.test(v) || v.length > (k === 'title' ? 96 : 900)) throw Error();
    return v.trim().replace(/\s+/gu, ' ');
  });
  const mark = '<!-- ' + hash(JSON.stringify(values)) + ' -->';
  const old = checkFile(path) ? readFileSync(path, 'utf8') : '';
  if (old.trimEnd().endsWith(mark)) return;
  const esc = v => v.replace(/[\\<>[\]*_~!&\x60|]/gu, '\\$&');
  const lines = [old ? '' : '# 土木ノートの引き継ぎ（内部用・UTC）\n', '## ' + new Date().toISOString() + ' · ' + esc(values[0]), ''];
  for (let i = 1; i < keys.length; i++) lines.push('- **' + labels[keys[i]] + '**　' + esc(values[i]));
  appendFileSync(path, [...lines, mark, ''].join('\n'), { mode: 0o600, flag: old ? 'a' : 'ax' });
}

function run() {
  if (process.env.DN_SESSION_HANDOFF === 'off') return;
  const [action, arg] = parseCliArgs({})._;
  const cmd = action === 'session' ? 'save' : action;
  if (action === 'session' && !/^[a-zA-Z0-9_-]{8,128}$/.test(arg || '')) throw Error();
  const key = action === 'session' ? hash(arg).slice(0, 24) : arg;
  if (cmd === 'missing') {
    const dir = storage();
    for (const name of readdirSync(dir).sort()) {
      const file = name.replace(/\.pending$/, '');
      if (!pattern.test(file)) continue;
      const path = join(dir, file);
      if (name !== file) {
        if (checkFile(path + '.pending')) console.log('未保存（作業中を含む）', path);
      } else if (checkFile(path) && !checkFile(path + '.pending')) {
        const heading = readFileSync(path, 'utf8').split('\n').filter(s => s.startsWith('## ')).at(-1);
        if (heading?.endsWith(' · 要補完')) console.log(heading, path);
      }
    }
    return;
  }
  if (cmd === 'recent') {
    const dir = storage();
    const items = readdirSync(dir).filter(f => pattern.test(f)).map(f => join(dir, f)).filter(checkFile);
    for (const path of items.sort((a,b) => lstatSync(b).mtimeMs - lstatSync(a).mtimeMs).slice(0, 8)) {
      const title = readFileSync(path, 'utf8').split('\n').filter(s => s.startsWith('## ')).at(-1);
      console.log(title, path);
    }
    return;
  }
  const raw = readFileSync(0, 'utf8');
  if (cmd === 'save' && Buffer.byteLength(raw) > 16384) throw Error();
  const data = JSON.parse(raw);
  const event = data.hook_event_name;
  if (cmd !== 'save' && (cmd !== 'hook' || data.agent_id || !['UserPromptSubmit', 'Stop'].includes(event))) return;
  const id = cmd === 'save' ? process.env.CODEX_THREAD_ID || process.env.CLAUDE_CODE_SESSION_ID : data.session_id;
  const token = cmd === 'save' && key ? key : typeof id === 'string' && id ? hash(id).slice(0, 24) : '';
  if (!/^[a-f0-9]{24}$/.test(token)) throw Error();
  const path = join(storage(), token + '.md');
  const pending = path + '.pending';
  const waiting = checkFile(pending);
  if (cmd === 'save') {
    append(path, data);
    if (waiting) unlinkSync(pending);
    console.log(path);
  } else if (event === 'UserPromptSubmit') {
    if (!waiting) writeFileSync(pending, '', { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ hookSpecificOutput: {
      hookEventName: event,
      additionalContext: '土木ノートの親は最終回答前に session-handoff の手順で要約を保存。今回の引数は save ' + token,
    } }));
  } else if (waiting && !data.stop_hook_active && lstatSync(pending).size === 0) {
    // 印は保存または補完記録まで残す。既存ファイルに追記する回でも取りこぼさない。
    writeFileSync(pending, 'reminded', { flag: 'r+' });
    console.log(JSON.stringify({ decision: 'block',
      reason: '引き継ぎ未保存。親は session-handoff の6項目を保存して終了してください。引数は save ' + token + '。外部操作や元の作業を繰り返さない。記録不要の指定を優先する。' }));
  } else if (waiting || !checkFile(path)) {
    const ids = String(data.last_assistant_message ?? '').match(/\bDN-\d{4}\b|\bPR\s*#\d{1,7}\b/gu) ?? [];
    append(path, { title: '要補完', decision: '要約未登録', work: '未確認', checks: '未確認', next: '担当者が記録と現状を照合して補記', refs: [...new Set(ids)].slice(0, 12).join('、') || 'なし' });
    if (waiting) unlinkSync(pending);
    console.log(JSON.stringify({ systemMessage: '土木ノートの引き継ぎ要約が未登録です。要補完として記録しました。' }));
  }
}

try { run(); } catch {
  console.error('土木ノートの引き継ぎを保存・確認できません。保存先、セッション識別子、6項目と機密情報の有無を確認してください。');
  process.exitCode = 1;
}
