'use client';

import { useEffect, useRef, useState } from 'react';
import { bandPlan, type BandFrame } from '@/lib/thumbnail-band';

type Band = { text: string; short?: string | undefined; color: string } | null | undefined;

/** 読み込みを試す順。写真 → 記事の OGP の縮小 → OGP の原本。OGP は同じ場所の表示用 WebP（ogp-thumb-<幅>.webp）を先に使う */
function thumbnailSources(src: string, fallback?: string): { src: string; srcSet?: string }[] {
  const derivative = (url: string, width: number) => url.replace(/ogp\.png$/, `ogp-thumb-${width}.webp`);
  const ogp = (url: string) => url.endsWith('/ogp.png')
    ? [{ src: derivative(url, 336), srcSet: [248, 336, 640].map((w) => `${derivative(url, w)} ${w}w`).join(', ') }, { src: url }]
    : [{ src: url }];
  return fallback && fallback !== src ? [{ src }, ...ogp(fallback)] : ogp(src);
}

/**
 * 記事カードの画像。読めなければ thumbnailSources の順に有限回だけ代わりを試し、全部だめなら枠（data-thumb-frame）ごと隠して文字だけの行にする。
 * 写真の下帯（資格の色・白文字）は枠の大きさで出し分ける（lib/thumbnail-band の bandPlan・DN-1514）:
 * small（96px の記事末・右の欄）は帯を出さない、list（124〜204px の一覧）は収まる幅でだけ出す（狭い枠は短い名前か省略）、card（上に画像のカード）は出す。
 */
export default function ContentThumbnail({ src, fallback, sizes = '(min-width: 640px) 168px, 124px', eager = false, band, frame = 'list' }: {
  src: string; fallback?: string | undefined; sizes?: string; eager?: boolean; band?: Band; frame?: BandFrame;
}) {
  const sources = thumbnailSources(src, fallback);
  // 失敗の段は画像の組（src・fallback）ごとに数える。組が変われば最初の候補から
  const key = `${src} ${fallback ?? ''}`;
  const [state, setState] = useState({ key, step: 0 });
  const step = state.key === key ? state.step : 0;
  const image = useRef<HTMLImageElement>(null);
  const next = () => setState((s) => ({ key, step: (s.key === key ? s.step : 0) + 1 }));
  const failed = step >= sources.length;
  useEffect(() => {
    // 候補が尽きたら数えない。最後の画像は壊れたままなので、続けると更新が止まらずページ全体が固まる
    if (failed) return undefined;
    // SSR 画像がハイドレーションより先に失敗した場合も次の候補へ進む
    let active = true;
    if (image.current?.complete && image.current.naturalWidth === 0) {
      image.current.decode().catch(() => { if (active) setState((s) => ({ key, step: (s.key === key ? s.step : 0) + 1 })); });
    }
    return () => { active = false; };
  }, [key, step, failed]);
  useEffect(() => {
    // 候補が尽きたら枠を隠す（題名とリンクはそのまま残る）。枠を持たない呼び出しでは何もしない
    if (failed) image.current?.parentElement?.closest('[data-thumb-frame]')?.setAttribute('hidden', '');
  }, [failed]);
  const current = sources[Math.min(step, sources.length - 1)]!;
  const photo = Boolean(band) && step === 0;
  const picture = <img
    ref={image}
    src={current.src}
    srcSet={current.srcSet}
    sizes={sizes} alt="" width={1200} height={630}
    loading={eager ? 'eager' : 'lazy'} decoding="async"
    onError={() => { if (!failed) next(); }}
    className={photo ? 'h-full w-full object-cover dark:brightness-90' : 'h-full w-full object-cover'}
  />;
  // 帯は写真のときだけ（代わりの OGP には帯の文字が絵の中にある）
  if (!band || !photo) return picture;
  const plan = bandPlan(band, frame);
  if (!plan.length) return <div data-thumb-band-omitted="" className="h-full w-full">{picture}</div>;
  // 写真は OGP と同じ 1.91:1 をそのまま敷き、下端に帯を重ねる（2026-11-13）。帯の高さは枠の約 15%（config の spec.bandOverlapRatio）。
  // 写真の指示は「下端の約 15% に主題を置かない」。帯の色は資格の色（白文字のコントラスト比 4.5 以上を CI が確かめる）
  return <div className="relative h-full w-full [container-type:inline-size]">
    {picture}
    {plan.map((b) => (
      <span key={b.text} data-thumb-band="" className={`${b.className} absolute inset-x-0 bottom-0 items-center overflow-hidden whitespace-nowrap px-[5cqw] font-bold text-white`} style={{ backgroundColor: band.color, height: 'max(15%, 16px)', fontSize: 'clamp(10px, 5.6cqw, 18px)' }}>{b.text}</span>
    ))}
  </div>;
}
