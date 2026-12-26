/**
 * docs/LOCALIZATION_GLOSSARY.md および docs/LOCALIZATION_GLOSSARY_CARDS.md から
 * src/locales/en/ 配下の英語マスタ辞書 JSON 群を自動生成するスクリプト。
 *
 * 実行コマンド: node scripts/generate_en_master_locales.js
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
 * 指定された見出しセクションの各行を、元ファイル上の1始まり行番号付きで抽出する。
 *
 * @param {string} markdown - Markdown 全文
 * @param {string} headingPrefix - 開始見出しプレフィックス（例: '## 2. '）
 * @param {string|null} nextHeadingPrefix - 次のセクション見出し（末尾まで読む場合は null）
 * @returns {Array<{ line: string, lineNumber: number }>} 行と行番号の配列
 */
function extractSectionLines(markdown, headingPrefix, nextHeadingPrefix) {
  const startIdx = markdown.indexOf(headingPrefix);
  if (startIdx === -1) {
    throw new Error(`見出しが見つかりません: ${headingPrefix}`);
  }
  const startLineNumber = markdown.slice(0, startIdx).split(/\r?\n/).length;
  const sectionText = extractSection(
    markdown,
    headingPrefix,
    nextHeadingPrefix
  );
  return sectionText.split(/\r?\n/).map((line, idx) => ({
    line,
    lineNumber: startLineNumber + idx,
  }));
}

/**
 * 出力辞書オブジェクトへキーを重複チェック付きで登録する。
 * 同一IDの用語集行が重複している場合は後勝ち上書きを防ぎ、発生ファイル・行番号付きで即時エラーとする。
 *
 * @param {Record<string, unknown>} targetMap - 登録先の辞書オブジェクト
 * @param {string} key - 登録キー（マスタID）
 * @param {unknown} value - 登録する翻訳エントリ
 * @param {string} sourceLabel - ソースファイルパス（エラー表示用）
 * @param {number} lineNumber - 1始まりの行番号（エラー表示用）
 * @returns {void}
 */
function registerUniqueEntry(targetMap, key, value, sourceLabel, lineNumber) {
  if (!key) {
    throw new Error(
      `[generate_en_master_locales] 空のIDが検出されました: ${sourceLabel}:${lineNumber}`
    );
  }
  if (Object.prototype.hasOwnProperty.call(targetMap, key)) {
    throw new Error(
      `[generate_en_master_locales] 重複ID "${key}" が検出されました: ${sourceLabel}:${lineNumber}`
    );
  }
  targetMap[key] = value;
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

const GLOSSARY_LABEL = 'docs/LOCALIZATION_GLOSSARY.md';
const CARDS_GLOSSARY_LABEL = 'docs/LOCALIZATION_GLOSSARY_CARDS.md';
const glossaryMd = fs.readFileSync(GLOSSARY_PATH, 'utf8');
const cardsMd = fs.readFileSync(CARDS_GLOSSARY_PATH, 'utf8');

// 1. キャラクター辞書
const charactersLines = extractSectionLines(glossaryMd, '## 2. ', '## 3. ');
const charactersEn = {};
for (const { line, lineNumber } of charactersLines) {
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
      registerUniqueEntry(
        charactersEn,
        'skin_knight_assassin',
        { name: fullName, shortName },
        GLOSSARY_LABEL,
        lineNumber
      );
    } else if (jaName.includes('アストレア')) {
      registerUniqueEntry(
        charactersEn,
        'skin_cleric_empress',
        { name: fullName, shortName },
        GLOSSARY_LABEL,
        lineNumber
      );
    }
  } else {
    registerUniqueEntry(
      charactersEn,
      rawId,
      { name: fullName, shortName },
      GLOSSARY_LABEL,
      lineNumber
    );
  }
}

// 2. スキン辞書
const skinsLines = extractSectionLines(glossaryMd, '## 3. ', '## 4. ');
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
for (const { line, lineNumber } of skinsLines) {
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
      registerUniqueEntry(
        skinsEn.items,
        `${charId}_${skinType}`,
        { name: enName },
        GLOSSARY_LABEL,
        lineNumber
      );
    }
  } else if (currentSkinType) {
    const charId = cleanCell(cols[1]);
    const enName = cleanCell(cols[3]);
    registerUniqueEntry(
      skinsEn.items,
      `${charId}_${currentSkinType}`,
      { name: enName },
      GLOSSARY_LABEL,
      lineNumber
    );
  }
}

// 3. リーダースキル辞書
const leaderSkillsLines = extractSectionLines(glossaryMd, '## 4. ', '## 5. ');
const leaderSkillsEn = {};
for (const { line, lineNumber } of leaderSkillsLines) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[4]);
  registerUniqueEntry(
    leaderSkillsEn,
    id,
    { name: enName },
    GLOSSARY_LABEL,
    lineNumber
  );
}

// 4. 状態異常辞書（狭いカード上バッジ用の短縮表記も併記）
const STATUS_BADGE_OVERRIDES = {
  invincible: 'Invinc',
  corrosion: 'Corros',
  cant_attack: 'No Atk',
};
const statusesLines = extractSectionLines(glossaryMd, '## 5. ', '## 6. ');
const statusesEn = {};
for (const { line, lineNumber } of statusesLines) {
  if (!line.startsWith('| `')) continue;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[4]);
  const entry = { name: enName };
  if (STATUS_BADGE_OVERRIDES[id]) {
    entry.badge = STATUS_BADGE_OVERRIDES[id];
  }
  registerUniqueEntry(statusesEn, id, entry, GLOSSARY_LABEL, lineNumber);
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
  // TODO: 内部ID metamorph / awake / awake_legendary は将来リネーム予定
  metamorph: 'Shape',
  reanimate: 'Reanim',
  resurrect: 'Revive',
  awake: 'Transf',
  awake_legendary: 'Transf(L)',
  reinforce: 'Reinf',
  legendary: 'Legend',
  left_wing: 'L.Wing',
  right_wing: 'R.Wing',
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
const skillsLines = extractSectionLines(glossaryMd, '## 6. ', '## 7. ');
const skillsEn = {};
for (const { line, lineNumber } of skillsLines) {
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
  registerUniqueEntry(skillsEn, id, entry, GLOSSARY_LABEL, lineNumber);
}

// 6. カード辞書（全362枚）
const cardsEn = {};
cardsMd.split(/\r?\n/).forEach((line, idx) => {
  if (!line.startsWith('| `')) return;
  const cols = line.split('|').map((c) => c.trim());
  const id = cleanCell(cols[1]);
  const enName = cleanCell(cols[cols.length - 4]);
  registerUniqueEntry(
    cardsEn,
    id,
    { name: enName },
    CARDS_GLOSSARY_LABEL,
    idx + 1
  );
});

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
