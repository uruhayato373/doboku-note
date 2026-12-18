/**
 * 実験（EXP-###）とバックログ（DN-####）の相互参照。文字列の走査だけで、台帳の読み書きはしない。
 * バックログのパースは scripts/lib/backlog-lib.mjs の parseBacklog が持つ（ここで再実装しない）。
 */
const DN_RE = /\bDN-\d{4}\b/g;
const EXP_RE = /\bEXP-\d{3,}\b/g;

function collect(value: unknown, re: RegExp, out: Set<string>, depth = 0): void {
  if (depth > 20 || value == null) return;
  if (typeof value === 'string') {
    for (const m of value.match(re) ?? []) out.add(m);
  } else if (Array.isArray(value)) {
    for (const v of value) collect(v, re, out, depth + 1);
  } else if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) collect(v, re, out, depth + 1);
  }
}

/** 入れ子の文字列から DN-#### を重複なし・昇順で抜き出す（EXP-### などは拾わない） */
export function dnRefs(value: unknown): string[] {
  const out = new Set<string>();
  collect(value, DN_RE, out);
  return [...out].sort();
}

/** バックログのカード（parseBacklog の戻り）のうち、本文かタイトルで EXP-### を参照しているものの DN を、実験 ID ごとにまとめる */
export function dnsByExperiment(cards: { id: string | null; title: string; body: string }[]): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const c of cards) {
    if (!c.id) continue;
    const exps = new Set<string>();
    collect([c.title, c.body], EXP_RE, exps);
    for (const e of exps) map.set(e, (map.get(e) ?? new Set()).add(c.id));
  }
  return new Map([...map].map(([k, v]) => [k, [...v].sort()]));
}

/** 実験が参照する DN と、その実験を参照するバックログの DN を合わせた一覧（昇順・重複なし） */
export function experimentDns(experiment: { id: string }, byExp: Map<string, string[]>): string[] {
  return [...new Set([...dnRefs(experiment), ...(byExp.get(experiment.id) ?? [])])].sort();
}
