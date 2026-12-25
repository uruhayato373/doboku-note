/**
 * youtube-metadata-repair.mjs — 公開済み動画の概要欄の修正を、方針で承認してよいかを決める関門（運営者の決定 2026-12-25・DN-0110）。
 * 自動で通すのは「空でない行の並べ替え」だけ。行が 1 つでも増減・変化すれば（リンク・クレジット・制作の説明・題名を含む）運営者の承認に回す。
 * 台帳へ承認を書く registry auto-approve-metadata と、YouTube へ送る youtube-sync-funnel が同じ判定を使う。
 */
import { createHash } from 'node:crypto';
import { approvalHash } from './content-registry.mjs';

export const METADATA_REPAIR_KIND = 'description-reorder';
export const metadataRepairScope = (planPath) => `metadata-repair:${planPath.split('/').pop().replace(/\.json$/, '')}`;

const sha = (value) => createHash('sha256').update(value).digest('hex');
const sortedLines = (text) => text.split('\n').map((line) => line.trimEnd()).filter(Boolean).sort().join('\n');

/** 変更前と変更後が、空でない行の並べ替えだけか */
export const isReorderOnly = (from, to) => from !== to && sortedLines(from) === sortedLines(to);

/**
 * @param {object} x
 * @param {object} x.policy config.video-auto-publish
 * @param {object} x.item 同期計画の 1 件（publicationId・videoId・publishAt・expectedTitle・fromDescription・fromSha256・toSha256・review）
 * @param {object} x.pub 公開の行
 * @param {object} x.parts approvalParts(root, pub, media)（今の中身）
 * @param {object} x.state approvalState(root, pub, media)
 * @returns {string[]} 通らない理由（空なら合格）
 */
export function metadataRepairProblems({ policy, item, pub, parts, state, now = Date.now() }) {
  const problems = [];
  if (!policy?.metadataRepair?.enabled) problems.push('方針（metadataRepair）が無効');
  if (!pub) return [...problems, '台帳に無い'];
  if (pub.channel !== 'youtube' || !['longform', 'short'].includes(pub.format)) problems.push('YouTube の動画ではない');
  if (pub.status !== 'published' || pub.platform?.privacy !== 'public' || !(Date.parse(pub.publishAt) < now)) problems.push('公開済みではない');
  if (!pub.platform?.id || pub.platform.id !== item.videoId || pub.publishAt !== item.publishAt) problems.push('動画 ID か公開日時が計画と違う');
  const copy = parts.copy ?? {};
  const from = item.fromDescription ?? '';
  const to = copy.description ?? '';
  if (!item.expectedTitle || copy.title !== item.expectedTitle) problems.push('題名が計画と違う');
  if (sha(from) !== item.fromSha256) problems.push('変更前の概要欄のハッシュが計画と違う');
  if (sha(to) !== item.toSha256) problems.push('変更後の概要欄のハッシュが計画と違う');
  if (!isReorderOnly(from, to)) problems.push('行の並べ替え以外の変更がある（運営者の承認に回す）');
  if (item.review?.verdict !== 'pass' || item.review.toSha256 !== item.toSha256 || !item.review.note) problems.push('今の文面に対するエージェントの監査の合格が無い');
  if (!state.visual.valid) problems.push('画面確認の承認が今の素材と合わない');
  // 直す前の中身が承認済みだったこと（概要欄のほかに、題名・タグ・素材が変わっていないこと）を、ハッシュで確かめる
  const before = approvalHash({ ...parts, copy: { ...copy, description: from } });
  const approved = pub.approval?.contentSha256;
  if (!approved || ![before, state.final.current].includes(approved)) problems.push('概要欄のほかにも、承認した後の変更がある');
  return problems;
}
