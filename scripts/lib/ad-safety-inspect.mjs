/**
 * ad-safety-inspect.mjs — 固定・追従の操作部品が AdSense の手動の枠に重ならないかを、ページの中で測る関数と、結果の判定（依存ゼロ）。
 * ---------------------------------------------------------------------------
 * なぜ: 右下の「先頭に戻る」と過去問の番号バーが、スクロールの途中で広告の枠に重なっていた（2026-12-26 の全ページ診断）。
 *   重なりは特定の位置でだけ起きるので、初期画面の撮影では見つからない。枠を画面の下端から上端まで動かして測る。
 * page.evaluate で文字列として渡すため、sweepAdSafetyInPage は関数の外の変数を参照しない。
 * 使う側: scripts/checks/audit-ad-safety.mjs（全ページ）・e2e/ad-safety.spec.ts（代表）
 *
 * 測るのは枠の予約領域（手元では広告を要求しない）。重なりの件数を、実際の広告が覆われた件数や規約違反の件数と読まない。
 */

/**
 * @param {{ expand?: boolean, maxSlots?: number }} options expand: 折りたたみを全部開いてから測る。maxSlots: 掃引する枠の上限（先頭と末尾を優先）
 */
export async function sweepAdSafetyInPage({ expand = false, maxSlots = 8 } = {}) {
  const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const s = getComputedStyle(el);
    return s.visibility === 'hidden' || s.display === 'none' ? null : r;
  };
  if (expand) document.querySelectorAll('main details, article details').forEach((d) => { d.open = true; });
  await frames();
  const slots = [...document.querySelectorAll('[data-adsense]')].filter(shown);
  const picked = slots.length <= maxSlots ? slots : [...slots.slice(0, maxSlots - 2), ...slots.slice(-2)];
  const name = (el) => el.closest('[data-cta-label]')?.getAttribute('data-cta-label') || el.getAttribute('aria-label') || el.closest('[data-rail-kind]')?.getAttribute('data-rail-kind') || el.className.toString().slice(0, 40);
  const collisions = [];
  let positions = 0;
  const probe = (slot, at) => {
    positions += 1;
    const movers = [...document.querySelectorAll('[class*="fixed"],[class*="sticky"],[style*="fixed"]')].filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position));
    for (const el of movers) {
      const m = shown(el);
      if (!m || el.closest('[inert]')) continue;
      for (const other of slots) {
        // 追従ブロックは自分の中に枠を持つ
        if (el.contains(other)) continue;
        const a = shown(other);
        if (!a) continue;
        const w = Math.min(m.right, a.right, innerWidth) - Math.max(m.left, a.left, 0);
        const h = Math.min(m.bottom, a.bottom, innerHeight) - Math.max(m.top, a.top, 0);
        if (w > 1 && h > 1) collisions.push({ ui: name(el), slot: other.getAttribute('data-adsense'), slotIndex: slots.indexOf(other), at, overlap: `${Math.round(w)}x${Math.round(h)}` });
      }
    }
  };
  for (const slot of picked) {
    const height = slot.getBoundingClientRect().height;
    // 枠の上端を置く位置。順に: 入り始め・ボタンの高さ・中ほど・番号バーの高さ・抜け際
    const down = [innerHeight - 24, innerHeight - 60, innerHeight - 118, Math.round(innerHeight / 2), 60, 10, -Math.round(height / 2), 24 - height];
    for (const [direction, targets] of [['down', down], ['up', [...down].reverse()]]) {
      for (const top of targets) {
        // 画面外の本文は描かれるまで高さが見積もりなので、置きたい位置に来るまで合わせ直す
        for (let i = 0; i < 6; i += 1) {
          const delta = slot.getBoundingClientRect().top - top;
          if (Math.abs(delta) < 2) break;
          const before = scrollY;
          window.scrollBy({ top: delta, behavior: 'instant' });
          await frames();
          if (scrollY === before) break;
        }
        await frames();
        probe(slot, `${direction}:${Math.round(slot.getBoundingClientRect().top)}`);
      }
    }
  }
  return { slots: slots.length, swept: picked.length, positions, collisions };
}

/** 初期画面の状態。必要な要素・横はみ出し・枠の位置・追従ブロックの寸法 */
export function readPageStateInPage() {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) }; };
  const all = [...document.querySelectorAll('[data-adsense]')];
  const slots = all.filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
  const main = document.querySelector('main');
  const follow = document.querySelector('[data-rail-follow]');
  const block = follow?.firstElementChild;
  const followAd = follow?.querySelector('[data-adsense]');
  return {
    title: document.title,
    h1: document.querySelector('h1')?.textContent?.trim() ?? '',
    mains: document.querySelectorAll('main').length,
    textLength: main?.innerText.length ?? 0,
    noindex: /noindex/.test(document.querySelector('meta[name="robots"]')?.content ?? ''),
    canonical: document.querySelector('link[rel="canonical"]')?.href ?? null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    height: document.documentElement.scrollHeight,
    slotsInHtml: all.length,
    slots: slots.map((el) => ({ slot: el.dataset.adsense, position: el.dataset.adsensePosition ?? null, preview: el.hasAttribute('data-adsense-preview'), ...rect(el) })),
    questionJump: Boolean(document.getElementById('question-jump')),
    follow: block && follow.getBoundingClientRect().width > 0
      ? { sticky: getComputedStyle(block).position === 'sticky', height: Math.round(block.getBoundingClientRect().height), adWidth: followAd ? Math.round(followAd.getBoundingClientRect().width) : null }
      : null,
  };
}

/** 1 ページ × 1 幅の合否。問題の一覧を返す（空なら合格） */
export function judgeAdSafety({ status, contentType, state, sweeps, failedAssets, viewport }) {
  const issues = [];
  if (status !== 200) issues.push(`HTTP ${status}`);
  if (!/text\/html/.test(contentType ?? '')) issues.push(`HTML でない（${contentType}）`);
  if (failedAssets.length) issues.push(`JS・CSS を読めない: ${failedAssets[0]}`);
  if (!state) return [...issues, '描画できない'];
  if (state.mains !== 1) issues.push(`<main> が ${state.mains} 個`);
  if (!state.h1 || state.textLength < 40) issues.push('本文が空');
  if (state.overflowX > 0) issues.push(`横はみ出し ${state.overflowX}px`);
  if (state.slots.some((s) => !s.preview)) issues.push('広告の目印が出ていない（プレビューでない・描画前）');
  if (state.follow?.sticky) {
    if (state.follow.adWidth > 300) issues.push(`追従する広告の幅 ${state.follow.adWidth}px`);
    if (state.follow.height > viewport.height) issues.push(`追従ブロックが画面より高い ${state.follow.height}px`);
  }
  for (const sweep of sweeps) {
    if (sweep.slots > 0 && sweep.positions === 0) issues.push('枠があるのに掃引していない');
    for (const ui of new Set(sweep.collisions.map((c) => c.ui))) issues.push(`重なり: ${ui}`);
  }
  return [...new Set(issues)];
}
