/**
 * shorts-factory.mjs — ショートの標準工程の決定的な部分（生成の計画・機械検査・採用・描画）。
 *
 * 通常動画と同じく、Codex の画像を ai-image-fidelity-auditor の ok が今の sha に付くまで採用しない。
 * 画面は表紙・論点ごとの図解・締めの全面画像で、旧テンプレートの定型カードは使わない。
 * 計画は shorts-design.json（論点の分割）と承認済みの台本から作り、語りは台本から変えない。
 * 承認・公開はここに無い。手順の正本: .claude/knowledge/reference/video-factory.md
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { examPalette, loadImageRules, usesDiagramLed } from './image-rules.mjs';
import { readDataset } from './dataset-io.mjs';
import { withDirLock } from './dir-lock.mjs';
import { readJson, writeJson } from './json-io.mjs';
import { shortsSlotFill } from './youtube-longform-audit.mjs';
import { loadRegistry as loadContentRegistry } from './content-registry.mjs';
import { listShortDesigns } from './youtube-longform-plan.mjs';
import { mediaPath } from './media-paths.mjs';
import { loadRegistry, qualificationShortLabel } from './qualification-registry.mjs';
import { subtitleChunks } from './video-subtitles.mjs';
import { narrationInput } from './video-narration-cache.mjs';
import { coverInputDigest } from './youtube-approved-cover.mjs';
import { fileRef, packDirOf, readPlan } from './video-factory.mjs';
import { audioProblems, readPolicy, speechSimilarity } from './video-publish-gate.mjs';
import { applyReadingDict } from './sns-common/reading-dict.mjs';
import { loadDriveManifest } from './drive-vault.mjs';
import { ensureVoicevox, readingOf } from './voicevox-engine.mjs';

export const DESIGN_FILE = 'shorts-design.json';
export const MIN_SECONDS = 20;
export const MAX_SECONDS = 60;
const rules = loadImageRules();
const { width: W, height: H, minWidth: MIN_WIDTH, bottomZone: BOTTOM_ZONE, frame: FRAME, bodyFrame: BODY_FRAME } = rules.formats.shorts;
const BOTTOM_STDEV_MIN = 3;
const SUBTITLE_SIZE = 80; // 74 では小さかった（2026-11-11・画面確認）。11 字×80px で左右の余白の内側に 1 行で収める
const SUBTITLE_CHARS = 11;
const SUBTITLE_MARGIN = 420; // 操作ボタンと重ならない高さ（動画ポリシーの Shorts の字幕位置）
const SPEAKER = 13;
const BANS = rules.textRule;
const TEACHER = `${rules.teacher.identity}${rules.teacher.body}`;
const CHARACTER = rules.references.character;

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const pop = (palette) => `${rules.popStyle}資格の色は${palette}。`;
const words = (text) => String(text ?? '').replace(/[\s、。,.]/g, '');
const inputOf = (value) => hash(JSON.stringify(value));

export const shortsPlanPath = (pack, key) => `.tmp/media/${pack}/work/factory/shorts-${key}.json`;
export const renderDirOf = (root, pack, key) => join(root, '.tmp/video-render', pack.split('/')[1], 'shorts', key);

function packContext(root, pack, key) {
  const dir = packDirOf(pack);
  const exam = pack.split('/')[0];
  const design = readJson(root, `${dir}/${DESIGN_FILE}`).shorts?.[key];
  if (!design) throw new Error(`${pack}: ${DESIGN_FILE} に ${key} が無い`);
  const board = readJson(root, `${dir}/storyboard.json`);
  const youtube = readJson(root, `${dir}/youtube.json`);
  const item = youtube.shorts?.find((s) => s.key === key);
  if (!item) throw new Error(`${pack}: youtube.json に ${key} が無い`);
  const scene = board.scenes.find((s) => s.sceneId === item.sceneId);
  if (!scene) throw new Error(`${key}: 場面が台本に無い (${item.sceneId})`);
  const covers = readJson(root, `${dir}/cover-design.json`);
  // 表紙の見出しと締めの語りは、台本（shorts-design.json）に書けばそちらを使う。cover-design.json・cta-design.json は
  // 通常動画の入力ハッシュ（longformInputHash）に入るので、公開済みの通常動画から派生させるときは書き換えない（DN-1001）
  const ownSpec = Array.isArray(design.headline);
  const spec = ownSpec ? { format: 'shorts', headline: design.headline } : covers.covers?.[key];
  if (!spec || spec.format !== 'shorts') throw new Error(`${key}: 台本に headline が無く、cover-design.json にも縦の表紙が無い`);
  const cta = design.cta ?? readJson(root, `${dir}/cta-design.json`).shorts?.narration;
  if (!cta) throw new Error(`${pack}: 台本に cta が無く、cta-design.json にも shorts の語りが無い`);
  return { dir, exam, design, board, youtube, item, scene, covers, spec, ownSpec, cta };
}

/** 台本の版。監査の記録を除いた中身の sha で、書き換えると監査は無効になる */
export const designDigest = ({ qa, ...design }) => inputOf(design);

/**
 * 語りの切り方の検査。sources が無ければ、論点ごとの語りをつなぐと承認済みの台本の場面に一致すること。
 * sources（台本の場面 id）があればショート用に書き直した語りで、事実が台本のその場面の中にあるかは台本の監査が見る（2026-11-11）
 */
export function narrationProblems(design, scene, ctx = null) {
  const issues = [];
  if (!String(design.hook ?? '').trim()) issues.push('hook が無い');
  if (!Array.isArray(design.beats) || !design.beats.length) issues.push('beats が空');
  else if (design.sources !== undefined) {
    if (!Array.isArray(design.sources) || !design.sources.length) issues.push('sources は台本の場面 id の配列');
    else if (ctx) for (const id of design.sources.filter((x) => !ctx.sceneIds.has(x))) issues.push(`sources: 台本に無い場面 ${id}`);
  } else if (words(design.beats.map((b) => b.narration).join('')) !== words(scene.narration)) issues.push('beats の語りが台本の場面と一致しない');
  return issues;
}

/** 型の台帳（config.youtube-shorts-formats）と、親の枠で使える型。設計の検査に渡す */
export function designContext(root, pack, board, key = null) {
  const plan = readDataset(root, 'config.channel-annual-plan');
  const slotOf = (p) => plan.entries.find((e) => e.publicationId === `${p}/youtube.longform` && e.action !== 'reuse')?.slot;
  const slot = plan.slots.find((s) => s.id === slotOf(pack));
  // 同じ枠のほかのショート。冒頭の形とコピーの技法が偏らないかを見る
  const siblings = slot ? listShortDesigns(root).filter((d) => slotOf(d.pack) === slot.id && !(d.pack === pack && d.key === key)).map((d) => {
    const design = readJson(root, `${packDirOf(d.pack)}/${DESIGN_FILE}`).shorts?.[d.key] ?? {};
    return { hook: design.hook, copy: design.copy ?? [], gesture: design.gesture };
  }) : [];
  return { formats: readDataset(root, 'config.youtube-shorts-formats'), slotTypes: slot?.shorts?.types ?? null, sceneIds: new Set(board.scenes.map((s) => s.sceneId)), siblings };
}

/** 冒頭の一文の形（台帳の hookForms を上から当てる） */
export const hookForm = (hook, forms) => forms.find((f) => new RegExp(f.pattern, 'u').test(String(hook ?? '').trim()))?.id ?? 'other';

/** 同じ枠で、冒頭の形とコピーの技法がそれぞれ半分を超えて同じにならないか（3 本以上の枠だけ見る） */
export function varietyProblems(design, ctx) {
  const all = [{ hook: design.hook, copy: design.copy ?? [], gesture: design.gesture }, ...(ctx.siblings ?? [])];
  if (all.length < 3) return [];
  const max = Math.ceil(all.length / 2);
  const issues = [];
  const form = hookForm(design.hook, ctx.formats.hookForms ?? []);
  const sameForm = all.filter((x) => hookForm(x.hook, ctx.formats.hookForms ?? []) === form).length;
  if (form !== 'other' && sameForm > max) issues.push(`冒頭の形「${ctx.formats.hookForms.find((f) => f.id === form)?.label ?? form}」が枠の ${all.length} 本中 ${sameForm} 本（半分まで）`);
  if (design.gesture) {
    const n = all.filter((x) => x.gesture === design.gesture).length;
    if (n > max) issues.push(`先生の仕草 ${design.gesture} が枠の ${all.length} 本中 ${n} 本（半分まで）`);
  }
  for (const id of design.copy ?? []) {
    const n = all.filter((x) => x.copy.includes(id)).length;
    if (n > max) issues.push(`コピーの技法 ${id} が枠の ${all.length} 本中 ${n} 本（半分まで）`);
  }
  return issues;
}

/** 型とコピーの技法の検査（2026-11-11・運営者の決定）。型は枠で使えるものだけ、技法は 2 つまで、締めは本編で分かることを言う */
export function typeProblems(design, ctx) {
  const issues = [];
  const type = ctx.formats.types.find((t) => t.id === design.type);
  if (!design.type) issues.push('type が無い（台帳 config.youtube-shorts-formats の型）');
  else if (!type) issues.push(`type が台帳に無い: ${design.type}`);
  else {
    if (ctx.slotTypes && !ctx.slotTypes.includes(type.id)) issues.push(`type ${type.id} はこの枠で使わない（枠の型: ${ctx.slotTypes.join('・')}）`);
    const n = design.beats?.length ?? 0;
    if (n < type.beats.min || n > type.beats.max) issues.push(`${type.label} の beats は ${type.beats.min}〜${type.beats.max} 個`);
  }
  // 紙を描く型は、紙に書く文字が決まっていること。無いと見出しの繰り返しや作り話の文字が入った（2026-11-12）
  // 1 問で確かめる型の問いは見出しの「？」で示し、表紙の紙に『？』の記号を足さない（2026-11-12・pose の『？』が台帳と食い違い、画面確認で落ちた）
  if (design.type === 'one-question' && /[？?]/.test(design.pose ?? '')) issues.push('pose に『？』がある（one-question の表紙は紙のまわりに『？』を足さない・cover.visual）');
  if (['before-after', 'one-question'].includes(design.type) && !paperText(design)) issues.push('coverPaper が要る（表紙の紙に書く悪い例・問題文の一文。sources の場面の語だけ）');
  const gestures = ctx.formats.gestures ?? [];
  if (gestures.length && !design.gesture) issues.push('gesture が無い（台帳の gestures から先生の仕草を 1 つ選ぶ）');
  else if (design.gesture && !gestures.some((g) => g.id === design.gesture)) issues.push(`gesture が台帳に無い: ${design.gesture}`);
  const copy = design.copy ?? [];
  if (!Array.isArray(copy) || copy.length > 2) issues.push('copy はコピーの技法の id の配列で 2 つまで');
  else for (const id of copy.filter((x) => !ctx.formats.copy.some((c) => c.id === x))) issues.push(`copy が台帳に無い: ${id}`);
  if ([...String(design.hook ?? '')].length > ctx.formats.rules.hookMaxChars) issues.push(`hook が ${ctx.formats.rules.hookMaxChars} 字を超える`);
  if (design.cta !== undefined && !String(design.cta).includes('本編')) issues.push('cta は本編で何が分かるかを言う（例: 残りの 2 つは本編で）');
  // 本文の最後の語りにも「〜は本編で」を入れると、締めと 2 回続けて読まれる（2026-11-12・2 本）
  if (/本編で/u.test(design.beats?.at(-1)?.narration ?? '')) issues.push('本文の最後の語りに「本編で」を入れない（締めの cta と重なって 2 回読まれる）');
  issues.push(...varietyProblems(design, ctx));
  return issues;
}

/** 画像の生成前に止める台本の機械検査。語りの一致に加え、1 本に載せられる形かを見る。ctx があれば型も見る */
export function designProblems(design, scene, ctx = null) {
  const issues = [...narrationProblems(design, scene, ctx), ...(ctx ? typeProblems(design, ctx) : [])];
  if ([...String(design.hook ?? '')].length > 40) issues.push('hook が 40 字を超える');
  if (!String(design.pose ?? '').trim()) issues.push('pose が無い');
  if (design.headline !== undefined && (!Array.isArray(design.headline) || design.headline.length < 1 || design.headline.length > 3 || design.headline.some((l) => [...String(l ?? '')].length < 2 || [...String(l)].length > 10))) issues.push('headline は 1〜3 行・各 2〜10 字');
  // 締めは短く。旧工程は 30 秒のうち約 18 秒が締めの画面だった
  if (design.cta !== undefined && ([...String(design.cta)].length < 6 || [...String(design.cta)].length > 20)) issues.push('cta は 6〜20 字');
  if (Array.isArray(design.beats) && (design.beats.length < 2 || design.beats.length > 4)) issues.push('beats は 2〜4 個');
  for (const [i, beat] of (design.beats ?? []).entries()) {
    if ([...String(beat.heading ?? '')].length < 2 || [...String(beat.heading ?? '')].length > 18) issues.push(`beats[${i}]: heading は 2〜18 字`);
    if (!String(beat.diagram ?? '').trim()) issues.push(`beats[${i}]: diagram が無い`);
  }
  return issues;
}

/** 台本の監査の判定を、今の台本の中身に付ける */
export function recordScriptQa(root, pack, key, { verdict, by, reason, now }) {
  if (!['pass', 'fail'].includes(verdict) || !by || String(reason ?? '').length < 8) throw new Error('判定は pass/fail・担当・8 字以上の理由が要る');
  const { dir, design, scene, board } = packContext(root, pack, key);
  const problems = designProblems(design, scene, designContext(root, pack, board, key));
  if (verdict === 'pass' && problems.length) throw new Error(`${key}: 機械検査が先に通らない: ${problems.join('・')}`);
  const file = readJson(root, `${dir}/${DESIGN_FILE}`);
  file.shorts[key].qa = { verdict, by, reason, digest: designDigest(design), checkedAt: now };
  writeJson(root, `${dir}/${DESIGN_FILE}`, file);
  return file.shorts[key].qa;
}

const coverPrompt = (design, spec, label, palette, type = null, gesture = null) => [
  `添付は採用済みの全面POP動画表紙の意匠と先生キャラクターの同一性の参照です。新規の日本語YouTube Shorts表紙を作る。${FRAME}`,
  pop(palette), '黄色と白の極太文字。',
  // 型のあるショートは肩書きの帯を入れない（概要欄の制作表記で伝える・2026-11-11 運営者の決定）
  // 見出しの行に『』の引用が入ると区切りの『』と混ざり、引用が行ごとに割れた（2026-11-11）。型のある表紙は行を〈〉で区切る（〈〉は描かない）
  type ? `上部に『${label}』。最も大きく見出しを ${spec.headline.length} 行で書く: ${spec.headline.map((l, i) => `${i + 1} 行目〈${l}〉`).join('、')}（〈〉は行の区切りで描かない。行の中の『』はそのまま描く）。肩書きの帯や制作者名は書かない。` : `上部に『${label}』、最も大きく${spec.headline.map((l) => `『${l}』`).join('')}、小さな黄色帯に『${spec.pop?.authority ?? '総監が制作'}』。`,
  // 型ごとの表紙の図（台帳 config.youtube-shorts-formats の types[].cover・2026-11-11）。見出しは端で切らない（2 枚が右端で切れた）
  // 描くものだけを書く（禁止の語を書くと生成がその記号を描きがち・2026-11-11）。置き場所は数字で書く（割合では端まで広げた）
  ...(type ? [`表紙の型は「${type.label}」。${type.cover.visual}。${paperText(design) && ['before-after', 'one-question'].includes(type.id) ? `紙には『${paperText(design)}』とだけ書き、紙の上はその文字のほかは白い紙のまま。` : ''}${TEXT_BOX}見出しと紙は画面の上から 60% までに置く（下は字幕が載る）。見出しと紙には指定した文字だけを描き、文字のほかの線・記号・図形は足さない。`] : []),
  `先生を大きく（腰から上、顔が画面の幅の2割以上）描く。${gesture ? `仕草は「${gesture.label}」: ${gesture.pose}。` : ''}${design.pose}`, TEACHER, BANS,
].join(' ');
const bodyPrompt = (beat, index, label, palette) => [
  `添付は意匠の参照のみ（構図と文字はまねない）。新規の縦長学習画面。${FRAME}`,
  pop(palette), `図を画面の主役にする。${BODY_FRAME} 白いカードの箇条書きにしない。人物なし。`,
  // 番号が見出しに続いて読めた（『1』『月だけの工期』→「1月だけ」・2026-11-11）。番号は丸で囲んで見出しと離す
  `一番上に資格名の小さなラベル『${label}』。見出しの左上に、丸で囲んだ小さな番号『${index + 1}』を見出しと離して置き、その下に見出し『${beat.heading}』。`,
  // 図に書いていない部品（動画プレーヤーのボタンなど）を足した（2026-11-12）。描くものを図の指示だけに絞る
  `図: ${beat.diagram} 画面に描くのは、この図の指示にあるものと見出し・ラベルだけ。`, BANS,
].join(' ');
// 文字の置き場所（1080×1920 の座標）。見出しは横 110〜970px の枠に中央揃えで入れ、入らなければ字を小さくする
const TEXT_BOX = '見出しの文字は横 110〜970px（画面の中央 80%）の枠の中に中央揃えで置き、枠からはみ出す行は字を小さくするか折り返す。枠の左右（0〜110px と 970〜1080px）には文字を置かず背景だけにする。';
/** 表紙の紙に書く悪い例・問題文。見出しの『』か、冒頭の「」『』から取る */
export function paperText(design) {
  // 台本に紙の文字（coverPaper）があればそれ。無ければ見出しの『』か冒頭の「」『』から取る
  if (String(design.coverPaper ?? '').trim()) return String(design.coverPaper).trim();
  const headline = (design.headline ?? []).join('');
  return headline.match(/『([^』]+)』/u)?.[1] ?? String(design.hook ?? '').match(/[「『]([^」』]+)[」』]/u)?.[1] ?? null;
}
/** 締めの画面の文字。型のあるショートは締めの語りに合わせる（「残りの直し方は本編で。」→『残りの直し方は』『本編で』・2026-11-11） */
export function ctaLines(cta) {
  const topic = String(cta ?? '').replace(/[。．]$/u, '').replace(/は?本編で$/u, '').trim();
  return topic ? [`${topic}は`, '本編で'] : ['本編で'];
}
const typedCtaPrompt = (label, palette, cta) => [
  `添付は全面POPの意匠と先生キャラクターの同一性の参照です。新規の日本語YouTube Shorts締め画面。${FRAME}`,
  // 何が分かるか（語りの前半）は字幕で出る。画面の大きな文字は語りの結び『本編で』だけにする（長い行が端まで広がって 4 本が落ちた・2026-11-12）
  pop(palette), `大きく『本編で』、その下に小さく『関連動画から』と下向きの矢印。${TEXT_BOX}先生が大きく腰から上で、手のひらで矢印を示す。先生の胴体は画面の下端まで途切れず続け、途中で水平に切って下に背景を見せない。`,
  TEACHER, `資格名『${label}』は書かない。下端に無地帯を作らない。`, BANS,
].join(' ');
const ctaPrompt = (label, palette) => [
  `添付は全面POPの意匠と先生キャラクターの同一性の参照です。新規の日本語YouTube Shorts締め画面。${FRAME}`,
  pop(palette), '大きく2行で『詳しい解説は』『関連動画へ』、下向きの矢印を添える。先生が大きく腰から上で、手のひらで矢印を示す。先生の胴体は画面の下端まで途切れず続け、途中で水平に切って下に背景を見せない（2026-11-10・締め 6 枚中 3 枚が腰で切れた）。',
  TEACHER, `資格名『${label}』は書かない。下端に無地帯を作らない。`, BANS,
].join(' ');

/** 親の通常動画が公開・予約に進んでいないか、ショートの上限に空きがなければ止める。無駄な生成を計画の時点で防ぐ */
export function assertInSlot(root, pack, key) {
  const plan = readDataset(root, 'config.channel-annual-plan');
  const designs = listShortDesigns(root).filter((d) => !(d.pack === pack && d.key === key));
  const { errors } = shortsSlotFill(plan, [...designs.map((d) => ({ ...d, stocked: true })), { pack, key }], loadContentRegistry(root).publications);
  if (errors.length) throw new Error(errors.join(' / '));
}

// 型のあるショート（2026-11-11 以降）は、型の表紙の図と語りに合わせた締めの文字が画像に入るので入力に型を足す。型の無い既存のショートの入力は変えない
// 仕草（gesture）を持つショートは ✕ と肩書きの帯をやめた表紙（2026-11-11）。入力を変えて作り直させる
const coverInput = (spec, design) => inputOf(design.gesture ? [spec.headline, design.hook, design.pose, design.type, design.gesture, 'cover-no-badge', ...(design.coverPaper ? [design.coverPaper] : [])] : design.type ? [spec.headline, design.hook, design.pose, design.type] : [spec.headline, design.hook, design.pose]);
const gestureOf = (root, design) => (design.gesture ? readDataset(root, 'config.youtube-shorts-formats').gestures?.find((g) => g.id === design.gesture) ?? null : null);
const ctaInput = (cta, design) => inputOf(design.type ? [cta, 'cta-honpen'] : [cta]);
const typeOf = (root, design) => (design.type ? readDataset(root, 'config.youtube-shorts-formats').types.find((t) => t.id === design.type) ?? null : null);

/** 作業の計画を作る。入力が同じ項目は生成済みの画像と判定を引き継ぐ。 */
export function buildShortPlan(root, pack, key, { date, refs = fileRef } = {}) {
  if (!/^\d{8}$/.test(date ?? '')) throw new Error('date は YYYYMMDD');
  const { exam, design, scene, spec, cta, board } = packContext(root, pack, key);
  if (usesDiagramLed(exam, root)) throw new Error(`${exam}: POP のショート工程の対象外（diagram-led の手順を使う）`);
  const palette = examPalette(exam, root);
  // 型が入る前（2026-11-11 より前）に台本の監査を通したショートは、型を求めずに作り直せる
  const problems = designProblems(design, scene, design.type || !design.qa ? designContext(root, pack, board, key) : null);
  if (problems.length) throw new Error(`${key}: ${problems.join('・')}`);
  if (design.qa?.verdict !== 'pass' || design.qa.digest !== designDigest(design)) throw new Error(`${key}: 今の台本の監査 pass が無い。record-script-qa を先に行う`);
  assertInSlot(root, pack, key);
  const label = qualificationShortLabel(loadRegistry(root), exam);
  const people = [refs(root, CHARACTER), ...(spec.approvedImage?.path && existsSync(join(root, spec.approvedImage.path)) ? [refs(root, spec.approvedImage.path)] : [])];
  const beatRefs = [refs(root, CHARACTER)];
  // 参照画像を揃えてから排他する。生成や監査の記録が同時に書いた結果を、読んだ時点の計画で消さない（DN-1571）
  return withDirLock(join(root, shortsPlanPath(pack, key)), () => {
    const prior = new Map((readPlan(root, pack, shortsPlanPath(pack, key))?.items ?? []).map((i) => [i.id, i]));
    // 入力が同じ項目は画像と判定を引き継ぐ。生成の指示と参照は今の決まりから組み直す（共通の指示を直したら、次の作り直しから効く）
    const keep = (item) => (prior.get(item.id)?.inputSha256 === item.inputSha256 ? { ...item, ...prior.get(item.id), basePrompt: item.basePrompt, references: item.references } : item);
    const base = { attempts: 0, raw: null, audit: null };
    const items = [
      keep({ ...base, id: 'cover', kind: 'cover', narration: design.hook, inputSha256: coverInput(spec, design), basePrompt: coverPrompt(design, spec, label, palette, typeOf(root, design), gestureOf(root, design)), references: people }),
      ...design.beats.map((beat, i) => keep({ ...base, id: `scene-${String(i + 1).padStart(3, '0')}`, kind: 'body', narration: beat.narration, inputSha256: inputOf([beat.narration, beat.heading, beat.diagram]), basePrompt: bodyPrompt(beat, i, label, palette), references: beatRefs })),
      keep({ ...base, id: 'cta', kind: 'cta', narration: cta, inputSha256: ctaInput(cta, design), basePrompt: design.type ? typedCtaPrompt(label, palette, cta) : ctaPrompt(label, palette), references: people }),
    ];
    const plan = { schemaVersion: 1, pack, key, revision: `shorts-pop-${key}-${date}`, items };
    writeJson(root, shortsPlanPath(pack, key), plan);
    return plan;
  });
}

/** 目で見る前の機械検査。比率・解像度と、下端の無地帯を見る。空なら合格。 */
export async function inspectShortImage(bytes) {
  const meta = await sharp(bytes).metadata();
  const issues = [];
  if (!meta.width || meta.width < MIN_WIDTH) issues.push(`解像度が足りない（${meta.width}×${meta.height}）`);
  if (Math.abs(meta.width / meta.height / (9 / 16) - 1) > 0.005) issues.push(`9:16 ではない（${meta.width}×${meta.height}）`);
  if (issues.length) return issues;
  const stdev = async (image) => (await sharp(await image.greyscale().png().toBuffer()).stats()).channels[0].stdev;
  if (await stdev(sharp(bytes)) < 5) issues.push('全面がほぼ単色');
  const height = Math.floor(meta.height * BOTTOM_ZONE);
  const zone = await stdev(sharp(bytes).extract({ left: 0, top: meta.height - height, width: meta.width, height }));
  if (zone < BOTTOM_STDEV_MIN) issues.push(`下端が無地の帯になっている（ばらつき ${zone.toFixed(1)}）`);
  return issues;
}

/** ok の判定が揃った計画を採用する。入力が変わった項目・判定の無い項目があれば何も書かない。 */
export async function adoptShort(root, pack, key, { now }) {
  const plan = readPlan(root, pack, shortsPlanPath(pack, key));
  if (!plan) throw new Error(`${pack}/${key}: 先に plan を作る`);
  const current = buildShortPlanInputs(root, pack, key);
  const stale = plan.items.filter((i) => current.get(i.id) !== i.inputSha256).map((i) => i.id);
  if (stale.length || current.size !== plan.items.length) throw new Error(`入力が変わった項目がある（plan から作り直す）: ${stale.join(', ')}`);
  const unaudited = plan.items.filter((i) => !i.raw || i.audit?.verdict !== 'ok' || i.audit.sha !== i.raw.sha256).map((i) => i.id);
  if (unaudited.length) throw new Error(`監査の ok が無い項目がある: ${unaudited.join(', ')}`);

  const { dir, covers, spec, ownSpec, item: short } = packContext(root, pack, key);
  const pubId = `${pack}/youtube.short.${key}`;
  const images = [];
  for (const item of plan.items) {
    const raw = readFileSync(join(root, item.raw.path));
    if (hash(raw) !== item.raw.sha256) throw new Error(`${item.id}: 原本の sha が違う`);
    const output = await sharp(raw).resize(W, H, { fit: 'fill' }).png({ palette: true, quality: 92, effort: 9 }).toBuffer();
    const sha256 = hash(output);
    const path = mediaPath({ pubId, role: item.id, sha256, ext: 'png' });
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), output);
    images.push({
      role: item.id, inputSha256: item.inputSha256, narration: item.narration,
      generation: { tool: 'image_gen', prompt: item.prompt ?? item.basePrompt, references: item.references, output: item.raw, generatedAt: now },
      output: { path, sha256, width: W, height: H }, normalization: { mode: 'full-frame-v1', sourceSha256: item.raw.sha256 },
      review: { status: 'ai-reviewed', checkedAt: now, by: item.audit.by, reason: item.audit.reason },
    });
  }
  const popFile = join(root, dir, 'pop-image.json');
  const record = existsSync(popFile) ? JSON.parse(readFileSync(popFile, 'utf8')) : {};
  record.revisions ??= {};
  record.revisions[plan.revision] = { version: 'pop-poster-v3-shorts', publicationId: pubId, key, sceneId: short.sceneId, images };
  record.activeShorts = { ...record.activeShorts, [key]: plan.revision };
  writeJson(root, `${dir}/pop-image.json`, record);
  if (!ownSpec) {
    const coverOutput = images[0].output;
    const { approvedImage: _old, ...rest } = spec;
    const input = { ...rest, design: 'pop-poster-v3' };
    covers.covers[key] = { ...input, approvedImage: { path: coverOutput.path, sha256: coverOutput.sha256, specSha256: coverInputDigest(input) } };
    writeJson(root, `${dir}/cover-design.json`, covers);
  }
  return { pack, key, revision: plan.revision, images: images.length };
}

function buildShortPlanInputs(root, pack, key) {
  const { design, spec, cta } = packContext(root, pack, key);
  return new Map([
    ['cover', coverInput(spec, design)],
    ...design.beats.map((b, i) => [`scene-${String(i + 1).padStart(3, '0')}`, inputOf([b.narration, b.heading, b.diagram])]),
    ['cta', ctaInput(cta, design)],
  ]);
}

const assTime = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;

export function buildAss(segments) {
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Noto Sans JP,${SUBTITLE_SIZE},&H00FFFFFF,&H000000FF,&H00000000,&H98000000,1,0,0,0,100,100,0,0,3,3,0,2,64,64,${SUBTITLE_MARGIN},1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;
  const lines = [];
  for (const { text, start, duration } of segments) {
    const chunks = subtitleChunks(text, SUBTITLE_CHARS);
    const total = [...text].length || 1;
    let at = start;
    chunks.forEach((chunk, index) => {
      const end = index === chunks.length - 1 ? start + duration : at + duration * ([...chunk].length / total);
      lines.push(`Dialogue: 0,${assTime(at)},${assTime(end)},Default,,0,0,0,,${chunk}`);
      at = end;
    });
  }
  return `${header}\n${lines.join('\n')}\n`;
}

/** 採用画像と語りから完成動画を作り、youtube.json の sha と採用記録の動画 sha を更新する。 */
export async function renderShort(root, pack, key, { refs = fileRef, log = () => {} } = {}) {
  const { dir, youtube, item } = packContext(root, pack, key);
  const popFile = `${dir}/pop-image.json`;
  const record = readJson(root, popFile);
  const revision = record.revisions?.[record.activeShorts?.[key]];
  if (!revision) throw new Error(`${key}: 採用した画像が無い。adopt を先に行う`);
  const { composeStaticSlidesVideo, probeDuration } = await import(pathToFileURL(join(root, 'scripts/lib/ffmpeg-compose.mjs')).href);
  const { synthesize } = await import(pathToFileURL(join(root, 'scripts/lib/sns-common/tts-client.mjs')).href);
  const out = renderDirOf(root, pack, key);
  const work = join(out, 'work');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });

  const segments = [];
  let start = 0;
  for (const image of revision.images) {
    refs(root, image.output.path);
    const abs = join(root, image.output.path);
    if (hash(readFileSync(abs)) !== image.output.sha256) throw new Error(`${image.role}: 採用画像の sha が違う`);
    const input = narrationInput(image.narration, SPEAKER);
    const wav = join(work, `${image.role}.wav`);
    writeFileSync(wav, Buffer.from(await synthesize({ text: input.text, speaker: SPEAKER })));
    const duration = await probeDuration(wav);
    segments.push({ role: image.role, text: image.narration, spoken: input.text, png: abs, wav, start, duration });
    start += duration;
  }
  const assPath = join(out, 'subtitles.ass');
  writeFileSync(assPath, buildAss(segments), 'utf8');
  const video = join(out, 'shorts.mp4');
  await composeStaticSlidesVideo({ pngPaths: segments.map((s) => s.png), wavPaths: segments.map((s) => s.wav), assPath, outPath: video });
  const durationSeconds = await probeDuration(video);
  if (durationSeconds < MIN_SECONDS || durationSeconds > MAX_SECONDS) throw new Error(`${key}: 尺が ${MIN_SECONDS}〜${MAX_SECONDS} 秒の外 (${durationSeconds.toFixed(2)})`);
  const thumbnail = join(out, 'thumbnail.png');
  copyFileSync(segments[0].png, thumbnail);

  // 画面確認の材料。字幕込みの各画面を幅 360px で並べる（判定はこの動画の sha に付ける）
  const frames = segments.map((s, i) => {
    const frame = join(work, `frame-${i}.png`);
    const run = spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(s.start + s.duration / 2), '-i', video, '-frames:v', '1', '-vf', 'scale=360:-1', frame]);
    if (run.status !== 0) throw new Error(`${s.role}: 確認用の画面を切り出せない`);
    return frame;
  });
  const sheet = join(out, 'frames.png');
  const stacked = spawnSync('ffmpeg', ['-y', '-v', 'error', ...frames.flatMap((f) => ['-i', f]), '-filter_complex', `hstack=${frames.length}`, sheet]);
  if (stacked.status !== 0) throw new Error('確認用の一覧を作れない');

  const videoSha = hash(readFileSync(video));
  const thumbnailSha = hash(readFileSync(thumbnail));
  writeFileSync(join(out, 'meta.json'), `${JSON.stringify({
    title: item.title, description: item.description, tags: item.tags, categoryId: item.categoryId, privacyStatus: 'private', publishAt: item.publishAt,
    sourcePackId: pack.split('/')[1], sourceUrl: null, durationSeconds, derivedFrom: 'video-pack', relatedVideoKey: 'longform',
  }, null, 2)}\n`);
  item.sha256 = videoSha;
  item.thumbnailSha256 = thumbnailSha;
  // CI へ渡す private R2 の置き場（stage-youtube が使う・check-youtube-shorts が形を見る）。描画の段で決める（2026-11-12・型の台帳のショートに無く CI が赤だった）
  item.r2Key = `video/render/${pack.split('/')[1]}/shorts/${key}/shorts.mp4`;
  item.thumbnailR2Key = `video/render/${pack.split('/')[1]}/shorts/${key}/thumbnail.png`;
  writeJson(root, `${dir}/youtube.json`, youtube);
  revision.render = { videoSha256: videoSha, durationSeconds, speaker: SPEAKER, sceneCount: segments.length };
  delete revision.screenReview; // 動画が変わったら画面確認・音声の検査・在庫はやり直す
  delete revision.audio;
  delete revision.stock;
  writeJson(root, popFile, record);
  log(`${key}: ${durationSeconds.toFixed(2)}s sha256=${videoSha}`);
  return { video, sheet, durationSeconds, videoSha, spoken: segments.map((s) => s.spoken) };
}

/** 画面確認の判定を、今の完成動画の sha に付ける。 */
export function recordScreenReview(root, pack, key, { verdict, by, reason, now }) {
  if (!['pass', 'fail'].includes(verdict) || !by || String(reason ?? '').length < 8) throw new Error('判定は pass/fail・担当・8 字以上の理由が要る');
  const { dir, item } = packContext(root, pack, key);
  const record = readJson(root, `${dir}/pop-image.json`);
  const revision = record.revisions?.[record.activeShorts?.[key]];
  if (!revision?.render || revision.render.videoSha256 !== item.sha256) throw new Error(`${key}: 描画の記録が今の動画と合わない`);
  revision.screenReview = { verdict, by, reason, videoSha256: item.sha256, checkedAt: now };
  writeJson(root, `${dir}/pop-image.json`, record);
  return revision.screenReview;
}

const activeRevision = (root, dir, key) => {
  const record = readJson(root, `${dir}/pop-image.json`);
  return { record, revision: record.revisions?.[record.activeShorts?.[key]] };
};

/** 音声の機械検査。場面ごとの音声を文字起こしし、読み仮名で台本と比べる（全編を一度に渡すと途中を飛ばす）。 */
export async function checkShortAudio(root, pack, key) {
  const { dir } = packContext(root, pack, key);
  const { record, revision } = activeRevision(root, dir, key);
  if (!revision?.render) throw new Error(`${key}: 描画の記録が無い`);
  const policy = readPolicy(root);
  const model = policy.audio.model.replace(/^~/, homedir());
  if (!existsSync(model)) throw new Error(`検査不成立: 文字起こしのモデルが無い: ${model}`);
  const out = renderDirOf(root, pack, key);
  const wavs = revision.images.map((image) => join(out, 'work', `${image.role}.wav`));
  const missing = wavs.filter((wav) => !existsSync(wav));
  if (missing.length) throw new Error(`${key}: 場面の音声が無い。render をやり直す`);
  const mono = wavs.map((wav) => {
    const file = wav.replace(/\.wav$/, '.16k.wav');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-ar', '16000', '-ac', '1', file]);
    return file;
  });
  execFileSync('whisper-cli', ['-m', model, '-l', policy.audio.language, '-nt', '-otxt', ...mono.flatMap((f) => ['-f', f])], { stdio: 'ignore' });
  const heard = mono.map((f) => readFileSync(`${f}.txt`, 'utf8')).join('。').replace(/\s+/g, '、');
  const expected = revision.images.map((image) => image.narration).join('');
  const video = join(out, 'shorts.mp4');
  const volume = spawnSync('ffmpeg', ['-hide_banner', '-i', video, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const streams = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', video], { encoding: 'utf8' })).streams;
  const seconds = (type) => Number(streams.find((x) => x.codec_type === type)?.duration);
  const engine = await ensureVoicevox();
  const similarity = await Promise.all([readingOf(applyReadingDict(expected)), readingOf(heard)])
    .then(([a, b]) => Number(speechSimilarity(a, b).toFixed(3))).finally(() => engine?.kill());
  revision.audio = {
    videoSha256: revision.render.videoSha256, similarity, maxVolumeDb: Number(/max_volume: (-?[\d.]+) dB/.exec(volume)?.[1]),
    durationGapSec: Number(Math.abs(seconds('video') - seconds('audio')).toFixed(1)),
  };
  writeJson(root, `${dir}/pop-image.json`, record);
  return { ...revision.audio, problems: audioProblems(revision.audio, revision.render.videoSha256, policy) };
}

const pubDir = (pack, key) => `.tmp/media/${pack}/youtube.short.${key}`;
const sheetPath = (pack, key) => `.tmp/shorts-stock/${pack.replace('/', '__')}__${key}.png`;

function mediaVault(root, pack, extra) {
  const run = spawnSync(process.execPath, ['scripts/storage/drive-vault-sync.mjs', '--group', 'content-media', '--path', `.tmp/media/${pack}/`, ...extra], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`Drive の処理が失敗: ${(run.stderr || run.stdout).trim().split('\n').slice(-3).join(' / ')}`);
}

const VERIFY_ATTEMPTS = 8;
const VERIFY_WAIT_MS = 30_000;
const defaultWait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** Drive のクラウド同期は保存の直後には終わらない。待って照合し直す。通らなければ手元を消さずに止める */
export async function verifyInCloud(root, pack, { log = () => {}, wait = defaultWait, verify = () => mediaVault(root, pack, ['--verify', '--deep', '--cloud']) } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try { return verify(); } catch (error) {
      if (attempt >= VERIFY_ATTEMPTS) throw new Error(`Drive の同期を待ちきれなかった。手元は消していない。もう一度 stock を実行する: ${error.message}`);
      log(`クラウドの同期を待つ（${attempt}/${VERIFY_ATTEMPTS}）`);
      await wait(VERIFY_WAIT_MS);
    }
  }
}

/** 完成物を Drive の在庫へ入れ、クラウドの照合が通ってから手元を消す。確認用の一覧だけ手元に残す。 */
export async function stockShort(root, pack, key, { now, log = () => {}, wait = defaultWait } = {}) {
  const { dir, item } = packContext(root, pack, key);
  const { record, revision } = activeRevision(root, dir, key);
  if (!revision?.render || revision.render.videoSha256 !== item.sha256) throw new Error(`${key}: 描画の記録が今の動画と合わない`);
  if (revision.screenReview?.verdict !== 'pass' || revision.screenReview.videoSha256 !== item.sha256) throw new Error(`${key}: 今の動画の画面確認 pass が無い`);
  const problems = audioProblems(revision.audio, item.sha256, readPolicy(root));
  if (problems.length) throw new Error(`${key}: 音声の検査: ${problems.join('・')}`);
  const pubId = `${pack}/youtube.short.${key}`;
  const out = renderDirOf(root, pack, key);
  const place = (from, role, ext) => {
    const bytes = readFileSync(from);
    const sha256 = hash(bytes);
    const path = mediaPath({ pubId, role, sha256, ext });
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), bytes);
    return { path, sha256 };
  };
  const video = place(join(out, 'shorts.mp4'), 'video', 'mp4');
  if (video.sha256 !== item.sha256) throw new Error(`${key}: 動画の実体が youtube.json の sha と違う`);
  const frames = place(join(out, 'frames.png'), 'frames', 'png');
  const subtitles = place(join(out, 'subtitles.ass'), 'subtitles', 'ass');
  const originals = revision.images.flatMap((image) => {
    const raw = image.generation?.output;
    if (!raw || !existsSync(join(root, raw.path))) return [];
    const kept = place(join(root, raw.path), `raw-${image.role}`, 'png');
    // 作業フォルダの原本は在庫のあとに消すので、記録は在庫に写した原本を指す（指したままだと参照の欠けになる・2026-11-10）
    if (kept.sha256 === raw.sha256) image.generation.output = { ...raw, path: kept.path };
    return [kept];
  });
  mediaVault(root, pack, ['--commit']);
  log('Drive へ保存した');
  await verifyInCloud(root, pack, { log, wait });
  log('クラウドの照合が通った');
  revision.stock = {
    video, frames, subtitles, originals, thumbnail: { path: revision.images[0].output.path, sha256: revision.images[0].output.sha256 },
    savedAt: now, cloudVerified: true,
  };
  writeJson(root, `${dir}/pop-image.json`, record);

  mkdirSync(join(root, '.tmp/shorts-stock'), { recursive: true });
  copyFileSync(join(root, frames.path), join(root, sheetPath(pack, key)));
  const { entries } = loadDriveManifest();
  const media = join(root, pubDir(pack, key));
  let removed = 0;
  for (const name of readdirSync(media)) {
    if (!entries[`${pubDir(pack, key)}/${name}`]) continue; // 台帳に無いものは消さない
    rmSync(join(media, name));
    removed += 1;
  }
  rmSync(out, { recursive: true, force: true });
  for (const image of revision.images) if (image.generation?.output) rmSync(join(root, image.generation.output.path), { force: true });
  return { pack, key, video: video.path, removed, sheet: sheetPath(pack, key) };
}

/** 在庫を Drive から手元へ戻し、sha を照合する。 */
export function restoreShort(root, pack, key) {
  const { dir } = packContext(root, pack, key);
  const { revision } = activeRevision(root, dir, key);
  if (!revision?.stock) throw new Error(`${key}: 在庫に入っていない`);
  const run = spawnSync(process.execPath, ['scripts/storage/drive-vault-sync.mjs', '--pull', '--path', `${pubDir(pack, key)}/`, '--commit'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`Drive から戻せない: ${(run.stderr || run.stdout).trim().split('\n').slice(-3).join(' / ')}`);
  for (const file of [revision.stock.video, revision.stock.thumbnail, revision.stock.frames]) {
    if (!existsSync(join(root, file.path)) || hash(readFileSync(join(root, file.path))) !== file.sha256) throw new Error(`${file.path}: 戻した実体の sha が違う`);
  }
  return { pack, key, video: revision.stock.video.path, thumbnail: revision.stock.thumbnail.path };
}

/** 1 本の工程の位置。台帳を別に持たず、原稿と採用の記録から毎回作る */
export function shortStage(root, pack, key) {
  const dir = packDirOf(pack);
  const designFile = join(root, dir, DESIGN_FILE);
  const design = existsSync(designFile) ? readJson(root, `${dir}/${DESIGN_FILE}`).shorts?.[key] : null;
  if (!design) return 'no-design';
  if (design.qa?.verdict !== 'pass' || design.qa.digest !== designDigest(design)) return 'script-qa';
  const { revision } = activeRevision(root, dir, key);
  if (!revision) return 'images';
  if (!revision.render) return 'render';
  if (revision.screenReview?.verdict !== 'pass' || revision.screenReview.videoSha256 !== revision.render.videoSha256) return 'review';
  if (revision.audio?.videoSha256 !== revision.render.videoSha256) return 'audio';
  return revision.stock?.cloudVerified && revision.stock.video.sha256 === revision.render.videoSha256 ? 'stocked' : 'stock';
}

/** POP のショートの対象を資格ごとに並べる */
export function shortsStatus(root, { exam } = {}) {
  const base = join(root, 'content/sns/video-packs');
  const rows = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || (exam && entry.name !== exam) || usesDiagramLed(entry.name, root)) continue;
    for (const work of readdirSync(join(base, entry.name), { withFileTypes: true })) {
      const file = join(base, entry.name, work.name, 'youtube.json');
      if (!work.isDirectory() || !existsSync(file)) continue;
      for (const short of JSON.parse(readFileSync(file, 'utf8')).shorts ?? []) {
        const pack = `${entry.name}/${work.name}`;
        rows.push({ pack, key: short.key, stage: shortStage(root, pack, short.key) });
      }
    }
  }
  return rows;
}
