/**
 * note-attach.mjs — note エディタへのファイル添付（PDF ダウンロードカード）の共有実装
 *
 * note-attach-file.mjs（単体添付 CLI）の中核を関数化したもの。同一ブラウザセッション内で
 * 添付できるので、**全文置換のあとに同じセッションで添付を復元**する用途に使える
 * （note-update-body --reattach-pdf）。
 *
 * なぜ必要か: note の PDF 添付はプラットフォーム機能で markdown に現れない。全文置換
 * （Ctrl+A → Delete → paste）は添付カードごと消し、SoT には戻す材料が無いため
 * **購入者が代金を払って PDF を受け取れなくなる**（2026-07-28 に建設部門 196 本で発生）。
 * 従来は「添付を検出したら中断」しかなく、本文を直したい記事は手作業の再添付が必要だった。
 *
 * caret 位置の注意: `Control+End` は Windows 専用で Mac では効かず、PDF が本文先頭
 * （＝無料プレビュー内）に入って**有料 PDF が無料流出**する（2026-07-04 実測）。
 * ここでは JS の Range で contenteditable 末尾へ確実に移動する。
 */

import { deliveryProblem } from './note-delivery-copy.mjs';
import { sleep } from './sleep.mjs';


/**
 * エディタ本文に見えている添付ファイル名（*.pdf）。全文置換の前に記録して復元に使う。
 * 本文中の URL（出典の …/xxx.pdf など）は添付ではないので数えない（2026-10-01 に出典 URL を添付と誤認して中断した）。
 */
export async function listAttachedFiles(page) {
  const names = await page.evaluate(() =>
    ((document.querySelector('[contenteditable=true]')?.innerText || '').match(/\S+\.pdf/gi) || []),
  );
  return names.filter((n) => !/https?:\/\//i.test(n));
}

/** Save an unpublished editor change, then verify the requested attachment survived reload. */
export async function saveAttachmentDraft(page, { noteId, expectedFile }) {
  const save = page.getByRole('button', { name: /^(?:下書き保存|一時保存)$/ });
  if (await save.count() !== 1) return { ok: false, reason: '下書き保存・一時保存ボタンを特定できない', files: [] };
  await save.click();
  await page.waitForTimeout(3500);
  await page.goto(`https://editor.note.com/notes/${noteId}/edit/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[contenteditable=true]', { timeout: 30000 });
  await page.waitForTimeout(2500);
  const files = await listAttachedFiles(page);
  return { ok: files.includes(expectedFile), reason: files.includes(expectedFile) ? null : '再読込後に対象PDFがない', files };
}

/**
 * 公開ページ（ログイン済みの作者コンテキスト）に載っている添付ダウンロードリンクの数。
 * 有料エリアの添付カードは未ログインでは見えないので、作者として数えるのが唯一の実測手段。
 * 開けない・数えられないときは null（呼び出し側は失敗として扱う）。
 */
export async function countLiveAttachments(page, noteUrl) {
  try {
    await page.goto(noteUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(2000);
    return await page.evaluate(() => [...document.querySelectorAll('a')]
      .filter((a) => /api\/v2\/attachments\/download/.test(a.getAttribute('href') || '')).length);
  } catch {
    return null;
  }
}

/** note の添付アップロードの API（attachFileInEditor が応答を控える） */
export const UPLOAD_API = /\/api\/v\d+\/attachments\/upload/;

/** 控えたアップロードの応答を失敗理由の一部にする（pure）。応答が無ければ送信されていない。 */
export function describeUploads(uploads) {
  if (!uploads.length) return 'アップロードの応答なし';
  return uploads.map((u) => `アップロードの応答 ${u.status}${u.body ? ` ${u.body}` : ''}`).join(' / ');
}

/** エディタ内の埋め込み（figure / embedded-service / data-name）の数。添付成否の判定に使う。 */
export async function countEmbeds(page) {
  return await page.evaluate(() =>
    document.querySelectorAll('[contenteditable=true] figure, [contenteditable=true] [embedded-service], [contenteditable=true] [data-name]').length,
  );
}

/** 挿入メニューを開く。ボタンは見えているのにクリックが返らないことがある（2026-12-26・neb0cae7fce5a）ので、開いていなければ 1 回だけ押し直す。 */
export async function openInsertMenu(button, fileItem, waitMs = 2000) {
  try {
    await button.click({ timeout: 8000 });
  } catch (e) {
    if (await fileItem.count()) return;
    console.log(`[attach] メニューのクリックが返らない → 1 回だけ押し直す（${e.message.split('\n')[0]}）`);
    await sleep(waitMs);
    await button.click({ timeout: 8000 });
  }
}

/**
 * エディタへファイルを1件添付する。保存はしない（呼び出し側が公開フローを回す）。
 * @param {import('playwright').Page} page
 * @param {string} fileAbs 添付する絶対パス
 * @param {{anchor?: string|null, timeoutMs?: number}} opts anchor 指定時はその文字列を含む最小段落の直後へ挿入
 * @returns {Promise<{ok:boolean, reason?:string, embedsBefore:number, embedsAfter:number}>}
 */
export async function attachFileInEditor(page, fileAbs, { anchor = null, timeoutMs = 60000 } = {}) {
  await page.click('[contenteditable=true]');
  await sleep(500);
  const pos = await page.evaluate((a) => {
    const ed = document.querySelector('[contenteditable=true]');
    if (!ed) return { ok: false };
    ed.focus();
    let target = null;
    if (a) {
      let best = Infinity;
      for (const b of ed.querySelectorAll('p, h1, h2, h3, h4, h5, li')) {
        const t = b.textContent || '';
        if (t.includes(a) && t.length < best) { target = b; best = t.length; }
      }
      if (!target) return { ok: false };
    }
    const node = target || ed;
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(false); // false=末尾
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
    return { ok: true, anchored: !!target };
  }, anchor);
  if (!pos.ok) return { ok: false, reason: anchor ? `anchor 未検出: ${anchor}` : 'editor 未検出', embedsBefore: 0, embedsAfter: 0 };

  await sleep(400);
  await page.keyboard.press('Enter');
  await sleep(1200);

  const embedsBefore = await countEmbeds(page);
  const menu = page.locator('[aria-label="メニューを開く"]');
  if (!(await menu.count())) return { ok: false, reason: 'メニューを開く 未検出', embedsBefore, embedsAfter: embedsBefore };
  const fileItem = page.getByText('ファイル', { exact: true });
  await openInsertMenu(menu.last(), fileItem);
  await sleep(1200);

  if (!(await fileItem.count())) return { ok: false, reason: 'メニューに「ファイル」未検出', embedsBefore, embedsAfter: embedsBefore };

  // アップロードの API の応答を控える。カードが出ないとき、上限・一時障害・未送信のどれかを見分ける材料にする
  // （2026-11-24 の下水道の 8 本は応答を残しておらず、原因を決められなかった・DN-1301）
  const uploads = [];
  const onResponse = async (res) => {
    if (!UPLOAD_API.test(res.url())) return;
    let body = '';
    try { body = (await res.text()).replace(/\s+/g, ' ').slice(0, 200); } catch { /* 本文を読めない応答は状態だけ残す */ }
    uploads.push({ status: res.status(), body });
  };
  page.on('response', onResponse);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 12000 }),
    fileItem.first().click(),
  ]);
  await chooser.setFiles(fileAbs);

  // アップロード完了をポーリング（note のアップロードは遅延・混雑する）。
  // 判定はファイル名の完全一致に頼らない——note はカード上のファイル名を省略表示するため、
  // 長い日本語名（例「建設部門-施工計画-R08予想-II-1-予想問題と模範解答.pdf」41字）だと
  // innerText に全体が現れず、アップロード成功なのに失敗と誤診する（2026-07-31 に 3 本）。
  // ①埋め込み数の増加 ②本文中の ".pdf" 出現数の増加 ③名前の先頭 10 字の出現、のどれかで成立。
  const base = fileAbs.split(/[\\/]/).pop();
  const head = base.slice(0, 10);
  const pdfCountBefore = await page.evaluate(() => ((document.querySelector('[contenteditable=true]')?.innerText || '').match(/\.pdf/gi) || []).length);
  let embedsAfter = embedsBefore;
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await sleep(3000);
    const st = await page.evaluate((h) => {
      const ed = document.querySelector('[contenteditable=true]');
      const txt = ed?.innerText || '';
      return {
        embeds: document.querySelectorAll('[contenteditable=true] figure, [contenteditable=true] [embedded-service], [contenteditable=true] [data-name]').length,
        pdfCount: (txt.match(/\.pdf/gi) || []).length,
        hasHead: txt.includes(h),
      };
    }, head);
    embedsAfter = st.embeds;
    if (st.embeds > embedsBefore || st.pdfCount > pdfCountBefore || st.hasHead) { page.off('response', onResponse); return { ok: true, embedsBefore, embedsAfter }; }
  }
  page.off('response', onResponse);
  return { ok: false, reason: `アップロード後にカードが現れない（embeds ${embedsBefore}→${embedsAfter} / pdf件数 ${pdfCountBefore} / ${describeUploads(uploads)}）`, embedsBefore, embedsAfter, uploads };
}

/**
 * 添付ファイル名 → ローカル実ファイルの解決。記事 dir 直下と dir/pdf/ を探す。
 * 復元できない添付が1つでもあれば呼び出し側は**全文置換をしない**（消して戻せない状態を作らない）。
 * 同名が 2 本あるときは pickDuplicate（版の照合・note-pdf-freshness の pickRegisteredCopy）が選んだ 1 本だけを使う。
 */
export function resolveLocalFiles(names, articleDir, { existsSync, readdirSync, join, copy = null, pickDuplicate = () => null }) {
  const pool = [];
  for (const d of [articleDir, join(articleDir, 'pdf')]) {
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) if (/\.pdf$/i.test(f)) pool.push({ base: f, abs: join(d, f) });
  }
  const resolved = [];
  const missing = [];
  const stem = s => s.replace(/\.pdf$/i, '').normalize('NFC');
  const seen = new Set();
  for (const n of names) {
    const base = n.split(/[\\/]/).pop();
    if (seen.has(stem(base))) { missing.push(base); continue; }
    seen.add(stem(base));
    const matches = pool.filter(p => stem(p.base) === stem(base));
    if (copy && stem(base) === stem(copy.name)) {
      if (deliveryProblem(copy)) missing.push(base);
      else resolved.push({ base: copy.name, abs: copy.path });
    } else if (matches.length === 1) resolved.push(matches[0]);
    else {
      const picked = matches.length > 1 ? pickDuplicate(matches.map((m) => m.abs)) : null;
      const match = picked && matches.find((m) => m.abs === picked);
      if (match) resolved.push(match);
      else missing.push(base);
    }
  }
  return { resolved, missing, poolSize: pool.length };
}
