import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { createHash } from 'node:crypto';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const digest = /^[a-f0-9]{64}$/;

// 画像の入力は図の文字（visual）と字幕（caption）。語り（narration）の直しだけでは画像を作り直さない（再監査にする・DN-1072）。
export function popSceneHash(scene) {
  return hash(JSON.stringify({ caption: scene.caption, visual: scene.visual }));
}

/** 語りの変更を見る別のハッシュ。画像は引き継ぎ、監査だけやり直す判定に使う */
export const popNarrationHash = (scene) => hash(JSON.stringify({ narration: scene.narration, sourceRef: scene.sourceRef }));

/** 2026-11-12 より前に記録された入力ハッシュ（語り・出典を含む）。採用済みの記録を無効にしないために受け入れる */
export const popSceneHashLegacy = (scene) => hash(JSON.stringify({ narration: scene.narration, caption: scene.caption, visual: scene.visual, sourceRef: scene.sourceRef }));

export const popSceneHashMatches = (scene, recorded) => recorded === popSceneHash(scene) || recorded === popSceneHashLegacy(scene);

function inside(root, path) {
  if (typeof path !== 'string' || !path || isAbsolute(path)) throw new Error('POP画像はリポジトリ相対パスで指定してください');
  const result = resolve(root, path);
  const rel = relative(root, result);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('POP画像のパスがリポジトリ外です');
  return result;
}

/** 一問一答のパックか。問題と答えの画面はデータから組むので、画像を作るのは表紙だけ。正本は quiz.json の有無 */
export const isQuizPack = (packDir) => existsSync(join(packDir, 'quiz.json'));

const CLOSING_ART = new Set(['recap', 'checklist', 'closing']);

/** 実画面の実演か。表紙より後ろが実画面の場面だけで、末尾に締めの型（まとめ・点検・次の行動）だけが続くもの */
export function isScreenDemoBoard(board) {
  const body = (board?.scenes ?? []).slice(1);
  let end = body.length;
  while (end > 0 && CLOSING_ART.has(body[end - 1].visual?.art?.type)) end -= 1;
  return end > 0 && body.slice(0, end).every((s) => s.visual?.art?.type === 'screen');
}

export const screenCaptureHash = (capture) => hash(JSON.stringify(capture));

/** 実画面の撮影記録（pop-image.json の screenCaptures）が今の撮り方と一致するか。local は画像の実体も照合する */
function checkScreenCaptures(root, pop, board, local) {
  for (const scene of board.scenes.filter((s) => s.visual?.art?.type === 'screen')) {
    const { capture, source } = scene.visual.art;
    const record = pop.screenCaptures?.[scene.sceneId];
    if (!capture?.path || !record || record.path !== capture.path || record.source !== source ||
        record.captureSha256 !== screenCaptureHash(capture) || !digest.test(record.sha256 ?? '')) {
      throw new Error(`${scene.sceneId}: 実画面の撮影記録（撮影元のパスと sha）が欠けているか古い。capture-demo-screens で撮り直す`);
    }
    const path = inside(root, source);
    if (local && hash(readFileSync(path)) !== record.sha256) throw new Error(`${scene.sceneId}: 実画面の画像が撮影記録の sha と違う`);
  }
}

/** CIではGit上の生成記録を検査。実画像はレンダー時に同じ契約でSHA照合する。 */
export function readLongformPopImages(root, packDir, storyboard, { local = false } = {}) {
  const contract = storyboard.imageDesign;
  const manifestPath = join(packDir, 'pop-image.json');
  let pop;
  try { pop = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch (error) {
    if (contract) throw new Error(`POP生成記録が読めません: ${error.message}`);
    return new Map();
  }
  // 一方だけ消してテンプレートへ戻す事故も止める。
  if (!contract && !pop.activeBodyRevision) return new Map();
  const quizCover = contract?.scope === 'cover' && isQuizPack(packDir);
  const screenCover = !quizCover && contract?.scope === 'cover' && contract.layout === 'screen-demo' && isScreenDemoBoard(storyboard);
  const coverOnly = quizCover || screenCover;
  if (quizCover && (contract.revision || pop.activeBodyRevision || !contract.coverRevision || contract.layout !== 'quiz')) {
    throw new Error('一問一答の画像指定は表紙だけ（scope: cover・layout: quiz・coverRevision）です');
  }
  if (screenCover) {
    if (contract.revision || pop.activeBodyRevision || !contract.coverRevision) {
      throw new Error('実画面の実演の画像指定は表紙だけ（scope: cover・layout: screen-demo・coverRevision）です');
    }
    checkScreenCaptures(root, pop, storyboard, local);
  }
  if (contract?.mode !== 'codex-pop' || (!coverOnly && contract.scope !== 'all-body') || contract.revision !== pop.activeBodyRevision) {
    throw new Error('storyboard.imageDesign と pop-image.activeBodyRevision が一致しません');
  }
  if (storyboard.format !== 'longform-16x9') throw new Error('本文POP画像は longform-16x9 用です');
  if (contract.coverRevision || pop.activeCoverRevision) {
    if (!contract.coverRevision || contract.coverRevision !== pop.activeCoverRevision) {
      throw new Error('POP表紙の改訂指定が一致しません');
    }
    const cover = pop.revisions?.[contract.coverRevision];
    const spec = JSON.parse(readFileSync(join(packDir, 'cover-design.json'), 'utf8')).covers?.longform;
    if (cover?.version !== 'pop-poster-v3' || cover.generation?.tool !== 'image_gen' || !cover.generation.prompt?.trim()) {
      throw new Error('POP表紙のCodex生成記録が必要です');
    }
    if (spec?.design !== 'pop-poster-v3' || !digest.test(cover.output?.sha256 ?? '') ||
        spec.approvedImage?.sha256 !== cover.output.sha256 || spec.approvedImage?.path !== cover.output.path) {
      throw new Error('POP表紙の採用画像が改訂記録と一致しません（旧表紙への逆戻り）');
    }
    inside(root, cover.output.path);
  }
  if (coverOnly) return new Map();
  const revision = pop.revisions?.[contract.revision];
  const diagramLed = contract.layout === 'diagram-led' || revision?.layout?.mode === 'diagram-led';
  if (diagramLed && (contract.layout !== 'diagram-led' || revision?.layout?.mode !== 'diagram-led')) {
    throw new Error('図解主体のレイアウト指定が一致しません');
  }
  const scenes = storyboard.scenes?.slice(1) ?? [];
  if (!scenes.length || !Array.isArray(revision?.images) || revision.images.length !== scenes.length) {
    throw new Error(`POP画像は表紙を除く全${scenes.length}場面分が必要です`);
  }
  const images = new Map();
  for (const scene of scenes) {
    const matches = revision.images.filter(x => x.sceneId === scene.sceneId);
    if (matches.length !== 1) throw new Error(`${scene.sceneId}: POP画像の欠落・重複`);
    const image = matches[0];
    if (diagramLed && (image.normalization?.mode !== 'full-frame-v1' || image.normalization.sourceSha256 !== image.generation?.output?.sha256)) {
      throw new Error(`${scene.sceneId}: 図解の全面採用記録が必要です（追加余白は禁止）`);
    }
    if (!popSceneHashMatches(scene, image.inputSha256)) throw new Error(`${scene.sceneId}: POP画像の原稿が古い`);
    if (image.generation?.tool !== 'image_gen' || !image.generation.prompt?.trim() || !image.generation.references?.length) {
      throw new Error(`${scene.sceneId}: Codex画像生成の指示・参照記録が必要です`);
    }
    for (const ref of [...image.generation.references, image.generation.output, image.output]) {
      if (!ref || !digest.test(ref.sha256)) throw new Error(`${scene.sceneId}: 画像SHAが不正`);
      inside(root, ref.path);
    }
    if (image.output.width !== 1920 || image.output.height !== 1080) throw new Error(`${scene.sceneId}: 採用画像は1920×1080が必要です`);
    if (local) {
      const path = inside(root, image.output.path);
      const real = realpathSync(path);
      inside(realpathSync(root), relative(realpathSync(root), real));
      const bytes = readFileSync(real);
      if (hash(bytes) !== image.output.sha256) throw new Error(`${scene.sceneId}: 採用画像SHA不一致`);
      // PNG IHDRを実検査。寸法の自己申告だけで合格にしない。
      if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || bytes.toString('ascii',12,16) !== 'IHDR' || bytes.readUInt32BE(16) !== 1920 || bytes.readUInt32BE(20) !== 1080) {
        throw new Error(`${scene.sceneId}: 採用PNGの実寸・形式が不正`);
      }
    }
    images.set(scene.sceneId, { ...image.output, ...(image.normalization ? { normalization: image.normalization, source: image.generation.output } : {}) });
  }
  return images;
}

/** 新規予約する通常動画の画面標準。旧テンプレートへの無指定フォールバックを公開入口で止める。 */
export function requirePopDiagramStandard(root, packDir) {
  const storyboard = JSON.parse(readFileSync(join(packDir, 'storyboard.json'), 'utf8'));
  const design = storyboard.imageDesign;
  const quiz = isQuizPack(packDir);
  const screen = !quiz && design?.layout === 'screen-demo' && isScreenDemoBoard(storyboard);
  const [scope, layout] = quiz ? ['cover', 'quiz'] : screen ? ['cover', 'screen-demo'] : ['all-body', 'diagram-led'];
  if (design?.mode !== 'codex-pop' || design.scope !== scope || design.layout !== layout || !design.coverRevision) {
    throw new Error('通常動画はPOP表紙＋全本文の図解主体画像を指定してください');
  }
  const images = readLongformPopImages(root, packDir, storyboard);
  if (!quiz && !screen && images.size !== storyboard.scenes.length - 1) throw new Error('図解の採用場面数が原稿と一致しません');
  const pop = JSON.parse(readFileSync(join(packDir, 'pop-image.json'), 'utf8'));
  const cover = pop.revisions[design.coverRevision];
  if (cover.normalization?.mode !== 'full-frame-v1' || cover.normalization.sourceSha256 !== cover.generation.output?.sha256 ||
      cover.output.width !== 1920 || cover.output.height !== 1080 || !cover.generation.references?.length) {
    throw new Error('POP表紙の全面採用・参照画像・1920×1080の記録が必要です');
  }
  return images;
}
