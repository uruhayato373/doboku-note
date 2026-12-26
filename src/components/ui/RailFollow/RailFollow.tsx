'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import AdSlot, { MIN_HEIGHT, TALL_MIN_HEIGHT } from '@/components/ads/AdSlot';

/**
 * 右の欄の最後の追従ブロック（PC ≥993px・記事・基準書の章と節・資格トップ）。上の束と下に続く組が流れ切ったあと、
 * 画面の上端に残って「現在地の目次」と「AdSense の rail 1 枠」を見せる（2026-11-23 運営者判断）。
 * 目次は呼び出し側が渡す（記事・基準書の `TableOfContents` の compact。汎用部品から機能別の部品を import しないため）。
 *
 * - 追従は欄の最後の 1 ブロックだけ。sticky の下に要素を置くと届かなくなる（2026-07 頃の記事の右欄の事故）ので、下には何も置かない。
 *   欄内スクロールは使わない（design-system.md）。
 * - ブロックが画面の高さに収まらないときは追従させない（下側が画面の外に出て届かなくなるのを防ぐ）。
 * - 広告の形は画面の高さで決める（目次の下に 300×600 が収まれば縦長、収まらなければ 300×250）。形を決めてから描くので push は 1 回。
 * - AdSense の追従の決まり（幅 300px 以下・縦にだけ動く・本文や他の広告に重ならない・追従する広告は 1 つ・PC のみ）に合わせる。
 *   自動広告のサイドレールは管理画面で切る。切り忘れて出たときは、こちらの追従を外す。
 */
/** 追従するときの画面の上端からの距離（top-4） */
const TOP_PX = 16;
const GAP_PX = 24;
const AD_PX = MIN_HEIGHT.rail;
/** 追従させてよい画面。マウスで操作する PC の幅だけ（横向きのタブレットは幅が足りてもタッチなので外す。拡大すると幅が足りなくなって外れる） */
const FOLLOW_MEDIA = '(min-width: 993px) and (hover: hover) and (pointer: fine)';
const BODY_ADS = 'body > ins.adsbygoogle, body > .google-auto-placed';

/** 自動広告のサイドレール（画面に固定された縦長の広告）が出ているか。追従する広告は同時に 1 つまで */
function hasSideRailAd() {
  return [...document.querySelectorAll(BODY_ADS)].some((el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > width && height >= 200 && getComputedStyle(el).position === 'fixed';
  });
}

export default function RailFollow({ toc = null }: {
  /** 現在地の目次（`<TableOfContents compact />`）。無ければ広告だけ */
  readonly toc?: ReactNode;
}) {
  const tocRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ tall: boolean; sticky: boolean } | null>(null);
  const hasToc = Boolean(toc);
  useEffect(() => {
    const canFollow = window.matchMedia(FOLLOW_MEDIA);
    const measure = () => {
      const tocHeight = tocRef.current?.offsetHeight ?? 0;
      const room = window.innerHeight - TOP_PX * 2 - (tocHeight ? tocHeight + GAP_PX : 0);
      const blockHeight = blockRef.current?.offsetHeight ?? 0;
      // 形は最初の 1 回だけ決める（push 済みの枠は作り直さない）。追従するかは、配信後の実際の高さも含めて決め直す
      setLayout((prev) => {
        const tall = prev ? prev.tall : room >= TALL_MIN_HEIGHT;
        const fits = room >= (tall ? TALL_MIN_HEIGHT : AD_PX) && blockHeight <= window.innerHeight - TOP_PX * 2;
        const sticky = canFollow.matches && fits && !hasSideRailAd();
        return prev?.tall === tall && prev.sticky === sticky ? prev : { tall, sticky };
      });
    };
    measure();
    // 目次は現在地に合わせて項目が入れ替わり、広告は配信で高さが変わる
    const sizes = new ResizeObserver(measure);
    if (blockRef.current) sizes.observe(blockRef.current);
    // 自動広告のサイドレールは body の直下に後から入る
    const watchBodyAds = () => { document.querySelectorAll(BODY_ADS).forEach((el) => sizes.observe(el)); measure(); };
    const bodyAds = new MutationObserver(watchBodyAds);
    bodyAds.observe(document.body, { childList: true });
    watchBodyAds();
    window.addEventListener('resize', measure);
    canFollow.addEventListener('change', measure);
    return () => {
      sizes.disconnect();
      bodyAds.disconnect();
      window.removeEventListener('resize', measure);
      canFollow.removeEventListener('change', measure);
    };
  }, []);
  return (
    <div className="flex-1 pt-6" data-rail-follow data-rail-kind="follow">
      <div ref={blockRef} className={layout?.sticky ? 'sticky top-4' : undefined}>
        {hasToc && (
          <div ref={tocRef}>{toc}</div>
        )}
        {/* 形を決めるまでは高さだけ取る（右の欄の最後なので本文はずれない） */}
        <div className={`mx-auto max-w-[300px]${hasToc ? ' mt-6' : ''}`} style={layout ? undefined : { minHeight: AD_PX }}>
          {layout && <AdSlot slot="rail" position="rail-follow" tall={layout.tall} as="div" />}
        </div>
      </div>
    </div>
  );
}
