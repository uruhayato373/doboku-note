#!/usr/bin/env node
/**
 * 資格別ハイライトの SVG・PNG・URL 表・スマホ手順書をローカル生成する。
 * Usage: node scripts/instagram/build-qualification-highlights.mjs
 * 読み手はスマホで貼る運営者。PNG は Git 除外・Drive 保管対象（本 CLI は転送しない）。
 * build-stories.mjs の画像＋手順書出力を踏襲。旧パック前提・実行副作用があるため import しない。
 * 正本の重点資格・順序・無料 L2 を毎回読み、外部アクセス・投稿・git 操作は行わない。
 * POP 版（DN-1421）: highlights/pop/<フォルダ>/hero.png（Codex が生成した正方形の先生 POP。Git 外）を
 * カバーにそのまま使い、ストーリーは同じ絵＋見出しの黄色帯＋吹き出し＋ブランド表記で組む。
 * 罠: 絵が 1 つでも無ければ止める（旧版と POP 版を混ぜない）。追跡する SVG は絵を相対パスで参照し、
 * base64 を埋め込むのは PNG の描画時だけ（SVG に埋めると 1 枚 1MB 超がリポジトリに入る）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { join } from 'node:path';
import matter from 'gray-matter';
import { REPO_ROOT, SNS_CONTENT_ROOT, DESIGN_TOKENS_ROOT } from '../lib/repository-paths.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { readJson, writeJson } from '../lib/json-io.mjs';
import { loadRegistry, orderedQualifications, qualificationShortLabel, qualificationBadgeLabel } from '../lib/qualification-registry.mjs';
import { SITE_ORIGIN, IG_HANDLE } from '../lib/site-identity.mjs';
import { buildUtmUrl } from '../lib/utm-builder.mjs';
import { svgToPng } from '../sns/lib/svg-to-png.mjs';
import { examColors } from '../lib/image-rules.mjs';

const output = join(SNS_CONTENT_ROOT, 'instagram', 'highlights');
const registry = loadRegistry(REPO_ROOT);
const business = readDataset(REPO_ROOT, 'config.business-direction');
const account = readDataset(REPO_ROOT, 'config.ig-account');
const funnel = readDataset(REPO_ROOT, 'config.note-funnel');
const categories = readJson(REPO_ROOT, 'src/config/categories.json');
const colors = readJson(DESIGN_TOKENS_ROOT, 'instagram-carousel-tokens.json').colors;
const brand = colors.brand.presets[colors.brand.active];
const strategy = 'docs/marketing/12_Instagram戦略_資格の入口.md';
const strategyExists = existsSync(join(REPO_ROOT, strategy));
const focus = new Set(business.qualifications.map((q) => q.id));
const selected = orderedQualifications(registry).filter((q) => focus.has(q.id));
if (!selected.length || selected.length > 5 || selected.length !== focus.size) {
  throw new Error('重点資格は registry にある 1〜5 資格が必要（はじめにを含め最大 6 個）。');
}

// コピーはこの専用 CLI に置く。資格名・順序・URL は正本から解決する。
const copy = {
  'civil-construction-1': {
    headline: ['施工の知識を', '答案につなぐ'],
    body: ['第一次・第二次検定を学ぶ方へ', '図解と過去問から始めましょう。'],
    learning: ['施工の流れを', '図でつかむ'],
    learningBody: ['試験ガイド・教科書・過去問を', 'いま学びたい分野から。'],
  },
  'pe-construction': {
    headline: ['専門知識を', '論述につなぐ'],
    body: ['第二次試験の必須・選択科目を学ぶ方へ', '論点の整理から始めましょう。'],
    learning: ['解答の論点を', '過去問で学ぶ'],
    learningBody: ['試験ガイドと年度別の解説を', '自分の科目に合わせて読む。'],
  },
  'pe-comprehensive-management': {
    headline: ['5管理を', 'つなげて学ぶ'],
    body: ['択一・記述式を学ぶ方へ', '管理どうしの関係から整理しよう。'],
    learning: ['キーワードを', '図でつなぐ'],
    learningBody: ['用語の関係を整理したら、', '過去問で理解を確かめる。'],
  },
  rccm: {
    headline: ['業務の経験を', '論文につなぐ'],
    body: ['試験A・試験Bを学ぶ方へ', '経験と管理の視点を整理しよう。'],
    learning: ['試験の全体像を', 'ガイドでつかむ'],
    learningBody: ['各問題で何を準備するか、', '無料のガイドから確認する。'],
  },
};

function siteTarget(id = null) {
  const category = id && categories.find((c) => (c.qualification ?? c.slug) === id && c.area === 'exam');
  if (id && !category) throw new Error(`資格ハブが見つからない: ${id}`);
  const path = id ? `/exam/${category.slug}` : '/exam';
  const route = id ? 'src/app/exam/[category]/page.tsx' : 'src/app/exam/page.tsx';
  const confirmed = existsSync(join(REPO_ROOT, route));
  return { baseUrl: `${SITE_ORIGIN}${path}`, status: confirmed ? 'リポジトリ確認済み' : '未確認', evidence: id ? `${route} + src/config/categories.json (${category.slug}, area=exam)` : route };
}

function noteTarget(id) {
  const entry = Object.entries(funnel.exams).find(([, e]) => e.qualification === id || registry.groups?.[e.qualification]?.members.includes(id));
  if (!entry?.[1].L2) throw new Error(`資格別 L2 が無い: ${id}`);
  const [key, { L2 }] = entry;
  const article = `${L2.articleDir}/article.md`;
  const file = join(REPO_ROOT, article);
  let status = '未確認';
  if (existsSync(file)) {
    const { data } = matter(readFileSync(file, 'utf8'));
    if (data.notePricing !== 'free') throw new Error(`無料もくじではない: ${article}`);
    if (data.noteStatus === 'published' && data.noteUrl === L2.noteUrl && data.noteId === L2.noteId) status = 'リポジトリ確認済み';
  }
  return { baseUrl: L2.noteUrl, status, evidence: `note-funnel (exams.${key}.L2) + ${article} (free / published / URL・ID一致)` };
}

const groups = [{
  id: 'intro', label: 'はじめに', badge: 'はじめに', colors: { base: brand.primary, deep: brand.deep },
  slides: [
    { title: ['自分の資格から', '学び始めよう'], body: ['無料のガイド・解説へ。', 'まずは受ける資格を選びます。'], tag: '資格を選ぶ', stamp: '資格別の入口へ', target: siteTarget() },
    { title: ['ひとつ学んで', '理解を確かめる'], body: ['図で理解し、過去問で確かめる。', '資格ごとのページから始めよう。'], tag: '学び方', stamp: '無料の学習ページへ', target: siteTarget() },
  ],
}, ...selected.map((q) => {
  const c = copy[q.id];
  if (!c) throw new Error(`重点資格のコピーを追加してください: ${q.id}`);
  return {
    id: q.id, label: qualificationShortLabel(registry, q.id), badge: qualificationBadgeLabel(registry, q.id), colors: examColors(q.id),
    slides: [
      { title: c.headline, body: c.body, tag: 'こんな方へ', stamp: 'この資格の学習案内', target: siteTarget(q.id) },
      { title: c.learning, body: c.learningBody, tag: '無料で学ぶ', stamp: '無料ガイド・解説へ', target: siteTarget(q.id) },
      { title: ['学ぶ順番を', 'もくじで探す'], body: ['無料記事と教材の場所を一覧に。', 'もくじ自体は無料で読めます。'], tag: '教材のもくじ', stamp: '無料のもくじを見る', target: noteTarget(q.id) },
    ],
  };
})];

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function text(x, y, value, size, fill = colors.ink.strong, anchor = 'start') {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${esc(value)}</text>`;
}
function svg(height, content, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}" viewBox="0 0 1080 ${height}" role="img"><title>${esc(label)}</title><g font-family="Hiragino Sans, Noto Sans CJK JP, Noto Sans JP, sans-serif" font-weight="900">${content}</g></svg>\n`;
}
// 吹き出しの一言（行き先が無料のページだけなので「無料」と言える。購入は押さない）
const bubbles = {
  '資格を選ぶ': ['まずは', 'ここから！'],
  '学び方': ['図→過去問', 'の順で！'],
  'こんな方へ': ['まずは', 'ここから！'],
  '無料で学ぶ': ['無料で', '読めます！'],
  '教材のもくじ': ['もくじは', '無料！'],
};
const POP = { ink: '#111111', yellow: '#FFE600', red: '#E53935', white: '#FFFFFF' };
function renderStory(group, slide, index, heroHref) {
  const { base, deep } = group.colors;
  const bubble = bubbles[slide.tag];
  if (!bubble) throw new Error(`吹き出しの一言が無い: ${slide.tag}`);
  return svg(1920, [
    `<rect width="1080" height="1920" fill="${POP.white}"/>`,
    `<rect width="1080" height="1180" fill="${base}"/>`,
    text(60, 92, 'doboku-note', 40, POP.white),
    text(1020, 92, `${index + 1} / ${group.slides.length}`, 36, POP.white, 'end'),
    `<rect x="380" y="128" width="320" height="64" rx="32" fill="${POP.yellow}" stroke="${POP.ink}" stroke-width="6"/>`,
    text(540, 173, slide.tag, 38, POP.ink, 'middle'),
    `<rect x="152" y="222" width="616" height="616" fill="${POP.ink}"/>`,
    `<image href="${heroHref}" x="160" y="230" width="600" height="600"/>`,
    '<g transform="rotate(-5 900 640)">',
    `<path d="M800 560 H1040 a20 20 0 0 1 20 20 V700 a20 20 0 0 1 -20 20 H800 a20 20 0 0 1 -20 -20 V665 L700 660 L780 615 V580 a20 20 0 0 1 20 -20 Z" fill="${POP.white}" stroke="${POP.ink}" stroke-width="6"/>`,
    ...bubble.map((line, i) => text(920, 628 + i * 56, line, 44, POP.red, 'middle')),
    '</g>',
    `<rect x="60" y="868" width="960" height="220" rx="18" fill="${POP.yellow}" stroke="${POP.ink}" stroke-width="8"/>`,
    ...slide.title.map((line, i) => text(540, 958 + i * 98, line, 84, POP.ink, 'middle')),
    text(540, 1148, '▼ 下のリンクから読めます', 40, POP.white, 'middle'),
    '<!-- リンクスタンプ安全域: x=160..920, y=1200..1540。画像には何も描かない。 -->',
    ...slide.body.map((line, i) => text(540, 1630 + i * 70, line, 46, POP.ink, 'middle')),
    `<rect x="0" y="1790" width="1080" height="130" fill="${deep}"/>`,
    text(60, 1868, `@${IG_HANDLE}`, 36, POP.white),
    text(1020, 1868, '資格の入口', 36, POP.yellow, 'end'),
  ].join('\n'), `${group.label}｜${slide.title.join('')}`);
}
function renderCover(group, heroHref) {
  return svg(1080, `<image href="${heroHref}" x="0" y="0" width="1080" height="1080"/>`, `${group.label} カバー`);
}

const popDir = join(output, 'pop');
const heroOf = (folder) => join(popDir, folder, 'hero.png');
groups.forEach((group, order) => { group.folder = `${String(order + 1).padStart(2, '0')}-${group.id}`; });
const missingHero = groups.filter((g) => !existsSync(heroOf(g.folder))).map((g) => `pop/${g.folder}/hero.png`);
if (missingHero.length) throw new Error(`POP の絵が無い（Codex で生成してから実行。旧版と混ぜない）: ${missingHero.join(', ')}`);

mkdirSync(output, { recursive: true });
let pngCount = 0;
for (const group of groups) {
  const dir = join(output, group.folder);
  const hero = readFileSync(heroOf(group.folder));
  const heroData = `data:image/png;base64,${hero.toString('base64')}`;
  const heroRel = `../pop/${group.folder}/hero.png`;
  mkdirSync(dir, { recursive: true });
  // 追跡する SVG は絵を相対パスで指し、PNG は同じ SVG に絵を埋めて描く
  const save = (name, render) => {
    writeFileSync(join(dir, `${name}.svg`), render(heroRel));
    writeFileSync(join(dir, `${name}.png`), svgToPng(render(heroData), { width: 1080 }));
    pngCount++;
  };
  writeFileSync(join(dir, 'cover.svg'), renderCover(group, heroRel));
  writeFileSync(join(dir, 'cover.png'), await sharp(hero).resize(1080, 1080).png().toBuffer());
  pngCount++;
  for (const [index, slide] of group.slides.entries()) {
    slide.file = `${group.folder}/story-${String(index + 1).padStart(2, '0')}.png`;
    slide.url = buildUtmUrl(slide.target.baseUrl, { channel: 'instagram', format: 'story', campaign: 'ig-highlight', content: `${group.id}-${String(index + 1).padStart(2, '0')}`, source: 'instagram', medium: 'social' });
    save(`story-${String(index + 1).padStart(2, '0')}`, (href) => renderStory(group, slide, index, href));
  }
}
writeJson(output, 'stories.json', { groups });

const rows = groups.flatMap((g) => g.slides);
const unconfirmed = rows.filter((s) => s.target.status === '未確認');
const howto = [
  '# 資格別ハイライト：スマホ貼付手順', '',
  '**保存方針:** SVG・この手順書・stories.json・生成スクリプトは Git 管理対象。PNG は再生成物なので Git 管理しない（既存 .gitignore の content/sns/instagram/**/*.png に該当）。人が使うため、長期保管先は既存 Drive vault の「制作物/IGレンダー/」（ig-rendered-image）。今回はローカル生成のみ、Drive 転送は未実施。PNG はこのフォルダからスマホへ AirDrop 等で転送する。', '',
  `**戦略照合:** ${strategy} の「資格の入口・販売を押さない」に合わせる。2026-12-09承認の資格別構成を採用し、6週のフィード試行計画は変更しない。`, '',
  '## 構成', '',
  `重点は business-direction の qualifications、名称と順番は qualification-registry に従う。${groups.length} ハイライト・ストーリー ${rows.length} 枚・カバー ${groups.length} 枚。`, '',
  '| ハイライト名 | 構成 | カバー |', '|---|---|---|',
  ...groups.map((g) => `| ${g.label} | ${g.slides.map((s) => s.tag).join(' → ')} | [${g.badge}](${g.folder}/cover.png) |`), '',
  '想定課題は「どのページから学ぶか迷う」。HARM は A（資格学習）。無料の学習ページと無料もくじを選べることが価値で、購入訴求は置かない。IG での需要・送客効果は未検証。公開後、サイトへの ig-highlight 流入とスマホでの使いやすさを確認する。note 直リンクの遷移をサイト GA4 の計測値に含めない。', '',
  '## スマホで1枚ずつ貼る', '',
  `1. @${IG_HANDLE} を開き、ストーリーズのアーカイブ保存設定を確認する。PNG を写真アプリへ保存し、この HOWTO をスマホで開く。`,
  '2. 「＋」→「ストーリーズ」で対象の story-01.png を選ぶ。画像を拡大・トリミングしない。',
  '3. スタンプの一覧から「リンク」を選び、下表の URL を末尾まで貼る。「スタンプテキストをカスタマイズ」等の欄に同じ行の文言を入力して完了する。',
  '4. リンクスタンプを中央下の空白へ置く。目安は原寸 x=540、y=1370（画面幅の50%、高さの71%）。x=160〜920、y=1200〜1540 は文字・図形を置かない領域。画像に描いたボタンではなく、必ず本物のリンクスタンプを使う。',
  '5. 画像・リンク先・公開範囲を確認して「ストーリーズ」でシェアする。「親しい友達」限定にしない。公開した画像からリンクを開き、意図した無料ページへ進むか確認する。',
  '6. 公開したストーリーの「ハイライト」または「その他」内の追加操作で、表の資格名のハイライトへ追加する。各資格は story-01 → 02 → 03 の順（はじめには 02 まで）。',
  '7. プロフィールでハイライトを開いて編集し、「カバーを編集」から該当フォルダの cover.png を選ぶ。円の中央に文字を合わせて保存する。写真を選ぶ欄の有無・表示名はアプリで確認する。カバーをストーリーの1枚目として投稿する必要はない。',
  '8. プロフィールから再生し、順序・文字の切れ・全リンクを確認する。24時間後も、保存済みのストーリーはアーカイブから追加できる。保存前にストーリー自体を削除しない。', '',
  '操作名・カバー選択欄・リンクの文字編集欄は端末で未確認。実機に表示される同等の操作を選ぶ。ハイライトの画面上の並びが提案順になるかも実機で確認する。', '',
  '手順の参照: [Meta公式・ストーリーズとハイライト](https://en-gb.facebook.com/business/learn/lessons/instagram-stories)、[Instagram公式・アーカイブとカバー](https://en-gb.facebook.com/business/news/instagram/stories-highlights-and-archive)、[リンクスタンプのテキスト設定](https://buffer.com/resources/how-to-add-link-to-instagram-story/)。旧 build-stories.mjs の「24時間後は追加不可」は採用していない。', '',
  '## 既存ハイライトの差し替え', '',
  `設定上の差し替え先: ${account.profile.highlights.join(' / ')}。実アカウントへの反映・状態確認は未実施。`, '',
  `1. 現行の各ハイライトをスマホで確認し、残すストーリーを記録する。新しい素材は ${[...groups].reverse().map((g) => g.label).join(' → ')} の順に、資格内は 01 から追加する。「はじめに」は最後に更新する。更新時に並びが変わる場合への対処で、表示順の保証ではない。`,
  '2. 同じ資格の既存ハイライトがあればそこへ新しい2〜3枚を追加し、動作を確認してから旧ストーリーをハイライトから外す。既存がなければ新規作成する。新素材の確認前に旧入口を消さない。',
  '3. 「無料教材」「答案・添削」に残す導線がないことを確認してから、そのハイライトを整理する。アーカイブ内の元ストーリー削除とは区別する。',
  `4. カバーと名前を表に合わせ、プロフィール上の表示を確認する。差し替え先の正本は ${datasetPath('config.ig-account')} の profile.highlights。設定への反映と実機での差し替え完了を区別する。`, '',
  '## 画像ごとの URL とスタンプ文言', '',
  `URL は全${rows.length}枚で別の utm_content（資格ID-番号、はじめには intro-番号）。キャンペーンは ig-highlight、source=instagram、medium=social。リンク先はサイトの資格ハブまたは無料 note L2 のみ。`, '',
  '| 画像 | スタンプ文言 | 貼り付ける URL |', '|---|---|---|',
  ...rows.map((s) => `| [${s.file}](${s.file}) | ${s.stamp} | ${s.url} |`), '',
  '## リンク先の確認根拠', '',
  `確認対象 ${rows.length} 件、リポジトリ確認済み ${rows.length - unconfirmed.length} 件、未確認 ${unconfirmed.length} 件。同じリンク先もストーリーごとに照合。公開サイトの HTTP 応答・現在の実表示は全件未確認。`, '',
  '| リンク先（UTM前） | 判定 | 根拠 |', '|---|---|---|',
  ...[...new Map(rows.map((s) => [s.target.baseUrl, s.target])).values()].map((t) => `| ${t.baseUrl} | ${t.status} | ${t.evidence} |`), '',
  '## 再生成', '',
  'リポジトリで `node scripts/instagram/build-qualification-highlights.mjs` を実行する。既存の utm-builder と svg-to-png を使用し、外部サービスには接続しない。コピーはスクリプト、資格名・優先資格・リンクは各正本から取得する。旧 build-stories / build-highlight-materials の廃止済み過去問パックは生成しない。', '',
  'POP 版の絵は Codex が生成した正方形の pop/<フォルダ>/hero.png（Git 外・生成記録は同じフォルダの pop-image.json）。5 つ揃わないと止まる。カバーはこの絵をそのまま 1080×1080 に縮小する。ストーリーは 1080×1920。日本語フォント Hiragino Sans または Noto Sans CJK JP / Noto Sans JP のある端末で実行する。再生成後は全 PNG を開いて文字と円形カバーの収まりを確認する。今回の確認結果は .tmp/ig-strategy/03-summary.md。', '',
].join('\n');
writeFileSync(join(output, 'HOWTO.md'), howto);
console.log(`対象 ${groups.length} ハイライト / ${rows.length} ストーリー: PNG ${pngCount}/${rows.length + groups.length} 枚生成。URL 確認 ${rows.length - unconfirmed.length}/${rows.length} 件。`);
if (!strategyExists) console.warn(`戦略原本は未配置（制作時に前工程ログの本文を確認）: ${strategy}`);
