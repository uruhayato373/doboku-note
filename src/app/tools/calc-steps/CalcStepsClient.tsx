'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TOPICS, judgeRounding, judgeValue } from '@/lib/calc-steps.mjs';
import Button from '@/components/ui/Button/Button';
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolNotice, ToolPanel, ToolSources, toolChoiceClass } from '@/components/tools/ToolParts';

export default function CalcStepsClient({ related }: { related?: ReactNode }) {
  const [topicId, setTopicId] = useState(TOPICS[0]!.id);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const topic = TOPICS.find((t) => t.id === topicId) ?? TOPICS[0]!;
  const question = topic.questions[index]!;
  const current = question.steps[step];

  // 段や問題が進んだら、次に答える場所の見出しへ移る（最初の表示では奪わない）
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [step, index, topicId]);

  const reset = () => {
    setStep(0);
    setPicked(null);
    setInput('');
    setHistory([]);
    setError('');
    setStatus('');
  };
  const open = (nextTopic: string, nextIndex: number) => {
    moved.current = true;
    setTopicId(nextTopic);
    setIndex(nextIndex);
    reset();
  };

  const answer = () => {
    if (!current) return;
    let result: { ok: boolean; why: string };
    let shown: string;
    if (current.kind === 'choice') {
      const choice = picked === null ? undefined : current.choices?.[picked];
      if (!choice) return setError('選択肢を1つ選んでください。');
      result = choice;
      shown = choice.label;
    } else {
      result = current.id === 'value' ? judgeValue(current as Parameters<typeof judgeValue>[0], input) : judgeRounding(current as Parameters<typeof judgeRounding>[0], input);
      shown = input.trim();
    }
    if (!result.ok) {
      setStatus('');
      return setError(result.why);
    }
    moved.current = true;
    setHistory((h) => [...h, shown]);
    setStatus(step + 1 < question.steps.length ? `${current.label}は正しいです。次の段へ進みます。` : '5段すべて正しく解けました。');
    setError('');
    setPicked(null);
    setInput('');
    setStep(step + 1);
  };

  const hasNext = index + 1 < topic.questions.length;
  const otherTopic = TOPICS[(TOPICS.indexOf(topic) + 1) % TOPICS.length]!;

  return (
    <ToolLayout>
      <ToolNotice className="mb-4">学習用の架空の条件です。実際の配合や施工の判断には使わないでください。入力は保存も送信もしません。</ToolNotice>
      <ToolPanel>
        <div role="group" aria-label="題材" className="flex flex-wrap gap-2">
          {TOPICS.map((t) => (
            <button key={t.id} type="button" aria-pressed={t.id === topic.id} className={toolChoiceClass(t.id === topic.id)} onClick={() => open(t.id, 0)}>{t.title}</button>
          ))}
        </div>
        <div role="group" aria-label="問題" className="mt-3 flex flex-wrap gap-2">
          {topic.questions.map((q, i) => (
            <button key={q.id} type="button" aria-pressed={i === index} className={toolChoiceClass(i === index)} onClick={() => open(topic.id, i)}>問{i + 1} {q.title}</button>
          ))}
        </div>
        <p className="mt-5 leading-8 text-(--ink)">{question.text}</p>
      </ToolPanel>

      {history.length > 0 && (
        <ToolPanel spaced>
          <div className={TOOL_LABEL}>解いた段</div>
          <ol className="mt-2 space-y-1 text-sm leading-6 text-(--ink-body)">
            {history.map((h, i) => (
              <li key={question.steps[i]!.id}><strong className="text-(--ink)">{i + 1}. {question.steps[i]!.label}</strong>：{h}</li>
            ))}
          </ol>
        </ToolPanel>
      )}

      <ToolPanel spaced>
        {current ? (
          <div key={`${question.id}-${current.id}`}>
            <h2 ref={headingRef} tabIndex={-1} className="focus-ring font-bold text-(--ink)">{step + 1} / {question.steps.length}段：{current.label}</h2>
            {current.kind === 'choice' ? (
              <fieldset className="mt-2">
                <legend className="leading-7 text-(--ink-body)">{current.prompt}</legend>
                <div className="mt-3 grid gap-2">
                  {current.choices?.map((c, i) => (
                    <label key={c.label} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-card-content border border-(--rule-soft) px-3 py-2 text-(--ink) has-checked:border-(--accent) has-checked:bg-(--accent-fill) dark:border-(--rule-soft)">
                      <input type="radio" name="calc-choice" checked={picked === i} onChange={() => { setPicked(i); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') answer(); }} className="focus-ring" />
                      {c.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <div className="mt-2">
                <label htmlFor="calc-input" className="block leading-7 text-(--ink-body)">{current.prompt}</label>
                <input
                  id="calc-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={input}
                  onChange={(e) => { setInput(e.target.value); setError(''); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) answer(); }}
                  aria-invalid={error !== ''}
                  aria-describedby="calc-error"
                  className={`${TOOL_INPUT} mt-2 max-w-60`}
                />
              </div>
            )}
            <div id="calc-error" role="alert">
              {error && <ToolNotice tone="danger" className="mt-3">{error}もう一度答えてください。</ToolNotice>}
            </div>
            <Button className="mt-4" onClick={answer}>答える</Button>
          </div>
        ) : (
          <div>
            <h2 ref={headingRef} tabIndex={-1} data-tool-result className="focus-ring font-bold text-(--ink)">正解：{question.answer} {question.unit}</h2>
            <p className="mt-2 leading-7 text-(--ink-body)">{question.explain}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => (hasNext ? open(topic.id, index + 1) : open(otherTopic.id, 0))}>{hasNext ? '次の問題へ' : `${otherTopic.title}へ`}</Button>
              <Button variant="secondary" onClick={() => { moved.current = true; reset(); }}>もう一度解く</Button>
            </div>
          </div>
        )}
        <p role="status" className="mt-3 text-sm text-(--ink-body)">{status}</p>
      </ToolPanel>

      <ToolSources title="この演習の前提">
        <li>数値と材料は学習用に作った架空の条件です。実工事では設計図書・示方書と試し練りで決めます。</li>
        <li>途中の値は丸めずに計算し、最後に指定の桁へ四捨五入します。円周率は3.14でも答えられます。</li>
      </ToolSources>
      {related}
    </ToolLayout>
  );
}
