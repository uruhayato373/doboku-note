import 'server-only';
import { cache } from 'react';
import { FEED_ADS_PAGE_MAX } from './feed-ads';

/**
 * 1 ページのインフィード広告の残り枠（サーバーの描画 1 回ごとに 1 つ・React の cache）。
 * /practice のように一覧が 14 区画あるページでも、ページ全体で FEED_ADS_PAGE_MAX 枠までにする。withFeedAds の budget に渡す。
 */
/** 1級土木のトップの比較（C4・ad-placement-trials.mjs）で、一覧を描く前に残り枠を減らす */
export function limitFeedAds(max: number): void {
  const budget = feedAdBudget();
  budget.left = Math.min(budget.left, max);
}
export const feedAdBudget = cache((): { left: number } => ({ left: FEED_ADS_PAGE_MAX }));
