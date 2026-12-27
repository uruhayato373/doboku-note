'use client';

import { useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { CHECK_ITEMS, MAX_DRAFT_LENGTH, SAMPLES, countChanges, diffClauses } from '@/lib/answer-rewrite.mjs';
import { countAnswerChars } from '@/lib/keiken-charcount.mjs';
import DraftForm from '@/components/ui/DraftForm/DraftForm';
import { useClearOnRestore } from '@/hooks/useClearOnRestore';
import Button from '@/components/ui/Button/Button';
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolPanel, ToolSources, toolChoiceClass } from '@/components/tools/ToolParts';

const MODES = [
  { id: 'essay', label: '主任技士の小論文' },
  { id: 'experience', label: '1級土木の経験記述（1設問）' },
] as const;
type Mode = (typeof MODES)[number]['id'];
const VERSIONS = [
  { id: 'before', label: '初稿' },
  { id: 'after', label: '改稿' },
] as const;
type Version = (typeof VERSIONS)[number]['id'];
type Drafts = Record<Version, string>;
const EMPTY: Drafts = { before: '', after: '' };

// 本文と点検はこの画面の state だけに置く（localStorage・URL・計測に入れない）
export default function AnswerRewriteClient({ experienceMax, related }: { experienceMax: number; related?: ReactNode }) {
  const [mode, setMode] = useState<Mode>('essay');
  const [drafts, setDrafts] = useState<Record<Mode, Drafts>>({ essay: EMPTY, experience: EMPTY });
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState('');
  useClearOnRestore(useCallback(() => { setDrafts({ essay: EMPTY, experience: EMPTY }); setChecks({}); setStatus(''); }, []));
  const draft = drafts[mode];
  const deferred = useDeferredValue(draft);
  const parts = useMemo(() => diffClauses(deferred.before, deferred.after), [deferred]);
  const chars = { before: countAnswerChars(draft.before), after: countAnswerChars(draft.after) };
  const delta = chars.after - chars.before;
  const ready = deferred.before !== '' && deferred.after !== '';

  const setDraft = (next: Drafts) => setDrafts((d) => ({ ...d, [mode]: next }));
  const clearChecks = () => setChecks((c) => Object.fromEntries(Object.entries(c).filter(([key]) => !key.startsWith(`${mode}:`))));

  return (
    <ToolLayout>
      <ToolPanel>
        <div role="group" aria-label="答案の種類" className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} className={toolChoiceClass(mode === m.id)} onClick={() => { setMode(m.id); setStatus(''); }}>{m.label}</button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-(--ink-body)">本文は保存も送信もしません。ページを離れると消えることがあるので、残したい文章は手元に控えてください。見本は両方の欄が空のときに入れられます。</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="soft" className="disabled:opacity-50" disabled={draft.before !== '' || draft.after !== ''} onClick={() => { setDraft({ ...SAMPLES[mode] }); clearChecks(); setStatus('架空の見本を入れました。'); }}>架空の見本を入れる</Button>
          <Button variant="secondary" onClick={() => { setDraft(EMPTY); clearChecks(); setStatus('本文と点検を消しました。'); }}>消去</Button>
        </div>
        <p role="status" className="mt-2 text-sm text-(--ink-body)">{status}</p>
        <DraftForm className="mt-3 grid gap-4 md:grid-cols-2">
          {VERSIONS.map((v) => (
            <div key={v.id}>
              <label htmlFor={`draft-${v.id}`} className={`${TOOL_LABEL} mb-2`}>{v.label}</label>
              <textarea
                id={`draft-${v.id}`}
                value={draft[v.id]}
                onChange={(e) => { setDraft({ ...draft, [v.id]: e.target.value }); setStatus(''); }}
                maxLength={MAX_DRAFT_LENGTH}
                rows={10}
                autoComplete="off"
                aria-describedby={`count-${v.id}`}
                className={`${TOOL_INPUT} resize-y leading-[1.9]`}
              />
              <p id={`count-${v.id}`} className="mt-1 text-sm text-(--ink-body) tabular-nums">
                <strong className="text-px-22 text-(--ink)">{chars[v.id]}</strong> 字
                {mode === 'experience' && `（解答欄の目安 ${experienceMax}字${chars[v.id] > experienceMax ? `・${chars[v.id] - experienceMax}字超え` : ''}）`}
                {mode === 'essay' && '（令和の形式は全体で約1,000字）'}
              </p>
            </div>
          ))}
        </DraftForm>
      </ToolPanel>

      <ToolPanel spaced>
        <h2 className="font-bold text-(--ink)">変更した箇所</h2>
        {ready ? (
          <>
            <p className="mt-1 text-sm text-(--ink-body) tabular-nums">{countChanges(parts)}箇所・字数の増減 {delta > 0 ? '+' : ''}{delta}字。取り消し線が削除、下線が追加です。</p>
            <div className="mt-3 max-h-96 overflow-y-auto rounded-card-content border border-(--rule-soft) bg-(--bg) p-4 leading-8 break-words whitespace-pre-wrap text-(--ink) dark:border-(--rule-soft)" tabIndex={0} role="region" aria-label="初稿と改稿の違い">
              {parts.map((part, i) =>
                part.type === 'same' ? <span key={i}>{part.text}</span>
                  : part.type === 'removed' ? <del key={i} className="text-(--ink-muted) line-through"><span className="sr-only">（削除）</span>{part.text}</del>
                    : <ins key={i} className="bg-(--accent-fill) underline decoration-2 underline-offset-4"><span className="sr-only">（追加）</span>{part.text}</ins>,
              )}
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-(--ink-body)">初稿と改稿の両方に入力すると表示します。</p>
        )}
      </ToolPanel>

      <ToolPanel spaced>
        <h2 className="font-bold text-(--ink)">自分で点検する</h2>
        <p className="mt-1 text-sm text-(--ink-body)">当てはまる欄に印を付けます。公式の採点項目ではなく、書き直す場所を見つけるための表です。</p>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-(--rule) text-(--ink)">
              <th scope="col" className="py-2 text-left">観点</th>
              {VERSIONS.map((v) => <th key={v.id} scope="col" className="w-14 py-2">{v.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {CHECK_ITEMS.map((item) => (
              <tr key={item.id} className="border-b border-(--rule-soft) dark:border-(--rule-soft)">
                <th scope="row" className="py-2 pr-2 text-left font-normal leading-6 text-(--ink-body)"><strong className="text-(--ink)">{item.label}</strong><br />{item.question}</th>
                {VERSIONS.map((v) => {
                  const key = `${mode}:${v.id}:${item.id}`;
                  return (
                    <td key={v.id} className="text-center">
                      <label className="flex min-h-11 cursor-pointer items-center justify-center">
                        <input type="checkbox" checked={checks[key] ?? false} onChange={(e) => setChecks((c) => ({ ...c, [key]: e.target.checked }))} aria-label={`${v.label}：${item.label}`} className="focus-ring h-5 w-5" />
                      </label>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ToolPanel>

      <ToolSources title="数え方と比較の方法">
        <li>文字数は空白・改行を除いた数です（文字数チェッカーと同じ数え方。&lt; &gt; で囲んだ部分はタグとして除きます）。</li>
        <li>変更箇所は、句読点と改行で区切った単位で比べます。1文字の修正でも、その区切り全体が変更になります。</li>
        <li>入れられるのは1欄{MAX_DRAFT_LENGTH.toLocaleString('ja-JP')}字までです。見本は架空の内容なので、答案へ写さないでください。</li>
      </ToolSources>
      {related}
    </ToolLayout>
  );
}
