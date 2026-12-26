'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ADSENSE_CLIENT, ADSENSE_LAYOUT_KEYS, ADSENSE_UNIT_NAMES, adUnitOf, type AdRailPosition, type AdSenseSlot } from '@/config/adsense';
import { isPreviewHost } from '@/lib/preview-host.mjs';

/**
 * AdSense の手動の枠。上に「広告」の文字は付けない（ほかの導線と同じく、表記は広告の中の AdChoices に任せる）。高さを先に取ってレイアウトのずれ（CLS）を防ぎ、配信が無い枠（data-ad-status="unfilled"）は globals.css が畳む。
 * 枠の push はページごとに 1 回（クライアント遷移でパスが変わったら ins を作り直す＝key）。
 * 見えていない枠（スマホで隠れる右の欄）は、幅が付くまで push を待つ（幅 0 で要求すると AdSense がエラーを出す）。
 * 手元・プレビュー（localhost・pages.dev）では広告を要求せず、破線の枠にユニット名を出して置き場を見せる（撮影の目視でも位置がわかる）。
 */
export default function AdSlot({ slot, className = '', as = 'aside', tall = false, position }: {
  slot: AdSenseSlot; className?: string; as?: 'aside' | 'li' | 'div';
  /** 縦長（300×600 など）で出す。右の欄の最後の追従ブロック（RailFollow）が画面の高さで決めて使う（同じユニットに data-ad-format="vertical" を付ける） */
  tall?: boolean;
  /** 右の欄の中の位置。位置別のユニットがあればそれを使う（src/config/adsense.ts） */
  position?: AdRailPosition | undefined;
}) {
  const pathname = usePathname();
  return <AdUnit key={pathname} slot={slot} className={className} as={as} tall={tall} position={position} />;
}

/** 枠の高さの下限（配信で変わる形式は下限だけ取って CLS を抑える） */
export const MIN_HEIGHT: Record<AdSenseSlot, number> = { endMultiplex: 320, rail: 250, inArticle: 280, inFeedThumb: 120, inFeedText: 90 };
export const TALL_MIN_HEIGHT = 600;

/** 枠が画面に入ってから広告の要求（ins の中の iframe）が出るまでの待ち */
const REQUEST_WAIT_MS = 8000;

/**
 * 画面に入っても AdSense が要求を出さなかった枠を畳む（DN-1228）。要求の出ない枠は ins の高さだけ取って data-ad-status を付けないので、
 * globals.css の unfilled の規則では畳めず空白が残る。AdSense は枠が画面に近づいてから要求を出す（遅延読み込み）ので、
 * 待ちは枠が画面に入ってから数える（push から数えると、まだ読み進めていない下の枠を要求の前に畳む・2026-11-17 の本番で記事末の枠が消えた）。
 * 画面に入っている間に畳むと本文がずれる（CLS）ので、画面の外へ出たときに畳む。
 */
function collapseIfNeverRequested(el: HTMLElement) {
  let timer: number | undefined;
  let expired = false;
  const requested = () => {
    const ins = el.querySelector('ins.adsbygoogle');
    return !ins || Boolean(ins.querySelector('iframe') || ins.getAttribute('data-ad-status'));
  };
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.some((entry) => entry.isIntersecting);
    if (visible && timer === undefined) timer = window.setTimeout(() => { expired = true; if (requested()) observer.disconnect(); }, REQUEST_WAIT_MS);
    if (!visible && expired) {
      if (!requested()) { el.setAttribute('data-ad-empty', ''); watchLateRequest(); }
      observer.disconnect();
    }
  });
  // 同意の画面や遅い回線で、畳んだ後に要求が出ることがある。そのときは枠を戻す
  const late = new MutationObserver(() => { if (requested()) { el.removeAttribute('data-ad-empty'); late.disconnect(); } });
  const watchLateRequest = () => late.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-ad-status'] });
  observer.observe(el);
  return () => { window.clearTimeout(timer); observer.disconnect(); late.disconnect(); };
}

/**
 * 枠に幅が付くまで待って、1 回だけ要求する。右の欄はスマホの幅で隠れていて、向きや窓の幅を変えると後から出てくる。
 * 待つ間は ins の class を外す。AdSense は push のたびに「まだ処理していない最初の ins.adsbygoogle」を取るので、
 * 隠れた枠が残っていると、見えている別の枠の要求がそちらへ取られて失敗する。
 */
function requestWhenVisible(el: HTMLElement) {
  const ins = el.querySelector('ins');
  let stopCollapse: (() => void) | undefined;
  const request = () => {
    if (el.offsetWidth === 0) return false;
    ins?.classList.add('adsbygoogle');
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      (w.adsbygoogle = w.adsbygoogle || []).push({});
    } catch {
      // 広告ブロッカーなどで push が失敗しても本文は壊さない
    }
    stopCollapse = collapseIfNeverRequested(el);
    return true;
  };
  if (request()) return () => stopCollapse?.();
  ins?.classList.remove('adsbygoogle');
  const observer = new ResizeObserver(() => { if (request()) observer.disconnect(); });
  observer.observe(el);
  return () => { observer.disconnect(); stopCollapse?.(); };
}

function AdUnit({ slot, className, as, tall, position }: { slot: AdSenseSlot; className: string; as: 'aside' | 'li' | 'div'; tall: boolean; position: AdRailPosition | undefined }) {
  const ref = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    // 手元の目印は描画後に切り替える（SSR の HTML は本番と同じに保つ）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isPreviewHost(location.hostname)) { setPreview(true); return undefined; }
    return ref.current ? requestWhenVisible(ref.current) : undefined;
  }, []);
  const unit = adUnitOf(slot, position);
  const layoutKey = ADSENSE_LAYOUT_KEYS[slot];
  const body = <>
    {preview && <span className="adsense-preview-label">AdSense {ADSENSE_UNIT_NAMES[slot]}（{unit.id}）{position && <> {position}{unit.identified ? '' : '・位置別のユニットなし'}</>}</span>}
    <ins
      className="adsbygoogle"
      style={{ display: 'block', textAlign: slot === 'inArticle' ? 'center' : undefined, minHeight: tall ? TALL_MIN_HEIGHT : MIN_HEIGHT[slot] }}
      data-ad-client={ADSENSE_CLIENT}
      data-ad-slot={unit.id}
      {...(slot === 'endMultiplex' ? {
          'data-ad-format': 'autorelaxed',
          // スマホは既定で縦 1 列に積まれ約 1,600px になり、記事末の回遊を押し出した（DN-1229）。値は「スマホ,PC」の順
          'data-matched-content-ui-type': 'image_sidebyside,image_stacked',
          'data-matched-content-rows-num': '4,2',
          'data-matched-content-columns-num': '1,4',
        }
        // 本文の途中は記事内広告（本文になじむネイティブ形式）。高さは配信で変わるので下限だけ取る
        : slot === 'inArticle' ? { 'data-ad-layout': 'in-article', 'data-ad-format': 'fluid' }
        // 一覧の 1 項目はインフィード広告（レイアウトキーは AdSense の管理画面のコード）
        : layoutKey ? { 'data-ad-format': 'fluid', 'data-ad-layout-key': layoutKey }
        : tall ? { 'data-ad-format': 'vertical' }
        : { 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' })}
    />
  </>;
  // 一覧の中（インフィード）は li（ul の一覧）か div（grid の一覧）で 1 項目として置き、導線の幅の規則（data-cta-stack）の外にする
  if (as === 'div') {
    return <div ref={ref as React.Ref<HTMLDivElement>} data-adsense={slot} data-adsense-position={position} data-adsense-preview={preview || undefined} data-pagefind-ignore role="group" aria-label="広告" className={`not-prose adsense-slot relative ${className}`}>{body}</div>;
  }
  if (as === 'li') {
    return <li ref={ref as React.Ref<HTMLLIElement>} data-adsense={slot} data-adsense-position={position} data-adsense-preview={preview || undefined} data-pagefind-ignore aria-label="広告" className={`not-prose adsense-slot relative ${className}`}>{body}</li>;
  }
  return <aside ref={ref} data-adsense={slot} data-adsense-position={position} data-adsense-preview={preview || undefined} data-cta-stack data-pagefind-ignore aria-label="広告" className={`not-prose adsense-slot relative ${className}`}>{body}</aside>;
}
