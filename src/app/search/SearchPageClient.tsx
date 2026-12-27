"use client";

import type { CardImage } from "@/lib/site-thumbnail";

import { useEffect, type ReactNode } from "react";
import TwoColumnShell from "@/components/layout/TwoColumnShell";
import { SearchRailAdContext } from "@/components/search/SearchRailAd";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useSearch } from "@/hooks/useSearch";
import { SearchBox } from "@/components/search/SearchBox";
import { SearchResults } from "@/components/search/SearchResults";
import { SearchFilters } from "@/components/search/SearchFilters";
import { SearchPagination } from "@/components/search/SearchPagination";
import { SearchZeroState, type PopularLink } from "@/components/search/SearchZeroState";
import { getCategoryLabel, getVisibleCategories, type CategoryDef } from "@/lib/categories";
import { type ExamData } from "@/lib/home-exam-cards";

interface SearchPageClientProps {
  images: Record<string, CardImage>;
  examCards: ExamData[];
  otherCategories: CategoryDef[];
  popular: PopularLink[];
  /** ページの見出し（本文の列の先頭に置く） */
  header: ReactNode;
  /** 右の欄（PC ≥993px）。サーバーで RailStack を組んで渡す */
  aside: ReactNode;
}

export default function SearchPageClient({ images, examCards, otherCategories, popular, header, aside }: SearchPageClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = searchParams.get("q")?.trim() ?? "";
  const requestedCategory = searchParams.get("category") ?? "";
  const category = getVisibleCategories().some(c => c.slug === requestedCategory) ? requestedCategory : "";
  const requestedPage = Number(searchParams.get("page") ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const {
    query,
    setQuery,
    results,
    isLoading,
    error,
  } = useSearch({ q, category, page });

  // 存在しないページ番号で空結果に迷い込まないよう、取得後に最終ページへ戻す。
  useEffect(() => {
    if (!isLoading && results.query === q && results.page === page && results.totalPages > 0 && page > results.totalPages) {
      const params = new URLSearchParams(searchParams.toString());
      if (results.totalPages === 1) params.delete("page");
      else params.set("page", String(results.totalPages));
      router.replace(`${pathname}?${params}`, { scroll: false });
    }
  }, [isLoading, results, q, page, searchParams, router, pathname]);

  const navigate = (next: { q: string; category: string; page: number }) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries({ q: next.q.trim(), category: next.category, page: next.page > 1 ? String(next.page) : "" })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const suffix = params.toString();
    router.push(`${pathname}${suffix ? `?${suffix}` : ""}`, { scroll: false });
  };
  const handleSearch = (searchQuery: string) => navigate({ q: searchQuery, category, page: 1 });
  const handleCategoryChange = (newCategory: string) => {
    navigate({ q, category: newCategory, page: 1 });
  };

  const announcement = isLoading || results.query !== q
    ? (error ? "" : "検索しています")
    : results.total > 0 ? `${results.total}件の記事が見つかりました` : "一致する記事はありません";

  // 右の欄の広告は、検索語があり結果が 1 件以上のときだけ（SearchRailAd）
  const showRailAd = !!q && !isLoading && results.query === q && results.total > 0;

  return (
    <SearchRailAdContext.Provider value={showRailAd}>
    <TwoColumnShell as="div" stretchAside aside={aside}>
      {header}
      {/* 検索ボックス */}
      <div className="mb-4">
        <SearchBox
          value={query}
          onChange={setQuery}
          onSearch={handleSearch}
        />
      </div>

      {/* フィルター（インライン） */}
      <div className="mb-8">
        <SearchFilters
          category={category}
          onCategoryChange={handleCategoryChange}
          hasQuery={!!q}
          onReset={() => { setQuery(""); navigate({ q: "", category: "", page: 1 }); }}
        />
      </div>

      {/* 検索結果 */}
      {q ? (
        /* Pagefind の遅延ロード中はスピナー → 結果でレイアウトが伸びる（PSI 実測 CLS 0.58）ため、
           結果領域の高さを先に確保して下のフッターが跳ねないようにする。 */
        <div className="min-h-[60vh]">
          {/* 結果の件数・失敗は、表示が入れ替わっても読み上げが続くよう、常に置いた 1 か所で伝える */}
          <p className="sr-only" role="status">{announcement}</p>
          <SearchResults images={images}
            results={results}
            isLoading={isLoading}
            error={error}
            query={q}
            categoryLabel={category ? getCategoryLabel(category) : ""}
            onClearCategory={() => navigate({ q, category: "", page: 1 })}
          />

          {/* ページネーション */}
          {results.totalPages > 1 && (
            <SearchPagination
              currentPage={results.page}
              totalPages={results.totalPages}
              onPageChange={(nextPage) => navigate({ q, category, page: nextPage })}
            />
          )}

          {/* どの資格にも無いときは、資格・分野の入口へ戻れるようにする */}
          {!isLoading && !error && results.query === q && results.totalAll === 0 && (
            <SearchZeroState examCards={examCards} otherCategories={otherCategories} popular={popular} />
          )}
        </div>
      ) : (
        <SearchZeroState examCards={examCards} otherCategories={otherCategories} popular={popular} />
      )}
    </TwoColumnShell>
    </SearchRailAdContext.Provider>
  );
}

/**
 * useSearchParams の解決待ち（Suspense fallback）でも、検索語なしの初期表示と同じ形を先に描く。
 * 旧 fallback は「Loading…」1 行で、解決後に資格カード・人気記事のゼロステートへ置き換わって
 * ページ全体が押し下げられていた（PSI desktop CLS 0.730 を毎日再現）。
 */
export function SearchPageFallback({ examCards, otherCategories, popular, header, aside }: Omit<SearchPageClientProps, "images">) {
  const noop = () => {};
  return (
    <TwoColumnShell as="div" stretchAside aside={aside}>
      {header}
      <div className="mb-4">
        <SearchBox />
      </div>
      <noscript>
        <p className="mb-6 text-sm text-(--ink-body)">
          検索結果の表示には JavaScript が必要です。JavaScript を使えない環境では、下の資格・分野の一覧から記事を探せます。
        </p>
      </noscript>
      <div className="mb-8">
        <SearchFilters category="" onCategoryChange={noop} hasQuery={false} onReset={noop} />
      </div>
      <SearchZeroState examCards={examCards} otherCategories={otherCategories} popular={popular} />
    </TwoColumnShell>
  );
}
