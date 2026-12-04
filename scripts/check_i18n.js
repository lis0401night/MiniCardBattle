/**
 * ローカライズ辞書（src/locales/）および正本マスタの整合性を自動検証するチェックツール。
 *
 * 検証項目:
 * 1. ja / en 共通名前空間 JSON のキー欠落・余剰キー・プレースホルダー（{{...}}）一致
 * 2. en マスタオーバーレイ辞書が正本マスタ（カード362枚・スキル116種・LS32種・キャラ17名・状態異常5種・スキン38種）の全IDをカバーしていること
 * 3. 英語カード名・英語スキル名の重複ゼロ
 * 4. キーワード対象カード（Mercenary 4枚 / Elemental 6枚）が日本語正本と 100% 一致し、非対象カードへの誤混入がないこと
 * 5. Phase 4-1 辞書（achievements.json / characterProfiles.json / dialogues/*.json）の全件網羅・配列長一致・日本語混入ゼロ
 *
 * 実行コマンド: node scripts/check_i18n.js
 */
import fs from 'node:fs';
import path from 'node:path';

// Node.js 実行用の最小ブラウザモック
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/', search: '' };
globalThis.document = {
  documentElement: { lang: 'ja' },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  createElement: () => ({
    style: {},
    classList: { add: () => {}, remove: () => {} },
  }),
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.Audio = class {
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
  cloneNode() {
    return this;
  }
  addEventListener() {}
};

const ROOT = process.cwd();
const LOCALES_DIR = path.join(ROOT, 'src', 'locales');

const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { SKILLS } = await import('../src/utils/constants/skills.js');
const { LEADER_SKILLS } =
  await import('../src/utils/constants/leaderSkills.js');
const { CHARACTERS } = await import('../src/utils/constants/characters.js');
const { STATUSES } = await import('../src/utils/constants/statuses.js');
const { SKIN_MASTER, SKIN_TYPE_INFO } =
  await import('../src/utils/constants/skins.js');
const { ACHIEVEMENT_MASTER } =
  await import('../src/utils/constants/achievements.js');
const { GLOSSARY_DATA } = await import('../src/utils/constants/glossary.js');
const {
  PLAYER_TALKS,
  STORY_DIALOGUES,
  STORY_ENDINGS,
  STORY_INTROS,
  STORY_NARRATIONS,
  STORY_ROMANTIC_TALKS,
} = await import('../src/utils/constants/storyDialogues.js');
const {
  CARD_LEADER_CLOSING,
  CARD_LEADER_STRAY_NARRATION,
  CHARACTER_LEADER_CLOSING,
  COMMON_NARRATION_OPENING,
  DUNGEON_INTRO_CARD_LEADER_LINES,
  DUNGEON_INTRO_CHARACTER_LINES,
} = await import('../src/utils/constants/dungeonIntroDialogues.js');
const { DUNGEON_CHARACTER_DIALOGUE } =
  await import('../src/utils/constants/battleDungeonCharacter.js');
const { DUNGEON_CARD_LEADER_TALK_LINES, DUNGEON_CHARACTER_TALK_LINES } =
  await import('../src/utils/constants/dungeonTalkDialogues.js');
const { TOURNAMENT_CHARACTER_DIALOGUES } =
  await import('../src/utils/constants/eventTournamentDialogues.js');
const { EVENT_FORTUNE_DIALOGUES } =
  await import('../src/utils/constants/eventFortuneDialogues.js');
const { EVENT_DIALOGUES } =
  await import('../src/utils/constants/eventDialogues.js');
const CHARACTER_DIALOGUES_EN = (
  await import('../src/locales/en/dialogues/index.js')
).default;
const GLOSSARY_EN = (await import('../src/locales/en/glossary.js')).default;
const STORY_NARRATIONS_EN = (
  await import('../src/locales/en/story/narrations.js')
).default;

const errors = [];

/**
 * ネストされたオブジェクトをドット区切りキーのフラットなマップへ展開する。
 *
 * @param {object} obj - 展開対象オブジェクト
 * @param {string} [prefix=''] - キープレフィックス
 * @returns {Map<string, string>} フラット化されたキー・値マップ
 */
function flattenJson(obj, prefix = '') {
  const result = new Map();
  if (!obj || typeof obj !== 'object') return result;
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      for (const [subK, subV] of flattenJson(v, fullKey)) {
        result.set(subK, subV);
      }
    } else {
      result.set(fullKey, String(v ?? ''));
    }
  }
  return result;
}

/**
 * 文字列に含まれる i18next プレースホルダー（{{var}}）一覧をソート済み配列で抽出する。
 *
 * @param {string} text - 検査対象文字列
 * @returns {Array<string>} プレースホルダー名配列
 */
function extractPlaceholders(text) {
  const matches = [...String(text).matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)];
  return [...new Set(matches.map((m) => m[1]))].sort();
}

/**
 * 値が配列でないプレーンオブジェクトかどうかを判定する。
 *
 * @param {unknown} value - 検査対象の値
 * @returns {boolean} プレーンオブジェクトであれば true
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * JSON ファイルを読み込み、ルートがプレーンオブジェクトであることを検証する。
 * パース失敗やルート型不正（null・配列・プリミティブ値等）はエラーとして記録する。
 *
 * @param {string} lang - 言語ディレクトリ（'ja' | 'en'）
 * @param {string} file - ファイル名
 * @returns {object} パース済み JSON オブジェクト（不正時は空オブジェクト）
 */
function readLocaleJson(lang, file) {
  const p = path.join(LOCALES_DIR, lang, file);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    errors.push(`[${lang}/${file}] JSON パース失敗: ${err.message}`);
    return {};
  }
  if (!isPlainObject(parsed)) {
    errors.push(
      `[${lang}/${file}] 辞書のルートはオブジェクトである必要があります`
    );
    return {};
  }
  return parsed;
}

// 1. ja / en 共通名前空間のキー & プレースホルダー整合性検証
// ※ 英語側の i18next 複数形サフィックス（_one, _other 等）はベースキーに正規化して照合する
const PLURAL_SUFFIX_RE = /_(zero|one|two|few|many|other)$/;
const jaDir = path.join(LOCALES_DIR, 'ja');
const jaFiles = fs.readdirSync(jaDir).filter((f) => f.endsWith('.json'));

for (const file of jaFiles) {
  const enPath = path.join(LOCALES_DIR, 'en', file);
  if (!fs.existsSync(enPath)) {
    errors.push(`英語辞書ファイルが不足しています: en/${file}`);
    continue;
  }
  const jaFlat = flattenJson(readLocaleJson('ja', file));
  const enFlat = flattenJson(readLocaleJson('en', file));

  // en のキーをベースキー別にグループ化（複数形バリアント対応）
  const enByBaseKey = new Map();
  for (const [enK, enV] of enFlat) {
    const baseK = enK.replace(PLURAL_SUFFIX_RE, '');
    if (!enByBaseKey.has(baseK)) enByBaseKey.set(baseK, []);
    enByBaseKey.get(baseK).push([enK, enV]);
  }

  for (const [k, jaVal] of jaFlat) {
    // ベースキー完全一致と複数形バリアントの両方を重複除去してすべて比較対象に含める
    const enEntryMap = new Map();
    if (enFlat.has(k)) {
      enEntryMap.set(k, enFlat.get(k));
    }
    for (const [enK, enV] of enByBaseKey.get(k) || []) {
      enEntryMap.set(enK, enV);
    }
    const enEntries = [...enEntryMap.entries()];
    if (enEntries.length === 0) {
      errors.push(`[${file}] en 側にキーが欠落しています: ${k}`);
      continue;
    }

    // 英語の複数形サフィックスで定義したキーでは _one と _other の両方を必須とする
    const pluralVariants = enEntries
      .map(([enK]) => enK)
      .filter((enK) => enK !== k && PLURAL_SUFFIX_RE.test(enK));
    if (pluralVariants.length > 0) {
      const missingPlurals = [];
      if (!enEntryMap.has(`${k}_one`)) missingPlurals.push(`${k}_one`);
      if (!enEntryMap.has(`${k}_other`)) missingPlurals.push(`${k}_other`);
      if (missingPlurals.length > 0) {
        errors.push(
          `[${file}] 英語の複数形定義が片側欠落しています (${k}): 不足=${missingPlurals.join(', ')}`
        );
      }
    }

    const jaPh = extractPlaceholders(jaVal);
    for (const [enK, enVal] of enEntries) {
      const enPh = extractPlaceholders(enVal);
      if (JSON.stringify(jaPh) !== JSON.stringify(enPh)) {
        errors.push(
          `[${file}] プレースホルダー不一致 (${k} -> ${enK}): ja=${JSON.stringify(jaPh)} vs en=${JSON.stringify(enPh)}`
        );
      }
    }
  }
  for (const enK of enFlat.keys()) {
    const baseK = enK.replace(PLURAL_SUFFIX_RE, '');
    if (!jaFlat.has(enK) && !jaFlat.has(baseK)) {
      errors.push(
        `[${file}] ja 側に存在しない余剰キーが en にあります: ${enK}`
      );
    }
  }
}

// 2. en マスタオーバーレイ辞書の網羅性 & 重複チェック
const cardsEn = readLocaleJson('en', 'cards.json');
const skillsEn = readLocaleJson('en', 'skills.json');
const leaderSkillsEn = readLocaleJson('en', 'leaderSkills.json');
const charactersEn = readLocaleJson('en', 'characters.json');
const statusesEn = readLocaleJson('en', 'statuses.json');
const skinsEn = readLocaleJson('en', 'skins.json');

// 2-1. カード全件・重複・キーワード整合性
const seenCardNames = new Map();
for (const card of CARD_MASTER) {
  const entry = cardsEn[card.id];
  if (!entry || !entry.name) {
    errors.push(
      `[cards.json] カードID "${card.id}" (${card.name}) の英訳が欠落しています`
    );
    continue;
  }
  if (seenCardNames.has(entry.name)) {
    errors.push(
      `[cards.json] 英語カード名が重複しています: "${entry.name}" (${seenCardNames.get(entry.name)} / ${card.id})`
    );
  } else {
    seenCardNames.set(entry.name, card.id);
  }

  const hasJaMerc = Boolean(card.name && card.name.includes('傭兵'));
  const hasEnMerc = /mercenary/i.test(entry.name);
  if (hasJaMerc !== hasEnMerc) {
    errors.push(
      `[cards.json] キーワード「傭兵/Mercenary」不一致: ${card.id} (${card.name} -> ${entry.name})`
    );
  }

  const hasJaElem = Boolean(card.name && card.name.includes('精霊'));
  const hasEnElem = /elemental/i.test(entry.name);
  if (hasJaElem !== hasEnElem) {
    errors.push(
      `[cards.json] キーワード「精霊/Elemental」不一致: ${card.id} (${card.name} -> ${entry.name})`
    );
  }
}

// 2-2. スキル全件・重複
const seenSkillNames = new Map();
for (const [skillId, sk] of Object.entries(SKILLS)) {
  const entry = skillsEn[skillId];
  if (!entry || !entry.name) {
    errors.push(
      `[skills.json] スキルID "${skillId}" (${sk.name}) の英訳が欠落しています`
    );
    continue;
  }
  if (seenSkillNames.has(entry.name)) {
    errors.push(
      `[skills.json] 英語スキル名が重複しています: "${entry.name}" (${seenSkillNames.get(entry.name)} / ${skillId})`
    );
  } else {
    seenSkillNames.set(entry.name, skillId);
  }
}

// 2-3. リーダースキル全件
for (const [lsId, ls] of Object.entries(LEADER_SKILLS)) {
  if (!leaderSkillsEn[lsId]?.name) {
    errors.push(
      `[leaderSkills.json] リーダースキルID "${lsId}" (${ls.name}) の英訳が欠落しています`
    );
  }
}

// 2-4. キャラクター全件
for (const [charId, ch] of Object.entries(CHARACTERS)) {
  if (!charactersEn[charId]?.name || !charactersEn[charId]?.shortName) {
    errors.push(
      `[characters.json] キャラクターID "${charId}" (${ch.name}) の英訳が欠落しています`
    );
  }
}

// 2-5. 状態異常全件
for (const [stId, st] of Object.entries(STATUSES)) {
  if (!statusesEn[stId]?.name) {
    errors.push(
      `[statuses.json] 状態異常ID "${stId}" (${st.name}) の英訳が欠落しています`
    );
  }
}

// 2-6. スキン全件
for (const skinType of Object.keys(SKIN_TYPE_INFO)) {
  if (!skinsEn.categories?.[skinType]) {
    errors.push(
      `[skins.json] スキンカテゴリ "${skinType}" の英訳が欠落しています`
    );
  }
}
for (const [skinType, byChar] of Object.entries(SKIN_MASTER)) {
  for (const charId of Object.keys(byChar)) {
    const skinId = `${charId}_${skinType}`;
    if (!skinsEn.items?.[skinId]?.name) {
      errors.push(`[skins.json] スキンID "${skinId}" の英訳が欠落しています`);
    }
  }
}

// 3. 英語説明文辞書（skillDescs / statusDescs / leaderSkillDescs）の網羅性 & 日本語混入チェック
const JA_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff]/;
const FORBIDDEN_EN_SPELLING_RE =
  /\b(?:Nephti|Zenon)\b|Queen of Subjugation|Master of Darkness/;
const skillDescsEn = readLocaleJson('en', 'skillDescs.json');
const statusDescsEn = readLocaleJson('en', 'statusDescs.json');
const leaderSkillDescsEn = readLocaleJson('en', 'leaderSkillDescs.json');
const cardFlavorsEn = readLocaleJson('en', 'cardFlavors.json');

// 3-0. 全カードの英語フレーバー網羅性 & 日本語混入 & 余剰キーチェック
const cardIdSet = new Set(CARD_MASTER.map((c) => c.id));
for (const card of CARD_MASTER) {
  const flavor = cardFlavorsEn[card.id];
  if (!flavor || !String(flavor).trim()) {
    errors.push(
      `[cardFlavors.json] カードID "${card.id}" (${card.name}) の英語フレーバーが欠落しています`
    );
  } else if (JA_CHAR_RE.test(String(flavor))) {
    errors.push(
      `[cardFlavors.json] 日本語文字が混入しています (${card.id}): ${flavor}`
    );
  }
}
for (const flavorKey of Object.keys(cardFlavorsEn)) {
  if (!cardIdSet.has(flavorKey)) {
    errors.push(
      `[cardFlavors.json] CARD_MASTER に存在しない余剰キーがあります: ${flavorKey}`
    );
  }
}

const skillDescKeys = Object.keys(skillDescsEn);
for (const skillId of Object.keys(SKILLS)) {
  if (skillId === 'none') continue;
  const hasEntry =
    skillId in skillDescsEn ||
    skillDescKeys.some((k) => k.startsWith(`${skillId}_`));
  if (!hasEntry) {
    errors.push(
      `[skillDescs.json] スキルID "${skillId}" の英語説明テンプレートが欠落しています`
    );
  }
}
for (const [k, v] of Object.entries(skillDescsEn)) {
  if (JA_CHAR_RE.test(String(v))) {
    errors.push(`[skillDescs.json] 日本語文字が混入しています (${k}): ${v}`);
  }
}

const statusDescKeys = Object.keys(statusDescsEn);
for (const statusId of Object.keys(STATUSES)) {
  const hasEntry =
    statusId in statusDescsEn ||
    statusDescKeys.some((k) => k.startsWith(`${statusId}_`));
  if (!hasEntry) {
    errors.push(
      `[statusDescs.json] 状態異常ID "${statusId}" の英語説明テンプレートが欠落しています`
    );
  }
}
for (const [k, v] of Object.entries(statusDescsEn)) {
  if (JA_CHAR_RE.test(String(v))) {
    errors.push(`[statusDescs.json] 日本語文字が混入しています (${k}): ${v}`);
  }
}

for (const [lsId, ls] of Object.entries(LEADER_SKILLS)) {
  const desc = leaderSkillDescsEn[lsId];
  if (!desc || !String(desc).trim()) {
    errors.push(
      `[leaderSkillDescs.json] リーダースキルID "${lsId}" (${ls.name}) の英語説明が欠落しています`
    );
  } else if (JA_CHAR_RE.test(String(desc))) {
    errors.push(
      `[leaderSkillDescs.json] 日本語文字が混入しています (${lsId}): ${desc}`
    );
  }
}

// 4. Phase 4-1 辞書（achievements / characterProfiles / dialogues）の全件網羅・構造一致検証
const achievementsEn = readLocaleJson('en', 'achievements.json');
const characterProfilesEn = readLocaleJson('en', 'characterProfiles.json');

// 4-1. 実績全件（タイトル・説明）
const achievementIdSet = new Set(ACHIEVEMENT_MASTER.map((a) => a.id));
for (const ach of ACHIEVEMENT_MASTER) {
  const entry = achievementsEn[ach.id];
  if (!entry || !String(entry.title || '').trim()) {
    errors.push(
      `[achievements.json] 実績ID "${ach.id}" (${ach.title}) の英語タイトルが欠落しています`
    );
  } else if (JA_CHAR_RE.test(String(entry.title))) {
    errors.push(
      `[achievements.json] タイトルに日本語文字が混入しています (${ach.id}): ${entry.title}`
    );
  }
  if (!entry || !String(entry.description || '').trim()) {
    errors.push(
      `[achievements.json] 実績ID "${ach.id}" (${ach.title}) の英語説明が欠落しています`
    );
  } else if (JA_CHAR_RE.test(String(entry.description))) {
    errors.push(
      `[achievements.json] 説明に日本語文字が混入しています (${ach.id}): ${entry.description}`
    );
  }
}
for (const key of Object.keys(achievementsEn)) {
  if (!achievementIdSet.has(key)) {
    errors.push(
      `[achievements.json] ACHIEVEMENT_MASTER に存在しない余剰キーがあります: ${key}`
    );
  }
}

// 4-2. キャラクター紹介・スキン紹介全件
const charProfileMap = characterProfilesEn.characters || {};
const skinProfileMap = characterProfilesEn.skins || {};
const charIdSet = new Set(Object.keys(CHARACTERS));
for (const [charId, ch] of Object.entries(CHARACTERS)) {
  const enDesc = charProfileMap[charId];
  if (!enDesc || !String(enDesc).trim()) {
    errors.push(
      `[characterProfiles.json] キャラクターID "${charId}" (${ch.name}) の英語紹介が欠落しています`
    );
  } else if (JA_CHAR_RE.test(String(enDesc))) {
    errors.push(
      `[characterProfiles.json] キャラ紹介に日本語文字が混入しています (${charId}): ${enDesc}`
    );
  }
}
for (const key of Object.keys(charProfileMap)) {
  if (!charIdSet.has(key)) {
    errors.push(
      `[characterProfiles.json] CHARACTERS に存在しない余剰キャラキーがあります: ${key}`
    );
  }
}

const expectedSkinDescIds = new Set();
for (const [skinType, byChar] of Object.entries(SKIN_MASTER)) {
  for (const [charId, skinInfo] of Object.entries(byChar)) {
    if (!skinInfo?.description) continue;
    const skinId = `${charId}_${skinType}`;
    expectedSkinDescIds.add(skinId);
    const enDesc = skinProfileMap[skinId];
    if (!enDesc || !String(enDesc).trim()) {
      errors.push(
        `[characterProfiles.json] スキンID "${skinId}" の英語紹介が欠落しています`
      );
    } else if (JA_CHAR_RE.test(String(enDesc))) {
      errors.push(
        `[characterProfiles.json] スキン紹介に日本語文字が混入しています (${skinId}): ${enDesc}`
      );
    }
  }
}
for (const key of Object.keys(skinProfileMap)) {
  if (!expectedSkinDescIds.has(key)) {
    errors.push(
      `[characterProfiles.json] SKIN_MASTER(説明あり)に存在しない余剰スキンキーがあります: ${key}`
    );
  }
}

/**
 * 正本キャラクター定義から掛け合い・前口上・ミラー口上ツリーを抽出する。
 *
 * @param {object} charDef - CHARACTERS[charId] の定義オブジェクト
 * @returns {object} 抽出済み掛け合いツリー
 */
function extractCanonicalDialogueTree(charDef) {
  const tree = {};
  if (charDef.preBattleLine) tree.preBattleLine = charDef.preBattleLine;
  if (charDef.mirrorIntro) tree.mirrorIntro = charDef.mirrorIntro;
  if (charDef.dialogue) tree.dialogue = charDef.dialogue;
  if (charDef.skins && typeof charDef.skins === 'object') {
    const skinsTree = {};
    for (const [skinKey, skinDef] of Object.entries(charDef.skins)) {
      if (!skinDef || typeof skinDef !== 'object') continue;
      const sub = {};
      if (skinDef.preBattleLine) sub.preBattleLine = skinDef.preBattleLine;
      if (skinDef.mirrorIntro) sub.mirrorIntro = skinDef.mirrorIntro;
      if (skinDef.dialogue) sub.dialogue = skinDef.dialogue;
      if (Object.keys(sub).length > 0) {
        skinsTree[skinKey] = sub;
      }
    }
    if (Object.keys(skinsTree).length > 0) {
      tree.skins = skinsTree;
    }
  }
  return tree;
}

/**
 * 正本と英語版の掛け合いツリーを再帰比較し、キー構造・配列長の一致および日本語混入ゼロを検証する。
 *
 * @param {*} jaNode - 日本語正本ノード
 * @param {*} enNode - 英語版ノード
 * @param {string} nodePath - エラー報告用のパス表記
 * @returns {number} 検証した文字列リーフ件数
 */
function validateDialogueTree(jaNode, enNode, nodePath) {
  if (typeof jaNode === 'string') {
    if (typeof enNode !== 'string' || !enNode.trim()) {
      errors.push(`[dialogues] 英語台詞が欠落または空文字です: ${nodePath}`);
      return 0;
    }
    if (JA_CHAR_RE.test(enNode)) {
      errors.push(
        `[dialogues] 英語台詞に日本語文字が混入しています (${nodePath}): ${enNode}`
      );
    }
    return 1;
  }

  if (Array.isArray(jaNode)) {
    if (!Array.isArray(enNode)) {
      errors.push(`[dialogues] 配列型が一致しません: ${nodePath}`);
      return 0;
    }
    if (enNode.length !== jaNode.length) {
      errors.push(
        `[dialogues] 配列長不一致（乱数同期ズレ防止） (${nodePath}): ja=${jaNode.length} vs en=${enNode.length}`
      );
      return 0;
    }
    let count = 0;
    for (let i = 0; i < jaNode.length; i++) {
      count += validateDialogueTree(jaNode[i], enNode[i], `${nodePath}[${i}]`);
    }
    return count;
  }

  if (jaNode && typeof jaNode === 'object') {
    if (!enNode || typeof enNode !== 'object' || Array.isArray(enNode)) {
      errors.push(`[dialogues] オブジェクト型が一致しません: ${nodePath}`);
      return 0;
    }
    let count = 0;
    for (const [k, v] of Object.entries(jaNode)) {
      if (!(k in enNode)) {
        errors.push(
          `[dialogues] en 側にキーが欠落しています: ${nodePath}.${k}`
        );
        continue;
      }
      count += validateDialogueTree(v, enNode[k], `${nodePath}.${k}`);
    }
    for (const k of Object.keys(enNode)) {
      if (!(k in jaNode)) {
        errors.push(
          `[dialogues] 正本に存在しない余剰キーが en にあります: ${nodePath}.${k}`
        );
      }
    }
    return count;
  }

  return 0;
}

// 4-3. 全17キャラクター＋全スキンの掛け合い構造・配列長厳密検証
let totalDialogueLines = 0;
for (const [charId, ch] of Object.entries(CHARACTERS)) {
  const canonicalTree = extractCanonicalDialogueTree(ch);
  const enTree = CHARACTER_DIALOGUES_EN?.[charId];
  if (!enTree) {
    errors.push(
      `[dialogues] キャラクター "${charId}" の英語辞書が欠落しています`
    );
    continue;
  }
  totalDialogueLines += validateDialogueTree(canonicalTree, enTree, charId);
}
for (const charId of Object.keys(CHARACTER_DIALOGUES_EN || {})) {
  if (!charIdSet.has(charId)) {
    errors.push(
      `[dialogues] CHARACTERS に存在しない余剰キャラクターキーがあります: ${charId}`
    );
  }
}

// 5. Phase 4-2 用語集（glossary.json）のカテゴリ・用語数一致＆日本語混入ゼロ検証
let totalGlossaryTerms = 0;
if (!Array.isArray(GLOSSARY_EN)) {
  errors.push('[glossary.json] 英語版用語集が配列ではありません');
} else {
  if (GLOSSARY_EN.length !== GLOSSARY_DATA.length) {
    errors.push(
      `[glossary.json] カテゴリ数不一致: ja=${GLOSSARY_DATA.length} vs en=${GLOSSARY_EN.length}`
    );
  }
  const catCount = Math.min(GLOSSARY_DATA.length, GLOSSARY_EN.length);
  for (let i = 0; i < catCount; i++) {
    const jaCat = GLOSSARY_DATA[i];
    const enCat = GLOSSARY_EN[i];
    if (!enCat || !String(enCat.category || '').trim()) {
      errors.push(`[glossary.json] カテゴリ[${i}]の英語名が欠落しています`);
    } else if (JA_CHAR_RE.test(String(enCat.category))) {
      errors.push(
        `[glossary.json] カテゴリ[${i}]名に日本語文字が混入しています: ${enCat.category}`
      );
    }
    const jaTerms = Array.isArray(jaCat.terms) ? jaCat.terms : [];
    const enTerms = Array.isArray(enCat?.terms) ? enCat.terms : [];
    if (enTerms.length !== jaTerms.length) {
      errors.push(
        `[glossary.json] カテゴリ[${i}] (${jaCat.category}) の用語数不一致: ja=${jaTerms.length} vs en=${enTerms.length}`
      );
    }
    const termCount = Math.min(jaTerms.length, enTerms.length);
    for (let j = 0; j < termCount; j++) {
      const jaTerm = jaTerms[j];
      const enTerm = enTerms[j];
      totalGlossaryTerms++;
      if (!enTerm || !String(enTerm.term || '').trim()) {
        errors.push(
          `[glossary.json] [${i}][${j}] (${jaTerm.term}) の英語用語名が欠落しています`
        );
      } else if (JA_CHAR_RE.test(String(enTerm.term))) {
        errors.push(
          `[glossary.json] [${i}][${j}] 用語名に日本語文字が混入しています: ${enTerm.term}`
        );
      }
      if (!enTerm || !String(enTerm.description || '').trim()) {
        errors.push(
          `[glossary.json] [${i}][${j}] (${jaTerm.term}) の英語説明文が欠落しています`
        );
      } else if (JA_CHAR_RE.test(String(enTerm.description))) {
        errors.push(
          `[glossary.json] [${i}][${j}] (${jaTerm.term}) 説明文に日本語文字が混入しています`
        );
      }
    }
  }
}

/**
 * ストーリーテキスト配列が日本語正本と配列長・非テキストノード（null）・非空・日本語ゼロで一致するか検証する。
 *
 * @param {Array<string|object>} jaList - 日本語正本配列
 * @param {Array<string|null>} enList - 英語テキスト配列
 * @param {string} label - エラー表示用パス
 * @returns {number} 検証した英語セリフ件数
 */
function validateStoryTextArray(jaList, enList, label) {
  if (!Array.isArray(enList)) {
    errors.push(`[story] 配列型ではありません: ${label}`);
    return 0;
  }
  if (enList.length !== jaList.length) {
    errors.push(
      `[story] 配列長不一致 (${label}): ja=${jaList.length} vs en=${enList.length}`
    );
    return 0;
  }
  let count = 0;
  for (let i = 0; i < jaList.length; i++) {
    const jaItem = jaList[i];
    const hasText =
      typeof jaItem === 'string' ||
      (jaItem && typeof jaItem === 'object' && typeof jaItem.text === 'string');
    const enItem = enList[i];
    if (!hasText) {
      if (enItem !== null) {
        errors.push(
          `[story] 非テキスト演出ノードは null である必要があります: ${label}[${i}]`
        );
      }
      continue;
    }
    count++;
    if (typeof enItem !== 'string' || !enItem.trim()) {
      errors.push(`[story] 英語台詞が欠落または空文字です: ${label}[${i}]`);
    } else if (JA_CHAR_RE.test(enItem)) {
      errors.push(
        `[story] 英語台詞に日本語文字が混入しています (${label}[${i}]): ${enItem}`
      );
    } else if (FORBIDDEN_EN_SPELLING_RE.test(enItem)) {
      errors.push(
        `[story] 確定マスタ表記と異なるキャラ名/二つ名が混入しています (${label}[${i}]): ${enItem}`
      );
    }
  }
  return count;
}

// 6. Phase 4-3 メインストーリー（共通ナレーション＋全10キャラ）の構造一致・日本語混入ゼロ検証
let totalStoryNarrationLines = 0;
for (const [battleNo, entry] of Object.entries(STORY_NARRATIONS)) {
  const enEntry = STORY_NARRATIONS_EN?.[String(battleNo)];
  if (!enEntry || typeof enEntry !== 'object') {
    errors.push(`[story/narrations.json] 第${battleNo}戦が欠落しています`);
    continue;
  }
  for (const phase of ['pre', 'post']) {
    if (!entry[phase]) continue;
    const jaArr = Array.isArray(entry[phase]) ? entry[phase] : [entry[phase]];
    totalStoryNarrationLines += validateStoryTextArray(
      jaArr,
      enEntry[phase],
      `narrations.${battleNo}.${phase}`
    );
  }
}
for (const key of Object.keys(STORY_NARRATIONS_EN || {})) {
  if (!(key in STORY_NARRATIONS)) {
    errors.push(`[story/narrations.json] 余剰キーがあります: ${key}`);
  }
}

let totalStoryCharLines = 0;
const storyCharIds = Object.keys(STORY_INTROS);
const allowedStoryTopKeys = new Set([
  'storyIntro',
  'playerTalks',
  'storyDialogues',
  'storyEnding',
  'storyRomanticTalk',
]);
for (const charId of storyCharIds) {
  const enStoryPath = path.join(LOCALES_DIR, 'en', 'story', `${charId}.json`);
  if (!fs.existsSync(enStoryPath)) {
    errors.push(`[story] 英語ストーリー辞書が不足しています: ${charId}.json`);
    continue;
  }
  let enStory;
  try {
    enStory = JSON.parse(fs.readFileSync(enStoryPath, 'utf8'));
  } catch (err) {
    errors.push(`[story/${charId}.json] JSON パース失敗: ${err.message}`);
    continue;
  }
  if (!isPlainObject(enStory)) {
    errors.push(
      `[story/${charId}.json] 辞書のルートはオブジェクトである必要があります`
    );
    continue;
  }
  for (const k of Object.keys(enStory)) {
    if (!allowedStoryTopKeys.has(k)) {
      errors.push(`[story/${charId}.json] 余剰トップキーがあります: ${k}`);
    }
  }
  totalStoryCharLines += validateStoryTextArray(
    STORY_INTROS[charId],
    enStory.storyIntro,
    `${charId}.storyIntro`
  );

  const jaTalks = PLAYER_TALKS[charId];
  if (!enStory.playerTalks || typeof enStory.playerTalks !== 'object') {
    errors.push(`[story/${charId}.json] playerTalks が欠落しています`);
  } else {
    for (const [k, v] of Object.entries(jaTalks)) {
      const jaArr = Array.isArray(v) ? v : [v];
      totalStoryCharLines += validateStoryTextArray(
        jaArr,
        enStory.playerTalks[String(k)],
        `${charId}.playerTalks.${k}`
      );
    }
    for (const k of Object.keys(enStory.playerTalks)) {
      if (!(k in jaTalks)) {
        errors.push(`[story/${charId}.json] playerTalks に余剰キー: ${k}`);
      }
    }
  }

  const jaDlgs = STORY_DIALOGUES[charId];
  if (!enStory.storyDialogues || typeof enStory.storyDialogues !== 'object') {
    errors.push(`[story/${charId}.json] storyDialogues が欠落しています`);
  } else {
    for (const [enemyId, timingObj] of Object.entries(jaDlgs)) {
      const enEnemy = enStory.storyDialogues[enemyId];
      if (!enEnemy || typeof enEnemy !== 'object') {
        errors.push(
          `[story/${charId}.json] storyDialogues.${enemyId} が欠落しています`
        );
        continue;
      }
      for (const [timing, phases] of Object.entries(timingObj)) {
        const enTiming = enEnemy[timing];
        if (!enTiming || typeof enTiming !== 'object') {
          errors.push(
            `[story/${charId}.json] storyDialogues.${enemyId}.${timing} が欠落しています`
          );
          continue;
        }
        for (const [phase, list] of Object.entries(phases)) {
          totalStoryCharLines += validateStoryTextArray(
            list,
            enTiming[phase],
            `${charId}.storyDialogues.${enemyId}.${timing}.${phase}`
          );
        }
        for (const phase of Object.keys(enTiming)) {
          if (!(phase in phases)) {
            errors.push(
              `[story/${charId}.json] 余剰フェーズ: ${enemyId}.${timing}.${phase}`
            );
          }
        }
      }
      for (const timing of Object.keys(enEnemy)) {
        if (!(timing in timingObj)) {
          errors.push(
            `[story/${charId}.json] 余剰タイミング: ${enemyId}.${timing}`
          );
        }
      }
    }
    for (const enemyId of Object.keys(enStory.storyDialogues)) {
      if (!(enemyId in jaDlgs)) {
        errors.push(
          `[story/${charId}.json] storyDialogues に余剰敵ID: ${enemyId}`
        );
      }
    }
  }

  totalStoryCharLines += validateStoryTextArray(
    STORY_ENDINGS[charId],
    enStory.storyEnding,
    `${charId}.storyEnding`
  );
  totalStoryCharLines += validateStoryTextArray(
    STORY_ROMANTIC_TALKS[charId],
    enStory.storyRomanticTalk,
    `${charId}.storyRomanticTalk`
  );
}

/**
 * 文字列に含まれる `[next]` マーカーの出現回数を返す。
 *
 * @param {string} str - 対象文字列
 * @returns {number} `[next]` マーカー数
 */
function countNextMarkers(str) {
  return (String(str).match(/\[next\]/g) || []).length;
}

/**
 * 文字列に含まれるテンプレート変数（`{{...}}` / `{floor}` / `{deckSize}`）をソート済み文字列表現で抽出する。
 *
 * @param {string} str - 対象文字列
 * @returns {string} ソート済み変数リスト
 */
function extractEventPlaceholders(str) {
  return (String(str).match(/(\{\{\w+\}\}|\{(?:floor|deckSize)\})/g) || [])
    .sort()
    .join(',');
}

/**
 * Phase 4-4 のイベント・ダンジョン・トーナメント英語版文字列1件を厳密検証する。
 *
 * @param {*} enStr - 英語版テキスト
 * @param {string|null} jaStr - 対応する日本語正本テキスト（省略可）
 * @param {string} label - エラー表示用パス
 * @returns {number} 検証した文字列件数（1 または 0）
 */
function validateEventEnString(enStr, jaStr, label) {
  if (typeof enStr !== 'string' || !enStr.trim()) {
    errors.push(`[events] 英語テキストが欠落または空文字です: ${label}`);
    return 0;
  }
  if (JA_CHAR_RE.test(enStr)) {
    errors.push(
      `[events] 英語テキストに日本語文字が混入しています (${label}): ${enStr.slice(0, 60)}`
    );
  }
  if (FORBIDDEN_EN_SPELLING_RE.test(enStr)) {
    errors.push(
      `[events] 確定マスタ表記と異なるキャラ名/二つ名が混入しています (${label}): ${enStr.slice(0, 60)}`
    );
  }
  if (typeof jaStr === 'string') {
    const jaNext = countNextMarkers(jaStr);
    const enNext = countNextMarkers(enStr);
    if (jaNext !== enNext) {
      errors.push(
        `[events] [next] マーカー数不一致 (${label}): ja=${jaNext} vs en=${enNext}`
      );
    }
    const jaPh = extractEventPlaceholders(jaStr);
    const enPh = extractEventPlaceholders(enStr);
    if (jaPh !== enPh) {
      errors.push(
        `[events] プレースホルダー不一致 (${label}): ja="${jaPh}" vs en="${enPh}"`
      );
    }
  }
  return 1;
}

/**
 * 正本と英語版の再帰構造（キー・配列長・`[next]`・プレースホルダー）を厳密比較する。
 *
 * @param {*} jaNode - 日本語正本ノード
 * @param {*} enNode - 英語版ノード
 * @param {string} label - エラー表示用パス
 * @returns {number} 検証した文字列リーフ件数
 */
function validateEventStructure(jaNode, enNode, label) {
  if (typeof jaNode === 'string') {
    return validateEventEnString(enNode, jaNode, label);
  }
  if (Array.isArray(jaNode)) {
    if (!Array.isArray(enNode)) {
      errors.push(`[events] 配列型が一致しません: ${label}`);
      return 0;
    }
    if (enNode.length !== jaNode.length) {
      errors.push(
        `[events] 配列長不一致 (${label}): ja=${jaNode.length} vs en=${enNode.length}`
      );
      return 0;
    }
    let count = 0;
    for (let i = 0; i < jaNode.length; i++) {
      count += validateEventStructure(jaNode[i], enNode[i], `${label}[${i}]`);
    }
    return count;
  }
  if (jaNode && typeof jaNode === 'object') {
    if (!enNode || typeof enNode !== 'object' || Array.isArray(enNode)) {
      errors.push(`[events] オブジェクト型が一致しません: ${label}`);
      return 0;
    }
    let count = 0;
    for (const [k, v] of Object.entries(jaNode)) {
      if (!(k in enNode)) {
        errors.push(`[events] キー欠落: ${label}.${k}`);
        continue;
      }
      count += validateEventStructure(v, enNode[k], `${label}.${k}`);
    }
    for (const k of Object.keys(enNode)) {
      if (!(k in jaNode)) {
        errors.push(`[events] 余剰キー: ${label}.${k}`);
      }
    }
    return count;
  }
  return 0;
}

/**
 * 正本イベント会話ノード配列マップ（`{ [charKey]: [{ speaker, text }] }`）と
 * 英語プレーン文字列配列マップ（`{ [charKey]: string[] }`）を厳密比較する。
 *
 * @param {Record<string, Array<{ text: string }>>} jaModeObj - 日本語正本イベントマップ
 * @param {Record<string, Array<string>>} enObj - 英語イベントマップ
 * @param {string} label - エラー表示用ラベル
 * @returns {number} 検証した英語セリフ件数
 */
function validateEventNodeTextMap(jaModeObj, enObj, label) {
  if (!enObj || typeof enObj !== 'object' || Array.isArray(enObj)) {
    errors.push(`[events] ルートがオブジェクトではありません: ${label}`);
    return 0;
  }
  let count = 0;
  for (const [k, jaNodes] of Object.entries(jaModeObj)) {
    if (!(k in enObj)) {
      errors.push(`[events] キー欠落: ${label}.${k}`);
      continue;
    }
    const enTexts = enObj[k];
    if (!Array.isArray(enTexts)) {
      errors.push(`[events] 文字列配列ではありません: ${label}.${k}`);
      continue;
    }
    if (enTexts.length !== jaNodes.length) {
      errors.push(
        `[events] 配列長不一致 (${label}.${k}): ja=${jaNodes.length} vs en=${enTexts.length}`
      );
      continue;
    }
    for (let i = 0; i < jaNodes.length; i++) {
      count += validateEventEnString(
        enTexts[i],
        jaNodes[i].text,
        `${label}.${k}[${i}]`
      );
    }
  }
  for (const k of Object.keys(enObj)) {
    if (!(k in jaModeObj)) {
      errors.push(`[events] 余剰キー: ${label}.${k}`);
    }
  }
  return count;
}

// 7. Phase 4-4 イベント・ダンジョン・トーナメント（全18独立チャンク）の厳密検証
/**
 * Phase 4-4 英語イベント辞書 JSON を読み込み、ルートがプレーンオブジェクトであることを検証する。
 * ファイル欠落・JSON パース失敗・ルート型不正（null/配列等）はすべて errors へ記録して null を返す。
 *
 * @param {string} chunkFile - チャンクファイル名（拡張子なし）
 * @returns {object|null} パース済みの英語イベント辞書オブジェクト（異常時は null）
 */
const readEventEnJson = (chunkFile) => {
  const fullPath = path.join(LOCALES_DIR, 'en', 'events', `${chunkFile}.json`);
  if (!fs.existsSync(fullPath)) {
    errors.push(`[events] チャンクファイルが不足しています: ${chunkFile}.json`);
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    errors.push(
      `[events] イベント辞書の JSON パースに失敗しました (${chunkFile}.json): ${err.message}`
    );
    return null;
  }
  if (!isPlainObject(parsed)) {
    errors.push(
      `[events] イベント辞書のルートはオブジェクトである必要があります: ${chunkFile}.json`
    );
    return null;
  }
  return parsed;
};

let totalEventPhase44Chunks = 0;
let totalEventPhase44Lines = 0;

// 7-1. 試練の宮殿（導入・モブ敵・リーダー会話）
const dungeonIntroEn = readEventEnJson('dungeonIntro');
if (dungeonIntroEn) {
  totalEventPhase44Chunks++;
  totalEventPhase44Lines += validateEventStructure(
    {
      commonOpening: COMMON_NARRATION_OPENING.map((n) => n.text),
      characterClosing: CHARACTER_LEADER_CLOSING.text,
      cardLeaderStray: CARD_LEADER_STRAY_NARRATION.text,
      cardLeaderClosing: CARD_LEADER_CLOSING.text,
      characterLines: DUNGEON_INTRO_CHARACTER_LINES,
      cardLeaderLines: DUNGEON_INTRO_CARD_LEADER_LINES,
    },
    dungeonIntroEn,
    'dungeonIntro'
  );
}

const dungeonMobEn = readEventEnJson('dungeonMob');
if (dungeonMobEn) {
  totalEventPhase44Chunks++;
  totalEventPhase44Lines += validateEventStructure(
    DUNGEON_CHARACTER_DIALOGUE,
    dungeonMobEn,
    'dungeonMob'
  );
}

const dungeonTalkEn = readEventEnJson('dungeonTalk');
if (dungeonTalkEn) {
  totalEventPhase44Chunks++;
  totalEventPhase44Lines += validateEventStructure(
    {
      characterLines: DUNGEON_CHARACTER_TALK_LINES,
      cardLeaderLines: DUNGEON_CARD_LEADER_TALK_LINES,
    },
    dungeonTalkEn,
    'dungeonTalk'
  );
}

// 7-2. 夢幻の闘技祭（大会会話・司会者実況）
const tournamentEn = readEventEnJson('tournament');
if (tournamentEn) {
  totalEventPhase44Chunks++;
  totalEventPhase44Lines += validateEventStructure(
    TOURNAMENT_CHARACTER_DIALOGUES,
    tournamentEn.characterDialogues,
    'tournament.characterDialogues'
  );
  const tn = tournamentEn.narrations;
  if (!tn || typeof tn !== 'object') {
    errors.push('[events] tournament.narrations が欠落しています');
  } else {
    totalEventPhase44Lines += validateEventEnString(
      tn.announcerName,
      '大会司会者',
      'tournament.narrations.announcerName'
    );
    totalEventPhase44Lines += validateEventStructure(
      ['a', 'b', 'c'],
      tn.introNarrations,
      'tournament.narrations.introNarrations'
    );
    totalEventPhase44Lines += validateEventStructure(
      ['a', 'b'],
      tn.introFallback,
      'tournament.narrations.introFallback'
    );
    totalEventPhase44Lines += validateEventEnString(
      tn.venueNarration,
      'a',
      'tournament.narrations.venueNarration'
    );
    totalEventPhase44Lines += validateEventStructure(
      ['a', 'b'],
      tn.venueFallback,
      'tournament.narrations.venueFallback'
    );
    totalEventPhase44Lines += validateEventStructure(
      ['a'],
      tn.postMatchFallback,
      'tournament.narrations.postMatchFallback'
    );
    totalEventPhase44Lines += validateEventStructure(
      {
        1: ['a', '{{winnerSchool}}'],
        2: ['a', '{{winnerSchool}}'],
        3: ['a', '{{winnerSchool}}'],
        default: ['a', '{{winnerSchool}}'],
      },
      tn.postBattleAnnounce,
      'tournament.narrations.postBattleAnnounce'
    );
    totalEventPhase44Lines += validateEventEnString(
      tn.winAnnouncer,
      'a',
      'tournament.narrations.winAnnouncer'
    );
    totalEventPhase44Lines += validateEventEnString(
      tn.winNarration,
      'a',
      'tournament.narrations.winNarration'
    );
    totalEventPhase44Lines += validateEventStructure(
      ['a', 'b'],
      tn.winFallback,
      'tournament.narrations.winFallback'
    );
    totalEventPhase44Lines += validateEventStructure(
      { 1: 'a', 2: 'a', 3: 'a', 4: 'a', default: '{{round}}' },
      tn.rounds,
      'tournament.narrations.rounds'
    );
    const preRef = [
      '{{roundText}}',
      '{{playerSchool}}',
      '{{enemySchool}}',
      'a',
    ];
    totalEventPhase44Lines += validateEventStructure(
      { 1: preRef, 2: preRef, 3: preRef, 4: preRef, default: preRef },
      tn.preMatchAnnounce,
      'tournament.narrations.preMatchAnnounce'
    );
    totalEventPhase44Lines += validateEventEnString(
      tn.preMatchFallbackEnemy,
      'a',
      'tournament.narrations.preMatchFallbackEnemy'
    );
    totalEventPhase44Lines += validateEventEnString(
      tn.preMatchFallbackPlayer,
      'a',
      'tournament.narrations.preMatchFallbackPlayer'
    );
  }
}

// 7-3. 運命の邂逅（3イベント）
const FORTUNE_CHUNK_ENTRIES = [
  ['fortune_automata', 'event_automata_fortune'],
  ['fortune_valkyria', 'event_valkyria_fortune'],
  ['fortune_daughter', 'event_daughter_fortune'],
];
for (const [chunkFile, modeKey] of FORTUNE_CHUNK_ENTRIES) {
  const enObj = readEventEnJson(chunkFile);
  if (enObj) {
    totalEventPhase44Chunks++;
    totalEventPhase44Lines += validateEventNodeTextMap(
      EVENT_FORTUNE_DIALOGUES[modeKey],
      enObj,
      chunkFile
    );
  }
}

// 7-4. 高難易度イベント（11イベント）
const HIGH_CHUNK_ENTRIES = [
  ['high_satan', 'event_satan_high'],
  ['high_android', 'event_android_high'],
  ['high_dragon', 'event_dragon_high'],
  ['high_knight', 'event_knight_high'],
  ['high_cthulhu', 'event_cthulhu_high'],
  ['high_elf', 'event_elf_high'],
  ['high_cleric', 'event_cleric_high'],
  ['high_devilhunter', 'event_devilhunter_high'],
  ['high_witch', 'event_witch_high'],
  ['high_oni', 'event_oni_high'],
  ['high_priest', 'event_priest_high'],
];
for (const [chunkFile, modeKey] of HIGH_CHUNK_ENTRIES) {
  const enObj = readEventEnJson(chunkFile);
  if (enObj) {
    totalEventPhase44Chunks++;
    totalEventPhase44Lines += validateEventNodeTextMap(
      EVENT_DIALOGUES[modeKey],
      enObj,
      chunkFile
    );
  }
}

if (errors.length > 0) {
  console.error(`[check_i18n] FAILED (${errors.length} errors):`);
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}

console.log('[check_i18n] ALL CHECKS PASSED:', {
  commonNamespaces: jaFiles.length,
  cards: CARD_MASTER.length,
  cardFlavors: Object.keys(cardFlavorsEn).length,
  skills: Object.keys(SKILLS).length,
  skillDescTemplates: skillDescKeys.length,
  leaderSkills: Object.keys(LEADER_SKILLS).length,
  leaderSkillDescs: Object.keys(leaderSkillDescsEn).length,
  characters: Object.keys(CHARACTERS).length,
  statuses: Object.keys(STATUSES).length,
  skins: Object.keys(skinsEn.items || {}).length,
  achievements: Object.keys(achievementsEn).length,
  characterProfiles: Object.keys(charProfileMap).length,
  skinProfiles: Object.keys(skinProfileMap).length,
  dialogueLines: totalDialogueLines,
  glossaryCategories: Array.isArray(GLOSSARY_EN) ? GLOSSARY_EN.length : 0,
  glossaryTerms: totalGlossaryTerms,
  storyCharacters: storyCharIds.length,
  storyNarrationLines: totalStoryNarrationLines,
  storyCharLines: totalStoryCharLines,
  eventPhase44Chunks: totalEventPhase44Chunks,
  eventPhase44Lines: totalEventPhase44Lines,
});
