import type { LucideIcon } from 'lucide-react';
import {
  Anchor, Award, BookOpen, BriefcaseBusiness, Calculator, CalendarDays, CircleCheckBig, ClipboardList, CloudSun, Coins, Cpu, Cuboid, Database, DraftingCompass, Droplets,
  FileText, Grid3x3, Handshake, HardHat, Landmark, Layers, LifeBuoy, Map as MapIcon, MessagesSquare, Mountain, PenLine, Scale, ShieldCheck, Shovel,
  Split, Target, Timer, TrafficCone, TreePine, Users, Waves, Wrench,
} from 'lucide-react';
import type { TileIcon } from '@/config/thumb-tiles';
import type { ThumbTile as Tile } from '@/lib/thumb-tile';

const ICONS: Record<Exclude<TileIcon, 'bridge'>, LucideIcon> = {
  river: Waves, coast: LifeBuoy, port: Anchor, mountain: Mountain, water: Droplets, concrete: Cuboid, foundation: Layers, earthwork: Shovel, survey: DraftingCompass, road: TrafficCone,
  steel: Grid3x3, digital: Cpu, safety: HardHat, schedule: CalendarDays, quality: CircleCheckBig, maintain: Wrench, plan: ClipboardList, procedure: FileText, resilience: ShieldCheck,
  law: Scale, partnership: Handshake, consultant: PenLine, town: Landmark, environment: TreePine, people: Users, economy: Coins, information: Database, career: BriefcaseBusiness,
  result: Award, calc: Calculator, write: PenLine, speak: MessagesSquare, target: Target, map: MapIcon, book: BookOpen, clock: Timer, forecast: CloudSun, select: Split,
};

// 描画の座標は 192×101（枠は OGP と同じ 1.91:1）。96px の枠では 1/2 になるので、文字は 20 以上（＝10px 以上）、年度は 44 以上（＝22px 以上）
const W = 192;
const H = 101;
const PAPER = '#F8FAFC';
const INK = '#0F172A';

/** 文字の幅（em）の概算。大文字は小文字・数字より広い */
const em = (text: string) => [...text].reduce((sum, ch) => sum + (/[A-Z]/.test(ch) ? 0.78 : /[\x20-\x7e]/.test(ch) ? 0.6 : 1), 0) * 1.03;
/** 幅に収まる文字の大きさ（上限 max） */
const fit = (text: string, max: number, width = W - 16) => Math.min(max, Math.floor((width / em(text)) * 10) / 10);

function T({ x = W / 2, y, size, fill, anchor = 'middle', children }: { x?: number; y: number; size: number; fill: string; anchor?: 'start' | 'middle' | 'end'; children: string }) {
  return <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={700}>{children}</text>;
}

function Glyph({ icon, x, y, size, color }: { icon: TileIcon; x: number; y: number; size: number; color: string }) {
  if (icon === 'bridge') {
    // 桁橋（床版・主桁・橋脚・水面）。lucide に橋が無い
    return (
      <g transform={`translate(${x} ${y}) scale(${size / 24})`} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 8h22M3 8v4h18V8M7 12v7M17 12v7M2 21c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1" />
      </g>
    );
  }
  const Icon = ICONS[icon];
  return <Icon x={x} y={y} width={size} height={size} color={color} strokeWidth={2} />;
}

function Year({ t }: { t: Extract<Tile, { kind: 'year' }> }) {
  const solid = t.tone === 'solid';
  const fg = solid ? '#FFFFFF' : t.color;
  const [a, b] = t.parts;
  return (
    <>
      <rect width={W} height={H} fill={solid ? t.color : PAPER} />
      {!solid && <rect x={2} y={2} width={W - 4} height={H - 4} fill="none" stroke={t.color} strokeWidth={4} />}
      <T y={b ? 43 : 55} size={b ? 44 : 52} fill={fg}>{t.year}</T>
      <T y={b ? 67 : 84} size={fit(a!, b ? 21 : 24)} fill={fg}>{a!}</T>
      {b && <T y={90} size={fit(b, 21)} fill={fg}>{b}</T>}
    </>
  );
}

function Compare({ t }: { t: Extract<Tile, { kind: 'compare' }> }) {
  return (
    <>
      <rect width={W / 2} height={H} fill={t.colors[0]} />
      <rect x={W / 2} width={W / 2} height={H} fill={t.colors[1]} />
      <T x={W / 4 - 3} y={48} size={fit(t.left, 40, 80)} fill="#FFFFFF">{t.left}</T>
      <T x={(W * 3) / 4 + 3} y={48} size={fit(t.right, 40, 80)} fill="#FFFFFF">{t.right}</T>
      <path d={t.arrow ? `M${W / 2 - 7} 22l12 11-12 11` : `M${W / 2} 10v50`} fill="none" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <rect y={68} width={W} height={H - 68} fill={PAPER} />
      <T y={92} size={fit(t.sub, 23)} fill={INK}>{t.sub}</T>
    </>
  );
}

function Rate({ t }: { t: Extract<Tile, { kind: 'rate' }> }) {
  const line = t.rows.some((r) => r.points.length > 1);
  const latest = (i: number) => t.rows[i]!.points.at(-1)!.rate;
  if (!line) {
    // 1 年度だけの値は推移に見せず、数字をそのまま並べる
    return (
      <>
        <rect width={W} height={H} fill={PAPER} />
        <T y={24} size={20} fill={INK}>{`${t.head} ${t.period}`}</T>
        {t.rows.length === 1
          ? <T y={78} size={46} fill={t.colors[0]!}>{`${latest(0).toFixed(1)}%`}</T>
          : t.rows.map((r, i) => (
            <g key={r.label}>
              <T x={10} y={57 + i * 32} size={fit(r.label, 23, 92)} fill={t.colors[i]!} anchor="start">{r.label}</T>
              <T x={W - 10} y={57 + i * 32} size={27} fill={t.colors[i]!} anchor="end">{`${latest(i).toFixed(1)}%`}</T>
            </g>
          ))}
      </>
    );
  }
  const all = t.rows.flatMap((r) => r.points.map((p) => p.rate));
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const n = Math.max(...t.rows.map((r) => r.points.length));
  const px = (i: number) => 14 + (i * 62) / Math.max(1, n - 1);
  const py = (v: number) => 88 - ((v - lo) / Math.max(1, hi - lo)) * 46;
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <T x={10} y={24} size={20} fill={INK} anchor="start">{`${t.head} ${t.period}`}</T>
      {t.rows.map((r, i) => (
        <g key={r.label}>
          <polyline points={r.points.map((p, k) => `${px(k)},${py(p.rate)}`).join(' ')} fill="none" stroke={t.colors[i]} strokeWidth={5} strokeDasharray={i ? '9 6' : undefined} strokeLinejoin="round" strokeLinecap="round" />
          {r.points.map((p, k) => <circle key={p.year} cx={px(k)} cy={py(p.rate)} r={5.5} fill={t.colors[i]} data-year={p.year} data-rate={p.rate} />)}
          <T x={W - 6} y={56 + i * 31} size={21} fill={t.colors[i]!} anchor="end">{`${r.label} ${latest(i).toFixed(1)}`}</T>
        </g>
      ))}
    </>
  );
}

function Steps({ t }: { t: Extract<Tile, { kind: 'steps' }> }) {
  const n = t.count;
  const gap = 4;
  const w = (W - 12 - gap * (n - 1)) / n;
  // 段の名前が 10px に満たなくなる数（4 段以上）では、番号だけを並べて名前は書かない
  const named = t.steps.length > 0 && t.steps.every((s) => fit(s, 24, w - 12) >= 18);
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <T y={34} size={fit(t.head, 27)} fill={INK}>{t.head}</T>
      {Array.from({ length: n }, (_, i) => {
        const x = 6 + i * (w + gap);
        const text = named ? t.steps[i]! : String(i + 1);
        return (
          <g key={i}>
            <path d={`M${x} 50h${w - 9}l9 20-9 20h${-(w - 9)}${i ? 'l8-20z' : 'z'}`} fill={t.color} />
            <T x={x + w / 2 + (i ? 1 : -3)} y={77} size={named ? fit(text, 24, w - 14) : n > 4 ? 20 : 24} fill="#FFFFFF">{text}</T>
          </g>
        );
      })}
    </>
  );
}

function Calendar({ t }: { t: Extract<Tile, { kind: 'calendar' }> }) {
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <rect x={10} y={14} width={86} height={77} rx={7} fill="#FFFFFF" stroke={t.color} strokeWidth={4} />
      <path d="M12 21a5 5 0 0 1 5-5h72a5 5 0 0 1 5 5v14H12z" fill={t.color} />
      <path d="M31 7v14M75 7v14" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <T x={53} y={74} size={fit(t.month, 35, 74)} fill={t.color}>{t.month}</T>
      <T x={146} y={63} size={fit(t.label, 34, 84)} fill={INK}>{t.label}</T>
    </>
  );
}

function Law({ t }: { t: Extract<Tile, { kind: 'law' }> }) {
  const two = t.lines.length > 1;
  const size = Math.min(...t.lines.map((l) => fit(l, two ? 30 : 46)));
  return (
    <>
      <rect width={W} height={H} fill={t.color} />
      <T y={two ? 33 : 50} size={size} fill="#FFFFFF">{t.lines[0]!}</T>
      {two && <T y={65} size={size} fill="#FFFFFF">{t.lines[1]!}</T>}
      <rect y={74} width={W} height={H - 74} fill={PAPER} />
      <T y={95} size={fit(t.sub, 20)} fill={INK}>{t.sub}</T>
    </>
  );
}

function Mark({ t }: { t: Extract<Tile, { kind: 'mark' }> }) {
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <rect width={W} height={6} fill={t.color} />
      <Glyph icon={t.icon} x={W / 2 - (t.sub ? 18 : 23)} y={t.sub ? 12 : 13} size={t.sub ? 36 : 46} color={t.color} />
      <T y={t.sub ? 71 : 87} size={fit(t.label, t.sub ? 25 : 27)} fill={INK}>{t.label}</T>
      {t.sub && <T y={93} size={fit(t.sub, 20)} fill={t.color}>{t.sub}</T>}
    </>
  );
}

/**
 * 意味タイル（src/lib/thumb-tile.ts）を枠いっぱいに描く。隣の題名と同じリンクの中の飾りなので読み上げには出さない
 * （合格率の値は記事の本文、年度は題名にある）。画像の読込みが無いので、通信に失敗しても欠けない。
 */
export default function ThumbTile({ tile }: { tile: Tile }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" data-thumb-tile={tile.kind} className="block h-full w-full dark:brightness-90">
      {tile.kind === 'year' ? <Year t={tile} />
        : tile.kind === 'compare' ? <Compare t={tile} />
          : tile.kind === 'rate' ? <Rate t={tile} />
            : tile.kind === 'steps' ? <Steps t={tile} />
              : tile.kind === 'calendar' ? <Calendar t={tile} />
                : tile.kind === 'law' ? <Law t={tile} />
                  : <Mark t={tile} />}
      {/* 淡い面のタイルを白いカードの上でも枠として見せる */}
      {!(tile.kind === 'year' || tile.kind === 'law') && <rect x={0.75} y={0.75} width={W - 1.5} height={H - 1.5} fill="none" stroke="#CBD5E1" strokeWidth={1.5} />}
    </svg>
  );
}
