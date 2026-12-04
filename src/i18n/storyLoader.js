/**
 * Mini Card Battle - Main Story (EN) Lazy Loader
 *
 * 英語モードでメインストーリーを遊ぶ際のみ、共通ナレーションおよび
 * 選択キャラクター 1 名分の英語ストーリーデータを Vite 動的インポートで
 * 独立チャンクとして遅延ロードするモジュール。
 * 日本語モード時は一切読み込まれないため、初期バンドルや通信量への影響はゼロ。
 *
 * 各会話ノードの演出メタデータ（speaker, blackScreen, charData, stillEffect, stillStep, isStillScroll 等）は
 * 常に日本語正本から自動継承し、英語テキストのみ安全にオーバーレイする。
 */
import {
  PLAYER_TALKS,
  STORY_DIALOGUES,
  STORY_ENDINGS,
  STORY_INTROS,
  STORY_NARRATIONS,
  STORY_ROMANTIC_TALKS,
  getFallbackStoryDialogue,
} from '../utils/constants/storyDialogues.js';
import { getCharacterName } from './masterAccessors.js';

/** メインストーリー対応キャラクターID一覧（全10キャラ） */
export const STORY_CHAR_IDS = [
  'android',
  'dragon',
  'knight',
  'cthulhu',
  'elf',
  'cleric',
  'devilhunter',
  'witch',
  'oni',
  'priest',
];

/** @type {Record<string, { pre?: Array<string|null>, post?: Array<string|null> }>|null} */
let loadedNarrationsEn = null;

/** @type {Promise<Record<string, object>|null>|null} */
let narrationsLoadingPromise = null;

/** @type {Map<string, object>} */
const loadedStoryCharsEn = new Map();

/** @type {Map<string, Promise<object|null>>} */
const charLoadingPromises = new Map();

/**
 * 英語ストーリーのキャラクター別遅延ロードインポートを実行する。
 * Vite の静的コードスプリットを有効化するため switch 文で明示パスを指定する。
 *
 * @param {string} charId - キャラクターID
 * @returns {Promise<{ default?: object }>|null} 動的インポート Promise（非対応IDは null）
 */
function importStoryCharModule(charId) {
  switch (charId) {
    case 'android':
      return import('../locales/en/story/android.js');
    case 'dragon':
      return import('../locales/en/story/dragon.js');
    case 'knight':
      return import('../locales/en/story/knight.js');
    case 'cthulhu':
      return import('../locales/en/story/cthulhu.js');
    case 'elf':
      return import('../locales/en/story/elf.js');
    case 'cleric':
      return import('../locales/en/story/cleric.js');
    case 'devilhunter':
      return import('../locales/en/story/devilhunter.js');
    case 'witch':
      return import('../locales/en/story/witch.js');
    case 'oni':
      return import('../locales/en/story/oni.js');
    case 'priest':
      return import('../locales/en/story/priest.js');
    default:
      return null;
  }
}

/**
 * 英語版ストーリー共通ナレーションを動的インポートで遅延ロードする。
 *
 * @returns {Promise<Record<string, object>|null>} ロード済み英語ナレーションマップ
 */
export async function ensureStoryNarrationsEnLoaded() {
  if (loadedNarrationsEn) {
    return loadedNarrationsEn;
  }
  if (!narrationsLoadingPromise) {
    narrationsLoadingPromise = import('../locales/en/story/narrations.js')
      .then((mod) => {
        const data = mod?.default || mod || null;
        loadedNarrationsEn = data && typeof data === 'object' ? data : null;
        return loadedNarrationsEn;
      })
      .catch((err) => {
        console.warn('[i18n] Failed to lazy-load EN story narrations:', err);
        narrationsLoadingPromise = null;
        return null;
      });
  }
  return narrationsLoadingPromise;
}

/**
 * 指定キャラクターの英語版ストーリーデータを動的インポートで遅延ロードする。
 *
 * @param {string|null|undefined} charId - キャラクターID
 * @returns {Promise<object|null>} ロード済みキャラクターストーリー辞書（非対応または失敗時は null）
 */
export async function ensureStoryCharEnLoaded(charId) {
  if (!charId) return null;
  if (loadedStoryCharsEn.has(charId)) {
    return loadedStoryCharsEn.get(charId);
  }
  if (!charLoadingPromises.has(charId)) {
    const loader = importStoryCharModule(charId);
    if (!loader) return null;
    const promise = loader
      .then((mod) => {
        const data = mod?.default || mod || null;
        if (data && typeof data === 'object') {
          loadedStoryCharsEn.set(charId, data);
          return data;
        }
        return null;
      })
      .catch((err) => {
        console.warn(
          `[i18n] Failed to lazy-load EN story for "${charId}":`,
          err
        );
        charLoadingPromises.delete(charId);
        return null;
      });
    charLoadingPromises.set(charId, promise);
  }
  return charLoadingPromises.get(charId);
}

/**
 * 共通ナレーションと指定キャラクター分の英語ストーリーデータを並列ロードする。
 *
 * @param {string|null|undefined} charId - キャラクターID
 * @returns {Promise<{ narrations: object|null, charData: object|null }>} ロード結果
 */
export async function ensureStoryBundleEnLoaded(charId) {
  const [narrations, charData] = await Promise.all([
    ensureStoryNarrationsEnLoaded(),
    charId ? ensureStoryCharEnLoaded(charId) : Promise.resolve(null),
  ]);
  return { narrations, charData };
}

/**
 * ロード済みの英語ナレーションデータを同期取得する。
 *
 * @returns {Record<string, object>|null} キャッシュ済み英語ナレーションマップ
 */
export function getLoadedStoryNarrationsEn() {
  return loadedNarrationsEn;
}

/**
 * ロード済みのキャラクター英語ストーリーデータを同期取得する。
 *
 * @param {string|null|undefined} charId - キャラクターID
 * @returns {object|null} キャッシュ済みキャラクターストーリーデータ
 */
export function getLoadedStoryCharEn(charId) {
  if (!charId) return null;
  return loadedStoryCharsEn.get(charId) || null;
}

/**
 * 正本会話配列の全メタデータ（speaker, blackScreen, charData, stillEffect 等）を保持しつつ、
 * 英語テキスト配列を安全にオーバーレイした新規配列を生成する。
 *
 * @param {Array<string|object>|null|undefined} jaList - 日本語正本配列
 * @param {Array<string|null>|null|undefined} enTextList - 英語テキスト配列
 * @returns {Array<string|object>|null} オーバーレイ済み新規配列（正本未定義時は null）
 */
export function overlayStoryList(jaList, enTextList) {
  if (!Array.isArray(jaList)) return null;
  const canOverlay =
    Array.isArray(enTextList) && enTextList.length === jaList.length;

  return jaList.map((item, idx) => {
    const enText = canOverlay ? enTextList[idx] : null;
    if (typeof item === 'string') {
      return typeof enText === 'string' && enText.length > 0 ? enText : item;
    }
    if (item && typeof item === 'object') {
      const cloned = item.charData
        ? { ...item, charData: { ...item.charData } }
        : { ...item };
      if (
        typeof item.text === 'string' &&
        typeof enText === 'string' &&
        enText.length > 0
      ) {
        cloned.text = enText;
      }
      return cloned;
    }
    return item;
  });
}

/**
 * 指定戦闘番号のストーリーナレーション（pre / post）を現在言語で取得する。
 *
 * @param {number|string} battleCount - 戦闘番号（1〜10）
 * @param {'pre'|'post'} phase - 戦闘前/戦闘後
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<string|object>|null} ナレーション配列（未定義時は null）
 */
export function getLocalizedStoryNarrations(battleCount, phase, useEn = false) {
  const jaRaw = STORY_NARRATIONS[battleCount]?.[phase];
  if (!jaRaw) return null;
  const jaList = Array.isArray(jaRaw) ? jaRaw : [jaRaw];
  if (!useEn || !loadedNarrationsEn) {
    return overlayStoryList(jaList, null);
  }
  const enList = loadedNarrationsEn[String(battleCount)]?.[phase];
  return overlayStoryList(jaList, enList);
}

/**
 * 指定キャラクターのストーリー導入会話（storyIntro）を現在言語で取得する。
 *
 * @param {string} charId - キャラクターID
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<string|object>|null} 導入会話配列
 */
export function getLocalizedStoryIntro(charId, useEn = false) {
  const jaList = STORY_INTROS[charId];
  if (!Array.isArray(jaList)) return null;
  if (!useEn) return overlayStoryList(jaList, null);
  const enChar = loadedStoryCharsEn.get(charId);
  return overlayStoryList(jaList, enChar?.storyIntro);
}

/**
 * 指定キャラクター・戦闘番号の勝利後トーク（playerTalks）を現在言語で取得する。
 *
 * @param {string} charId - キャラクターID
 * @param {number|string} battleCount - 戦闘番号（1〜10）
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<string>|null} プレイヤートーク配列
 */
export function getLocalizedPlayerTalks(charId, battleCount, useEn = false) {
  const jaRaw = PLAYER_TALKS[charId]?.[battleCount];
  if (!jaRaw) return null;
  const jaList = Array.isArray(jaRaw) ? jaRaw : [jaRaw];
  if (!useEn) return overlayStoryList(jaList, null);
  const enChar = loadedStoryCharsEn.get(charId);
  const enList = enChar?.playerTalks?.[String(battleCount)];
  return overlayStoryList(jaList, enList);
}

/**
 * 指定プレイヤー・対戦相手・前半/後半・戦闘前/後のストーリー掛け合いを現在言語で取得する。
 *
 * @param {string} playerId - プレイヤーキャラクターID
 * @param {string} enemyId - 敵ID（'shadow' またはキャラクターID）
 * @param {boolean} isLate - 後半戦（第5戦以降）かどうか
 * @param {'pre'|'post'} phase - 戦闘前/戦闘後
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<object>|null} 会話配列（未定義時は null）
 */
export function getLocalizedStoryDialogueEntry(
  playerId,
  enemyId,
  isLate,
  phase,
  useEn = false
) {
  const timingKey = isLate ? 'late' : 'early';
  const jaList = STORY_DIALOGUES[playerId]?.[enemyId]?.[timingKey]?.[phase];
  if (!Array.isArray(jaList)) return null;
  if (!useEn) return overlayStoryList(jaList, null);
  const enChar = loadedStoryCharsEn.get(playerId);
  const enList = enChar?.storyDialogues?.[enemyId]?.[timingKey]?.[phase];
  return overlayStoryList(jaList, enList);
}

/**
 * 指定キャラクターのストーリーエンディング会話（storyEnding）を現在言語で取得する。
 *
 * @param {string} charId - キャラクターID
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<object>|null} エンディング会話配列
 */
export function getLocalizedStoryEnding(charId, useEn = false) {
  const jaList = STORY_ENDINGS[charId];
  if (!Array.isArray(jaList)) return null;
  if (!useEn) return overlayStoryList(jaList, null);
  const enChar = loadedStoryCharsEn.get(charId);
  return overlayStoryList(jaList, enChar?.storyEnding);
}

/**
 * 指定キャラクターのエンディングイラスト画面台詞（storyRomanticTalk）を現在言語で取得する。
 *
 * @param {string} charId - キャラクターID
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<string|object>|null} ロマンチックトーク配列
 */
export function getLocalizedStoryRomanticTalk(charId, useEn = false) {
  const jaList = STORY_ROMANTIC_TALKS[charId];
  if (!Array.isArray(jaList)) return null;
  if (!useEn) return overlayStoryList(jaList, null);
  const enChar = loadedStoryCharsEn.get(charId);
  return overlayStoryList(jaList, enChar?.storyRomanticTalk);
}

/**
 * STORY_DIALOGUES に個別定義がない組み合わせ向けの汎用ストーリー会話を現在言語で生成する。
 *
 * @param {string} playerId - プレイヤーキャラクターID
 * @param {string} enemyId - 対戦相手キャラクターID
 * @param {boolean} [isPre=true] - 戦闘前会話かどうか（false の場合は戦闘後会話）
 * @param {boolean} [isLate=false] - 後半戦（第5戦以降）かどうか
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<{ speaker: string, text: string }>} 会話配列
 */
export function getLocalizedFallbackStoryDialogue(
  playerId,
  enemyId,
  isPre = true,
  isLate = false,
  useEn = false
) {
  if (!useEn) {
    return getFallbackStoryDialogue(playerId, enemyId, isPre, isLate);
  }

  const pName = getCharacterName(playerId, false, 'en') || playerId || 'Aegis';
  const eName = getCharacterName(enemyId, false, 'en') || enemyId || 'Aegis';

  let honorific = 'you';
  if (playerId === 'android') honorific = 'Master';
  else if (playerId === 'devilhunter') honorific = 'Boss';
  else if (playerId === 'witch') honorific = 'Senpai';
  else if (playerId === 'priest') honorific = 'intruder';

  if (isPre) {
    let enemyIntro = `I am ${eName}. To press onward, I must test my blade against all who stand in my path.`;
    if (enemyId === 'void') {
      enemyIntro =
        '...(Cold, emotionless eyes devoid of will lock onto your souls.)';
    } else if (enemyId === 'succubus') {
      enemyIntro =
        'Hehe, I am Viola, Queen of Servitude. Wandering all the way here—do you wish to become my slave?';
    } else if (enemyId === 'warlock') {
      enemyIntro =
        "Hehehe... I am Balthazar, once called a Great Sage. Even the Demon Lord's power is merely my tool. Any who stand before me shall turn to dust.";
    } else if (enemyId === 'satan') {
      enemyIntro =
        'Fwahaha! I am Demon Lord Satan—the sole ruler who shall plunge the world into despair and the darkness of nothingness!';
    }

    const playerIntro = isLate
      ? `I am ${pName}. To vanquish Satan, I will push past you!`
      : `I am ${pName}. Very well—I accept your challenge.`;

    let enemySecond =
      'I have no intention of yielding. I will face you with everything I have!';
    if (enemyId === 'void') {
      enemySecond = '...';
    } else if (enemyId === 'succubus') {
      enemySecond =
        'Let me drown that pure soul of yours in the sweet ecstasy of despair!';
    } else if (enemyId === 'warlock') {
      enemySecond =
        'No excuses needed... Kneel before my dark sorcery and meet your end!';
    } else if (enemyId === 'satan') {
      enemySecond = 'My flames of despair shall incinerate you in an instant!';
    }

    const playerSecond = isLate
      ? "To reach the depths of the Demon Lord's Castle, I will defeat you!"
      : 'Then I shall hold nothing back either!';

    return [
      { speaker: 'enemy', text: enemyIntro },
      { speaker: 'player', text: playerIntro },
      { speaker: 'enemy', text: enemySecond },
      { speaker: 'player', text: playerSecond },
    ];
  }

  let enemyOut = `I, ${eName}, admit defeat. That was a splendid battle.`;
  if (enemyId === 'void') {
    enemyOut =
      '...(The black armor crumbles away and dissolves into the depths of the void...)';
  } else if (enemyId === 'succubus') {
    enemyOut = 'Kyaaaah! For me to lose...?! Lord Satan...!';
  } else if (enemyId === 'warlock') {
    enemyOut =
      'I-impossible...! For me to fall to mere whelps like you... Unthinkable...!';
  } else if (enemyId === 'satan') {
    enemyOut = 'G-Gwaaaah...! For me to perish...?! I, Demon Lord Satan...!';
  }

  const playerOut = isLate
    ? `You're already battered beyond your limits. Go any further and you will die. Stay here and tend to your wounds—${honorific === 'you' ? 'we' : `${honorific} and I`} will finish off Satan.`
    : `Victory belongs to ${pName}. Let us keep moving forward.`;

  return [
    { speaker: 'enemy', text: enemyOut },
    { speaker: 'player', text: playerOut },
  ];
}
