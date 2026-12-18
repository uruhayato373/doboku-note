"use client";

import { isPreviewHost } from "./preview-host.mjs";

// NEXT_PUBLIC_GA_ID: Google Analytics トラッキングID（GA4の測定ID）
// 例: G-XXXXXXXXXX
// 未設定の場合はGoogle Analyticsが無効化される
const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

type GtagConfig = {
  [key: string]: string | number | boolean | undefined;
};

// window.gtagの型定義
declare global {
  interface Window {
    gtag: (
      command: "config" | "event",
      targetId: string,
      config?: GtagConfig
    ) => void;
  }
}

// イベントを送信
export const event = ({
  action,
  category,
  label,
  value,
  params,
}: {
  action: string;
  category: string;
  label: string;
  value?: number;
  /** イベント固有の追加パラメータ。個人情報は渡さないこと。 */
  params?: GtagConfig;
}) => {
  // NODE_ENV: 本番環境でのみイベントを送信
  // 開発環境ではGoogle Analyticsイベントを無効化
  if (!GA_ID || process.env.NODE_ENV !== "production") return;

  const eventParams: GtagConfig = {
    event_category: category,
    event_label: label,
    ...params,
  };

  if (value !== undefined) {
    eventParams.value = value;
  }

  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  if (isPreviewHost(window.location.hostname)) return; // 手元・プレビューの閲覧を実ユーザーに混ぜない
  window.gtag("event", action, eventParams);
};
