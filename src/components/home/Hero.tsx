import Link from "next/link";
import { Search } from "lucide-react";
import Arrow from '@/components/ui/Arrow/Arrow';
import { WIDE_CONTAINER } from '@/components/layout/container';

export default function Hero() {
  return (
    <section className="google-anno-skip relative h-[280px] w-full overflow-hidden bg-white [--accent:var(--hero-ink)] [--bg:#fff] sm:h-[320px]">
      <img
        src="/images/hero-home-sensei.webp"
        width={1942}
        height={809}
        alt="doboku先生と橋のイラスト"
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="absolute -right-10 top-[35px] h-[150px] w-auto max-w-none min-[390px]:-right-[30px] min-[390px]:h-[180px] sm:-right-[88px] sm:top-0 sm:h-full md:right-0"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-white via-white/70 to-transparent sm:via-white/10" />
      <div className={`relative z-10 ${WIDE_CONTAINER} pt-10 sm:pt-[75px]`}>
        <h1 className="hero-ink font-serif text-px-32 font-black leading-tight tracking-tight sm:text-px-44 md:text-px-56">doboku-note</h1>
        <p className="hero-ink-soft mt-3 text-px-12 sm:text-px-17">土木・建設資格の学習ノート</p>
        {/* 640〜767px は人物と重ならないようボタンを縦に積み（見出し 44px・人物を右へ 88px）、768px から横並び（2026-12-21 §4.4） */}
        <div className="mt-6 flex max-w-[215px] flex-wrap gap-2 sm:flex-col sm:items-start sm:gap-3 md:max-w-none md:flex-row" data-cta="nav" data-cta-label="home-hero">
          <a href="#exams" className="hero-ink focus-ring inline-flex min-h-11 items-center gap-2 rounded-card-content bg-warn px-4 py-3 text-px-12 font-bold shadow-card-content transition-[filter] hover:brightness-105 sm:px-5 sm:text-px-14">
            資格を選んで学ぶ
            <Arrow />
          </a>
          <Link href="/search" className="hero-ink focus-ring inline-flex min-h-11 items-center gap-2 rounded-card-content border border-brand/30 bg-white px-4 py-3 text-px-12 font-bold transition-[filter] hover:brightness-95 dark:border-brand/30 sm:px-5 sm:text-px-14">
            <Search className="h-4 w-4" aria-hidden="true" />
            用語・過去問を検索
          </Link>
        </div>
      </div>
    </section>
  );
}
