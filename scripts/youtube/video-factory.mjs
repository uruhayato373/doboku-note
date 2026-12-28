#!/usr/bin/env node
/**
 * video-factory.mjs — 通常動画の量産工程の入口。手順は .claude/knowledge/reference/video-factory.md
 *
 *   npm run video-factory -- status [--exam <exam>] [--json] [--all]   全パックの次の工程と、台本待ちの企画（--all で全部）
 *   npm run video-factory -- plan --pack <exam>/<work> [--scope all|cover] [--date YYYYMMDD] [--retry <項目 id,…|all> [--fix "<直す指示>"]]
 *   npm run video-factory -- generate --pack <exam>/<work> [--concurrency 3] [--max-minutes 8]   # 時間切れは exit 3（打ち直すと続きから）
 *   npm run video-factory -- audit-queue --pack <exam>/<work>             監査へ渡す項目
 *   npm run video-factory -- audit-verify --pack <exam>/<work>             監査の直後に未判定・画像なしが 0 件か（exit 1 で止める）
 *   npm run video-factory -- record-audit --pack <exam>/<work> --file <verdicts.json> --by <担当>
 *   npm run video-factory -- adopt --pack <exam>/<work>                   ok が揃ったら採用
 *   npm run video-factory -- render --pack <exam>/<work>                  音声・動画・照合・取り込み
 *   npm run video-factory -- ledger --pack <exam>/<work>                  採用画像の判定を AI 台帳へ
 *   npm run video-factory -- record-qa --pack <exam>/<work> --file <採点 JSON> | --avg <0-3> --blocks <件数>
 *   npm run video-factory -- commit --pack <exam>/<work>                 制作記録だけをコミット
 *   npm run video-factory -- audio-check --pack <exam>/<work>            音声を文字起こしして台本と照合する
 *   npm run video-factory -- wire --pack <exam>/<work> [--publish-at <ISO>]  文面へ転送先と空き枠を入れる
 *   npm run video-factory -- gate --pack <exam>/<work>                   予約へ進めてよいかを検査だけする
 *   npm run video-factory -- preflight --pack <exam>/<work>              画像の前に、公開行・年間の枠・主CTA・表紙の設計を見る（exit 0 で生成へ）
 *   npm run video-factory -- save --pack <exam>/<work>                   止まったパックの台帳と原稿の変更を commit（push は親）
 *   npm run video-factory -- qa-check --pack <exam>/<work>               台帳の QA が今の原稿で合格なら exit 0
 *   npm run video-factory -- auto-approve --pack <exam>/<work>           関門を通ったら方針の承認を台帳へ書く
 *   npm run video-factory -- retire-superseded --pub <旧通常動画の公開 ID>    改訂版が予約・公開へ進んだ旧行（まだ非公開）を方針で superseded として止める
 *   npm run video-factory -- unapprove --pack <exam>/<work>              予約へ進んでいない承認を外し、wire で日時を付け直せるようにする
 *   npm run video-factory -- produce --pack <exam>/<work>                採用・音声・動画・AI 台帳を続けて回す
 *   npm run video-factory -- finish --packs <a,b>                        音声照合・関門・コミットを 1 本ずつ回す（出すと決めた作品だけ承認まで。ほかは保管）
 *   npm run video-factory -- schedule --packs <a,b>                      出すと決めた作品へ空き枠を入れ、関門を通し直す
 *   npm run video-factory -- publish --packs <a,b>                       台帳を develop へ出し、転送して予約を流す（要 R2 の環境変数）
 *   npm run video-factory -- cleanup --packs <a,b>                       予約済みの転送用ファイルを消す（要 R2 の環境変数）
 *
 * 運営者の approve・stop は別の入口。auto-approve は config/video-auto-publish.json の方針で動き、関門の全項目を通ったときだけ書く。
 * retire-superseded も同じ方針の retireSuperseded で動き、代わりの改訂版が予約・公開済みで、旧行がまだ非公開のときだけ止める。
 *
 * npm run video-factory -- status — 全動画パックの次の工程を出す。末尾に台本待ちの企画を確認期限の順に出す（--all で全部）。制作の入口（手順 → video-factory.md。承認・公開はしない）
 *
 * npm run video-factory -- preflight|qa-check|save|unapprove --pack <exam>/<work> — 画像の前の無料の検査・台帳の QA が今の原稿で合格か・止まったパックの記録の commit・予約へ進んでいない承認を外す。record-qa は --file <採点 JSON> で平均と件数をコマンドが数え、原稿の digest を付ける。plan --retry <項目|all> で上限の回数を戻す
 */
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { canTransition, loadRegistry, loadRegistryConfig } from '../lib/content-registry.mjs';
import { upsertPublications, upsertWorks } from '../lib/content-registry-write.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { readJsonIf } from '../lib/json-io.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { requirePopDiagramStandard } from '../lib/longform-pop-images.mjs';
import { ensureVoicevox, readingOf } from '../lib/voicevox-engine.mjs';
import { approvalState, reviewIsCurrent } from '../lib/media-review.mjs';
import { recordYoutubeRevisionQa } from '../lib/registry-youtube-revision.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { jstDayOf, todayJst } from '../lib/jst-date.mjs';
import { applyReadingDict } from '../lib/sns-common/reading-dict.mjs';
import { stagedRenderWorks } from '../lib/youtube-single-r2.mjs';
import { assertCleanTree, dispatchAndWatch, pullRebaseResolvingManifest } from '../lib/publish-sync.mjs';
import { audioProblems, evaluateGate, nextSlot, planProblems, readPolicy, readingRiskTokens, sceneSimilarity, speechSimilarity, supersededRetirement, tokenMisreads } from '../lib/video-publish-gate.mjs';
import { commitPack } from '../lib/pack-commit.mjs';
import { retimeChapters } from '../lib/youtube-chapters.mjs';
import { weekLimit } from '../lib/youtube-longform-audit.mjs';
import { mayRelease, releaseOf } from '../lib/video-stock.mjs';
import { loadPlanAudit, loadScriptQueue } from '../lib/youtube-longform-plan.mjs';
import { loadSiteRoutes, siteArticleUrl } from '../lib/site-links.mjs';
import { adoptPlan, auditQueue, buildPlan, generatePlan, hydrateAdopted, ledgerVerdicts, nextStage, packDirOf, readPlan, qaInputDigest, qaState, preflightProblems, recordAudit, retryItems, summarize, unapprovedRow } from '../lib/video-factory.mjs';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    stock: { type: 'boolean' }, retry: { type: 'string' }, fix: { type: 'string' }, all: { type: 'boolean' },
    pack: { type: 'string' }, pub: { type: 'string' }, exam: { type: 'string' }, scope: { type: 'string' }, date: { type: 'string' }, json: { type: 'boolean' }, r2: { type: 'boolean' },
    concurrency: { type: 'string' }, 'max-minutes': { type: 'string' }, packs: { type: 'string' }, 'publish-at': { type: 'string' }, file: { type: 'string' }, by: { type: 'string' }, avg: { type: 'string' }, blocks: { type: 'string' },
  },
});
const [command] = positionals;
const requirePack = () => {
  if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(args.pack ?? '')) throw new Error('--pack <exam>/<work> が要る');
  return args.pack;
};
const createSha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const today = () => todayJst().replaceAll('-', '');

/** 作品の公開行のうち、次に出す版。未承認の改訂があれば改訂を優先する */
function targetPub(reg, exam, work) {
  const rows = reg.publications.filter((p) => p.exam === exam && p.work === work && p.channel === 'youtube' && p.format === 'longform' && p.status !== 'stopped');
  return rows.find((p) => p.revisionOf) ?? rows[0] ?? null;
}

function factsOf(reg, pack, reviews, mediaById, staged = null) {
  const [exam, work] = pack.split('/');
  const pub = targetPub(reg, exam, work);
  if (!pub) return null;
  const dir = packDirOf(pack);
  let standard = true;
  try { requirePopDiagramStandard(ROOT, join(ROOT, dir)); } catch { standard = false; }
  const video = mediaById.get(pub.media?.video);
  const boardSha = createSha(readFileSync(join(ROOT, dir, 'storyboard.json')));
  const q = reg.works.find((w) => w.id === work && w.exam === exam)?.qa;
  const state = approvalState(ROOT, pub, mediaById);
  const r = reviews[pub.id];
  const fresh = reviewIsCurrent(r, state);
  // 承認の後に予約の段（publish）へ進んだか。進んでいなければ公開日時までの残りで予約できるかを見る（DN-1066）
  const leadMs = (readPolicy(ROOT).minLeadHours ?? 24) * 3_600_000;
  return {
    delivering: Boolean(pub.delivery?.uploadRequestedAt),
    pastPublishAt: Boolean(pub.publishAt) && Date.parse(pub.publishAt) < Date.now(),
    r2Staged: staged?.has(work) ?? false,
    released: mayRelease(readPolicy(ROOT), pub),
    slotExpired: !pub.publishAt || Date.parse(pub.publishAt) - Date.now() < leadMs,
    pub: pub.id, status: pub.status, standard, plan: readPlan(ROOT, pack) ? summarize(readPlan(ROOT, pack)) : null,
    rendered: video?.provenance?.specSha256 === boardSha,
    qa: qaState(q, qaInputDigest(ROOT, pack)),
    review: fresh ? r.verdict : 'none',
  };
}

async function status() {
  // --r2 は R2 に置いたままの転送ファイル（cleanup の待ち）も見る。資格情報が要るので既定では見ない
  const staged = args.r2 ? await stagedRenderWorks() : null;
  const reg = loadRegistry(ROOT);
  const mediaById = new Map(reg.media.map((m) => [m.id, m]));
  const reviews = readJsonIf(ROOT, datasetPath('state.video-agent-reviews'))?.reviews ?? {};
  const root = join(ROOT, 'content/sns/video-packs');
  const exams = args.exam ? [args.exam] : readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const rows = [];
  let scanned = 0;
  for (const exam of exams) {
    for (const entry of readdirSync(join(root, exam), { withFileTypes: true })) {
      if (!entry.isDirectory() || !existsSync(join(root, exam, entry.name, 'storyboard.json'))) continue;
      scanned += 1;
      const pack = `${exam}/${entry.name}`;
      const facts = factsOf(reg, pack, reviews, mediaById, staged);
      // 台帳に行が無いパックも 1 本ずつ出す。数だけ出して名前を落とすと、台本だけある動画が工程の一覧から消える
      rows.push(facts ? { pack, stage: nextStage(facts), ...facts } : { pack, stage: 'unregistered' });
    }
  }
  if (!scanned) { console.error('検査不成立: 対象のパックが 0 件'); process.exit(2); }
  const counts = {};
  for (const r of rows) counts[r.stage] = (counts[r.stage] ?? 0) + 1;
  const checked = rows.filter((r) => r.stage !== 'unregistered').length;
  // 最上流の「次にどの台本を書くか」。パックがまだ無い企画の行は上の走査に出ないので、企画の一覧から出す（DN-1069）
  const { plan, publications } = loadPlanAudit(ROOT);
  const queue = loadScriptQueue(ROOT, plan, publications).filter((r) => !args.exam || r.exam === args.exam);
  if (args.json) { console.log(JSON.stringify({ scanned, checked, counts, rows, scriptQueue: queue }, null, 2)); return; }
  console.log(`パック ${scanned} 件のうち、公開行のある ${checked} 件を判定（台帳未登録 ${scanned - checked} 件は registry -- import-video-pack で載せる）`);
  for (const [stage, n] of Object.entries(counts).sort()) console.log(`  ${stage}: ${n}`);
  for (const r of rows.filter((x) => !['done', 'stopped'].includes(x.stage))) {
    console.log(`${r.stage}\t${r.pack}`);
    // 止まった項目は理由まで出す。やり直すときは plan --retry
    for (const [id, why] of Object.entries(r.plan?.reasons ?? {})) console.log(`  ${id}: ${why}`);
  }
  const shown = args.all ? queue : queue.slice(0, 5);
  console.log(`台本待ち ${queue.length} 本（期限のある企画 → 優先度の順${args.all ? '' : `・先頭 ${shown.length} 本。全部は --all`}・期限が近い ${queue.filter((r) => r.overdue).length} 本）`);
  for (const r of shown) console.log(`${r.state === 'script' ? 'script' : 'fix-script'}\t${r.id}\t${r.priority}${r.deadline ? `・期限 ${r.deadline}${r.overdue ? '（近い）' : ''}` : ''}\t${r.title}`);
}

async function render() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const reg = loadRegistry(ROOT);
  const pub = targetPub(reg, exam, work);
  if (!pub) throw new Error(`${pack}: 公開行が無い`);
  requirePopDiagramStandard(ROOT, join(ROOT, packDirOf(pack)));
  hydrateAdopted(ROOT, pack);
  const engine = await ensureVoicevox();
  try {
    const run = (cmd, argv) => execFileSync(cmd, argv, { cwd: ROOT, stdio: 'inherit' });
    run(process.execPath, ['scripts/build/render-longform.mjs', '--pack-dir', join(ROOT, packDirOf(pack)), '--speaker', '13', '--loudnorm', '--resume', '--refresh-png']); // --resume だけだと、原稿を直しても前の画面が残る
    run('npm', ['run', '-s', 'media', '--', 'verify-render', '--work', pack]);
    if (pub.revisionOf) {
      run('npm', ['run', '-s', 'media', '--', 'promote', '--candidate', '--pub', pub.revisionOf, '--commit']);
      const variant = pub.variant;
      const dry = execFileSync('npm', ['run', '-s', 'registry', '--', 'prepare-youtube-revision', '--pub', pub.revisionOf, '--variant', variant, '--refresh-draft'], { cwd: ROOT, encoding: 'utf8' });
      run('npm', ['run', '-s', 'registry', '--', 'prepare-youtube-revision', '--pub', pub.revisionOf, '--variant', variant, '--refresh-draft', '--commit', '--expect', JSON.parse(dry).digest]);
    } else {
      run('npm', ['run', '-s', 'media', '--', 'promote', '--pub', pub.id, '--commit']);
    }
  } finally { engine?.kill(); }
}

function ledger() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const media = loadRegistry(ROOT).media.filter((m) => m.id.startsWith(`${exam}/${work}/`));
  const verdicts = ledgerVerdicts(ROOT, pack, media);
  if (!verdicts.length) throw new Error(`${pack}: 写す判定が 0 件`);
  const file = join(ROOT, `.tmp/media/${pack}/work/factory/ledger.json`);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(verdicts, null, 2));
  execFileSync(process.execPath, ['scripts/checks/check-image-origin.mjs', 'record-ai', file], { cwd: ROOT, stdio: 'inherit' });
  console.log(`判定 ${verdicts.length} 件を AI 台帳へ写した`);
}

/**
 * 内容QAの結果を台帳へ書く。--file <採点 JSON>（{ scores: { 軸: 0〜3 }, blocks: [理由…] }）なら平均と BLOCK の件数を
 * 中身から数える（件数をモデルに申告させない）。--avg・--blocks の直接指定も受ける。採点した原稿の digest を付ける（DN-1067）。
 */
export function qaFromFile(json) {
  const scores = Object.values(json?.scores ?? {});
  if (!scores.length || scores.some((v) => !Number.isFinite(v) || v < 0 || v > 3)) throw new Error('採点 JSON の scores は 軸→0〜3 の数');
  if (!Array.isArray(json.blocks)) throw new Error('採点 JSON の blocks は理由の配列（無ければ []）');
  return { avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100, blocks: json.blocks.length };
}

function recordQa() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const { avg, blocks } = args.file ? qaFromFile(JSON.parse(readFileSync(args.file, 'utf8'))) : { avg: Number(args.avg), blocks: Number(args.blocks) };
  if (!Number.isFinite(avg) || avg < 0 || avg > 3 || !Number.isInteger(blocks) || blocks < 0) throw new Error('--file <採点 JSON> か、--avg 0〜3 と --blocks 件数が要る');
  const inputSha256 = qaInputDigest(ROOT, pack);
  const reg = loadRegistry(ROOT);
  const pub = targetPub(reg, exam, work);
  if (pub?.revisionOf) { console.log(JSON.stringify(recordYoutubeRevisionQa(ROOT, { pubId: pub.id, avg, blocks, inputSha256, commit: true }))); return; }
  const row = reg.works.find((w) => w.id === work && w.exam === exam);
  if (!pub || pub.approval || !['draft', 'qa_blocked', 'qa_passed'].includes(pub.status) || !row) throw new Error(`${pack}: 未承認の公開行だけ記録できる`);
  const qa = { avg, blocks, at: todayJst(), by: 'Claude Code video-content-qa', inputSha256 };
  upsertWorks(ROOT, exam, [{ ...row, qa }]);
  upsertPublications(ROOT, 'youtube', exam, [{ ...pub, status: avg >= 2 && blocks === 0 ? 'qa_passed' : 'qa_blocked' }]);
  console.log(`${pub.id}: QA を記録（平均 ${avg}・BLOCK ${blocks}）`);
}

/** 画像を作る前の無料の検査。exit 0 なら生成へ進める（DN-1068） */
function preflight() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const dir = join(ROOT, packDirOf(pack));
  const pub = targetPub(loadRegistry(ROOT), exam, work);
  const routes = loadSiteRoutes(join(ROOT, 'public/_redirects'));
  const read = (file) => (existsSync(join(dir, file)) ? JSON.parse(readFileSync(join(dir, file), 'utf8')) : null);
  const problems = preflightProblems({
    pub, planProblems: pub ? planProblems(ROOT, pub) : [], cta: read('video-pack.json')?.primaryCta,
    products: readDataset(ROOT, 'config.products').products, siteUrl: (path) => siteArticleUrl(path, routes), cover: read('cover-design.json'),
    // 制作済みの動画は画像も描画も作り直さないので、台本の問いの形は見ない。一問一答は専用の画面が秒読みを出す
    scenes: pub?.media?.video || existsSync(join(dir, 'quiz.json')) ? [] : read('storyboard.json')?.scenes,
  });
  console.log(JSON.stringify({ pack, problems }));
  process.exitCode = problems.length ? 1 : 0;
}

/**
 * 止まったパックの制作記録（台帳の QA・公開行・パックの原稿）を残す。関門まで進んだパックは finish の commit が持つ。
 * 何も変わっていなければ何もしない。push は親が行う。画像の途中（.tmp の plan.json）はその PC 限り（DN-1068）
 */
function save() {
  const pack = requirePack();
  // 原稿が指す素材を Drive の台帳へ載せてから残す。載せずに commit すると check-media-references が赤になる（2026-11-11）
  // 素材がまだ無い（内容QAで止まった）パックは写すものが無く、sync は対象 0 件を検査不成立で止めるので呼ばない
  const media = listFiles(join(ROOT, '.tmp/media', pack), { match: (_path, name) => /\.[0-9a-f]{8}\.[a-z0-9]+$/.test(name), allowMissing: true });
  if (media.length) execFileSync('npm', ['run', '-s', 'media', '--', 'sync', '--work', pack, '--commit'], { cwd: ROOT, stdio: 'inherit' });
  const paths = [packDirOf(pack), datasetPath('state.drive-manifest')].filter((p) => existsSync(join(ROOT, p)));
  const saved = commitPack(ROOT, { paths, shared: ownRows(pack, ['registry.works', 'registry.youtube']), message: `content(video): ${pack} の制作の途中の記録を残す` });
  console.log(JSON.stringify({ pack, saved }));
}

/** 全作品の行が入る台帳のうち、この作品の行だけをコミットの対象にする（並べて作っているほかの作品の途中の行を入れない・DN-1571） */
function ownRows(pack, ids) {
  const [exam, work] = pack.split('/');
  const KEY = { 'registry.works': 'works', 'registry.youtube': 'publications', 'registry.media': 'media' };
  return ids.map((id) => ({ path: datasetPath(id, { name: `${exam}.json` }), key: KEY[id], mine: (r) => (id === 'registry.works' ? r.id === work : r.id.startsWith(`${pack}/`)) }));
}

/**
 * 採用した表紙を Drive のクラウドの実体と照合し、ファイル ID を台帳へ入れる。無いとコミットの検査 youtube-cover-handoff が止める。
 * 写した直後は Drive の同期が終わっていないので、30 秒おきに 10 分まで待つ（それまで毎回、手で打っていた・DN-1571）。
 */
function verifyCover(pack) {
  const path = readJsonIf(ROOT, `${packDirOf(pack)}/cover-design.json`)?.covers?.longform?.approvedImage?.path;
  if (!path || readJsonIf(ROOT, datasetPath('state.drive-manifest'))?.entries?.[path]?.driveFileId) return;
  const list = join(ROOT, `.tmp/media/${pack}/work/factory/cover-verify.txt`);
  mkdirSync(join(list, '..'), { recursive: true });
  writeFileSync(list, `${path}\n`);
  let last;
  for (let i = 0; i < 20; i += 1) {
    if (i) spawnSync('sleep', ['30']);
    last = spawnSync(process.execPath, ['scripts/storage/drive-vault-sync.mjs', '--group', 'content-media', '--verify', '--deep', '--cloud', '--commit', '--paths-file', list], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (last.status === 0) { console.log(`表紙をクラウドと照合した: ${path}`); return; }
  }
  throw new Error(`表紙をクラウドと照合できない: ${path} ${(last.stderr || last.stdout).trim().slice(-600)}`);
}

/** 制作記録だけを明示してコミットする。並行作業の変更を巻き込まない */
function commit() {
  const pack = requirePack();
  execFileSync('npm', ['run', '-s', 'media', '--', 'sync', '--work', pack, '--commit'], { cwd: ROOT, stdio: 'inherit' });
  verifyCover(pack);
  const paths = [
    packDirOf(pack),
    datasetPath('state.video-agent-reviews'), datasetPath('state.video-audio-checks'), datasetPath('state.ai-image-review-ledger'), datasetPath('state.drive-manifest'),
  ].filter((p) => existsSync(join(ROOT, p)));
  const made = commitPack(ROOT, { paths, shared: ownRows(pack, ['registry.works', 'registry.youtube', 'registry.media']), message: `content(video): ${pack} を量産工程で制作する` });
  if (!made) throw new Error(`${pack}: コミットする変更が無い`);
}

const AUDIO_PATH = datasetPath('state.video-audio-checks');
const readAudio = () => readJsonIf(ROOT, AUDIO_PATH) ?? { schemaVersion: 1, checks: {} };

/** 完成動画の実体を手元に揃える。無ければ台帳の sha で Drive から戻す */
function videoFile(pack, mediaById, pub) {
  const video = mediaById.get(pub.media?.video);
  if (!video) throw new Error(`${pub.id}: 完成動画が台帳に無い`);
  const abs = join(ROOT, video.store.path);
  if (!existsSync(abs)) execFileSync('npm', ['run', '-s', 'media', '--', 'pull', '--work', pack, '--commit'], { cwd: ROOT, stdio: 'inherit' });
  if (!existsSync(abs) || createSha(readFileSync(abs)) !== video.sha256) throw new Error(`${pub.id}: 完成動画の実体が台帳の sha と違う`);
  return { abs, video };
}

/** 音声の機械検査。欠落・崩れ・音量・尺に加え、読み仮名の比較で台本と違う読みも見る */
async function audioCheck() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const policy = readPolicy(ROOT);
  const model = policy.audio.model.replace(/^~/, homedir());
  if (!existsSync(model)) { console.error(`検査不成立: 文字起こしのモデルが無い: ${model}`); process.exit(2); }
  const reg = loadRegistry(ROOT);
  const pub = targetPub(reg, exam, work);
  const { abs, video } = videoFile(pack, new Map(reg.media.map((m) => [m.id, m])), pub);
  const out = join(ROOT, '.tmp/media', pack, 'work/factory');
  mkdirSync(out, { recursive: true });
  // 全編を 1 回で渡すと whisper が途中を飛ばす（2026-11-05 に場面単体では聞き取れた箇所が欠けた）。
  // 一定秒数で切っても文の途中で飛ぶ（同日 takuitsu-keyword が 0.62、場面ごとなら 0.85）ので、文の間で 12 秒以上ごとに切る
  const chunks = join(out, 'audio-chunks');
  const pauses = spawnSync('ffmpeg', ['-hide_banner', '-i', abs, '-af', 'silencedetect=noise=-35dB:d=0.25', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const transcribe = async (minSec) => {
    rmSync(chunks, { recursive: true, force: true });
    mkdirSync(chunks, { recursive: true });
    const cuts = [];
    for (const [, end] of pauses.matchAll(/silence_end: ([\d.]+)/g)) if (Number(end) - (cuts.at(-1) ?? 0) >= minSec) cuts.push(Number(end));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', abs, '-ar', '16000', '-ac', '1', '-f', 'segment', '-segment_times', cuts.join(',') || '30', join(chunks, 'part-%03d.wav')]);
    const wavs = readdirSync(chunks).filter((f) => f.endsWith('.wav')).sort().map((f) => join(chunks, f));
    // 同期で待つと、その間に VOICEVOX が閉じた接続に気付けない
    await promisify(execFile)('whisper-cli', ['-m', model, '-l', policy.audio.language, '-nt', '-otxt', ...wavs.flatMap((f) => ['-f', f])], { maxBuffer: 64 * 1024 * 1024 });
    return wavs.map((f) => readFileSync(`${f}.txt`, 'utf8')).join('。').replace(/\s+/g, '、');
  };
  const heard = await transcribe(12);
  const board = JSON.parse(readFileSync(join(ROOT, packDirOf(pack), 'storyboard.json'), 'utf8'));
  // 一問一答は画面の文字（〇〇など）と読み上げの表記が違う。描画と同じく speech を優先する
  const narrations = board.scenes.map((s) => s.speech ?? s.narration ?? '');
  const expected = narrations.join('。');
  const volume = spawnSync('ffmpeg', ['-hide_banner', '-i', abs, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const maxVolumeDb = Number(/max_volume: (-?[\d.]+) dB/.exec(volume)?.[1]);
  // 台本の予定尺は読み上げ前の見積りなので、音声が映像の途中で切れていないかを実体で比べる
  const streams = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', abs], { encoding: 'utf8' })).streams;
  const seconds = (type) => Number(streams.find((x) => x.codec_type === type)?.duration);
  const engine = await ensureVoicevox();
  const toReading = (text) => readingOf(applyReadingDict(text));
  let similarity, scene, misreads;
  try {
    const heardReading = await readingOf(heard);
    similarity = Number(speechSimilarity(await toReading(expected), heardReading).toFixed(3));
    // 場面ごとの欠落と、数字・英字・ローマ数字の読み（DN-1071）。期待の読みは合成と同じ読み辞書を通す
    const sceneReadings = await Promise.all(narrations.map(toReading));
    scene = sceneSimilarity(sceneReadings, heardReading);
    // whisper は文の間で切っても塊の途中を飛ばすことがある（2026-12-27 に 114 場面中 1 場面。単体では全文聞き取れた）。
    // 基準を割ったときだけ切り方を変えて聞き直す。基準は変えない
    const retryReading = scene.min < policy.audio.minSceneSimilarity ? await readingOf(await transcribe(6)) : null;
    misreads = [];
    for (const [sceneIndex, text] of narrations.entries()) {
      for (const sentence of text.split(/(?<=[。？！])/).filter((x) => x.trim())) {
        const tokens = readingRiskTokens(sentence);
        if (!tokens.length) continue;
        const sentenceReading = await toReading(sentence);
        const items = await Promise.all(tokens.map(async (token) => ({ scene: sceneIndex, token, sentenceReading, tokenReading: await toReading(token) })));
        misreads.push(...tokenMisreads(items, heardReading));
      }
    }
    // 数秒かかる計算なので、VOICEVOX への問い合わせがすべて済んでから行う（間に挟むと閉じた接続を使い ECONNRESET で落ちる）
    if (retryReading) scene = sceneSimilarity(sceneReadings, [heardReading, retryReading]);
  } finally { engine?.kill(); }
  const row = {
    videoSha256: video.sha256, at: new Date().toISOString(), similarity,
    sceneSimilarityMin: scene.min, sceneSimilarityMinScene: scene.minScene, sceneCount: scene.counted, tokenMisreads: misreads,
    maxVolumeDb, durationGapSec: Number(Math.abs(seconds('video') - seconds('audio')).toFixed(1)), chars: { expected: expected.length, heard: heard.length },
  };
  const store = readAudio();
  store.checks[pub.id] = row;
  writeFileSync(join(ROOT, AUDIO_PATH), `${JSON.stringify(store, null, 2)}\n`);
  console.log(JSON.stringify({ pub: pub.id, ...row, problems: audioProblems(row, video.sha256, policy) }));
}

/** 文面と公開日時を決める。文面が無ければ描画の実体から作り、予約の検査が要る欄を人手で足さない */
function wire() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const policy = readPolicy(ROOT);
  const reg = loadRegistry(ROOT);
  const pub = targetPub(reg, exam, work);
  const future = reg.publications.filter((p) => p.channel === 'youtube' && p.publishAt && p.status !== 'stopped' && p.id !== pub?.id && Date.parse(p.publishAt) > Date.now());
  // 出すと決めていない作品は保管のまま。公開日時を付けない（改訂版は公開済みの動画の差し替えで、承認の関門が止める）
  const decided = releaseOf(policy, pack);
  if (args['publish-at'] && !decided) throw new Error(`${pack}: 出すと決めた作品ではない。台帳 config.video-auto-publish の release.packs に書いてから日時を付ける`);
  const stock = args.stock || (!decided && !pub?.revisionOf);
  // 空き枠は年間計画の週の上限を守る。計画の公開日は目安で、待つ日は運営者が決めた notBefore だけ
  const plan = readDataset(ROOT, 'config.channel-annual-plan');
  const frontLoadAhead = Boolean(plan.cycle.frontLoad && todayJst() <= plan.cycle.frontLoad.to);
  // 付けてあった日時は残す。ただし前倒しの間は、承認の前の行の日時を空き枠から付け直す（目標日に置いた日時が期間の中に残った・2026-11-12）
  const keep = Date.parse(pub?.publishAt) > Date.now() && !frontLoadAhead && !(decided?.notBefore && jstDayOf(pub.publishAt) < decided.notBefore);
  const publishAt = args['publish-at'] ?? (keep ? pub.publishAt : nextSlot(future.filter((p) => p.format === 'longform').map((p) => p.publishAt), policy.slot, Date.now(), {
    weekLimit: (monday) => weekLimit(plan.cycle, monday), notBefore: decided?.notBefore ?? null,
    leadHours: policy.minLeadHours, allTaken: future.map((p) => p.publishAt), dayTotal: policy.maxPublishPerDay,
  }));
  if (pub?.revisionOf) {
    if (args.stock) throw new Error(`${pub.id}: 改訂版は在庫にしない。予約のときに結線する`);
    wireRevision(reg, pub, publishAt);
    return;
  }
  if (!pub || pub.status !== 'qa_passed') throw new Error(`${pack}: QA 済みで未承認の初回の公開行だけ結線できる`);
  const mediaById = new Map(reg.media.map((m) => [m.id, m]));
  const file = join(ROOT, packDirOf(pack), 'youtube.json');
  if (!existsSync(file)) {
    execFileSync('npx', ['tsx', 'scripts/youtube/prepare-youtube-longforms.mts', '--metadata', '--scope', 'single', '--pack-id', work, '--publish-at', publishAt], { cwd: ROOT, stdio: 'inherit' });
  }
  const release = JSON.parse(readFileSync(file, 'utf8'));
  // 描画し直すと尺が変わり、概要欄のチャプターが前の描画の時刻のまま残る。この動画の描画の記録が手元にあれば合わせる
  const rendered = readJsonIf(ROOT, `.tmp/video-render/${work}/render-manifest.json`);
  const sameRender = rendered?.integrity?.mp4Sha256 === mediaById.get(pub.media.video).sha256;
  const description = sameRender ? retimeChapters(release.longform.description, rendered.scenes) : release.longform.description;
  const { channel } = readDataset(ROOT, 'config.youtube-formats');
  writeFileSync(file, `${JSON.stringify({
    ...release, channel: { id: channel.id, title: channel.title },
    longform: {
      ...release.longform, description, categoryId: release.longform.categoryId ?? '27', publishAt: stock ? undefined : publishAt,
      r2Key: `video/render/${work}/video.mp4`, thumbnailR2Key: `video/render/${work}/img/00-cover.png`,
      sha256: mediaById.get(pub.media.video).sha256, thumbnailSha256: mediaById.get(pub.media.cover).sha256,
    },
  }, null, 2)}\n`);
  upsertPublications(ROOT, 'youtube', exam, [{ ...stripRow(pub), copy: `${packDirOf(pack)}/youtube.json#longform`, publishAt: stock ? undefined : publishAt }]);
  console.log(JSON.stringify({ pub: pub.id, publishAt: stock ? null : publishAt }));
}

/** 改訂版は予定だけを変える。文面と素材は同じなので、下書きへ戻った行に同じ QA を記録し直す */
function wireRevision(reg, pub, publishAt) {
  if (!['draft', 'qa_passed'].includes(pub.status) || pub.approval) throw new Error(`${pub.id}: 未承認の改訂版だけ結線できる`);
  if (pub.publishAt === publishAt) { console.log(JSON.stringify({ pub: pub.id, publishAt })); return; }
  execFileSync('npm', ['run', '-s', 'media', '--', 'pull', '--work', `${pub.exam}/${pub.work}`, '--commit'], { cwd: ROOT, stdio: 'inherit' });
  const prepare = (...extra) => execFileSync(process.execPath, [join(ROOT, 'scripts/ops/registry.mjs'), 'prepare-youtube-revision', '--pub', pub.revisionOf, '--variant', pub.variant, '--refresh-draft', '--publish-at', publishAt, ...extra], { cwd: ROOT, encoding: 'utf8' });
  const { digest } = JSON.parse(prepare());
  prepare('--commit', '--expect', digest);
  const { qa } = reg.works.find((w) => w.id === pub.work && w.exam === pub.exam);
  recordYoutubeRevisionQa(ROOT, { pubId: pub.id, avg: qa.avg, blocks: qa.blocks, inputSha256: qa.inputSha256, commit: true });
  console.log(JSON.stringify({ pub: pub.id, publishAt }));
}

const stripRow = (pub) => Object.fromEntries(Object.entries(pub).filter(([k]) => !['file', 'exam', 'channel'].includes(k)));

/** 関門の事実を集める。実行できなかった検査は不合格として返す */
function gateFacts(pack) {
  const [exam, work] = pack.split('/');
  const policy = readPolicy(ROOT);
  const reg = loadRegistry(ROOT);
  const mediaById = new Map(reg.media.map((m) => [m.id, m]));
  const pub = targetPub(reg, exam, work);
  if (!pub) throw new Error(`${pack}: 公開行が無い`);
  const reviews = readJsonIf(ROOT, datasetPath('state.video-agent-reviews'))?.reviews ?? {};
  const facts = factsOf(reg, pack, reviews, mediaById);
  const ledger = readJsonIf(ROOT, datasetPath('state.ai-image-review-ledger'));
  const aiBlocked = Object.values(pub.media ?? {}).map((id) => mediaById.get(id)).filter((m) => m?.provenance?.kind === 'ai-generated')
    .filter((m) => { const r = ledger?.figures?.[`media:${m.id}`]; return !(r?.verdict === 'ok' && String(m.sha256).startsWith(r.sha ?? '-')); }).map((m) => m.id);
  // 改訂版は描画の作業場を持たない。素材の sha と制作入力は投稿計画の検査が照合する
  const verify = pub.revisionOf
    ? spawnSync(process.execPath, [join(ROOT, 'scripts/ops/registry.mjs'), 'publish-youtube-revision', '--pub', pub.id, '--phase', 'upload'], { cwd: ROOT, encoding: 'utf8' })
    : spawnSync(process.execPath, [join(ROOT, 'scripts/storage/media.mjs'), 'verify-render', '--work', pack], { cwd: ROOT, encoding: 'utf8' });
  const funnel = spawnSync(process.execPath, [join(ROOT, 'scripts/checks/check-youtube-funnels.mjs'), '--pub', pub.id], { cwd: ROOT, encoding: 'utf8' });
  const video = mediaById.get(pub.media?.video);
  return {
    policy, reg, mediaById,
    facts: {
      pub, released: mayRelease(policy, pub), planProblems: planProblems(ROOT, pub), standard: facts.standard, aiBlocked, renderVerified: verify.status === 0, qa: reg.works.find((w) => w.id === work && w.exam === exam)?.qa, qaStale: facts.qa === 'stale',
      review: facts.review, funnelOk: funnel.status === 0, funnelDetail: funnel.status === 0 ? '' : (funnel.stderr || funnel.stdout).trim().split('\n').slice(0, 3).join(' / '),
      audioProblems: audioProblems(readAudio().checks[pub.id], video?.sha256, policy),
    },
  };
}

function gate() {
  const pack = requirePack();
  const { facts, policy } = gateFacts(pack);
  const result = evaluateGate(facts, policy, Date.now(), { stock: args.stock });
  console.log(JSON.stringify({ pub: facts.pub.id, ...result }, null, 2));
  if (!result.ok) process.exit(1);
}

/** 関門の全項目を通ったときだけ、今の digest に方針の承認を書く */
function autoApprove() {
  const pack = requirePack();
  const { facts, policy, mediaById } = gateFacts(pack);
  const { pub } = facts;
  const result = evaluateGate(facts, policy);
  if (!result.ok) { console.error(JSON.stringify(result.checks.filter((c) => !c.ok), null, 2)); process.exit(1); }
  if (!['qa_passed', 'approved', 'rendered', 'scheduled'].includes(pub.status)) throw new Error(`${pub.id}: ${pub.status} は承認の対象ではない`);
  const state = approvalState(ROOT, pub, mediaById);
  const at = new Date().toISOString();
  upsertPublications(ROOT, 'youtube', pub.exam, [{
    ...stripRow(pub), status: pub.status === 'qa_passed' ? 'approved' : pub.status,
    review: { ...(pub.review ?? {}), visual: { status: 'approved', by: 'policy', at, digest: state.visual.current } },
    approval: { by: 'policy', at, contentSha256: state.final.current },
  }]);
  console.log(`方針の承認を書いた: ${pub.id}（digest ${state.final.current.slice(0, 12)}…）`);
}

/** 改訂版が予約・公開へ進んだ旧通常動画の行を、方針で superseded として止める（運営者の stop の代わり・2026-11-25 DN-1239） */
function retireSuperseded() {
  if (!args.pub) throw new Error('--pub <旧通常動画の公開 ID> が要る');
  const reg = loadRegistry(ROOT);
  const result = supersededRetirement(reg.publications, args.pub, readPolicy(ROOT));
  if (!result.ok) { console.error(JSON.stringify(result.problems, null, 2)); process.exit(1); }
  const { pub } = result;
  if (!canTransition(loadRegistryConfig(ROOT), pub.status, 'stopped', pub.channel)) throw new Error(`${pub.status} → stopped は遷移に無い`);
  upsertPublications(ROOT, 'youtube', pub.exam, [{ ...stripRow(pub), status: 'stopped', stopReason: 'superseded' }]);
  console.log(`方針で止めた: ${pub.id}（${pub.status} → stopped・superseded。代わりの改訂版 ${result.revision}）`);
}

/**
 * 承認済みで予約の段へ進んでいない行の承認を外し、wire で日時を付け直せる状態（qa_passed）へ戻す（DN-1066）。
 * 公開日時の 24 時間前を過ぎると関門で予約できず、wire は承認済みの行を受け付けないので、ここ以外に戻す経路が無い。
 * 外した承認は出力と git の履歴に残る。予約の段へ進んだ行（delivery あり）は外さない。
 */
function unapprove() {
  const pack = requirePack();
  const [exam, work] = pack.split('/');
  const pub = targetPub(loadRegistry(ROOT), exam, work);
  if (!pub) throw new Error(`${pack}: 公開行が無い`);
  upsertPublications(ROOT, 'youtube', exam, [unapprovedRow(stripRow(pub))]);
  console.log(JSON.stringify({ pub: pub.id, publishAt: pub.publishAt ?? null, removedApproval: pub.approval, next: `npm run video-factory -- wire --pack ${pack} [--publish-at <ISO>]` }));
}

const self = (...cmd) => spawnSync(process.execPath, [join(ROOT, 'scripts/youtube/video-factory.mjs'), ...cmd], { cwd: ROOT, encoding: 'utf8' });
const requirePacks = () => {
  const packs = (args.packs ?? '').split(',').filter(Boolean);
  if (!packs.length || packs.some((p) => !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(p))) throw new Error('--packs <exam>/<work>,… が要る');
  return packs;
};

/** 描画の段を 1 コマンドにする。Workflow の代理エージェントの数を減らすため */
async function produce() {
  await adoptPlan(ROOT, requirePack(), { now: new Date().toISOString() });
  await render();
  ledger();
}

/** 関門の仕上げ。1 本の失敗で他を止めず、理由を返す */
function finish() {
  const rows = [];
  for (const pack of requirePacks()) {
    // 保管（出すと決めていない作品）は関門を検査するだけで承認を書かない。日時を決める予約のときに auto-approve する
    const stock = args.stock || !releaseOf(readPolicy(ROOT), pack);
    const steps = [['audio-check', '--pack', pack], stock ? ['gate', '--pack', pack, '--stock'] : ['auto-approve', '--pack', pack], ['commit', '--pack', pack]];
    let failed = null;
    for (const step of steps) {
      const r = self(...step);
      if (r.status !== 0) { failed = `${step[0]}: ${(r.stderr || r.stdout).trim().slice(0, 1000)}`; break; }
    }
    rows.push({ pack, ok: !failed, stock, ...(failed ? { failed } : {}) });
  }
  console.log(JSON.stringify(rows, null, 2));
}

const runNode = (script, ...rest) => execFileSync(process.execPath, [join(ROOT, script), ...rest], { cwd: ROOT, encoding: 'utf8' });
const lastJson = (text) => JSON.parse(text.slice(text.lastIndexOf('\n{') + 1));

/** 承認済みを転送し、台帳を develop へ出してから予約のワークフローを流す */
function publish() {
  const jobs = [];
  // 転送や commit の前に、未コミットで止まる条件を見る（DN-1103・DN-1072）
  assertCleanTree(ROOT);
  pullRebaseResolvingManifest(ROOT);
  const packs = requirePacks();
  for (const pack of packs) {
    const [exam, work] = pack.split('/');
    const reg = loadRegistry(ROOT);
    const pub = targetPub(reg, exam, work);
    if (!pub?.approval || !['approved', 'rendered'].includes(pub.status)) throw new Error(`${pack}: 承認済みではない`);
    if (pub.revisionOf) {
      const { digest, blockers } = lastJson(runNode('scripts/ops/registry.mjs', 'publish-youtube-revision', '--pub', pub.id, '--phase', 'upload'));
      if (blockers.length) throw new Error(`${pub.id}: ${blockers.join(', ')}`);
      runNode('scripts/ops/registry.mjs', 'stage-youtube-revision', '--pub', pub.id, '--commit', '--expect', digest);
      jobs.push({ pub: pub.id, digest });
      continue;
    }
    if (pub.status === 'approved') runNode('scripts/ops/registry.mjs', 'mark-rendered', '--pub', pub.id, '--commit');
    const { digest, blockers } = lastJson(runNode('scripts/ops/registry.mjs', 'publish-youtube', '--pub', pub.id, '--phase', 'upload'));
    if (blockers.length) throw new Error(`${pub.id}: ${blockers.join(', ')}`);
    runNode('scripts/youtube/stage-youtube-renders-r2.mjs', '--exam', exam, '--pack-id', work, '--commit');
    jobs.push({ pub: pub.id, digest });
  }
  const paths = [...new Set(jobs.map((j) => datasetPath('registry.youtube', { name: `${j.pub.split('/')[0]}.json` })))];
  const dirty = execFileSync('git', ['status', '--porcelain', '--', ...paths], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (dirty) execFileSync('git', ['commit', '-m', 'content(video): 関門を通った動画を予約へ進める', '--', ...paths], { cwd: ROOT, stdio: 'inherit' });
  pullRebaseResolvingManifest(ROOT);
  execFileSync('git', ['push', 'origin', 'HEAD:develop'], { cwd: ROOT, stdio: 'inherit' });
  // 同時実行のグループは待機を 1 本しか持たず、3 本目以降は取り消される。1 本ずつ完了を待つ
  for (const j of jobs) {
    const { run, status } = dispatchAndWatch(ROOT, { pub: j.pub, digest: j.digest });
    if (status !== 0) throw new Error(`${j.pub}: 投稿のワークフローが失敗（run ${run}）`);
  }
  console.log(JSON.stringify(jobs, null, 2));
}

/** 在庫から予約へ進める。関門を通し直してから publish へ渡す */
function schedule() {
  const rows = [];
  for (const pack of requirePacks()) {
    const wired = self('wire', '--pack', pack);
    const approved = wired.status === 0 ? self('auto-approve', '--pack', pack) : wired;
    rows.push({ pack, ok: approved.status === 0, ...(approved.status === 0 ? {} : { failed: (approved.stderr || approved.stdout).trim().slice(0, 600) }) });
  }
  console.log(JSON.stringify(rows, null, 2));
}

/** 予約を実体で確かめたあと、転送用の一時ファイルを消す */
function cleanup() {
  for (const pack of requirePacks()) {
    const [exam, work] = pack.split('/');
    const pub = targetPub(loadRegistry(ROOT), exam, work);
    if (pub?.revisionOf) runNode('scripts/ops/registry.mjs', 'stage-youtube-revision', '--pub', pub.id, '--delete');
    else runNode('scripts/youtube/stage-youtube-renders-r2.mjs', '--exam', exam, '--pack-id', work, '--delete', '--commit');
    console.log(`消した: ${pub.id}`);
  }
}

const commands = {
  status,
  plan: () => {
    // --retry は原稿を変えずに、上限に達した項目・画像が出ずに止まった項目をやり直す（all で止まった項目すべて）
    if (args.retry) { console.log(JSON.stringify(retryItems(ROOT, requirePack(), args.retry.split(','), { fix: args.fix }))); return; }
    const p = buildPlan(ROOT, requirePack(), { scope: args.scope, date: args.date ?? today() });
    console.log(JSON.stringify(summarize(p)));
  },
  generate: async () => {
    // 機械検査で落ちた分は上限まで作り直す。上限に達するか、画像が出ずに止まった項目が残れば失敗で返す
    // --max-minutes は 1 回の実行の時間の目安。超えたら残りがあっても exit 3 で返し、同じコマンドを打ち直すと続きから進む
    // （Workflow の代理の Bash は 10 分で切れ、長い生成を裏へ回して終わりを見失った・2026-11-11）
    const concurrency = Number(args.concurrency ?? 3);
    const deadline = args['max-minutes'] ? Date.now() + Number(args['max-minutes']) * 60_000 : Infinity;
    let result;
    do {
      result = await generatePlan(ROOT, requirePack(), { concurrency, log: console.log, maxItems: Number.isFinite(deadline) ? concurrency : Infinity });
      if (result.unreachable) break;
    } while (result.missing > result.exhausted.length + result.stalled.length && Date.now() < deadline);
    console.log(JSON.stringify(result));
    if (!result.unreachable && result.missing > result.exhausted.length + result.stalled.length) { console.error('時間切れ: 残りがある。同じ generate を打ち直すと続きから進む'); process.exit(3); }
    // 1 枚も出ないのは画像の品質ではなく生成の経路の問題。回数は使っていないので、経路を直して同じ generate を打ち直す
    if (result.unreachable) { console.error('検査不成立: 試した項目すべてで画像が出なかった（生成の経路を確かめる。回数は使っていない）'); process.exit(2); }
    if (result.missing) process.exit(1);
  },
  'audit-queue': () => console.log(JSON.stringify(auditQueue(ROOT, requirePack()), null, 2)),
  // 監査の直後に未判定が 0 件かを確かめる。判定が漏れた項目を不合格 0 として次へ進めない（DN-1072）
  'audit-verify': () => {
    const summary = summarize(readPlan(ROOT, requirePack()));
    console.log(JSON.stringify(summary));
    if (summary.unaudited > 0 || summary.missing > 0) { console.error(`未判定 ${summary.unaudited} 件・画像なし ${summary.missing} 件`); process.exit(1); }
  },
  'record-audit': () => console.log(JSON.stringify(recordAudit(ROOT, requirePack(), JSON.parse(readFileSync(args.file, 'utf8')), { by: args.by }))),
  adopt: async () => console.log(JSON.stringify(await adoptPlan(ROOT, requirePack(), { now: new Date().toISOString() }))),
  render,
  ledger,
  'record-qa': recordQa,
  preflight,
  save,
  // 台帳の QA が今の原稿で合格なら exit 0。Workflow が採点を飛ばすかをモデルでなくコマンドで決める（DN-1067）
  'qa-check': () => {
    const pack = requirePack();
    const [exam, work] = pack.split('/');
    const state = qaState(loadRegistry(ROOT).works.find((w) => w.id === work && w.exam === exam)?.qa, qaInputDigest(ROOT, pack));
    console.log(JSON.stringify({ pack, qa: state }));
    process.exitCode = state === 'passed' ? 0 : 1;
  },
  commit,
  'audio-check': audioCheck,
  wire,
  gate,
  'auto-approve': autoApprove,
  'retire-superseded': retireSuperseded,
  unapprove,
  produce,
  finish,
  schedule,
  publish,
  cleanup,
};
if (!commands[command]) { console.error('Usage: npm run video-factory -- status|plan|generate|audit-queue|audit-verify|record-audit|adopt|render|ledger|record-qa|qa-check|preflight|save|commit|audio-check|wire|gate|auto-approve|retire-superseded|unapprove|produce|finish|schedule|publish|cleanup'); process.exit(2); }
await commands[command]();
