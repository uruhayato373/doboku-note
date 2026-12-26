"use client";

import { useState, useSyncExternalStore } from "react";
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolPanel, ToolStatus, ToolSources } from '@/components/tools/ToolParts';
import ShareResult, { useInitialSearch } from '@/components/tools/ShareResult';
import {
  CHECKED_ON, CONCRETE_PATHS, CONTACTS, RCCM_APPLICATION, SECOND_ROUTES, TYPE_KEYS,
  applicationWindow, documentsFor, judgeConcrete, judgeSecond, requirementsOf,
} from '@/lib/juken-shikaku.mjs';
import { buildShareUrl, readShareParams, type ShareSchema } from '@/lib/share-link.mjs';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';
import { formatJaDate } from '@/lib/display-date';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';
import { qualificationLabel } from '@/lib/qualification-names';
import calendar from '../../../../config/exam-calendar.json';

/**
 * 受験資格の案内（クライアント）。土木施工管理技士・コンクリート技士/主任技士・測量士/士補。RCCM は判定せず申込の確認票だけ。
 * 条件の一覧・書類・問い合わせ先は src/lib/juken-shikaku.mjs（出典と照合日も同じ）。申込期間は config/exam-calendar.json。
 * 旧受検資格（学歴別）と当てはまらない経歴は判定せず、公式の問い合わせ先へ案内する。
 */

type TypeKey = (typeof TYPE_KEYS)[number];
type ConcreteKey = keyof typeof CONCRETE_PATHS;
type Grade = "civil-1" | "civil-2";
type Exam = "first" | "second";

const FIRST_AGE: Record<Grade, number> = { "civil-1": 19, "civil-2": 17 };
const GRADE_LABEL: Record<Grade, string> = { "civil-1": "1級", "civil-2": "2級" }; // qualification-ssot: allow 級（1級・2級）の表示で資格名ではない
const TYPE_LABEL: Record<TypeKey, string> = {
  civil: qualificationLabel('civil-construction-1-2'),
  'concrete-engineer': qualificationLabel('concrete-engineer'),
  'concrete-chief': qualificationLabel('concrete-chief-engineer'),
  surveyor: `${qualificationLabel('surveyor')}・測量士補`,
  rccm: qualificationLabel('rccm'),
};
const OTHER = 'other';
const OTHER_LABEL = '上のどれにも当てはまらない・分からない';

const SCHEMA: ShareSchema = {
  type: { type: 'enum', values: TYPE_KEYS },
  grade: { type: 'enum', values: ['civil-1', 'civil-2'] },
  exam: { type: 'enum', values: ['first', 'second'] },
  route: { type: 'enum', values: [...new Set([OTHER, ...Object.values(SECOND_ROUTES).flat().map((r) => r.key), ...Object.values(CONCRETE_PATHS).flat().map((p) => p.key)])] },
  age: { type: 'number', min: 0, max: 100 },
  years: { type: 'number', min: 0, max: 60 },
  specific: { type: 'flag' },
  assistant: { type: 'flag' },
};

/** 申込期間のキー（exam-calendar の events） */
const APPLICATION: Record<string, { exam: string; open: string; deadline: string }> = {
  'civil-1': { exam: 'civil-construction-1', open: 'applicationOpen', deadline: 'applicationDeadline' },
  'civil-2-first': { exam: 'civil-construction-2', open: 'firstEarlyApplicationOpen', deadline: 'firstEarlyApplicationDeadline' },
  'civil-2-second': { exam: 'civil-construction-2', open: 'firstLateApplicationOpen', deadline: 'firstLateApplicationDeadline' },
  'concrete-engineer': { exam: 'concrete-engineer', open: 'applicationOpen', deadline: 'applicationDeadline' },
  'concrete-chief': { exam: 'concrete-chief-engineer', open: 'applicationOpen', deadline: 'applicationDeadline' },
  surveyor: { exam: 'surveyor', open: 'applicationOpen', deadline: 'applicationDeadline' },
  rccm: { exam: 'rccm', open: 'applicationOpen', deadline: 'applicationDeadline' },
};

const noSubscribe = () => () => {};
const jaDate = (d: string) => formatJaDate(d) ?? d;

const BTN = "focus-ring px-3 py-1.5 rounded-card-content text-sm font-bold border transition-colors";
const ON = "border-(--accent) text-(--accent) bg-(--accent-fill)";
const OFF = "border-(--rule-soft) text-(--ink-body) hover:border-(--accent)";

function Choices({ legend, options, value, onChange, column = false }: {
  readonly legend: string;
  readonly options: readonly { key: string; label: string }[];
  readonly value: string;
  readonly onChange: (key: string) => void;
  readonly column?: boolean;
}) {
  return (
    <div className="mb-4" role="group" aria-label={legend}>
      <div className={`${TOOL_LABEL} mb-2`}>{legend}</div>
      <div className={column ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
        {options.map((o) => (
          <button key={o.key} type="button" onClick={() => onChange(o.key)} className={`${BTN} ${column ? 'text-left' : ''} ${value === o.key ? ON : OFF}`} aria-pressed={value === o.key}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumberInput({ id, label, unit, value, step, onChange }: {
  readonly id: string; readonly label: string; readonly unit: string; readonly value: string; readonly step: number; readonly onChange: (v: string) => void;
}) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className={`${TOOL_LABEL} mb-2`}>{label}</label>
      <input id={id} type="number" inputMode="decimal" min={0} step={step} value={value} onChange={(e) => onChange(e.target.value)} className={`${TOOL_INPUT} w-32!`} />
      <span className="ml-2 text-sm text-(--ink-body)">{unit}</span>
    </div>
  );
}

export default function JukenShikakuClient({ related }: { related?: React.ReactNode }) {
  const search = useInitialSearch();
  return <Guide key={search} initial={readShareParams(search, SCHEMA)} related={related} />;
}

function Guide({ initial, related }: { readonly initial: ReturnType<typeof readShareParams>; readonly related?: React.ReactNode }) {
  const [type, setType] = useState<TypeKey>(initial.type ?? "civil");
  const [grade, setGrade] = useState<Grade>(initial.grade ?? "civil-1");
  const [exam, setExam] = useState<Exam>(initial.exam ?? "second");
  const [route, setRoute] = useState<string>(initial.route ?? "");
  const [age, setAge] = useState(initial.age === undefined ? "" : String(initial.age));
  const [years, setYears] = useState(initial.years === undefined ? "" : String(initial.years));
  const [specific, setSpecific] = useState<boolean>(initial.specific ?? false);
  const [assistant, setAssistant] = useState<boolean>(initial.assistant ?? false);
  const today = useSyncExternalStore(noSubscribe, todayJst, () => '');

  const ageNum = age === "" ? null : Number(age);
  const yearsNum = years === "" ? null : Number(years);

  const civilRoutes = SECOND_ROUTES[grade];
  const concretePaths = type === 'concrete-engineer' || type === 'concrete-chief' ? CONCRETE_PATHS[type as ConcreteKey] : null;
  const routeList = type === 'civil' ? civilRoutes : concretePaths ?? [];
  const routeKey = routeList.some((r) => r.key === route) || route === OTHER ? route : routeList[0]?.key ?? '';
  const civilRoute = civilRoutes.find((r) => r.key === routeKey);
  const concretePath = concretePaths?.find((p) => p.key === routeKey);
  const isOther = routeKey === OTHER && !(type === 'civil' && exam === 'first') && type !== 'surveyor' && type !== 'rccm';

  const reqs = civilRoute ? requirementsOf(civilRoute) : [];
  const conditions = civilRoute ? judgeSecond(civilRoute, yearsNum, { specific, assistant }) : [];
  const concrete = concretePaths ? judgeConcrete(type as ConcreteKey, routeKey, yearsNum) : null;
  const documents = documentsFor({ type, grade, exam, routeKey, assistant });

  const contact = CONTACTS[type === 'civil' ? 'civil' : type];
  const appKey = type === 'civil' ? (grade === 'civil-1' ? 'civil-1' : `civil-2-${exam}`) : type;
  const app = APPLICATION[appKey]!;
  const events = (calendar.exams as Record<string, { events: Record<string, { date: string }> }>)[app.exam]?.events ?? {};
  const period = today ? applicationWindow(events, app.open, app.deadline, today) : null;

  // 判定（印刷する紙面と画面で同じ文を使う）
  let result: { label: string; tone: 'ok' | 'ng' | 'none'; detail: string };
  if (type === 'rccm') {
    result = { label: 'ここでは判定しません', tone: 'none', detail: '受験資格（学歴別の実務経験年数と業務の範囲）は受験の手引で確認してください。下は申込の準備を確かめる1枚です。' };
  } else if (type === 'surveyor') {
    result = { label: '受験できます', tone: 'ok', detail: '年齢・性別・学歴・実務経験・国籍の制限はありません。' };
  } else if (isOther) {
    result = { label: 'ここでは判定しません', tone: 'none', detail: '旧受検資格、国外の学歴や経歴などは、下の問い合わせ先で確認してください。' };
  } else if (type === 'civil' && exam === 'first') {
    const need = FIRST_AGE[grade];
    result = ageNum == null
      ? { label: '年齢を入力してください', tone: 'none', detail: `${GRADE_LABEL[grade]}土木の第一次検定は、受検年度中の年齢が${need}歳以上なら学歴や実務経験を問いません。` }
      : ageNum >= need
        ? { label: '受検できます', tone: 'ok', detail: `受検年度中の年齢が${need}歳以上の条件を満たします。` }
        : { label: '年齢が足りません', tone: 'ng', detail: `${need}歳以上が条件です（あと${need - ageNum}歳）。` };
  } else if (type === 'civil') {
    result = yearsNum == null
      ? { label: '経験年数を入力してください', tone: 'none', detail: '合格した後の実務経験年数で判定します。' }
      : conditions.some((c) => c.met)
        ? { label: 'いずれかの要件を満たします', tone: 'ok', detail: '満たす条件は下の一覧で確認できます。' }
        : { label: 'まだ要件を満たしません', tone: 'ng', detail: '新受検資格の年数による判定です。旧受検資格は判定していません。' };
  } else {
    result = concrete!.status === 'met'
      ? { label: '要件を満たします', tone: 'ok', detail: '2026年度の手引きの受験資格にもとづく判定です。' }
      : concrete!.status === 'short'
        ? { label: 'この経路では年数が足りません', tone: 'ng', detail: `あと${concrete!.shortage}年。ほかの経路に当てはまる場合もあります。` }
        : { label: '経験年数を入力してください', tone: 'none', detail: '実務経験の年数で判定します。' };
  }

  const heading = type === 'civil'
    ? `${GRADE_LABEL[grade]}土木施工管理技士 ${exam === 'first' ? '第一次検定' : '第二次検定'}`
    : TYPE_LABEL[type];
  const routeLabel = type === 'surveyor' || type === 'rccm' || (type === 'civil' && exam === 'first') ? null
    : isOther ? OTHER_LABEL : civilRoute && type === 'civil' ? civilRoute.label : concretePath?.label ?? null;

  const url = buildShareUrl(`${SITE_ORIGIN}/tools/juken-shikaku`, {
    type,
    ...(type === 'civil' ? { grade, exam } : {}),
    ...(type === 'surveyor' || type === 'rccm' || (type === 'civil' && exam === 'first') ? {} : { route: routeKey, years }),
    ...(type === 'civil' && exam === 'first' ? { age } : {}),
    ...(reqs.includes('specific') && exam === 'second' ? { specific } : {}),
    ...(reqs.includes('assistant') && exam === 'second' ? { assistant } : {}),
  }, SCHEMA);

  const showRoutes = type !== 'surveyor' && type !== 'rccm' && !(type === 'civil' && exam === 'first');

  return (
    <ToolLayout>
      <ToolPanel>
        <Choices legend="資格" value={type} onChange={(k) => { setType(k as TypeKey); setRoute(''); setYears(''); }} options={TYPE_KEYS.map((key) => ({ key, label: TYPE_LABEL[key] }))} />
        {type === 'civil' && (
          <>
            <Choices legend="級" /* qualification-ssot: allow 級の選択肢の見出し */ value={grade} onChange={(k) => { setGrade(k as Grade); setRoute(''); }} options={(["civil-1", "civil-2"] as Grade[]).map((g) => ({ key: g, label: `${GRADE_LABEL[g]}土木` }))} />
            <Choices legend="検定区分" value={exam} onChange={(k) => setExam(k as Exam)} options={[{ key: 'first', label: '第一次検定' }, { key: 'second', label: '第二次検定' }]} />
            {exam === 'first' && <NumberInput id="age" label="受検年度中の年齢" unit="歳" step={1} value={age} onChange={setAge} />}
          </>
        )}
        {showRoutes && (
          <>
            <Choices legend="受験の経路" column value={routeKey} onChange={setRoute} options={[...routeList.map((r) => ({ key: r.key, label: r.label })), { key: OTHER, label: OTHER_LABEL }]} />
            {!isOther && concretePath?.years !== null && (
              <NumberInput id="years" label={type === 'civil' ? '合格後の実務経験年数' : concretePath?.key === 'graduate' ? '大学院の在籍年数' : '実務経験年数'} unit="年" step={0.5} value={years} onChange={setYears} />
            )}
            {reqs.length > 0 && !isOther && (
              <fieldset className="flex flex-col gap-2">
                <legend className={`${TOOL_LABEL} mb-2`}>該当する経験（短縮の条件）</legend>
                {reqs.includes("specific") && (
                  <label className="flex items-center gap-2 text-sm text-(--ink-body)">
                    <input type="checkbox" checked={specific} onChange={(e) => setSpecific(e.target.checked)} />
                    特定実務経験を1年以上含む
                  </label>
                )}
                {reqs.includes("assistant") && (
                  <label className="flex items-center gap-2 text-sm text-(--ink-body)">
                    <input type="checkbox" checked={assistant} onChange={(e) => setAssistant(e.target.checked)} />
                    監理技術者補佐として専任で配置された経験がある
                  </label>
                )}
              </fieldset>
            )}
          </>
        )}
        {type === 'rccm' && <p className="text-sm text-(--ink-body)">RCCMは受験できるかを判定せず、申込の経路・書類・締切・窓口を1枚にまとめます。</p>}
        {type === 'surveyor' && <p className="text-sm text-(--ink-body)">測量士と測量士補の試験は、経歴を入力しなくても確認できます。</p>}
      </ToolPanel>

      {/* 結果と書類（印刷する紙面） */}
      <ToolPanel spaced>
        <div data-print-sheet>
          <h2 className="mb-2 text-lg font-bold text-(--ink)">{heading}の受験案内</h2>
          {routeLabel && (
            <p className="mb-2 text-sm text-(--ink-body)">経路: {routeLabel}{!isOther && yearsNum != null && concretePath?.years !== null ? `（入力した年数 ${yearsNum}年）` : ''}</p>
          )}
          <div role="status" className="mb-3">
            <ToolStatus {...(result.tone === 'none' ? {} : { toneClass: 'text-white', style: { background: result.tone === 'ok' ? 'var(--color-positive)' : 'var(--color-danger)' } })}>{result.label}</ToolStatus>
            <p className="mt-2 text-sm text-(--ink-body)">{result.detail}</p>
          </div>

          {type === 'civil' && exam === 'second' && !isOther && (
            <ul className="mb-4 flex flex-col gap-2">
              {conditions.map((c) => (
                <li key={c.label} className="text-sm text-(--ink-body)">
                  <strong className="text-(--ink)">{yearsNum == null ? '未判定' : c.met ? '満たす' : '満たさない'}: {c.label} {c.years}年以上</strong>
                  {yearsNum != null && !c.met && <span>（{c.missing ? '該当する経験のチェックが要ります' : `あと${Math.max(0, c.years - yearsNum)}年`}）</span>}
                  {c.note && <span className="block text-px-12 text-(--ink-muted)">{c.note}</span>}
                </li>
              ))}
            </ul>
          )}

          {type === 'rccm' && (
            <>
              <h3 className="mt-4 mb-2 font-bold text-(--ink)">申込の経路（令和8年度の手引）</h3>
              <ol className="mb-4 list-decimal pl-5 text-sm leading-6 text-(--ink-body)">
                {RCCM_APPLICATION.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </>
          )}

          {documents.length > 0 && (
            <>
              <h3 className="mt-4 mb-2 font-bold text-(--ink)">提出書類の確認欄</h3>
              <ul className="mb-4 flex flex-col gap-1.5">
                {documents.map((d) => (
                  <li key={d} className="flex gap-2 text-sm text-(--ink-body)"><span aria-hidden="true">□</span><span>{d}</span></li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-4 mb-1 font-bold text-(--ink)">申込期間{type === 'rccm' ? 'と締切' : ''}</h3>
          {type === 'rccm' ? (
            <ul className="mb-3 text-sm text-(--ink-body)">
              <li>{RCCM_APPLICATION.nextYear}</li>
              <li>{RCCM_APPLICATION.previousYear}</li>
            </ul>
          ) : (
            <p className="mb-3 text-sm text-(--ink-body)">
              {period
                ? `${jaDate(period.open)}から${jaDate(period.deadline)}まで。`
                : today ? '次に受け付ける期間は、この案内にはまだ掲載していません。公式の発表を確認してください。' : '確認しています。'}
            </p>
          )}
          <h3 className="mt-4 mb-1 font-bold text-(--ink)">問い合わせ先</h3>
          <p className="text-sm text-(--ink-body)">{contact.name}</p>
          <ul className="mb-3 text-sm text-(--ink-body)">{contact.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="text-px-12 text-(--ink-muted)">
            根拠: <a className="text-(--accent) underline" href={contact.source.href} target="_blank" rel="noopener noreferrer">{contact.source.label}</a>（{jaDate(CHECKED_ON)}確認）。書類は年度と経路で変わるため、申込前に手引きで照合してください。
          </p>
        </div>
      </ToolPanel>

      <ShareResult title={`${heading}の受験案内`} url={url} checkedOn={CHECKED_ON} sources={[contact.source]} printLabel="案内と書類一覧を印刷" />

      <ToolSources title="補足（重要）">
        <li>土木施工管理技士は<strong className="text-(--ink)">令和6年度からの新受検資格</strong>で判定します。令和10年度までの経過措置で使える旧受検資格（学歴別）は判定していません。</li>
        <li>コンクリート技士・主任技士は<strong className="text-(--ink)">2026年度の手引き</strong>（基準日 2026年9月1日）の条件です。2027年度の条件は、確認日の時点で公表されていません。</li>
        <li>実務経験に当たる業務の範囲は資格ごとに違います。単純な労務や事務は認められないことがあるため、手引きの定義を読んでください。</li>
      </ToolSources>

      {related}
    </ToolLayout>
  );
}
