import { adGuard } from '@/config/ad-guard';
import { SearchBox } from '@/components/search/SearchBox';
import { WIDE_CONTAINER } from '@/components/layout/container';

/**
 * トップの最初の画面。学び方の 2 行（図 → 過去問）と、その場で使える検索の入力欄。資格の入口は直下の ExamCards。
 * 高さは固定しない（文字を拡大しても切れない）。背景の絵は文字の後ろに絶対配置で、読めなくても地の色の上で文字が読める。
 * 暗色は地と覆い（--hero-*）だけを紺に変え、人物の側は明るいまま残す。
 */
export default function Hero() {
  return (
    <section className={`${adGuard('hero')} google-anno-skip relative w-full bg-(--hero-surface)`} aria-label="検索">
      <div className="absolute inset-0 overflow-hidden">
        <img
          src="/images/hero-home-sensei.webp"
          width={1942}
          height={809}
          alt="doboku先生と橋のイラスト"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="hero-figure absolute -right-[42px] top-1 h-[148px] w-auto max-w-none text-transparent min-[360px]:-right-[34px] min-[360px]:top-0 min-[360px]:h-[170px] min-[390px]:-right-6 sm:-right-[60px] sm:h-full md:-right-5 lg:right-0"
        />
        <div aria-hidden="true" className="hero-scrim absolute inset-0" />
      </div>
      <div className={`relative z-10 ${WIDE_CONTAINER} pb-4 pt-4 sm:pb-7 sm:pt-8`}>
        <p className="hero-ink-soft text-px-12 font-bold tracking-wide sm:text-px-15">土木・建設の資格対策</p>
        <h1 className="hero-ink mt-1.5 font-serif text-px-22 font-black leading-snug tracking-tight min-[360px]:text-px-24 sm:mt-2 sm:text-px-32 lg:text-px-44">
          <span className="block">図で理解する。</span>
          <span className="block">過去問で確かめる。</span>
        </h1>
        {/* 幅 768px 未満は 1 行の説明が人物の絵に重なるので出さない */}
        <p className="hero-ink-soft mt-2 hidden text-px-14 md:block">doboku-note は、土木・建設資格の図解と過去問解説の学習ノートです。</p>
        <SearchBox className="mt-4 sm:mt-5 sm:max-w-[560px] lg:max-w-[640px]" />
      </div>
    </section>
  );
}
