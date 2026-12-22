/**
 * quiz-scene.mjs — 一問一答の画面（16:9・kind: 'quiz'）。問題カードと、答え＋根拠1行のカードの 2 つ。
 * 考える間の残り秒数は画像ではなく ASS（longform-render の buildLongformAss）が COUNTDOWN_POS に描く。
 * 下端は字幕の帯なので、本文は y=900 より上に置く。
 */
import { fitted } from './video-explanation.mjs';

/** 残り秒数を描く位置（1920×1080 の中心座標） */
export const COUNTDOWN_POS = { x: 960, y: 795 };

const FONT = "'NotoSansJP', 'Noto Sans JP'";
const box = (style, children) => ({ type: 'div', props: { style: { display: 'flex', fontFamily: FONT, ...style }, children } });
const MARGIN = 88;
const W = 1920, H = 1080, FULL = W - MARGIN * 2;

// 最後の行に「か。」だけが残らないよう、どの行も MIN_LINE 字以上になる大きさまで下げる（無ければ最大のまま）
const MIN_LINE = 6;
function balanced(value, height, max, style) {
  const node = (size) => fitted(value, FULL - 100, height - 24, size, 40, { textAlign: 'center', ...style });
  for (let size = max; size >= max * 0.7; size -= 2) {
    const candidate = node(size);
    if (candidate.props.children.split('\n').every((line) => [...line].length >= MIN_LINE)) return candidate;
  }
  return node(max);
}

/** 枠の中央に置く 1 ブロック（文字は最小 40px。収まらなければ例外） */
const block = (top, height, value, max, style, frame = {}) => box(
  { position: 'absolute', left: MARGIN, top, width: FULL, height, alignItems: 'center', justifyContent: 'center', padding: '0 40px', ...frame },
  [balanced(value, height, max, style)],
);

export function buildQuizNode(scene, { theme }) {
  const v = scene.visual;
  if (v.phase !== 'question' && v.phase !== 'answer') throw new Error(`${scene.sceneId}: quiz の phase は question か answer`);
  const answer = v.phase === 'answer';
  const header = box({ position: 'absolute', top: 44, left: MARGIN, width: FULL, justifyContent: 'space-between', alignItems: 'center' }, [
    box({ fontSize: 36, fontWeight: 700, color: theme.deep }, `${theme.label}　${v.title ?? `${v.field}の一問一答`}`),
    box({ fontSize: 36, fontWeight: 700, color: theme.base }, 'doboku-note'),
  ]);
  const meta = box({ position: 'absolute', top: 128, left: MARGIN, width: FULL, alignItems: 'center' }, [
    box({ background: theme.base, color: '#ffffff', borderRadius: 10, padding: '8px 28px', fontSize: 44, fontWeight: 700 }, `第${v.number}問`),
    box({ marginLeft: 24, fontSize: 40, fontWeight: 700, color: theme.deep }, v.chapter),
    box({ marginLeft: 'auto', fontSize: 40, fontWeight: 700, color: theme.base }, `${v.number} / ${v.total}`),
  ]);
  const body = answer
    ? [
      block(232, 190, v.heading, 52, { color: theme.deep }),
      box({ position: 'absolute', left: MARGIN, top: 448, width: 150, height: 60, background: '#16703A', color: '#ffffff', borderRadius: 10, alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 700 }, v.answerLabel ?? '答え'),
      block(520, 230, v.answer, 140, { color: '#16703A' }, { background: '#E8F5EC', border: '4px solid #A9D8B8', borderRadius: 24 }),
      block(775, 120, v.basis, 48, { color: theme.deep }),
    ]
    : [
      block(230, 390, v.heading, 80, { color: theme.deep }, { background: `${theme.base}10`, border: `4px solid ${theme.base}40`, borderRadius: 24 }),
      block(636, 92, `考える時間　${scene.thinkSec}秒`, 44, { color: theme.base }),
    ];
  return box({ width: `${W}px`, height: `${H}px`, background: '#ffffff', position: 'relative' }, [
    box({ position: 'absolute', top: 0, left: 0, width: W, height: 10, background: theme.base }, []),
    header, meta, ...body,
  ]);
}
