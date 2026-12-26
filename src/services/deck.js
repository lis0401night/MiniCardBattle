import { prepareBattle } from '../game/battle/index.js';
import { resolveDungeonDeck } from '../game/battleDungeon.js';
import { t } from '../i18n/index.js';
import { getLocalizedDefaultLeaderDeckName } from '../i18n/masterAccessors.js';
import { GameState, saveUserProfile } from '../state/gameState.js';
import { resolveValidIconId } from '../utils/constants/avatars.js';
import { hydratePlayerConfig } from '../utils/constants/battleDungeon.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import {
  BOSS_CHARACTER_IDS,
  CHARACTERS,
  UNLOCKABLE_CHARACTER_IDS,
  applySkinToConfig,
  getStoredPlayerSkinId,
} from '../utils/constants/characters.js';
import {
  DECKS_BACKUP_KEY,
  DECKS_KEY,
  DECK_SIZE,
  DEFAULT_DUNGEON_AI_LEVEL,
  DEFENSE_POINTS_KEY,
  DEFENSE_TOTAL_POINTS_KEY,
  DIFFICULTY,
  MAX_CARD_COPIES,
  MAX_DECK_SLOTS,
  SPECIAL_DECK_MAX_SIZE,
} from '../utils/constants/config.js';
import { ENEMY_DECKS } from '../utils/constants/enemy_decks.js';
import { TOURNAMENT_DECKS } from '../utils/constants/enemy_decks/event_tournament/index.js';
import { QUICK_CPU_CONFIGS } from '../utils/constants/enemy_decks/quick_cpu/index.js';
import { INITIAL_PLAYER_CARD } from '../utils/constants/initial_cards.js';
import { INITIAL_PLAYER_DECK } from '../utils/constants/initial_decks.js';
import {
  ownedPlaymats,
  setOwnedPlaymats,
} from '../utils/constants/playmats.js';
import { scheduleSaveSync } from '../utils/apiUtils.js';
import { asyncPost } from '../utils/fetch.js';
import {
  VALID_PREMIUM_CARDS,
  checkIsOnlineMode,
  getCardImgUrl,
  getOrCreateUUID,
  isSpecialCard,
  playSound,
  resolvePlayerName,
  safeParseArray,
  shuffleArray,
  switchScreen,
} from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';
import {
  closePlayerNameModal,
  showDefenseMenu,
  showOnlineLobby,
  startSimplePreBattleDialogue,
} from './uiMainCore.js';
import { showAlertModal, showConfirmModal } from './uiModals.js';

/** 防衛デッキ登録通信のタイムアウト時間 (ms) */
const DEFENSE_DECK_REGISTRATION_TIMEOUT_MS = 8000;

// ==========================================
// カードIDのマイグレーション（後方互換性維持用）
// ==========================================
export const CARD_ID_MIGRATION_MAP = {
  copy: 'eye',
  chameleon: 'instructor',
  mech: 'cop',
  zombie: 'fly',
  bigai: 'bigeye',
  wish: 'rampage',
  nectromancer: 'necromancer', // 互換性維持用の移行マッピング
  atronach: 'lightningatronach',
  valkyrie: 'rocktitan',
  hammer: 'catoblepas',
  ippondatara: 'tomoe',
  flagellant: 'curtain',
  crocodile: 'vulture',
  ritual: 'cultist',
};

/**
 * 旧カードIDを現行のカードIDへ移行する。
 * 文字列IDおよびカードオブジェクト（`{ id, isPremium, isShine }` 等）の双方に対応し、
 * 既存の個体属性を保持したまま `id` のみ新IDへ変換する。
 *
 * @param {string|object} id - カードID文字列またはカード設定オブジェクト
 * @returns {string|object} マイグレーション後のカードIDまたはカード設定オブジェクト
 */
export function migrateCardId(id) {
  if (typeof id === 'string') {
    return CARD_ID_MIGRATION_MAP[id] || id;
  }
  if (id && typeof id === 'object' && id.id) {
    return {
      ...id,
      id: CARD_ID_MIGRATION_MAP[id.id] || id.id,
    };
  }
  return id;
}

/**
 * デッキ固有のスキン設定から、現在のキャラクターに対応するスキン画像・表示名・台詞等を
 * playerConfig に包括的に適用します（プレイヤースキンの適用）。
 *
 * @returns {void}
 */
function applySkinToPlayerConfig() {
  if (GameState.playerConfig && GameState.playerConfig.id) {
    if (!GameState.playerSkins) GameState.playerSkins = {};
    const skinIdToUse =
      GameState.playerSkins[GameState.playerConfig.id] ||
      GameState.playerConfig.currentSkin ||
      getStoredPlayerSkinId(GameState.playerConfig.id) ||
      'default';
    GameState.playerSkins[GameState.playerConfig.id] = skinIdToUse;
    applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
  }
}

// ==========================================
// デッキ生成・編集・セーブ・ロードロジック
// ==========================================

/**
 * プレイヤーまたは対戦相手のデッキを生成・シャッフルする
 * オンライン対戦またはクイックマッチCPU対戦等の専用デッキ設定が存在する場合はそれを最優先で使用する。
 * @param {string} owner - 所有者区分（'blue', 'red', 'host', 'client'）
 * @param {Object} [config] - プレイヤーまたは敵の設定オブジェクト（deck プロパティを含む場合あり）
 * @param {number} sessionId - セッションシード値
 * @returns {Array<Object>} シャッフル済みのバトル用カードオブジェクト配列
 */
export function generateDeck(owner, config, sessionId) {
  let deck = [];

  // オンライン対人モード：事前に送受信された専用デッキ配列（config.deck）を使用する
  // ※ クイックマッチCPU戦（online_quick_cpu）は他CPUモードと同じ後続の共通パスで生成する
  if (
    checkIsOnlineMode(GameState.gameMode) &&
    config &&
    Array.isArray(config.deck) &&
    config.deck.length > 0
  ) {
    deck = config.deck.map((t, i) => {
      // カードオブジェクトまたはカードID文字列の双方に対応してマスタデータを安全に取得
      const cardObj =
        typeof t === 'string'
          ? CARD_MASTER.find((m) => m.id === t) || CARD_MASTER[0]
          : t.name && t.power !== undefined
            ? t
            : CARD_MASTER.find((m) => m.id === t.id) || t;
      const isMyDeck = owner === 'blue' || config === GameState.playerConfig;
      const isPremium = Boolean(
        (typeof t === 'object' && typeof t.isPremium === 'boolean'
          ? t.isPremium
          : cardObj.isPremium) ||
        (isMyDeck && (GameState.premiumCards || []).includes(cardObj.id))
      );
      const isShine = Boolean(
        (typeof t === 'object' && typeof t.isShine === 'boolean'
          ? t.isShine
          : cardObj.isShine) ||
        (isMyDeck && (GameState.shineCards || []).includes(cardObj.id))
      );
      const tempObj = { ...cardObj, isPremium: isPremium, isShine: isShine };
      const imgUrl = getCardImgUrl(tempObj);
      return {
        ...cardObj,
        baseId: cardObj.id,
        id: `${owner}_${sessionId}_${i}`,
        uid: `${owner}_init_${sessionId}_${i}`,
        owner: owner,
        imgUrl: imgUrl,
        power: cardObj.power,
        basePower: cardObj.power,
        currentPower: cardObj.power,
        isPremium: isPremium,
        isShine: isShine,
        skills: Array.isArray(cardObj.skills)
          ? cardObj.skills.map((s) => ({ ...s }))
          : [],
        choices: cardObj.choices
          ? cardObj.choices.map((c) => ({ ...c }))
          : undefined,
        choices2: cardObj.choices2
          ? cardObj.choices2.map((c) => ({ ...c }))
          : undefined,
      };
    });
    return shuffleArray(deck);
  }

  if (owner === 'blue') {
    deck = GameState.playerDeckSelection.map((t, i) => {
      const isPremium = (GameState.premiumCards || []).includes(t.id);
      const isShine = (GameState.shineCards || []).includes(t.id);
      const tempObj = { ...t, isPremium: isPremium, isShine: isShine };
      const imgUrl = getCardImgUrl(tempObj);
      return {
        ...t,
        baseId: t.id,
        id: `${owner}_${sessionId}_${i}`,
        uid: `${owner}_init_${sessionId}_${i}`,
        owner: owner,
        imgUrl: imgUrl,
        power: t.power,
        basePower: t.power,
        currentPower: t.power,
        isPremium: isPremium,
        isShine: isShine,
        skills: Array.isArray(t.skills) ? t.skills.map((s) => ({ ...s })) : [],
        choices: t.choices ? t.choices.map((c) => ({ ...c })) : undefined,
        choices2: t.choices2 ? t.choices2.map((c) => ({ ...c })) : undefined,
      };
    });
  } else {
    // 敵のデッキ生成
    let deckIds = [];
    if (GameState.gameMode === 'practice') {
      const enemyDeckData = GameState.decks[GameState.practiceEnemyDeckIndex];
      deckIds = enemyDeckData.cards.map((id) => ({
        id: id,
        isPremium: enemyDeckData.premiumCards
          ? enemyDeckData.premiumCards.includes(id)
          : false,
        isShine: enemyDeckData.shineCards
          ? enemyDeckData.shineCards.includes(id)
          : false,
      }));
    } else if (
      GameState.gameMode === 'battle_dungeon' &&
      config.dungeonDeck &&
      config.dungeonDeck.length > 0
    ) {
      deckIds = config.dungeonDeck;
    } else if (GameState.gameMode === 'battle_dungeon') {
      // 既に空デッキ(0枚)のセーブデータが書き込まれてしまっている場合の強力な救済・フェイルセーフ
      deckIds = resolveDungeonDeck(
        config.leaderCardId,
        config.fixedAiLevel || DEFAULT_DUNGEON_AI_LEVEL
      );
    } else {
      let recipeId = config.id;
      if (GameState.gameMode === 'event_satan_high') recipeId = 'satan_high';
      if (GameState.gameMode === 'event_android_high')
        recipeId = 'android_high';
      if (GameState.gameMode === 'event_dragon_high') recipeId = 'dragon_high';
      if (GameState.gameMode === 'event_knight_high') recipeId = 'knight_high';
      if (GameState.gameMode === 'event_cthulhu_high')
        recipeId = 'cthulhu_high';
      if (GameState.gameMode === 'event_elf_high') recipeId = 'elf_high';
      if (GameState.gameMode === 'event_cleric_high') recipeId = 'cleric_high';
      if (GameState.gameMode === 'event_devilhunter_high')
        recipeId = 'devilhunter_high'; // マリア高難易度
      if (GameState.gameMode === 'event_witch_high') recipeId = 'witch_high'; // クロエ高難易度
      if (GameState.gameMode === 'event_oni_high') recipeId = 'oni_high'; // カグラ高難易度
      if (GameState.gameMode === 'event_priest_high') recipeId = 'priest_high'; // ネフティ高難易度
      if (GameState.gameMode === 'event_automata_fortune')
        recipeId = 'automata_fortune'; // マキナ運命の邂逅
      if (GameState.gameMode === 'event_valkyria_fortune')
        recipeId = 'valkyria_fortune'; // アンジェ運命の邂逅
      if (GameState.gameMode === 'event_daughter_fortune')
        recipeId = 'daughter_fortune'; // ベルカ運命の邂逅
      if (GameState.gameMode === 'defense_attack') recipeId = 'player_defense'; // 追加

      let recipe;
      if (GameState.gameMode === 'tournament') {
        // トーナメント時は専用デッキ（event_tournament）から取得
        const charId = recipeId;
        const patterns = TOURNAMENT_DECKS[charId];
        if (patterns && patterns.length > 0) {
          // 現在の対戦相手（NPC）に紐づく固定の deckPatternIndex を参照
          const round = GameState.tournament?.round || 1;
          const currentParticipants =
            GameState.tournament?.bracketTree?.[round - 1] || [];
          let opponent = null;
          for (let i = 0; i < currentParticipants.length; i += 2) {
            const p1 = currentParticipants[i];
            const p2 = currentParticipants[i + 1];
            if (p1?.isPlayer) {
              opponent = p2;
              break;
            } else if (p2?.isPlayer) {
              opponent = p1;
              break;
            }
          }
          const patternIdx =
            typeof opponent?.deckPatternIndex === 'number'
              ? opponent.deckPatternIndex % patterns.length
              : 0;
          recipe = patterns[patternIdx] || patterns[0];
        } else {
          recipe = ENEMY_DECKS[charId] || ENEMY_DECKS.android;
        }
      } else if (GameState.gameMode === 'online_quick_cpu') {
        // クイックマッチCPU対戦：抽選されたスキン別設定のデッキ（config.deck）を優先し、
        // 未設定時のみ QUICK_CPU_CONFIGS から該当キャラの定義へフォールバックする
        if (Array.isArray(config?.deck) && config.deck.length > 0) {
          recipe = config.deck;
        } else {
          const quickCpuConfig =
            QUICK_CPU_CONFIGS[config?.id] ||
            Object.values(QUICK_CPU_CONFIGS).find(
              (c) => c.characterId === config?.id
            ) ||
            QUICK_CPU_CONFIGS.android;
          recipe = quickCpuConfig?.deck || QUICK_CPU_CONFIGS.android.deck;
        }
      } else {
        recipe = ENEMY_DECKS[recipeId] || ENEMY_DECKS.android;
      }

      if (Array.isArray(recipe)) {
        // パターンデッキの場合
        deckIds = recipe;
      } else if (recipe.easy && recipe.normal && recipe.hard) {
        // 対戦難易度（GameState.difficulty / storyDifficulty）に基づいてデッキを確定する
        const currentDiff =
          GameState.difficulty ||
          GameState.storyDifficulty ||
          DIFFICULTY.NORMAL;
        if (currentDiff === DIFFICULTY.EASY) {
          deckIds = recipe.easy;
        } else if (currentDiff === DIFFICULTY.HARD) {
          deckIds = recipe.hard;
        } else {
          deckIds = recipe.normal;
        }
      } else {
        deckIds = Array.isArray(ENEMY_DECKS.android)
          ? ENEMY_DECKS.android
          : ENEMY_DECKS.android.normal || [];
      }
    }

    deckIds.forEach((cardItem, i) => {
      let cardId = typeof cardItem === 'object' ? cardItem.id : cardItem;
      cardId = migrateCardId(cardId);
      let isPremium =
        typeof cardItem === 'object' ? cardItem.isPremium || false : false;
      let isShine =
        typeof cardItem === 'object' ? cardItem.isShine || false : false;

      const t = CARD_MASTER.find((m) => m.id === cardId) || CARD_MASTER[0];
      let p = t.power;

      const tempObj = { ...t, isPremium: isPremium, isShine: isShine };
      const imgUrl = getCardImgUrl(tempObj);
      deck.push({
        ...t,
        baseId: t.id,
        id: `${owner}_${sessionId}_${i}`,
        uid: `${owner}_init_${sessionId}_${i}`,
        owner: owner,
        imgUrl: imgUrl,
        power: p,
        basePower: t.power,
        currentPower: p,
        isPremium: isPremium,
        isShine: isShine,
        skills: Array.isArray(t.skills) ? t.skills.map((s) => ({ ...s })) : [],
        choices: t.choices ? t.choices.map((c) => ({ ...c })) : undefined,
        choices2: t.choices2 ? t.choices2.map((c) => ({ ...c })) : undefined,
      });
    });
  }
  return shuffleArray(deck);
}

/**
 * プレイヤーまたは対戦相手の特殊デッキ（0〜10枚）を生成する。
 * 特殊デッキは「特殊（special）」能力を持つカードのみで構成され、シャッフルは行わず定義順を維持する。
 * オンライン対戦時は config.specialDeck を使用してホスト・クライアント間で決定論的に同一インスタンスを生成する。
 *
 * @param {string} owner - 所有者区分（'blue', 'red', 'host', 'client'）
 * @param {Object} [config] - プレイヤーまたは敵の設定オブジェクト（specialDeck / dungeonSpecialDeck 等を含む場合あり）
 * @param {number} sessionId - セッションシード値
 * @returns {Array<Object>} バトル用の特殊デッキカードオブジェクト配列
 */
export function generateSpecialDeck(owner, config, sessionId) {
  let rawItems = [];
  const isMyDeck = owner === 'blue' || config === GameState.playerConfig;

  if (
    checkIsOnlineMode(GameState.gameMode) &&
    config &&
    Array.isArray(config.specialDeck)
  ) {
    rawItems = config.specialDeck;
  } else if (owner === 'blue') {
    rawItems = Array.isArray(GameState.playerSpecialDeckSelection)
      ? GameState.playerSpecialDeckSelection
      : [];
  } else if (GameState.gameMode === 'practice') {
    const enemyDeckData = GameState.decks?.[GameState.practiceEnemyDeckIndex];
    const spIds = Array.isArray(enemyDeckData?.specialCards)
      ? enemyDeckData.specialCards
      : [];
    rawItems = spIds.map((id) => ({
      id,
      isPremium: enemyDeckData?.premiumCards
        ? enemyDeckData.premiumCards.includes(id)
        : false,
      isShine: enemyDeckData?.shineCards
        ? enemyDeckData.shineCards.includes(id)
        : false,
    }));
  } else if (
    GameState.gameMode === 'battle_dungeon' &&
    Array.isArray(config?.dungeonSpecialDeck)
  ) {
    rawItems = config.dungeonSpecialDeck;
  } else if (
    GameState.gameMode === 'defense_attack' &&
    Array.isArray(ENEMY_DECKS['player_defense_special'])
  ) {
    rawItems = ENEMY_DECKS['player_defense_special'];
  } else if (Array.isArray(config?.specialDeck)) {
    rawItems = config.specialDeck;
  }

  const specialDeck = [];
  for (let i = 0; i < rawItems.length; i++) {
    if (specialDeck.length >= SPECIAL_DECK_MAX_SIZE) break;
    const rawItem = rawItems[i];
    if (!rawItem) continue;

    let cardId =
      typeof rawItem === 'string'
        ? rawItem
        : rawItem.baseId || rawItem.id || '';
    cardId = migrateCardId(cardId);
    const master = CARD_MASTER.find((m) => m.id === cardId);
    const cardObj =
      master ||
      (typeof rawItem === 'object' &&
      rawItem.name &&
      rawItem.power !== undefined
        ? rawItem
        : null);
    if (!cardObj || !isSpecialCard(cardObj)) continue;

    const isPremium = Boolean(
      (typeof rawItem === 'object' && typeof rawItem.isPremium === 'boolean'
        ? rawItem.isPremium
        : cardObj.isPremium) ||
      (isMyDeck && (GameState.premiumCards || []).includes(cardObj.id))
    );
    const isShine = Boolean(
      (typeof rawItem === 'object' && typeof rawItem.isShine === 'boolean'
        ? rawItem.isShine
        : cardObj.isShine) ||
      (isMyDeck && (GameState.shineCards || []).includes(cardObj.id))
    );
    const tempObj = { ...cardObj, isPremium, isShine };
    const imgUrl = getCardImgUrl(tempObj);

    specialDeck.push({
      ...cardObj,
      baseId: cardObj.id,
      id: `${owner}_sp_${sessionId}_${i}`,
      uid: `${owner}_sp_init_${sessionId}_${i}`,
      owner,
      imgUrl,
      power: cardObj.power,
      basePower: cardObj.power,
      currentPower: cardObj.power,
      isPremium,
      isShine,
      skills: Array.isArray(cardObj.skills)
        ? cardObj.skills.map((s) =>
            s && typeof s === 'object' ? JSON.parse(JSON.stringify(s)) : s
          )
        : [],
      choices: cardObj.choices
        ? cardObj.choices.map((c) => ({ ...c }))
        : undefined,
      choices2: cardObj.choices2
        ? cardObj.choices2.map((c) => ({ ...c }))
        : undefined,
    });
  }

  return sortCardsByMasterOrder(specialDeck);
}

/**
 * リーダー別のおすすめ初期デッキを生成 (20枚・同名5枚制限厳守)
 */
export function getInitialDeck() {
  const deck = [];
  INITIAL_PLAYER_DECK.forEach((id) => {
    const template = CARD_MASTER.find((m) => m.id === id);
    if (template) {
      deck.push({ ...template });
    }
  });
  return deck.slice(0, DECK_SIZE); // 20枚
}

/**
 * 全初期解放リーダーキャラクター分のデフォルトデッキ配列を生成します。
 * 新規開始時やデータ破損からの復旧時に使用されます。
 * @returns {Array<Object>} 生成されたデフォルトデッキ配列
 */
export function createDefaultLeaderDecks() {
  const leaderIds = Object.keys(CHARACTERS).filter(
    (id) =>
      id !== 'player' &&
      id !== 'unknown' &&
      id !== 'npc' &&
      !UNLOCKABLE_CHARACTER_IDS.includes(id) && // 解放制キャラ（マキナ・アンジェ・ベルカ等）は初期デッキから除外
      !BOSS_CHARACTER_IDS.includes(id)
  );

  const initialDecks = [];
  const defaultCardIds = getInitialDeck().map((c) => c.id);

  leaderIds.forEach((id, idx) => {
    const char = CHARACTERS[id];
    if (char && initialDecks.length < MAX_DECK_SLOTS) {
      initialDecks.push({
        id: `deck_${Date.now()}_${idx}`,
        name: getLocalizedDefaultLeaderDeckName(id),
        leaderId: id,
        playmatId: null,
        playerSkins: {},
        premiumCards: [],
        cards: [...defaultCardIds],
        specialCards: [],
      });
    }
  });
  return initialDecks;
}

/** 試練の宮殿専用デッキの固定ID */
export const DUNGEON_DECK_ID = 'dungeon_deck';
/** 試練の宮殿専用デッキの既定名称 */
export const DUNGEON_DECK_NAME = '試練の宮殿デッキ';
/** 防衛戦専用デッキの固定ID */
export const DEFENSE_DECK_ID = 'defense_deck';
/** 防衛戦専用デッキの既定名称 */
export const DEFENSE_DECK_NAME = '防衛デッキ';
/** トーナメント専用デッキの固定ID */
export const TOURNAMENT_DECK_ID = 'tournament_deck';
/** トーナメント専用デッキの既定名称 */
export const TOURNAMENT_DECK_NAME = 'トーナメントデッキ';

/**
 * 特殊モード専用デッキの識別用ID一覧。
 * 名称（name）はユーザーが自由に編集可能なため、誤上書き・汚染の判定には使用しません。
 * @type {ReadonlyArray<string>}
 */
export const SPECIAL_DECK_IDS = Object.freeze([
  DUNGEON_DECK_ID,
  DEFENSE_DECK_ID,
  TOURNAMENT_DECK_ID,
]);

/**
 * 対象デッキが特殊モード専用デッキ（試練の宮殿・防衛戦・夢幻の闘技祭）かをID基準で安全に判定します。
 *
 * @param {Object|null|undefined} deck - 判定対象のデッキオブジェクト
 * @returns {boolean} 特殊デッキであれば true
 */
export function isSpecialDeck(deck) {
  return Boolean(deck?.id && SPECIAL_DECK_IDS.includes(deck.id));
}

/**
 * 通常デッキ配列を安全にLocalStorageに保存し、バックアップ（DECKS_BACKUP_KEY）も更新します。
 * 書き込みはバックアップを先行して更新するため、途中で容量超過等の障害が発生しても復旧元データは常に有効な状態を保ちます。
 * 特殊デッキ（isSpecialDeck）が混入している場合は自動的に完全に除外（フィルタリング）し、
 * 特殊デッキのみで通常デッキが0個になってしまう場合は書き込みを完全に拒否して安全を守ります。
 *
 * @param {Array<Object>} decks - 保存対象の通常デッキ配列
 * @returns {boolean} 正常に保存された場合は true、保存が拒否または失敗した場合は false
 */
export function saveSafeNormalDecks(decks) {
  if (typeof localStorage === 'undefined') return false;
  if (!Array.isArray(decks)) return false;

  // 1. 特殊デッキ（dungeon_deck, defense_deck, tournament_deck等）を完全に除外
  const cleanDecks = decks.filter((d) => d && !isSpecialDeck(d));

  // 2. 特殊デッキしかなく通常デッキが0個になってしまう場合は、通常デッキ保存箱への書き込みを阻止
  if (cleanDecks.length === 0) {
    console.warn(
      '[saveSafeNormalDecks] 特殊デッキのみで構成された配列のため、通常デッキ保存箱（DECKS_KEY）への書き込みを完全に拒否しました。'
    );
    return false;
  }

  // 3. バックアップを先行更新し、続けて通常デッキ保存箱を更新（容量超過等の例外を捕捉）
  try {
    const serialized = JSON.stringify(cleanDecks);
    localStorage.setItem(DECKS_BACKUP_KEY, serialized);
    localStorage.setItem(DECKS_KEY, serialized);
    scheduleSaveSync();
    return true;
  } catch (e) {
    console.error('[saveSafeNormalDecks] 通常デッキの保存に失敗しました:', e);
    return false;
  }
}

/**
 * LocalStorageから通常デッキ配列（DECKS_KEY）を安全に読み込みます。
 * 特殊デッキの混入やデータ破損を自動検知し、特殊デッキの除外、
 * バックアップからの復旧または初期デッキセットの再生成によって自己修復を行います。
 * @returns {Array<Object>} 健全な通常デッキ配列
 */
export function getSafeNormalDecks() {
  if (typeof localStorage === 'undefined') return [];

  const decksSaved = localStorage.getItem(DECKS_KEY);
  let decks = [];
  if (decksSaved) {
    try {
      decks = JSON.parse(decksSaved);
    } catch {
      decks = [];
    }
  }

  if (!Array.isArray(decks)) {
    decks = [];
  }

  // 特殊デッキ（isSpecialDeck）の混入有無をチェック
  const hasSpecialDeck = decks.some((d) => isSpecialDeck(d));
  // 健全な通常デッキのみを抽出
  const cleanDecks = decks.filter((d) => d && !isSpecialDeck(d));

  // 健全な通常デッキが1つでも残っている場合、特殊デッキをパージして自動保存し返却
  if (cleanDecks.length > 0) {
    if (hasSpecialDeck) {
      console.warn(
        '[getSafeNormalDecks] 通常デッキ内に混入していた特殊デッキをパージしました。'
      );
      saveSafeNormalDecks(cleanDecks);
    } else {
      // 健全な通常デッキが存在する場合はバックアップを更新して安全を担保
      localStorage.setItem(DECKS_BACKUP_KEY, JSON.stringify(cleanDecks));
    }
    return cleanDecks;
  }

  // 健全な通常デッキが0個の場合（特殊デッキしかなかった、または空・破損）
  // 1. バックアップからの自動復旧を試みる
  const backupSaved = localStorage.getItem(DECKS_BACKUP_KEY);
  if (backupSaved) {
    try {
      const backupDecks = JSON.parse(backupSaved);
      if (Array.isArray(backupDecks)) {
        const cleanBackup = backupDecks.filter((d) => d && !isSpecialDeck(d));
        if (cleanBackup.length > 0) {
          console.warn(
            '[getSafeNormalDecks] 通常デッキの汚染または消失を検知したため、バックアップから復旧しました。'
          );
          saveSafeNormalDecks(cleanBackup);
          return cleanBackup;
        }
      }
    } catch (e) {
      console.error('バックアップデッキの復旧に失敗しました:', e);
    }
  }

  // 2. バックアップすらない場合、初期リーダーデッキセットを生成して健全に自己修復
  const defaultDecks = createDefaultLeaderDecks();
  if (defaultDecks && defaultDecks.length > 0) {
    console.warn(
      '[getSafeNormalDecks] 通常デッキを全リーダー初期デッキセットで自動修復しました。'
    );
    saveSafeNormalDecks(defaultDecks);
    return defaultDecks;
  }

  return [];
}

/**
 * 現行コード全体で一切参照されなくなった完全廃止済み LocalStorage キー一覧を
 * ホワイトリスト方式で生成します。
 *
 * 【保護対象（本一覧に絶対に含めないこと）】
 * - mini_card_battle_deck_defense / mini_card_battle_playmat_defense（防衛戦互換コードで使用中）
 * - mini_card_battle_deck_edit_grid_density（デッキ編集UI設定で使用中）
 * - mini_card_battle_player_skins / mini_card_battle_unlocked_skins（現行スキン設定で使用中）
 * - mini_card_battle_version（index.html のバージョン更新判定で使用中）
 *
 * @returns {Array<string>} 削除許可された完全廃止キー名配列
 */
export function getObsoleteLegacyStorageKeys() {
  const charIds = Object.keys(CHARACTERS || {});
  return [
    ...charIds.map((id) => `mini_card_battle_deck_${id}`),
    ...charIds.map((id) => `mini_card_battle_playmat_${id}`),
    'mini_card_battle_skins',
  ];
}

/**
 * 現行コードから完全に参照がなくなった旧バージョンの LocalStorage キーのみを
 * ホワイトリスト方式で安全に削除（掃除）します。
 * 過去のキャラ別デッキ（フレーバーテキスト等のマスタ情報丸ごと保存されていた旧形式）を除去し、
 * セーブデータの不要な肥大化を防ぎます。
 *
 * @param {Storage|null} [storage] - 対象ストレージ（省略時はブラウザの localStorage）
 * @returns {Array<string>} 実際に削除したキー名配列
 */
export function cleanupObsoleteLegacyStorageKeys(
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  const removedKeys = [];
  if (!storage) return removedKeys;

  const obsoleteKeys = getObsoleteLegacyStorageKeys();
  for (const key of obsoleteKeys) {
    try {
      if (storage.getItem(key) !== null) {
        storage.removeItem(key);
        removedKeys.push(key);
      }
    } catch (e) {
      console.warn(`[cleanupObsoleteLegacyStorageKeys] ${key} 削除失敗:`, e);
    }
  }
  return removedKeys;
}

/**
 * ローカルストレージおよび現在のGameState内のセーブデータを安全に新IDに移行します。
 */
export function migrateAllSaveData() {
  try {
    // 1. インベントリ (mini_card_battle_inventory)
    const invKey = 'mini_card_battle_inventory';
    const invSaved = localStorage.getItem(invKey);
    if (invSaved) {
      try {
        const inv = JSON.parse(invSaved);
        let changed = false;
        for (const oldId in CARD_ID_MIGRATION_MAP) {
          if (inv[oldId] !== undefined) {
            const newId = CARD_ID_MIGRATION_MAP[oldId];
            inv[newId] = (inv[newId] || 0) + inv[oldId];
            delete inv[oldId];
            changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(invKey, JSON.stringify(inv));
        }
      } catch (e) {
        console.error('Inventory migration error:', e);
      }
    }

    // 2. 通常デッキ (DECKS_KEY)
    const decksKey = DECKS_KEY;
    const decksSaved = localStorage.getItem(decksKey);
    if (decksSaved) {
      try {
        const decks = JSON.parse(decksSaved);
        let changed = false;
        if (Array.isArray(decks)) {
          decks.forEach((deck) => {
            if (deck.cards && Array.isArray(deck.cards)) {
              const originalCards = [...deck.cards];
              deck.cards = deck.cards.map((id) => migrateCardId(id));
              if (
                JSON.stringify(originalCards) !== JSON.stringify(deck.cards)
              ) {
                changed = true;
              }
            }
            if (deck.specialCards && Array.isArray(deck.specialCards)) {
              const originalSpecialCards = [...deck.specialCards];
              deck.specialCards = deck.specialCards.map((id) =>
                migrateCardId(id)
              );
              if (
                JSON.stringify(originalSpecialCards) !==
                JSON.stringify(deck.specialCards)
              ) {
                changed = true;
              }
            }
            if (deck.premiumCards && Array.isArray(deck.premiumCards)) {
              const originalPremium = [...deck.premiumCards];
              deck.premiumCards = Array.from(
                new Set(deck.premiumCards.map((id) => migrateCardId(id)))
              );
              if (
                JSON.stringify(originalPremium) !==
                JSON.stringify(deck.premiumCards)
              ) {
                changed = true;
              }
            }
            if (deck.shineCards && Array.isArray(deck.shineCards)) {
              const originalShine = [...deck.shineCards];
              deck.shineCards = Array.from(
                new Set(deck.shineCards.map((id) => migrateCardId(id)))
              );
              if (
                JSON.stringify(originalShine) !==
                JSON.stringify(deck.shineCards)
              ) {
                changed = true;
              }
            }
          });
        }
        if (changed) {
          localStorage.setItem(decksKey, JSON.stringify(decks));
        }
      } catch (e) {
        console.error('Decks migration error:', e);
      }
    }

    /**
     * 単一デッキオブジェクト保存キー内のカード配列・プレミアム配列・シャイン配列を移行する。
     *
     * @param {string} key - LocalStorage のキー名
     * @returns {void}
     */
    const migrateDeckObj = (key) => {
      const saved = localStorage.getItem(key);
      if (saved) {
        try {
          const deck = JSON.parse(saved);
          let changed = false;
          if (deck.cards && Array.isArray(deck.cards)) {
            const originalCards = [...deck.cards];
            deck.cards = deck.cards.map((id) => migrateCardId(id));
            if (JSON.stringify(originalCards) !== JSON.stringify(deck.cards))
              changed = true;
          }
          if (deck.specialCards && Array.isArray(deck.specialCards)) {
            const originalSpecialCards = [...deck.specialCards];
            deck.specialCards = deck.specialCards.map((id) =>
              migrateCardId(id)
            );
            if (
              JSON.stringify(originalSpecialCards) !==
              JSON.stringify(deck.specialCards)
            )
              changed = true;
          }
          if (deck.premiumCards && Array.isArray(deck.premiumCards)) {
            const originalPremium = [...deck.premiumCards];
            deck.premiumCards = Array.from(
              new Set(deck.premiumCards.map((id) => migrateCardId(id)))
            );
            if (
              JSON.stringify(originalPremium) !==
              JSON.stringify(deck.premiumCards)
            )
              changed = true;
          }
          if (deck.shineCards && Array.isArray(deck.shineCards)) {
            const originalShine = [...deck.shineCards];
            deck.shineCards = Array.from(
              new Set(deck.shineCards.map((id) => migrateCardId(id)))
            );
            if (
              JSON.stringify(originalShine) !== JSON.stringify(deck.shineCards)
            )
              changed = true;
          }
          if (changed) {
            localStorage.setItem(key, JSON.stringify(deck));
          }
        } catch (e) {
          console.error(`Deck obj migration error for ${key}:`, e);
        }
      }
    };

    // 3. 防衛、宮殿、トーナメント、ストーリーのデッキオブジェクト
    migrateDeckObj('mini_card_battle_defense_deck_obj');
    migrateDeckObj('mini_card_battle_dungeon_deck_obj');
    migrateDeckObj('mini_card_battle_tournament_deck_obj');
    migrateDeckObj('mini_card_battle_story_deck_obj');

    // 4. 古い防衛デッキの配列 (mini_card_battle_deck_defense)
    const oldDefKey = 'mini_card_battle_deck_defense';
    const oldDefSaved = localStorage.getItem(oldDefKey);
    if (oldDefSaved) {
      try {
        const cards = JSON.parse(oldDefSaved);
        if (Array.isArray(cards)) {
          const originalCards = [...cards];
          const migrated = cards.map((id) => migrateCardId(id));
          if (JSON.stringify(originalCards) !== JSON.stringify(migrated)) {
            localStorage.setItem(oldDefKey, JSON.stringify(migrated));
          }
        }
      } catch (e) {
        console.error('Old defense deck migration error:', e);
      }
    }

    // 5. 試練の宮殿中断データ (mini_card_battle_dungeon_save)
    const dSaveKey = 'mini_card_battle_dungeon_save';
    const dSaveSaved = localStorage.getItem(dSaveKey);
    if (dSaveSaved) {
      try {
        const dSave = JSON.parse(dSaveSaved);
        let changed = false;
        if (dSave.deck && Array.isArray(dSave.deck)) {
          const original = [...dSave.deck];
          dSave.deck = dSave.deck.map((id) => migrateCardId(id));
          if (JSON.stringify(original) !== JSON.stringify(dSave.deck))
            changed = true;
        }
        if (dSave.specialDeck && Array.isArray(dSave.specialDeck)) {
          const original = [...dSave.specialDeck];
          dSave.specialDeck = dSave.specialDeck.map((id) => migrateCardId(id));
          if (JSON.stringify(original) !== JSON.stringify(dSave.specialDeck))
            changed = true;
        }
        if (dSave.cards && Array.isArray(dSave.cards)) {
          const original = [...dSave.cards];
          dSave.cards = dSave.cards.map((id) => migrateCardId(id));
          if (JSON.stringify(original) !== JSON.stringify(dSave.cards))
            changed = true;
        }
        if (dSave.dungeonCards && Array.isArray(dSave.dungeonCards)) {
          const original = [...dSave.dungeonCards];
          dSave.dungeonCards = dSave.dungeonCards.map((id) =>
            migrateCardId(id)
          );
          if (JSON.stringify(original) !== JSON.stringify(dSave.dungeonCards))
            changed = true;
        }
        if (changed) {
          localStorage.setItem(dSaveKey, JSON.stringify(dSave));
        }
      } catch (e) {
        console.error('Dungeon save migration error:', e);
      }
    }

    /**
     * LocalStorage に保存されたカードID文字列配列を移行・重複排除する。
     *
     * @param {string} key - LocalStorage のキー名
     * @returns {void}
     */
    const migratePlainArray = (key) => {
      const saved = localStorage.getItem(key);
      if (saved) {
        try {
          const arr = JSON.parse(saved);
          if (Array.isArray(arr)) {
            const original = [...arr];
            const migrated = Array.from(
              new Set(arr.map((id) => migrateCardId(id)))
            );
            if (JSON.stringify(original) !== JSON.stringify(migrated)) {
              localStorage.setItem(key, JSON.stringify(migrated));
            }
          }
        } catch (e) {
          console.error(`Plain array migration error for ${key}:`, e);
        }
      }
    };

    // 6. プレミアム・シャイン設定および解放状況
    migratePlainArray('mini_card_battle_premium_cards');
    migratePlainArray('mini_card_battle_unlocked_premium');
    migratePlainArray('mini_card_battle_unlocked_premium_cards');
    migratePlainArray('mini_card_battle_shine_cards');
    migratePlainArray('mini_card_battle_unlocked_shine_cards');

    // 7. 現在の GameState にインメモリデータがあればそれらも移行
    if (GameState) {
      if (GameState.dungeonCards && Array.isArray(GameState.dungeonCards)) {
        GameState.dungeonCards = GameState.dungeonCards.map((id) =>
          migrateCardId(id)
        );
      }

      if (GameState.premiumCards && Array.isArray(GameState.premiumCards)) {
        GameState.premiumCards = Array.from(
          new Set(GameState.premiumCards.map((id) => migrateCardId(id)))
        );
      }
      if (
        GameState.unlockedPremiumCards &&
        Array.isArray(GameState.unlockedPremiumCards)
      ) {
        GameState.unlockedPremiumCards = Array.from(
          new Set(GameState.unlockedPremiumCards.map((id) => migrateCardId(id)))
        );
      }
      if (GameState.shineCards && Array.isArray(GameState.shineCards)) {
        GameState.shineCards = Array.from(
          new Set(GameState.shineCards.map((id) => migrateCardId(id)))
        );
      }
      if (
        GameState.unlockedShineCards &&
        Array.isArray(GameState.unlockedShineCards)
      ) {
        GameState.unlockedShineCards = Array.from(
          new Set(GameState.unlockedShineCards.map((id) => migrateCardId(id)))
        );
      }
    }
    // 8. 現行コードで一切参照されていない完全廃止済み旧キー（旧キャラ別デッキ等）を自動掃除
    cleanupObsoleteLegacyStorageKeys();
  } catch (e) {
    console.error('General migration error:', e);
  }
}

window.loadDeck = loadDeck;

/**
 * 保存データとモード固有のスナップショットからデッキ設定を読み込み、GameStateへ反映する。
 * ダンジョンとトーナメントでは専用スナップショットを優先し、通常モードでは通常デッキのみを復元する。
 *
 * @returns {void}
 */
export function loadDeck() {
  // 自動マイグレーションを実行
  migrateAllSaveData();
  // 1. ダンジョン特殊処理（ダンジョン進行中の保存デッキ構成を正確に維持・復元）
  if (GameState.gameMode === 'battle_dungeon') {
    if (
      Array.isArray(GameState.playerDeckSelection) &&
      GameState.playerDeckSelection.length > 0
    ) {
      GameState.isDungeonSnapshotLoaded = true;
    } else {
      // 一時デッキキャッシュ (mini_card_battle_dungeon_deck_obj) または進行セーブ (mini_card_battle_dungeon_save) から復元
      const dungeonSaved = localStorage.getItem(
        'mini_card_battle_dungeon_deck_obj'
      );
      const dungeonProgressSaved = localStorage.getItem(
        'mini_card_battle_dungeon_save'
      );

      let savedCards = null;
      let savedSpecialCards = null;
      if (dungeonSaved) {
        try {
          const deckObj = JSON.parse(dungeonSaved);
          if (Array.isArray(deckObj?.cards) && deckObj.cards.length > 0) {
            savedCards = deckObj.cards;
          }
          if (Array.isArray(deckObj?.specialCards)) {
            savedSpecialCards = deckObj.specialCards;
          }
        } catch {
          // ignore
        }
      }

      if (!savedCards && dungeonProgressSaved) {
        try {
          const progObj = JSON.parse(dungeonProgressSaved);
          if (Array.isArray(progObj?.deck) && progObj.deck.length > 0) {
            savedCards = progObj.deck;
          }
          if (!savedSpecialCards && Array.isArray(progObj?.specialDeck)) {
            savedSpecialCards = progObj.specialDeck;
          }
        } catch {
          // ignore
        }
      }

      if (savedCards && savedCards.length > 0) {
        GameState.playerDeckSelection = savedCards
          .map((id) => {
            const template = CARD_MASTER.find((c) => c.id === id);
            return template ? { ...template } : null;
          })
          .filter(Boolean);
        GameState.playerSpecialDeckSelection = Array.isArray(savedSpecialCards)
          ? savedSpecialCards
              .map((id) => {
                const template = CARD_MASTER.find((c) => c.id === id);
                return template && isSpecialCard(template)
                  ? { ...template }
                  : null;
              })
              .filter(Boolean)
              .slice(0, SPECIAL_DECK_MAX_SIZE)
          : [];
        GameState.isDungeonSnapshotLoaded = true;
      } else if (
        GameState.dungeonCards &&
        GameState.dungeonCards.length >= DECK_SIZE
      ) {
        GameState.playerDeckSelection = GameState.dungeonCards
          .slice(0, DECK_SIZE)
          .map((id) => {
            const template = CARD_MASTER.find((c) => c.id === id);
            return template ? { ...template } : null;
          })
          .filter(Boolean);
        GameState.playerSpecialDeckSelection = [];
        GameState.isDungeonSnapshotLoaded = true;
      }
    }
  } else {
    GameState.isDungeonSnapshotLoaded = false;
  }

  // 2. 全体（アカウント）設定のベース読み込み
  // 全体スキンは廃止され、デッキ固有のスキン設定のみを使用します
  GameState.playerSkins = {};

  // インベントリ
  const invKey = `mini_card_battle_inventory`;
  const invSaved = localStorage.getItem(invKey);
  if (invSaved) {
    try {
      GameState.playerInventory = JSON.parse(invSaved);
    } catch {
      GameState.playerInventory = {};
    }
  } else {
    GameState.playerInventory = {};
  }

  // 初期デッキのカードは必ず最低限持っているように補填する（アップデート時の後方互換用）
  const initialCounts = {};
  INITIAL_PLAYER_CARD.forEach((id) => {
    initialCounts[id] = (initialCounts[id] || 0) + 1;
  });
  for (const id in initialCounts) {
    GameState.playerInventory[id] = Math.max(
      GameState.playerInventory[id] || 0,
      initialCounts[id]
    );
  }

  // プレミアムカード設定の読み込み（全体デフォルト）
  const premiumKey = `mini_card_battle_premium_cards`;
  const premiumSaved = localStorage.getItem(premiumKey);
  if (premiumSaved) {
    try {
      GameState.premiumCards = JSON.parse(premiumSaved).filter((id) =>
        VALID_PREMIUM_CARDS.includes(id)
      );
    } catch {
      GameState.premiumCards = [];
    }
  } else {
    GameState.premiumCards = [];
  }

  // 解放済みプレミアムカードの読み込み
  const unlockedPremiumKey = `mini_card_battle_unlocked_premium`;
  const unlockedPremiumSaved = localStorage.getItem(unlockedPremiumKey);
  if (unlockedPremiumSaved) {
    try {
      GameState.unlockedPremiumCards = JSON.parse(unlockedPremiumSaved).filter(
        (id) => VALID_PREMIUM_CARDS.includes(id)
      );
    } catch {
      GameState.unlockedPremiumCards = [];
    }
  } else {
    GameState.unlockedPremiumCards = [];
  }

  // シャインカード設定の読み込み（全体デフォルト）
  const shineKey = `mini_card_battle_shine_cards`;
  const shineSaved = localStorage.getItem(shineKey);
  if (shineSaved) {
    try {
      const parsedShine = JSON.parse(shineSaved);
      GameState.shineCards = Array.isArray(parsedShine) ? parsedShine : [];
    } catch {
      GameState.shineCards = [];
    }
  } else {
    GameState.shineCards = [];
  }

  // 解放済みシャインカードの読み込み
  const unlockedShineKey = `mini_card_battle_unlocked_shine_cards`;
  const legacyUnlockedShineKey = `mini_card_battle_unlocked_shine`;
  const unlockedShineSaved =
    localStorage.getItem(unlockedShineKey) ||
    localStorage.getItem(legacyUnlockedShineKey);
  if (unlockedShineSaved) {
    try {
      const parsedUnlockedShine = JSON.parse(unlockedShineSaved);
      GameState.unlockedShineCards = Array.isArray(parsedUnlockedShine)
        ? parsedUnlockedShine
        : [];
    } catch {
      GameState.unlockedShineCards = [];
    }
  } else {
    GameState.unlockedShineCards = [];
  }

  // 所持シャインチケットの読み込み
  const shineTicketsKey = `mini_card_battle_shine_tickets`;
  const shineTicketsSaved = localStorage.getItem(shineTicketsKey);
  GameState.shineTickets =
    shineTicketsSaved !== null
      ? Math.max(0, parseInt(shineTicketsSaved, 10) || 0)
      : 0;

  // 所持プレイマットの読み込み
  const playmatsKey = `mini_card_battle_owned_playmats`;
  const playmatsSaved = localStorage.getItem(playmatsKey);
  let parsedPlaymats = [];
  if (playmatsSaved) {
    try {
      parsedPlaymats = JSON.parse(playmatsSaved);
      if (!Array.isArray(parsedPlaymats)) parsedPlaymats = [];
    } catch {
      parsedPlaymats = [];
    }
  }

  // 【運命の邂逅・達成報酬プレイマットの自己修復】
  // マキナ/アンジェ/ベルカのLv4報酬を受取済みの場合、プレイマット所持リストに自動補填・復元
  let playmatsRecovered = false;
  const checkAndRecoverFortunePlaymat = (charId) => {
    try {
      const key = `mini_card_battle_fortune_claimed_levels_${charId}`;
      const legacyKey = 'mini_card_battle_fortune_claimed_levels';
      let claimed = safeParseArray(key);
      if (claimed.length === 0 && charId === 'automata') {
        claimed = safeParseArray(legacyKey);
      }
      if (claimed.includes(4)) {
        if (!parsedPlaymats.includes(charId)) {
          parsedPlaymats.push(charId);
          playmatsRecovered = true;
        }
      }
    } catch {
      // ignore
    }
  };
  checkAndRecoverFortunePlaymat('automata');
  checkAndRecoverFortunePlaymat('valkyria');
  checkAndRecoverFortunePlaymat('daughter');

  if (playmatsRecovered) {
    localStorage.setItem(playmatsKey, JSON.stringify(parsedPlaymats));
  }
  setOwnedPlaymats(parsedPlaymats);
  GameState.ownedPlaymats = parsedPlaymats;

  // 3. デッキのロードと固有設定の適用

  if (GameState.gameMode === 'battle_dungeon') {
    GameState.currentDeckIndex = 0; // ダンジョン時は必ず0番目を使用する
    const dungeonSaved = localStorage.getItem(
      'mini_card_battle_dungeon_deck_obj'
    );
    if (dungeonSaved) {
      try {
        const deckObj = JSON.parse(dungeonSaved);
        // 保存された leaderId が存在しない場合のみフォールバックする（初期値アイギスによる上書き破壊を防止）
        if (deckObj && !deckObj.leaderId) {
          deckObj.leaderId = GameState.playerConfig?.id || 'android';
        }
        if (deckObj) {
          deckObj.id = DUNGEON_DECK_ID;
          deckObj.name = deckObj.name || DUNGEON_DECK_NAME;
        }
        GameState.decks = [deckObj];
      } catch {
        GameState.decks = [];
      }
    } else {
      // マイグレーション：既存の試練の宮殿中断データからの引き継ぎ
      const oldSaveStr = localStorage.getItem('mini_card_battle_dungeon_save');
      if (oldSaveStr) {
        try {
          const data = JSON.parse(oldSaveStr);
          const deckCardsStr =
            data.deck || (data.cards ? data.cards.slice(0, 20) : []);
          GameState.decks = [
            {
              id: DUNGEON_DECK_ID,
              name: DUNGEON_DECK_NAME,
              leaderId:
                data.charId ||
                data.playerConfig?.id ||
                data.leaderId ||
                GameState.playerConfig?.id ||
                'android',
              playmatId: null,
              playerSkins: {},
              premiumCards: [...GameState.premiumCards],
              cards: deckCardsStr,
            },
          ];
        } catch {
          GameState.decks = [];
        }
      } else {
        GameState.decks = [];
      }
    }
  } else if (GameState.gameMode === 'tournament') {
    // トーナメントモードでも GameState.decks には常に通常デッキを安全に読み込む。
    // スナップショットデッキは playerDeckSelection にのみ適用し、
    // デッキ一覧画面に表示されないようにする。
    GameState.decks = getSafeNormalDecks();
    if (
      GameState.currentDeckIndex >= GameState.decks.length ||
      GameState.currentDeckIndex < 0
    ) {
      GameState.currentDeckIndex = 0;
    }

    // トーナメント進行中はスナップショットデッキをplayerDeckSelectionに反映する
    const tournamentSaved = localStorage.getItem(
      'mini_card_battle_tournament_deck_obj'
    );
    if (GameState.tournament && tournamentSaved) {
      try {
        const snapDeck = JSON.parse(tournamentSaved);
        GameState.playerDeckSelection = (snapDeck.cards || [])
          .map((id) => {
            const template = CARD_MASTER.find((c) => c.id === id);
            return template ? { ...template } : null;
          })
          .filter(Boolean);
        GameState.playerSpecialDeckSelection = Array.isArray(
          snapDeck.specialCards
        )
          ? snapDeck.specialCards
              .map((id) => {
                const template = CARD_MASTER.find((c) => c.id === id);
                return template && isSpecialCard(template)
                  ? { ...template }
                  : null;
              })
              .filter(Boolean)
              .slice(0, SPECIAL_DECK_MAX_SIZE)
          : [];
        if (Array.isArray(snapDeck.premiumCards)) {
          GameState.premiumCards = [...snapDeck.premiumCards];
        }
      } catch {
        // スナップショット読み込みエラー時は通常デッキのselectionを使用
      }
    }
  } else {
    // 通常のデッキ（最大20個）: 汚染を検知して自動復旧・自己修復可能な安全関数を使用
    GameState.decks = getSafeNormalDecks();

    if (
      GameState.currentDeckIndex >= GameState.decks.length ||
      GameState.currentDeckIndex < 0
    ) {
      GameState.currentDeckIndex = 0;
    }
  }

  if (!GameState.decks || GameState.decks.length === 0) {
    if (
      GameState.gameMode === 'battle_dungeon' ||
      GameState.gameMode === 'tournament'
    ) {
      const fallbackLeader =
        GameState.playerConfig?.id || GameState.pendingCharId || 'android';
      createNewDeck(fallbackLeader);
      if (GameState.gameMode === 'battle_dungeon') {
        GameState.decks[0].name = DUNGEON_DECK_NAME;
        GameState.decks[0].id = DUNGEON_DECK_ID;
      }
      if (GameState.gameMode === 'tournament') {
        GameState.decks[0].name = TOURNAMENT_DECK_NAME;
        GameState.decks[0].id = TOURNAMENT_DECK_ID;
      }
    } else {
      // 新規プレイヤー向けまたは修復用：全キャラクター（リーダー）分の初期デッキを生成
      GameState.decks = createDefaultLeaderDecks();
      GameState.currentDeckIndex = 0;
      saveSafeNormalDecks(GameState.decks);
    }
  }

  if (GameState.decks.length > 0) {
    let activeDeck = GameState.decks[GameState.currentDeckIndex];

    const templateChar = CHARACTERS[activeDeck.leaderId] || CHARACTERS.android;
    if (!GameState.playerConfig || GameState.appState !== 'select_player') {
      // トーナメント進行中はstartTournamentMatchで設定済みのplayerConfig（名前・スキン設定）を保持する
      // ストーリーモードはinitStoryMode/resumeStoryProgressで設定済みのplayerConfig（選択したリーダー）を保持する
      // 試練の宮殿（ダンジョン）進行中はhydratePlayerConfig等で設定済みのplayerConfig（選択リーダー/モブリーダー）を保持する
      if (
        (GameState.gameMode === 'tournament' &&
          GameState.tournament &&
          GameState.playerConfig) ||
        (GameState.gameMode === 'story' && GameState.playerConfig) ||
        (GameState.gameMode === 'battle_dungeon' && GameState.playerConfig)
      ) {
        // playerConfigは維持し、上書きしない
      } else if (GameState.gameMode === 'battle_dungeon') {
        // ダンジョンモードで万一playerConfigが存在しない場合、hydratePlayerConfigでモブ/キャラ問わず安全に復元
        GameState.playerConfig = hydratePlayerConfig(
          activeDeck.leaderId,
          undefined,
          GameState.playerSkins
        );
      } else {
        GameState.playerConfig = { ...templateChar };
      }
    }
    GameState.selectedPlaymatId = activeDeck.playmatId || null;

    // 【新規】デッキ固有のスキン・プレミアムをロード
    if (!activeDeck.playerSkins) activeDeck.playerSkins = {};
    GameState.playerSkins = {
      ...GameState.playerSkins,
      ...activeDeck.playerSkins,
    };

    // トーナメントモードでは学園スキンを強制設定（デッキスナップショットのスキン情報で上書きされるのを防ぐ）
    if (
      GameState.gameMode === 'tournament' &&
      GameState.tournament &&
      GameState.playerConfig
    ) {
      if (!GameState.playerSkins) GameState.playerSkins = {};
      GameState.playerSkins[GameState.playerConfig.id] = 'school';
      if (!GameState.enemySkins) GameState.enemySkins = {};
      if (GameState.enemyConfig) {
        GameState.enemySkins[GameState.enemyConfig.id] = 'school';
      }
    }

    // プレイヤースキンの適用
    applySkinToPlayerConfig();

    // トーナメント進行中かつスナップショットが存在する場合は通常デッキのpremiumCardsで上書きしない
    const isTournamentSnapshotLoaded =
      GameState.gameMode === 'tournament' &&
      GameState.tournament &&
      localStorage.getItem('mini_card_battle_tournament_deck_obj');

    if (!isTournamentSnapshotLoaded) {
      if (activeDeck.premiumCards) {
        GameState.premiumCards = [...activeDeck.premiumCards];
      } else {
        activeDeck.premiumCards = [...GameState.premiumCards];
      }
      if (activeDeck.shineCards) {
        GameState.shineCards = [...activeDeck.shineCards];
      } else {
        activeDeck.shineCards = Array.isArray(GameState.shineCards)
          ? [...GameState.shineCards]
          : [];
      }
    }

    // トーナメント進行中またはダンジョンモード進行中（ダンジョンスナップショットロード済み）の場合は上書きしない
    const isDeckSnapshotProtected =
      (GameState.gameMode === 'tournament' &&
        GameState.tournament &&
        GameState.playerDeckSelection &&
        GameState.playerDeckSelection.length > 0) ||
      (GameState.gameMode === 'battle_dungeon' &&
        GameState.isDungeonSnapshotLoaded &&
        GameState.playerDeckSelection &&
        GameState.playerDeckSelection.length > 0);

    if (!isDeckSnapshotProtected) {
      GameState.playerDeckSelection = activeDeck.cards.map((item) => {
        const id = typeof item === 'string' ? item : item.id || '';
        const t = CARD_MASTER.find((m) => m.id === id);
        return t ? { ...t } : typeof item === 'string' ? { id: item } : item;
      });
      GameState.playerSpecialDeckSelection = Array.isArray(
        activeDeck.specialCards
      )
        ? activeDeck.specialCards
            .map((item) => {
              const id = typeof item === 'string' ? item : item?.id || '';
              const t = CARD_MASTER.find((m) => m.id === id);
              return t && isSpecialCard(t) ? { ...t } : null;
            })
            .filter(Boolean)
            .slice(0, SPECIAL_DECK_MAX_SIZE)
        : [];
    }
  } else {
    GameState.playerDeckSelection = getInitialDeck();
    GameState.playerSpecialDeckSelection = [];
  }
}

/**
 * 指定したリーダーの初期構成で新規デッキを作成する。
 * ダンジョンモード以外では、作成後に通常デッキ保存領域へ安全に保存する。
 *
 * @param {string} leaderId - 新規デッキに設定するリーダーID
 * @returns {number|false} 作成したデッキのインデックス。作成できない場合は false。
 */
export function createNewDeck(leaderId) {
  if (!GameState.decks) GameState.decks = [];
  if (GameState.decks.length >= MAX_DECK_SLOTS) return false;

  // 新規作成時のデフォルトプレミアム設定は常にグローバルの設定（LocalStorage）から取得する
  const globalPremiumSrc = localStorage.getItem(
    'mini_card_battle_premium_cards'
  );
  let globalPremiumCards = [];
  if (globalPremiumSrc) {
    try {
      globalPremiumCards = JSON.parse(globalPremiumSrc).filter((id) =>
        VALID_PREMIUM_CARDS.includes(id)
      );
    } catch (e) {
      console.error(
        'Failed to parse global premium cards in createNewDeck:',
        e
      );
      globalPremiumCards = [];
    }
  }

  // 新規作成時のデフォルトシャイン設定もグローバル設定から取得
  const globalShineSrc = localStorage.getItem('mini_card_battle_shine_cards');
  let globalShineCards = [];
  if (globalShineSrc) {
    try {
      const parsedShine = JSON.parse(globalShineSrc);
      globalShineCards = Array.isArray(parsedShine) ? parsedShine : [];
    } catch (e) {
      console.error('Failed to parse global shine cards in createNewDeck:', e);
      globalShineCards = [];
    }
  }

  const newDeck = {
    id: `deck_${Date.now()}_${GameState.decks.length}`,
    name: t('screens:deckList.defaultDeckName', {
      num: GameState.decks.length + 1,
    }),
    leaderId: leaderId || 'knight',
    playmatId: null,
    playerSkins: {},
    premiumCards: globalPremiumCards,
    shineCards: globalShineCards,
    cards: getInitialDeck().map((c) => c.id),
    specialCards: [],
  };
  GameState.decks.push(newDeck);
  if (GameState.gameMode !== 'battle_dungeon') {
    saveSafeNormalDecks(GameState.decks);
  }
  return GameState.decks.length - 1; // 生成したデッキのインデックスを返す
}

/**
 * カード配列（カードオブジェクトまたはカードIDの配列）を CARD_MASTER の定義順（ID順）にソートします。
 */
export function sortCardsByMasterOrder(cards) {
  if (!Array.isArray(cards)) return [];
  const cardOrderMap = new Map();
  (CARD_MASTER || []).forEach((c, i) => cardOrderMap.set(c.id, i));

  return [...cards].sort((a, b) => {
    const idA = typeof a === 'string' ? a : a.baseId || a.id;
    const idB = typeof b === 'string' ? b : b.baseId || b.id;
    const idxA = cardOrderMap.get(idA) ?? Number.MAX_SAFE_INTEGER;
    const idxB = cardOrderMap.get(idB) ?? Number.MAX_SAFE_INTEGER;
    return idxA - idxB;
  });
}

export function saveCurrentEditDeck() {
  if (GameState.decks && GameState.decks.length > GameState.currentDeckIndex) {
    const activeDeck = GameState.decks[GameState.currentDeckIndex];

    // 選択デッキのカードを定義順（ID順）に整列
    if (Array.isArray(GameState.playerDeckSelection)) {
      GameState.playerDeckSelection = sortCardsByMasterOrder(
        GameState.playerDeckSelection
      );
    }
    if (Array.isArray(GameState.playerSpecialDeckSelection)) {
      GameState.playerSpecialDeckSelection = sortCardsByMasterOrder(
        GameState.playerSpecialDeckSelection.filter((c) => isSpecialCard(c))
      ).slice(0, SPECIAL_DECK_MAX_SIZE);
    } else {
      GameState.playerSpecialDeckSelection = [];
    }

    // トーナメントモードでは学園スキンが強制設定されているため、
    // 通常デッキのスキン情報を上書きしない（他モードへの汚染を防止）
    if (GameState.gameMode === 'tournament') {
      const snapshotDeck = {
        ...activeDeck,
        premiumCards: Array.isArray(GameState.premiumCards)
          ? [...GameState.premiumCards]
          : activeDeck.premiumCards
            ? [...activeDeck.premiumCards]
            : [],
        shineCards: Array.isArray(GameState.shineCards)
          ? [...GameState.shineCards]
          : activeDeck.shineCards
            ? [...activeDeck.shineCards]
            : [],
        cards: GameState.playerDeckSelection.map((c) =>
          typeof c === 'string' ? c : c.baseId || c.id
        ),
        specialCards: GameState.playerSpecialDeckSelection.map((c) =>
          typeof c === 'string' ? c : c.baseId || c.id
        ),
      };
      localStorage.setItem(
        'mini_card_battle_tournament_deck_obj',
        JSON.stringify(snapshotDeck)
      );
      return;
    }

    activeDeck.playmatId = GameState.selectedPlaymatId;
    activeDeck.playerSkins = { ...GameState.playerSkins };

    activeDeck.premiumCards = [...GameState.premiumCards];
    activeDeck.shineCards = Array.isArray(GameState.shineCards)
      ? [...GameState.shineCards]
      : [];
    activeDeck.cards = GameState.playerDeckSelection.map((c) =>
      typeof c === 'string' ? c : c.baseId || c.id
    );
    activeDeck.specialCards = GameState.playerSpecialDeckSelection.map((c) =>
      typeof c === 'string' ? c : c.baseId || c.id
    );

    if (GameState.gameMode === 'defense_register') {
      // 防衛用ストレージへの保存（防衛履歴表示や次回登録用）
      localStorage.setItem(
        'mini_card_battle_defense_deck_obj',
        JSON.stringify(activeDeck)
      );
      // 旧来の他モジュールからの参照のため配列版も残す
      localStorage.setItem(
        'mini_card_battle_deck_defense',
        JSON.stringify(activeDeck.cards)
      );
      // 選択した通常デッキのスロットにも編集内容を安全に反映・永続化する
      saveSafeNormalDecks(GameState.decks);
    } else if (
      GameState.gameMode === 'battle_dungeon' ||
      activeDeck?.id === DUNGEON_DECK_ID
    ) {
      if (activeDeck) {
        const activeLeaderId =
          GameState.playerConfig?.id || activeDeck.leaderId;
        activeDeck.leaderId = activeLeaderId;
        activeDeck.id = DUNGEON_DECK_ID;
        activeDeck.name = activeDeck.name || DUNGEON_DECK_NAME;

        // ダンジョン用デッキの playerSkins をクリーンアップ
        if (
          CHARACTERS[activeLeaderId] &&
          GameState.playerSkins?.[activeLeaderId]
        ) {
          activeDeck.playerSkins = {
            [activeLeaderId]: GameState.playerSkins[activeLeaderId],
          };
        } else {
          activeDeck.playerSkins = {};
        }
      }
      // 試練の宮殿用の一時デッキは通常デッキ配列への誤上書きを避けて専用キーへ保存する
      localStorage.setItem(
        'mini_card_battle_dungeon_deck_obj',
        JSON.stringify(activeDeck)
      );

      // ダンジョン進行セーブデータ (mini_card_battle_dungeon_save) にも編集後のデッキ構成を即座に同期・保存
      if (typeof window.saveDungeonProgress === 'function') {
        window.saveDungeonProgress();
      }
    } else {
      // 【絶対厳守ガード】通常デッキ保存箱への書き込み安全性チェック
      // 先行分岐で tournament / battle_dungeon / defense_register は処理済みのため、
      // 万一通常モード中に特殊デッキオブジェクトが混入している場合をID基準で検査・防御する
      if (isSpecialDeck(activeDeck)) {
        console.warn(
          '特殊モードのデッキが検出されたため、通常デッキ保存箱（DECKS_KEY）への上書きを阻止しました:',
          activeDeck
        );
        return;
      }

      saveSafeNormalDecks(GameState.decks);
    }
  }

  // プレイヤースキンの適用（セーブ後の同期ズレ防止）
  applySkinToPlayerConfig();
}

export function saveDeck() {
  if (GameState.gameMode === 'online_deck_edit') {
    const settings = {
      leaderId: GameState.playerConfig?.id || 'android',
      stage: GameState.selectedStageId || 'plain',
    };
    localStorage.setItem(
      'mini_card_battle_online_last_settings',
      JSON.stringify(settings)
    );
  }

  // 試練・防衛戦含め、デッキ自体の保存は `saveCurrentEditDeck` の分岐に一任する
  saveCurrentEditDeck();

  const invKey = `mini_card_battle_inventory`;
  localStorage.setItem(invKey, JSON.stringify(GameState.playerInventory));

  // プレミアムカード解放状態もセーブ
  localStorage.setItem(
    'mini_card_battle_unlocked_premium',
    JSON.stringify(GameState.unlockedPremiumCards)
  );

  // 所持プレイマットもセーブ
  localStorage.setItem(
    'mini_card_battle_owned_playmats',
    JSON.stringify(ownedPlaymats)
  );
}

export function startBattleFlow() {
  loadDeck();
  renderDeckEdit();
  switchScreen('screen-deck-edit');
}

export let renderDeckEditHook = null;
export function setRenderDeckEditHook(h) {
  renderDeckEditHook = h;
}
export function renderDeckEdit() {
  if (renderDeckEditHook) return renderDeckEditHook();
  executeRenderDeckEdit();
}
export function executeRenderDeckEdit() {
  // DeckEditorScreen.jsx handles the rendering natively.
}

export function addCardToDeck(template) {
  if (!template) return;
  const isSpecial = isSpecialCard(template);
  const targetSelection = isSpecial
    ? (GameState.playerSpecialDeckSelection = Array.isArray(
        GameState.playerSpecialDeckSelection
      )
        ? GameState.playerSpecialDeckSelection
        : [])
    : GameState.playerDeckSelection;

  if (isSpecial && targetSelection.length >= SPECIAL_DECK_MAX_SIZE) return;

  const inDeckCount = targetSelection.filter(
    (c) => c.id === template.id
  ).length;
  const ownedCount = GameState.playerInventory[template.id] || 0;
  if (inDeckCount >= ownedCount || inDeckCount >= MAX_CARD_COPIES) return;

  targetSelection.push({ ...template });
  playSound(SOUNDS.seClick);
  renderDeckEdit();
}

export function removeCardFromDeck(cardId) {
  const index = GameState.playerDeckSelection.findIndex((c) => c.id === cardId);
  if (index !== -1) {
    GameState.playerDeckSelection.splice(index, 1);
    playSound(SOUNDS.seClick);
    renderDeckEdit();
    return;
  }
  const spList = GameState.playerSpecialDeckSelection;
  if (Array.isArray(spList)) {
    const spIndex = spList.findIndex((c) => c.id === cardId);
    if (spIndex !== -1) {
      spList.splice(spIndex, 1);
      playSound(SOUNDS.seClick);
      renderDeckEdit();
    }
  }
}

export function clearDeck() {
  playSound(SOUNDS.seClick);
  showConfirmModal(t('modes:services.deck.clearConfirm'), () => {
    GameState.playerDeckSelection = [];
    GameState.playerSpecialDeckSelection = [];
    renderDeckEdit();
  });
}

export function resetDeck() {
  playSound(SOUNDS.seClick);
  showConfirmModal(t('modes:services.deck.resetConfirm'), () => {
    GameState.playerDeckSelection = getInitialDeck();
    GameState.playerSpecialDeckSelection = [];
    renderDeckEdit();
  });
}

export function finishDeckEdit() {
  if (GameState.playerDeckSelection.length !== DECK_SIZE) {
    playSound(SOUNDS.seClick);
    showAlertModal(t('modes:services.deck.invalidSize', { size: DECK_SIZE }));
    return;
  }
  if (
    Array.isArray(GameState.playerSpecialDeckSelection) &&
    GameState.playerSpecialDeckSelection.length > SPECIAL_DECK_MAX_SIZE
  ) {
    playSound(SOUNDS.seClick);
    showAlertModal(
      t('screens:deckEditor.specialDeckSizeAlert', {
        max: SPECIAL_DECK_MAX_SIZE,
      })
    );
    return;
  }
  playSound(SOUNDS.seClick);
  saveDeck(); // ここでまとめて保存

  if (GameState.gameMode === 'defense_register') {
    submitDefenseDeck();
  } else if (GameState.gameMode === 'online_deck_edit') {
    GameState.appState = 'online';
    if (window.reloadOnlineLobbyConfig) window.reloadOnlineLobbyConfig();
    showOnlineLobby();
  } else if (GameState.gameMode === 'defense_attack') {
    // 防衛戦（攻撃側）：戦闘前会話（敵味方掛け合い）を経てバトルへ遷移
    startSimplePreBattleDialogue();
  } else {
    GameState.appState = 'battle';
    prepareBattle();
  }
}

/**
 * 現在選択中のデッキを防衛デッキとしてサーバーに登録します。
 *
 * @param {string|null} [providedName=null] 指定されたプレイヤー名（省略時は保存済み名またはデフォルト名を使用）
 * @returns {Promise<void>}
 */
export async function submitDefenseDeck(providedName = null) {
  const playerName = resolvePlayerName(providedName);

  playSound(SOUNDS.seClick);
  saveUserProfile({ name: playerName });

  const sortedSelection = sortCardsByMasterOrder(
    GameState.playerDeckSelection || []
  );
  const sortedSpecialSelection = sortCardsByMasterOrder(
    (GameState.playerSpecialDeckSelection || []).filter((c) => isSpecialCard(c))
  ).slice(0, SPECIAL_DECK_MAX_SIZE);

  const uuid = getOrCreateUUID();
  const payload = {
    uuid,
    name: playerName,
    icon: resolveValidIconId(GameState.userProfile?.icon),
    character: GameState.playerConfig.id,
    stage: GameState.selectedStageId || 'plain',
    deck: sortedSelection.map((c) => {
      const cardId = typeof c === 'string' ? c : c.id;
      return {
        id: cardId,
        isPremium: Boolean(
          GameState.premiumCards && GameState.premiumCards.includes(cardId)
        ),
        isShine: Boolean(
          GameState.shineCards && GameState.shineCards.includes(cardId)
        ),
      };
    }),
    special_deck: sortedSpecialSelection.map((c) => {
      const cardId = typeof c === 'string' ? c : c.id;
      return {
        id: cardId,
        isPremium: Boolean(
          GameState.premiumCards && GameState.premiumCards.includes(cardId)
        ),
        isShine: Boolean(
          GameState.shineCards && GameState.shineCards.includes(cardId)
        ),
      };
    }),
    playmat: GameState.selectedPlaymatId,
    skin: GameState.playerSkins
      ? GameState.playerSkins[GameState.playerConfig.id]
      : null,
    // トークン画像等の正しい表示のため、デッキ固有のスキン設定全体も送信
    skins: GameState.playerSkins || {},
    points: parseInt(localStorage.getItem(DEFENSE_POINTS_KEY), 10) || 0,
    total_points:
      parseInt(localStorage.getItem(DEFENSE_TOTAL_POINTS_KEY), 10) || 0,
  };

  console.log('Registering defense deck:', payload);

  // UIを閉じる
  closePlayerNameModal();

  try {
    const result = await asyncPost('register_deck.php', payload, {
      timeout: DEFENSE_DECK_REGISTRATION_TIMEOUT_MS,
    });

    if (result && result.success) {
      showAlertModal(t('modes:services.deck.defenseRegistered'), () => {
        showDefenseMenu();
      });
    } else {
      throw new Error(result?.error || 'Unknown error');
    }
  } catch (err) {
    console.error('Registration error:', err);
    showAlertModal(
      t('modes:services.deck.defenseRegisterFailed', { message: err.message })
    );
  }
}
