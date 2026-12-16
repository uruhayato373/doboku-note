// 収益への近さと残作業の相対比較。点数は売上額や実働時間ではない。
const estimate = /^優先見積[：:]\s*収益([1-5])\s+工数([124])\s+(\S[^\n]*)$/u;
export const invalidEstimate = body => /^優先見積/u.test(body) && !estimate.test(body.split('\n')[0]);

// 取引件数や金額は出力しない。複数商品を指す別名、短い一般語、欠測は加点に使わない。
export function saleEvidence(ledgers) {
  const owners = new Map();
  for (const { rows, coverage } of ledgers) {
    for (const row of rows) {
      if (!row.productId || !(row.count > 0) || !(row.amountYen > 0) ||
          !['partial', 'measured'].includes(coverage[row.destination]?.status)) continue;
      for (const alias of [row.productId, ...(row.destinationIds ?? [])]) {
        if (!/^[a-zA-Z0-9_-]{6,}$/.test(alias) || !/[0-9_-]/.test(alias)) continue;
        const owner = row.destination + ':' + row.productId;
        if (!owners.has(alias)) owners.set(alias, owner);
        else if (owners.get(alias) !== owner) owners.set(alias, null);
      }
    }
  }
  return new Set([...owners].filter(([, owner]) => owner).map(([alias]) => alias));
}

function valueOf({ title, category, domain }) {
  if (/購入できな|決済|二重請求|有料境界|購入者|誤配布|独占契約|Select登録/u.test(title)) return [5, '購入・配布・販売継続への影響'];
  if (/見本|申込導線|販売導線|商品画像|売れ筋|販売実績|購入ページ|CTA|添削の実例|集客/u.test(title)) return [4, '販売先・比較材料の改善'];
  if (/売上|販売|収益|商品|クリック|送客|添削|ココナラ|coconala|KDP|Kindle|有料/iu.test(title) ||
      category === '収益化' || domain === 'アフィリエイト') return [3, '販売・計測の支援'];
  if (['管理', '計画'].includes(domain) || category === 'エージェント・SSOT') return [1, '内部運用'];
  return [2, '学習・集客など間接効果の仮置き'];
}

function workload({ title, kind }) {
  if (kind === '制作' || /全面的|複数年度|全件|全資格|全部門|年度分|一括|統合|移行|作り直|仕組み|立ち上げ|[1-9]\d+\s*(件|本|記事|問|頁|ページ)/u.test(title)) return [4, '制作・広範囲'];
  if (/実装|改修|修正|直す|差し替|置き換え|自動|公開する|作る|設定|追加|更新|対応する/u.test(title)) return [2, '変更と検証'];
  if (/1\s*(件|本|記事|回|欄)|集計する|確認する|照合する|記録する|比較する/u.test(title)) return [1, '限定調査・単発'];
  return [2, '範囲不明のため中規模'];
}

export function priorityFor(card, { today, sold = new Set() } = {}) {
  const explicit = estimate.exec((card.body ?? '').split('\n')[0]);
  const [value, reason] = explicit ? [Number(explicit[1]), explicit[3]] : valueOf(card);
  const [effort, scope] = explicit ? [Number(explicit[2]), 'カード見積'] : workload(card);
  // 「起点」に記した過去の別商品を加点しない。対象を列挙する行は本文冒頭だけを読む。
  const products = (card.body ?? '').split('\n', 2).slice(explicit ? 1 : 0)[0]?.match(/^対象商品[:：]\s*(.+)/u)?.[1] ?? '';
  const ids = (card.title + ' ' + products).match(/[a-zA-Z0-9_-]{6,}/g) ?? [];
  const evidence = ids.some(id => sold.has(id));
  const defect = card.kind === '不具合';
  const days = card.due && today ? (Date.parse(card.due) - Date.parse(today)) / 86400000 : Infinity;
  const lane = defect && card.tier === 'high' ? 0 : days <= 7 ? 1 : 2;
  const score = (value + Number(evidence) + Number(defect)) / effort;
  return { lane, value, effort, score, evidence, source: explicit ? 'card' : 'estimate',
    reason: [lane === 0 ? '緊急不具合' : lane === 1 ? '期限7日以内・超過' : '', reason, scope,
      evidence ? '直近3暦月に関連IDの販売記録あり' : '', defect ? '不具合' : ''].filter(Boolean).join('・') };
}

export function describePriority({ value, effort, score, reason }) {
  return '収益' + value + ' 工数' + effort + ' 評価' + score + '（' + reason + '）';
}
