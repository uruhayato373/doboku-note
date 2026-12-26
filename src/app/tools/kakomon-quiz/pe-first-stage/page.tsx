import PageShell from "@/components/layout/PageShell";
import PageHeader from "@/components/layout/PageHeader";
import type { Metadata } from "next";
import KakomonQuizClient, { type KakomonQuizConfig } from "../KakomonQuizClient";
import QuizNoteProducts from "../QuizNoteProducts";
import { quizExam } from "@/lib/quiz/exams";
import "katex/dist/katex.min.css";
import { NOTE_MAGAZINES, type MagazineId } from "@/lib/note-magazines";
import { DEFAULT_OG_IMAGE } from "@/lib/metadata";
import { SITE_ORIGIN } from "@/config/site-identity.mjs";
import { withNoteUtm } from "@/lib/note-utm";
import AffiliateSlot from "@/components/ui/AffiliateSlot/AffiliateSlot";
import ToolStructuredData from "@/components/seo/ToolStructuredData";
import SeeAlso from "@/components/ui/SeeAlso/SeeAlso";
import { isAfterExamDay } from "@/lib/exam-dates";
import { toolByHref } from "@/lib/tools";
import {
  quizExplanationScope,
  quizQuestionCount,
  quizScoredCount,
  quizSubjectList,
  quizUnscoredCount,
  quizYearList,
  quizYearRange,
} from '@/lib/quiz-summary';
import { READING_CONTAINER } from '@/components/layout/container';

const tool = toolByHref("/tools/kakomon-quiz/pe-first-stage");

// 演習の下に出す note 商品カード（QuizNoteProducts）。
// 直前パックは試験日（config/exam-calendar.json）の翌日から外す。ビルド時の日付で決まる。
const NOTE_PRODUCTS: readonly { id: MagazineId; lead: string }[] = [
  { id: "pe1-takuitsu-pdf", lead: "紙に書き込んで間違いを反復する 3 科目 7 年分" },
  ...(isAfterExamDay("pe-first-stage", "exam")
    ? []
    : [{ id: "pe1-chokuzen-pack" as MagazineId, lead: "過去問 PDF と暗記ノートをまとめた直前パック" }]),
];

export const metadata: Metadata = {
  title: `技術士第一次試験 過去問 無料演習｜基礎・適性・建設・上下水道 全${quizQuestionCount('pe-first-stage')}問`,
  description:
    `技術士第一次試験の基礎・適性・専門（建設・上下水道部門）を無料演習。${quizYearRange('pe-first-stage')}と令和元年度再試験の全${quizQuestionCount('pe-first-stage')}問。${quizExplanationScope('pe-first-stage')}。`,
  alternates: { canonical: "/tools/kakomon-quiz/pe-first-stage" },
  openGraph: {
    type: "website",
    title: `技術士第一次試験 過去問 無料演習｜全${quizQuestionCount('pe-first-stage')}問`,
    description: `${quizYearRange('pe-first-stage')}と令和元年度再試験の基礎・適性・専門（建設部門・上下水道部門）全${quizQuestionCount('pe-first-stage')}問を、即採点・${quizExplanationScope('pe-first-stage')}で無料演習。`,
    url: `${SITE_ORIGIN}/tools/kakomon-quiz/pe-first-stage`,
    siteName: "doboku-note",
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: tool.title }],
  },
  twitter: {
    card: "summary_large_image",
    title: `技術士第一次試験 過去問 無料演習｜全${quizQuestionCount('pe-first-stage')}問`,
    description: `基礎・適性・専門（建設部門・上下水道部門）の${quizYearRange('pe-first-stage')}と令和元年度再試験を、図・数式・${quizExplanationScope('pe-first-stage')}で無料演習。`,
    images: [DEFAULT_OG_IMAGE],
  },
};

const QUIZ_CONFIG: KakomonQuizConfig = {
  exam: "pe-first-stage",
  dataUrl: "/quiz/pe-first-stage.json",
  intro:
    `技術士第一次試験の基礎科目・適性科目・専門科目（建設部門・上下水道部門）を、1問ずつ即採点＋${quizExplanationScope('pe-first-stage')}で演習できます。${quizYearRange('pe-first-stage')}と令和元年度再試験の全${quizQuestionCount('pe-first-stage')}問（${quizScoredCount('pe-first-stage')}問を採点、${quizUnscoredCount('pe-first-stage')}問は採点対象外）を無料で収録しています。年度別とランダムは、選んだ部門の専門科目と基礎・適性科目から出題します。`,
  sourceNote:
    "出典: 公益社団法人 日本技術士会「技術士第一次試験 過去問題」。図・数式を含めて原典と照合済みです。平成23年度 適性科目Ⅱ-4は公式に2肢（1又は5）を正答扱い、平成30年度と令和元年度再試験の適性科目Ⅱ-14は公式に全員正解、令和7年度 専門科目（建設部門）Ⅲ-13は公式に正答の選択肢なし（選択者全員に得点）のため、演習では採点対象外としています。",
  yearTitleSuffix: "・全3科目",
  showSubjects: true,
  specialties: quizExam("pe-first-stage").specialties,
  // 読み込み前の件数は、最初に選んでいる建設部門の範囲
  placeholderYears: quizYearList('pe-first-stage', ['water-supply']),
  placeholderSubjects: quizSubjectList('pe-first-stage'),
  noteCta: {
    id: "pe1-takuitsu-pdf",
    href: withNoteUtm("https://note.com/dobokunote/n/n466132e6fd74", "quiz", { campaign: "pe-first-stage-kakomon" }),
    title: "A4で印刷して書き込む｜全560問PDF（note）",
    description: "3科目7年分を一冊に集約。間違いへ直接メモして紙で反復したい方向け",
  },
  resultCoverage: {
    pageMatch: NOTE_MAGAZINES["pe1-takuitsu-pdf"].pageMatch!,
    reviewCta: {
      id: "pe1-anki-note",
      href: withNoteUtm(NOTE_MAGAZINES["pe1-anki-note"].noteUrl!, "quiz", { campaign: "pe-first-stage-kakomon" }),
      title: "直前暗記ノート 一問一答156問（note）",
      description: "基礎・適性・専門（建設部門）の要点を年度をまたいで整理",
    },
  },
  detailCta: {
    href: "/exam/pe-first-stage/primary/r08-basic",
    title: "令和8年度 基礎科目の詳しい解説",
    description: "計算過程・図・試験で押さえる要点まで元記事で確認",
  },
};

export default function PeFirstStageQuizPage() {
  return (
    <PageShell variant="default">
      <PageHeader
        variant="band"
        width="760"
        breadcrumb={[
          { label: "Home", href: "/" },
          { label: "技術士第一次試験", href: "/exam/pe-first-stage" },
          { label: "無料演習" },
        ]}
        label="登録不要・無料"
        title="技術士第一次試験 過去問演習"
        lead={
          <>
            <strong className="text-(--ink)">基礎・適性・専門（建設部門・上下水道部門）</strong>の{quizYearRange('pe-first-stage')}と令和元年度再試験・全{quizQuestionCount('pe-first-stage')}問を、年度別・科目別・ランダム・間違い復習で解けます。図と数式もそのまま表示します。
          </>
        }
      />
      <ToolStructuredData
        path="/tools/kakomon-quiz/pe-first-stage"
        name={tool.title}
        description={`技術士第一次試験の基礎科目・適性科目・専門科目（建設部門・上下水道部門）の過去問 ${quizYearRange('pe-first-stage')}と令和元年度再試験 全${quizQuestionCount('pe-first-stage')}問を、即採点と${quizExplanationScope('pe-first-stage')}で無料演習できる。`}
        about="技術士第一次試験"
      />
      <KakomonQuizClient config={QUIZ_CONFIG} />
      <div className={`${READING_CONTAINER} pb-6`}>
        <SeeAlso
          href="/exam/pe-first-stage/guide/r08-answers"
          title="令和8年度 解答速報｜公式正答の確認先と自己採点の進め方"
          reason="試験後は公式の正答で基礎・適性・専門を自己採点して、合格発表までの動き方を確認できます。"
          ctaLabel="quiz-pe-first-stage-r08-answers"
        />
      </div>
      <QuizNoteProducts products={NOTE_PRODUCTS} placement="tools-kakomon-quiz-pe-first-stage"
        notice="次の教材の専門科目は建設部門向けです。上下水道部門の専門科目は含みません。" />
      {/* 転職の案内（ページ末に 1 枠。案件は配置ルール） */}
      <AffiliateSlot page={{ pageKind: "tool" }} slot="tool-end" className={`${READING_CONTAINER} pb-10`} />
    </PageShell>
  );
}
