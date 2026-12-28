import Link from 'next/link';

function MaybeLink({ href, children }: { href?: string; children: React.ReactNode }) {
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

/** ギャラリーで 1 回に出す枚数 */
export const PAGE_SIZE = 60;

/** URL の page（1 始まり）で切り出す。範囲外は端へ寄せる */
export function paginate<T>(items: T[], requested: string | undefined, size = PAGE_SIZE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(requested)) || 1));
  return { items: items.slice((page - 1) * size, page * size), page, pages };
}

/** ギャラリーのページ送り。href はページ番号 → URL */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="ページ送り" className="flex items-center justify-end gap-3 text-sm">
      {page > 1 ? <Link href={href(page - 1)}>前へ</Link> : null}
      <span className="text-muted-foreground">{page} / {pages} ページ</span>
      {page < pages ? <Link href={href(page + 1)}>次へ</Link> : null}
    </nav>
  );
}

/** ギャラリー用サムネイル。画像は loading="lazy" で可視分だけ取得。 */
export default function Thumb({
  url,
  name,
  tall,
  video,
  offloaded,
  bucket,
  href,
  paper,
  bare,
  children,
}: {
  url: string;
  name: string;
  tall?: boolean;
  video?: boolean;
  /** R2 へ退避済みで手元に実体が無い（DN-0111）。src を作らず状態を出す。 */
  offloaded?: boolean;
  bucket?: string;
  /** 指定時は画像クリックで開く（新しいタブ）。 */
  href?: string;
  /** 透過図を白地で見せる（図版の目視確認用）。 */
  paper?: boolean;
  /** 図だけを見せる（ファイル名とタグの行を出さない）。 */
  bare?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="thumb">
      <div className={'frame' + (tall ? ' tall' : '') + (paper ? ' paper' : '')}>
        {offloaded ? (
          // 実体が無いので <img> は出さない（壊れた画像アイコンにしない）。取り寄せは npm run asset-hydrate。
          // private バケットのものを公開 URL へ変換しないため、リンクも張らない。
          <span className="p-3 text-xs opacity-75" title={bucket}>手元に無い</span>
        ) : video ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={url} controls preload="none" className="max-h-full max-w-full" />
        ) : (
          <MaybeLink href={href}>
            {/* 大量画像のため next/image ではなく素の img + lazy を使う */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={name} loading="lazy" decoding="async" />
          </MaybeLink>
        )}
      </div>
      {bare ? null : (
        <div className="meta">
          <span className="name">{name}</span>
          {children ? <span className="tags">{children}</span> : null}
        </div>
      )}
    </div>
  );
}
