/**
 * Mini Card Battle - Localized Master Data Accessors
 *
 * 日本語正本マスタ（CARD_MASTER / SKILLS / LEADER_SKILLS / CHARACTERS / SKIN_MASTER / STATUSES）
 * を破壊せずに維持したまま、現在の言語設定に応じた表示名・テキストを解決するアクセサ群。
 * 日本語時は正本マスタをそのまま返し（オーバーヘッド最小・既存テスト完全互換）、
 * 英語時は確定済み辞書 JSON（src/locales/en/*.json）を ID ルックアップします。
 */
import i18n, { isEnglish, t } from './index.js';
import { AVAILABLE_ICONS, EXTRA_ICONS } from '../utils/constants/avatars.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import {
  CHARACTERS,
  getLeaderDisplayNameInfo,
  toTournamentName,
} from '../utils/constants/characters.js';
import { DEFAULT_PLAYER_NAME } from '../utils/constants/config.js';
import { normalizeCardKeywordId } from '../utils/constants/keywords.js';
import { LEADER_SKILLS } from '../utils/constants/leaderSkills.js';
import { getPackById } from '../utils/constants/packs.js';
import { PLAYMAT_MASTER } from '../utils/constants/playmats.js';
import { SKILLS } from '../utils/constants/skills.js';
import {
  SKIN_MASTER,
  SKIN_TYPE_INFO,
  buildPlaymatId,
  buildSkinId,
} from '../utils/constants/skins.js';
import { STAGES } from '../utils/constants/stages.js';
import { STATUSES } from '../utils/constants/statuses.js';

/** CARD_MASTER の ID 検索用インデックスキャッシュ */
const CARD_MASTER_BY_ID = new Map(CARD_MASTER.map((c) => [c.id, c]));

/** PLAYMAT_MASTER の ID 検索用インデックスキャッシュ */
const PLAYMAT_MASTER_BY_ID = new Map(PLAYMAT_MASTER.map((p) => [p.id, p]));

/** 全アイコン（AVAILABLE_ICONS + EXTRA_ICONS）の ID 検索用インデックスキャッシュ */
const ALL_ICONS_BY_ID = new Map(
  [...AVAILABLE_ICONS, ...EXTRA_ICONS].map((icon) => [icon.id, icon])
);

/** スキン連動プレイマットID -> { charId, skinType } の逆引きキャッシュ */
const SKIN_PLAYMAT_TO_SKIN = new Map();
/** スキン連動アイコンID -> { charId, skinType } の逆引きキャッシュ */
const SKIN_ICON_TO_SKIN = new Map();
for (const [skinType, byChar] of Object.entries(SKIN_MASTER)) {
  for (const [charId, skinData] of Object.entries(byChar)) {
    if (skinData.playmat) {
      SKIN_PLAYMAT_TO_SKIN.set(buildPlaymatId(charId, skinType), {
        charId,
        skinType,
      });
    }
    SKIN_ICON_TO_SKIN.set(buildSkinId(charId, skinType), { charId, skinType });
  }
}

/**
 * カードオブジェクトまたはカードIDから指定言語（省略時は現在言語）のカード名を取得する。
 *
 * @param {object|string|null|undefined} cardOrId - カードオブジェクトまたはカードID
 * @param {'ja'|'en'} [lang] - 対象言語（省略時は現在の言語設定を使用）
 * @returns {string} 対象言語のカード名
 */
export function getCardName(cardOrId, lang) {
  if (!cardOrId) return '';
  const isObj = typeof cardOrId === 'object';
  const lookupId = isObj ? cardOrId.baseId || cardOrId.id : String(cardOrId);
  const fallbackName =
    (isObj && cardOrId.name) ||
    CARD_MASTER_BY_ID.get(lookupId)?.name ||
    lookupId;

  const useEn = lang ? lang === 'en' : isEnglish();
  if (!useEn || !lookupId) {
    return fallbackName;
  }

  const key = `cards:${lookupId}.name`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackName;
}

/**
 * カードオブジェクトまたはカードIDから現在言語のフレーバーテキストを取得する。
 * 日本語時は正本マスタ（CARD_MASTER）のフレーバーをそのまま返し、
 * 英語時は独立辞書（src/locales/en/cardFlavors.json）を参照する。
 * 未翻訳の場合は正本の日本語フレーバーへ安全にフォールバックする。
 *
 * @param {object|string|null|undefined} cardOrId - カードオブジェクトまたはカードID
 * @returns {string} フレーバーテキスト
 */
export function getCardFlavor(cardOrId) {
  if (!cardOrId) return '';
  const isObj = typeof cardOrId === 'object';
  const lookupId = isObj ? cardOrId.baseId || cardOrId.id : String(cardOrId);
  const fallbackFlavor =
    (isObj && cardOrId.flavor) || CARD_MASTER_BY_ID.get(lookupId)?.flavor || '';

  if (!isEnglish() || !lookupId) {
    return fallbackFlavor;
  }

  const key = `cardFlavors:${lookupId}`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackFlavor;
}

/**
 * スキルIDから現在言語のスキル正式名を取得する。
 *
 * @param {string|null|undefined} skillId - スキル内部ID（例: 'quick', 'double_strike'）
 * @returns {string} 現在言語のスキル名
 */
export function getSkillName(skillId) {
  if (!skillId) return '';
  const fallbackName = SKILLS[skillId]?.name || String(skillId);
  if (!isEnglish()) return fallbackName;

  const key = `skills:${skillId}.name`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackName;
}

/**
 * カード上の狭いスキルバッジ向け表示名を取得する。
 * 英語表示時に専用短縮名（例: double_strike -> '2x Strike'）が定義されていれば優先使用する。
 *
 * @param {string|null|undefined} skillId - スキル内部ID
 * @returns {string} バッジ用表示名
 */
export function getSkillBadgeName(skillId) {
  if (!skillId) return '';
  if (isEnglish()) {
    const badgeKey = `skills:${skillId}.badge`;
    if (i18n.exists(badgeKey, { lng: 'en' })) {
      return i18n.t(badgeKey, { lng: 'en' });
    }
  }
  return getSkillName(skillId);
}

/**
 * リーダースキルのアクションID（またはオブジェクト）から現在言語のリーダースキル名を取得する。
 *
 * @param {string|object|null|undefined} leaderSkillOrId - リーダースキルIDまたはオブジェクト
 * @returns {string} 現在言語のリーダースキル名
 */
export function getLeaderSkillName(leaderSkillOrId) {
  if (!leaderSkillOrId) return '';
  const isObj = typeof leaderSkillOrId === 'object';
  const id = isObj
    ? leaderSkillOrId.action || leaderSkillOrId.id
    : String(leaderSkillOrId);
  const fallbackName =
    (isObj && leaderSkillOrId.name) || LEADER_SKILLS[id]?.name || id;

  if (!isEnglish() || !id) return fallbackName;

  // 試練の宮殿の動的モブリーダースキル（dungeon_summon_leader）の英語名生成
  if (id === 'dungeon_summon_leader' && isObj) {
    const cardId =
      leaderSkillOrId.leaderCardId ||
      (typeof leaderSkillOrId.name === 'string' &&
      leaderSkillOrId.name.endsWith('の召喚')
        ? CARD_MASTER.find(
            (c) => c.name === leaderSkillOrId.name.slice(0, -'の召喚'.length)
          )?.id
        : null);
    if (cardId) {
      return `Summon ${getCardName(cardId, 'en')}`;
    }
    return 'Summon Leader';
  }

  const key = `leaderSkills:${id}.name`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackName;
}

/**
 * キャラクターIDから指定言語（省略時は現在言語）のキャラクター名を取得する。
 *
 * @param {string|null|undefined} charId - キャラクターID（例: 'android', 'dragon'）
 * @param {boolean} [shortOnly=false] - 名前のみ（二つ名なし）を取得する場合は true
 * @param {'ja'|'en'} [lang] - 対象言語（省略時は現在の言語設定を使用）
 * @returns {string} 対象言語のキャラクター名
 */
export function getCharacterName(charId, shortOnly = false, lang) {
  if (!charId) return '';
  const fallbackName = CHARACTERS[charId]?.name || String(charId);
  const useEn = lang ? lang === 'en' : isEnglish();
  if (!useEn) return fallbackName;

  const field = shortOnly ? 'shortName' : 'name';
  const key = `characters:${charId}.${field}`;
  if (i18n.exists(key, { lng: 'en' })) {
    return i18n.t(key, { lng: 'en' });
  }
  const fullKey = `characters:${charId}.name`;
  return i18n.exists(fullKey, { lng: 'en' })
    ? i18n.t(fullKey, { lng: 'en' })
    : fallbackName;
}

/**
 * スキン種別（または `${charId}_${skinType}` 形式のスキンID）とキャラクターIDから現在言語のスキン名を取得する。
 * charId 省略時も SKIN_MASTER から逆引きして解決する。
 *
 * @param {string} skinTypeOrId - スキン種別（'summer' | 'school' | 'high' | 'assassin' | 'empress'）またはスキンID（例: 'android_high', 'knight_assassin'）
 * @param {string} [charId] - キャラクターID（skinTypeOrId が完全なスキンIDの場合は省略可）
 * @returns {string} 現在言語のスキン名
 */
export function getSkinName(skinTypeOrId, charId) {
  if (!skinTypeOrId) return '';
  let resolvedCharId = charId;
  let normalizedType = skinTypeOrId;

  if (!resolvedCharId) {
    const skinRef = SKIN_ICON_TO_SKIN.get(String(skinTypeOrId));
    if (skinRef) {
      resolvedCharId = skinRef.charId;
      normalizedType = skinRef.skinType;
    } else {
      return '';
    }
  } else if (skinTypeOrId.startsWith(`${resolvedCharId}_`)) {
    normalizedType = skinTypeOrId.slice(resolvedCharId.length + 1);
  }

  const fallbackName =
    SKIN_MASTER[normalizedType]?.[resolvedCharId]?.name || '';
  if (!isEnglish()) return fallbackName;

  const skinId = `${resolvedCharId}_${normalizedType}`;
  const key = `skins:items.${skinId}.name`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackName;
}

/**
 * スキンの解放条件テキスト（日本語正本）を現在言語の表示用文言へ変換する。
 *
 * @param {string|null|undefined} rawCondition - 正本マスタの unlockCondition 文字列
 * @param {string} [skinTypeOrId] - 補完用のスキン種別またはスキンID
 * @returns {string} 現在言語の解放条件テキスト
 */
export function getSkinUnlockCondition(rawCondition, skinTypeOrId = '') {
  if (!rawCondition) {
    return t('screens:modals.skinDefaultCondition');
  }
  if (!isEnglish()) {
    return String(rawCondition);
  }
  if (rawCondition === '試練交換所で入手') {
    return t('screens:modals.skinUnlockConditions.summer');
  }
  if (rawCondition === '大会交換所で入手') {
    return t('screens:modals.skinUnlockConditions.school');
  }
  if (rawCondition === '実績達成で入手') {
    return t('screens:modals.skinUnlockConditions.high');
  }
  const bpMatch = String(rawCondition).match(/^バトルパス\s*(S\d+)\s*で入手$/);
  if (bpMatch) {
    return t('screens:modals.skinUnlockConditions.battlePass', {
      season: bpMatch[1],
    });
  }
  if (skinTypeOrId.endsWith('summer')) {
    return t('screens:modals.skinUnlockConditions.summer');
  }
  if (skinTypeOrId.endsWith('school')) {
    return t('screens:modals.skinUnlockConditions.school');
  }
  if (skinTypeOrId.endsWith('high')) {
    return t('screens:modals.skinUnlockConditions.high');
  }
  return String(rawCondition);
}

/**
 * スキン種別（カテゴリ）の表示ラベルを現在言語で取得する。
 *
 * @param {string} skinType - スキン種別
 * @returns {string} スキン種別ラベル
 */
export function getSkinTypeLabel(skinType) {
  if (!skinType) return '';
  const fallbackLabel = SKIN_TYPE_INFO[skinType]?.label || String(skinType);
  if (!isEnglish()) return fallbackLabel;

  const key = `skins:categories.${skinType}`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackLabel;
}

/**
 * 状態異常IDから現在言語の状態異常名を取得する。
 *
 * @param {string|null|undefined} statusId - 状態異常ID（例: 'stun', 'invincible'）
 * @returns {string} 現在言語の状態異常名
 */
export function getStatusName(statusId) {
  if (!statusId) return '';
  const fallbackName = STATUSES[statusId]?.name || String(statusId);
  if (!isEnglish()) return fallbackName;

  const key = `statuses:${statusId}.name`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallbackName;
}

/**
 * カード上の狭い状態バッジに表示する現在言語の短縮状態異常名を取得する。
 * 短縮名（badge）が未定義の状態異常は通常の状態異常名を返す。
 *
 * @param {string|null|undefined} statusId - 状態異常ID（例: 'invincible', 'corrosion'）
 * @returns {string} カード上バッジ表示用の状態異常名
 */
export function getStatusBadgeName(statusId) {
  if (!statusId) return '';
  if (!isEnglish()) return getStatusName(statusId);

  const badgeKey = `statuses:${statusId}.badge`;
  if (i18n.exists(badgeKey, { lng: 'en' })) {
    return i18n.t(badgeKey, { lng: 'en' });
  }
  return getStatusName(statusId);
}

/**
 * カードキーワード（'傭兵' / 'mercenary' / '精霊' / 'elemental' 等）の現在言語ラベルを取得する。
 *
 * @param {string|null|undefined} rawKeyword - キーワード文字列または内部ID
 * @returns {string} 現在言語の表示ラベル
 */
export function getKeywordLabel(rawKeyword) {
  if (!rawKeyword) return '';
  const normalized = normalizeCardKeywordId(rawKeyword);
  const key = `common:keywords.${normalized}`;
  if (i18n.exists(key)) {
    return t(key);
  }
  return String(rawKeyword);
}

/**
 * レアリティ数値（1〜4）から現在言語のレアリティ名を取得する。
 *
 * @param {number|string} rarity - レアリティ値（1: Bronze, 2: Silver, 3: Gold, 4: Legend）
 * @returns {string} 現在言語のレアリティ名
 */
export function getRarityLabel(rarity) {
  const key = `common:rarity.${rarity}`;
  if (i18n.exists(key)) {
    return t(key);
  }
  return String(rarity ?? '');
}

/**
 * リーダー/対戦者オブジェクトが夢幻の闘技祭（トーナメント）の特殊名義かどうかを正本基準で判定する。
 * 末尾の「？」だけで判定するとオンライン/防衛戦のカスタム名（例:「テスト？」）を誤認するため、
 * 明示的な isDummy フラグ、または正本マスタ名から toTournamentName で生成した大会名との完全一致のみで判定する。
 *
 * @param {object|null|undefined} charObj - キャラクター設定または対戦者オブジェクト
 * @param {string|null|undefined} masterId - 正規化済みマスタキャラクターID
 * @returns {boolean} トーナメント特殊名義であれば true
 */
function isTournamentLeaderConfig(charObj, masterId) {
  if (!charObj) return false;
  if (charObj.isDummy) return true;
  const masterCharName = masterId ? CHARACTERS[masterId]?.name : null;
  if (!masterCharName) return false;
  const expectedTournamentName = toTournamentName(masterCharName);
  if (typeof charObj.displayName === 'string' && charObj.displayName) {
    return charObj.displayName === expectedTournamentName;
  }
  return (
    typeof charObj.name === 'string' && charObj.name === expectedTournamentName
  );
}

/**
 * キャラクターおよび適用中スキンに応じた現在言語の表示名情報（subtitle / name / fullName）を取得する。
 * 日本語モード時は既存の正本関数 getLeaderDisplayNameInfo をそのまま返し完全互換を維持する。
 * 英語モード時は確定済み characters.json / skins.json（別名義スキン Leda / Astrea 含む）および
 * トーナメント特殊名義（「アイギス？」→「Aegis?」）・モブカードリーダーに対応する。
 *
 * @param {object|null|undefined} charObj - キャラクター定義またはプレイヤー/敵設定オブジェクト
 * @param {string} [skinId='default'] - 適用中のスキンID（例: 'default', 'summer', 'knight_assassin'）
 * @returns {{ subtitle: string, name: string, fullName: string }} 現在言語の表示名情報
 */
export function getLocalizedLeaderDisplayNameInfo(charObj, skinId = 'default') {
  const jaInfo = getLeaderDisplayNameInfo(charObj, skinId);
  if (!isEnglish() || !charObj) {
    return jaInfo;
  }

  const masterId = charObj.charId || charObj.leaderCardId || charObj.id || null;

  // 1. トーナメント特殊名義（「アイギス？」等）の英語化（正本 toTournamentName との完全一致で判定）
  const isTournamentObj = isTournamentLeaderConfig(charObj, masterId);
  if (isTournamentObj) {
    if (masterId && CHARACTERS[masterId]) {
      const enShort = `${getCharacterName(masterId, true)}?`;
      return { subtitle: '', name: enShort, fullName: enShort };
    }
    return jaInfo;
  }

  // 2. 試練の宮殿のモブカードリーダー（CHARACTERS 未登録で CARD_MASTER に存在するカード）
  if (masterId && !CHARACTERS[masterId] && CARD_MASTER_BY_ID.has(masterId)) {
    const enCardName = getCardName(masterId, 'en');
    return {
      subtitle: 'Challenger',
      name: enCardName,
      fullName: enCardName,
    };
  }

  if (!masterId || !CHARACTERS[masterId]) {
    return jaInfo;
  }

  // スキン種別を正規化（例: 'knight_assassin' -> 'assassin'）
  const normalizedSkinType =
    !skinId || skinId === 'default'
      ? 'default'
      : skinId.startsWith(`${masterId}_`)
        ? skinId.slice(masterId.length + 1)
        : skinId;

  // 3. 通常スキン（default）
  if (normalizedSkinType === 'default') {
    const fullName = getCharacterName(masterId, false);
    const shortName = getCharacterName(masterId, true);
    const commaIdx = fullName.indexOf(',');
    const subtitle =
      commaIdx >= 0 ? fullName.slice(commaIdx + 1).trim() : 'Challenger';
    return { subtitle, name: shortName, fullName };
  }

  // 4. 別名義スキン（レダ / アストレア）
  const aliasCharKey = `skin_${masterId}_${normalizedSkinType}`;
  if (i18n.exists(`characters:${aliasCharKey}.name`, { lng: 'en' })) {
    const fullName = i18n.t(`characters:${aliasCharKey}.name`, { lng: 'en' });
    const shortName = i18n.t(`characters:${aliasCharKey}.shortName`, {
      lng: 'en',
    });
    const commaIdx = fullName.indexOf(',');
    const subtitle =
      commaIdx >= 0
        ? fullName.slice(commaIdx + 1).trim()
        : getSkinName(normalizedSkinType, masterId);
    return { subtitle, name: shortName, fullName };
  }

  // 5. 通常スキン以外の各種スキン（summer / school / high 等）
  const enSkinName = getSkinName(normalizedSkinType, masterId);
  const shortName = getCharacterName(masterId, true);
  if (enSkinName) {
    // スキン名自体にキャラ名が含まれる場合（例: "Lina & Wojtek"）は重複付与しない
    const fullName = enSkinName.toLowerCase().includes(shortName.toLowerCase())
      ? enSkinName
      : `${shortName}, ${enSkinName}`;
    return { subtitle: enSkinName, name: shortName, fullName };
  }

  const fallbackFull = getCharacterName(masterId, false);
  return { subtitle: '', name: shortName, fullName: fallbackFull };
}

/**
 * ステージIDから現在言語のステージ名を取得する。
 *
 * @param {string|null|undefined} stageId - ステージID（例: 'random', 'android', 'dungeon'）
 * @returns {string} 現在言語のステージ名
 */
export function getStageName(stageId) {
  if (!stageId) return '';
  const key = `screens:stages.${stageId}`;
  if (i18n.exists(key)) {
    return t(key);
  }
  return STAGES[stageId]?.name || String(stageId);
}

/**
 * バトルボーナス（CHALLENGE_MISSIONS）の現在言語における表示名を取得する。
 *
 * @param {object|string|null|undefined} missionOrId - ミッション定義オブジェクトまたはミッションID
 * @returns {string} 現在言語のミッション名
 */
export function getBattleMissionName(missionOrId) {
  if (!missionOrId) return '';
  const id = typeof missionOrId === 'object' ? missionOrId.id : missionOrId;
  const fallback =
    typeof missionOrId === 'object' ? missionOrId.name || id || '' : String(id);
  if (!id) return fallback;
  const key = `battle:missions.items.${id}`;
  return i18n.exists(key) ? t(key) : fallback;
}

/**
 * 日本語スキル/状態ポップアップ表記から内部スキル/状態IDを逆引きするためのキャッシュ。
 * エンジン側（combat.js 等）が skillId を伴わず日本語 skillName のみを発行した場合の互換変換に使用する。
 */
const JA_POPUP_NAME_TO_ID = (() => {
  const map = new Map();
  for (const [id, sk] of Object.entries(SKILLS)) {
    if (sk?.name) map.set(sk.name, { kind: 'skill', id });
  }
  for (const [id, st] of Object.entries(STATUSES)) {
    if (st?.name) map.set(st.name, { kind: 'status', id });
  }
  // 戦闘ポップアップで使われる短縮表記・別名
  map.set('身替', { kind: 'skill', id: 'substitute' });
  map.set('加護', { kind: 'status', id: 'valkyria_guard' });
  map.set('神出', { kind: 'skill', id: 'teleport' });
  map.set('移動', { kind: 'skill', id: 'move' });
  // TODO: 内部ID 'awake_legendary' は将来 'transform_legendary' 等へリネーム予定
  map.set('変身(伝説)', { kind: 'skill', id: 'awake_legendary' });
  map.set('強化(虚)', { kind: 'skill', id: 'buff_void' });
  map.set('狙撃(虚)', { kind: 'skill', id: 'snipe_void' });
  map.set('回復(虚)', { kind: 'skill', id: 'heal_void' });
  map.set('援護(虚)', { kind: 'skill', id: 'support_void' });
  map.set('封印', { kind: 'skill', id: 'seal' });
  return map;
})();

/**
 * バトル中のスキル・状態異常発動ポップアップに表示する現在言語のラベルを解決する。
 * 日本語モード時は既存の短縮表記（fallbackJaName）をそのまま維持し、
 * 英語モード時は公式スキル名/バッジ短縮名または状態異常名へ変換する。
 *
 * @param {string|null|undefined} skillOrStatusId - 内部スキルIDまたは状態異常ID（例: 'snipe', 'valkyria_guard'）
 * @param {string} [fallbackJaName=''] - 日本語時の既定表記（またはエンジンから渡された skillName）
 * @returns {string} ポップアップ表示用ラベル
 */
export function resolveSkillPopupLabel(skillOrStatusId, fallbackJaName = '') {
  if (!isEnglish()) {
    if (fallbackJaName) return fallbackJaName;
    if (skillOrStatusId && STATUSES[skillOrStatusId]?.name) {
      return STATUSES[skillOrStatusId].name;
    }
    if (skillOrStatusId && SKILLS[skillOrStatusId]?.name) {
      return SKILLS[skillOrStatusId].name;
    }
    return t('battle:popups.skillFallback');
  }

  const POPUP_SHORT_NAMES = {
    double_strike: '2x Strike',
    // TODO: 内部ID 'awake_legendary' は将来 'transform_legendary' 等へリネーム予定
    awake_legendary: 'Transform(L)',
  };
  const resolvePopupSkillName = (skillId) =>
    POPUP_SHORT_NAMES[skillId] || getSkillName(skillId);

  if (skillOrStatusId) {
    if (STATUSES[skillOrStatusId]) {
      return getStatusName(skillOrStatusId);
    }
    if (SKILLS[skillOrStatusId]) {
      return resolvePopupSkillName(skillOrStatusId);
    }
  }

  if (fallbackJaName && JA_POPUP_NAME_TO_ID.has(fallbackJaName)) {
    const resolved = JA_POPUP_NAME_TO_ID.get(fallbackJaName);
    return resolved.kind === 'status'
      ? getStatusName(resolved.id)
      : resolvePopupSkillName(resolved.id);
  }

  return fallbackJaName || t('battle:popups.skillFallback');
}

/**
 * バトルHUD（PlayerArea / EnemyArea）に表示するリーダー名を現在言語で解決する。
 * オンライン戦・防衛戦などのカスタムプレイヤー名は破壊せずそのまま維持しつつ、
 * キャラクター名・スキン適用名・別名義・トーナメント名・モブカードリーダー名を適切に英語化する。
 *
 * @param {object|null|undefined} config - GameState.playerConfig または enemyConfig
 * @param {string} [skinId] - 適用中スキンID（省略時は config.currentSkin、未設定なら 'default' を参照）
 * @returns {string} バトルHUD表示用リーダー名
 */
export function resolveBattleLeaderDisplayName(config, skinId) {
  if (!config) return '';
  const rawName = config.displayName || config.name || '';
  if (!isEnglish()) {
    return rawName;
  }

  // トーナメントダミー名（「参加者1」等）の英語化
  if (typeof rawName === 'string') {
    const dummyMatch = rawName.match(/^参加者(\d+)(？)?$/);
    if (dummyMatch) {
      return `Challenger ${dummyMatch[1]}${dummyMatch[2] ? '?' : ''}`;
    }
  }

  const effectiveSkin = skinId || config.currentSkin || 'default';
  const masterId = config.charId || config.leaderCardId || config.id || null;
  const masterCharObj = masterId ? CHARACTERS[masterId] : null;
  // 既定名比較は正本キャラクター定義ベースで取得し、カスタム displayName が誤って既定名扱いされるのを防ぐ
  const jaInfo = getLeaderDisplayNameInfo(
    masterCharObj || config,
    effectiveSkin
  );
  const masterCharName = masterCharObj?.name || null;
  const masterCardName = masterId
    ? CARD_MASTER_BY_ID.get(masterId)?.name
    : null;
  const isTournamentName = isTournamentLeaderConfig(config, masterId);

  // オンライン/防衛戦などのユーザー指定プレイヤー名（キャラ既定名・スキン名・トーナメント名以外）はそのまま保持
  const isCustomUserName =
    Boolean(config.displayName) &&
    config.displayName !== jaInfo.fullName &&
    config.displayName !== masterCharName &&
    config.displayName !== masterCardName &&
    !isTournamentName;
  if (isCustomUserName) {
    return config.displayName;
  }

  const localized = getLocalizedLeaderDisplayNameInfo(config, effectiveSkin);
  return localized?.fullName || rawName;
}

/**
 * プレイマットオブジェクトまたはプレイマットIDから現在言語の表示名を取得する。
 * 日本語時は正本マスタ（PLAYMAT_MASTER）の name をそのまま返し、
 * 英語時はキャラ名・スキン名・カード名から統一ルールで自動解決する。
 *
 * @param {object|string|null|undefined} playmatOrId - プレイマットオブジェクトまたはID
 * @returns {string} 現在言語のプレイマット名
 */
export function getPlaymatName(playmatOrId) {
  if (!playmatOrId) return '';
  const isObj = typeof playmatOrId === 'object';
  const id = isObj ? String(playmatOrId.id || '') : String(playmatOrId);
  const master = PLAYMAT_MASTER_BY_ID.get(id);
  const fallbackName = (isObj && playmatOrId.name) || master?.name || id;
  if (!isEnglish() || !id) {
    return fallbackName;
  }

  if (id === 'pm_lanedefenders') {
    return 'LANE DEFENDERS';
  }
  if (id.startsWith('pm_card_')) {
    return getCardName(id.slice('pm_card_'.length), 'en');
  }
  if (CHARACTERS[id]) {
    return getCharacterName(id, true);
  }
  const skinRef = SKIN_PLAYMAT_TO_SKIN.get(id);
  if (skinRef) {
    return getSkinName(skinRef.skinType, skinRef.charId) || fallbackName;
  }
  return fallbackName;
}

/**
 * プレイマットオブジェクトまたはプレイマットIDから現在言語の説明文を取得する。
 * 高難易度カード由来プレイマット（pm_card_*）は該当カードのフレーバーテキストを返す。
 *
 * @param {object|string|null|undefined} playmatOrId - プレイマットオブジェクトまたはID
 * @returns {string} 現在言語のプレイマット説明文
 */
export function getPlaymatDesc(playmatOrId) {
  if (!playmatOrId) return '';
  const isObj = typeof playmatOrId === 'object';
  const id = isObj ? String(playmatOrId.id || '') : String(playmatOrId);
  const master = PLAYMAT_MASTER_BY_ID.get(id);
  const fallbackDesc =
    (isObj && playmatOrId.description) || master?.description || '';
  if (!isEnglish() || !id) {
    return fallbackDesc;
  }

  if (id.startsWith('pm_card_')) {
    return getCardFlavor(id.slice('pm_card_'.length)) || fallbackDesc;
  }
  return fallbackDesc;
}

/**
 * プロフィールアイコンオブジェクトまたはアイコンIDから現在言語の表示名を取得する。
 * 日本語時は正本マスタ（AVAILABLE_ICONS / EXTRA_ICONS）の name をそのまま返し、
 * 英語時はデフォルト・キャラ名・スキン名・カード名から統一ルールで自動解決する。
 *
 * @param {object|string|null|undefined} iconOrId - アイコンオブジェクトまたはID
 * @returns {string} 現在言語のアイコン名
 */
export function getAvatarIconName(iconOrId) {
  if (!iconOrId) return '';
  const isObj = typeof iconOrId === 'object';
  const id = isObj ? String(iconOrId.id || '') : String(iconOrId);
  const master = ALL_ICONS_BY_ID.get(id);
  const fallbackName = (isObj && iconOrId.name) || master?.name || id;
  if (!isEnglish() || !id) {
    return fallbackName;
  }

  if (id === 'player') {
    return t('ui:cosmetics.defaultIcon');
  }
  if (id.startsWith('card_')) {
    return getCardName(id.slice('card_'.length), 'en');
  }
  if (CHARACTERS[id]) {
    return getCharacterName(id, true);
  }
  const skinRef = SKIN_ICON_TO_SKIN.get(id);
  if (skinRef) {
    return getSkinName(skinRef.skinType, skinRef.charId) || fallbackName;
  }
  return fallbackName;
}

/**
 * プロフィールアイコンオブジェクトまたはアイコンIDから現在言語の説明文を取得する。
 * 高難易度カード由来アイコン（card_*）は該当カードのフレーバーテキストを返す。
 *
 * @param {object|string|null|undefined} iconOrId - アイコンオブジェクトまたはID
 * @returns {string} 現在言語のアイコン説明文
 */
export function getAvatarIconDesc(iconOrId) {
  if (!iconOrId) return '';
  const isObj = typeof iconOrId === 'object';
  const id = isObj ? String(iconOrId.id || '') : String(iconOrId);
  const master = ALL_ICONS_BY_ID.get(id);
  const fallbackDesc =
    (isObj && iconOrId.description) || master?.description || '';
  if (!isEnglish() || !id) {
    return fallbackDesc;
  }

  if (id.startsWith('card_')) {
    return getCardFlavor(id.slice('card_'.length)) || fallbackDesc;
  }
  return fallbackDesc;
}

/**
 * パック定義オブジェクトまたはパックIDから現在言語のパック名を取得する。
 *
 * @param {object|number|string|null|undefined} packOrId - パック定義オブジェクトまたはパックID
 * @returns {string} 現在言語のパック名
 */
export function getPackName(packOrId) {
  if (packOrId === null || packOrId === undefined || packOrId === '') return '';
  const isObj = typeof packOrId === 'object';
  const pack = getPackById(packOrId);
  const numericId =
    pack?.packId ??
    pack?.id ??
    (isObj ? (packOrId.packId ?? packOrId.id) : packOrId);
  const fallbackName =
    (isObj && packOrId.name) || pack?.name || String(packOrId);
  if (!isEnglish()) {
    return fallbackName;
  }

  if (numericId !== null && numericId !== undefined) {
    const key = `ui:obtain.packs.${numericId}`;
    if (i18n.exists(key, { lng: 'en' })) {
      return i18n.t(key, { lng: 'en' });
    }
  }
  return fallbackName;
}

/**
 * パック定義オブジェクトまたはパックIDから現在言語のパック説明文を取得する。
 *
 * @param {object|number|string|null|undefined} packOrId - パック定義オブジェクトまたはパックID
 * @returns {string} 現在言語のパック説明文
 */
export function getPackDesc(packOrId) {
  if (packOrId === null || packOrId === undefined || packOrId === '') return '';
  const isObj = typeof packOrId === 'object';
  const pack = getPackById(packOrId);
  const fallbackDesc =
    (isObj && packOrId.description) || pack?.description || '';
  if (!isEnglish()) {
    return fallbackDesc;
  }

  const cardCount =
    pack?.cardIds?.length ?? (isObj ? packOrId.cardIds?.length : 0) ?? 0;
  if (cardCount > 0) {
    return t('ui:cosmetics.packDescDefault', { count: cardCount });
  }
  return fallbackDesc;
}

/**
 * バトルパスオブジェクトまたはパスIDから現在言語のバトルパス名を取得する。
 *
 * @param {object|string|null|undefined} passOrId - バトルパス定義オブジェクトまたはID（例: 'battle_pass_vol1'）
 * @returns {string} 現在言語のバトルパス名
 */
export function getBattlePassName(passOrId) {
  if (!passOrId) return t('exchange:battlePass.defaultName');
  const isObj = typeof passOrId === 'object';
  const id = isObj ? String(passOrId.id || '') : String(passOrId);
  const fallbackName =
    (isObj && passOrId.name) || t('exchange:battlePass.defaultName');
  if (!isEnglish()) {
    return fallbackName;
  }

  const volMatch = id.match(/^battle_pass_vol(\d+)$/);
  if (volMatch) {
    return t('exchange:battlePass.nameFormat', { season: volMatch[1] });
  }
  const sMatch = String(fallbackName).match(/S(\d+)/);
  if (sMatch) {
    return t('exchange:battlePass.nameFormat', { season: sMatch[1] });
  }
  return t('exchange:battlePass.defaultName');
}

/**
 * バトルパスオブジェクトまたはパスIDから現在言語の説明文を取得する。
 *
 * @param {object|string|null|undefined} passOrId - バトルパス定義オブジェクトまたはID
 * @returns {string} 現在言語のバトルパス説明文
 */
export function getBattlePassDesc(passOrId) {
  const isObj = passOrId && typeof passOrId === 'object';
  const fallbackDesc =
    (isObj && passOrId.description) || t('exchange:battlePass.defaultDesc');
  if (!isEnglish()) {
    return fallbackDesc;
  }
  return t('exchange:battlePass.defaultDesc');
}

/** 英語表示時のデフォルトプレイヤー名 */
export const DEFAULT_PLAYER_NAME_EN = 'Player';

/**
 * お知らせHTML文字列が実質的な本文（テキストまたは画像）を含むか判定する。
 * Quill エディタの空状態（`<p><br></p>` 等）を未入力扱いとし、英語未入力時に日本語へ安全フォールバックする。
 *
 * @param {string|null|undefined} html - 判定対象のHTML文字列
 * @returns {boolean} 実質的な本文を含む場合は true
 */
export function isMeaningfulNewsHtml(html) {
  if (typeof html !== 'string') return false;
  if (/<img\b/i.test(html)) return true;
  const plainText = html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return plainText.length > 0;
}

/**
 * お知らせアイテムから指定言語（省略時は現在言語）のタイトルを解決する。
 * 英語表示時に `title_en` が未設定・空白のみの場合は日本語 `title` へフォールバックする。
 *
 * @param {object|null|undefined} item - お知らせオブジェクト
 * @param {boolean} [useEn=isEnglish()] - 英語タイトルを優先するか
 * @returns {string} 表示用タイトル
 */
export function resolveLocalizedNewsTitle(item, useEn = isEnglish()) {
  if (!item) return '';
  if (useEn && typeof item.title_en === 'string' && item.title_en.trim()) {
    return item.title_en;
  }
  return typeof item.title === 'string' ? item.title : '';
}

/**
 * お知らせアイテムから指定言語（省略時は現在言語）の本文HTMLを解決する。
 * 英語表示時に `content_en` が未設定または空HTMLの場合は日本語 `content` へフォールバックする。
 *
 * @param {object|null|undefined} item - お知らせオブジェクト
 * @param {boolean} [useEn=isEnglish()] - 英語本文を優先するか
 * @returns {string} 表示用本文HTML
 */
export function resolveLocalizedNewsContent(item, useEn = isEnglish()) {
  if (!item) return '';
  if (useEn && isMeaningfulNewsHtml(item.content_en)) {
    return item.content_en;
  }
  return typeof item.content === 'string' ? item.content : '';
}

/**
 * シリアルコード報酬の種別と報酬IDから現在言語の報酬表示名をクライアント側で解決する。
 * サーバー（serials.json）の日本語 `rewardName` に依存せず英語・日本語の両表記へ対応し、
 * 未登録IDの場合のみ `fallbackName` へ安全にフォールバックする。
 *
 * @param {'premium'|'card'|'playmat'|'skin'|'icon'|string} rewardType - 報酬種別
 * @param {string|null|undefined} rewardId - 報酬ID（例: 'pm_lanedefenders', 'cheetah'）
 * @param {string} [fallbackName=''] - 解決できない場合のフォールバック表示名
 * @returns {string} 現在言語の報酬表示名
 */
export function resolveSerialRewardName(
  rewardType,
  rewardId,
  fallbackName = ''
) {
  if (!rewardId) return fallbackName || '';
  if (rewardType === 'card' || rewardType === 'premium') {
    const resolved = getCardName(rewardId);
    if (resolved && resolved !== rewardId) return resolved;
  } else if (rewardType === 'playmat') {
    const resolved = getPlaymatName(rewardId);
    if (resolved && resolved !== rewardId) return resolved;
  } else if (rewardType === 'skin') {
    const resolved = getSkinName(rewardId);
    if (resolved) return resolved;
  } else if (rewardType === 'icon') {
    const resolved = getAvatarIconName(rewardId);
    if (resolved && resolved !== rewardId) return resolved;
  }
  return fallbackName || String(rewardId);
}

/**
 * 現在の表示言語に応じたデフォルトプレイヤー名（'プレイヤー' または 'Player'）を返す。
 *
 * @param {boolean} [useEn=isEnglish()] - 英語デフォルト名を返すか
 * @returns {string} デフォルトプレイヤー名
 */
export function getLocalizedDefaultPlayerName(useEn = isEnglish()) {
  return useEn ? DEFAULT_PLAYER_NAME_EN : DEFAULT_PLAYER_NAME;
}

/**
 * 指定されたプレイヤー名が未設定または日英いずれかのデフォルト名であるかを判定する。
 * 既存セーブデータの 'プレイヤー' および英語モードの 'Player' を同等にデフォルト扱いする。
 *
 * @param {string|null|undefined} rawName - 判定対象のプレイヤー名
 * @returns {boolean} 未設定またはデフォルト名であれば true
 */
export function isDefaultPlayerName(rawName) {
  if (typeof rawName !== 'string') return true;
  const trimmed = rawName.trim();
  return (
    trimmed.length === 0 ||
    trimmed === DEFAULT_PLAYER_NAME ||
    trimmed === DEFAULT_PLAYER_NAME_EN
  );
}

/**
 * UI表示用のプレイヤー名を現在言語に合わせて整形する。
 * 未設定または既定名（'プレイヤー' / 'Player'）の場合は現在言語の既定名を表示し、
 * ユーザーが任意設定したカスタム名はそのまま維持する。
 *
 * @param {string|null|undefined} rawName - 保存済みまたはサーバー受信のプレイヤー名
 * @param {boolean} [useEn=isEnglish()] - 英語表示モードか
 * @returns {string} UI表示用プレイヤー名
 */
export function formatPlayerDisplayName(rawName, useEn = isEnglish()) {
  if (isDefaultPlayerName(rawName)) {
    return getLocalizedDefaultPlayerName(useEn);
  }
  const trimmed = rawName.trim();
  // 防衛戦サーバー側の既定フォールバック名（'防衛プレイヤー' / 'Defense Player'）も言語連動で表示
  if (trimmed === '防衛プレイヤー' || trimmed === 'Defense Player') {
    return useEn ? 'Defense Player' : '防衛プレイヤー';
  }
  return trimmed;
}

/**
 * 実績オブジェクトまたは実績IDから現在言語のタイトルを取得する。
 *
 * @param {object|string|null|undefined} achOrId - 実績定義オブジェクトまたは実績ID
 * @returns {string} 現在言語の実績タイトル
 */
export function getAchievementTitle(achOrId) {
  if (!achOrId) return '';
  const isObj = typeof achOrId === 'object';
  const id = isObj ? String(achOrId.id || '') : String(achOrId);
  const fallback = (isObj && achOrId.title) || id;
  if (!isEnglish() || !id) return fallback;

  const key = `achievements:${id}.title`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallback;
}

/**
 * 実績オブジェクトまたは実績IDから現在言語の達成条件説明文を取得する。
 *
 * @param {object|string|null|undefined} achOrId - 実績定義オブジェクトまたは実績ID
 * @returns {string} 現在言語の実績説明文
 */
export function getAchievementDesc(achOrId) {
  if (!achOrId) return '';
  const isObj = typeof achOrId === 'object';
  const id = isObj ? String(achOrId.id || '') : String(achOrId);
  const fallback = (isObj && achOrId.description) || '';
  if (!isEnglish() || !id) return fallback;

  const key = `achievements:${id}.description`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallback;
}

/**
 * キャラクターオブジェクトまたはキャラクターIDから現在言語の紹介文（desc）を取得する。
 *
 * @param {object|string|null|undefined} charOrId - キャラクター定義オブジェクトまたはキャラクターID
 * @returns {string} 現在言語のキャラクター紹介文
 */
export function getCharacterDesc(charOrId) {
  if (!charOrId) return '';
  const isObj = typeof charOrId === 'object';
  const id = isObj
    ? String(charOrId.charId || charOrId.id || '')
    : String(charOrId);
  const fallback = (isObj && charOrId.desc) || CHARACTERS[id]?.desc || '';
  if (!isEnglish() || !id) return fallback;

  const key = `characterProfiles:characters.${id}`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : fallback;
}

/**
 * スキン種別（または `${charId}_${skinType}` 形式のスキンID）とキャラクターIDから
 * 現在言語のスキン紹介文（description）を取得する。
 *
 * @param {string|null|undefined} skinTypeOrId - スキン種別または完全なスキンID（例: 'summer', 'knight_assassin'）
 * @param {string} [charId] - キャラクターID（skinTypeOrId が完全なスキンIDの場合は省略可）
 * @param {string} [fallbackDesc=''] - 未定義時のフォールバック説明文
 * @returns {string} 現在言語のスキン紹介文（存在しない場合は空文字または fallbackDesc）
 */
export function getSkinDesc(skinTypeOrId, charId, fallbackDesc = '') {
  if (!skinTypeOrId || skinTypeOrId === 'default') return fallbackDesc || '';
  let resolvedCharId = charId;
  let normalizedType = String(skinTypeOrId);

  if (!resolvedCharId) {
    const skinRef = SKIN_ICON_TO_SKIN.get(normalizedType);
    if (skinRef) {
      resolvedCharId = skinRef.charId;
      normalizedType = skinRef.skinType;
    } else {
      return fallbackDesc || '';
    }
  } else if (normalizedType.startsWith(`${resolvedCharId}_`)) {
    normalizedType = normalizedType.slice(resolvedCharId.length + 1);
  }

  const masterFallback =
    fallbackDesc ||
    SKIN_MASTER[normalizedType]?.[resolvedCharId]?.description ||
    '';
  if (!isEnglish()) return masterFallback;

  const skinId = `${resolvedCharId}_${normalizedType}`;
  const key = `characterProfiles:skins.${skinId}`;
  return i18n.exists(key, { lng: 'en' })
    ? i18n.t(key, { lng: 'en' })
    : masterFallback;
}

/** 既定リーダーデッキ名（日英双方）からキャラクターIDを逆引きするキャッシュマップ */
let DEFAULT_LEADER_DECK_NAME_TO_CHAR_ID = null;

/**
 * キャラクターの日本語・英語既定デッキ名からキャラクターIDを逆引きするマップを遅延構築する。
 *
 * @returns {Map<string, string>} 既定デッキ名 -> キャラクターID
 */
function getDefaultLeaderDeckNameMap() {
  if (DEFAULT_LEADER_DECK_NAME_TO_CHAR_ID) {
    return DEFAULT_LEADER_DECK_NAME_TO_CHAR_ID;
  }
  const map = new Map();
  for (const [charId, charDef] of Object.entries(CHARACTERS)) {
    if (!charDef?.name) continue;
    const jaShort = charDef.name.split(' ').pop();
    if (jaShort) {
      const jaFull = `${jaShort}デッキ`;
      map.set(jaFull, charId);
      map.set(jaFull.substring(0, 12), charId);
    }
    const enShort = i18n.exists(`characters:${charId}.shortName`, { lng: 'en' })
      ? i18n.t(`characters:${charId}.shortName`, { lng: 'en' })
      : '';
    if (enShort) {
      const enFull = `${enShort} Deck`;
      map.set(enFull, charId);
      map.set(enFull.substring(0, 12), charId);
    }
  }
  DEFAULT_LEADER_DECK_NAME_TO_CHAR_ID = map;
  return map;
}

/**
 * 指定キャラクターの初期既定デッキ名を現在言語（または指定言語）で生成する。
 *
 * @param {string|null|undefined} charId - キャラクターID（例: 'android', 'knight'）
 * @param {'ja'|'en'} [lang] - 省略時は現在の表示言語を使用
 * @returns {string} ローカライズされた初期既定デッキ名（例: 'アイギスデッキ' / 'Aegis Deck'）
 */
export function getLocalizedDefaultLeaderDeckName(charId, lang) {
  const useEn = lang ? lang === 'en' : isEnglish();
  const charDef = charId ? CHARACTERS[charId] : null;
  if (!charDef) {
    return t('screens:deckList.defaultDeckName', { num: 1 });
  }
  if (useEn) {
    const enShort = i18n.exists(`characters:${charId}.shortName`, { lng: 'en' })
      ? i18n.t(`characters:${charId}.shortName`, { lng: 'en' })
      : charDef.name.split(' ').pop();
    return `${enShort} Deck`;
  }
  const jaShort = charDef.name.split(' ').pop();
  return `${jaShort}デッキ`.substring(0, 12);
}

/**
 * 特殊モード専用デッキ（試練の宮殿・防衛戦・夢幻の闘技祭）の既定名称を現在言語で取得する。
 *
 * @param {'dungeon'|'defense'|'tournament'} kind - 特殊デッキ種別
 * @returns {string} 現在言語の専用デッキ名
 */
export function getLocalizedSpecialDeckName(kind) {
  const fallbackMap = {
    dungeon: '試練の宮殿デッキ',
    defense: '防衛デッキ',
    tournament: 'トーナメントデッキ',
  };
  if (!kind || !fallbackMap[kind]) return '';
  return t(`screens:deckList.specialDeckNames.${kind}`, {
    defaultValue: fallbackMap[kind],
  });
}

/** 特殊モード専用デッキの日英既定名から種別キーへの逆引きマップ */
const SPECIAL_DECK_NAME_TO_KIND = new Map([
  ['試練の宮殿デッキ', 'dungeon'],
  ['Trials Deck', 'dungeon'],
  ['防衛デッキ', 'defense'],
  ['Defense Deck', 'defense'],
  ['トーナメントデッキ', 'tournament'],
  ['Tournament Deck', 'tournament'],
]);

/**
 * デッキオブジェクトまたは保存済みデッキ名を現在言語向けの表示名へ整形する。
 * 初期リーダーデッキ名・番号付き既定名（デッキ1 / Deck 1）・特殊モード既定名は
 * 言語切替に連動して自動変換し、ユーザーが任意に設定したカスタム名は一切変更せず保護する。
 *
 * @param {object|string|null|undefined} deckOrName - デッキオブジェクトまたは保存済みデッキ名文字列
 * @param {number} [fallbackIndex=0] - 名称が空の場合に使う 0 始まりのデッキ番号
 * @returns {string} 現在言語で表示すべきデッキ名
 */
export function formatDeckDisplayName(deckOrName, fallbackIndex = 0) {
  const rawName =
    typeof deckOrName === 'string'
      ? deckOrName
      : typeof deckOrName?.name === 'string'
        ? deckOrName.name
        : '';
  const trimmed = rawName.trim();
  const safeNum = Math.max(1, Number(fallbackIndex || 0) + 1);

  if (!trimmed) {
    return t('screens:deckList.defaultDeckName', { num: safeNum });
  }

  // 1. 特殊モード専用デッキの既定名（日英双方を相互変換）
  const specialKind = SPECIAL_DECK_NAME_TO_KIND.get(trimmed);
  if (specialKind) {
    return getLocalizedSpecialDeckName(specialKind);
  }

  // 1.5. サーバー側フォールバックの単独「デッキ」/「Deck」表記
  if (trimmed === 'デッキ' || trimmed.toLowerCase() === 'deck') {
    return isEnglish() ? 'Deck' : 'デッキ';
  }

  // 2. 番号付き新規デッキの既定名（例: 'デッキ3' <-> 'Deck 3'）
  const numberedMatch = trimmed.match(/^(?:デッキ(\d+)|Deck\s*(\d+))$/i);
  if (numberedMatch) {
    const num = Number(numberedMatch[1] || numberedMatch[2]);
    if (Number.isFinite(num) && num > 0) {
      return t('screens:deckList.defaultDeckName', { num });
    }
  }

  // 3. キャラクター初期既定デッキ名（例: 'アイギスデッキ' <-> 'Aegis Deck'）
  const matchedCharId = getDefaultLeaderDeckNameMap().get(trimmed);
  if (matchedCharId) {
    return getLocalizedDefaultLeaderDeckName(matchedCharId);
  }

  // 4. ユーザーが付けたカスタム名はそのまま保護
  return rawName;
}
