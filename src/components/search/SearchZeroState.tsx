import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import RankMarker from '@/components/ui/RankMarker/RankMarker';
// バレル @/components/home を通すと LatestArticles 等まで client バンドルへ入る。実体を直接 import する。
import { ExamList } from "@/components/home/ExamCards";
import type { ExamData } from "@/lib/home-exam-cards";
import { type CategoryDef } from "@/lib/categories";
import { getCategoryHubPath } from '@/lib/categories';

/**
 * よく読まれている記事の 1 行。href は server（src/app/search/page.tsx）で解決して渡す。
 * ここで @/lib/content-routes の getPublicDocPath を呼ぶと doc-meta-index.json（約 930KB）が
 * /search の client チャンクに同梱される（2026-10-11 実測 1.66MB・DN-0684）。
 */
export interface PopularLink {
  rank: number;
  href: string;
  title: string;
  exam: string;
}

interface SearchZeroStateProps {
  examCards: ExamData[];
  otherCategories: CategoryDef[];
  popular: PopularLink[];
}

/**
 * 検索クエリ未入力時のゼロステート。空のプレースホルダ文だけで終わらせず、
 * 「試験から探す」(全資格カテゴリ) と「よく読まれている記事」(GA4 上位) の 2 導線を提示して
 * 検索語を思いつかないユーザーを回遊させる。popular はデータ無しなら graceful 非表示。
 *
 * 「試験から探す」はトップページと同じ資格の名前・順・行き先を、一覧の B（ExamList）で出す（2026-12-21。トップは A のタイル）。
 * 資格に紐づかないカテゴリ（civil-practice 等）は home-exam-cards.json にエントリが無いため
 * 資格カードには出せず、従来どおりシンプルなテキストカードで別枠に残す。
 */
export function SearchZeroState({ examCards, otherCategories, popular }: SearchZeroStateProps) {
  return (
    <div className="space-y-10">
      <section>
        <h2 className="font-serif text-lg font-bold text-(--ink) mb-1">試験から探す</h2>
        <p className="text-sm text-(--ink-muted) mb-4">資格ごとのまとめページへ</p>
        <ExamList exams={examCards} fit="container" />
      </section>

      {otherCategories.length > 0 && (
        <section>
          <h2 className="font-serif text-lg font-bold text-(--ink) mb-1">その他のカテゴリ</h2>
          <LinkRowList framed className="mt-3">
            {otherCategories.map((cat) => (
              <LinkRow key={cat.slug} href={getCategoryHubPath(cat.slug)} title={cat.label} description={cat.subtitle} tone="ink" />
            ))}
          </LinkRowList>
        </section>
      )}

      {/* PC（≥993px）は右の欄に同じ一覧があるので本文では隠す（src/app/search/page.tsx） */}
      {popular.length > 0 && (
        <section className="zenn-desktop:hidden">
          <h2 className="font-serif text-lg font-bold text-(--ink) mb-1">よく読まれている記事</h2>
          <p className="text-sm text-(--ink-muted) mb-4">アクセスの多い記事から</p>
          <LinkRowList as="ol" framed>
            {popular.map((item) => (
              <LinkRow key={item.href} href={item.href} title={item.title} description={item.exam} marker={<RankMarker rank={item.rank} />} serif tone="ink" />
            ))}
          </LinkRowList>
        </section>
      )}
    </div>
  );
}
