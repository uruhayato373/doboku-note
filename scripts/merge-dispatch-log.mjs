#!/usr/bin/env node
/**
 * merge-dispatch-log.mjs — .claude/state/dispatch/dispatch-log.json 用の git merge driver（DN-0635）。
 *
 * なぜ: todo:complete はどのブランチでも entries の末尾に記録を足すので、並行 PR は必ず末尾で衝突する。
 * 毎回「develop の並び＋ブランチだけの記録を末尾」の同じ手作業で解消していた。それを機械にする。
 *
 * 使い方（git が呼ぶ）: node scripts/merge-dispatch-log.mjs %O %A %B
 *   %O=共通の祖先 %A=こちら側（結果の書き先） %B=取り込む側。
 * 規則: 記録の同一性は全項目の内容で決める（キーの並び順は無視）。id・at・task が同じでも内容が違えば別の記録。
 * こちら側の並びを保ち、取り込む側にあって「こちらにも祖先にも無い」記録を末尾に足す。
 * 合わせられないとき（JSON が壊れている・取り込む側が祖先の記録を消した／書き換えた・両側が祖先の記録を別々に書き換えた・
 * entries 以外の欄を両側が別々に変えた）は
 * 何も書かず exit 1 にして、通常の衝突として止める。黙って片方を捨てない。
 *
 * 登録は scripts/install-pre-commit.mjs（git config merge.dispatch-log.driver）、対象は .gitattributes。依存ゼロ。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { formatJson, parseJson } from './lib/json-io.mjs';
import { isCliEntry } from './lib/cli-run.mjs';

const canon = (v) => {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
  return v;
};
const keyOf = (e) => JSON.stringify(canon(e));
const idOf = (e) => JSON.stringify([e?.id ?? null, e?.at ?? null, e?.task ?? null]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 3 者の dispatch-log（オブジェクト）を合わせる。合わせられなければ { conflict: 理由 } */
export function mergeDispatchLog(base, ours, theirs) {
  for (const [name, v] of [['base', base], ['ours', ours], ['theirs', theirs]]) {
    if (!v || typeof v !== 'object' || !Array.isArray(v.entries)) return { conflict: `${name}: entries 配列が無い` };
  }
  const oursKeys = new Set(ours.entries.map(keyOf));
  const baseKeys = new Set(base.entries.map(keyOf));
  const theirsKeys = new Set(theirs.entries.map(keyOf));
  for (const k of baseKeys) {
    if (oursKeys.has(k) && !theirsKeys.has(k)) return { conflict: '取り込む側が祖先の記録を消した／書き換えている' };
  }
  // 祖先の記録を両側とも失っているとき、同じ id・at・task の新しい記録が両側で食い違えば書き換えの衝突（安全側）
  const fresh = (list, k) => new Set(list.filter((e) => idOf(e) === k && !baseKeys.has(keyOf(e))).map(keyOf));
  for (const b of base.entries) {
    const k = keyOf(b);
    if (oursKeys.has(k) || theirsKeys.has(k)) continue;
    const o = fresh(ours.entries, idOf(b));
    const t = fresh(theirs.entries, idOf(b));
    if (o.size + t.size > 0 && (o.size !== t.size || [...o].some((x) => !t.has(x)))) {
      return { conflict: '祖先の記録を両側が別々に書き換えた／片側が消して片側が書き換えた' };
    }
  }
  const merged = { ...ours };
  const fields = new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)]);
  for (const f of fields) {
    if (f === 'entries') continue;
    if (same(ours[f], theirs[f])) continue;
    if (same(ours[f], base[f])) {
      if (f in theirs) merged[f] = theirs[f];
      else delete merged[f];
    } else if (!same(theirs[f], base[f])) {
      return { conflict: `「${f}」を両側が別々に変えている` };
    }
  }
  const seen = new Set(oursKeys);
  const added = [];
  for (const e of theirs.entries) {
    const k = keyOf(e);
    if (seen.has(k) || baseKeys.has(k)) continue; // 内容が同じ記録、またはこちらが消した祖先の記録は足さない
    seen.add(k);
    added.push(e);
  }
  merged.entries = [...ours.entries, ...added];
  return { merged };
}

function main() {
  const [basePath, oursPath, theirsPath] = process.argv.slice(2);
  if (!basePath || !oursPath || !theirsPath) {
    console.error('使い方: node scripts/merge-dispatch-log.mjs <base> <ours> <theirs>');
    return 1;
  }
  try {
    const r = mergeDispatchLog(
      parseJson(readFileSync(basePath, 'utf8'), 'base'),
      parseJson(readFileSync(oursPath, 'utf8'), 'ours'),
      parseJson(readFileSync(theirsPath, 'utf8'), 'theirs'),
    );
    if (r.conflict) {
      console.error(`merge-dispatch-log: 自動で合わせられない（${r.conflict}）。手で解消する`);
      return 1;
    }
    writeFileSync(oursPath, formatJson(r.merged));
    return 0;
  } catch (e) {
    console.error(`merge-dispatch-log: ${e.message}。手で解消する`);
    return 1;
  }
}

if (isCliEntry(import.meta.url)) process.exit(main());
