import ToolPageShell from "@/components/tools/ToolPageShell";
import Link from "next/link";
import type { Metadata } from "next";
import { CAREER_HUB_ENTRIES, CAREER_HUB_SLUG } from "@/config/career-pathways";
import CareerCheckClient from "./CareerCheckClient";
import TreatmentCompare from "./TreatmentCompare";
import { getPublicDocPath } from '@/lib/content-routes';
import { DEFAULT_OG_IMAGE } from '@/lib/metadata';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';

/** ビルド時刻（SSG）。診断ツールの転職案件は配置ルールの期間をこの時刻で判定する */
const BUILT_AT = Date.now();

export const metadata: Metadata = {
  title: "土木施工管理キャリア整理ツール｜資格・工種・工事規模・立場を棚卸しする",
  description:
    "土木施工管理の経験を、資格・工種・工事規模・立場の4つで棚卸しできる無料ツール。転職の可否や年収は判定せず、整理すべき論点・次に読むページ・面談で確認する質問・工事経歴の書き出し項目を返します。選択式のみで、氏名や連絡先の入力欄はありません。",
  alternates: { canonical: "/tools/career-check" },
  openGraph: {
    type: "website",
    title: "土木施工管理キャリア整理ツール｜経験の棚卸し",
    description:
      "資格・工種・工事規模・立場で経験を棚卸し。転職可否や年収は判定せず、論点と確認事項を整理します。登録不要・入力は保存されません。",
    url: `${SITE_ORIGIN}/tools/career-check`,
    siteName: "doboku-note",
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: "土木施工管理キャリア整理ツール — doboku-note",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "土木施工管理キャリア整理ツール｜経験の棚卸し",
    description: "資格・工種・工事規模・立場で経験を棚卸し。転職可否や年収は判定しません。",
    images: [DEFAULT_OG_IMAGE],
  },
};

export default function CareerCheckPage() {
  return (
    <ToolPageShell
      title="土木施工管理キャリア整理ツール"
      lead={
        <>
          施工管理の経験を<strong className="text-(--ink)">資格・工種・工事規模・立場</strong>
          の4つで棚卸しし、いま整理すべき論点と、面談・求人票で確認することを一覧にします。
          <strong className="text-(--ink)">転職の可否や想定年収は判定しません</strong>
          。すべて選択式で、入力は保存も送信もされません。
        </>
      }
      affiliate={false}
    >
      <CareerCheckClient builtAt={BUILT_AT} />
      <TreatmentCompare />

      <section aria-labelledby="career-check-scope" className="mx-auto mt-8 w-full max-w-[760px] px-4 text-px-14 text-(--ink-body) sm:px-0 print:hidden">
        <h2 id="career-check-scope" className="text-lg font-bold text-(--ink)">このツールが合わない人</h2>
        <p className="mt-2">土木施工管理の経験を整理するためのツールです。施工管理の経験がない人、建設以外の仕事を探す人には、次の公的な案内が向いています。</p>
        <ul className="mt-2">
          {[
            ['https://www.hellowork.mhlw.go.jp/', 'ハローワークインターネットサービス（求人と窓口の案内）'],
            ['https://shigoto.mhlw.go.jp/User/', 'job tag（厚生労働省の職業情報提供サイト）'],
          ].map(([href, label]) => <li key={href}>
            <a className="focus-ring flex min-h-11 items-center text-(--accent) underline" href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
          </li>)}
        </ul>
      </section>

      {/*
        JavaScript が無効でも、hub と 5 本の柱へ到達できるようにする素のリンク。
        ツール本体はクライアント側で動くため、これが無いとページが行き止まりになる。
      */}
      <noscript>
        <div className="mx-auto mt-8 w-full max-w-[760px] px-4 sm:px-0">
          <p className="text-px-15 text-(--ink-body)">
            このツールは JavaScript が有効な環境で動きます。無効の場合は、次のページから同じ内容を確認できます。
          </p>
          <ul className="mt-3 space-y-2">
            <li>
              <Link href={getPublicDocPath(CAREER_HUB_SLUG)} className="text-brand underline">
                施工管理の転職（悩み別の入口）
              </Link>
            </li>
            {CAREER_HUB_ENTRIES.map((e) => (
              <li key={`${e.need}-${e.href}`}>
                <Link href={e.href} className="text-brand underline">
                  {e.label}
                </Link>
                <span className="text-(--ink-muted)">（{e.state}）</span>
              </li>
            ))}
          </ul>
        </div>
      </noscript>
    </ToolPageShell>
  );
}
