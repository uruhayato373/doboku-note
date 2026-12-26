"use client";

import { useState } from "react";
import Link from "next/link";
import { TOOL_LABEL, ToolLayout, ToolPanel, ToolSources } from '@/components/tools/ToolParts';
import ShareResult, { useInitialSearch } from '@/components/tools/ShareResult';
import { COURSES, diagnose, type CourseKey } from '@/lib/readiness.mjs';
import { buildShareUrl, readShareParams, type ShareSchema } from '@/lib/share-link.mjs';
import { qualificationLabel } from '@/lib/qualification-names';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';

const CHECKED_ON = '2026-12-26';
const COURSE_KEYS = Object.keys(COURSES) as CourseKey[];
const UNITS = Object.values(COURSES).flatMap((c) => c.units);

/** 共有リンクに入るのは、資格・学習済みの単元・例題の選択肢の番号・記述の経験の有無だけ */
const SCHEMA: ShareSchema = {
  course: { type: 'enum', values: COURSE_KEYS },
  learned: { type: 'list', values: UNITS.map((u) => u.id) },
  answers: { type: 'list', values: UNITS.flatMap((u) => u.choices.map((_, i) => `${u.id}-${i}`)) },
  written: { type: 'flag' },
  result: { type: 'flag' },
};

const BUTTON = 'focus-ring rounded-card-content border px-3 py-1.5 text-sm font-bold';
const CHECK = 'flex cursor-pointer items-start gap-2 text-sm leading-6 text-(--ink-body)';

export default function ReadinessCheckClient() {
  const search = useInitialSearch();
  return <Diagnosis key={search} initial={readShareParams(search, SCHEMA)} />;
}

function Diagnosis({ initial }: { readonly initial: ReturnType<typeof readShareParams> }) {
  const [course, setCourse] = useState<CourseKey>(initial.course ?? 'civil');
  const [learned, setLearned] = useState<string[]>(initial.learned ?? []);
  const [answers, setAnswers] = useState<Record<string, number>>(() =>
    Object.fromEntries((initial.answers ?? []).map((v: string) => [v.slice(0, v.lastIndexOf('-')), Number(v.slice(v.lastIndexOf('-') + 1))])),
  );
  const [written, setWritten] = useState<boolean>(initial.written ?? false);
  const [shown, setShown] = useState<boolean>(initial.result ?? false);

  const def = COURSES[course];
  const result = shown ? diagnose(course, { learned, answers, written }) : null;
  const url = buildShareUrl(`${SITE_ORIGIN}/tools/readiness-check`, {
    course,
    learned: learned.filter((id) => def.units.some((u) => u.id === id)),
    answers: def.units.filter((u) => answers[u.id] !== undefined).map((u) => `${u.id}-${answers[u.id]}`),
    written,
    result: true,
  }, SCHEMA);

  const reset = () => { setLearned([]); setAnswers({}); setWritten(false); setShown(false); };
  const change = (fn: () => void) => { fn(); setShown(false); };

  return (
    <ToolLayout>
      <ToolPanel>
        <div role="group" aria-label="資格" className="mb-4">
          <div className={`${TOOL_LABEL} mb-2`}>資格</div>
          <div className="flex flex-wrap gap-2">
            {COURSE_KEYS.map((k) => (
              <button key={k} type="button" aria-pressed={course === k} onClick={() => change(() => setCourse(k))} className={`${BUTTON} ${course === k ? 'border-(--accent) bg-(--accent-fill) text-(--accent)' : 'border-(--rule-soft) text-(--ink-body) hover:border-(--accent)'}`}>
                {qualificationLabel(COURSES[k].qualification)}
              </button>
            ))}
          </div>
        </div>
        <p className="mb-4 text-px-12 text-(--ink-muted)">単元ごとに、学習済みかどうかと例題の答えを入れます。分からない例題は空欄のままで構いません。例題は当サイトで作ったもので、公式の試験問題ではありません。</p>
        <ol className="space-y-5">
          {def.units.map((u, n) => (
            <li key={u.id}>
              <fieldset className="border-t border-(--rule-soft) pt-3">
                <legend className="pr-2 text-sm font-bold text-(--ink)">{n + 1}. {u.label}</legend>
                <label className={`${CHECK} mb-2`}>
                  <input type="checkbox" className="mt-1.5" checked={learned.includes(u.id)} onChange={(e) => change(() => setLearned(e.target.checked ? [...learned, u.id] : learned.filter((id) => id !== u.id)))} />
                  この単元は一通り学習した
                </label>
                <p className="mb-2 text-sm leading-6 text-(--ink-body)">例題: {u.question}</p>
                <div className="space-y-1">
                  {u.choices.map((c, i) => (
                    <label key={c} className={CHECK}>
                      <input type="radio" name={`${course}-${u.id}`} className="mt-1.5" checked={answers[u.id] === i} onChange={() => change(() => setAnswers({ ...answers, [u.id]: i }))} />
                      {c}
                    </label>
                  ))}
                </div>
                {result && (
                  <p className="mt-2 text-px-12 leading-5 text-(--ink-muted)">
                    {{ correct: '正解', wrong: '違います', unanswered: '未回答' }[result.units[n]!.result]}。正しいのは「{u.choices[u.answer]}」。{u.why}
                  </p>
                )}
              </fieldset>
            </li>
          ))}
        </ol>
        <label className={`${CHECK} mt-5 border-t border-(--rule-soft) pt-3`}>
          <input type="checkbox" className="mt-1.5" checked={written} onChange={(e) => change(() => setWritten(e.target.checked))} />
          {course === 'civil' ? '経験記述を自分の工事で一度書き通した' : '必須科目Iの答案を一度書き通した'}
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setShown(true)} className={`${BUTTON} border-(--accent) bg-(--accent-fill) text-(--accent)`}>最初に学ぶ単元を見る</button>
          <button type="button" onClick={reset} className={`${BUTTON} border-(--rule-soft) text-(--ink-body)`}>入力を消す</button>
        </div>
      </ToolPanel>

      <div aria-live="polite">
        {result && (
          <>
            <ToolPanel spaced>
              <div data-print-sheet>
                <p className={`${TOOL_LABEL} mb-1`}>{qualificationLabel(def.qualification)} / 最初に学ぶところ</p>
                <p data-tool-result className="mb-2 text-lg font-bold text-(--ink)">{result.next.label}</p>
                <p className="mb-2 text-sm leading-6 text-(--ink-body)">{result.reason}</p>
                <p className="text-sm"><a className="text-(--accent) underline" href={`${SITE_ORIGIN}${result.next.href}`}>この単元の記事を開く</a></p>
                <p className="mt-3 text-px-12 text-(--ink-muted)">入力をもとに学ぶ順番を示すもので、合格の見込みは判断しません。</p>
              </div>
              <p className="mt-2 text-sm print:hidden"><Link className="text-(--accent) underline" href="/tools/study-plan">試験日までの学習計画を組む</Link></p>
            </ToolPanel>
            <ShareResult title={`独学の準備診断（${qualificationLabel(def.qualification)}）`} url={url} checkedOn={CHECKED_ON} sources={[{ label: '最初に学ぶ単元の記事', href: `${SITE_ORIGIN}${result.next.href}` }]} />
          </>
        )}
      </div>

      <ToolSources title="決め方">
        <li>単元の順に見て、例題が未回答か違っていた最初の単元を示します。学習済みの印があっても同じです。</li>
        <li>例題がすべて正解でも、学習していない単元があればそこを示します。全単元を終えていれば、記述の練習か過去問へ進みます。</li>
        <li>例題は単元につき1問です。正解しても、その単元を理解できているとは判断しません。</li>
      </ToolSources>
    </ToolLayout>
  );
}
