import Image from "next/image";
import { toR2Url } from "@/lib/r2-image-loader";
import { figureSize } from "@/lib/figure-size.mjs";
import displayWidths from "@/config/figure-display-width.json";
import ZoomableFigure from "./ZoomableFigure";

/** 文字が本文と同じくらいに見える表示幅（scripts/content/measure-figure-text-size.mjs が書く）。上限にだけ使い、広げない */
const DISPLAY_WIDTHS = displayWidths as Record<string, number>;
/** 縮めすぎない下限（px） */
const MIN_DISPLAY_PX = 320;

interface ArticleImageProps {
  src: string;
  alt: string;
  caption?: string;
  priority?: boolean;
  className?: string;
  width?: number;
  height?: number;
  size?: "small" | "medium" | "default" | "large";
  /** 画面での幅の上限（px）。MDX から来るので文字列も受ける */
  maxDisplayWidth?: number | string;
}

export default function ArticleImage({
  src,
  alt,
  caption,
  priority = false,
  className = "",
  width = 800,
  height = 600,
  size = "medium",
  maxDisplayWidth,
}: ArticleImageProps) {
  // サイズプリセットの定義
  const sizeClasses = {
    small: "w-[50%] max-w-md mx-auto",
    medium: "w-[75%] max-w-2xl mx-auto",
    default: "w-[calc(100%+2rem)] sm:w-[calc(100%+4rem)] -mx-4 sm:-mx-8",
    large: "w-[calc(100%+4rem)] sm:w-[calc(100%+8rem)] -mx-8 sm:-mx-16",
  };

  // 縦横比は実物に合わせる（指定が無い・違うと、読み込んだ時に下の本文が動く）
  const actual = figureSize(src);
  const isSvg = src.endsWith(".svg");
  // SVG の文字は幅 375px で 0.94 倍までの縮小を前提に決めている（create-svg）。スマホで左右に余白を足すと 0.74 倍まで縮んで読めない
  const containerClass = isSvg ? "w-full max-w-2xl mx-auto sm:px-6" : sizeClasses[size];

  const cap = isSvg ? undefined : Number(maxDisplayWidth) || DISPLAY_WIDTHS[src];
  return (
    <figure
      className={`my-8 ${containerClass} ${className}`}
      style={cap ? { maxWidth: Math.max(cap, MIN_DISPLAY_PX) } : undefined}
    >
      <div className="w-full">
        {isSvg ? (
          // 幅を持つ SVG はその幅、持たない SVG（viewBox だけ）は欄の幅いっぱいに描かれる。
          // 寸法を渡すのは縦横比を先に伝えて高さを確保するためで、表示の大きさは変えない
          // （渡した width が効いて縮まないよう、幅を持たない図には 100% を明示する）。
          <img
            src={toR2Url(src)}
            alt={alt}
            width={actual?.width}
            height={actual?.height}
            className="h-auto block mx-auto"
            style={{
              width: actual?.fluid ? "100%" : undefined,
              maxWidth: "100%",
              height: "auto",
              borderRadius: "2px",
            }}
          />
        ) : (
          <ZoomableFigure src={src} alt={alt}>
          <Image
            src={src}
            alt={alt}
            width={actual?.width ?? width}
            height={actual?.height ?? height}
            className="w-full h-auto"
            priority={priority}
            style={{
              maxWidth: "100%",
              height: "auto",
              borderRadius: "2px",
            }}
          />
          </ZoomableFigure>
        )}
      </div>
      {caption && (
        <figcaption className="mt-3 text-center text-sm text-(--ink-body) italic px-4 sm:px-8">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
