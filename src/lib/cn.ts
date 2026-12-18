import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * UI の文字サイズ段階 `text-px-N`（globals.css の `--text-px-N`。DN-1207）。
 * tailwind-merge に font-size と教えないと text-color と取り違え、同じ要素の `text-(--ink)` などを落とす。
 */
export const UI_TEXT_PX = [10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 24, 26, 28, 30, 32, 38, 40, 48, 56] as const

const twMerge = extendTailwindMerge({
  extend: { theme: { text: [{ px: UI_TEXT_PX.map(String) }] } },
})

/**
 * クラス名を結合し、Tailwind CSSの競合を解決するユーティリティ関数
 * clsx + tailwind-merge の組み合わせ
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
