/**
 * OGP の主題（タイトル）の分割・折返し・フォント表。生成（ogp-create.mjs）と検査（check-ogp-title-fit.mjs）の共通部品。
 * 検査が実画像と違う分け方で測らないよう、資格名・種別名の除去と 3 行超えの折り直しはここだけに置く（DN-1371）。
 */
import { wrapTitle } from './ogp-text.mjs';
import { LAYOUT_CONSTANTS } from './ogp-templates.mjs';

export const MAIN_FONT_TABLE = [88, 80, 72, 64, 56, 48, 42];
export const SAFE_W = LAYOUT_CONSTANTS.WIDTH - 144 - 8;
/** frontmatter の ogp.title を \n のまま尊重する折返し設定（自動の記号改行・budoux をしない） */
export const EXPLICIT_WRAP = { breakBefore: [], breakAt: [], charCountFallback: 9999, budouX: { enabled: false } };

// コンテンツ種別（frontmatter `group`）→ OGP 種別バッジ（ラベル + アイコン）。
// 資格＝外枠色 と直交する第2軸。サムネ一覧で「青枠＝1級土木 × 過去問バッジ」のように
// 種別を一目で判別させる。アイコン名は ogp-templates.mjs の G2_ICON_PATHS に存在するもの。
const GROUP_TO_TYPE = {
  guide: { label: 'ガイド', icon: 'map' },
  'past-exam': { label: '過去問', icon: 'pen' },
  primary: { label: '過去問', icon: 'pen' },
  secondary: { label: '過去問', icon: 'pen' },
  textbook: { label: 'テキスト', icon: 'layers' },
  keyword: { label: 'キーワード', icon: 'target' },
  pillar: { label: 'まとめ', icon: 'flag' },
};
export function resolveContentType(group, category) {
  if (category === 'concrete-engineer' && group === 'primary') {
    return { label: '演習', icon: 'pen' };
  }
  return GROUP_TO_TYPE[group] || null;
}

// タイトルから資格名（kicker と重複）を除き主題/サブへ分割する。
// 区切り（｜ / — / –）でセグメント分割 → 各セグメント先頭の資格ラベル語・種別ラベル語を除去 →
// 空や資格名そのものになったセグメントを捨て、先頭=主題・残り=サブ。最善努力（完璧化は ogp.title）。
function normJP(s) {
  return String(s).replace(/[\s　（）()・、。,.\-—–｜|:：]/g, '');
}
export function deriveTitleParts(rawTitle, examLabel, typeLabel) {
  const normLabel = normJP(examLabel);
  const normType = typeLabel ? normJP(typeLabel) : '';
  let segs = String(rawTitle).split(/\s*[｜|]\s*|\s+[—–]\s+/).map(s => s.trim()).filter(Boolean);
  const stripLeading = (seg) => {
    const parts = seg.split(/\s+/).filter(Boolean);
    let i = 0;
    while (i < parts.length) {
      const w = normJP(parts[i]);
      if (!w) { i++; continue; }
      if ((normLabel && normLabel.includes(w)) || (normType && w === normType)) { i++; continue; }
      break;
    }
    return parts.slice(i).join(' ');
  };
  segs = segs.map(stripLeading).filter(s => s && normJP(s) !== normLabel);
  if (segs.length === 0) segs = [String(rawTitle)];
  return { main: segs[0], sub: segs.slice(1).join(' ') };
}

/** 自動モードの主題行。長い主題は 1 行を長めに折り直す（10 字折りのままだと法令名が 5 行になる・2026-11-07） */
export async function wrapAutoMain(main, textConfig) {
  const cfg = { ...textConfig, breakAt: [] };
  let lines = await wrapTitle(main, cfg);
  if (lines.length > 3) lines = await wrapTitle(main, { ...cfg, charCountFallback: 15 });
  return lines;
}
