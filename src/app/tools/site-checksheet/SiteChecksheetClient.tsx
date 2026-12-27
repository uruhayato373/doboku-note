"use client";

import { useState } from "react";
import DraftForm from '@/components/ui/DraftForm/DraftForm';
import Link from "next/link";
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolPanel, ToolSources } from '@/components/tools/ToolParts';
import ShareResult, { useInitialSearch } from '@/components/tools/ShareResult';
import { CHECKED_ON, NOTE_FIELDS, SHEETS, SOURCES, TERM_SECTIONS, buildSheet, conditionKeys, normalizeValues, type SheetKey } from '@/lib/site-checksheet.mjs';
import { buildShareUrl, readShareParams, type ShareSchema } from '@/lib/share-link.mjs';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';

/**
 * 施工の確認票（画面）。中身は src/lib/site-checksheet.mjs。
 * 工事名・測定値などは紙に手で書く欄。計算結果・前提・未確認事項は画面でも書けるが、画面の状態にだけ置き、保存・送信せず共有リンクにも残らない。
 */

const SHEET_KEYS = Object.keys(SHEETS) as SheetKey[];

const SCHEMA: ShareSchema = {
  sheet: { type: 'enum', values: SHEET_KEYS },
  ...Object.fromEntries(Object.values(SHEETS).flatMap((s) => Object.entries(s.conditions).map(([key, c]) => [key, { type: 'enum' as const, values: Object.keys(c.options) }]))),
};

/** 条件から元の解説・計算へ戻る先 */
const BACK: Record<SheetKey, { href: string; label: string }[]> = {
  formwork: [{ href: '/practice/formwork-removal-timing', label: '型枠・支保工の存置期間の解説' }, { href: '/tools/concrete-maturity', label: '積算温度の計算ツール' }],
  pumping: [{ href: '/practice/concrete-pump-capacity', label: 'ポンプ車の台数と圧送距離の解説' }, { href: '/tools/concrete-pump-plan', label: '配車の計算ツール' }, { href: '/tools/concrete-time-check', label: '時間管理チェッカー' }],
  splice: [{ href: '/practice/rebar-splice-selection', label: '鉄筋継手の選び方の解説' }, { href: '/tools/rebar-splice-check', label: '継手の判定ツール' }],
};

const HEADER_FIELDS = ['工事名', '施工箇所', '確認日', '確認者'];
const CELL = 'border border-(--rule) p-2 align-top print:py-0.5 print:leading-4';

export default function SiteChecksheetClient() {
  const search = useInitialSearch();
  return <Sheet key={search} initial={readShareParams(search, SCHEMA)} />;
}

function Sheet({ initial }: { readonly initial: ReturnType<typeof readShareParams> }) {
  const [sheet, setSheet] = useState<SheetKey>(initial.sheet ?? 'formwork');
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const current = normalizeValues(sheet, values);
  const keys = conditionKeys(sheet, current);
  const data = buildSheet(sheet, current);
  const used = [...new Set(data.rows.map((r) => r.source))];
  const url = buildShareUrl(`${SITE_ORIGIN}/tools/site-checksheet`, { sheet, ...Object.fromEntries(keys.map((k) => [k, current[k]])) }, SCHEMA);

  return (
    <ToolLayout>
      <ToolPanel>
        <div className="mb-4" role="group" aria-label="確認票">
          <div className={`${TOOL_LABEL} mb-2`}>確認票</div>
          <div className="flex flex-wrap gap-2">
            {SHEET_KEYS.map((k) => (
              <button key={k} type="button" aria-pressed={sheet === k} onClick={() => setSheet(k)} className={`focus-ring rounded-card-content border px-3 py-1.5 text-sm font-bold ${sheet === k ? 'border-(--accent) bg-(--accent-fill) text-(--accent)' : 'border-(--rule-soft) text-(--ink-body) hover:border-(--accent)'}`}>
                {SHEETS[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {keys.map((key) => {
            const c = SHEETS[sheet].conditions[key]!;
            return (
              <div key={key}>
                <label htmlFor={`cond-${key}`} className={`${TOOL_LABEL} mb-2`}>{c.label}</label>
                <select id={`cond-${key}`} value={current[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} className={TOOL_INPUT}>
                  {Object.entries(c.options).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      </ToolPanel>

      <ToolPanel spaced>
        <div data-print-sheet>
          <h2 className="mb-2 text-lg font-bold text-(--ink)">{data.title}</h2>
          <dl className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 print:grid-cols-2">
            {HEADER_FIELDS.map((f) => (
              <div key={f} className="flex items-end gap-2 text-sm text-(--ink-body)">
                <dt className="shrink-0">{f}</dt>
                <dd className="h-7 grow border-b border-(--rule)"><span className="sr-only">手書き欄</span></dd>
              </div>
            ))}
          </dl>
          <p className="mb-1 text-sm text-(--ink-body)">条件: {data.conditions.join(' / ')}</p>
          <p className="mb-3 text-px-12 text-(--ink-muted)">{data.scope}</p>
          <table className="w-full border-collapse text-sm leading-6 text-(--ink-body) print:text-px-12">
            <thead>
              <tr><th scope="col" className={`${CELL} text-left`}>確認項目と基準</th><th scope="col" className={`${CELL} w-1/4 text-left`}>確認・記録</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.item}>
                  <td className={CELL}><strong className="block text-(--ink)">{r.item}</strong>{r.standard}<span className="text-px-12 text-(--ink-muted)">［根拠{used.indexOf(r.source) + 1}］</span></td>
                  <td className={CELL}>□</td>
                </tr>
              ))}
              {data.records.map((r) => (
                <tr key={r}><td className={CELL}>{r}</td><td className={`${CELL} h-12 print:h-8`}><span className="sr-only">手書き欄</span></td></tr>
              ))}
            </tbody>
          </table>
          {NOTE_FIELDS.map((f) => {
            const id = `note-${sheet}-${f.key}`;
            const value = notes[id] ?? '';
            return (
              <DraftForm key={id} className="mt-3 break-inside-avoid text-sm text-(--ink-body) print:mt-2">
                <label htmlFor={id} className="font-bold text-(--ink)">{f.label}</label>
                <textarea id={id} rows={2} autoComplete="off" value={value} onChange={(e) => setNotes({ ...notes, [id]: e.target.value })} className={`${TOOL_INPUT} mt-1 print:hidden`} />
                {/* 紙は入力した全文を出す（入力欄は行が切れるため）。空なら手書きの枠 */}
                <div className="hidden min-h-12 break-words whitespace-pre-wrap border border-(--rule) p-2 print:block">{value}</div>
              </DraftForm>
            );
          })}
          <p className="mt-1 text-px-12 text-(--ink-muted) print:hidden">記入した内容はこの画面の中だけに残り、再読み込みすると消えます。</p>
          <h3 className="mt-4 mb-1 font-bold text-(--ink) print:mt-2 print:break-after-avoid">根拠と版</h3>
          <ol className="list-decimal pl-5 text-px-12 text-(--ink-body)">
            {used.map((key) => <li key={key}><a className="text-(--accent) underline" href={`${SITE_ORIGIN}${SOURCES[key]!.href}`}>{SOURCES[key]!.label}</a>（{SOURCES[key]!.version}）</li>)}
          </ol>
          <p className="mt-2 text-px-12 text-(--ink-muted)">照合日 {CHECKED_ON}。設計図書・特記仕様書の定めが優先します。安全や合否の判断はこの票に含みません。</p>
        </div>
      </ToolPanel>

      <ShareResult title={data.title} url={url} checkedOn={CHECKED_ON} sources={used.map((k) => ({ label: SOURCES[k]!.label, href: `${SITE_ORIGIN}${SOURCES[k]!.href}` }))} printLabel="確認票をA4で印刷" />

      <ToolSources title="用語と図を確かめる">
        {TERM_SECTIONS[sheet].map((t) => <li key={t.href}><Link className="text-(--accent) underline" href={t.href}>{t.label}</Link></li>)}
      </ToolSources>

      <ToolSources title="条件を確かめるページ">
        {BACK[sheet].map((b) => <li key={b.href}><Link className="text-(--accent) underline" href={b.href}>{b.label}</Link></li>)}
      </ToolSources>
    </ToolLayout>
  );
}
