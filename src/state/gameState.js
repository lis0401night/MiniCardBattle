import { isDefaultPlayerName } from '../i18n/masterAccessors.js';
import { CHARACTERS } from '../utils/constants/characters.js';
import {
  DECK_SIZE,
  PROFILE_NAME_KEY,
  PROFILE_ICON_KEY,
  FAVORITE_CARD_KEY,
  UNLOCKED_SKINS_KEY,
  UNLOCKED_ICONS_KEY,
  DEFAULT_PLAYER_NAME,
  DEFAULT_PLAYER_ICON,
  DEFAULT_SOUND_VOLUME,
  AI_LEVEL,
  DIFFICULTY,
} from '../utils/constants/config.js';
import { safeParseArray } from '../utils/gameUtils.js';
import { resolveValidIconId } from '../utils/constants/avatars.js';
import { BATTLE_PHASE } from '../game/battle/phases/phaseTypes.js';

const loadUserProfile = () => {
  try {
    const name = localStorage.getItem(PROFILE_NAME_KEY) || DEFAULT_PLAYER_NAME;
    const rawIcon = localStorage.getItem(PROFILE_ICON_KEY);
    const icon = resolveValidIconId(rawIcon);
    // 不正なアイコンIDがLocalStorageに保存されていた場合、修正値で上書きする
    if (rawIcon !== null && rawIcon !== icon) {
      console.warn(
        `不正なアイコンID "${rawIcon}" を検出しました。"${icon}" に修正します。`
      );
      try {
        localStorage.setItem(PROFILE_ICON_KEY, icon);
      } catch (storageError) {
        console.error('Failed to normalize profile icon:', storageError);
      }
    }
    let favoriteCard = null;
    try {
      const rawFav = localStorage.getItem(FAVORITE_CARD_KEY);
      favoriteCard = rawFav ? JSON.parse(rawFav) : null;
    } catch (e) {
      console.error('Failed to parse favorite card:', e);
    }
    return { name, icon, favoriteCard };
  } catch (e) {
    console.error('Failed to load user profile:', e);
  }
  return {
    name: DEFAULT_PLAYER_NAME,
    icon: DEFAULT_PLAYER_ICON,
    favoriteCard: null,
  };
};

export const GameState = {
  userProfile: loadUserProfile(),
  // マスタ定数 CHARACTERS の破壊的汚染を防ぐためコピーオブジェクトで初期化する
  playerConfig: { ...CHARACTERS.android },
  enemyConfig: { ...CHARACTERS.dragon },
  isInitializing: false,
  playerSkins: {},
  unlockedSkins: safeParseArray(UNLOCKED_SKINS_KEY),
  unlockedIcons: safeParseArray(UNLOCKED_ICONS_KEY),
  decks: [], // 【追加】最大10個の別個デッキ
  currentDeckIndex: 0, // 【追加】現在操作中のデッキインデックス
  playerDeckSelection: [], // （旧）バトルや編集時の作業用として残す
  playerSpecialDeckSelection: [], // 特殊デッキ（0〜10枚）のバトル・編集用作業配列
  enemySpecialDeckSelection: [], // 相手の特殊デッキ作業配列
  playerInventory: {},
  playerHP: 0,
  enemyHP: 0,
  playerMaxHP: 0,
  enemyMaxHP: 0,
  playerSP: 0,
  enemySP: 0,
  playerHand: [],
  enemyHand: [],
  playerDeck: [],
  enemyDeck: [],
  playerSpecialDeck: [],
  enemySpecialDeck: [],
  playerDiscard: [],
  enemyDiscard: [],
  // バトル開始時の初期デッキ枚数（デッキアイコン表示等で使用）
  initialPlayerDeckCount: DECK_SIZE,
  initialEnemyDeckCount: DECK_SIZE,
  initialPlayerSpecialDeckCount: 0,
  initialEnemySpecialDeckCount: 0,
  playerBoard: [null, null, null],
  enemyBoard: [null, null, null],
  playerSealedLanes: [0, 0, 0],
  enemySealedLanes: [0, 0, 0],
  appState: 'title',
  gameMode: 'story',
  // オンライン通信対戦時のサブ種別 ('room' | 'quick' | null)
  onlineSubMode: null,
  aiLevel: AI_LEVEL.EASY,
  difficulty: DIFFICULTY.EASY,
  storyDifficulty: DIFFICULTY.EASY,
  isProcessing: false,
  isAIThinking: false, // AIの思考・スキル選択ディレイ中のみtrue（「思考中・・・」UI表示用）
  isWaitingOpponentChoice: false, // オンライン対戦で相手の選択（waitRemoteChoice）待機中のみtrue（「思考中・・・」UI表示用）
  selectedCardIndex: null,
  fortuneHandicaps: (() => {
    try {
      const saved = localStorage.getItem('mini_card_battle_fortune_handicaps');
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed !== null &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  })(),
  isBattleEnded: false,
  firstPlayer: 'blue',
  turnCount: 0,
  battlePhase: BATTLE_PHASE.INIT,
  turnSubPhase: null, // ターン内サブフェイズの追跡（STATUS_COUNTDOWN, COMBAT, DRAW等）
  actionQueue: [],
  pendingChoices: [], // 選択待機キュー（オンプレイ選択など）
  combatStep: 0,
  aiDecision: null,
  selectedBoardLaneIndex: null,
  selectedBoardSide: null,
  // ディスカード処理中の一時状態
  isDiscardingMode: false,
  discardMaxCount: 0,
  discardSelectedIndices: [],
  isDiscardingExact: false,
  // 「配置（Place）」処理中の一時状態（対戦終了時に cleanupBattleState で解放）
  isPlacementMode: false,
  placementCount: 0,
  placementToken: null,
  placementSelectedLanes: [],
  placementValidLanes: null,
  isPlacementCancelable: false,
  // ターン開始時の「移動（move）」能力で移動元の自陣レーンを青枠ハイライトするための一時状態
  moveSourceLane: null,
  // スキル対象選択中の一時状態
  isEnemyTargetMode: false,
  isAlliedTargetMode: false,
  isInvokeSelectMode: false,
  isEvolveSelectMode: false,
  targetMaxCount: 0,
  targetSelectedLanes: [],
  targetValidLanes: null,
  isTargetCancelable: false,
  isEnemyTargetAllowEmpty: false,
  enemyTargetSkillId: null,
  targetSelectResolve: null,
  battleCount: 1,
  storyQueue: [],
  dialogueQueue: [],
  currentDialogueIndex: 0,
  pendingCharId: null,
  lastBattleResult: null,
  battleStartPlayerDeckObjects: null,
  battleStartEnemyDeckObjects: null,
  battleStartPlayerSpecialDeckObjects: null,
  battleStartEnemySpecialDeckObjects: null,
  longPressTimer: null,
  selectedStageId: null,
  extraTurnCount: 0,
  attackSkipCount: 0,
  // アンジェのリーダースキル「戦乙女の加護」の残存ターン数（陣営全体・対戦中のみ有効）
  valkyriaGuardBlue: 0,
  valkyriaGuardRed: 0,
  bgmVolume: DEFAULT_SOUND_VOLUME,
  seVolume: DEFAULT_SOUND_VOLUME,
  isBgmMuted: false,
  isSeMuted: false,
  gameVolume: DEFAULT_SOUND_VOLUME,
  premiumCards: [],
  unlockedPremiumCards: [],
  // シャインカード設定（明度に合わせて光る特殊オーバーレイが有効なカードID配列）
  shineCards: [],
  // 解放済みシャインカード（シャインチケットを消費してシャイン化したカードID配列）
  unlockedShineCards: [],
  // 所持シャインチケット数（カードをシャイン化するためのアイテム）
  shineTickets: 0,
  selectedPlaymatId: null,
  dungeonWinStreak: 0,
  dungeonCards: [],
  dungeonOpponents: [],
  dungeonState: 'none',
  dungeonMaxWinStreak:
    parseInt(localStorage.getItem('mini_card_battle_dungeon_max_streak')) || 0,
  // デバッグ・チュートリアル用：バトル開始時の状態プリセット（適用後に自動クリア）
  battlePreset: null,
  missionProgress: {
    damage_5_single: false,
    sacrifice_count: 0,
    power_10: false,
  },
  // 対戦用画像のデコード済み参照キャッシュ（GC破棄防止用・対戦終了時に完全解放）
  battleImageCache: null,
};

// Global fallback for browser debugging
if (typeof window !== 'undefined') {
  window.GameState = GameState;
}

/**
 * プロフィール情報を保存・同期する
 * @param {Object} profile - プロフィール情報 { name, icon }
 */
export function saveUserProfile(profile) {
  if (!profile) return;

  const currentProfile = GameState.userProfile || loadUserProfile();

  let favToSave = currentProfile.favoriteCard || null;
  if (profile.favoriteCard !== undefined) {
    favToSave = profile.favoriteCard;
  }

  const merged = {
    name:
      typeof profile.name === 'string' && profile.name.trim()
        ? profile.name.trim()
        : currentProfile.name || DEFAULT_PLAYER_NAME,
    icon: resolveValidIconId(
      typeof profile.icon === 'string' && profile.icon
        ? profile.icon
        : currentProfile.icon
    ),
    favoriteCard: favToSave,
  };
  GameState.userProfile = merged;
  try {
    localStorage.setItem(PROFILE_NAME_KEY, merged.name);
    localStorage.setItem(PROFILE_ICON_KEY, merged.icon);
    if (merged.favoriteCard !== null && merged.favoriteCard !== undefined) {
      localStorage.setItem(
        FAVORITE_CARD_KEY,
        JSON.stringify(merged.favoriteCard)
      );
    } else {
      localStorage.removeItem(FAVORITE_CARD_KEY);
    }
  } catch (e) {
    console.error('Failed to save user profile:', e);
  }
}

/**
 * プロフィールがデフォルト（未設定）状態かどうかを判定する。
 * 名前とアイコンが共にデフォルト値の場合のみ true を返す。
 *
 * @returns {boolean} デフォルト状態の場合 true
 */
export function isProfileDefault() {
  const profile = GameState.userProfile;
  return (
    isDefaultPlayerName(profile.name) &&
    (!profile.icon || profile.icon === DEFAULT_PLAYER_ICON)
  );
}
