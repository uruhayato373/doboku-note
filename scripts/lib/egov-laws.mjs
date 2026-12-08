/**
 * egov-laws.mjs — 記事の e-Gov 法令検索へのリンクと、参考文献の台帳の法令を、e-Gov 法令 API の写し
 * （config/egov-laws.json）と照合する唯一の実装。
 *
 * 2026-10-13 に、記事の e-Gov へのリンクのうち 13 法令（17 記事・26 か所）の法令 ID が存在しなかった
 * （議員立法の AC1 と内閣提出の AC0 の取り違えなど）。e-Gov の画面は存在しない ID でも HTTP 200 を返すので、
 * リンク切れの検査では見つからない。法令 ID と条の番号は API の写しと照合する。
 *
 * 読み手: scripts/content/egov-laws.mjs（--check は CI・--drift は ops）。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { egovLinksOf } from '../../src/lib/egov-links.mjs';
import { sleepSync as sleep } from './sleep.mjs';

// 記事のリンクの読み取りはサイトと共有の src/lib/egov-links.mjs だけに置く（DN-0731）
export { egovLinksOf };

export const EGOV_API = 'https://laws.e-gov.go.jp/api/2';
/** 参考文献の台帳で法令として扱う項目（e-Gov の法令 ID を持つべきもの）。 */
export function isLawSource(source) {
  return source.class === 'external-primary' && (/-(act|order|rules)$/.test(source.id) || source.id === 'japan-constitution');
}


/**
 * e-Gov 法令 API から 1 法令を取る。取れなければ { error }（ID が無いときは missing: true）。
 * 続けて取ると API が応答を返さなくなるので、間を空け、取れなければ間を延ばして 3 回まで取り直す。
 */
/**
 * e-Gov の法令名はルビを `激<Ruby>甚<Rt>じん</Rt></Ruby>…` の形で返す。サイトは法令名を平文で出すので
 * タグがそのまま画面に出ていた（2026-10-28・関係法令の一覧 3 ページ）。親文字だけを残す。
 */
export function plainLawTitle(title) {
  // 正規表現の置換を重ねると、外した後の文字から別のタグが組み上がる余地が残る（CodeQL）。
  // 1 文字ずつ読み、タグの中（< から >）と <Rt>…</Rt> の読みを捨て、< > は出力に出さない
  const out = [];
  let tag = null;
  let inRt = false;
  for (const ch of String(title)) {
    if (tag !== null) {
      if (ch === '>') {
        if (tag === 'Rt') inRt = true;
        else if (tag === '/Rt') inRt = false;
        tag = null;
      } else {
        tag += ch;
      }
      continue;
    }
    if (ch === '<') tag = '';
    else if (ch !== '>' && !inRt) out.push(ch);
  }
  return out.join('');
}

export function fetchEgovLaw(lawId, { tries = 3, gapMs = 400 } = {}) {
  let last = null;
  for (let i = 0; i < tries; i += 1) {
    sleep(gapMs * (i === 0 ? 1 : 5 * i));
    last = fetchOnce(lawId);
    if (!last.error || last.missing) return last;
  }
  return last;
}

/**
 * API の応答（HTTP ステータスと本文）を「写し」か「取得失敗」か「本当に無い ID」に分ける（純関数）。
 * 無い ID は HTTP 404/400 だけ。レート制限（429）・サーバー側の失敗（5xx）・HTTP 200 でも本文が無い応答は
 * 一時的な取得失敗で、missing にしない（2026-11-24・実在の法令 7 本が「e-Gov に無い ID」で --sync が exit 1 になった・DN-1299）。
 * @returns {{ error: string, missing?: boolean } | { law: object }}
 */
export function classifyEgovResponse(status, body) {
  let d;
  try {
    d = JSON.parse(body);
  } catch {
    return { error: `応答が JSON でない（HTTP ${status || '不明'}）` };
  }
  const message = d?.message ?? '本文が無い';
  if (status === 404 || status === 400) return { error: message, missing: true };
  if (status !== 200) return { error: `取得できない（HTTP ${status || '不明'}・${message}）` };
  if (!d.law_full_text) return { error: `本文が無い応答（HTTP 200・${message}）` };
  return { law: d };
}

/**
 * law_data が 404 を返しても、法令の一覧（/laws?law_id=）に載っていれば実在する。改正の施行直後などで
 * 本文ファイルがまだ作られていないだけなので、missing にせず取得失敗として前の写しを残す（純関数・DN-1299）。
 * 2026-12-08: 都市公園法施行令など 3 本は /laws で CurrentEnforced（施行 2026-11-24）なのに law_data が 404 だった。
 */
export function resolveMissing(verdict, listedCount) {
  if (!verdict?.missing) return verdict;
  if (Number(listedCount) > 0) return { error: `本文ファイルがまだ無い（法令の一覧には ${listedCount} 件ある・改正の施行直後など）` };
  return verdict;
}

function listedCount(lawId) {
  try {
    const out = execFileSync('curl', ['-s', '--ssl-no-revoke', '--max-time', '60', `${EGOV_API}/laws?law_id=${lawId}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(out)?.total_count ?? null;
  } catch {
    return null;
  }
}

function fetchOnce(lawId) {
  let out;
  try {
    out = execFileSync('curl', ['-s', '--ssl-no-revoke', '--max-time', '60', '-w', '\n%{http_code}', `${EGOV_API}/law_data/${lawId}?law_full_text_format=json`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  } catch (e) {
    return { error: `取得できない（${e.message.split('\n')[0]}）` };
  }
  const cut = out.lastIndexOf('\n');
  const first = classifyEgovResponse(Number(out.slice(cut + 1)), out.slice(0, cut));
  const verdict = first.missing ? resolveMissing(first, listedCount(lawId)) : first;
  if (!verdict.law) return verdict;
  const d = verdict.law;
  const articles = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    // 本則の条だけ（附則の条は番号が重なるので数えない）
    if (n.tag === 'SupplProvision') return;
    if (n.tag === 'Article' && n.attr?.Num) articles.push(n.attr.Num);
    for (const c of n.children ?? []) walk(c);
  };
  walk(d.law_full_text);
  return {
    title: plainLawTitle(d.revision_info?.law_title ?? d.law_info?.law_title ?? lawId),
    lawNum: d.law_info?.law_num ?? '',
    enforced: d.revision_info?.amendment_enforcement_date ?? null,
    articles: [...new Set(articles)],
  };
}

/**
 * --sync で写しに残す法令 ID。記事の e-Gov へのリンクのほか、法令ページの lawId・lawFamily（施行令・施行規則）、解説記事の explainsLaw、
 * 参考文献の台帳の法令、計画・施策の台帳の根拠法令（basisLaws）も入れる。ここから漏れた法令は --sync で写しから消え、
 * check-topic-wiring が「写しに無い」で赤になる（2026-10-21・水防法施行令と施行規則が lawFamily にだけあった）。
 * @param {{ docs: Array<{ text: string, data?: { lawId?: string, lawFamily?: string[], explainsLaw?: string } }>, sources: object[], policies?: object[] }} input
 */
export function referencedLawIds({ docs, sources, policies = [] }) {
  const ids = new Set();
  for (const d of docs) {
    for (const l of egovLinksOf(d.text)) ids.add(l.lawId);
    for (const id of [d.data?.lawId, ...(d.data?.lawFamily ?? []), d.data?.explainsLaw]) if (id) ids.add(id);
  }
  for (const s of sources) if (s.egov?.lawId) ids.add(s.egov.lawId);
  for (const p of policies) for (const id of p.basisLaws ?? []) ids.add(id);
  return [...ids].sort();
}

/** 記事のリンクの違反（法令 ID が写しに無い・条が無い）。 */
export function linkIssues(files, laws) {
  const issues = [];
  let links = 0;
  for (const file of files) {
    for (const l of egovLinksOf(readFileSync(file.abs, 'utf8'))) {
      links += 1;
      const law = laws[l.lawId];
      if (!law) issues.push(`${file.rel}:${l.line}: 法令 ID ${l.lawId} が e-Gov の写しに無い（存在しない ID か、--sync 前の新しいリンク）`);
      else if (l.article && !law.articles.includes(l.article)) issues.push(`${file.rel}:${l.line}: ${law.title} に条 ${l.article.replace(/_/g, 'の')} が無い（#Mp-At_${l.article}）`);
    }
  }
  return { issues, links };
}

/** 参考文献の台帳の法令の違反（e-Gov の法令 ID が無い・写しに無い）。 */
export function registryIssues(sources, laws) {
  const issues = [];
  const lawSources = sources.filter(isLawSource);
  for (const s of lawSources) {
    if (!s.egov) issues.push(`参考文献 ${s.id}（${s.title}）: e-Gov の法令 ID（egov.lawId）か、無い理由（egov.none）が無い`);
    else if (s.egov.lawId && !laws[s.egov.lawId]) issues.push(`参考文献 ${s.id}（${s.title}）: 法令 ID ${s.egov.lawId} が e-Gov の写しに無い（--sync）`);
  }
  return { issues, checked: lawSources.length };
}

/** 写しより後に改正が施行された法令（e-Gov の今の施行日と比べる）。 */
export function amendedSince(laws, fresh) {
  return Object.entries(fresh)
    .filter(([id, f]) => !f.error && laws[id] && f.enforced && f.enforced !== laws[id].enforced)
    .map(([id, f]) => ({ lawId: id, title: f.title, before: laws[id].enforced, now: f.enforced }));
}
