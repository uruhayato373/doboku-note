"use client";

import { eyebrowClass } from '@/components/ui/Eyebrow/Eyebrow';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import Button, { ButtonLink } from "@/components/ui/Button/Button";
import Arrow from "@/components/ui/Arrow/Arrow";
import type { QuizDataset, QuizQuestion } from "@/lib/quiz/types";
import { correctLabel, isCorrectChoice } from "@/lib/quiz/grading";
import { event } from "@/lib/gtag";
import {
  buildQuizFunnelEvent,
  quizInterestStorageKey,
  shouldShowMenuPremium,
  type QuizFunnelMode,
  type QuizFunnelPlacement,
} from "@/lib/quiz/funnel";
import { fieldKeyOfId, fieldLabel } from "@/lib/quiz/fields";
import {
  addCompletion,
  canStore,
  clearQuizRecords,
  quizStorageKeys,
  readStored,
  writeStored,
  type Tally,
} from "@/lib/quiz/storage";
import { readRecords, type QuizRecords } from "@/lib/quiz/backup";
import { afterAnswer, markEntry, type ReviewEntry } from "@/lib/quiz/review";
import { adGuard } from "@/config/ad-guard";
import { parseSession, QUICK_COUNT, quickSet, restoreSession, retrySet, type QuickSession } from "@/lib/quiz/select";
import { topicFromSearch, type QuizTopic } from "@/lib/quiz/topics";
import AnswerMark from "@/components/quiz/AnswerMark";
import QuickStart from "@/components/quiz/QuickStart";
import RecordTransfer from "@/components/quiz/RecordTransfer";
import ReviewList from "@/components/quiz/ReviewList";
import { useDeviceToday } from "@/components/quiz/useDeviceToday";
import { writtenGuidesFor } from "@/lib/quiz/written-guides";
import MailSignup from "@/components/mail/MailSignup";
import ClearRecords from "@/components/quiz/ClearRecords";
import WeakFieldReview from "@/components/quiz/WeakFieldReview";
import WrittenGuideLinks from "@/components/quiz/WrittenGuideLinks";
import { withNoteUtm } from "@/lib/note-utm";
import { quizExplanationScope, quizLastYear, quizQuestionCount, quizYearCount, quizYearList, quizYearRange } from "@/lib/quiz-summary";
import { pe1ResultProduct } from "@/lib/quiz/pe-first-stage-coverage.mjs";
import { READING_CONTAINER } from '@/components/layout/container';
import { TOOL_LABEL, ToolLayout, ToolPanel } from '@/components/tools/ToolParts';

/**
 * 1級土木 第一次検定 過去問 フル演習エンジン（v1・オンライン先行）。
 * 問題データは public/quiz/civil-1.json（scripts/build/build-quiz-data.mjs が
 * src/config/civil-1-exam-questions.json を正規化・トリムして生成、全1,098問/12年）を
 * 実行時 fetch で読み込む（クライアント JS バンドルを軽く保つため）。
 *
 * モード: まず3問（中断・再開）/ 年度別 / ランダム20問 / 間違い復習 / 復習リスト（自信度と次に解く日）。
 * 記録は端末内だけ。JSON への書き出し・読み込みと、練習用紙（./print）がある。
 * 収益導線: 結果画面に note「一次 出る順」への UTM 付き CTA。
 * PWA 共通エンジン化の Phase 0 = 本ファイル。総監・2級は同じ型で後から追加する。
 */

type QuizNoteCta = { id: string; href: string; title: string; description: string };

export type KakomonQuizConfig = {
  exam: string;
  dataUrl: string;
  intro: string;
  sourceNote: string;
  yearTitleSuffix: string;
  showSubjects?: boolean;
  /**
   * 専門科目を部門で選ぶ試験（技術士一次＝建設・上下水道）。受験者は基礎・適性＋専門 1 部門を受けるので、
   * 年度別・ランダムは選んだ部門の専門科目だけを含める（他部門の専門科目は出さない）。科目別・復習は全科目。
   */
  specialties?: readonly { subject: string; label: string }[];
  placeholderYears?: QuizDataset["years"];
  placeholderSubjects?: NonNullable<QuizDataset["subjects"]>;
  /** Phase 0の匿名Premium需要テスト対象。現時点では1級土木だけを有効化する。 */
  premiumPilot?: boolean;
  noteCta: QuizNoteCta;
  /** 過去問 PDF の収録範囲がある試験（技術士一次）。収録外の年度・部門には reviewCta と注意書きを出す */
  resultCoverage?: { pageMatch: string; reviewCta: QuizNoteCta };
  detailCta: { href: string; title: string; description: string };
};

const DEFAULT_CONFIG: KakomonQuizConfig = {
  exam: "civil-1",
  dataUrl: "/quiz/civil-1.json",
  intro:
    `1級土木施工管理技士 第一次検定の過去問を、1問ずつ即採点＋${quizExplanationScope('civil-1')}で演習できます。${quizYearRange('civil-1')}の${quizYearCount('civil-1')}年度分・全${quizQuestionCount('civil-1')}問を無料で収録しています。`,
  sourceNote:
    "出典: 1級土木施工管理技術検定 第一次検定 過去問（各設問は原典で照合済み）。施工管理法（応用能力）等の図・記述系設問は4択演習の対象外です。",
  yearTitleSuffix: "・第一次検定",
  premiumPilot: true,
  placeholderYears: quizYearList('civil-1'),
  noteCta: {
    id: "civil-1-ichiji",
    href: withNoteUtm("https://note.com/dobokunote/n/nec34238ca6d6", "quiz", { campaign: "civil-1-kakomon" }),
    title: "1級土木 一次 出る順 合格ノート（note）",
    description: "頻出論点を出る順で総まとめ。直前の得点源に",
  },
  detailCta: {
    href: `/exam/civil-construction-1/primary/${quizLastYear('civil-1').year}-a`,
    title: `${quizLastYear('civil-1').yearLabel} 問題A 全解説`,
    description: "最新年度を引っかけ論点つきで無料解説",
  },
};

const OK = "var(--color-positive)";
const NG = "var(--color-danger)";
const RANDOM_COUNT = 20;

type Mode =
  | { kind: "year"; year: string }
  | { kind: "subject"; subject: string }
  | { kind: "random" }
  | { kind: "review"; field?: string; ids?: readonly string[] }
  | { kind: "quick"; ids: readonly string[]; answers: Record<string, number> }
  | { kind: "topic"; ids: readonly string[]; answers: Record<string, number>; topic: QuizTopic };

const browserStorage = () => window.localStorage;

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export default function KakomonQuizClient({ config = DEFAULT_CONFIG }: { config?: KakomonQuizConfig }) {
  const {
    wrong: wrongKey,
    tally: tallyKey,
    completions: completionKey,
    specialty: specialtyKey,
    quick: quickKey,
    review: reviewKey,
  } = quizStorageKeys(config.exam);
  const [data, setData] = useState<QuizDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [wrong, setWrong] = useState<Set<string>>(new Set());
  const [tally, setTally] = useState<Tally>({ answered: 0, correct: 0 });
  const [completionCount, setCompletionCount] = useState(0);
  const [specialty, setSpecialty] = useState<string | null>(config.specialties?.[0]?.subject ?? null);
  const dataRef = useRef<QuizDataset | null>(null);
  const completionRef = useRef(0);
  const [review, setReview] = useState<ReviewEntry[]>([]);
  const [session, setSession] = useState<QuickSession | null>(null);
  const [notice, setNotice] = useState("");
  const [storable, setStorable] = useState(true);
  const startingRef = useRef(false);
  const today = useDeviceToday();

  const loadRecords = useCallback(() => {
    const records = readRecords(browserStorage, config.exam);
    setWrong(new Set(records.wrong));
    setTally(records.tally);
    setReview(records.review);
    completionRef.current = records.completions;
    setCompletionCount(records.completions);
  }, [config.exam]);

  // localStorage 読み出しは mount 後（SSR/hydration 安全）。壊れた値は項目ごとに捨てる
  useEffect(() => {
    loadRecords();
    setSession(parseSession(readStored(browserStorage, quickKey)));
    setStorable(canStore(browserStorage));
    const savedSpecialty = readStored(browserStorage, specialtyKey);
    if (savedSpecialty && config.specialties?.some((item) => item.subject === savedSpecialty)) setSpecialty(savedSpecialty);
  }, [config.specialties, loadRecords, quickKey, specialtyKey]);

  const chooseSpecialty = useCallback((subject: string) => {
    setSpecialty(subject);
    writeStored(browserStorage, specialtyKey, subject);
  }, [specialtyKey]);

  // 年度別・ランダムの出題範囲: 部門を選ぶ試験では、選んでいない部門の専門科目を外す
  const inScope = useCallback(
    (q: QuizQuestion) => !config.specialties?.some((item) => item.subject === q.subject) || q.subject === specialty,
    [config.specialties, specialty],
  );

  const ensureData = useCallback(async (): Promise<QuizDataset | null> => {
    if (dataRef.current) return dataRef.current;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(config.dataUrl, { cache: "force-cache" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as QuizDataset;
      dataRef.current = json;
      setData(json);
      return json;
    } catch {
      setLoadError(true);
      return null;
    } finally {
      setLoading(false);
    }
  }, [config.dataUrl]);

  const saveSession = useCallback((next: QuickSession | null) => {
    setSession(next);
    writeStored(browserStorage, quickKey, JSON.stringify(next));
  }, [quickKey]);

  // silent は中断した組の再開（開始として数え直さない）
  const start = useCallback(
    async (m: Mode, silent = false) => {
      // 読み込み中の 2 度押しで開始を二重に数えない
      if (startingRef.current) return;
      startingRef.current = true;
      const d = await ensureData();
      startingRef.current = false;
      if (d) {
        if (m.kind === "review") {
          // 問題データから消えた ID は復習できないので、記録からも外す（件数と出題をそろえる）
          const known = new Set(d.questions.map((q) => q.id));
          const kept = [...wrong].filter((id) => known.has(id));
          const keptReview = review.filter((e) => known.has(e.id));
          const gone = new Set([...wrong, ...review.map((e) => e.id)].filter((id) => !known.has(id))).size;
          if (keptReview.length !== review.length) {
            setReview(keptReview);
            writeStored(browserStorage, reviewKey, JSON.stringify(keptReview));
          }
          setNotice(gone > 0 ? `いまの問題に無い ${gone}問を記録から外しました。` : "");
          if (kept.length !== wrong.size) {
            setWrong(new Set(kept));
            writeStored(browserStorage, wrongKey, JSON.stringify(kept));
          }
          if (m.ids ? !m.ids.some((id) => known.has(id)) : !kept.some((id) => !m.field || fieldKeyOfId(config.exam, id) === m.field)) return;
        }
        setMode(m);
        const context = { exam: config.exam, placement: "quiz_menu" as const, mode: m.kind };
        if (silent) return;
        event(buildQuizFunnelEvent("quiz_start", context));
        if (m.kind === "review") event(buildQuizFunnelEvent("review_start", context));
      }
    },
    [config.exam, ensureData, review, reviewKey, wrong, wrongKey],
  );

  const specialtySubjects = useMemo(() => (config.specialties ?? []).map((item) => item.subject), [config.specialties]);

  const startQuick = useCallback(
    async (source: "new" | "wrong", field: string | null, round: number) => {
      const d = await ensureData();
      if (!d) return;
      const scope = { exam: config.exam, field, specialty, specialtySubjects };
      const ids = source === "new" ? quickSet(d.questions, scope, round) : retrySet(d.questions, wrong, scope);
      if (ids.length === 0) {
        setNotice("この条件で出せる問題はありません。分野を変えてください。");
        return;
      }
      setNotice(ids.length < QUICK_COUNT ? `この条件の問題は${ids.length}問です。` : "");
      saveSession({ ids, answers: {} });
      await start({ kind: "quick", ids, answers: {} });
    },
    [config.exam, ensureData, saveSession, specialty, specialtySubjects, start, wrong],
  );

  const resumeQuick = useCallback(async () => {
    const d = await ensureData();
    if (!d || !session) return;
    const restored = restoreSession(session, new Set(d.questions.map((q) => q.id)));
    if (!restored) {
      saveSession(null);
      setNotice("中断した問題はいまの問題に無いため、消しました。");
      return;
    }
    await start({ kind: "quick", ...restored }, true);
  }, [ensureData, saveSession, session, start]);

  // 記事の節から来たとき（?topic=）は、その論点の問題をすぐ出す。途中で再読み込みしたら続きから
  const topicStarted = useRef(false);
  useEffect(() => {
    if (topicStarted.current) return;
    const topic = topicFromSearch(window.location.search, config.exam);
    if (!topic) return;
    topicStarted.current = true;
    void (async () => {
      const d = await ensureData();
      if (!d) return;
      const known = new Set(d.questions.filter((q) => q.correct != null).map((q) => q.id));
      const ids = topic.ids.filter((id) => known.has(id));
      if (ids.length === 0) {
        setNotice("この論点の問題はいま出せません。分野を選んで始めてください。");
        return;
      }
      const saved = parseSession(readStored(browserStorage, quickKey));
      const answers = saved && saved.ids.join() === ids.join() ? saved.answers : {};
      saveSession({ ids, answers });
      await start({ kind: "topic", ids, answers, topic });
    })();
  }, [config.exam, ensureData, quickKey, saveSession, start]);

  const answerQuick = useCallback((id: string, choice: number) => {
    setSession((prev) => {
      if (!prev || !prev.ids.includes(id)) return prev;
      const next = { ids: prev.ids, answers: { ...prev.answers, [id]: choice } };
      writeStored(browserStorage, quickKey, JSON.stringify(next));
      return next;
    });
  }, [quickKey]);

  const mark = useCallback((id: string, patch: Partial<Pick<ReviewEntry, "confidence" | "due">>) => {
    setReview((prev) => {
      const next = markEntry(prev, id, patch, today);
      writeStored(browserStorage, reviewKey, JSON.stringify(next));
      return next;
    });
  }, [reviewKey, today]);

  const recordAnswer = useCallback((id: string, isCorrect: boolean) => {
    setWrong((prev) => {
      const nextSet = new Set(prev);
      if (isCorrect) nextSet.delete(id);
      else nextSet.add(id);
      writeStored(browserStorage, wrongKey, JSON.stringify([...nextSet]));
      return nextSet;
    });
    setReview((prev) => {
      const next = afterAnswer(prev, id, today);
      writeStored(browserStorage, reviewKey, JSON.stringify(next));
      return next;
    });
    setTally((prev) => {
      const next = { answered: prev.answered + 1, correct: prev.correct + (isCorrect ? 1 : 0) };
      writeStored(browserStorage, tallyKey, JSON.stringify(next));
      return next;
    });
  }, [reviewKey, tallyKey, today, wrongKey]);

  const recordCompletion = useCallback(() => {
    const next = addCompletion(browserStorage, completionKey, completionRef.current);
    completionRef.current = next;
    setCompletionCount(next);
    return next;
  }, [completionKey]);

  const clearRecords = useCallback(() => {
    clearQuizRecords(browserStorage, config.exam);
    completionRef.current = 0;
    setWrong(new Set());
    setTally({ answered: 0, correct: 0 });
    setCompletionCount(0);
    setReview([]);
    setSession(null);
    setNotice("");
    setSpecialty(config.specialties?.[0]?.subject ?? null);
  }, [config.exam, config.specialties]);

  const questions = useMemo<QuizQuestion[]>(() => {
    if (!data || !mode) return [];
    if (mode.kind === "year") {
      return data.questions
        .filter((q) => q.year === mode.year && inScope(q))
        .sort((a, b) => a.id.localeCompare(b.id));
    }
    if (mode.kind === "subject") {
      return data.questions.filter((q) => q.subject === mode.subject);
    }
    if (mode.kind === "random") {
      return shuffle(data.questions.filter(inScope)).slice(0, RANDOM_COUNT);
    }
    if (mode.kind === "quick" || mode.kind === "topic" || mode.ids) {
      const byId = new Map(data.questions.map((q) => [q.id, q]));
      return (mode.ids ?? []).flatMap((id) => byId.get(id) ?? []);
    }
    // review
    return data.questions.filter(
      (q) => wrong.has(q.id) && (!mode.field || fieldKeyOfId(config.exam, q.id) === mode.field),
    );
    // wrong を依存に入れると復習中に集合が縮んで問題が消えるため、開始時点で固定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, mode, inScope]);

  if (mode && questions.length > 0) {
    return (
      <QuizRunner
        title={modeTitle(mode, data, config, specialty)}
        questions={questions}
        config={config}
        onRecord={recordAnswer}
        onComplete={() => {
          if (mode.kind === "quick" || mode.kind === "topic") saveSession(null);
          return recordCompletion();
        }}
        onExit={() => setMode(null)}
        initialAnswers={mode.kind === "quick" || mode.kind === "topic" ? mode.answers : undefined}
        onAnswer={mode.kind === "quick" || mode.kind === "topic" ? answerQuick : undefined}
        back={mode.kind === "topic" ? mode.topic.back : undefined}
        review={review}
        today={today}
        onMark={mark}
        modeKind={mode.kind}
        specialty={specialty}
      />
    );
  }

  return (
    <MenuScreen
      data={data}
      loading={loading}
      loadError={loadError}
      wrongIds={wrong}
      onClear={clearRecords}
      tally={tally}
      completionCount={completionCount}
      onStart={start}
      onRetry={ensureData}
      config={config}
      specialty={specialty}
      onChooseSpecialty={chooseSpecialty}
      inScope={inScope}
      review={review}
      today={today}
      storable={storable}
      quickStart={
        <QuickStart
          exam={config.exam}
          specialtySubjects={specialtySubjects}
          specialty={specialty}
          wrongIds={wrong}
          session={session}
          disabled={loading}
          notice={notice}
          onStart={startQuick}
          onResume={resumeQuick}
        />
      }
      recordTransfer={
        <RecordTransfer
          exam={config.exam}
          current={(): QuizRecords => ({ wrong: [...wrong], tally, completions: completionCount, review })}
          loadKnownIds={async () => {
            const d = await ensureData();
            return d ? new Set(d.questions.map((q) => q.id)) : null;
          }}
          onApplied={loadRecords}
        />
      }
    />
  );
}

function modeTitle(mode: Mode, data: QuizDataset | null, config: KakomonQuizConfig, specialty: string | null): string {
  const specialtyLabel = config.specialties?.find((item) => item.subject === specialty)?.label;
  if (mode.kind === "year") {
    const y = data?.years.find((yr) => yr.year === mode.year);
    return `${y?.yearLabel ?? mode.year}${config.yearTitleSuffix}${specialtyLabel ? `（${specialtyLabel}）` : ""}`;
  }
  if (mode.kind === "subject") {
    return data?.subjects?.find((item) => item.subject === mode.subject)?.subjectLabel ?? mode.subject;
  }
  if (mode.kind === "random") return `ランダム20問${specialtyLabel ? `（${specialtyLabel}）` : ""}`;
  if (mode.kind === "quick") return `${QUICK_COUNT}問だけ`;
  if (mode.kind === "topic") return mode.topic.label;
  if (mode.ids) return "復習リスト";
  return mode.field ? `間違い復習（${fieldLabel(config.exam, mode.field)}）` : "間違い復習";
}

/* ---------------- メニュー ---------------- */

function MenuScreen({
  data,
  loading,
  loadError,
  wrongIds,
  onClear,
  tally,
  completionCount,
  onStart,
  onRetry,
  config,
  specialty,
  onChooseSpecialty,
  inScope,
  review,
  today,
  storable,
  quickStart,
  recordTransfer,
}: {
  review: readonly ReviewEntry[];
  today: string;
  storable: boolean;
  quickStart: ReactNode;
  recordTransfer: ReactNode;
  data: QuizDataset | null;
  loading: boolean;
  loadError: boolean;
  wrongIds: ReadonlySet<string>;
  onClear: () => void;
  tally: Tally;
  completionCount: number;
  onStart: (m: Mode) => void;
  onRetry: () => void;
  config: KakomonQuizConfig;
  specialty: string | null;
  onChooseSpecialty: (subject: string) => void;
  inScope: (q: QuizQuestion) => boolean;
}) {
  const wrongCount = wrongIds.size;
  const totalPct = tally.answered > 0 ? Math.round((tally.correct / tally.answered) * 100) : null;
  return (
    <ToolLayout>
      <p className="text-px-14 sm:text-px-15 leading-[1.9] text-(--ink-body) mb-6">
        {config.intro}
      </p>

      {totalPct !== null && (
        <div className="card-surface-content p-4 mb-6 flex items-center justify-between">
          <div className="text-px-13 text-(--ink-body)">
            これまでの累計 <strong className="text-(--ink)">{tally.answered}</strong> 問・正答率{" "}
            <strong className="text-(--ink)">{totalPct}%</strong>
          </div>
          {wrongCount > 0 && (
            <span className="text-px-12 text-(--ink-muted)">要復習 {wrongCount} 問</span>
          )}
        </div>
      )}

      {loadError && (
        <div className="card-surface-content p-4 mb-6 text-center">
          <p className="text-sm text-(--color-danger) font-bold mb-2">問題データの読み込みに失敗しました</p>
          <Button variant="soft" onClick={onRetry}>再読み込み</Button>
        </div>
      )}

      {config.specialties && config.specialties.length > 1 && (
        <div className="mb-6">
          <div className={`${TOOL_LABEL} mb-2`}>
            専門科目の部門（年度別・ランダムに含める部門）
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="専門科目の部門">
            {config.specialties.map((item) => {
              const active = item.subject === specialty;
              return (
                <button
                  key={item.subject}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChooseSpecialty(item.subject)}
                  className={`focus-ring rounded-card-content border px-3 py-1.5 text-sm font-bold transition-colors ${active ? "border-(--accent) bg-(--accent-fill) text-(--accent)" : "border-(--rule) text-(--ink-body) hover:border-(--accent)"}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!storable && (
        <p role="status" className="mb-4 text-sm text-(--ink-body)">
          この端末では記録を保存できません。ページを閉じると記録は消えます。
        </p>
      )}

      {quickStart}

      <ReviewList
        exam={config.exam}
        entries={review}
        wrongIds={wrongIds}
        today={today}
        disabled={loading}
        onStart={(ids) => onStart({ kind: "review", ids })}
      />

      {/* クイックスタート */}
      <div className="grid gap-3 sm:grid-cols-2 mb-8">
        <button
          type="button"
          disabled={loading}
          onClick={() => onStart({ kind: "random" })}
          className="focus-ring card-surface-content block p-4 text-left shadow-none transition-colors hover:border-(--accent) disabled:opacity-60"
        >
          <div className="font-bold text-(--ink)">ランダム20問に挑戦</div>
          <div className="text-sm text-(--ink-body) mt-1">全年度からランダム出題。腕試しに最適</div>
        </button>
        <button
          type="button"
          disabled={loading || wrongCount === 0}
          onClick={() => onStart({ kind: "review" })}
          className="focus-ring card-surface-content block p-4 text-left shadow-none transition-colors hover:border-(--accent) disabled:opacity-50"
        >
          <div className="font-bold text-(--ink)">間違いだけ復習{wrongCount > 0 ? `（${wrongCount}問）` : ""}</div>
          <div className="text-sm text-(--ink-body) mt-1">
            {wrongCount > 0 ? "間違えた問題だけを解き直す" : "間違えた問題がここに溜まります"}
          </div>
        </button>
      </div>

      <WeakFieldReview
        exam={config.exam}
        wrongIds={wrongIds}
        disabled={loading}
        onSelect={(field) => onStart({ kind: "review", field })}
      />

      {config.premiumPilot && shouldShowMenuPremium(completionCount, wrongCount) && (
        <PremiumInterestCard config={config} placement="quiz_menu" mode="menu" />
      )}

      {config.showSubjects && (data?.subjects ?? config.placeholderSubjects) && (
        <>
          <div className={`${TOOL_LABEL} mb-3`}>
            科目別に演習
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3 mb-8">
            {(data?.subjects ?? config.placeholderSubjects ?? []).map((subject) => (
              <button
                key={subject.subject}
                type="button"
                disabled={loading}
                onClick={() => onStart({ kind: "subject", subject: subject.subject })}
                className="focus-ring card-surface-content p-3 text-left shadow-none transition-colors hover:border-(--accent) disabled:opacity-60"
              >
                <div className="font-bold text-(--ink) text-px-14">{subject.subjectLabel}</div>
                <div className="text-px-12 text-(--ink-muted) mt-0.5">{subject.count}問</div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* 年度別 */}
      <div className={`${TOOL_LABEL} mb-3`}>
        年度別に演習
      </div>
      {loading && !data ? (
        <div className="text-sm text-(--ink-muted) py-6 text-center">読み込み中…</div>
      ) : (
        <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3">
          {[...(data?.years ?? config.placeholderYears ?? [])].reverse().map((y) => (
            <button
              key={y.year}
              type="button"
              disabled={loading}
              onClick={() => onStart({ kind: "year", year: y.year })}
              className="focus-ring card-surface-content p-3 text-left shadow-none transition-colors hover:border-(--accent) disabled:opacity-60"
            >
              <div className="font-bold text-(--ink) text-px-14">{y.yearLabel}</div>
              <div className="text-px-12 text-(--ink-muted) mt-0.5">
                {data ? data.questions.filter((q) => q.year === y.year && inScope(q)).length : y.count}問
              </div>
            </button>
          ))}
        </div>
      )}

      <p className="mt-6">
        <ButtonLink href={`/tools/kakomon-quiz/print?exam=${config.exam}`} variant="text">
          印刷する練習用紙を作る
          <Arrow />
        </ButtonLink>
      </p>

      {recordTransfer}

      <p className="mt-6 text-px-12 text-(--ink-muted)">
        {config.sourceNote}
      </p>

      {(wrongCount > 0 || tally.answered > 0 || completionCount > 0 || review.length > 0) && <ClearRecords onClear={onClear} />}
    </ToolLayout>
  );
}

/* ---------------- 演習ランナー ---------------- */

function QuizRunner({
  title,
  questions,
  config,
  onRecord,
  onComplete,
  onExit,
  modeKind,
  specialty,
  initialAnswers,
  onAnswer,
  back,
  review,
  today,
  onMark,
}: {
  initialAnswers?: Record<string, number> | undefined;
  onAnswer?: ((id: string, choice: number) => void) | undefined;
  /** 記事の節から始めたときの戻り先 */
  back?: QuizTopic["back"] | undefined;
  review: readonly ReviewEntry[];
  today: string;
  onMark: (id: string, patch: Partial<Pick<ReviewEntry, "confidence" | "due">>) => void;
  title: string;
  questions: QuizQuestion[];
  config: KakomonQuizConfig;
  onRecord: (id: string, isCorrect: boolean) => void;
  onComplete: () => number;
  onExit: () => void;
  modeKind: Exclude<QuizFunnelMode, "menu">;
  specialty: string | null;
}) {
  // 再開は解答済みを数えに入れ、最初の未解答から。全部解答済みなら結果を出す
  const [resume] = useState(() => {
    const done = questions.filter((item) => initialAnswers?.[item.id] !== undefined);
    const first = questions.findIndex((item) => initialAnswers?.[item.id] === undefined);
    return {
      index: first < 0 ? questions.length - 1 : first,
      finished: first < 0,
      scored: done.length,
      score: done.filter((item) => isCorrectChoice(item, initialAnswers![item.id]!)).length,
    };
  });
  const [idx, setIdx] = useState(resume.index);
  const [selected, setSelected] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState(resume.score);
  const [scoredAnswered, setScoredAnswered] = useState(resume.scored);
  const [finished, setFinished] = useState(resume.finished);
  const completionRecorded = useRef(false);
  const firstAnswerRecorded = useRef(false);

  const q = questions[idx]!;
  const isScorable = q.correct != null;
  const isLast = idx === questions.length - 1;

  function choose(num: number) {
    if (answered) return;
    // 開いただけで離れた人と、1 問は解いた人を分ける（出題 1 回につき 1 度だけ・解答の中身は送らない）
    if (!firstAnswerRecorded.current) {
      firstAnswerRecorded.current = true;
      event(buildQuizFunnelEvent("quiz_first_answer", { exam: config.exam, placement: "quiz_menu", mode: modeKind }));
    }
    if (q.correct == null) {
      setSelected(num);
      setAnswered(true);
      return;
    }
    const correct = isCorrectChoice(q, num);
    setSelected(num);
    setAnswered(true);
    if (correct) setScore((s) => s + 1);
    setScoredAnswered((count) => count + 1);
    onRecord(q.id, correct);
    onAnswer?.(q.id, num);
  }
  function next() {
    if (isLast) {
      setFinished(true);
      return;
    }
    setIdx((i) => i + 1);
    setSelected(null);
    setAnswered(false);
  }

  useEffect(() => {
    if (!finished || completionRecorded.current) return;
    completionRecorded.current = true;
    // この端末で 2 回目の完了だけを別に数える（3 回目以降は送らない）
    if (onComplete() === 2) {
      event(buildQuizFunnelEvent("quiz_second_complete", { exam: config.exam, placement: "quiz_result", mode: modeKind }));
    }
    const payload = buildQuizFunnelEvent("quiz_complete", {
      exam: config.exam,
      placement: "quiz_result",
      mode: modeKind,
    });
    event({
      ...payload,
      value: score,
      params: { ...payload.params, question_count: questions.length, scored_count: scoredAnswered },
    });
  }, [config.exam, finished, modeKind, onComplete, questions.length, score, scoredAnswered]);

  if (finished) {
    const pct = scoredAnswered > 0 ? Math.round((score / scoredAnswered) * 100) : 0;
    return (
      <div className={`${adGuard('quiz')} ${READING_CONTAINER} py-10`}>
        <div className="card-surface-section p-6 text-center">
          <div className={TOOL_LABEL}>
            結果 — {title}
          </div>
          <div className="font-serif font-black text-(--ink) mt-2">
            <span className="text-px-48">{score}</span>
            <span className="text-px-20 text-(--ink-muted)"> / {scoredAnswered} 問正解</span>
          </div>
          <div className="mt-2 text-(--ink-body)">正答率 {pct}%</div>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {back && <ButtonLink href={back.href} variant="soft">{back.label}</ButtonLink>}
            <Button variant="soft" onClick={onExit}>別のモードを選ぶ</Button>
          </div>
        </div>

        {config.premiumPilot && (
          <PremiumInterestCard config={config} placement="quiz_result" mode={modeKind} />
        )}
        <FunnelLinks config={config} mode={modeKind} questions={questions} specialty={specialty} />
        <WrittenGuideLinks
          guides={writtenGuidesFor(config.exam, specialty)}
          onSelect={() =>
            event(buildQuizFunnelEvent("written_guide_click", { exam: config.exam, placement: "quiz_result", mode: modeKind }))
          }
        />
        <MailSignup className="mt-6" />
      </div>
    );
  }

  return (
    <ToolLayout className={adGuard('quiz')}>
      <div className="flex items-center justify-between text-px-12 text-(--ink-muted) mb-3">
        <button type="button" onClick={onExit} className="focus-ring font-bold hover:text-(--accent)">
          ← モード選択
        </button>
        <span>
          問 {idx + 1} / {questions.length}・{title}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-(--rule-soft) mb-5">
        <div
          className="h-full rounded-full bg-(--accent) transition-[width]"
          style={{ width: `${((idx + (answered ? 1 : 0)) / questions.length) * 100}%` }}
        />
      </div>
      {back && <p className="mb-3 text-px-12"><Link href={back.href} className="focus-ring inline-flex min-h-11 items-center font-bold text-(--accent) underline">{back.label}</Link></p>}

      <ToolPanel>
        <div className="overflow-x-auto mb-4">
          <QuizRichText html={q.bodyHtml} text={q.body} strong />
        </div>
        <div className="flex flex-col gap-2.5">
          {q.options.map((o) => {
            const isCorrect = isCorrectChoice(q, o.num);
            const isPicked = selected === o.num;
            let borderClass = "border-(--rule-soft)";
            let bg: CSSProperties | undefined;
            if (answered && isScorable && isCorrect) {
              borderClass = "border-(--color-positive)";
              bg = { background: "color-mix(in srgb, var(--color-positive) 12%, transparent)" };
            } else if (answered && isScorable && isPicked && !isCorrect) {
              borderClass = "border-(--color-danger)";
              bg = { background: "color-mix(in srgb, var(--color-danger) 12%, transparent)" };
            }
            return (
              <button
                key={o.num}
                type="button"
                onClick={() => choose(o.num)}
                disabled={answered}
                style={bg}
                className={`focus-ring flex items-start gap-2.5 rounded-card-content border ${borderClass} p-3 text-left text-sm leading-6 text-(--ink-body) transition-colors ${!answered ? "hover:border-(--accent)" : ""}`}
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-px-12 font-bold text-(--ink-muted)">
                  {o.num}
                </span>
                <QuizRichText html={o.html} text={o.text} className="flex-1" />
                {answered && isCorrect && (
                  <span className="shrink-0 font-bold" style={{ color: OK }}>
                    正解
                  </span>
                )}
                {answered && isPicked && !isCorrect && (
                  <span className="shrink-0 font-bold" style={{ color: isScorable ? NG : "var(--ink-muted)" }}>
                    あなたの解答
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {answered && (
          <div className="mt-5 rounded-card-content bg-(--bg) p-4">
            <div
              className="text-sm font-bold mb-2"
              style={{ color: q.correct == null ? "var(--ink-body)" : selected != null && isCorrectChoice(q, selected) ? OK : NG }}
            >
              {q.correct == null
                ? "この問題は採点対象外です。取り扱いの理由は解説・元記事で確認してください"
                : selected != null && isCorrectChoice(q, selected)
                  ? "正解！"
                  : `不正解（正解は ${correctLabel(q)}）`}
            </div>
            {q.statementsHtml && <div className="mb-3" dangerouslySetInnerHTML={{ __html: q.statementsHtml }} />}
            {/* 選択肢の行が無く、記述ごとの解説だけの問題（組合せの選択肢は記述の解説から読める）は、中身のない選択肢の一覧を出さない */}
            {!(q.statementsHtml && q.explanations.every((e) => !e.text && !e.html)) && (
            <ul className="flex flex-col gap-1.5">
              {q.explanations.map((e) => (
                <li key={e.num} className="flex items-start gap-2 text-px-13 leading-6 text-(--ink-body)">
                  <span className="shrink-0 font-bold" style={{ color: !isScorable ? "var(--ink-muted)" : (e.statementCorrect ?? e.correct ?? e.isAnswer) ? OK : NG }}>
                    {!isScorable ? "—" : (e.statementCorrect ?? e.correct ?? e.isAnswer) ? "○" : "×"} {e.num}
                  </span>
                  <QuizRichText
                    html={e.html}
                    text={e.text || (!isScorable ? "元記事で取り扱いを確認してください。" : (e.statementCorrect ?? e.correct ?? e.isAnswer) ? "適当。" : "適当でない。")}
                  />
                </li>
              ))}
            </ul>
            )}
            {q.articlePath && (
              <ButtonLink href={q.articlePath} variant="text" className="mt-3">
                元記事で詳しい解説を読む
                <Arrow />
              </ButtonLink>
            )}
          </div>
        )}

        {answered && isScorable && (
          <AnswerMark entry={review.find((e) => e.id === q.id)} today={today} onMark={(patch) => onMark(q.id, patch)} />
        )}

        {answered && (
          <Button variant="soft" size="md" block onClick={next} className="mt-5">
            {isLast ? "結果を見る" : <>次の問題へ<Arrow /></>}
          </Button>
        )}
      </ToolPanel>
    </ToolLayout>
  );
}

function QuizRichText({
  html,
  text,
  className = "",
  strong = false,
}: {
  html?: string | undefined;
  text: string;
  className?: string;
  strong?: boolean;
}) {
  // 中身（段落・表・画像・空欄の枠・数式）の見た目は src/styles/quiz-content.css（iOS アプリと共有）。ここは文字の大きさと色だけ
  const styles = `quiz-rich-text min-w-0 text-px-13 leading-6 text-(--ink-body) ${strong ? "text-px-15 sm:text-px-16 leading-[1.9] font-bold text-(--ink)" : ""} ${className}`;
  // HTML を持たない設問の文は、太字の記号（**）だけを太字にする
  if (!html) return <span className={styles}>{text.split('**').map((part, i) => (i % 2 ? <strong key={i} className="underline underline-offset-4">{part}</strong> : part))}</span>;
  // HTML は scripts/build/build-quiz-data.mjs が追跡下のMDXだけからビルドした信頼済みデータ。
  return <div className={styles} dangerouslySetInnerHTML={{ __html: html }} />;
}

/* ---------------- 送客導線 ---------------- */

function PremiumInterestCard({
  config,
  placement,
  mode,
}: {
  config: KakomonQuizConfig;
  placement: QuizFunnelPlacement;
  mode: QuizFunnelMode;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    const current = new Set<string>();
    for (const action of ["premium_intent", "email_interest", "line_interest"] as const) {
      try {
        if (localStorage.getItem(quizInterestStorageKey(config.exam, action)) === "1") current.add(action);
      } catch {
        /* localStorage不可でも表示と計測は継続 */
      }
    }
    setSelected(current);
    event(buildQuizFunnelEvent("premium_view", { exam: config.exam, placement, mode }));
  }, [config.exam, mode, placement]);

  function markInterest(action: "premium_intent" | "email_interest" | "line_interest") {
    const key = quizInterestStorageKey(config.exam, action);
    let alreadySent = selected.has(action);
    try {
      alreadySent ||= localStorage.getItem(key) === "1";
      if (!alreadySent) localStorage.setItem(key, "1");
    } catch {
      /* localStorage不可時は現在のmount内だけ重複を抑える */
    }
    if (!alreadySent) event(buildQuizFunnelEvent(action, { exam: config.exam, placement, mode }));
    setSelected((previous) => new Set(previous).add(action));
  }

  const interestButton = (
    action: "email_interest" | "line_interest",
    title: string,
    description: string,
  ) => {
    const active = selected.has(action);
    return (
      <button
        type="button"
        onClick={() => markInterest(action)}
        aria-pressed={active}
        className="focus-ring rounded-card-content border border-(--rule-soft) bg-(--paper) p-3 text-left transition-colors hover:border-(--accent)"
      >
        <span className="block text-sm font-bold text-(--ink)">{active ? "希望を記録しました" : title}</span>
        <span className="mt-1 block text-xs leading-5 text-(--ink-muted)">{description}</span>
      </button>
    );
  };

  const mainSelected = selected.has("premium_intent");
  return (
    <section className="card-surface-section mt-6 overflow-hidden" aria-labelledby={`premium-${placement}`}>
      <div className="border-b border-(--rule-soft) bg-(--accent-fill) px-5 py-3">
        <span className={eyebrowClass('label', 'accent')}>Premium 準備中</span>
      </div>
      <div className="p-5 sm:p-6">
        <h2 id={`premium-${placement}`} className="font-serif text-xl font-black text-(--ink) sm:text-2xl">
          解くだけで終わらない学習管理へ
        </h2>
        <p className="mt-2 text-sm leading-7 text-(--ink-body)">
          全{quizQuestionCount("civil-1")}問の無料演習はそのまま。苦手分野の分析、復習スケジュール、端末間同期を追加する買い切り機能を検討しています。
        </p>
        <div className="mt-4 rounded-card-content bg-(--bg) p-4 text-sm leading-6 text-(--ink-body)">
          資格ごとの買い切りを検討しています。利用希望を匿名で記録するだけで、決済や連絡先の入力はありません。
        </div>
        <Button onClick={() => markInterest("premium_intent")} aria-pressed={mainSelected} size="md" block className="mt-4">
          {mainSelected ? "利用希望を記録しました" : "この内容なら使いたい（匿名で記録）"}
        </Button>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {interestButton("email_interest", "メールで学習レポート", "復習状況と先行案内。今はアドレスを取得しません")}
          {interestButton("line_interest", "LINEで試験日通知", "試験日・合格発表など期限通知。今は友だち追加しません")}
        </div>
      </div>
    </section>
  );
}

function FunnelLinks({
  config,
  mode,
  questions,
  specialty,
}: {
  config: KakomonQuizConfig;
  mode: Exclude<QuizFunnelMode, "menu">;
  questions: readonly QuizQuestion[];
  specialty: string | null;
}) {
  const coverage = config.resultCoverage;
  const result = coverage ? pe1ResultProduct({ pageMatch: coverage.pageMatch, questions, specialty }) : null;
  const noteCta = coverage && result?.product === "review" ? coverage.reviewCta : config.noteCta;
  useEffect(() => {
    event({
      action: "quiz_cta_impression",
      category: "quiz_conversion",
      label: noteCta.id,
      params: { exam: config.exam, cta_placement: "quiz_result" },
    });
  }, [config.exam, noteCta.id]);

  return (
    <div className="mt-6">
      <div className={`${TOOL_LABEL} mb-3`}>
        続けて合格へ
      </div>
      {result?.notice && <p className="mb-3 text-sm text-(--ink-body)">{result.notice}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <a
          href={noteCta.href}
          target="_blank"
          rel="noopener"
          onClick={() =>
            {
              event(buildQuizFunnelEvent("note_cta_click", {
                exam: config.exam,
                placement: "quiz_result",
                mode,
              }));
              // 既存の時系列を切らない移行イベント。新しい評価は note_cta_click を使う。
              event({
                action: "quiz_cta_click",
                category: "quiz_conversion",
                label: noteCta.id,
                params: { exam: config.exam, cta_placement: "quiz_result", destination: "note" },
              });
            }
          }
          className="focus-ring card-surface-content block p-4 shadow-none transition-colors hover:border-(--accent)"
        >
          <div className="font-bold text-(--ink)">{noteCta.title}</div>
          <div className="text-sm text-(--ink-body) mt-1">{noteCta.description}</div>
        </a>
        <Link
          href={config.detailCta.href}
          className="focus-ring card-surface-content block p-4 shadow-none transition-colors hover:border-(--accent)"
        >
          <div className="font-bold text-(--ink)">{config.detailCta.title}</div>
          <div className="text-sm text-(--ink-body) mt-1">{config.detailCta.description}</div>
        </Link>
      </div>
    </div>
  );
}
