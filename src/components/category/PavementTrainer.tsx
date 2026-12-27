"use client";

import Link from "next/link";
import { examYearLabel } from "@/lib/exam-year.mjs";
import { useState, useSyncExternalStore } from "react";

export type Question = { grade: 1 | 2; year: number; no: number; topic: string; title: string; answer: number; pdf: string; href: string };
type Filters = { grade: 1 | 2; topic: string; year: string };
type Answers = Record<string, number>;

const KEY = "pavement-trainer:v1";
const ORDER = ["設計", "材料", "施工", "維持修繕", "管理", "法規"];
const EMPTY: Answers = {};
const idOf = (q: Question) => `${q.grade}-${q.year}-${q.no}`;
const box = "min-h-11 rounded border border-(--rule-soft) px-3 text-(--ink) focus-ring disabled:opacity-50";
const link = "inline-flex min-h-11 items-center text-(--accent) underline focus-ring";

// 回答履歴(最新の回答のみ)。SSRは空、クライアントでlocalStorageを読む。無効環境ではメモリのみ。
let cache: Answers | null = null;
const listeners = new Set<() => void>();

function read(): Answers {
  if (cache) return cache;
  const out: Answers = {};
  try {
    const p: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (p && typeof p === "object" && !Array.isArray(p)) {
      for (const [k, v] of Object.entries(p)) {
        if (/^[12]-\d+-\d+$/.test(k) && Number.isInteger(v) && v >= 1 && v <= 4) out[k] = v;
      }
    }
  } catch {
    // 保存不可・破損時はメモリのみで動作
  }
  return (cache = out);
}

function save(next: Answers | null) {
  cache = next ?? {};
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // 無効環境でもメモリ上では動作
  }
  listeners.forEach((l) => l());
}

function subAnswers(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) { cache = null; cb(); }
  };
  listeners.add(cb);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function subUrl(cb: () => void) {
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener("popstate", cb);
  };
}
const urlNow = () => location.search + location.hash;

function fromUrl(key: string, topics: string[], years: number[]): Filters {
  const base: Filters = { grade: 1, topic: "", year: "" };
  const i = key.indexOf("#");
  if (i < 0 || key.slice(i) !== "#pavement-drill") return base;
  const p = new URLSearchParams(key.slice(0, i));
  const topic = p.get("topic") ?? "";
  const year = p.get("year") ?? "";
  return {
    grade: p.get("grade") === "2" ? 2 : 1,
    topic: topics.includes(topic) ? topic : "",
    year: years.some((y) => String(y) === year) ? year : "",
  };
}

export default function PavementTrainer({ questions }: { questions: Question[] }) {
  const answers = useSyncExternalStore(subAnswers, read, () => EMPTY);
  const urlKey = useSyncExternalStore(subUrl, urlNow, () => "");
  const [ov, setOv] = useState<{ key: string; f: Filters } | null>(null);
  const [pos, setPos] = useState(0);
  const [review, setReview] = useState<string[] | null>(null); // 復習開始時のIDスナップショット
  const [shown, setShown] = useState<{ id: string; choice: number } | null>(null);

  const years = [...new Set(questions.map((x) => x.year))].sort((a, b) => b - a);
  const present = new Set(questions.map((x) => x.topic));
  const topics = [...ORDER.filter((t) => present.has(t)), ...[...present].filter((t) => !ORDER.includes(t)).sort()];
  const f = ov && ov.key === urlKey ? ov.f : fromUrl(urlKey, topics, years);
  const list = questions
    .filter((x) => x.grade === f.grade && (!f.topic || x.topic === f.topic) && (!f.year || String(x.year) === f.year))
    .sort((a, b) => b.year - a.year || a.no - b.no);
  const ok = (x: Question) => answers[idOf(x)] === x.answer;
  const done = list.filter((x) => answers[idOf(x)] !== undefined);
  const right = done.filter(ok).length;
  const wrong = done.filter((x) => !ok(x));
  const pct = done.length ? Math.round((right / done.length) * 100) : null;
  const pool = review ? list.filter((x) => review.includes(idOf(x))) : list;
  const idx = Math.max(0, Math.min(pos, pool.length - 1));
  const q = pool[idx];
  const result = q && shown?.id === idOf(q) && answers[idOf(q)] === shown.choice ? shown.choice : null;

  const change = (n: Partial<Filters>) => { setOv({ key: urlKey, f: { ...f, ...n } }); setReview(null); setPos(0); setShown(null); };
  const answer = (c: number) => { if (!q) return; save({ ...answers, [idOf(q)]: c }); setShown({ id: idOf(q), choice: c }); };
  const next = () => { setPos((idx + 1) % pool.length); setShown(null); };
  const startReview = () => { setReview(wrong.map(idOf)); setPos(0); setShown(null); };
  const clear = () => {
    if (!window.confirm("この端末に保存した回答履歴をすべて消去します。よろしいですか？")) return;
    save(null); setReview(null); setPos(0);
    setShown(null);
  };

  const sel = (label: string, value: string, onChange: (v: string) => void, opts: [string, string][]) => (
    <label className="flex flex-col gap-1 text-sm text-(--ink)">
      {label}
      <select className={box} value={value} onChange={(e) => onChange(e.target.value)}>
        {opts.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </label>
  );

  return (
    <section id="pavement-drill" className="ad-guard-quiz my-6 scroll-mt-24 space-y-3 rounded-card-inline border border-(--rule-soft) p-4 text-(--ink)">
      <h3 className="text-lg font-bold">一般試験を分野別に解く</h3>
      <p className="text-sm">原本PDFを別タブで開いて選択肢を確認し、1〜4の番号で答えてください。採点は当サイト独自の解答に基づくもので、公式の解答ではありません。回答はこのブラウザ内で記録します。保存を制限している場合は、ページを閉じると消えます。</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {sel("級", String(f.grade), (v) => change({ grade: v === "2" ? 2 : 1 }), [["1", "1級"], ["2", "2級"]])}
        {sel("分野", f.topic, (v) => change({ topic: v }), [["", "すべて"], ...topics.map((t): [string, string] => [t, t])])}
        {sel("年度", f.year, (v) => change({ year: v }), [["", "すべて"], ...years.map((y): [string, string] => [String(y), examYearLabel("r"+y)])])}
      </div>
      <p className="text-sm">絞り込み {list.length}問 / 回答済み {done.length}問 / 未回答 {list.length - done.length}問 / 間違い {wrong.length}問 / 正答率（最新の回答） {pct === null ? "―" : `${pct}%`}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={box} disabled={!wrong.length} onClick={startReview}>間違えた問題だけ再挑戦</button>
        {review && <button type="button" className={box} onClick={() => { setReview(null); setPos(0); setShown(null); }}>全問に戻る</button>}
        <button type="button" className={box} onClick={clear}>回答履歴を消去</button>
      </div>
      {q ? (
        <div className="space-y-3 rounded border border-(--rule-soft) p-4">
          <p className="text-sm">{review ? "復習 " : ""}{idx + 1} / {pool.length}</p>
          <p className="font-bold">{examYearLabel("r"+q.year)} {q.grade}級 問{q.no}（{q.topic}）{q.title}</p>
          <a href={q.pdf} target="_blank" rel="noopener noreferrer" className={link}>原本PDFを別タブで開く</a>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="解答番号">
            {[1, 2, 3, 4].map((n) => <button key={n} type="button" className={box} onClick={() => answer(n)}>{n}</button>)}
          </div>
          <div aria-live="polite">
            {result !== null && (
              <div className="space-y-2">
                <p className="font-bold">{result === q.answer ? "正解です" : "不正解です"}(あなたの回答 {result}番 / 正解 {q.answer}番)</p>
                <Link href={q.href} target="_blank" rel="noopener noreferrer" className={link}>{examYearLabel("r"+q.year)}の解説を別タブで開く</Link>
                <button type="button" className={`${box} block`} onClick={next}>次の問題</button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm">該当する問題がありません。</p>
      )}
    </section>
  );
}
