/**
 * note-live-publish.mjs — 公開済み note 記事をライブ更新する共有フロー。
 *
 * 呼び出し元は本文編集を完了し、保存前ゲートを通したあとに呼ぶこと。
 * 「公開に進む」→境界処理→「更新する」→通知「いいえ」までを担当する。
 */
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from './repository-paths.mjs';
import { sleep } from './sleep.mjs';
import { checkPaidLine } from './note-paid-line-check.mjs';


/**
 * 公開に進む →（有料なら境界設定）→ 更新する → 更新通知「いいえ」。
 * @param {import('playwright').Page} page
 * @param {string} noteId
 * @param {string} boundary 有料境界に使う H2 の先頭一致（「|」区切りの候補。確定前の検査は文字どおりに照合する）
 * @param {boolean} isPaid notePricing: paid のとき true
 * @param {{keepBoundary?: boolean, trialLineBottom?: boolean, membershipLock?: boolean, paidLineBottom?: boolean, screenshotPrefix?: string,
 *          preserveLines?: boolean, onSettings?: (page) => Promise<boolean>, report?: {reason?: string}}} options
 *   preserveLines: 本文を触っていない更新（カバー・タグだけ）。有料境界も試し読みラインも動かさず、存在だけ確かめて更新する。
 *     「更新する」が設定画面に既に出ていれば試し読みに入らない（入るとタグの入力状態が失われる・2026-07-23 実測）。
 *   onSettings: 設定画面に着いた直後（境界処理の前）に呼ぶ追加手順（タグの入力など）。false を返したら保存しない。
 *   expectTrial: frontmatter の memberTrial を宣言した無料記事。試し読みの画面が見つからなければ更新せず中断する（DN-1309）。
 *   report: 中断したとき report.reason に理由の語（'trial-guard' など）を書く。呼び出し側が中断台帳に残す。
 *   paidLineBottom: 有料記事の境界 line を本文の末尾へ置き直す（本文はほぼ全部無料・末尾だけ有料の記事用。2026-09-24 DN-0271）。
 *     下書きの line 位置は全文貼り替えで冒頭側へずれていることがある（序章 n3eb135ebdff7 で実測）ので、動かした後に
 *     line の前後のブロック数（前 ≥10・後 ≤1）で末尾に置けたと確かめられなければ保存しない。
 *     添付の漏れの検査（checkPaidLine）もしない（末尾まで無料で見せる記事なので、添付も無料側にあるのが正しい）。
 *   membershipLock: 会員限定で公開してよい記事（notePricing: membership）のとき true
 * @returns {Promise<boolean>}
 */
/**
 * 公開設定に「試し読みエリアを設定」が出たとき（記事がメンバーシップ特典マガジンに入っている）の行き先。
 * ラインを引かずに更新すると、note は全文を会員限定にする。無料の入口記事でこれを踏むと、
 * 誰でも読めていた記事が未ログインで読めなくなる（2026-09-23・コンクリート主任技士の
 * ペルソナ選択ガイドで実発生。更新前は本文 14,148 字を公開していた）。
 * @returns {'line-bottom'|'keep-locked'|'abort'}
 */
export function trialFlowAction({ trialLineBottom = false, membershipLock = false } = {}) {
  if (trialLineBottom) return 'line-bottom';
  if (membershipLock) return 'keep-locked';
  return 'abort';
}

/**
 * 設定画面の試し読みの状態から次の手を決める（2026-10-05 DN-0542）。
 * 「試し読みエリアを設定」ボタンが出る場合だけでなく、試し読みラインの画面（「ラインをこの場所に変更」が並ぶ）が
 * 直接開く場合がある。後者を境界の無い無料記事と扱うと、ラインを引かずに「更新する」を押し、note 側で確定しないまま
 * 「反映完了」と出ていた（主任技士の出題傾向分析 n39ce3c33eaa8 で実測。画面の出方は実行ごとに変わる）。
 * @param {{hasTrialButton?: boolean, trialLineButtons?: number, trialLineBottom?: boolean, membershipLock?: boolean}} state
 * @returns {'none'|'abort'|'abort-missing'|'line-bottom'|'keep-locked'} none＝試し読みの設定が無い記事。abort-missing＝expectTrial なのに画面が見つからない
 */
export function trialSettingsAction({ hasTrialButton = false, trialLineButtons = 0, trialLineBottom = false, membershipLock = false, expectTrial = false } = {}) {
  if (!hasTrialButton && trialLineButtons < 2) return expectTrial ? 'abort-missing' : 'none';
  return trialFlowAction({ trialLineBottom, membershipLock });
}

/**
 * 原稿 frontmatter の memberTrial と CLI のフラグから、試し読みラインの扱いを決める（DN-1309）。
 * --article の単発でも --list でも同じ関数を通す。フラグ（--trial-line-bottom / --keep-member-lock）は frontmatter より優先する。
 * expectTrial は frontmatter で宣言した記事だけ true（＝会員特典マガジンに入っていて試し読みの画面が出るはず）。
 * フラグはバッチ全体に掛かるので、宣言の代わりにはしない。
 * 2026-11-27、memberTrial: bottom の無料記事で試し読みの画面を検出できないまま「更新する」を押し、note 側で確定しなかった。
 * 宣言した記事で画面が見つからなければ、更新せずに止める（trialSettingsAction の 'abort-missing'）。
 * @returns {{ trialLineBottom: boolean, memberLock: boolean, expectTrial: boolean, error?: string }}
 */
export function resolveMemberTrial({ memberTrial = '', trialLineBottomFlag = false, keepMemberLockFlag = false } = {}) {
  const mt = String(memberTrial || '').trim();
  if (mt && mt !== 'bottom' && mt !== 'lock') {
    return { trialLineBottom: false, memberLock: false, expectTrial: false, error: `frontmatter の memberTrial は bottom か lock（受け取った値: ${mt}）` };
  }
  if (trialLineBottomFlag && keepMemberLockFlag) {
    return { trialLineBottom: false, memberLock: false, expectTrial: false, error: '--trial-line-bottom と --keep-member-lock は同時に指定できない' };
  }
  const trialLineBottom = trialLineBottomFlag || (!keepMemberLockFlag && mt === 'bottom');
  const memberLock = keepMemberLockFlag || (!trialLineBottomFlag && mt === 'lock');
  return { trialLineBottom, memberLock, expectTrial: Boolean(mt) };
}

/** 試し読みラインの候補ボタン（「ラインをこの場所に変更」）の数。2 つ以上あれば試し読みの画面が開いている。 */
async function countTrialLineButtons(page) {
  return page.evaluate(() => [...document.querySelectorAll('button,[role=button]')]
    .filter((button) => /ラインをこの場所に変更/.test(button.innerText || '')).length).catch(() => 0);
}

/** 試し読みラインを末尾の 1 つ手前に置き、確定した line を確かめる。置けなければ false（保存しない）。 */
async function setTrialLineBottom(page, shot, report) {
  const set = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button,[role=button]')].filter((button) => /ラインをこの場所に変更/.test(button.innerText || ''));
    if (buttons.length < 2) return { ok: false, count: buttons.length };
    const selected = buttons[buttons.length - 2];
    selected.scrollIntoView({ block: 'center' });
    selected.click();
    return { ok: true, count: buttons.length };
  });
  await sleep(3000);
  const hasLine = await page.evaluate(() => document.querySelector('.paywall-line') !== null);
  console.log(`[5b] 試し読みライン設置(末尾-1): buttons=${set.count} 確定line(.paywall-line)=${hasLine}`);
  await page.screenshot({ path: shot('trialline') });
  if (!set.ok || !hasLine) {
    console.error('[5b] ABORT: 試し読みライン設置を確認できず。保存せず中断（会員境界保護）。');
    report.reason = 'trial-line';
    return false;
  }
  return true;
}

/** ラインを動かさない更新の前に、有料の添付が無料側へ漏れていないかを確かめる（DN-1357）。漏れていれば false（保存しない）。 */
async function attachmentsBehindLine(page, noteId, shot, report) {
  if ((await checkPaidLine(page, noteId, { tag: '[5b]' })).ok) return true;
  console.error('[5b] ABORT: 添付が有料側にあると確認できず。保存せず中断（paywall 保護）。');
  report.reason = report.reason || 'boundary';
  await page.screenshot({ path: shot('boundary') });
  return false;
}

export async function publishLive(
  page,
  noteId,
  boundary = '試験問題|予想問題',
  isPaid = true,
  { keepBoundary = false, trialLineBottom = false, membershipLock = false, paidLineBottom = false, screenshotPrefix = 'nu',
    preserveLines = false, onSettings = null, report = {}, expectTrial = false } = {},
) {
  const shot = (name) => join(ROOT, `.tmp/${screenshotPrefix}-${name}-${noteId}.png`);

  // 公開に進む（自動保存の落ち着きを待ってからクリックし、設定ページ到達を polling）
  await sleep(3000);
  const next = page.getByRole('button', { name: '公開に進む' });
  if (!(await next.count())) {
    console.error('[5] ABORT: 「公開に進む」未検出。更新せず終了。');
    await page.screenshot({ path: shot('nonext') });
    return false;
  }
  let onSettingsPage = false;
  for (let attempt = 0; attempt < 3 && !onSettingsPage; attempt++) {
    if (await next.count()) await next.first().click();
    for (let i = 0; i < 8; i++) {
      await sleep(1800);
      const a = await page.getByRole('button', { name: '有料エリア設定' }).count();
      const u = await page.getByRole('button', { name: '更新する', exact: true }).count();
      const s = await page.getByRole('button', { name: '試し読みエリアを設定', exact: true }).count();
      if (a || u || s) { onSettingsPage = true; break; }
    }
  }
  if (!onSettingsPage) {
    console.error('[5] ABORT: 公開設定ページに到達せず。保存せず終了。');
    await page.screenshot({ path: shot('nosettings') });
    report.reason = 'no-settings';
    return false;
  }
  // 有料記事の設定画面には「有料エリア設定」がある。見えないまま「更新する」を押すと境界を確かめずに公開するので、
  // 少し待って読み直し、それでも無ければ保存せず中断する（DN-1552）。
  if (isPaid) {
    const paidArea = page.getByRole('button', { name: '有料エリア設定' });
    let found = (await paidArea.count()) > 0;
    for (let i = 0; i < 4 && !found; i++) { await sleep(1500); found = (await paidArea.count()) > 0; }
    if (!found) {
      console.error('[5b] ABORT: 有料記事なのに「有料エリア設定」が見つからない。保存せず中断（paywall 保護）。');
      report.reason = 'paid-area-missing';
      await page.screenshot({ path: shot('nopaidarea') });
      return false;
    }
  }
  if (onSettings && !(await onSettings(page))) {
    await page.screenshot({ path: shot('onsettings') });
    report.reason = report.reason || 'settings-step';
    return false;
  }

  if (preserveLines) {
    const area = page.getByRole('button', { name: '有料エリア設定' });
    const trial = page.getByRole('button', { name: '試し読みエリアを設定', exact: true });
    if (isPaid) {
      await area.first().click();
      let hasLine = false;
      for (let i = 0; i < 8 && !hasLine; i++) { await sleep(1200); hasLine = await page.evaluate(() => /このラインより先を有料にする/.test(document.body.innerText || '')); }
      if (!hasLine) { console.error('[5b] ABORT: 有料境界 line を確認できず。保存せず中断（paywall 保護）。'); report.reason = 'boundary'; return false; }
      if (!(await attachmentsBehindLine(page, noteId, shot, report))) return false;
      console.log('[5b] 有料境界を保持（動かさない）');
    } else if (await page.getByRole('button', { name: '更新する', exact: true }).count()) {
      console.log('[5b] 更新するへ直行（試し読みラインに触らない）');
    } else if (await trial.count()) {
      await trial.first().click(); await sleep(4000);
      console.log('[5b] 試し読みラインを動かさず更新へ進む');
    } else {
      console.log('[5b] 境界なし');
    }
    return clickUpdate(page, shot);
  }

  // 無料記事では note 側にボタンが見えても有料境界へ入らない。
  const area = isPaid ? page.getByRole('button', { name: '有料エリア設定' }) : { count: async () => 0 };
  if (!isPaid) console.log('[5b] 無料記事 → 有料境界の設定・検証をスキップ（試し読みの画面は続けて確かめる）');
  if (await area.count() && paidLineBottom) {
    console.log('[5b] 有料記事フロー（境界 line を本文の末尾へ置く）');
    await area.first().click(); await sleep(3500);
    const set = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('button,[role=button]')].filter((b) => /ラインをこの場所に変更/.test(b.innerText || b.getAttribute('aria-label') || ''));
      if (buttons.length < 2) return { ok: false, count: buttons.length };
      // 最後のボタン＝本文の一番最後（ライブの序章は末尾まで全部無料で読める位置に line がある）
      const selected = buttons[buttons.length - 1];
      selected.scrollIntoView({ block: 'center' });
      selected.click();
      return { ok: true, count: buttons.length };
    });
    await sleep(3000);
    const verify = await page.evaluate(() => {
      // 同じ文言の非表示要素がページ上部にあるので、表示中で文言が完全一致する要素だけを line とみなす
      const line = [...document.querySelectorAll('body *')].find((el) => (el.innerText || '').trim() === 'このラインより先を有料にする'
        && el.offsetParent !== null && el.getBoundingClientRect().height > 0);
      if (!line) return { found: false };
      // ブロックは見出し・段落・リスト単位で数える（li を 1 つずつ数えない）
      const blocks = [...document.querySelectorAll('h2, h3, p, figure, ul, ol, blockquote')].filter((b) => !b.parentElement?.closest('ul, ol, blockquote')
        && (b.innerText || '').trim() && !/ラインをこの場所に変更|このラインより先/.test(b.innerText || ''));
      let before = 0; let after = 0;
      for (const b of blocks) {
        const pos = line.compareDocumentPosition(b);
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) before++;
        else if (pos & Node.DOCUMENT_POSITION_FOLLOWING) after++;
      }
      return { found: true, before, after };
    });
    console.log(`[5b] 有料 line 設置(末尾): buttons=${set.count} ${JSON.stringify(verify)}`);
    await page.screenshot({ path: shot('paidlinebottom') });
    if (!set.ok || !verify.found || verify.after > 1 || verify.before < 10) {
      console.error('[5b] ABORT: 有料境界 line を末尾に置けたと確認できず。保存せず中断（paywall 保護）。');
      report.reason = report.reason || 'boundary';
      return false;
    }
  } else if (await area.count() && keepBoundary) {
    console.log('[5b] 有料記事フロー（既存境界を保持・動かさない）');
    await area.first().click();
    let hasLine = false;
    for (let i = 0; i < 8 && !hasLine; i++) {
      await sleep(1200);
      hasLine = await page.evaluate(() => /このラインより先を有料にする/.test(document.body.innerText || ''));
    }
    await page.screenshot({ path: shot('keepboundary') });
    console.log('[5b] 既存境界line=' + hasLine);
    if (!hasLine) {
      console.error('[5b] ABORT: 有料記事だが既存境界lineを確認できず。保存せず中断（paywall保護）。');
      report.reason = report.reason || 'boundary';
      return false;
    }
    if (!(await attachmentsBehindLine(page, noteId, shot, report))) return false;
  } else if (await area.count()) {
    console.log('[5b] 有料記事フロー（境界を試験/予想問題 H2 直前へ再設定）');
    await area.first().click(); await sleep(3500);
    const target = await page.evaluate((pattern) => {
      const re = new RegExp('^(' + pattern + ')');
      const isLineButton = (el) =>
        (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') &&
        /ラインをこの場所に変更/.test(el.innerText || el.getAttribute('aria-label') || '');
      const sequence = Array.from(document.querySelectorAll('h1,h2,h3,button,[role=button]'));
      const headingIndex = sequence.findIndex((el) => el.tagName === 'H2' && re.test((el.innerText || '').trim()));
      if (headingIndex < 0) return { ok: false, reason: 'no boundary h2' };
      let button = null;
      for (let i = headingIndex - 1; i >= 0; i--) {
        if (isLineButton(sequence[i])) { button = sequence[i]; break; }
      }
      if (!button) return { ok: false, reason: 'no preceding line-button' };
      document.querySelectorAll('[data-np-target]').forEach((el) => el.removeAttribute('data-np-target'));
      button.setAttribute('data-np-target', '1');
      return { ok: true, heading: (sequence[headingIndex].innerText || '').slice(0, 24) };
    }, boundary);
    console.log('[5b] boundary target:', JSON.stringify(target));
    if (!target.ok) {
      console.error('[5b] ABORT: 有料境界の基準(試験/予想問題 H2)を特定できず。保存せず中断。--keep-boundary か --boundary-h2 を検討。');
      report.reason = report.reason || 'boundary';
      await page.screenshot({ path: shot('boundary') });
      return false;
    }
    const clicked = await page.evaluate(() => {
      const el = document.querySelector('[data-np-target="1"]');
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    });
    if (!clicked) {
      console.error('[5b] ABORT: data-np-target ボタンを DOM 上で特定できず。');
      report.reason = report.reason || 'boundary';
      await page.screenshot({ path: shot('boundary') });
      return false;
    }
    await sleep(2500);
    const verify = await checkPaidLine(page, noteId, { boundary, tag: '[5b]' });
    await page.screenshot({ path: shot('boundary') });
    if (!verify.ok) {
      console.error('[5b] ABORT: 有料境界が境界見出しの直前に揃わないか、添付が無料側にある。保存せず中断（paywall 保護）。');
      report.reason = report.reason || 'boundary';
      return false;
    }
  } else {
    // 試し読みの画面は設定画面より遅れて開くことがある（2026-11-27）。1 回の読み取りで「無い」と決めず、少し待って読み直す。
    // memberTrial を宣言した記事は出るはずなので長めに待つ。
    let hasTrialButton = false; let trialLineButtons = 0;
    for (let i = 0; i < (expectTrial ? 8 : 3); i++) {
      if (i) await sleep(1500);
      hasTrialButton = (await page.getByRole('button', { name: '試し読みエリアを設定', exact: true }).count()) > 0;
      trialLineButtons = hasTrialButton ? 0 : await countTrialLineButtons(page);
      if (hasTrialButton || trialLineButtons >= 2) break;
    }
    const action = trialSettingsAction({ hasTrialButton, trialLineButtons, trialLineBottom, membershipLock, expectTrial });
    if (action === 'abort-missing') {
      report.reason = 'trial-missing';
      console.error('[5b] ABORT: frontmatter に memberTrial があるのに、試し読みの画面（「試し読みエリアを設定」かライン候補）が見つからない。'
        + 'ラインを置けないまま「更新する」を押すと note 側で確定しない（2026-11-27）。保存せず中断。'
        + '記事を会員特典マガジンから外したのなら frontmatter の memberTrial を消して再実行する。');
      await page.screenshot({ path: shot('trialmissing') });
      return false;
    }
    if (action === 'none') {
      console.log('[5b] 無料記事（有料エリア設定ボタンなし）→ 境界処理をスキップ');
    } else if (action === 'abort') {
      report.reason = 'trial-guard';
      console.error('[5b] ABORT: この記事はメンバーシップ特典マガジンに入っており、ラインを引かずに更新すると全文が会員限定になる。'
        + '誰でも読める状態を保つなら --trial-line-bottom（ラインを末尾直前に置く）、意図して全文ロックしている記事なら'
        + ' --keep-member-lock で再実行する。保存せず中断。');
      await page.screenshot({ path: shot('trialguard') });
      return false;
    } else {
      console.log('[5b] メンバーシップ試し読みフロー'
        + (hasTrialButton ? '' : '（試し読みの画面が直接開いた）')
        + (action === 'line-bottom' ? '（ラインを末尾直前に設置＝ほぼ全文プレビュー）' : '（ラインを動かさず更新へ進む）'));
      if (hasTrialButton) {
        await page.getByRole('button', { name: '試し読みエリアを設定', exact: true }).first().click();
        await sleep(4000);
      }
      if (action === 'line-bottom') {
        if (!(await setTrialLineBottom(page, shot, report))) return false;
      } else {
        await page.screenshot({ path: shot('trialarea') });
      }
    }
  }

  return clickUpdate(page, shot);
}

/** 「更新する」→ 更新通知「いいえ」。 */
async function clickUpdate(page, shot) {
  let updated = false;
  for (const label of ['更新する', '更新']) {
    const button = page.getByRole('button', { name: label, exact: label === '更新する' });
    if (await button.count()) {
      await button.first().click();
      updated = true;
      console.log(`[5c] 「${label}」クリック`);
      break;
    }
  }
  if (!updated) {
    console.error('[5c] ABORT: 「更新する」未検出。');
    await page.screenshot({ path: shot('noupdate') });
    return false;
  }

  await sleep(2500);
  let notifyHandled = false;
  for (let i = 0; i < 6 && !notifyHandled; i++) {
    const no = page.getByRole('button', { name: 'いいえ', exact: true });
    if (await no.count()) {
      await no.first().click();
      notifyHandled = true;
      console.log('[5d] 更新通知ダイアログ→「いいえ」');
      break;
    }
    await sleep(1200);
  }
  if (!notifyHandled) console.log('[5d] 通知ダイアログ未検出（既に確定/通知なしの可能性）');
  await sleep(3000);
  await page.screenshot({ path: shot('done') });
  return true;
}
