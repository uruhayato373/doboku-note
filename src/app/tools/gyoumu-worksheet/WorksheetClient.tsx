'use client';

import { useState, type ReactNode } from 'react';
import { APPLICATION_LIMIT, EXAMPLE_APPLICATION, REVIEW_SAMPLE, WORK_STEPS, countApplicationChars } from '@/lib/gyoumu-worksheet.mjs';
import Button from '@/components/ui/Button/Button';
import { TOOL_INPUT, TOOL_LABEL, ToolField, ToolLayout, ToolNotice, ToolPanel, ToolSources, ToolStatus, toolChoiceClass } from '@/components/tools/ToolParts';

export default function WorksheetClient({ related }: { related?: ReactNode }) {
  const [sheet, setSheet] = useState<'mine' | 'example'>('mine');
  const [values, setValues] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const example = sheet === 'example';
  const text = example ? EXAMPLE_APPLICATION : draft;
  const count = countApplicationChars(text);

  return (
    <ToolLayout>
      <div className="flex flex-wrap gap-3">
        <button type="button" aria-pressed={!example} onClick={() => setSheet('mine')} className={toolChoiceClass(!example)}>自分で記入する</button>
        <button type="button" aria-pressed={example} onClick={() => setSheet('example')} className={toolChoiceClass(example)}>記入例を読む（架空）</button>
      </div>

      {!example && (
        <ToolPanel spaced>
          <p className="text-sm leading-7 text-(--ink-body)">勤務先・発注者・地名・氏名は「A市」「B社」のように置き換えて書いてください。</p>
          {WORK_STEPS.map((step) => (
            <ToolField key={step.id} id={step.id} label={step.label} note={step.hint} className="mt-4">
              <textarea id={step.id} rows={4} className={TOOL_INPUT} value={values[step.id] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [step.id]: e.target.value }))} />
            </ToolField>
          ))}
          <ToolField id="draft" label="720字の下書き（業務内容の詳細）" note="目的、立場と役割、技術的内容と課題、技術的成果の順にまとめます。" className="mt-4">
            <textarea id="draft" rows={12} className={TOOL_INPUT} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </ToolField>
        </ToolPanel>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => window.print()}>{example ? '記入例を印刷する' : '記入内容（空欄は手書き用）を印刷する'}</Button>
        {!example && <Button type="button" variant="secondary" onClick={() => { setValues({}); setDraft(''); }}>入力を消す</Button>}
      </div>
      <ToolStatus toneClass="mt-3 border border-(--rule) text-(--ink-body)">
        下書き {count} / {APPLICATION_LIMIT} 字{count > APPLICATION_LIMIT ? `（${count - APPLICATION_LIMIT} 字超過）` : ''}
      </ToolStatus>

      <section data-print-root aria-label="印刷する用紙" className="mt-6 rounded-card-content border border-(--rule) p-4 text-sm leading-7 text-(--ink-body) print:border-0 print:p-0">
        <h2 className="text-base font-bold text-(--ink)">業務内容の詳細と面接の準備シート{example ? '（記入例・架空の事例）' : ''}</h2>
        {WORK_STEPS.map((step) => (
          <div key={step.id} className="mt-3 break-inside-avoid">
            <p className={TOOL_LABEL}>{step.label}</p>
            <p className={`whitespace-pre-wrap break-words border border-(--rule) p-2 ${example || values[step.id] ? '' : 'min-h-24'}`}>
              {example ? step.example : values[step.id]}
            </p>
          </div>
        ))}
        <div className="mt-3">
          <p className={TOOL_LABEL}>業務内容の詳細（{APPLICATION_LIMIT}字以内・現在 {count} 字）</p>
          <p className={`whitespace-pre-wrap break-words border border-(--rule) p-2 ${text ? '' : 'min-h-96'}`}>{text}</p>
        </div>
        <p className="mt-3 text-xs">doboku-note の学習用の用紙です。様式・字数は受験年度の受験申込み案内で確かめてください。</p>
      </section>

      <ToolPanel spaced>
        <h2 className="text-base font-bold text-(--ink)">添削の見本（架空の書きかけを直した例）</h2>
        <p className="mt-2 text-sm leading-7 text-(--ink-body)">自分の下書きを見直すときも、人に見てもらうときも、同じ3か所を確かめます。</p>
        {REVIEW_SAMPLE.map((r) => (
          <div key={r.part} className="mt-4 border-t border-(--rule-soft) pt-4 text-sm leading-7 text-(--ink-body)">
            <h3 className="font-bold text-(--ink)">{r.part}</h3>
            <p className="mt-1"><strong>直す前</strong> {r.before}</p>
            <p className="mt-1"><strong>指摘</strong> {r.comment}</p>
            <p className="mt-1"><strong>直した後</strong> {r.after}</p>
          </div>
        ))}
      </ToolPanel>

      <ToolNotice className="mt-4">
        記入例の業務・数値は架空で、合否を保証するものではありません。提出する内容は、自分が担当し、口頭で説明できる事実だけにしてください。様式は年度ごとに変わるため、次の年度の様式が公表されるまでは例示として使ってください。
      </ToolNotice>
      <ToolSources title="字数の数え方と根拠">
        <li>申込書の「業務内容の詳細」は720字以内で、半角も1字と数えます（令和8年度の<a className="text-(--accent) underline" href="https://www.engineer.or.jp/c_topics/011/attached/attach_11631_2.pdf" target="_blank" rel="noopener noreferrer">日本技術士会の受験申込み案内</a>）。</li>
        <li>この画面は改行を数えず、空白は1字に数えます。改行や見出し語の扱いは案内に明記がないため、余裕を残してください。</li>
      </ToolSources>
      {related}
    </ToolLayout>
  );
}
