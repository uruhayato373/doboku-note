import { ButtonLink } from '@/components/ui/Button/Button';
import Arrow from '@/components/ui/Arrow/Arrow';
import Eyebrow from '@/components/ui/Eyebrow/Eyebrow';
import LinkTile from '@/components/ui/LinkTile/LinkTile';
import { NOT_FOUND_TITLE } from '@/lib/metadata';

/** 移転先を 1 つに決められない旧 URL の復帰先。開こうとした URL は読まない・表示しない・送らない */
const ENTRANCES = [
  { href: '/', title: '資格試験', description: '過去問・解説・記述対策を資格から選ぶ' },
  { href: '/practice', title: '土木の実務', description: '施工・品質・安全・積算の解説' },
  { href: '/standards', title: '共通仕様書・基準書', description: '発注機関と章から探す' },
  { href: '/laws', title: '法令の解説', description: '建設業法・労働安全衛生法など' },
] as const;

export default function NotFound() {
  return (
    <main className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4 bg-(--bg)">
      <Eyebrow variant="mono" as="div" className="mb-2">404 — Not Found</Eyebrow>
      <h1 className="font-serif font-black text-(--ink) text-6xl sm:text-7xl tracking-tight">404</h1>
      <h2 className="mt-4 font-serif text-xl font-bold text-(--ink-body)">
        {NOT_FOUND_TITLE}
      </h2>
      <p className="text-(--ink-muted) mt-2 text-sm">
        お探しのページは移動または削除された可能性があります。題名を検索するか、下の入口からお探しください。
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <ButtonLink href="/search" variant="secondary">記事を検索</ButtonLink>
        <ButtonLink href="/">
          <span>ホーム（資格一覧）へ</span>
          <Arrow />
        </ButtonLink>
      </div>
      <nav aria-label="分野から探す" className="mt-10 w-full max-w-2xl grid gap-3 sm:grid-cols-2 text-left">
        {ENTRANCES.map((e) => <LinkTile key={e.href} {...e} />)}
      </nav>
    </main>
  );
}
