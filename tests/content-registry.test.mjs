import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import {
  approvalHash, idShapeIssues, loadRegistryConfig, parsePubId, pubIdOf, requiresApproval, transitionPath, visualDigest,
} from '../scripts/lib/content-registry.mjs';
import { VOICEVOX_CREDIT_STATUSES, checkRegistry, voicevoxCreditIssues } from '../scripts/lib/content-registry-check.mjs';
import { immutableConflict } from '../scripts/lib/drive-vault.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const cfg = loadRegistryConfig(ROOT);
const youtubeOnlyCfg = { ...cfg, cutover: ['youtube'] };
const SHA = 'a'.repeat(64);
const DEF = 'content/sns/video-packs/civil-construction-2/keiken-daizai-erabi';
const PUB = 'civil-construction-2/keiken-daizai-erabi/youtube.longform';

const work = (over = {}) => ({ id: 'keiken-daizai-erabi', kind: 'video-pack', definition: DEF, exam: 'civil-construction-2', file: 'w.json', ...over });
const pub = (over = {}) => ({ id: PUB, work: 'keiken-daizai-erabi', account: 'youtube:main', format: 'longform', status: 'qa_passed', exam: 'civil-construction-2', channel: 'youtube', file: 'p.json', ...over });
const media = (over = {}) => ({
  id: `${PUB}/cover`, role: 'cover', type: 'image/png', sha256: SHA, scope: 'civil-construction-2', file: 'm.json',
  store: { tier: 'drive', path: `.tmp/media/${PUB}/cover.${SHA.slice(0, 8)}.png` }, provenance: { kind: 'template', by: 'brand-video-pack' }, ...over,
});
const run = ({ works = [work()], publications = [pub()], mediaRows = [], drive = { entries: {} }, ai = { figures: {} }, c = youtubeOnlyCfg } = {}) =>
  checkRegistry(ROOT, { cfg: c, reg: { works, publications, media: mediaRows }, driveManifest: drive, aiLedger: ai, packs: new Map() });
const codes = (r, sev = 'FAIL') => r.issues.filter((i) => i.severity === sev).map((i) => i.code);

test('公開 ID の組み立てと分解が往復する', () => {
  const parts = { exam: 'civil-construction-2', work: 'keiken-koji-ga-nai', channel: 'youtube', format: 'short', variant: 'point-taisho' };
  assert.deepEqual(parsePubId(pubIdOf(parts)), parts);
  assert.equal(parsePubId('civil-construction-2/x'), null);
});

test('新しい ID に日付・NNN-・pack-NN・末尾の連番を使わない', () => {
  for (const bad of ['060-civil-drafts', 'exam-pack-09', 'point-taisho-1', 'covers-20260909', 'plan-2026-10']) assert.ok(idShapeIssues('work', bad, cfg.idRules).length, bad);
  for (const ok of ['keiken-daizai-erabi', 'gishi-12week-plan', 'r03-pfi', 'koji-gaiyo-7items']) assert.deepEqual(idShapeIssues('work', ok, cfg.idRules), [], ok);
});

test('承認ハッシュは鍵の順序に依らず、予定・文面・素材が変わると変わる', () => {
  const base = { account: 'youtube:main', format: 'longform', publishAt: '2026-10-23T20:00:00+09:00', copy: { title: 'A', tags: ['x'] }, media: { video: SHA, cover: SHA } };
  assert.equal(approvalHash(base), approvalHash({ ...base, media: { cover: SHA, video: SHA }, publishAt: '2026-10-23T11:00:00Z' }));
  assert.notEqual(approvalHash(base), approvalHash({ ...base, publishAt: '2026-10-24T12:30:00+09:00' }));
  assert.notEqual(approvalHash(base), approvalHash({ ...base, copy: { title: 'B', tags: ['x'] } }));
  assert.notEqual(approvalHash(base), approvalHash({ ...base, media: { video: 'b'.repeat(64), cover: SHA } }));
  assert.notEqual(visualDigest({ cover: SHA }), visualDigest({ cover: 'b'.repeat(64) }));
  assert.equal(requiresApproval(cfg, 'scheduled'), true);
  assert.equal(requiresApproval(cfg, 'qa_passed'), false);
});

test('R01: 台帳が 0 件なら検査不成立（FAIL）', () => {
  assert.deepEqual(cfg.cutover, ['youtube', 'instagram', 'x']);
  assert.ok(codes(run({ works: [], publications: [], mediaRows: [] })).includes('R01'));
  assert.deepEqual(codes(run()), []);
});

test('R02: ID の重複・行の中身と合わない ID・例外の上限を止める', () => {
  assert.ok(codes(run({ publications: [pub(), pub()] })).includes('R02'));
  assert.ok(codes(run({ publications: [pub({ id: 'civil-construction-2/keiken-daizai-erabi/youtube.short' })] })).includes('R02'));
  assert.ok(codes(run({ works: [work({ idException: 'imported-before-cutover' })], c: { ...cfg, idRules: { ...cfg.idRules, idExceptionMax: 0 } } })).includes('R02'));
});

test('R03: 予約以上の公開を消す・改名するのを止める（改名は renamedTo で許す）', () => {
  const r = (publications, basePublications) => checkRegistry(ROOT, { cfg, reg: { works: [work()], publications, media: [] }, driveManifest: { entries: {} }, aiLedger: { figures: {} }, packs: new Map(), basePublications });
  const old = pub({ id: 'civil-construction-2/keiken-daizai-erabi/youtube.short.point-old', format: 'short', variant: 'point-old', status: 'scheduled' });
  assert.ok(codes(r([pub()], [old])).includes('R03'));
  assert.ok(!codes(r([pub()], [{ ...old, status: 'draft' }])).includes('R03'));
  const oldIg = { ...old, id: 'civil-construction-2/keiken-daizai-erabi/instagram.carousel', channel: 'instagram', format: 'carousel', account: 'instagram:main' };
  assert.ok(!codes(r([pub()], [{ ...oldIg, status: 'stopped', stopReason: 'gone' }])).includes('R03'));
  assert.ok(codes(r([pub()], [oldIg])).includes('R03'));
  // X も止めた行は台帳から撤去できる。予約中・投稿済みは消せない
  const oldX = { ...old, id: 'civil-construction-2/keiken-daizai-erabi/x.post.t01', channel: 'x', format: 'post', variant: 't01', account: 'x:main' };
  assert.ok(!codes(r([pub()], [{ ...oldX, status: 'stopped', stopReason: 'unverified-legacy' }])).includes('R03'));
  assert.ok(codes(r([pub()], [oldX])).includes('R03'));
  assert.ok(codes(r([pub()], [{ ...oldX, status: 'published' }])).includes('R03'));
});

test('R04: 公開の作品・素材の参照が無ければ止める', () => {
  assert.ok(codes(run({ works: [] })).includes('R04'));
  assert.ok(codes(run({ publications: [pub({ media: { cover: `${PUB}/cover` } })] })).includes('R04'));
  const retiredWork = work({ id: 'retired-short', kind: 'legacy-short', definition: 'content/sns/instagram/removed-legacy-pack' });
  const retiredPub = pub({ id: 'civil-construction-2/retired-short/youtube.short', work: 'retired-short', format: 'short', status: 'stopped', stopReason: 'gone' });
  assert.ok(!codes(run({ works: [retiredWork], publications: [retiredPub] })).includes('R04'));
  assert.ok(codes(run({ works: [retiredWork], publications: [{ ...retiredPub, status: 'scheduled' }] })).includes('R04'));
  // 下書きを消した X の作品は、投稿済みで文面の場所（copy）を持たない行だけなら定義フォルダが無くてよい
  const xWork = work({ id: 'removed-thread', kind: 'x-thread', definition: 'content/sns/x/draft/removed-thread' });
  const xPub = { id: 'civil-construction-2/removed-thread/x.post.t01', work: 'removed-thread', account: 'x:main', format: 'post', variant: 't01', status: 'published', exam: 'civil-construction-2', channel: 'x', file: 'p.json',
    approval: { by: 'user', contentSha256: null, grandfathered: true }, platform: { id: '1', url: 'https://x.com/a/status/1', privacy: 'public', evidence: { kind: 'own-posts', ref: 'x' } } };
  const r04 = (publications) => run({ works: [xWork], publications, c: cfg }).issues.filter((i) => i.code === 'R04' && i.severity === 'FAIL' && i.id === 'removed-thread');
  assert.equal(r04([xPub]).length, 0);
  assert.equal(r04([{ ...xPub, copy: 'content/sns/x/draft/removed-thread/tweets.md#tweet/1' }]).length, 1);
  assert.equal(r04([xPub, { ...xPub, id: 'civil-construction-2/removed-thread/x.post.t02', variant: 't02', status: 'draft', approval: undefined, platform: undefined }]).length, 1);
  assert.equal(r04([]).length, 1);
});

test('R06: 置き場の名前の sha8 が違えば止め、Drive 台帳に無ければ WARN', () => {
  const p = pub({ media: { cover: `${PUB}/cover` } });
  const bad = media({ store: { tier: 'drive', path: `.tmp/media/${PUB}/cover.bbbbbbbb.png` } });
  assert.ok(codes(run({ publications: [p], mediaRows: [bad] })).includes('R06'));
  assert.ok(codes(run({ publications: [p], mediaRows: [media()] }), 'WARN').includes('R06'));
  const drive = { entries: { [media().store.path]: { sha256: SHA } } };
  assert.deepEqual(codes(run({ publications: [p], mediaRows: [media()], drive })), []);
});

test('R07: 承認・停止の理由・公開の証拠が無い状態を止める', () => {
  assert.ok(codes(run({ publications: [pub({ status: 'scheduled', publishAt: '2026-10-23T20:00:00+09:00', platform: { id: 'v1' } })] })).includes('R07'));
  assert.ok(codes(run({ publications: [pub({ status: 'stopped' })] })).includes('R07'));
  assert.ok(codes(run({ publications: [pub({ status: 'published', platform: { id: 'v1' } })] })).includes('R07'));
});

test('R08: 外部 ID の重複を止める', () => {
  const a = pub({ status: 'qa_passed', platform: { id: 'dup' } });
  const b = pub({ id: 'civil-construction-2/keiken-daizai-erabi/youtube.short.point-a', format: 'short', variant: 'point-a', platform: { id: 'dup' }, relatedTo: PUB });
  assert.ok(codes(run({ publications: [a, b] })).includes('R08'));
});

test('予約なしの非公開は旧承認を INFO で残し、再予約時は不一致を FAIL に戻す', () => {
  const original = pub({ status: 'scheduled', publishAt: '2026-10-23T20:00:00+09:00',
    platform: { id: 'v1', privacy: 'private' }, approval: { by: 'user', contentSha256: SHA },
    review: { visual: { status: 'approved', digest: SHA } } });
  const privatePub = { ...original, status: 'uploaded_private', publishAt: undefined };
  const result = run({ publications: [privatePub] });
  assert.ok(!codes(result).includes('R07'));
  assert.ok(codes(result, 'INFO').includes('R07'));
  for (const unsafe of [original, { ...privatePub, publishAt: original.publishAt },
    { ...privatePub, channel: 'instagram' }, { ...privatePub, approval: undefined }]) {
    assert.ok(codes(run({ publications: [unsafe] })).includes('R07'));
  }
});

test('R10: 判定 ok の無い AI 素材を、承認以降の公開が使っていれば止める', () => {
  const ai = media({ provenance: { kind: 'ai-generated', tool: 'Codex', prompt: 'p', promptSha256: SHA, generatedAt: '2026-10-09T00:00:00Z' } });
  const drive = { entries: { [ai.store.path]: { sha256: SHA } } };
  const approved = pub({ status: 'approved', approval: { by: 'user', at: '2026-10-09T00:00:00Z', contentSha256: null, grandfathered: true }, media: { cover: ai.id } });
  assert.ok(codes(run({ publications: [approved], mediaRows: [ai], drive })).includes('R10'));
  const okLedger = { figures: { [`media:${ai.id}`]: { sha: SHA.slice(0, 16), verdict: 'ok' } } };
  assert.ok(!codes(run({ publications: [approved], mediaRows: [ai], drive, ai: okLedger })).includes('R10'));
});

test('R12: 現行台本と完成動画の制作時hashが違えば止め、旧成果物を照合数へ数えない', () => {
  const p = pub({ media: { video: `${PUB}/video` } });
  const make = hash => media({ id: `${PUB}/video`, role: 'video', type: 'video/mp4', provenance: { kind: 'render', by: 'render-longform', ...(hash ? { specSha256: hash } : {}) } });
  const hash = createHash('sha256').update(readFileSync(join(ROOT, DEF, 'storyboard.json'))).digest('hex');
  const current = run({ publications: [p], mediaRows: [make(hash)] });
  assert.equal(current.counts.checkedRenderInputs, 1);
  assert.ok(!codes(current).includes('R12'));
  assert.ok(codes(run({ publications: [p], mediaRows: [make(SHA)] })).includes('R12'));
  assert.equal(run({ publications: [p], mediaRows: [make()] }).counts.checkedRenderInputs, 0);
});

test('書き換えない group は、名前の sha8 と台帳の中身が違えば置かない', () => {
  const g = { immutable: true };
  assert.equal(immutableConflict(g, `.tmp/media/${PUB}/cover.aaaaaaaa.png`, SHA, null), null);
  assert.match(immutableConflict(g, `.tmp/media/${PUB}/cover.bbbbbbbb.png`, SHA, null), /sha8/);
  assert.match(immutableConflict(g, `.tmp/media/${PUB}/cover.aaaaaaaa.png`, SHA, { sha256: 'c'.repeat(64) }), /台帳/);
  assert.equal(immutableConflict({}, 'x.png', SHA, { sha256: 'c'.repeat(64) }), null);
});

test('areaOf は 2 階層の置き場（content/registry）も引ける', async () => {
  const { areaOf, datasetById, datasetFiles } = await import('../scripts/lib/datasets.mjs');
  assert.equal(areaOf(datasetById('registry.works')), 'registry');
  assert.equal(areaOf(datasetById('config.content-registry')), 'config');
  assert.ok(datasetFiles(ROOT, 'registry.works').length >= 1);
});

test('場面画像と複数シートだけは役割の通し番号を使える', () => {
  for (const role of ['scene-001', 'scene-131', 'candidate-scene-001', 'candidate-scene-131', 'contact-sheet-2', 'contact-sheet-10']) assert.deepEqual(idShapeIssues('role', role, cfg.idRules), []);
  for (const role of ['cover-2', 'scene-000', 'candidate-scene-000', 'candidate-scene-20261011', 'scene-20261011', 'contact-sheet-1']) assert.ok(idShapeIssues('role', role, cfg.idRules).length);
  assert.ok(idShapeIssues('work', 'scene-001', cfg.idRules).length);
});

test('R13: VOICEVOX の音声を使う YouTube の行は、概要欄にクレジットが無ければ FAIL（stopped と VOICEVOX 以外は対象外）', () => {
  const root = mkdtempSync(join(tmpdir(), 'r13-'));
  try {
    mkdirSync(join(root, 'pack'), { recursive: true });
    writeFileSync(join(root, 'pack/youtube.json'), JSON.stringify({
      longform: { title: 't', description: '解説\n音声：VOICEVOX:青山龍星\n#2級土木' },
      shorts: [{ key: 'point-1', title: 's', description: '要点だけ（クレジットなし）' }],
    }));
    writeFileSync(join(root, 'pack/youtube.revision-x.json'), JSON.stringify({ title: 'r', description: '改訂版（クレジットなし）' }));
    const yt = (over) => ({ channel: 'youtube', status: 'qa_passed', ...over });
    const videoMedia = (id, tts) => [id, { id, provenance: { kind: 'render', tts } }];
    const mediaById = new Map([
      videoMedia('v13', { engine: 'VOICEVOX', speaker: 13, credit: 'VOICEVOX:青山龍星' }),
      videoMedia('vOther', { engine: 'other-tts', speaker: 1 }),
      videoMedia('v99', { engine: 'VOICEVOX', speaker: 99 }),
    ]);
    const check = (publications, opts = { defaultSpeaker: 13 }) => voicevoxCreditIssues(root, { publications }, mediaById, opts);
    const fails = (r) => r.issues.filter((i) => i.severity === 'FAIL');

    // 合格: 概要欄にクレジットがある（話者は素材の来歴から）
    const ok = check([yt({ id: 'a', copy: 'pack/youtube.json#longform', media: { video: 'v13' } })]);
    assert.deepEqual(fails(ok), []);
    assert.equal(ok.targets, 1);
    assert.equal(ok.checked, 1);

    // 失敗例: Shorts と改訂版の概要欄にクレジットが無い（2026-10-22 の 2級 土工と同じ形）。話者は既定の声から
    for (const status of VOICEVOX_CREDIT_STATUSES) {
      const bad = check([yt({ id: 'b', status, copy: 'pack/youtube.json#shorts/point-1' }), yt({ id: 'c', status, copy: 'pack/youtube.revision-x.json', media: { video: 'v13' } })]);
      assert.deepEqual(fails(bad).map((i) => `${i.code}:${i.id}`), ['R13:b', 'R13:c'], status);
      assert.match(fails(bad)[0].message, /VOICEVOX:青山龍星/);
    }

    // 対象外: stopped・YouTube 以外・VOICEVOX 以外の音声
    const skipped = check([
      yt({ id: 'd', status: 'stopped', copy: 'pack/youtube.json#shorts/point-1' }),
      { id: 'e', channel: 'instagram', status: 'qa_passed', copy: 'pack/youtube.json#shorts/point-1' },
      yt({ id: 'f', copy: 'pack/youtube.json#shorts/point-1', media: { video: 'vOther' } }),
    ]);
    assert.deepEqual(fails(skipped), []);
    assert.equal(skipped.targets, 0);

    // 文面が無い行は照合できなかった件数として INFO（照合済みに数えない）。クレジット未定義の話者・話者不明は FAIL
    const noCopy = check([yt({ id: 'g' })]);
    assert.equal(noCopy.noCopy, 1);
    assert.equal(noCopy.checked, 0);
    assert.deepEqual(noCopy.issues.map((i) => i.severity), ['INFO']);
    assert.match(fails(check([yt({ id: 'h', copy: 'pack/youtube.json#longform', media: { video: 'v99' } })]))[0].message, /話者 99/);
    assert.match(fails(check([yt({ id: 'i', copy: 'pack/youtube.json#longform' })], { defaultSpeaker: null }))[0].message, /話者を決められない/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('R13: 今の台帳は違反 0 件で、概要欄を照合した行が 1 件以上ある', () => {
  const r = checkRegistry(ROOT);
  assert.deepEqual(r.issues.filter((i) => i.code === 'R13' && i.severity === 'FAIL'), []);
  assert.ok(r.counts.voicevoxChecked > 0);
});

test('R07: 比較元から何段か進めた遷移は経路があれば通し、経路の無い遷移は止める（DN-1393）', () => {
  const r = (publications, basePublications) => checkRegistry(ROOT, { cfg, reg: { works: [work()], publications, media: [] }, driveManifest: { entries: {} }, aiLedger: { figures: {} }, packs: new Map(), basePublications });
  const transitionIssues = (res, sev) => res.issues.filter((i) => i.code === 'R07' && i.severity === sev && /→/.test(i.message));
  // draft → qa_passed（1 段）は今までどおり何も出さない
  assert.equal(transitionIssues(r([pub({ status: 'qa_passed' })], [pub({ status: 'draft' })]), 'INFO').length, 0);
  // draft → approved（qa_passed を経る 2 段）は経路として INFO で読み、遷移の FAIL にしない
  const multi = r([pub({ status: 'approved' })], [pub({ status: 'draft' })]);
  assert.equal(transitionIssues(multi, 'FAIL').length, 0);
  assert.match(transitionIssues(multi, 'INFO')[0].message, /draft → qa_passed → approved/);
  // 経路の無い遷移（終端の stopped → draft）は止める
  assert.equal(transitionIssues(r([pub({ status: 'draft' })], [pub({ status: 'stopped', stopReason: 'user-decision' })]), 'FAIL').length, 1);
});

test('transitionPath: 遷移表をたどった最短の経路を返し、行き着けなければ null', () => {
  assert.deepEqual(transitionPath(cfg, 'draft', 'rendered', 'youtube'), ['draft', 'qa_passed', 'approved', 'rendered']);
  assert.deepEqual(transitionPath(cfg, 'draft', 'draft'), ['draft']);
  assert.equal(transitionPath(cfg, 'stopped', 'draft'), null);
  assert.deepEqual(transitionPath(cfg, 'published', 'draft'), ['published', 'refresh_due', 'draft']);
});
