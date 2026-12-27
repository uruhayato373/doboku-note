import Image from 'next/image';
import { type ResolvedHubCta } from '@/lib/hub-cta';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { noteCtaImage, noteCtaQualificationTile } from '@/lib/note-cta-images';
import { materialAudience, materialIdentity } from '@/lib/material-identity';
import NoteImageCta from '@/components/ui/NoteImageCta/NoteImageCta';
import { CTA_STACK_WIDTH } from '@/lib/cta-stack';

// カテゴリ hub の note CTA。完成画像を資格または商品から選び、商品台帳の説明を併記する。
// もくじ・季節商品・リンク・計測は resolveHubCta の既存ルールを使う。画像欠落時は背景型へ戻る。

const HALO = { textShadow: '0 1px 2px rgba(255,255,255,0.95), 0 0 12px rgba(255,255,255,0.85)' };

export default function HubCtaBanner({
  cta,
  placement,
  wide = false,
}: {
  cta: ResolvedHubCta;
  placement: string;
  /** 記事末など本文の幅いっぱいに出す面（既定は 360px まで） */
  wide?: boolean;
}) {
  const image = cta.productId ? noteCtaImage(cta.productId, 'tile', 'lead') : noteCtaQualificationTile(cta.qualification);
  // 商品は「単品・セット」、もくじは「教材一覧」と形を分けて書く（資格共通の画像では見分けが付かない）
  if (image) return <NoteImageCta href={cta.url}
    image={{ ...image, caption: cta.productId
      ? { ...materialIdentity(cta.productId), title: cta.title1, description: cta.sub }
      : { audience: materialAudience(cta.qualification), title: '教材一覧', form: [cta.title1, cta.title2].filter(Boolean).join('・'), description: cta.sub } }}
    // 横長（wide）は画像の右が空かないよう、中身の説明を添える
    showDescription={wide} actionLabel={cta.productId ? undefined : 'note で一覧を見る'}
    trackLabel={cta.trackLabel} placement={placement} className={wide ? 'w-full' : 'w-full max-w-[360px]'} />;
  return (
    <a
      href={cta.url}
      target="_blank"
      rel={NOTE_LINK_REL}
      data-cta="note"
      data-cta-label={cta.trackLabel}
      data-cta-placement={placement}
      className={`card-surface-content focus-ring group block w-full ${wide ? CTA_STACK_WIDTH : 'max-w-[360px]'} overflow-hidden p-2 transition-shadow hover:shadow-card-hover`}
    >
      {/* 白カード枠（bg-paper + p-2）で囲む＝転職アフィリ SidebarAdBanner とカード意匠を統一。画像は内側に inset。 */}
      <div className={`relative ${wide ? 'aspect-6/5 sm:aspect-5/2' : 'aspect-6/5'} w-full overflow-hidden rounded-[6px]`}>
        <Image src={cta.bg} alt="" fill sizes="360px" className="object-cover" />
        {/* 文字列は左寄せなので、箱を 60% まで広げても実際の描画は 52% 程度に収まり
            背景イラスト（右にモチーフ）には被らない。狭い面での折り返し余裕を稼ぐための幅。 */}
        <div className="absolute inset-y-0 left-0 flex w-[60%] flex-col items-start justify-center pl-4 pr-1 text-(--on-image-ink)">
          <span className="text-px-12 font-extrabold tracking-wide" style={{ color: `var(${cta.themeVar})`, ...HALO }}>
            ＼ {cta.badge ?? 'note限定'} ／
          </span>
          <span className="text-px-12 font-extrabold text-(--on-image-ink-soft)" style={HALO}>{cta.qual}</span>
          {/* mokuji モードでは 2 行そろって「何が買えるか」の見出しなので同サイズにする
              （旧: title1=ラベル / title2=主題 で 17/19px の差を付けていた）。
              18px は最長「必須I・選択科目」がカード幅 300px の面でも 1 行に収まる上限。 */}
          <span className="text-px-18 font-black leading-tight" style={HALO}>{cta.title1}</span>
          {cta.title2 && <span className="text-px-18 font-black leading-tight" style={HALO}>{cta.title2}</span>}
          <span className="mt-0.5 text-px-11 font-bold text-(--on-image-ink-soft)" style={HALO}>{cta.sub}</span>
          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-(--on-image-pill-bg) px-3 py-1 text-px-13 font-black text-white shadow-card-content">
            {cta.cta}
            <span aria-hidden>›</span>
          </span>
        </div>
      </div>
    </a>
  );
}
