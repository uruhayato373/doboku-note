/**
 * note-pop-cover.mjs — note 記事の POP 見出し画像（Codex で文字まで描く）の部品。CLI は scripts/note/note-pop-cover.mjs。
 * 2026-12-03 運営者決定: note の表紙を Codex に統一する。新しく公開する記事から使い、公開済みは売上・閲覧の多い順に差し替える。
 *
 * 描く文字は原稿の frontmatter `cover:`（V5 と同じ leadIn・headline・hi＋hiSuffix・benefit）から取り、ここで新しい文言を作らない。
 * 左下の帯は `cover.badge`（無ければ V5 と同じ「<肩書>が解説」。`false` なら帯を描かない）。場面と姿勢は `cover.scene`・`cover.pose`（任意）。
 * 生成の指示文は config/image-generation.json の prompts.notePop（コードに指示文を書かない・DN-1014）。
 * 採用した画像は記事の img/cover-pop.<sha8>.png（Git 管理外・Drive vault の note-article-cover-pop）に置き、
 * frontmatter の cover.pop にファイル名を書く。描画（renderNoteCharacterCover）は cover.pop があればこの画像を使う。
 */
import { authorityBadge, coverCopy } from './note-character-cover.mjs';

/** 描く文字に入れてはいけない語（価格・合格の保証）。frontmatter の側で直してから生成する */
const FORBIDDEN = [/[¥￥]/, /\d+\s*円/, /価格/, /合格保証/, /必ず(受か|合格)/, /絶対(受か|合格)/];

/** 描く文字（役割つき）。空の役割は外す */
export function notePopTexts(input) {
  const copy = coverCopy(input);
  // cover.badge: false は帯を描かない（物語の記事など、解説者の帯が合わない記事・2026-12-03 運営者の指示）
  const badge = input.cover?.badge === false ? '' : String(input.cover?.badge ?? '').trim() || authorityBadge(input);
  return [
    ['lead', copy.lead], ['headline', copy.headline], ['proof', copy.proof], ['benefit', copy.benefit], ['badge', badge],
  ].filter(([, text]) => text).map(([role, text]) => ({ role, text }));
}

/** Codex を呼ぶ前の検査。空なら合格（推測で埋めない・禁止語を描かせない） */
export function notePopErrors(input) {
  const errors = [];
  let texts;
  try { texts = notePopTexts(input); } catch (error) { return [error.message]; }
  for (const role of ['lead', 'headline']) if (!texts.some((t) => t.role === role)) errors.push(`cover.${role === 'lead' ? 'leadIn' : role} が無い`);
  for (const { role, text } of texts) {
    if (FORBIDDEN.some((re) => re.test(text))) errors.push(`${role}「${text}」に価格・合格の保証の語がある`);
    if ([...text].length > 24) errors.push(`${role}「${text}」が 24 字を超える（小さなカードで読めない）`);
  }
  return errors;
}

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (m, key) => (key in values ? values[key] : m));

/**
 * 生成の指示の全文。
 * @param {object} input buildArticleTarget(...).input
 * @param {object} rules loadImageRules() の戻り値（teacher・popStyle・textRule・formats.note・prompts.notePop）
 * @param {string} palette examPalette() の戻り値
 */
export function buildNotePopPrompt(input, rules, palette) {
  const errors = notePopErrors(input);
  if (errors.length) throw new Error(errors.join(' / '));
  const p = rules.prompts?.notePop;
  if (!p || !rules.formats?.note) throw new Error('画像生成の設定（config.image-generation）に prompts.notePop か formats.note が無い');
  const text = Object.fromEntries(notePopTexts(input).map(({ role, text }) => [role, text]));
  const values = {
    frame: rules.formats.note.frame,
    lead: text.lead, headline: text.headline,
    badgeLine: text.badge ? fill(p.badgeLine, { badge: text.badge }) : '',
    proofLine: text.proof ? fill(p.proofLine, { proof: text.proof }) : '',
    benefitLine: text.benefit ? fill(p.benefitLine, { benefit: text.benefit }) : '',
    textRule: rules.textRule, popStyle: rules.popStyle, palette,
    scene: String(input.cover?.scene ?? '').trim() || p.defaultScene,
    pose: String(input.cover?.pose ?? '').trim() || p.defaultPose,
    teacherIdentity: rules.teacher.identity, teacherBody: rules.teacher.body,
  };
  return p.lines.map((line) => fill(line, values)).filter((line) => line.trim()).join('\n');
}

/** 縦横比の判定と削る範囲は描画と同じ関数を使う（note-character-cover.mjs） */
export { notePopRatioOk, notePopCropBox } from './note-character-cover.mjs';

/** 採用画像のファイル名（記事の img/ の下）。article-xxx.md は cover-pop-xxx.<sha8>.png */
export function notePopFileName(articleFile, sha256) {
  const suffix = String(articleFile).match(/^article(-[^/\\]+)?\.md$/)?.[1] ?? '';
  return `cover-pop${suffix}.${String(sha256).slice(0, 8)}.png`;
}

/** cover.pop のファイル名として正しい形か（Drive vault の note-article-cover-pop と同じ形） */
export const NOTE_POP_FILE_RE = /^cover-pop(-[^/]+)?\.[0-9a-f]{8}\.png$/;

/**
 * frontmatter の cover: ブロックに pop: を書く（あれば置き換える）。ほかの行は 1 文字も変えない。
 * cover: ブロックが無い原稿は投げる（V5 の文言が無いと描く文字も決まらない）。
 */
export function setCoverPop(raw, fileName) {
  if (!NOTE_POP_FILE_RE.test(fileName)) throw new Error(`cover.pop の形が違う: ${fileName}`);
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(eol);
  if (lines[0] !== '---') throw new Error('frontmatter が無い');
  const end = lines.indexOf('---', 1);
  if (end < 0) throw new Error('frontmatter の終わりが無い');
  const start = lines.findIndex((line, i) => i > 0 && i < end && /^cover:\s*$/.test(line));
  if (start < 0) throw new Error('frontmatter に cover: ブロックが無い');
  let stop = start + 1;
  while (stop < end && /^\s+\S/.test(lines[stop])) stop += 1;
  const indent = lines[start + 1]?.match(/^(\s+)\S/)?.[1] ?? '  ';
  const existing = lines.findIndex((line, i) => i > start && i < stop && /^\s+pop:/.test(line));
  const line = `${indent}pop: ${fileName}`;
  if (existing >= 0) lines[existing] = line;
  else lines.splice(stop, 0, line);
  return lines.join(eol);
}
