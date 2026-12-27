import { adGuard } from '@/config/ad-guard';
import Link from 'next/link';
import NavChevron from '@/components/ui/NavChevron/NavChevron';
import { Fragment } from 'react';
import { getCategoryJumps } from '@/lib/category-jumps';
import { phraseSegments } from '@/lib/phrase-break';
import { studyGoals } from '@/lib/study-goals';

/** 語の切れ目でだけ折り返す（[word-break:keep-all] と組で使う） */
const phrases = (text: string) => phraseSegments(text).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);

/**
 * 資格トップの「学習を始める」。今の目的（初めて受ける・問題を解く・記述対策・直前の復習）から選ぶ入口を先に置き、
 * 下にページの節（受験ガイド・テキスト・キャリアなど）へのリンクを並べる。目的の無い領域は節のリンクだけ。
 * 目的ごとの行き先は src/config/study-goals.json（資格に無い段階は出さない）。
 */
export default function CategoryJumpNav({ category }: { category: string }) {
  const goals = studyGoals(category);
  const taken = new Set(goals.map((g) => g.href));
  // 節が 1 つだけなら、すぐ下がその節なのでリンクを出さない（目的の入口がある資格だけ）
  const rest = getCategoryJumps(category).filter((j) => !taken.has(j.href));
  const jumps = goals.length > 0 && rest.length === 1 ? [] : rest;
  if (goals.length === 0 && jumps.length === 0) return null;

  return (
    <nav
      aria-label="この資格の学習メニュー"
      data-cta="nav"
      data-cta-label="category-jump-nav"
      className={`${adGuard('goals')} google-anno-skip py-4`}
    >
      <div className="mb-3 text-px-17 font-bold tracking-[0.02em] text-(--ink)">学習を始める</div>
      {goals.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:gap-3">
          {goals.map((goal) => (
            <li key={goal.key} className="min-w-0 last:odd:col-span-2">
              {/* 2 列の狭い枠（320px で約 135px）でも語の途中で折らないよう、矢印は右上に置いて名前に幅を譲る */}
              <Link
                href={goal.href}
                data-cta-placement={goal.stage}
                className="nav-tile nav-chevron-host focus-ring h-full min-h-14 flex-col items-start justify-center gap-0.5 px-3 py-2.5 pr-7 [word-break:keep-all]"
              >
                <span className="text-px-14 font-bold leading-snug text-(--ink) sm:text-px-15">{phrases(goal.label)}</span>
                <span className="text-xs leading-snug text-(--ink-body) [overflow-wrap:anywhere]">{phrases(goal.note)}</span>
                <NavChevron className="absolute right-2 top-3 h-4 w-4" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {jumps.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4" aria-label="このページの節">
          {jumps.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="focus-ring inline-flex min-h-11 items-center text-sm font-bold text-(--accent) underline-offset-4 hover:underline">{item.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
