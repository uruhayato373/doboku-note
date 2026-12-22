/**
 * note-toc.mjs — note のエディタで「最初の h2 の直前」に目次ブロック（#toc-setting）を入れる共通部品。
 * note-publish（新規公開）と note-update-body（全文置換）が使う。
 *
 * 罠（2026-12-22 に 6 本が目次なしで公開された原因）:
 *   - エディタは滑らかスクロールで、長い記事では最初の h2 が画面に来るまで 2 秒以上かかる。固定の待ちで進むと、
 *     「+」がヘッダーの下に隠れたまま座標クリックし、ヘッダー（「閉じる」の文字）に当たる
 *     → 即時スクロールにし、位置が止まるのを待ち、クリックする点に本当に「+」があるかを確かめる。
 *   - #toc-setting はメニューを開いていなくても DOM にある。存在の確認や force クリックでは「押せた」ことにならない
 *     → 画面上で最前面に見えているときだけ押す。
 *   - 空段落の Range は位置が 0 で返る → 段落の要素の矩形で測る。
 *   - 本文の先頭に入れると導入段落の途中に割り込む → 必ず最初の h2 の直前。
 */
import { sleep } from './sleep.mjs';

/** 目次ノードと最初の h2 の並び（文書順の番号・無ければ -1）から結果を決める。 */
export function tocVerdict({ tocIdx, h2Idx }) {
  if (h2Idx < 0) return 'no-h2';
  if (tocIdx < 0) return 'missing';
  return tocIdx < h2Idx ? 'ok' : 'misplaced';
}

/** 一定間隔で read を呼び、同じ値が続けて times 回出たらその値を返す（出なければ null）。 */
export async function waitStable(read, { times = 3, intervalMs = 150, maxTries = 40, pause = sleep } = {}) {
  let prev; let same = 0;
  for (let i = 0; i < maxTries; i++) {
    const cur = await read();
    same = cur != null && cur === prev ? same + 1 : 1;
    if (cur != null && same >= times) return cur;
    prev = cur;
    await pause(intervalMs);
  }
  return null;
}

const readToc = (page) => page.evaluate(() => {
  const all = [...document.querySelectorAll('[contenteditable=true] *')];
  return { tocIdx: all.findIndex((el) => el.tagName === 'TABLE-OF-CONTENTS'), h2Idx: all.findIndex((el) => el.tagName === 'H2') };
});

const isBlankParagraphBeforeH2 = (page) => page.evaluate(() => {
  const p = document.querySelector('[contenteditable=true] h2')?.previousElementSibling;
  return p?.tagName === 'P' && !p.innerText.trim() && !p.querySelector('img');
});

/** 最初の h2（blank なら直前の空段落）の先頭へカーソルを置き、画面の中央で止まるまで待つ。 */
async function placeCaret(page, { blank }) {
  await page.evaluate((useBlank) => {
    const ed = document.querySelector('[contenteditable=true]');
    const h = ed.querySelector('h2');
    const el = useBlank ? h.previousElementSibling : h;
    ed.focus({ preventScroll: true });
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(true);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, blank);
  return waitStable(() => page.evaluate(() => Math.round(document.querySelector('[contenteditable=true] h2').getBoundingClientRect().top)));
}

/** カーソルのある空段落の横の「+」の中心。別の要素に隠れている・行が合わないときは null。 */
const menuPoint = (page) => page.evaluate(() => {
  const p = document.querySelector('[contenteditable=true] h2')?.previousElementSibling;
  if (!p || !p.contains(window.getSelection().anchorNode)) return null;
  const pr = p.getBoundingClientRect(); const cy = pr.top + pr.height / 2;
  for (const b of document.querySelectorAll('[aria-label="メニューを開く"]')) {
    const r = b.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    if (Math.abs(y - cy) <= r.height && b.contains(document.elementFromPoint(x, y))) return `${x},${y}`;
  }
  return null;
});

/** メニューが開いていて目次ボタンが最前面に見えていれば押す（見えていなければ null）。 */
const clickVisibleTocButton = (page) => page.evaluate(() => {
  const b = document.querySelector('#toc-setting');
  if (!b) return null;
  b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  const r = b.getBoundingClientRect();
  if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return null;
  b.click();
  return true;
});

/** 1 回だけ入れる。うまくいかなかった段の説明を返す（入ったら null）。 */
async function insertOnce(page) {
  // 直前がすでに空段落なら使い回す（やり直しのたびに空行を増やさない）
  if (!(await isBlankParagraphBeforeH2(page))) {
    if ((await placeCaret(page, { blank: false })) == null) return '最初の h2 の位置が止まらない';
    await page.keyboard.press('Enter');
    if (!(await waitStable(async () => (await isBlankParagraphBeforeH2(page)) || null, { times: 1 }))) return 'h2 の直前に空段落を作れない';
  }
  if ((await placeCaret(page, { blank: true })) == null) return '空段落の位置が止まらない';
  const at = await waitStable(() => menuPoint(page));
  if (!at) return '空段落の横に「+」が見えない';
  const [x, y] = at.split(',').map(Number);
  await page.mouse.click(x, y);
  if (!(await waitStable(() => clickVisibleTocButton(page), { times: 1 }))) return 'メニューの目次ボタンが見えない';
  if (!(await waitStable(async () => ((await readToc(page)).tocIdx >= 0 ? true : null), { times: 1 }))) return '目次ボタンを押しても目次が入らない';
  return null;
}

/**
 * 目次を最初の h2 の直前に入れて確かめる。入らないときは 1 回だけやり直す。
 * 位置が違うときは直さず止める（目次の要素を DOM から消すと、隣の h2 が段落に化ける・2026-12-22 実測）。
 * 戻り値: 'ok' | 'missing' | 'misplaced' | 'no-h2'。'ok' 以外は、呼び出し元が公開・保存を止める。
 */
export async function insertTocBlock(page, { tag = '[toc]', screenshot } = {}) {
  let status = tocVerdict(await readToc(page));
  for (let i = 0; i < 2 && status === 'missing'; i++) {
    let reason;
    try { reason = await insertOnce(page); } catch (e) { reason = e.message.split('\n')[0]; }
    status = tocVerdict(await readToc(page));
    if (status !== 'ok') {
      console.log(`${tag} 目次の挿入 ${i + 1} 回目: ${status}${reason ? `（${reason}）` : ''}`);
      await page.keyboard.press('Escape'); await sleep(500);
    }
  }
  if (screenshot) await page.screenshot({ path: screenshot }).catch(() => {});
  if (status === 'ok') console.log(`${tag} 目次 OK（最初の h2 の直前）`);
  else console.error(`${tag} ★目次を入れられない（${status}）★${screenshot ? ` 画面: ${screenshot}` : ''}`);
  return status;
}
