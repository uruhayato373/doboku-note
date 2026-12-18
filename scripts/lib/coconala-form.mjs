/**
 * coconala-form.mjs — サービス内容編集フォーム（/mypage/services/{id}）の充填ロジック
 * ---------------------------------------------------------------------------
 * publish（新規）/ edit（既存）の両方が使う。2026-07-18 の旧フォームは CakePHP 型
 * name=data[Service][...]・id=#Service*。2026-11-01 の既存出品編集は Vue フォーム。
 *
 * フィールド対応（実機ディスカバリ）:
 *   #ServiceOverview          サービスタイトル（旧フォーム）          ← catalog.title
 *   #ServiceCatchphrase       キャッチコピー（text・max255）          ← listings.catchphrase
 *   #ServiceCategory          大カテゴリ（select・value）             ← listings.category.master
 *   #ServiceSubCategory       サブカテゴリ（select・value・cascading） ← listings.category.sub
 *   #ServiceMasterCategoryTypeId カテゴリタイプ（select・任意）        ← listings.category.type
 *   provision_format radio    提供形式（1=テキスト完結/2=制作物/3=PDF）← listings.provisionFormat
 *   #ServiceHead              サービス内容 本文（textarea・max1000）   ← listings.body
 *   #ServiceBody              購入にあたってのお願い（textarea・max500）← listings.purchaseNote
 *   #ServicePrice             価格（select・option text "N,NNN円"）    ← catalog.priceYen
 *   #ServiceDeliveryTime      お届け日数（text・max2）                ← listings.deliveryDays
 * 現行の既存出品は textarea/combobox をラベルと placeholder で指定し、FAQ・オプションも投入。
 * 送信ボタン: 「下書きで保存」/「公開する」/「更新する」
 * ---------------------------------------------------------------------------
 */

import { sleep } from './sleep.mjs';

/** 促進モーダル（c-serviceDialog / tw-z-modal）が被さっていたら閉じる */
export async function dismissModal(page) {
  for (let i = 0; i < 3; i++) {
    const hasModal = await page.evaluate(() => !!document.querySelector('[class*="serviceDialog"], .tw-z-modal'));
    if (!hasModal) return;
    const close = page.getByRole('button', { name: '閉じる' });
    if (await close.count()) { try { await close.first().click({ timeout: 4000 }); } catch {} }
    await sleep(500);
    await page.keyboard.press('Escape'); await sleep(500);
  }
}

// ココナラの検証は jQuery で keyup/change/blur を監視する。Playwright の fill() は input しか
// 発火せず chkrequired の内部状態が更新されない（＝値は見えるのに「記入エラー」で保存拒否）。
// fill 後に keyup/change/blur を明示 dispatch して検証状態を確定させる。
async function fireValidation(page, sel) {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return;
    el.focus();
    for (const t of ['input', 'keyup', 'change', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true }));
  }, sel);
}

async function fillIfPresent(page, sel, value, { tag, label }) {
  if (value == null || value === '') return `${label}: (空・skip)`;
  const el = page.locator(sel).first();
  if (!(await el.count())) return `${label}: selector 不在(${sel})`;
  await el.click();
  await el.fill(String(value));
  await fireValidation(page, sel);
  return `${label}: set (${String(value).length}字)`;
}

async function fillVueServiceForm(page, fields) {
  const log = [], warnings = [];
  const fill = async (selector, value, label) => {
    if (value === undefined) return;
    const el = page.locator(selector);
    if (await el.count() !== 1) { warnings.push(`${label} の入力欄が一意に見つからない`); return; }
    await el.fill(String(value));
    if (await el.inputValue() !== String(value)) warnings.push(`${label} の入力値が一致しない`);
    else log.push(`${label}: set`);
  };
  if (fields.title !== undefined) {
    const title = String(fields.title).replace(/ます$/, '');
    if ([...title].length > 23) warnings.push(`title が現行フォームの23字上限を超える（${[...title].length}字）`);
    await fill('textarea[placeholder^="例）小さいお子さん向け"]', title, 'title');
  }
  if (fields.catchphrase !== undefined) await fill('textarea[placeholder="キャッチコピーを入力してください"]', fields.catchphrase, 'catchphrase');
  if (fields.category) {
    const labels = String(fields.category._labels || '').split(' > ').map((s) => s.replace(/（.*$/, ''));
    for (const [name, expected] of [['カテゴリ', labels[0]], ['小カテゴリ', labels[1]], ['カテゴリタイプ', labels[2]]]) {
      let actual = (await page.getByRole('combobox', { name, exact: true }).textContent().catch(() => '')).trim();
      // 新規の下書きはカテゴリが未選択（「選択してください」）で価格欄も無効のまま。期待値の選択肢を選ぶ（2026-11-02）
      if (expected && actual !== expected) {
        try {
          await page.getByRole('combobox', { name, exact: true }).click({ timeout: 8000 });
          await page.getByRole('option', { name: expected, exact: true }).click({ timeout: 8000 });
          await sleep(1500);
          actual = (await page.getByRole('combobox', { name, exact: true }).textContent().catch(() => '')).trim();
        } catch { /* 不一致のまま下の warnings に出す */ }
      }
      if (!expected || actual !== expected) warnings.push(`${name} がカタログと不一致（${actual} / ${expected}）`);
      else log.push(`${name}: ${actual}`);
    }
  }
  if (fields.genreFacets?.length) {
    for (const value of fields.genreFacets) {
      const box = page.locator(`input[type="checkbox"][id$="-${value}"]`);
      if (await box.count() === 1 && !await box.isChecked()) await box.check({ force: true }).catch(() => {});
      if (await box.count() !== 1 || !await box.isChecked()) warnings.push(`genreFacets ${value} が未選択`);
    }
  }
  if (fields.provisionFormat) {
    const radio = page.locator(`input[type="radio"][name$="-provision-format"][value="${fields.provisionFormat}"]`);
    if (await radio.count() !== 1) warnings.push('provisionFormat が見つからない');
    else if (!await radio.isChecked()) await radio.check({ force: true });
  }
  if (fields.body !== undefined) await fill('textarea[placeholder^="サービスの内容、ユーザーのメリット"]', fields.body, 'body');
  if (fields.purchaseNote !== undefined) await fill('textarea[placeholder^="ユーザーに必ず書いて欲しい情報"]', fields.purchaseNote, 'purchaseNote');
  if (fields.priceYen !== undefined) {
    const price = `${Number(fields.priceYen).toLocaleString('en-US')}円`;
    const combo = page.getByRole('combobox', { name: 'サービス価格' });
    if (await combo.count() !== 1) warnings.push('サービス価格の選択欄が見つからない');
    else {
      await combo.click();
      const option = page.getByRole('option', { name: price, exact: true });
      if (await option.count() !== 1) warnings.push(`価格 ${price} が選択肢にない`);
      else { await option.click(); log.push(`price: ${price}`); }
      if ((await combo.textContent()).trim() !== price) warnings.push(`価格の表示が ${price} と一致しない`);
    }
  }
  if (fields.subscribable !== undefined) {
    // 「このサービスを定期購入可能にする」（id 末尾 -can-subscribe・2026-11-19 実機確認）
    const box = page.locator('input[type="checkbox"][id$="-can-subscribe"]');
    if (await box.count() !== 1) warnings.push('定期購入のチェック欄が見つからない');
    else {
      if (await box.isChecked() !== fields.subscribable) await box.setChecked(fields.subscribable, { force: true }).catch(() => {});
      if (await box.isChecked() !== fields.subscribable) warnings.push(`定期購入のチェックが ${fields.subscribable} にならない`);
      else log.push(`subscribable: ${fields.subscribable}`);
    }
  }
  // カテゴリに応じて増える必須のチェック欄（受講形式・用途・対応可能時間帯・レベル・2026-11-30 実機確認）。
  // 出品文の checkboxGroups に { 見出し: [選ぶ項目] } で書く。見出しの近くのチェック欄を項目名で選び、ほかは外す。
  if (fields.checkboxGroups) {
    // 画面の作り（2026-11-30 実機確認）: fieldset > legend の見出し、ul > li の中の label に項目名と、チェック欄（input か role=checkbox）
    for (const [head, labels] of Object.entries(fields.checkboxGroups)) {
      const set = page.locator('fieldset').filter({ has: page.locator('legend', { hasText: head }) });
      if (await set.count() !== 1) { warnings.push(`${head} の欄が見つからない（${await set.count()} 件）`); continue; }
      const items = set.locator('li');
      const chosen = [];
      for (let i = 0; i < await items.count(); i++) {
        const li = items.nth(i);
        const text = (await li.innerText()).trim();
        const box = li.locator('input[type="checkbox"], [role="checkbox"]').first();
        if (await box.count() !== 1) continue;
        const isOn = async () => (await box.getAttribute('aria-checked')) === 'true' || await box.isChecked().catch(() => false);
        if (labels.includes(text) !== await isOn()) { await li.locator('label').first().click(); await sleep(200); }
        if (await isOn()) chosen.push(text);
      }
      const missing = labels.filter((l) => !chosen.includes(l));
      const extra = chosen.filter((l) => !labels.includes(l));
      if (missing.length || extra.length) warnings.push(`${head} を合わせられない（足りない: ${missing.join('・') || 'なし'}／余計: ${extra.join('・') || 'なし'}）`);
      else log.push(`${head}: ${chosen.join('・')}`);
    }
  }
  if (fields.deliveryDays !== undefined) await fill('input[type="text"][id$="-days"]', fields.deliveryDays, 'deliveryDays');
  if (fields.orderLimit !== undefined) await fill('input[type="text"][id$="-order-limit"]', fields.orderLimit, 'orderLimit');
  if (fields.faq?.length) {
    const questions = page.locator('textarea[placeholder="よくある質問を入力する"]');
    const answers = page.locator('textarea[placeholder="質問の回答を入力する"]');
    // 新規の下書きは FAQ 欄が 0 件。件数が揃うまで「よくある質問を追加」を押す（2026-11-02）
    const addFaq = page.getByRole('button', { name: 'よくある質問を追加' });
    for (let n = 0; n < 12 && await questions.count() < fields.faq.length && await addFaq.count() === 1; n++) {
      await addFaq.click(); await sleep(500);
    }
    if (await questions.count() !== fields.faq.length || await answers.count() !== fields.faq.length) warnings.push('FAQ の画面件数がカタログと一致しない');
    else for (let i = 0; i < fields.faq.length; i++) {
      await questions.nth(i).fill(fields.faq[i].q);
      await answers.nth(i).fill(fields.faq[i].a);
    }
    if (!warnings.some((x) => x.startsWith('FAQ'))) log.push(`faq: ${fields.faq.length} 件`);
  }
  // 空の配列は「投入しない」の意味が残る（新規出品の有料オプションは公開後に画面で足すので、カタログが 0 件でも live にある）。
  // 空の配列で live のオプションを全部消すのは定期購入の出品だけ（2026-11-19）
  if (Array.isArray(fields.options) && (fields.options.length > 0 || fields.subscribable === true)) {
    const add = page.getByRole('button', { name: '有料オプションを追加' });
    if (await add.count() !== 1 || fields.options.length > 10) warnings.push('有料オプションの入力欄または件数が不正');
    else {
      const section = add.locator('xpath=../..');
      const names = section.locator('textarea[placeholder="オプションを入力する"]');
      // カタログより多い有料オプションは末尾から、その項目の「この項目を削除する」で消す（2026-11-19 実機確認）。
      // 同じ文言のボタンが FAQ にもあるので、オプション欄の祖先の中のボタンだけを押す。押すと「本当に削除しますか？」の
      // confirm が出る。Playwright は既定で dialog を閉じる（＝キャンセル）ので、この削除のときだけ承認する
      for (let n = 0; n < 12 && await names.count() > fields.options.length; n++) {
        const before = await names.count();
        const own = names.last().locator('xpath=ancestor::*[.//button[normalize-space()="この項目を削除する"]][1]').getByRole('button', { name: 'この項目を削除する' });
        if (await own.count() !== 1) break;
        const onDialog = async (d) => { if (d.type() === 'confirm' && d.message().includes('削除')) await d.accept(); else await d.dismiss(); };
        page.once('dialog', onDialog);
        await own.click();
        await page.waitForFunction((k) => document.querySelectorAll('textarea[placeholder="オプションを入力する"]').length < k, before, { timeout: 5000 }).catch(() => {});
        page.off('dialog', onDialog);
      }
      if (await names.count() > fields.options.length) warnings.push('画面の有料オプションがカタログより多い');
      else {
        while (await names.count() < fields.options.length) {
          const before = await names.count();
          await add.click();
          await page.waitForFunction((n) => document.querySelectorAll('textarea[placeholder="オプションを入力する"]').length > n, before, { timeout: 5000 });
        }
        const combos = section.getByRole('combobox');
        if (await combos.count() !== fields.options.length * 2) warnings.push('有料オプションの価格・公開状態欄が揃っていない');
        else for (let i = 0; i < fields.options.length; i++) {
          const option = fields.options[i];
          await names.nth(i).fill(option.title);
          const price = `${Number(option.priceYen).toLocaleString('en-US')}円`;
          const combo = combos.nth(i * 2);
          await combo.click();
          const choice = page.getByRole('option', { name: price, exact: true });
          if (await choice.count() !== 1) warnings.push(`有料オプション ${i + 1} の価格 ${price} が選択肢にない`);
          else await choice.click();
          if ((await combo.textContent()).trim() !== price) warnings.push(`有料オプション ${i + 1} の価格が一致しない`);
          if ((await combos.nth(i * 2 + 1).textContent()).trim() !== '公開') warnings.push(`有料オプション ${i + 1} が公開設定でない`);
        }
        if (!warnings.some((x) => x.startsWith('有料オプション') || x.startsWith('画面の有料'))) log.push(`options: ${fields.options.length} 件`);
      }
    }
  }
  return { log, warnings };
}

/**
 * フォームを充填する。fields のうち渡されたものだけ埋める（edit の部分更新に対応）。
 * @returns {Promise<{log:string[], warnings:string[]}>}
 */
export async function fillServiceForm(page, fields, { tag = '[form]' } = {}) {
  const log = [];
  const warn = [];
  await dismissModal(page);
  if (await page.locator('textarea[placeholder^="例）小さいお子さん向け"]').count()) return fillVueServiceForm(page, fields);

  // タイトル: ココナラのサービスタイトル欄は末尾「ます」が固定サフィックスで自動付与される
  // （「※『ます』は必須のため削除できません」）。カタログの「〜します」をそのまま入れると
  // 公開表示が「〜しますます」と二重になるため、末尾の「ます」を1つ剥がして入れる。
  if (fields.title !== undefined) {
    const titleForForm = String(fields.title).replace(/ます$/, '');
    log.push(await fillIfPresent(page, '#ServiceOverview', titleForForm, { tag, label: 'title(末尾ます剥がし)' }));
  }
  if (fields.catchphrase !== undefined) {
    const clen = [...String(fields.catchphrase || '')].length;
    if (fields.catchphrase && (clen < 15 || clen > 30)) warn.push(`catchphrase が15〜30字の範囲外（${clen}字）＝公開時に記入エラーになる`);
    log.push(await fillIfPresent(page, '#ServiceCatchphrase', fields.catchphrase, { tag, label: 'catchphrase' }));
  }

  // カテゴリ（cascading）: master → sub → type
  if (fields.category) {
    const { master, sub, type } = fields.category;
    try {
      if (master) { await page.selectOption('#ServiceCategory', String(master)); await fireValidation(page, '#ServiceCategory'); await sleep(2500); log.push(`category.master=${master}`); }
      if (sub) { await page.selectOption('#ServiceSubCategory', String(sub)); await fireValidation(page, '#ServiceSubCategory'); await sleep(2000); log.push(`category.sub=${sub}`); }
      if (type) {
        const hasType = await page.evaluate(() => {
          const el = document.querySelector('#ServiceMasterCategoryTypeId');
          return el ? Array.from(el.options).some((o) => o.value) : false;
        });
        if (hasType) { await page.selectOption('#ServiceMasterCategoryTypeId', String(type)); await fireValidation(page, '#ServiceMasterCategoryTypeId'); await sleep(1200); log.push(`category.type=${type}`); }
        else warn.push('category.type の選択肢が populate されていない（sub 選択後の AJAX 待ち不足？）');
      }
    } catch (e) { warn.push(`category select 失敗: ${e.message.split('\n')[0]}`); }
  }

  // ジャンル（facet チェックボックス・※必須）: data[facets][NN][] の value を1つ以上チェック
  if (fields.genreFacets && fields.genreFacets.length) {
    const checked = await page.evaluate((vals) => {
      const boxes = Array.from(document.querySelectorAll('input[type=checkbox][name^="data[facets]"]'));
      let n = 0;
      for (const b of boxes) {
        if (vals.map(String).includes(String(b.value))) {
          if (!b.checked) {
            const lbl = b.closest('label') || document.querySelector(`label[for="${b.id}"]`);
            (lbl || b).click();
            if (!b.checked) { b.checked = true; }
          }
          for (const t of ['input', 'change', 'blur']) b.dispatchEvent(new Event(t, { bubbles: true }));
          n++;
        }
      }
      return n;
    }, fields.genreFacets);
    log.push(`genreFacets: ${checked}/${fields.genreFacets.length} チェック`);
    if (!checked) warn.push('ジャンル facet の該当 value が見つからない（categoryType 依存で option が変わる）');
    await sleep(500);
  }

  // 提供形式ラジオ
  if (fields.provisionFormat) {
    const ok = await page.evaluate((v) => {
      const r = document.querySelector(`#ServiceProvisionFormat${v}`) ||
        document.querySelector(`input[name="data[Service][provision_format]"][value="${v}"]`);
      if (!r) return false;
      const lbl = r.closest('label') || document.querySelector(`label[for="${r.id}"]`);
      (lbl || r).click();
      if (!r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      return true;
    }, fields.provisionFormat);
    log.push(ok ? `provisionFormat=${fields.provisionFormat}` : `provisionFormat 未検出`);
    if (!ok) warn.push('provision_format radio 未検出');
    await sleep(600);
  }

  if (fields.body !== undefined) {
    if (fields.body && [...String(fields.body)].length > 1000) warn.push(`body が1000字超（${[...String(fields.body)].length}）→ 末尾が切れる可能性`);
    log.push(await fillIfPresent(page, '#ServiceHead', fields.body, { tag, label: 'body(内容)' }));
  }
  if (fields.purchaseNote !== undefined) {
    if (fields.purchaseNote && [...String(fields.purchaseNote)].length > 500) warn.push(`purchaseNote が500字超（${[...String(fields.purchaseNote)].length}）`);
    log.push(await fillIfPresent(page, '#ServiceBody', fields.purchaseNote, { tag, label: 'お願い' }));
  }

  // 価格 select（option の表示テキスト "N,NNN円" で一致）
  if (fields.priceYen) {
    const priceText = `${Number(fields.priceYen).toLocaleString('en-US')}円`;
    try {
      await page.selectOption('#ServicePrice', { label: priceText });
      await fireValidation(page, '#ServicePrice');
      const got = await page.evaluate(() => {
        const el = document.querySelector('#ServicePrice');
        return el ? (el.options[el.selectedIndex]?.textContent || '').trim() : '';
      });
      log.push(`price: "${priceText}" → selected "${got}"`);
      if (got !== priceText) warn.push(`価格 option 不一致（期待 "${priceText}" / 実 "${got}"）`);
    } catch (e) { warn.push(`価格 select 失敗（"${priceText}" が選択肢に無い？）: ${e.message.split('\n')[0]}`); }
  }

  if (fields.deliveryDays !== undefined) log.push(await fillIfPresent(page, '#ServiceDeliveryTime', fields.deliveryDays, { tag, label: '納期(日)' }));

  return { log, warnings: warn };
}

/**
 * 商品画像をアップロードする（トリミングモーダルなし＝直接スロットに入る・2026-07-18 実機確定）。
 * 「画像を追加」リンク（javascript:;）をクリックすると隠し file input が出現するので setInputFiles。
 * @param {object} opts.force 既に画像がある場合も追加する（既定は skip）
 * @returns {Promise<{ok:boolean, added:boolean, before:number, after:number, reason?:string}>}
 */
export async function uploadImage(page, imgPath, { tag = '[img]', force = false } = {}) {
  await dismissModal(page);
  // アップロード済み画像枚数。プレビューは <img> でなく、populated スロットに
  // 削除× `a.js_delete-button`（.delete-button）が付く（2026-07-18 実機確定）。これを数える。
  // 現行のフォーム（2026-11-19 確認）は画像 1 枚が [data-testid="media-tile"] の 1 枠。あればそれを数える
  const countImgs = () => page.evaluate(() => document.querySelectorAll('[data-testid="media-tile"]').length
    || document.querySelectorAll('a.js_delete-button, .delete-button, img[src^="blob:"]').length);
  const before = await countImgs();
  if (before > 0 && !force) {
    return { ok: true, added: false, before, after: before, reason: `既に画像 ${before} 枚あり（追加は --force-image）` };
  }
  const addLink = page.getByText('画像を追加', { exact: false });
  if (!(await addLink.count())) return { ok: false, added: false, before, after: before, reason: '「画像を追加」未検出' };
  await addLink.first().click().catch(() => {});
  await sleep(1200);
  const input = page.locator('input[type=file][accept*="image"]').first();
  if (!(await input.count())) return { ok: false, added: false, before, after: before, reason: 'file input が出現しない' };
  await input.setInputFiles(imgPath);
  // アップロード（AJAX）完了待ち: 画像枚数が増えるまで poll
  let after = before;
  for (let i = 0; i < 12; i++) { await sleep(1500); after = await countImgs(); if (after > before) break; }
  return { ok: after > before, added: after > before, before, after, reason: after > before ? undefined : 'アップロード後も画像枚数が増えない' };
}

/**
 * 画像の差し替え後の状態を判定する（純関数・DN-1142）。
 * replaceImage の ok:true は「入れた」だけで、古い画像が先頭に残っていても返っていた。
 * 保存後に読み直した画像の識別子（src か背景 URL）の並びで、1 枚だけ・先頭が差し替え前と違うことを確かめる。
 * @param {{beforeFirst: string|null, after: string[]}} p
 * @returns {{ok:boolean, reason?:string}}
 */
export function judgeImageReplace({ beforeFirst, after }) {
  const list = Array.isArray(after) ? after.filter(Boolean) : [];
  if (list.length === 0) return { ok: false, reason: '差し替え後に画像が 0 枚（読み取れない or 消えた）' };
  if (list.length !== 1) return { ok: false, reason: `差し替え後の画像が ${list.length} 枚（1 枚だけのはず）` };
  if (beforeFirst && list[0] === beforeFirst) return { ok: false, reason: '先頭の画像が差し替え前と同じ（古い画像が残っている）' };
  return { ok: true };
}

/** 画像の識別子の一覧を読むだけ（media-tile の img src か背景 URL。旧スロットは data-id）。 */
export function readImageKeys(page) {
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid="media-tile"]')];
    if (tiles.length) {
      return tiles.map((t) => {
        const img = t.querySelector('img');
        if (img) return img.getAttribute('src') || '';
        const m = (t.getAttribute('style') || '').match(/url\(["']?([^"')]+)/);
        return m ? m[1] : t.textContent.trim().slice(0, 40);
      });
    }
    return [...document.querySelectorAll('.js_thumbnail-wrapper.-image-exists .thumbnail.js_image-thumbnail')]
      .map((d) => d.getAttribute('data-id') || d.getAttribute('style') || '');
  });
}

/** 画像スロット（アップロード済み画像）を読むだけ。画面は変えない。 */
export function readImageSlots(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.js_thumbnail-wrapper.-image-exists .thumbnail.js_image-thumbnail')]
      .map((d) => ({ id: d.getAttribute('data-id'), bg: d.getAttribute('style') || '' }))
  );
}

/**
 * 商品画像を「差し替える」（既存スロットを上書き）。2026-08-05 新設。
 *
 * 実機構造（2026-08-05 確定）: populated スロットは
 *   div.js_thumbnail-wrapper.-image-exists > div.thumbnail.js_image-thumbnail[data-id][style=background-image:url(...)]
 *     ├ a.delete-button.js_delete-button   ← **width/height が 0（hover 依存）でクリックできない**
 *     └ input[type=file][name="data[UploadedFile][{id}][image_files]"][data-service-image-id]
 * つまり **各スロットが自分の file input を持つ**ので、削除せずそこへ setInputFiles すれば
 * その場で差し替わる。削除ボタンを押す方式は 0×0 要素のため機能しない（初回実装の失敗）。
 *
 * 検証は「background-image の URL が変わったか」で行う（枚数は変わらないので数では測れない）。
 * @returns {Promise<{ok:boolean, before:number, after:number, changed:boolean, reason?:string}>}
 */
export async function replaceImage(page, imgPath, { tag = '[img]' } = {}) {
  await dismissModal(page);
  // 現行のフォーム（2026-11-19 実機確認）: 画像は [data-testid="media-tile"]（tabindex=0）で、旧スロットの class は無い。
  // 枠に focus して Delete キーで消える（確認の窓は出ない）。旧来の判定だけだと 0 枚と読み、新しい画像を 2 枚目に足して
  // 古い画像がメインのまま残った（2026-11-19・4418735）
  const tiles = page.locator('[data-testid="media-tile"]');
  const tileCount = await tiles.count();
  if (tileCount > 0) {
    for (let i = 0; i < tileCount + 2 && await tiles.count() > 0; i++) {
      await tiles.first().focus();
      await page.keyboard.press('Delete');
      await sleep(1500);
    }
    const left = await tiles.count();
    if (left > 0) return { ok: false, before: tileCount, after: left, changed: false, reason: `既存画像を削除しきれない（残り ${left} 枚）` };
    const up = await uploadImage(page, imgPath, { tag, force: true });
    return { ok: up.ok, before: tileCount, after: up.after, changed: up.added, reason: up.reason };
  }
  const slots = () => readImageSlots(page);
  const before = await slots();
  if (before.length === 0) {
    // まだ画像が無いなら通常アップロードと同義
    const up = await uploadImage(page, imgPath, { tag, force: true });
    return { ok: up.ok, before: 0, after: up.after, changed: up.added, reason: up.reason };
  }

  // 既存スロットを削除 → 新規アップロード。
  // 削除ボタンは 0×0（hover 依存）で通常クリックできないため dispatchEvent で発火させる
  // （Playwright の actionability チェックを迂回する。2026-08-05 実機で確定）。
  for (let i = 0; i < before.length + 2; i++) {
    const del = page.locator('a.js_delete-button');
    if ((await del.count()) === 0) break;
    await del.first().dispatchEvent('click').catch(() => {});
    await sleep(1500);
    for (const label of ['OK', 'はい', '削除する']) {
      const b = page.getByRole('button', { name: label, exact: true }).filter({ visible: true });
      if ((await b.count()) > 0) { await b.first().click({ timeout: 5000 }).catch(() => {}); await sleep(1500); break; }
    }
    if ((await slots()).length === 0) break;
  }
  const remaining = await slots();
  if (remaining.length > 0) {
    return { ok: false, before: before.length, after: remaining.length, changed: false, reason: `既存画像を削除しきれない（残り ${remaining.length} 枚）` };
  }

  const up = await uploadImage(page, imgPath, { tag, force: true });
  return {
    ok: up.ok,
    before: before.length,
    after: up.after,
    changed: up.added,
    reason: up.reason,
  };
}

// 新規下書き→公開は「公開する」、既に公開中サービスの更新は「更新する/サービスを更新」。
const DRAFT_BUTTONS = ['下書きで保存'];
const PUBLISH_BUTTONS = ['公開する', '更新する', 'サービスを更新', '変更を保存'];

/**
 * 画面にある送信ボタン名から、押すボタンか「押さずに終える」かを決める。
 * 公開中サービスの編集画面には「下書きで保存」が無い（「更新する」だけ）。dryRun なら押さずに終える。
 * @param {{commit:boolean, dryRun:boolean, available:string[]}} p
 * @returns {{click:string}|{dryRun:string}|{missing:string[]}}
 */
export function chooseSubmitAction({ commit = false, dryRun = false, available = [] }) {
  const candidates = commit ? PUBLISH_BUTTONS : DRAFT_BUTTONS;
  const hit = candidates.find((c) => available.includes(c));
  if (hit) return { click: hit };
  if (!commit && dryRun) {
    const pub = PUBLISH_BUTTONS.find((c) => available.includes(c));
    if (pub) return { dryRun: pub };
  }
  return { missing: candidates };
}

/** 画面にある送信ボタン名（下書き保存・公開・更新）。公開中サービスの編集画面は「下書きで保存」を含まない。 */
export async function listSubmitButtons(page) {
  const available = [];
  for (const c of [...DRAFT_BUTTONS, ...PUBLISH_BUTTONS]) {
    if (await page.getByRole('button', { name: c, exact: true }).count()) available.push(c);
  }
  return available;
}

/**
 * 送信。commit=false → 「下書きで保存」、commit=true → 「公開する」。
 * dryRun=true で「下書きで保存」が無い（公開中サービスの編集画面）ときは、更新ボタンの存在だけ確かめて押さない。
 * ボタンはともに button.submitButton[type=submit]。テキストで判別する。
 * @returns {Promise<{ok:boolean, action:string, url:string, dryRun?:boolean, reason?:string}>}
 */
/** 「公開する」は完了画面（/services/new_open/{id}）へ進んだときだけ成功とする。ほかの送信は対象外 */
export function isPublishDone(action, url) {
  return action !== '公開する' || /\/services\/new_open\//.test(url);
}

// Vue の必須欄エラーには従来のエラー用 class が付かない。入力本文は読まず、
// 画面に表示された必須欄の選択エラーだけを拾う。
export function requiredSelectionErrors(lines) {
  return [...new Set(lines.map(s => s.trim()).filter(s =>
    /^(受講形式|用途|対応可能時間帯|レベル)の選択は必須です[。！!]?$/.test(s)))];
}

/**
 * 見出しに「必須」が付くのに 1 つも選ばれていない選択欄の名前を返す（画面は変えない・DN-1448）。
 * ココナラは公開後に必須の選択欄を足すことがあり、未選択のままだと別の欄の更新まで弾かれる。
 * checked=見つけた必須の選択欄の名前。0 件なら画面の作りが変わった疑いがあるので、空欄なしと読まない。
 * @returns {Promise<{checked:string[], empty:string[]}>}
 */
export function readEmptyRequiredGroups(page) {
  return page.evaluate(() => {
    const groups = [...document.querySelectorAll('fieldset')].flatMap((set) => {
      const head = (set.querySelector('legend')?.textContent || '').replace(/\s+/g, ' ').trim();
      const boxes = [...set.querySelectorAll('input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"]')];
      if (!/必須/.test(head) || !boxes.length) return [];
      return [{ name: head.replace(/必須/g, '').trim(), on: boxes.some((b) => b.checked === true || b.getAttribute('aria-checked') === 'true') }];
    });
    return { checked: groups.map((g) => g.name), empty: groups.filter((g) => !g.on).map((g) => g.name) };
  });
}

export async function submitForm(page, { commit = false, dryRun = false, tag = '[form]' } = {}) {
  const available = await listSubmitButtons(page);
  const choice = chooseSubmitAction({ commit, dryRun, available });
  if (choice.dryRun) {
    console.log(`${tag} dry-run: 公開中の編集画面（「${choice.dryRun}」あり・下書き保存なし）。送信せず終える`);
    return { ok: true, action: `dry-run（「${choice.dryRun}」は押さない）`, url: page.url(), dryRun: true };
  }
  if (choice.missing) {
    const allButtons = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
    return { ok: false, action: choice.missing[0], url: page.url(), reason: `送信ボタン未検出（候補: ${choice.missing.join('/')}）。画面上のbutton: ${JSON.stringify(allButtons.slice(0, 30))}` };
  }
  const name = choice.click;
  const btn = page.getByRole('button', { name, exact: true });
  await btn.first().click();
  await sleep(4000);
  try { await page.waitForLoadState('networkidle', { timeout: 20000 }); } catch {}
  await sleep(1500);
  // バリデーションエラーの検出（chkrequired 未入力等）
  const err = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('.error, .errPos, [class*="errorText"], [class*="c-error"]'));
    return nodes.map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 6);
  });
  // Vue フォームの検証は上の class に当たらず、失敗しても公開画面へ進まない。公開の成功は遷移先で判定する（2026-11-04）。
  const fields = await page.locator('fieldset').allInnerTexts();
  err.push(...requiredSelectionErrors(fields.flatMap(text => text.split('\n'))));
  const published = isPublishDone(name, page.url());
  const errors = published ? err : [...err, '公開の完了画面へ進んでいない（必須欄・画像を確認）'];
  return { ok: errors.length === 0, action: name, url: page.url(), errors };
}


/**
 * 保存後に編集画面を開き直して読んだ値（readServiceForm）と、入れたはずの値（fields）の食い違い（純関数）。
 * なぜ要るか: 2026-11-28、経験記述 合格診断の FAQ の回答が、送信は「成功」と出るのに保存されていなかった
 * （本文は新しい文になり、FAQ だけ古いまま・DN-1315）。送信の成否だけでは更新できたと言えない。
 * 比べるのは文字の欄（title・catchphrase・body・purchaseNote・FAQ）。空白と改行の差は無視する。
 */
export function diffServiceFields(fields, read) {
  const norm = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/[ \t　]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const out = [];
  const cmp = (label, want, got) => { if (want !== undefined && norm(want) !== norm(got)) out.push({ field: label, want: norm(want).slice(0, 40), got: norm(got).slice(0, 40) }); };
  if (fields.title !== undefined) cmp('title', String(fields.title).replace(/ます$/, ''), read.title);
  cmp('catchphrase', fields.catchphrase, read.catchphrase);
  cmp('body', fields.body, read.body);
  cmp('purchaseNote', fields.purchaseNote, read.purchaseNote);
  if (fields.faq?.length) {
    if ((read.faq || []).length !== fields.faq.length) out.push({ field: 'faq', want: `${fields.faq.length} 件`, got: `${(read.faq || []).length} 件` });
    else fields.faq.forEach((f, i) => { cmp(`faq[${i}].q`, f.q, read.faq[i].q); cmp(`faq[${i}].a`, f.a, read.faq[i].a); });
  }
  return out;
}

/** 編集画面の文字の欄を読む（保存はしない）。欄の見つけ方は fillVueServiceForm と同じ。 */
export async function readServiceForm(page) {
  return page.evaluate(() => {
    const v = (sel) => document.querySelector(sel)?.value ?? null;
    const qs = [...document.querySelectorAll('textarea[placeholder="よくある質問を入力する"]')].map((t) => t.value);
    const as = [...document.querySelectorAll('textarea[placeholder="質問の回答を入力する"]')].map((t) => t.value);
    return {
      title: v('textarea[placeholder^="例）小さいお子さん向け"]'),
      catchphrase: v('textarea[placeholder="キャッチコピーを入力してください"]'),
      body: v('textarea[placeholder^="サービスの内容、ユーザーのメリット"]'),
      purchaseNote: v('textarea[placeholder^="ユーザーに必ず書いて欲しい情報"]'),
      faq: qs.map((q, i) => ({ q, a: as[i] ?? '' })),
    };
  });
}
