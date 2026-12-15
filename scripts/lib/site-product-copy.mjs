/** サイト上の教材案内だけを検査する。試験問題の金額・受験料と販売台帳の価格欄は対象外。 */
export function hasProductPrice(text) {
  return /[¥￥]\s*\d|\d\s*円|\d\s*%\s*(?:off|引|割引)|\d\s*割引|単品合計/i.test(String(text ?? '').normalize('NFKC'));
}

export function noteLinkHasPrice(block) {
  return /\sprice\s*=/.test(block) || hasProductPrice(block);
}
