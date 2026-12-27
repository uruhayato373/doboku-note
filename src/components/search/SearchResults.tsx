"use client";

import ArticleThumbRow from "@/components/ui/ArticleThumbRow/ArticleThumbRow";
import { getCategoryLabel } from "@/lib/categories";
import { docKindLabelFromPath } from "@/lib/doc-kind";
import { type SearchResult } from "@/lib/search/search-client";
import type { CardImage } from "@/lib/site-thumbnail";
import Button from "@/components/ui/Button/Button";
import Pill from "@/components/ui/Pill/Pill";
import AdSlot from "@/components/ads/AdSlot";
import { withFeedAds } from "@/lib/feed-ads";

interface SearchResultsProps {
  images?: Record<string, CardImage>;
  results: SearchResult;
  isLoading: boolean;
  error?: boolean;
  query: string;
  /** 絞り込んでいる資格の名前（絞り込みなしは空） */
  categoryLabel?: string;
  /** 検索語を保ったまま、資格の絞り込みを外す */
  onClearCategory?: () => void;
}

export function SearchResults({
  images = {},
  results,
  isLoading,
  error,
  query,
  categoryLabel = "",
  onClearCategory,
}: SearchResultsProps) {
  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-12">
        <div aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-b-2 border-(--accent) motion-reduce:animate-none"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <p role="alert" className="text-(--color-danger) mb-4">
          検索データを読み込めませんでした。通信の状態を確かめて、もう一度お試しください。
        </p>
        <Button onClick={() => window.location.reload()}>
          再試行
        </Button>
      </div>
    );
  }

  if (!query.trim()) {
    return (
      <div className="text-center py-12">
        <p className="text-(--ink-muted)">
          キーワードを入力して検索してください
        </p>
      </div>
    );
  }

  if (results.posts.length === 0) {
    const elsewhere = categoryLabel ? results.totalAll : 0;
    return (
      <div className="py-12 text-center">
        <p className="mb-2 text-(--ink-body)">
          {categoryLabel ? `「${categoryLabel}」の中に、` : ""}「{query}」に一致する記事が見つかりませんでした
        </p>
        {elsewhere > 0 ? (
          // 押した回数は AnalyticsProvider が internal_nav_click で送る（検索語は送らない）
          <Button className="mt-3" onClick={onClearCategory} data-cta="nav" data-cta-label="search-clear-category">
            絞り込みを外して {elsewhere}件を見る
          </Button>
        ) : (
          <p className="text-sm text-(--ink-muted)">
            語を短くする・別の言い方にするか、下の資格・分野から探してください
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="mb-4">
        <p className="text-sm text-(--ink-muted)">
          「{query}」の検索結果: {results.total}件
        </p>
      </div>

      <div className="grid gap-4" data-cta="nav" data-cta-label="search-results">
        {withFeedAds(results.posts, { key: 'search', first: 5, max: 1 }).map((e) => {
          if (e.kind === 'ad') return <AdSlot as="div" key={e.key} slot="inFeedThumb" className="card-surface-section p-4 sm:p-6" />;
          const post = e.item;
          return (
          <ArticleThumbRow
            key={post.id}
            variant="feed"
            framed
            href={post.path}
            title={post.title}
            image={images[post.path.replace(/\/$/, "")] ?? (post.tile && { src: "", band: null, tile: post.tile })}
            eyebrow={`${getCategoryLabel(post.category)} · ${docKindLabelFromPath(post.path, post.category)}`}
            caption={post.excerpt && <span className="[&_mark]:rounded-card-inline [&_mark]:bg-yellow-200 [&_mark]:px-0.5 dark:[&_mark]:bg-yellow-800/60 dark:[&_mark]:text-warn" dangerouslySetInnerHTML={{ __html: post.excerpt }} />}
            meta={post.tags && post.tags.length > 0 && (
              <span className="mt-1 flex flex-wrap gap-2">
                {post.tags.slice(0, 4).map((tag) => (
                  <Pill key={tag} variant="tag">#{tag}</Pill>
                ))}
              </span>
            )}
          />
          );
        })}
      </div>
    </div>
  );
}
