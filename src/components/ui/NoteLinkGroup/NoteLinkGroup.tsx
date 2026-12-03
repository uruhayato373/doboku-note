import type { ReactNode } from "react";

/**
 * 表紙つきの `<NoteLink variant="cover">` を並べる入れ物。スマホは 1 列、sm 以上は 2 列。
 * 3 枚を縦に積むと長くなりすぎるので、同じ段落に続けて置く note の記事はこれで囲む。
 */
export default function NoteLinkGroup({ children }: { readonly children: ReactNode }) {
  return <div className="not-prose my-6 grid gap-4 sm:grid-cols-2 [&>a]:my-0">{children}</div>;
}
