/**
 * docs/LOCALIZATION_GLOSSARY.md および docs/LOCALIZATION_GLOSSARY_CARDS.md から
 * src/locales/en/ 配下の英語マスタ辞書 JSON 群を自動生成するスクリプト。
 *
 * 実行コマンド: node scripts/generate_en_master_locales.mjs
 * 用語集の正本を更新した際は本スクリプトを再実行して JSON 辞書を同期してください。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const GLOSSARY_PATH = path.join(ROOT, 'docs', 'LOCALIZATION_GLOSSARY.md');
const CARDS_GLOSSARY_PATH = path.join(
  ROOT,
  'docs',
  'LOCALIZATION_GLOSSARY_CARDS.md'
);
const EN_LOCALE_DIR = path.join(ROOT, 'src', 'locales', 'en');

/**
 * Markdown セル文字列から太字記号・バッククォートを取り除きトリムする。
 *
 * @param {string} cell - Markdown テーブルのセル文字列
 * @returns {string} 整形済みテキスト
 */
function cleanCell(cell) {
  return String(cell || '')
    .trim()
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^`|`$/g, '')
    .trim();
}

/**
 * 指定された見出しセクション本文を抽出する。
 *
 * @param {string} markdown - Markdown 全文
 * @param {string} headingPrefix - 開始見出しプレフィックス（例: '## 2. '）
 * @param {string|null} nextHeadingPrefix - 次のセクション見出し（末尾まで読む場合は null）
 * @returns {string} 該当セクション本文
 */
function extractSection(markdown, headingPrefix, nextHeadingPrefix) {
  const startIdx = markdown.indexOf(headingPrefix);
  if (startIdx === -1) {
    throw new Error(`見出しが見つかりません: ${headingPrefix}`);
  }
  const rest = markdown.slice(startIdx);
  if (!nextHeadingPrefix) return rest;
  const endIdx = rest.indexOf(nextHeadingPrefix);
  return endIdx === -1 ? rest : rest.slice(0, endIdx);
}

/**
 * JSON を整形して UTF-8 で書き出す。
 *
 * @param {string} filename - 出力ファイル名（src/locales/en/ 配下）
 * @param {object} data - 出力するオブジェクト
 * @returns {void}
 */
function writeLocaleJson(filename, data) {
  fs.mkdirSync(EN_LOCALE_DIR, { recursive: true });
  const targetPath = path.join(EN_LOCALE_DIR, filename);
  fs.writeFileSync(targetPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

const glossaryMd = fs.readFileSync(GLOSSARY_PATH, 'utf8');
const cardsMd = fs.readFileSync(CARDS_GLOSSARY_PATH, 'utf8');

// 1. キャラクター辞書
const charactersSection = extractSection(glossaryMd, '## 2. ', '## 3. ');
const charactersEn = {};
for (const line of charactersSection.split(/\r?\n/)) {
  if (!line.startsWith('| ')) continue;
  const cols = line.split('|').map((c) => c.trim());
  if (cols.length < 7 || cols[1] === 'ID' || cols[1].startsWith(':---')) {
    continue;
  }
  const rawId = cleanCell(cols[1]);
  const jaName = cleanCell(cols[2]);
  const fullName = cleanCell(cols[3]);
  const shortName = cleanCell(cols[4]);
  if (rawId === '*(skin)*') {
    if (jaName.includes('レダ')) {
      charactersEn.skin_knight_assassin = { name: fullName, shortName };
    } else if (jaName.includes('アストレア')) {
      charactersEn.skin_cleric_empress = { name: fullName, shortName };
    }
  } else {
    charactersEn[rawId] = { name: fullName, shortName };
  }
}

// 2. スキン辞書
const skinsSection = extractSection(glossaryMd, '## 3. ', '## 4. ');
const skinsEn = {
  categories: {
    summer: 'Summer',
    school: 'School',
    high: 'Awakened',
    assassin: 'Assassin',
    empress: 'Arbiter',
  },
  items: {},
};
let currentSkinType = null;
for (const line of skinsSection.split(/\r?\n/)) {
  if (line.includes('水着スキン（`summer`')) currentSkinType = 'summer';
  else if (line.includes('学園スキン（`school`')) currentSkinType = 'school';
  else if (line.includes('高難易度・専用スキン')) currentSkinType = 'mixed';

  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  if (currentSkinType === 'mixed') {
    const typeAndChar = cols[1]
      .split('/')
      .map((part) => cleanCell(part))
      .filter(Boolean);
    if (typeAndChar.length === 2) {
      const [skinType, charId] = typeAndChar;
      const enName = cleanCell(cols[3]);
      skinsEn.items[`${charId}_${skinType}`] = { name: enName };
    }
  } else if (currentSkinType) {
    const charId = cleanCell(cols[1]);
    const enName = cleanCell(cols[3]);
    skinsEn.items[`${charId}_${currentSkinType}`] = { name: enName };
  }
}

// 3. リーダースキル辞書
const leaderSkillsSection = extractSection(glossaryMd, '## 4. ', '## 5. ');
const leaderSkillsEn = {};
for (const line of leaderSkillsSection.split(/\r?\n/)) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[4]);
  leaderSkillsEn[id] = { name: enName };
}

// 4. 状態異常辞書（狭いカード上バッジ用の短縮表記も併記）
const STATUS_BADGE_OVERRIDES = {
  invincible: 'Invinc',
  corrosion: 'Corros',
  cant_attack: 'No Atk',
};
const statusesSection = extractSection(glossaryMd, '## 5. ', '## 6. ');
const statusesEn = {};
for (const line of statusesSection.split(/\r?\n/)) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[4]);
  const entry = { name: enName };
  if (STATUS_BADGE_OVERRIDES[id]) {
    entry.badge = STATUS_BADGE_OVERRIDES[id];
  }
  statusesEn[id] = entry;
}

// 5. 能力（スキル）辞書（手札カード最小幅でもパワー数値と重ならない短縮バッジ名を定義）
const SKILL_BADGE_OVERRIDES = {
  support_void: 'V.Supp',
  grave_keeper: 'Gravekp',
  buff_void: 'V.Buf',
  snipe_void: 'V.Snp',
  heal_void: 'V.Hl',
  double_strike: '2x Hit',
  intercept: 'Interc',
  sacrifice: 'Sacr',
  substitute: 'Decoy',
  retaliate: 'Venge',
  lone_wolf: 'Solo',
  adversity: 'Advers',
  replicate: 'Replic',
  metamorph: 'Transf',
  reanimate: 'Reanim',
  resurrect: 'Revive',
  awake_legendary: 'Awk(L)',
  reinforce: 'Reinf',
  legendary: 'Legend',
  challenge: 'Chall',
  supremacy: 'Suprem',
  leap: 'Leap',
  explode: 'Deton',
  defender: 'Defend',
  guardian: 'Guard',
  teleport: 'Telep',
  dominate: 'Domin',
  soul_bind: 'S.Bind',
  oblivion: 'Obliv',
  all_forms: 'Omni',
  assemble: 'Assem',
  // 数値付きで7〜8文字になりやすいスキルを4文字前後に短縮（最小手札でもパワー数値と非干渉）
  convert: 'Conv',
  salvage: 'Salv',
  execute: 'Exec',
  servant: 'Serv',
  berserk: 'Bsrk',
  support: 'Supp',
  barrage: 'Barr',
  standby: 'Stby',
  stealth: 'Stlh',
  recurse: 'Recr',
  inspire: 'Insp',
  growth: 'Grow',
  advent: 'Adv',
  grant: 'Give',
};
const skillsSection = extractSection(glossaryMd, '## 6. ', '## 7. ');
const skillsEn = {};
for (const line of skillsSection.split(/\r?\n/)) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[4]);
  const note = cols[5] || '';
  const entry = { name: enName };
  // カード上バッジ用の短縮表記（明示テーブル優先、未登録時は用語集注記から取得）
  const badgeMatch = note.match(
    /バッジ短縮:\s*\*\*`([^`]+)`\*\*|バッジ短縮:\s*`([^`]+)`/
  );
  if (SKILL_BADGE_OVERRIDES[id]) {
    entry.badge = SKILL_BADGE_OVERRIDES[id];
  } else if (badgeMatch) {
    entry.badge = badgeMatch[1] || badgeMatch[2];
  }
  skillsEn[id] = entry;
}

// 6. カード辞書（全362枚）
const cardsEn = {};
for (const line of cardsMd.split(/\r?\n/)) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[cols.length - 4]);
  cardsEn[id] = { name: enName };
}

writeLocaleJson('characters.json', charactersEn);
writeLocaleJson('skins.json', skinsEn);
writeLocaleJson('leaderSkills.json', leaderSkillsEn);
writeLocaleJson('statuses.json', statusesEn);
writeLocaleJson('skills.json', skillsEn);
writeLocaleJson('cards.json', cardsEn);

console.log('[generate_en_master_locales] Generated successfully:', {
  characters: Object.keys(charactersEn).length,
  skins: Object.keys(skinsEn.items).length,
  leaderSkills: Object.keys(leaderSkillsEn).length,
  statuses: Object.keys(statusesEn).length,
  skills: Object.keys(skillsEn).length,
  cards: Object.keys(cardsEn).length,
});
