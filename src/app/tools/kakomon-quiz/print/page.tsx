import type { Metadata } from "next";
import ToolPageShell from "@/components/tools/ToolPageShell";
import { SHEET_MAX } from "@/lib/quiz/sheet";
import SheetClient from "./SheetClient";
import "./print.css";

export const metadata: Metadata = {
  title: "過去問の練習用紙（A4印刷）",
  description:
    "1級土木 第一次検定と技術士第一次試験の過去問から、年度・分野・件数を選んで解答記入欄と答え合わせ用の別紙を A4 で印刷できます。問題文は載せず、各問の解説ページを示します。",
  alternates: { canonical: "/tools/kakomon-quiz/print" },
  // 条件で中身が変わる印刷用の画面なので、検索の対象にしない
  robots: { index: false, follow: true },
};

export default function QuizSheetPage() {
  return (
    <ToolPageShell
      title="過去問の練習用紙"
      lead={`年度・分野・件数（最大${SHEET_MAX}問）を選び、解答記入欄と答え合わせ用の別紙を A4 で印刷します。`}
      affiliate={false}
    >
      <SheetClient />
    </ToolPageShell>
  );
}
