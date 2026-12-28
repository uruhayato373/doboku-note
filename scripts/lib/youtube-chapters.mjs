/**
 * youtube-chapters.mjs — 総まとめ・長尺の概要欄のチャプター時刻の唯一の実装。描画の実尺から章の頭を出す。
 * 章の区切り画面は sceneId が cNN-title。描画し直すと尺が変わるので、概要欄の時刻も合わせ直す（DN-1571）。
 */
const TITLE_SCENE = /^c\d{2}-title$/;
const CHAPTER_LINE = /^\d+:\d{2}(:\d{2})? /;

export const isChapterScene = (scene) => TITLE_SCENE.test(scene.sceneId);

export function clock(sec) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** 章の題（captions）と描画の実尺（scenes の actualSec）から [開始秒, 題] を作る */
export function chapterStarts(scenes, captions) {
  const starts = [];
  let t = 0;
  for (const scene of scenes) {
    if (isChapterScene(scene)) starts.push([t, captions[starts.length]]);
    if (typeof scene.actualSec !== 'number') throw new Error(`${scene.sceneId}: 実尺がない（音声付きで描画してから）`);
    t += scene.actualSec;
  }
  if (!starts.length || starts.length !== captions.length) throw new Error(`章の区切り画面の数（${starts.length}）が章の数（${captions.length}）と違う`);
  // YouTube のチャプターは 0:00 始まり・各10秒以上でないと表示されない。冒頭が10秒未満なら第1章を 0:00 にする
  if (starts[0][0] < 10) starts[0][0] = 0; else starts.unshift([0, 'はじめに']);
  starts.forEach(([at], i) => {
    const next = i + 1 < starts.length ? starts[i + 1][0] : t;
    if (Math.floor(next) - Math.floor(at) < 10) throw new Error(`チャプター ${clock(at)} が10秒未満`);
  });
  return starts;
}

/** 概要欄のチャプターの時刻だけを今の描画に合わせる。章題は変えない。章の行が無い概要欄はそのまま返す */
export function retimeChapters(description, scenes) {
  const lines = description.split('\n');
  const rows = lines.flatMap((line, i) => (CHAPTER_LINE.test(line) ? [i] : []));
  if (!rows.length) return description;
  const starts = chapterStarts(scenes, scenes.filter(isChapterScene).map(() => ''));
  if (starts.length !== rows.length) throw new Error(`概要欄のチャプター（${rows.length} 件）が描画の章（${starts.length} 件）と合わない。章を足した・消したときは概要欄の行も直す`);
  rows.forEach((row, i) => { lines[row] = lines[row].replace(/^\S+/, clock(starts[i][0])); });
  return lines.join('\n');
}
