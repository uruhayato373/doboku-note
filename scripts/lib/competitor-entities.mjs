/**
 * 競合の追跡リスト（config/competitors.json）の行を、相手ごとに束ねる。
 * 同じ相手がチャネルをまたぐときは各行に同じ `entity` を書く。書いていない行は `<チャネル>:<handle>` が相手の id になる。
 * 束ね方はこのファイルだけが持つ（型の検査・管理画面の 1 社ページが使う）。
 */

/** 追跡リストのチャネル枠（並び順は 1 社ページの並び） */
export const COMPETITOR_SLOTS = ['note', 'youtube', 'x', 'instagram', 'coconala', 'courses'];

/** 行から相手の id を出す */
export function competitorEntityId(channel, row) {
  return row.entity ?? `${channel}:${row.handle}`;
}

/**
 * @param {Record<string, { competitors?: any[] }>} config  config/competitors.json の中身
 * @returns {{ id: string, label: string, exams: string[], accounts: { channel: string, handle: string, label: string }[] }[]}
 */
export function groupCompetitorEntities(config) {
  const byId = new Map();
  for (const channel of COMPETITOR_SLOTS) {
    for (const row of config[channel]?.competitors ?? []) {
      const id = competitorEntityId(channel, row);
      if (!byId.has(id)) byId.set(id, { id, label: row.label, exams: [], accounts: [] });
      const e = byId.get(id);
      e.accounts.push({ channel, handle: row.handle, label: row.label });
      for (const x of row.exams ?? []) if (!e.exams.includes(x)) e.exams.push(x);
    }
  }
  return [...byId.values()];
}

/** `entity` の書き損じ（1 行にしか無い id）を返す。束ねる相手がいない entity は付け忘れか綴り違い */
export function loneEntities(config) {
  const count = new Map();
  for (const channel of COMPETITOR_SLOTS) {
    for (const row of config[channel]?.competitors ?? []) if (row.entity) count.set(row.entity, (count.get(row.entity) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n < 2).map(([id]) => id);
}
