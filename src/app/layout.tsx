import type { Metadata } from "next";
// 2026-04-29 #84 LCP 改善: Inter / Noto_Sans_JP を削除。
// 既に 2026-04-26 で Source_Serif_4 / Noto_Serif_JP / JetBrains_Mono を削除済み（~7350ms 削減実績）。
// 本文・見出し用の Inter / Noto_Sans_JP も system font fallback（Hiragino Kaku Gothic ProN /
// Yu Gothic UI / Meiryo 等、tailwind.config.js の font-sans 定義）で代替する。
// 全 next/font 削除で render-blocking @font-face CSS を完全除去し、
// PSI Performance ≥ 70 達成を狙う。
import "../styles/globals.css";
import { Suspense } from "react";
import BackToTopButton from "@/components/ui/BackToTopButton";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import AdSenseScript from "@/components/ads/AdSenseScript";
import { ADSENSE_CLIENT } from "@/config/adsense";
import DevPreviewFocus from "@/components/DevPreviewFocus";
import AnalyticsProvider from "@/components/providers/AnalyticsProvider";
import WebVitals from "@/components/WebVitals";
import { getCommonSeoData } from "@/lib/metadata";
import StructuredData from "@/components/seo/StructuredData";

import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { NOTE_BODY_VARIANT_SCRIPT } from "@/lib/note-body-experiment.mjs";
import { PROGRAM_SPLIT_SCRIPT } from "@/lib/program-split-experiment.mjs";
import { SUBJECT_LEAD_ENABLED, subjectLeadScript } from "@/lib/subject-lead-experiment.mjs";

// AdSense の所有権確認はメタタグで行う。広告用スクリプトは AdSenseScript（2026-11-16 承認後）。
export const metadata: Metadata = {
  ...getCommonSeoData(),
  other: { "google-adsense-account": ADSENSE_CLIENT },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        {/* Flash-prevention: set dark class before React mounts to avoid FOUC */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var s;try{s=localStorage.getItem('doboku-note-theme')}catch(e){}if(s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}})()`,
          }}
        />
        {/* EXP-081: 本文中の note 案内の案（新カード／文字）を描画前に決める。選ばれなかった案は globals.css が隠す */}
        <script dangerouslySetInnerHTML={{ __html: NOTE_BODY_VARIANT_SCRIPT }} />
        {/* EXP-055: 配置ルールの出し分け（転職広告の案件）の側を描画前に決める。選ばれなかった方の枠は globals.css が隠す */}
        <script dangerouslySetInnerHTML={{ __html: PROGRAM_SPLIT_SCRIPT }} />
        {SUBJECT_LEAD_ENABLED && <script dangerouslySetInnerHTML={{ __html: subjectLeadScript() }} />}
        <StructuredData type="website" />
        <StructuredData type="organization" />
      </head>
      <body className="font-sans">
        <GoogleAnalytics />
        <AdSenseScript />
        <WebVitals />
        <Suspense fallback={null}>
          <AnalyticsProvider />
        </Suspense>
        <ThemeProvider>
          <div className="min-h-screen bg-(--bg) transition-colors duration-300">
            {children}
            <BackToTopButton />
          </div>
          {process.env.NODE_ENV === "development" && <DevPreviewFocus />}
        </ThemeProvider>
      </body>
    </html>
  );
}
