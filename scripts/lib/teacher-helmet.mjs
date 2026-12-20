/** 先生の白ヘルメットの印字。座標は原寸左上からの [x,y,幅,高さ]。顔・装着位置は目視で判定する。 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { readDataset } from './dataset-io.mjs';
import { AGENT_CONFIG_ROOT, REPO_ROOT } from './repository-paths.mjs';

const mark = readDataset(REPO_ROOT, 'config.character-poses').identity.helmetText;
const legacy = JSON.parse(readFileSync(join(AGENT_CONFIG_ROOT, 'helmet-baseline.json'), 'utf8')).files;

export function isLegacyHelmet(path, bytes) {
  return legacy[path] === createHash('sha256').update(bytes).digest('hex');
}

export function helmetRuleErrors(rules, docs) {
  const errors = [];
  if (!rules.teacher.identity.includes(mark) || !rules.teacher.identity.includes('紺色')) errors.push('先生のヘルメットの印字指定がない');
  if (!rules.prompts.notePop.lines.join('').includes('{teacherIdentity}')) errors.push('note の先生の指示がない');
  for (const [file, text] of Object.entries({ ...docs, identity: rules.teacher.identity, textRule: rules.textRule })) {
    if (/無地の?(?:白い?)?ヘルメット|ヘルメット(?:は|も|を)無地|(?:plain|blank|unbranded) (?:white )?helmet|\bno logo\b|(?:、|^)ロゴは入れない/iu.test(text)) {
      errors.push(file + ': ヘルメット印字と矛盾する指示');
    }
  }
  return errors;
}

function recognize(png) {
  const run = spawnSync('tesseract', ['stdin', 'stdout', '-l', 'eng', '--psm', '7'], { input: png, encoding: 'utf8', timeout: 5000, env: { ...process.env, OMP_THREAD_LIMIT: '1' } });
  if (run.error || run.status !== 0) throw new Error('Tesseract (eng) が必要です: ' + (run.error?.message ?? run.stderr));
  return run.stdout.trim();
}

export async function checkHelmet(bytes, box, { crop, ocr = recognize, cache } = {}) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isSafeInteger)) throw new Error('helmetBox: 印字の x,y,幅,高さ を指定してください');
  const [left, top, width, height] = box;
  const image = sharp(bytes);
  const frame = crop ?? { ...(await image.metadata()), left: 0, top: 0 };
  if (width <= 0 || height <= 0 || left < frame.left || top < frame.top ||
      left + width > frame.left + frame.width || top + height > frame.top + frame.height) {
    throw new Error('helmetBox: 掲載時に印字が切れるか範囲が不正です');
  }
  const png = await image.extract({ left, top, width, height }).resize({ width: 420 }).png().toBuffer();
  // 同じ実行中の同一印字だけ再利用する。完成画像の SHA は毎回照合する。
  const key = cache && createHash('sha256').update(png).digest('hex');
  const text = cache?.get(key) ?? ocr(png);
  if (text !== mark) throw new Error('ヘルメットの印字が ' + mark + ' と一致しません: ' + JSON.stringify(text));
  cache?.set(key, text);
  return { text, box, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** Drive から復元した note 原本が検査時の画像と同一か、描画の直前に照合。 */
export function assertAdoptedHelmet(path, bytes, readProof) {
  if (isLegacyHelmet(path, bytes)) return;
  const proof = readProof();
  if (proof?.text !== mark || proof.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
    throw new Error(path + ': ヘルメットの印字検査が未登録または原本が変更されています。note-pop-cover で再採用してください');
  }
}
