import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deliveryCopy, deliveryProblem } from '../scripts/lib/note-delivery-copy.mjs';
import { expectedPdfs } from '../scripts/lib/note-attachments.mjs';
import { resolveLocalFiles } from '../scripts/lib/note-attach.mjs';
import { classifySync, deliveryForSync, BLOCKERS } from '../scripts/lib/note-sync-plan.mjs';
import { datasetPath } from '../scripts/lib/datasets.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
function fixture(t, reviewed = true) {
  const root = mkdtempSync(join(tmpdir(), 'note-copy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const srcDir = 'content/note/test', mag = join(root, srcDir);
  const dir = join(mag, '2026'), file = join(dir, 'article.md');
  const old = join(dir, '教材.pdf'), current = join(dir, 'pdf', '教材.pdf');
  mkdirSync(join(dir, 'pdf'), {recursive:true});
  mkdirSync(join(root, '.claude/state/assets'), {recursive:true});
  writeFileSync(file, '## 印刷用PDF');
  const deliveryCopy = reviewed ? {sha256:hash('current'),previousSha256:hash('old')} : undefined;
  writeFileSync(join(mag,'magazine-pdf.json'), JSON.stringify({srcDir, articles:[{src:'2026/article.md',out:'教材',deliveryCopy}]}));
  writeFileSync(join(root,'.claude/state/assets/drive-manifest.json'), JSON.stringify({entries:{
    [srcDir+'/2026/pdf/教材.pdf']:{group:'note-delivery-pdf',sha256:hash('current'),bytes:7},
    [srcDir+'/2026/教材.pdf']:{group:'note-delivery-pdf',sha256:hash('old'),bytes:3},
  }}));
  return {root,dir,file,old,current};
}

test('版照合済みなら新規・週次とも1部。別冊は残す', t => {
  const {root,file,old,current,dir} = fixture(t);
  const copy = deliveryCopy(file,root);
  assert.deepEqual(expectedPdfs(file,{root}),[current]);
  assert.match(deliveryProblem(copy),/不一致/);
  writeFileSync(old,'old');
  assert.ok(deliveryProblem(copy,old));
  writeFileSync(current,'current');
  assert.equal(deliveryProblem(copy),null);
  assert.deepEqual(expectedPdfs(file,{root}),[current]);
  const another=join(dir,'別冊.pdf');
  writeFileSync(another,'more');
  assert.deepEqual(new Set(expectedPdfs(file,{root})),new Set([current,another]));
  const resolved=resolveLocalFiles(['教材.pdf'],dir,{existsSync,readdirSync,join,copy});
  assert.equal(resolved.resolved[0].abs,current);
  const duplicate=resolveLocalFiles(['教材.pdf','教材.pdf'],dir,{existsSync,readdirSync,join,copy});
  assert.deepEqual(duplicate.missing,['教材.pdf']);
  writeFileSync(current,'other');
  assert.ok(deliveryProblem(copy));
  writeFileSync(current,'current');
  writeFileSync(old,'unknown');
  assert.ok(deliveryProblem(copy));
  assert.equal(expectedPdfs(file,{root}).length,3);
});

test('同名だけでは統合しない。未照合の2件から先頭を選んで再添付しない', t => {
  const {root,file,old,current,dir} = fixture(t,false);
  writeFileSync(old,'old');
  writeFileSync(current,'other');
  assert.equal(expectedPdfs(file,{root}).length,2);
  assert.deepEqual(resolveLocalFiles(['教材.pdf'],dir,{existsSync,readdirSync,join}).missing,['教材.pdf']);
});

test('配布版がなければ本文同期を止める。カバーだけなら対象外', () => {
  const state={pdfVersionProblem:true,pdfPending:true,pdfLocal:false,imageMissing:[]};
  const result=classifySync({...state,bodyReason:'drift'});
  assert.equal(result.blocker,'pdf-version');
  assert.equal(result.needsPdfPull,false);
  assert.equal(classifySync({...state,coverReason:'input'}).status,'ready');
});

test('旧版だけある場合も指定の1部だけを復元し、台帳や手元の版が違えば同期しない', t => {
  const {root,file,old,current} = fixture(t);
  const copy = deliveryCopy(file,root);
  const entries = JSON.parse(readFileSync(join(root,'.claude/state/assets/drive-manifest.json'))).entries;
  writeFileSync(old,'old');
  const pull = deliveryForSync(copy,root,entries);
  assert.equal(pull.pdfPullPath,'content/note/test/2026/pdf/教材.pdf');
  assert.ok(classifySync({...pull,bodyReason:'drift',imageMissing:[]}).needsPdfPull);
  assert.ok(deliveryForSync(copy,root,{}).pdfVersionProblem);
  assert.ok(BLOCKERS['pdf-version'].action);
  writeFileSync(current,'current');
  assert.equal(deliveryForSync(copy,root,entries).pdfVersionProblem,false);
  writeFileSync(current,'changed');
  assert.ok(deliveryForSync(copy,root,entries).pdfVersionProblem);
});

test('新規環境ではDrive台帳で再公開判定し、復元後に実体の変更も検出する', async t => {
  const {root,file,current} = fixture(t);
  const prev=process.cwd();
  try {
    process.chdir(root);
    const {assetHash} = await import('../scripts/lib/note-republish-hash.mjs?delivery-test');
    const key=file.slice(root.length+1), initial=assetHash(key);
    writeFileSync(current,'current');
    assert.equal(assetHash(key),initial);
    writeFileSync(current,'changed');
    assert.notEqual(assetHash(key),initial);
  } finally { process.chdir(prev); }
});

test('建設部門の版指定は配布台帳と原稿の両方に一致し、指定の無い別冊を消さない', () => {
  const read = p => JSON.parse(readFileSync(p,'utf8'));
  const manifest=read(datasetPath('state.drive-manifest')).entries;
  let count=0;
  for (const folder of ['BK-01_道路','BK-I_必須科目I']) {
    const spec=read('content/note/技術士建設部門/magazines/'+folder+'/magazine-pdf.json');
    for(const a of spec.articles.filter(a=>a.deliveryCopy)){
      const file=join(process.cwd(),spec.srcDir,a.src);
      const copy=deliveryCopy(file);
      assert.match(readFileSync(file,'utf8'),/印刷用PDF/);
      assert.equal(manifest[[spec.srcDir,a.src.slice(0,-'article.md'.length)+copy.name].join('/')].sha256,copy.previousSha256);
      assert.equal(manifest[[spec.srcDir,a.src.slice(0,-'article.md'.length)+'pdf/'+copy.name].join('/')].sha256,copy.sha256);
      assert.deepEqual(expectedPdfs(file,{root:process.cwd()}),[copy.path]);
      count++;
    }
  }
  assert.equal(count,21);
});
