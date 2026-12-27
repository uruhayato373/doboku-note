import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReadingDict } from '../scripts/lib/sns-common/reading-dict.mjs';
test('technical narration distinguishes aggregate and water conditions', () => {
  assert.equal(applyReadingDict('粗骨材・細骨材・骨材：絶乾、気乾、表乾、表面乾燥飽水'), 'そこつざい・さいこつざい・こつざい：ぜっかん、きかん、ひょうかん、ひょうめんかんそうほうすい');
});
test('leveling and calculation readings preserve ordinary text and symbols', () => {
  assert.equal(applyReadingDict('野帳で後視−前視。標尺と視準線。導関数 f′(x) を確認'), 'やちょうでこうし−ぜんし。ひょうしゃくとしじゅんせん。どうかんすう f′(x) を確認');
});

test('試験の区分と年度を読める形にする', () => {
  assert.equal(applyReadingDict('II-1の32問'), 'にのいちの32問');
  assert.equal(applyReadingDict('R04のI-1とIII-2-1、必須科目I、Ⅲ'), 'れいわよんのいちのいちとさんのにのいち、必須科目いち、さん');
  assert.equal(applyReadingDict('健全性IVとIV-1'), '健全性よんとよんのいち');
  assert.equal(applyReadingDict('Ⅲ-13では'), 'さんの13では');
  assert.equal(applyReadingDict('IT と ICT、CO2、R10、抵抗R1の電流I'), 'あいてぃー と あいしーてぃー、CO2、R10、抵抗R1の電流I');
});

test('鋼構造を「はがね」と読ませない', () => {
  assert.equal(applyReadingDict('鋼構造が3問'), 'こうこうぞうが3問');
  assert.equal(applyReadingDict('鋼構造物'), 'こうこうぞう物');
  assert.equal(applyReadingDict('コンクリート構造'), 'コンクリート構造');
});

test('「一行」「行」「一言」「母数」を文章の読みにし、別の語は変えない', () => {
  assert.equal(applyReadingDict('申込書の一行ごとに、その行に、答えに詰まる行があれば'), '申込書のいちぎょうごとに、そのぎょうに、答えに詰まるぎょうがあれば');
  assert.equal(applyReadingDict('課題を一言。母数が小さい'), '課題をひとこと。ぼすうが小さい');
  for (const text of ['統一行動', '同一行為', 'その行為', '一言一句', '施工を行う']) assert.equal(applyReadingDict(text), text);
});

test('土工の用語を現場の読みにし、別の語は変えない', () => {
  assert.equal(applyReadingDict('盛土量と土量、原位置試験、砂礫と礫質土'), 'もりどりょうとどりょう、げんいち試験、されきとれきしつど');
  assert.equal(applyReadingDict('法面の法肩と法尻。ブロック積擁壁の谷積'), 'のりめんののりかたとのりじり。ぶろっくづみようへきのたにづみ');
  assert.equal(applyReadingDict('全体で割った値です。求めるのはN値です'), '全体で割ったあたいです。求めるのはえぬちです');
  for (const text of ['平均値と実績値', '値段の値上げ', 'この方法面での工夫']) assert.equal(applyReadingDict(text), text);
});
