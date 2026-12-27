import { buildExplanationNode } from './video-explanation.mjs';
import { COUNTDOWN_POS, buildQuizNode } from './quiz-scene.mjs';
import { examToPalette, requirePaletteKey } from './qualification-palette.mjs';
import { subtitleChunks } from './video-subtitles.mjs';
/**
 * longform-render.mjs — 動画パック（DN-0110 Phase 1）の 16:9 通常動画レンダリング・ライブラリ。
 *
 * storyboard.json の scene 列を 1920×1080 スライド（satori ノード）と ASS 字幕へ変換する。
 * mp4 合成は既存の composeShortsVideo（解像度非依存）を再利用し、本ファイルは純粋な
 * 変換ロジックだけを持つ（unit test 対象）。
 *
 * 真実源:
 *   - キャンバス/尺: config/video-content.json（canvas.longform = 1920×1080）
 *   - 試験色: scripts/sns/lib/exam-palette.mjs（note-cover-tokens.json の exams）
 *
 * scene の視覚要素（storyboard 追加フィールド・checker には additive）:
 *   kind 'quiz'（一問一答・quiz-scene.mjs）は scene.thinkSec（考える間の秒数）・speech（読み上げだけの表記）・chapter（章の見出し）も使う
 *   visual: { kind?: 'cover'|'points'|'figure'|'compare'|'sheet', heading: string, items?: string[], src?: string }
 *   visual 省略時は caption を大きく1枚に出すフォールバック。
 *   任意（16:9 のみ）: character {pose, frame?, say?}・reveal（先頭N項目だけ表示）・focus（強調する項目の添字）、
 *   compare は rows [{label?, ng, ok?}]、sheet は rows [{label, value?, state?, order?}]・sheetTitle。
 */

export const LONGFORM_W = 1920;
export const LONGFORM_H = 1080;

/** 動画パックの exam slug → exam-palette キー */
/** 互換用の表。変換の正本は qualification-palette.mjs（トークンの qualification から導く・DN-1012） */
export const EXAM_TO_PALETTE = examToPalette();

const WHITE = '#ffffff';
const FONT_JP = "'NotoSansJP', 'Noto Sans JP'";

/** 字幕・キャプションを maxChars で改行する（和文単純折返し） */
export function wrapJp(text, maxChars) {
  const chars = [...(text ?? '')];
  const lines = [];
  for (let i = 0; i < chars.length; i += maxChars) {
    lines.push(chars.slice(i, i + maxChars).join(''));
  }
  return lines;
}

function assTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s.toFixed(2)).padStart(5, '0')}`;
}

/**
 * 16:9 ASS 字幕を生成する。
 * @param {Array} scenes storyboard.scenes
 * @param {number[]} [durations] 各 scene の実尺（wav 実測）。省略時は storyboard の end-start
 */
/**
 * subtitleVersion 1 は 2026-11-11 より前の字幕の区切り（render-manifest の integrity.subtitleVersion が無い描画）。
 * 2 は考える間の秒数をどの画面でも一問一答の位置（COUNTDOWN_POS）に描いた。生成画像の図や文字に重なった（2026-12-27）
 */
export const SUBTITLE_VERSION = 3;
/** 一問一答（kind: 'quiz'）以外の画面で秒数を描く位置。考える間は字幕が出ないので、画像が空けている字幕の帯（下端 13%）に置く */
const BAND_COUNTDOWN = { x: 960, y: 1008, size: 120 };
export function buildLongformAss(scenes, durations, { subtitleVersion = SUBTITLE_VERSION } = {}) {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${LONGFORM_W}
PlayResY: ${LONGFORM_H}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans JP,56,&H00FFFFFF,&H000000FF,&H00000000,&H90000000,1,0,0,0,100,100,0,0,1,3,1,2,120,120,56,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  let t = 0;
  const lines = [header];
  scenes.forEach((scene, i) => {
    const dur = durations?.[i] ?? (scene.end - scene.start);
    // ASS の場面ごとの余白。省略時は Style の既定値を継承する。
    const marginV = scene.subtitleMarginV ?? 0;
    if (scene.subtitleMarginV != null && (!Number.isInteger(marginV) || marginV < 1 || marginV > LONGFORM_H - 56)) {
      throw new Error(`${scene.sceneId}: subtitleMarginV は 1〜${LONGFORM_H - 56} の整数で指定してください`);
    }
    // 語の途中・句読点の前で切らない（DN-0592）。Shorts・Reels と同じ区切り
    const chunks = subtitleChunks(scene.narration ?? '', 28, { legacy: subtitleVersion < 2 });
    // 考える間（scene.thinkSec・quiz）は音声の末尾の無音。字幕は読み上げの間だけ出し、残り秒数を数える
    const think = scene.thinkSec ?? 0;
    const speech = dur - think;
    let chunkStart = t;
    chunks.forEach((text, chunkIndex) => {
      const chunkEnd = chunkIndex === chunks.length - 1
        ? t + speech
        : chunkStart + speech * ([...text].length / Math.max(1, [...(scene.narration ?? '')].length));
      lines.push(`Dialogue: 0,${assTime(chunkStart)},${assTime(chunkEnd)},Default,,0,0,${marginV},,${text}`);
      chunkStart = chunkEnd;
    });
    const countdown = subtitleVersion >= 3 && scene.visual?.kind !== 'quiz' ? BAND_COUNTDOWN : { ...COUNTDOWN_POS, size: 190 };
    for (let left = think; left >= 1; left--) {
      const from = t + dur - left;
      lines.push(`Dialogue: 1,${assTime(from)},${assTime(from + 1)},Default,,0,0,0,,{\\an5\\pos(${countdown.x},${countdown.y})\\fs${countdown.size}\\1c&H553515&\\bord0\\shad0}${left}`);
    }
    t += dur;
  });
  return lines.join('\n');
}

/**
 * scene → satori ノード（1920×1080）。
 * @param {object} scene storyboard scene
 * @param {object} ctx { theme: { base, deep, accent, label }, packTitle }
 */
export function buildSceneNode(scene, ctx) {
  const { theme } = ctx;
  const visual = scene.visual ?? { kind: 'points', heading: scene.caption ?? '' };
  const kind = visual.kind ?? 'points';

  if (kind === 'quiz') return buildQuizNode(scene, ctx);

  if (kind === 'cover') {
    const headingLength = [...(visual.heading ?? '')].length;
    const headingFontSize = headingLength <= 18 ? 84 : headingLength <= 26 ? 68 : 56;
    return {
      type: 'div',
      props: {
        style: {
          display: 'flex', flexDirection: 'column',
          width: `${LONGFORM_W}px`, height: `${LONGFORM_H}px`,
          background: theme.deep, fontFamily: FONT_JP,
          justifyContent: 'center', alignItems: 'center', padding: '120px',
        },
        children: [
          {
            type: 'div',
            props: {
              style: {
                display: 'flex', fontSize: 40, fontWeight: 700, letterSpacing: 6,
                color: 'rgba(255,255,255,0.7)', marginBottom: 56, fontFamily: FONT_JP,
              },
              children: theme.label,
            },
          },
          {
            type: 'div',
            props: {
              style: {
                display: 'flex', flexWrap: 'wrap', justifyContent: 'center',
                fontSize: headingFontSize, fontWeight: 700, color: WHITE,
                lineHeight: 1.6, textAlign: 'center', fontFamily: FONT_JP,
                whiteSpace: 'nowrap',
              },
              children: visual.heading,
            },
          },
          ...(visual.items?.length ? [{
            type: 'div',
            props: {
              style: {
                display: 'flex', fontSize: 44, fontWeight: 500, marginTop: 48,
                color: 'rgba(255,255,255,0.85)', fontFamily: FONT_JP, textAlign: 'center',
              },
              children: visual.items.join('　'),
            },
          }] : []),
        ],
      },
    };
  }

  return buildExplanationNode(scene, ctx);
}

/**
 * pack + storyboard からレンダリング計画を作る（存在検証込み・I/O なし）。
 * @returns {{ scenes: Array, theme: object, packTitle: string }}
 */
export function planLongformRender(manifest, storyboard, resolvePalette) {
  if (storyboard.format !== 'longform-16x9') {
    throw new Error(`longform renderer は format=longform-16x9 専用（受領: ${storyboard.format}）`);
  }
  const paletteKey = requirePaletteKey(manifest.exam);
  const e = resolvePalette(paletteKey);
  const theme = { base: e.base, deep: e.deep, accent: e.accent, label: e.label };
  return { scenes: storyboard.scenes, theme, packTitle: manifest.title };
}
