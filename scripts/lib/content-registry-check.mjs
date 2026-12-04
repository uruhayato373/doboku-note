/**
 * content-registry-check.mjs — コンテンツ台帳の検査 R01〜R13（R09 は欠番・content-registry.md「検査」）の唯一の実装。
 * 型（zod）は check-datasets が見るので、ここはファイルをまたぐ整合だけを見る。
 * 切り替え前のチャネル（config の cutover に無いもの）は、孤児と件数の一致を WARN に留める。
 * （R09 は動画の台帳の写し .claude/state/video-content-status.json の照合だった。写しは 2026-10-09 に消えたので欠番）
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { longformInputHash } from './longform-render-integrity.mjs';
import { acceptedApproval } from './video-publish-gate.mjs';
import {
  CHANNEL_DATASET, approvalHash, approvalParts, canTransition, canonicalJson, transitionPath, idShapeIssues, loadRegistry, loadRegistryConfig, parsePubId, pubIdOf, requiresApproval, resolveCopy,
} from './content-registry.mjs';
import { datasetDir } from './datasets.mjs';
import { readDatasetIf } from './dataset-io.mjs';
import { voicevoxCredit } from './voicevox-credit.mjs';
import { parseMediaPath, sha8Matches } from './media-paths.mjs';
import { readJsonIf } from './json-io.mjs';

import { findDuplicateLongforms } from './video-duplicate-check.mjs';

const issue = (severity, code, id, message) => ({ severity, code, id, message });

/** 動画パックのフォルダ（video-pack.json のあるもの）を packId → { exam, dir, manifest } で返す */
export function discoverVideoPacks(root) {
  const packsRoot = join(root, 'content/sns/video-packs');
  const out = new Map();
  if (!existsSync(packsRoot)) return out;
  for (const exam of readdirSync(packsRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    for (const slug of readdirSync(join(packsRoot, exam), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
      const manifestPath = join(packsRoot, exam, slug, 'video-pack.json');
      if (existsSync(manifestPath)) out.set(slug, { exam, dir: `content/sns/video-packs/${exam}/${slug}`, manifest: JSON.parse(readFileSync(manifestPath, 'utf8')) });
    }
  }
  return out;
}

/** git の ref の時点の台帳（R03 の比較用）。ref に台帳が無ければ空 */
export function loadRegistryAt(root, ref) {
  let names;
  try {
    const dirs = Object.values(CHANNEL_DATASET).map((id) => `${datasetDir(id)}/`);
    names = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', ref, '--', ...dirs], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      .split('\n').filter((f) => f.endsWith('.json'));
  } catch {
    return null;
  }
  const pubs = [];
  for (const f of names) {
    const doc = JSON.parse(execFileSync('git', ['show', `${ref}:${f}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
    for (const p of doc.publications ?? []) pubs.push({ ...p, exam: doc.exam, channel: doc.channel });
  }
  return pubs;
}

/**
 * @param {string} root
 * @param {{ cfg?: object, reg?: object, driveManifest?: object|null, aiLedger?: object|null, packs?: Map, base?: string|null, basePublications?: object[] }} [opts]
 *   basePublications: R03 の比較元の公開（テスト用。無ければ base の git ref から読む）
 * @returns {{ issues: object[], counts: object }}
 */
export function checkRegistry(root, opts = {}) {
  const cfg = opts.cfg ?? loadRegistryConfig(root);
  const reg = opts.reg ?? loadRegistry(root);
  const driveManifest = opts.driveManifest !== undefined ? opts.driveManifest : readJsonIf(root, '.claude/state/assets/drive-manifest.json');
  const aiLedger = opts.aiLedger !== undefined ? opts.aiLedger : readJsonIf(root, '.claude/state/quality/ai-image-review-ledger.json');
  const packs = opts.packs ?? discoverVideoPacks(root);
  const cutover = new Set(cfg.cutover);
  const issues = [];
  const counts = { works: reg.works.length, publications: reg.publications.length, media: reg.media.length, byChannel: {} };
  for (const p of reg.publications) counts.byChannel[p.channel] = (counts.byChannel[p.channel] ?? 0) + 1;

  // R01: 件数。台帳が空、または切り替え済みのチャネルが 0 件なら検査不成立
  if (counts.works + counts.publications + counts.media === 0) issues.push(issue('FAIL', 'R01', null, '台帳が 0 件（何も検査していない）'));
  for (const ch of cutover) if (!counts.byChannel[ch]) issues.push(issue('FAIL', 'R01', ch, '切り替え済みのチャネルに公開が 0 件'));

  // R02: ID の一意・形・例外の上限
  const workById = new Map();
  for (const w of reg.works) {
    if (workById.has(w.id)) issues.push(issue('FAIL', 'R02', w.id, `作品 ID が重複（${workById.get(w.id).file} と ${w.file}）`));
    workById.set(w.id, w);
    if (!w.idException) for (const m of idShapeIssues('work', w.id, cfg.idRules)) issues.push(issue('FAIL', 'R02', w.id, m));
    if (!cfg.workKinds.includes(w.kind)) issues.push(issue('FAIL', 'R02', w.id, `作品の種類が語彙に無い: ${w.kind}`));
  }
  const pubById = new Map();
  for (const p of reg.publications) {
    if (pubById.has(p.id)) issues.push(issue('FAIL', 'R02', p.id, '公開 ID が重複'));
    pubById.set(p.id, p);
    const parsed = parsePubId(p.id);
    if (!parsed) { issues.push(issue('FAIL', 'R02', p.id, '公開 ID の形が違う（{exam}/{work}/{channel}.{format}[.{variant}]）')); continue; }
    const expected = pubIdOf({ exam: p.exam, work: p.work, channel: p.channel, format: p.format, variant: p.variant });
    if (expected !== p.id) issues.push(issue('FAIL', 'R02', p.id, `公開 ID が行の中身（資格・作品・チャネル・形式・variant）と合わない（期待 ${expected}）`));
    const ch = cfg.channels[p.channel];
    if (!ch?.formats.includes(p.format)) issues.push(issue('FAIL', 'R02', p.id, `チャネル ${p.channel} に形式 ${p.format} が無い`));
    if (ch && !ch.accounts.includes(p.account)) issues.push(issue('FAIL', 'R02', p.id, `チャネル ${p.channel} のアカウントではない: ${p.account}`));
    if (p.variant && !p.idException) for (const m of idShapeIssues('variant', p.variant, cfg.idRules)) issues.push(issue('FAIL', 'R02', p.id, m));
  }
  const mediaById = new Map();
  for (const m of reg.media) {
    if (mediaById.has(m.id)) issues.push(issue('FAIL', 'R02', m.id, '素材 ID が重複'));
    mediaById.set(m.id, m);
    if (!m.id.endsWith(`/${m.role}`)) issues.push(issue('FAIL', 'R02', m.id, `素材 ID の末尾が役割（${m.role}）と合わない`));
    for (const msg of idShapeIssues('role', m.role, cfg.idRules)) issues.push(issue('FAIL', 'R02', m.id, msg));
  }
  const exceptions = [...reg.works, ...reg.publications].filter((x) => x.idException).length;
  counts.idExceptions = exceptions;
  if (exceptions > cfg.idRules.idExceptionMax) issues.push(issue('FAIL', 'R02', null, `idException が ${exceptions} 件（上限 ${cfg.idRules.idExceptionMax}・増やさない）`));

  // R03: 予約以上の行は消さない・改名しない（--base の時点と比べる）
  if (opts.base || opts.basePublications) {
    const before = opts.basePublications ?? loadRegistryAt(root, opts.base);
    if (before === null) issues.push(issue('INFO', 'R03', null, `base ${opts.base} を読めない（削除と遷移を比較していない）`));
    else {
      for (const old of before) {
        // Instagram・X は止めた旧公開をアクティブ台帳から撤去する。予約中・投稿済みは引き続き保護する。
        if (['instagram', 'x'].includes(old.channel) && old.status === 'stopped') continue;
        const rank = cfg.status.values.indexOf(old.status);
        if (rank < cfg.status.values.indexOf('scheduled') || old.status === 'failed') continue;
        if (!pubById.has(old.id) && !reg.publications.some((p) => p.renamedTo === old.id)) {
          issues.push(issue('FAIL', 'R03', old.id, `予約以上（${old.status}）の公開が消えた・改名された（改名は新しい行と renamedTo で）`));
        }
      }
      // R07: 比較元から状態が変わった行は、config の transitions にある遷移だけ（stopped(unverified-legacy)→published は証拠つきだけ）
      const beforeById = new Map(before.map((b) => [b.id, b]));
      for (const p of reg.publications) {
        const b = beforeById.get(p.id);
        if (!b || b.status === p.status) continue;
        counts.checkedTransitions = (counts.checkedTransitions ?? 0) + 1;
        if (b.status === 'stopped' && p.status === 'published') {
          if (b.stopReason !== 'unverified-legacy' || !p.platform?.evidence) issues.push(issue('FAIL', 'R07', p.id, `stopped（${b.stopReason}）から published へ戻せるのは unverified-legacy に証拠（platform.evidence）を付けたときだけ`));
          continue;
        }
        if (canTransition(cfg, b.status, p.status, p.channel)) continue;
        // 比較元から何段か進めた変更（1 回の push に複数の工程が入る）は、遷移表の経路で行き着けるなら通す。
        // 途中の承認・最後の状態の証拠は下の「状態の必須欄と承認ハッシュ」が見る（DN-1393・2026-12-05）
        const path = transitionPath(cfg, b.status, p.status, p.channel);
        if (path) issues.push(issue('INFO', 'R07', p.id, `${b.status} → ${p.status} を経路 ${path.join(' → ')} として読んだ（比較元から何段か進んだ）`));
        else issues.push(issue('FAIL', 'R07', p.id, `${b.status} → ${p.status} は遷移の経路に無い（コンテンツ台帳の設定の transitions）`));
      }
    }
  }

  // R04: 参照の整合と孤児
  for (const w of reg.works) {
    const linked = reg.publications.filter((p) => p.exam === w.exam && p.work === w.id);
    const retiredShort = w.kind === 'legacy-short' && linked.length > 0 && linked.every((p) => p.status === 'stopped');
    // 下書きフォルダを消した X の作品は、投稿した事実（ID・URL・日付）だけを残す。文面の場所（copy）を持つ行があれば定義フォルダが要る
    const retiredXThread = w.kind === 'x-thread' && linked.length > 0 && linked.every((p) => p.status === 'published' && !p.copy);
    if (!retiredShort && !retiredXThread && !existsSync(join(root, w.definition))) issues.push(issue('FAIL', 'R04', w.id, `作品の定義フォルダが無い: ${w.definition}`));
  }
  for (const p of reg.publications) {
    const w = workById.get(p.work);
    if (!w) issues.push(issue('FAIL', 'R04', p.id, `作品が台帳に無い: ${p.work}`));
    else if (w.exam !== p.exam) issues.push(issue('FAIL', 'R04', p.id, `作品（${w.exam}）と公開（${p.exam}）の資格が違う`));
    if (p.copy && !existsSync(join(root, p.copy.split('#')[0]))) issues.push(issue('FAIL', 'R04', p.id, `文面のファイルが無い: ${p.copy}`));
    if (p.definition && !existsSync(join(root, p.definition))) issues.push(issue('FAIL', 'R04', p.id, `定義フォルダが無い: ${p.definition}`));
    for (const [role, mid] of Object.entries(p.media ?? {})) if (!mediaById.has(mid)) issues.push(issue('FAIL', 'R04', p.id, `素材（${role}）が台帳に無い: ${mid}`));
    if (p.relatedTo && !pubById.has(p.relatedTo)) issues.push(issue('FAIL', 'R04', p.id, `関連先の公開が台帳に無い: ${p.relatedTo}`));
    if (p.revisionOf) {
      const original = pubById.get(p.revisionOf);
      if (!original || original.id === p.id || original.revisionOf || original.work !== p.work || original.exam !== p.exam || original.channel !== p.channel || original.format !== p.format || original.account !== p.account) {
        issues.push(issue('FAIL', 'R04', p.id, '改訂元は同じ作品・チャネル・形式・アカウントの元の公開行でなければならない'));
      }
    }
    if (p.renamedTo && !pubById.has(p.renamedTo)) issues.push(issue('FAIL', 'R04', p.id, `改名先が台帳に無い: ${p.renamedTo}`));
  }
  for (const m of reg.media) {
    const owner = m.id.split('/').slice(0, 3).join('/');
    if (m.scope !== 'brand' && m.id.split('/')[2] !== 'work' && !pubById.has(owner)) issues.push(issue('WARN', 'R04', m.id, `素材の持ち主の公開が台帳に無い: ${owner}`));
  }
  const orphanPacks = [...packs.keys()].filter((id) => !workById.has(id));
  counts.videoPacks = packs.size;
  counts.videoPacksWithoutWork = orphanPacks.length;
  if (orphanPacks.length) issues.push(issue(cutover.has('youtube') ? 'FAIL' : 'INFO', 'R04', null, `動画パック ${packs.size} 本のうち ${orphanPacks.length} 本が台帳に無い${cutover.has('youtube') ? '' : '（youtube は切り替え前）'}`));

  // R05: video-pack.json の outputs と公開の数（切り替え済みのチャネルだけ FAIL）
  for (const w of reg.works.filter((x) => x.kind === 'video-pack')) {
    const pack = packs.get(w.id);
    if (!pack) continue;
    const pubs = reg.publications.filter((p) => p.work === w.id && p.channel === 'youtube' && !p.revisionOf);
    const want = { longform: pack.manifest.outputs?.longform ? 1 : 0, short: Number(pack.manifest.outputs?.shorts) || 0 };
    for (const [format, n] of Object.entries(want)) {
      const got = pubs.filter((p) => p.format === format).length;
      // Shorts は作る段（youtube.json の shorts に鍵を決めたとき）で行ができる。まだ 1 本も無いのは未作成
      if (format === 'short' && got === 0 && n > 0) { issues.push(issue('INFO', 'R05', w.id, `Shorts ${n} 本は未作成`)); continue; }
      // 型の台帳（shorts-design.json）のショートの本数は年間計画の shortsRule と枠が持つ（check-youtube-plan）。video-pack.json は内容QAの digest に入るので書き換えない（2026-11-12）
      if (format === 'short' && existsSync(join(root, pack.dir, 'shorts-design.json'))) continue;
      if (got !== n) issues.push(issue(cutover.has('youtube') ? 'FAIL' : 'WARN', 'R05', w.id, `youtube.${format} が ${got} 件（outputs では ${n} 件）`));
    }
  }

  // R06: 素材と Drive 台帳
  for (const m of reg.media) {
    if (m.store.tier !== 'drive') continue;
    if (!parseMediaPath(m.store.path)) { issues.push(issue('FAIL', 'R06', m.id, `置き場の名前が規則に合わない: ${m.store.path}`)); continue; }
    if (!sha8Matches(m.store.path, m.sha256)) issues.push(issue('FAIL', 'R06', m.id, '置き場の名前の sha8 が sha256 と違う'));
    const entry = driveManifest?.entries?.[m.store.path];
    if (!entry) issues.push(issue('WARN', 'R06', m.id, `Drive 台帳に未登録（npm run media -- sync）: ${m.store.path}`));
    else if (entry.sha256 !== m.sha256) issues.push(issue('FAIL', 'R06', m.id, 'Drive 台帳の sha256 と違う'));
  }

  // R07: 状態の必須欄と承認ハッシュ
  for (const p of reg.publications) {
    if (!cfg.status.values.includes(p.status)) { issues.push(issue('FAIL', 'R07', p.id, `状態が語彙に無い: ${p.status}`)); continue; }
    if (requiresApproval(cfg, p.status) && !acceptedApproval(p)) issues.push(issue('FAIL', 'R07', p.id, `${p.status} には運営者の承認（approval.by=user）か、通常動画の方針の承認（by=policy）が要る`));
    if (p.status === 'stopped' && !cfg.status.stopReasons.includes(p.stopReason)) issues.push(issue('FAIL', 'R07', p.id, 'stopped には語彙の stopReason が要る'));
    if (p.status === 'published' && !p.platform?.evidence) issues.push(issue('FAIL', 'R07', p.id, 'published には公開を確かめた証拠（platform.evidence）が要る'));
    // 止めた行は投稿も予約もしない。承認の中身との食い違いは見ない（2026-11-12・削除した旧版で FAIL が残った）
    if (p.approval?.contentSha256 && p.status !== 'stopped') {
      const now = approvalHash(approvalParts(root, p, mediaById));
      if (now !== p.approval.contentSha256) {
        const published = p.status === 'published';
        const privateWithoutSchedule = p.channel === 'youtube' && p.status === 'uploaded_private' && !p.publishAt;
        // X は文面を直すたびにこの検査（YouTube の公開ワークフローでも走る）を止めない。止める役は publish-x の承認の関門（DN-0612 P7）
        const xChannel = p.channel === 'x';
        issues.push(issue(privateWithoutSchedule ? 'INFO' : (published || xChannel) ? 'WARN' : 'FAIL', 'R07', p.id,
          privateWithoutSchedule ? '予約なしの非公開。旧承認は現在の中身に一致しないため、再予約前に承認し直す' :
            published ? '承認した中身から変わった（要同期）' : '承認した後に中身（文面・素材・予定）が変わった。承認し直す'));
      }
    }
  }

  // R08: 外部 ID の重複・Shorts の関連動画
  const byPlatformId = new Map();
  for (const p of reg.publications) {
    const pid = p.platform?.id;
    if (!pid) continue;
    const key = `${p.channel}:${pid}`;
    if (byPlatformId.has(key)) issues.push(issue('FAIL', 'R08', p.id, `外部 ID ${pid} が ${byPlatformId.get(key)} と重複`));
    else byPlatformId.set(key, p.id);
  }
  for (const p of reg.publications.filter((x) => x.channel === 'youtube' && x.format === 'short')) {
    const target = p.relatedTo ? pubById.get(p.relatedTo) : null;
    // 関連動画を求めるのは、同じ作品に通常動画があるときだけ（動画パック以前の旧 Shorts は通常動画を持たない）
    const hasLongform = reg.publications.some((x) => x.work === p.work && x.channel === 'youtube' && x.format === 'longform');
    if (!p.relatedTo && hasLongform) issues.push(issue('WARN', 'R08', p.id, 'Shorts に関連動画（relatedTo）が無い'));
    else if (target && (target.work !== p.work || target.format !== 'longform')) issues.push(issue('FAIL', 'R08', p.id, '関連動画が同じ作品の通常動画ではない'));
  }

  // R10: AI 生成の素材は判定 ok が要る（承認以降の公開が参照していれば FAIL）
  const referencedBy = new Map();
  for (const p of reg.publications) for (const mid of Object.values(p.media ?? {})) referencedBy.set(mid, [...(referencedBy.get(mid) ?? []), p]);
  for (const m of reg.media.filter((x) => x.provenance.kind === 'ai-generated')) {
    const r = aiLedger?.figures?.[`media:${m.id}`];
    const ok = r?.verdict === 'ok' && String(m.sha256).startsWith(r.sha ?? '-');
    if (ok) continue;
    const gated = (referencedBy.get(m.id) ?? []).some((p) => requiresApproval(cfg, p.status));
    issues.push(issue(gated ? 'FAIL' : 'WARN', 'R10', m.id, 'AI 生成の素材に今の画像の判定 ok が無い（ai-image-fidelity-auditor → check-image-origin record-ai）'));
  }

  // R11: 別IDでも台本の大半が同じ通常動画は、並行して承認・投入しない。
  const duplicates = findDuplicateLongforms(root, reg);
  counts.checkedLongformPairs = duplicates.checkedPairs;
  for (const pair of duplicates.pairs) issues.push(issue('FAIL', 'R11', pair.b,
    `${pair.a} と台本 ${pair.matched}/${pair.total} 場面が一致。旧版の扱いを確定し、移行・停止してから投入する`));

  // R12: 新経路の完成動画・未公開改訂版が現行の制作入力と一致するか。
  counts.checkedRenderInputs = 0;
  counts.checkedRevisionInputs = 0;
  for (const p of reg.publications.filter(p => p.channel === 'youtube' && p.revisionOf)) {
    counts.checkedRevisionInputs++;
    const input = p.copy && readJsonIf(root, p.copy);
    const assets = Object.fromEntries(Object.keys(input?.media ?? {}).map(role => {
      const id = p.media?.[role];
      const m = mediaById.get(id);
      return [role, m ? { id, path: m.store.path, sha256: m.sha256 } : null];
    }));
    if (!input || input.publicationId !== p.id || input.revisionOf !== p.revisionOf || input.account !== p.account || input.format !== p.format ||
        canonicalJson(input.media) !== canonicalJson(assets) || input.sha256 !== assets.video?.sha256 || input.localFile !== assets.video?.path ||
        input.thumbnailSha256 !== assets.cover?.sha256 || input.thumbnailLocalFile !== assets.cover?.path ||
        input.publishAt !== p.publishAt || input.relatedTo !== p.relatedTo) {
      issues.push(issue('FAIL', 'R12', p.id, '改訂投稿入力と公開行・素材のID/SHA/予定が一致しない。旧入力で投稿しない'));
    }
  }
  const currentVideos = reg.publications.filter(p => p.channel === 'youtube' && p.format === 'longform' && p.status !== 'stopped')
    .map(p => ({ id: p.id, exam: p.exam, work: p.work, video: reg.media.find(m => m.id === p.media?.video) }));
  // 改訂の候補の動画は、その改訂の公開行が止まっていれば照合しない（出さないと決めた候補・2026-11-12）
  const stoppedRevisionWorks = new Set(reg.publications.filter(p => p.revisionOf && p.status === 'stopped').map(p => `${p.exam}/${p.work}`));
  const liveRevisionWorks = new Set(reg.publications.filter(p => p.revisionOf && p.status !== 'stopped').map(p => `${p.exam}/${p.work}`));
  for (const m of reg.media.filter(m => m.role === 'candidate-video')) {
    const [exam, work] = m.id.split('/');
    if (stoppedRevisionWorks.has(`${exam}/${work}`) && !liveRevisionWorks.has(`${exam}/${work}`)) continue;
    currentVideos.push({ id: m.id, exam, work, video: m });
  }
  for (const { id, exam, work: workId, video } of currentVideos) {
    if (!video?.provenance.specSha256) continue; // 旧成果物は入力照合済みとは数えない。
    counts.checkedRenderInputs++;
    const work = reg.works.find(w => w.exam === exam && w.id === workId);
    const dir = work && join(root, work.definition);
    const spec = dir && join(dir, 'storyboard.json');
    let matches = spec && existsSync(spec) && createHash('sha256').update(readFileSync(spec)).digest('hex') === video.provenance.specSha256;
    if (matches && video.provenance.renderInputSha256) matches = longformInputHash(dir) === video.provenance.renderInputSha256;
    if (!matches) issues.push(issue('FAIL', 'R12', id, '完成動画が現行の制作入力より古い。音声・字幕・MP4を再生成し、media verify-render後に取り込む'));
  }

  // R13: VOICEVOX の音声を使う YouTube 動画は、概要欄に利用条件のクレジット（VOICEVOX:青山龍星 など）が要る（2026-10-22: 2級 土工の 6 本で欠落）。
  // 話者は動画の素材の来歴（provenance.tts）から、無ければ制作の既定の声（config/character-poses.json の identity.voicevoxSpeaker）から決める。
  // 来歴が VOICEVOX 以外（tts.engine が別）の動画は対象外。stopped の行は対象外。
  const r13 = voicevoxCreditIssues(root, reg, mediaById, { defaultSpeaker: opts.defaultSpeaker });
  issues.push(...r13.issues);
  counts.voicevoxTargets = r13.targets;
  counts.voicevoxChecked = r13.checked;
  counts.voicevoxNoCopy = r13.noCopy;

  return { issues, counts };
}

/** R13 の対象の状態（stopped は対象外） */
export const VOICEVOX_CREDIT_STATUSES = ['published', 'scheduled', 'uploaded_private', 'qa_passed', 'draft'];

/**
 * R13: YouTube の公開行の概要欄に VOICEVOX のクレジットがあるか。
 * @returns {{ issues: object[], targets: number, checked: number, noCopy: number }}
 *   targets: 対象の行 / checked: 概要欄を実際に照合した行 / noCopy: 文面（copy）が無く照合できなかった行（INFO で出す）
 */
export function voicevoxCreditIssues(root, reg, mediaById, { defaultSpeaker } = {}) {
  const speakerDefault = defaultSpeaker !== undefined ? defaultSpeaker : readDatasetIf(root, 'config.character-poses')?.identity?.voicevoxSpeaker ?? null;
  const issues = [];
  let targets = 0;
  let checked = 0;
  let noCopy = 0;
  for (const p of reg.publications) {
    if (p.channel !== 'youtube' || !VOICEVOX_CREDIT_STATUSES.includes(p.status)) continue;
    const videoId = p.media?.video;
    const tts = videoId ? mediaById.get(videoId)?.provenance?.tts : null;
    if (tts && tts.engine !== 'VOICEVOX') continue; // 音声が VOICEVOX でない動画
    targets += 1;
    const speaker = tts?.speaker ?? speakerDefault;
    if (speaker === null || speaker === undefined) { issues.push(issue('FAIL', 'R13', p.id, 'VOICEVOX の話者を決められない（素材の来歴 tts も character-poses の voicevoxSpeaker も無い）')); continue; }
    let credit;
    try { credit = tts?.credit ?? voicevoxCredit(speaker); } catch (e) { issues.push(issue('FAIL', 'R13', p.id, e.message)); continue; }
    const copy = p.copy ? resolveCopy(root, p.copy) : null;
    if (!copy || typeof copy.description !== 'string') {
      noCopy += 1;
      issues.push(issue(p.copy ? 'FAIL' : 'INFO', 'R13', p.id, p.copy ? `文面（${p.copy}）の概要欄を読めない` : '文面（copy）が無いので概要欄のクレジットを照合していない'));
      continue;
    }
    checked += 1;
    if (!copy.description.includes(credit)) issues.push(issue('FAIL', 'R13', p.id, `概要欄に「${credit}」が無い（VOICEVOX の利用条件。${p.copy}）`));
  }
  return { issues, targets, checked, noCopy };
}
