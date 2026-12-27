import { adGuard } from '@/config/ad-guard';
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { BookOpen, BookOpenCheck, Box, Boxes, CodeXml, Cpu, DraftingCompass, Fish, Landmark, Monitor, Network, Route, ScanSearch, ScrollText, TrafficCone, Waves, Wrench } from "lucide-react";
import { getCategoryHubPath } from '@/lib/categories';
import type { ExamData } from '@/lib/home-exam-cards';
import { WIDE_CONTAINER } from '@/components/layout/container';
import NavChevron from '@/components/ui/NavChevron/NavChevron';
import SectionHeading from '@/components/home/SectionHeading';

/**
 * 資格の入口。A（tile）はトップ、B（list）は資格試験の一覧と検索の未入力時（2026-12-21 運営者決定・場所ごとの使い分けで実験ではない）。
 * 名前・順序・行き先は buildExamCards（home-exam-cards.json × categories.json）と getCategoryHubPath の 1 実装で、A と B は表示だけが違う。
 * 読み上げ名は完全な資格名を 1 回（aria-label）。部門・試験は見えている文字と同じ区切り（WCAG 2.5.3）。見た目は級や部門を分けて折り返すが、級を飾りだけにしない。
 */
export type ExamCardVariant = 'tile' | 'list';

interface ExamCardsProps {
  exams: ExamData[];
  /** tile: トップの入口（A）／list: 資格試験の一覧（B） */
  variant?: ExamCardVariant;
}

// 試験別テーマ色（SSOT: globals.css --exam-* / .claude/knowledge/reference/ogp-prompts.md テーマ色表）。note カバー/OGP と色を揃える。
// 水産部門は note 記事が無く note-cover-tokens.json に専用色を置けない（dead-entry）ので、技術士の濃紺を共有する（DN-1099）
const EXAM_COLOR: Record<string, string> = {
  "civil-construction-1": "var(--exam-civil-1)",
  "civil-construction-2": "var(--exam-civil-2)",
  "pe-first-stage": "var(--exam-pe)",
  "pe-construction": "var(--exam-pe-construction)",
  "pe-comprehensive-management": "var(--exam-pe)",
  "concrete-engineer": "var(--exam-concrete)",
  "concrete-chief-engineer": "var(--exam-concrete-chief)",
  "concrete-diagnostician": "var(--exam-concrete-diagnosis)",
  rccm: "var(--exam-rccm)",
  surveyor: "var(--exam-surveyor)",
  pavement: "var(--exam-pavement)",
  "pipe-work": "var(--exam-pipe-work)",
  "pe-water-supply": "var(--exam-pe-water-supply)",
  "pe-fisheries": "var(--exam-pe)",
  "it-passport": "var(--exam-it-passport)",
  "fundamental-information-engineer": "var(--exam-fundamental-information-engineer)",
  "applied-information-engineer": "var(--exam-applied-information-engineer)",
  "administrative-scrivener": "var(--exam-administrative-scrivener)",
};
const FALLBACK_COLOR = "var(--accent)";

// A の目印。技術士は本・建物・組織図・波・魚、コンクリートは立方体・複数の立方体・検査。記号だけで意味を伝えない（名前を必ず並べる）。
// 1級・2級は記号でなく級の数字（下の examMark）。未知の資格は標準の本の目印。
const EXAM_ICON: Record<string, LucideIcon> = {
  "pe-first-stage": BookOpenCheck,
  "pe-construction": Landmark,
  "pe-comprehensive-management": Network,
  "pe-water-supply": Waves,
  "pe-fisheries": Fish,
  rccm: Route,
  "concrete-engineer": Box,
  "concrete-chief-engineer": Boxes,
  "concrete-diagnostician": ScanSearch,
  "pipe-work": Wrench,
  pavement: TrafficCone,
  surveyor: DraftingCompass,
  "it-passport": Monitor,
  "fundamental-information-engineer": CodeXml,
  "applied-information-engineer": Cpu,
  "administrative-scrivener": ScrollText,
};

const examColor = (slug: string) => EXAM_COLOR[slug] ?? FALLBACK_COLOR;

// 名前の意味の切れ目（ここでだけ折り返す。keep-all と組で使う）。長い順に照合する
const BREAK_AFTER = ['コンクリート', '土木', '管工事', '舗装', '測量士・', '基本情報', '応用情報'];

/** A の表示用に名前を分ける。級（1級・2級）・本体・2 段目（技術士の部門・試験）。読み上げ名は級と本体を分けない */
function splitExamLabel(label: string): { grade: string | null; main: string[]; sub: string | null } {
  const grade = label.match(/^([12])級(.+)$/);
  const body = grade?.[2] ?? label;
  const pe = body.match(/^技術士(?:（(.+)）| (.+))$/);
  if (pe) return { grade: grade?.[1] ?? null, main: ['技術士'], sub: pe[1] ?? pe[2] ?? null };
  const head = BREAK_AFTER.find((p) => body.startsWith(p) && body.length > p.length);
  return { grade: grade?.[1] ?? null, main: head ? [head, body.slice(head.length)] : [body], sub: null };
}

function ExamMark({ slug, grade }: { slug: string; grade: string | null }) {
  if (grade) {
    return (
      <span aria-hidden="true" className="exam-mark font-bold tabular-nums">
        <span className="text-px-16 min-[680px]:text-px-20">{grade}</span><span className="ml-px mt-[3px] text-px-11 min-[680px]:text-px-13">級</span>
      </span>
    );
  }
  const Icon = EXAM_ICON[slug] ?? BookOpen;
  return <span aria-hidden="true" className="exam-mark"><Icon className="h-[18px] w-[18px] min-[680px]:h-5 min-[680px]:w-5" strokeWidth={1.8} /></span>;
}

// 資格の入口 1 件。tile は枠つきのカード（A）、list は区切り線の一覧の行（B・li は呼び出し側の ul に置く）。
export function ExamCard({ e, variant = 'tile' }: { e: ExamData; variant?: ExamCardVariant }) {
  const style = { '--key': examColor(e.slug) } as React.CSSProperties;
  const href = getCategoryHubPath(e.slug);
  if (variant === 'list') {
    return (
      <Link href={href} style={style} className="nav-row focus-ring min-[640px]:min-h-[66px]">
        <span aria-hidden="true" className="nav-row-line" />
        <span className="min-w-0 flex-1 text-px-15 font-bold leading-snug text-(--ink) [overflow-wrap:anywhere]">{e.label}</span>
        <NavChevron />
      </Link>
    );
  }
  const { grade, main, sub } = splitExamLabel(e.label);
  return (
    <Link
      href={href}
      aria-label={sub ? `${main[0]} ${sub}` : e.label}
      style={style}
      className="exam-tile nav-tile focus-ring"
    >
      <ExamMark slug={e.slug} grade={grade} />
      <span className="exam-tile-name min-w-0">
        <span className="block text-px-14 font-bold leading-snug text-(--ink) [word-break:keep-all] [overflow-wrap:anywhere] min-[680px]:text-px-16 lg:text-px-17">
          {main.map((part, i) => <span key={i}>{i > 0 && <wbr />}{part}</span>)}
        </span>
        {sub && <span className="mt-0.5 block text-px-12 font-semibold leading-snug text-(--ink-muted) [word-break:keep-all] [overflow-wrap:anywhere] min-[680px]:text-px-13">{sub}</span>}
      </span>
      <NavChevron className="exam-tile-go" />
    </Link>
  );
}

/**
 * 資格の B の一覧（外枠 1 つ・区切り線・1 列→2 列→3 列）。検索の未入力時も同じものを使う。
 * fit="container" は右の欄つきのページ（検索）用で、列数を画面幅でなく本文の列の実幅で決める。
 * ctaLabel は回遊の計測ラベル（/exam は従来どおり home-exams。検索は以前から計測していないので付けない）。
 */
export function ExamList({ exams, className = '', fit = 'page', ctaLabel }: { exams: ExamData[]; className?: string; fit?: 'page' | 'container'; ctaLabel?: string }) {
  const cols = fit === 'container' ? '@min-[600px]:grid-cols-2 @min-[900px]:grid-cols-3' : 'min-[680px]:grid-cols-2 lg:grid-cols-3';
  return (
    <div className={`nav-list ${fit === 'container' ? '@container' : ''} ${className}`}>
      <ul className={`nav-grid grid-cols-1 ${cols}`} {...(ctaLabel ? { 'data-cta': 'nav', 'data-cta-label': ctaLabel } : {})}>
        {exams.map((e) => <li key={e.slug}><ExamCard e={e} variant="list" /></li>)}
      </ul>
    </div>
  );
}

export default function ExamCards({ exams, variant = 'tile' }: ExamCardsProps) {
  return (
    <section id="exams" className={`${adGuard('exams')} scroll-mt-24 ${WIDE_CONTAINER} pb-8 pt-5 sm:pb-10 sm:pt-8`}>
      <SectionHeading href="/exam" aside={`${exams.length}資格`}>資格を選んで学ぶ</SectionHeading>
      {variant === 'list'
        ? <ExamList exams={exams} ctaLabel="home-exams" />
        : (
          <div className="grid grid-cols-2 gap-2.5 min-[680px]:gap-x-3.5 min-[680px]:gap-y-3 lg:grid-cols-3" data-cta="nav" data-cta-label="home-exams">
            {exams.map((e) => <ExamCard key={e.slug} e={e} />)}
          </div>
        )}
    </section>
  );
}
