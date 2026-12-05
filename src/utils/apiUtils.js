import { GameState } from '../state/gameState.js';
import { resolveValidIconId } from './constants/avatars.js';
import {
  CHALLENGE_POINTS_KEY,
  CHALLENGE_TOTAL_POINTS_KEY,
  COMMON_POINTS_KEY,
  COMMON_TOTAL_POINTS_KEY,
  DEFENSE_POINTS_KEY,
  DEFENSE_TOTAL_POINTS_KEY,
  DEFENSE_WINS_KEY,
  DUNGEON_MAX_STREAK_KEY,
  EXCHANGE_LINEUPS_BY_MODE,
  FORTUNE_POINTS_KEY,
  FORTUNE_TOTAL_POINTS_KEY,
  HIGH_DIFFICULTY_CLEARED_KEY,
  HIGH_DIFFICULTY_POINTS_KEY,
  HIGH_DIFFICULTY_TOTAL_POINTS_KEY,
  INVENTORY_KEY,
  LAST_HEARTBEAT_KEY,
  OWNED_PLAYMATS_KEY,
  POINT_CONVERSION_MODES,
  PROFILE_ICON_KEY,
  SHINE_TICKETS_KEY,
  TOURNAMENT_POINTS_KEY,
  TOURNAMENT_TOTAL_POINTS_KEY,
  UNLOCKED_ICONS_KEY,
  UNLOCKED_PREMIUM_KEY,
  UNLOCKED_SHINE_CARDS_KEY,
  UNLOCKED_SKINS_KEY,
} from './constants/config.js';
import {
  calculateHandicapPointsFromMap,
  loadFortuneClearedData,
} from './constants/fortuneRewards.js';
import {
  collectLocalSaveSnapshot,
  computeSnapshotSignature,
  getOrCreateDeviceToken,
  handleDeviceTransferred,
} from '../services/dataTransfer.js';
import { asyncGet, asyncPost, DEFAULT_API_TIMEOUT_MS } from './fetch.js';
import {
  getOrCreateUUID,
  loadHighDifficultyClearedData,
  resolvePlayerName,
  safeParseArray,
  safeParseObject,
} from './gameUtils.js';

/** デッキ一覧取得のタイムアウト時間 (ms): 参加プレイヤー増加やデータ量肥大化に耐える余裕値 */
const FETCH_DECKS_TIMEOUT_MS = 10000;

/** ハートビート送信のタイムアウト時間 (ms): 全デッキ・所持カード・インベントリを確実に送信するための余裕値 */
const HEARTBEAT_TIMEOUT_MS = 10000;

/** 自動スナップショット同期のデバウンス待機時間 (ms) */
const SAVE_SYNC_DEBOUNCE_MS = 3000;

/** 自動スナップショット同期の最短送信間隔 (ms) */
const SAVE_SYNC_MIN_INTERVAL_MS = 5000;

/** 一時的な通信失敗時の自動リトライ最大回数 */
const SAVE_SYNC_MAX_RETRIES = 3;

/** 一時失敗時の初回リトライ待機時間 (ms): 指数バックオフ（10秒 -> 20秒 -> 40秒） */
const SAVE_SYNC_RETRY_BASE_DELAY_MS = 10000;

/** 再試行しても解消しない・またはデータ保護のため自動リトライを停止すべきエラーコード集合 */
const NON_RETRYABLE_SAVE_SYNC_ERROR_CODES = new Set([
  'TRANSFERRED',
  'AUTH_FAILED',
  'CORRUPTED_SAVE',
  'INVALID_UUID',
  'INVALID_SAVE_DATA',
  'FORBIDDEN',
]);

/** Fetch keepalive 送信時の安全上限バイト数（ブラウザ64KB制約に対する余裕値） */
const KEEPALIVE_MAX_BYTES = 60000;

/** 前回サーバーへ正常同期したセーブスナップショット署名（差分なし重複送信の抑止用） */
let lastSyncedSnapshotSignature = '';

/** 自動同期デバウンスタイマーID */
let saveSyncDebounceTimer = null;

/** 一時失敗後のバックオフ再試行タイマーID */
let saveSyncRetryTimer = null;

/** 前回の自動同期送信開始タイムスタンプ (ms) */
let lastSaveSyncTimestamp = 0;

/** 進行中のハートビート送信フラグ（並列重複送信防止） */
let isHeartbeatInFlight = false;

/** 進行中のスナップショット送信件数（ハートビート・keepalive 並行送信中も未完了状態を正確に維持） */
let inFlightSaveSyncCount = 0;

/** 送信中に発火した未処理の通常同期要求を保持するフラグ */
let hasPendingSaveSync = false;

/** 一時的な通信障害等により未同期のまま残っている再送待ちフラグ */
let hasFailedSaveSync = false;

/** 進行中の全送信完了後にバックオフ再試行を予約すべきかどうかの保留フラグ */
let needsSaveSyncRetrySchedule = false;

/** 一時失敗時の連続自動リトライ回数 */
let saveSyncRetryCount = 0;

/** スナップショットを伴う送信開始ごとに採番する単調増加リビジョン番号 */
let saveSyncDispatchSeq = 0;

/** サーバーへの保存成功が確認された最大のリビジョン番号 */
let lastSyncedDispatchSeq = 0;

/** 一時失敗として記録された最新のリビジョン番号（古い送信の成功で誤解除しないために使用） */
let latestFailedDispatchSeq = 0;

/** setupAutoSaveSyncListeners() の登録セッション採番カウンタ */
let listenerSessionSeq = 0;

/** 現在有効な setupAutoSaveSyncListeners() のセッションID（未登録・解除済みの場合は null） */
let activeListenerSessionId = null;

/**
 * 予約中の一時失敗バックオフ再試行タイマーを解除します。
 *
 * @returns {void}
 */
function clearSaveSyncRetryTimer() {
  if (saveSyncRetryTimer !== null) {
    clearTimeout(saveSyncRetryTimer);
    saveSyncRetryTimer = null;
  }
}

/**
 * 一時失敗状態と再試行タイマーをすべて初期化します。
 *
 * @returns {void}
 */
function clearSaveSyncFailureState() {
  hasFailedSaveSync = false;
  latestFailedDispatchSeq = 0;
  needsSaveSyncRetrySchedule = false;
  saveSyncRetryCount = 0;
  clearSaveSyncRetryTimer();
}

/**
 * 指定リビジョンのスナップショット送信成功を反映します。
 * より新しいリビジョンの成功署名や失敗状態を古い送信の遅延成功で巻き戻し・解除しません。
 *
 * @param {number} dispatchSeq - 送信開始時に採番されたリビジョン番号
 * @param {string} signature - 送信したスナップショットの署名
 * @param {boolean} [updateSignature=true] - サーバー側で保存が行われ署名を更新すべきか
 * @returns {void}
 */
function markSaveSnapshotSynced(
  dispatchSeq,
  signature,
  updateSignature = true
) {
  if (updateSignature && dispatchSeq >= lastSyncedDispatchSeq) {
    lastSyncedDispatchSeq = dispatchSeq;
    lastSyncedSnapshotSignature = signature;
  }
  if (dispatchSeq >= latestFailedDispatchSeq) {
    clearSaveSyncFailureState();
  }
}

/**
 * 指定リビジョンのスナップショット送信失敗を記録します。
 * 既に後続リビジョンが成功済みであれば古い失敗で再試行を再燃させません。
 *
 * @param {number} dispatchSeq - 送信開始時に採番されたリビジョン番号
 * @param {boolean} shouldScheduleRetry - 全送信完了後にバックオフ再試行を予約するか
 * @returns {void}
 */
function markSaveSnapshotFailed(dispatchSeq, shouldScheduleRetry) {
  if (dispatchSeq <= lastSyncedDispatchSeq) {
    return;
  }
  hasFailedSaveSync = true;
  if (dispatchSeq > latestFailedDispatchSeq) {
    latestFailedDispatchSeq = dispatchSeq;
  }
  if (shouldScheduleRetry) {
    needsSaveSyncRetrySchedule = true;
  }
}

/**
 * スナップショットを伴う進行中リクエストの完了後処理（保留同期・バックオフ再試行の予約）を実行します。
 * リスナー登録スコープが解除済みの場合は、アンマウント後の旧スコープから新規タイマーを予約しません。
 *
 * @param {number|null} startedListenerSessionId - 送信開始時点のリスナーセッションID
 * @returns {void}
 */
function finalizeInFlightSaveSync(startedListenerSessionId) {
  inFlightSaveSyncCount = Math.max(0, inFlightSaveSyncCount - 1);
  if (inFlightSaveSyncCount !== 0) {
    return;
  }

  const isListenerScopeStillValid =
    startedListenerSessionId === null ||
    activeListenerSessionId === startedListenerSessionId;
  if (!isListenerScopeStillValid) {
    hasPendingSaveSync = false;
    needsSaveSyncRetrySchedule = false;
    return;
  }

  if (hasPendingSaveSync) {
    hasPendingSaveSync = false;
    needsSaveSyncRetrySchedule = false;
    scheduleSaveSync({ immediate: false, keepalive: false });
  } else if (needsSaveSyncRetrySchedule && hasFailedSaveSync) {
    needsSaveSyncRetrySchedule = false;
    scheduleSaveSyncRetry();
  }
}

/**
 * 一時的な通信失敗後に、回数制限付きの指数バックオフで未同期データの再送を予約します。
 * 既に再試行タイマーが予約済み、または上限回数到達済みの場合は新規予約を行いません。
 *
 * @returns {void}
 */
function scheduleSaveSyncRetry() {
  if (
    !hasFailedSaveSync ||
    saveSyncRetryTimer !== null ||
    saveSyncRetryCount >= SAVE_SYNC_MAX_RETRIES
  ) {
    return;
  }
  const delay = SAVE_SYNC_RETRY_BASE_DELAY_MS * 2 ** saveSyncRetryCount;
  saveSyncRetryCount++;
  saveSyncRetryTimer = setTimeout(() => {
    saveSyncRetryTimer = null;
    if (!hasFailedSaveSync) return;
    if (inFlightSaveSyncCount > 0) {
      hasPendingSaveSync = true;
      return;
    }
    syncSaveSnapshotToServer({ force: false, keepalive: false });
  }, delay);
}

/**
 * 送信ペイロードの UTF-8 バイト長が Fetch keepalive の安全上限未満かを判定します。
 * ブラウザ仕様上 64KB を超える keepalive リクエストは失敗するため、上限未満時のみ有効化します。
 *
 * @param {Object} payload - 送信予定の JSON ペイロード
 * @returns {boolean} keepalive を安全に使用できる場合は true
 */
function canUseKeepalivePayload(payload) {
  try {
    const serialized = JSON.stringify(payload);
    const bytes =
      typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(serialized).length
        : serialized.length;
    return bytes < KEEPALIVE_MAX_BYTES;
  } catch {
    return false;
  }
}

/** 防衛戦結果送信のタイムアウト時間 (ms): 対戦結果およびデッキ構成を確実に送信するための余裕値 */
const DEFENSE_RECORD_TIMEOUT_MS = 8000;

/**
 * プレイヤーのポイント情報をサーバーへ同期・送信します。
 * 各種交換所（挑戦、防衛、夢幻など）の共通API同期処理を共通化。
 *
 * @param {string} endpoint - APIエンドポイントファイル名（例: 'update_challenge_points.php'）
 * @param {number} points - 現在の所持ポイント
 * @param {number} totalPoints - 累計獲得ポイント
 * @param {Object} [extraBody={}] - 追加の送信データオブジェクト
 * @returns {Promise<boolean>} 送信成功したかどうか
 */
export async function savePointsToServer(
  endpoint,
  points,
  totalPoints,
  extraBody = {}
) {
  try {
    const uuid = getOrCreateUUID?.();
    if (!uuid) return false;

    const playerName = resolvePlayerName();

    const result = await asyncPost(
      endpoint,
      {
        uuid: uuid,
        name: playerName,
        points: points,
        total_points: totalPoints,
        ...extraBody,
      },
      {
        timeout: DEFAULT_API_TIMEOUT_MS,
        keepalive: true,
      }
    );

    if (!result || !result.success) {
      console.error(
        `サーバーへのポイント同期（${endpoint}）をサーバーが拒否または失敗しました:`,
        result?.error || 'Unknown error'
      );
      return false;
    }
    console.log(`サーバーへのポイント同期（${endpoint}）に成功しました。`);
    // ポイント変更後の最新セーブスナップショットもデバウンス付きでサーバーへ自動同期する
    scheduleSaveSync();
    return true;
  } catch (err) {
    console.error(
      `サーバーへのポイント同期（${endpoint}）で通信エラーが発生しました:`,
      err
    );
    return false;
  }
}

/**
 * プレイヤーのクイックマッチレートをサーバーへ同期・送信します。
 * クイックマッチ勝利時に呼び出され、ランキング表示用としてサーバーに記録されます。
 *
 * @param {number} rating - 更新後のクイックマッチレート
 * @returns {Promise<boolean>} 送信成功したかどうか
 */
export async function saveQuickRatingToServer(rating) {
  try {
    const uuid = getOrCreateUUID?.();
    if (!uuid) return false;

    const playerName = resolvePlayerName();

    const result = await asyncPost(
      'update_quick_rating.php',
      {
        uuid: uuid,
        name: playerName,
        quick_rating: rating,
      },
      {
        timeout: DEFAULT_API_TIMEOUT_MS,
        keepalive: true,
      }
    );

    if (!result || !result.success) {
      console.error(
        'サーバーへのクイックマッチレート同期が失敗しました:',
        result?.error || 'Unknown error'
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error(
      'サーバーへのクイックマッチレート同期で通信エラーが発生しました:',
      err
    );
    return false;
  }
}

/**
 * 全プレイヤーのデッキ・プロフィールデータをサーバーから取得します（キャッシュ対策パラメータ付き）。
 *
 * @returns {Promise<Object>} APIレスポンスオブジェクト
 */
export async function fetchPlayerDecks() {
  return await asyncGet(
    'get_player_decks.php',
    { t: Date.now() },
    { timeout: FETCH_DECKS_TIMEOUT_MS }
  );
}

/**
 * サーバー応答からマキナ（Automata）版の運命の邂逅・最大累計コストを解決する
 * @param {Object} serverPlayerData - サーバーのプレイヤーデータ
 * @returns {number} 最大累計コスト
 */
export function resolveFortuneMaxCostAutomata(serverPlayerData) {
  if (!serverPlayerData) return 0;
  return serverPlayerData.fortune_max_total_cost_automata ?? 0;
}

/**
 * サーバーから取得した高難易度クリアデータを安全にパースする
 * @param {string|Object|null|undefined} raw - サーバーのクリアデータ
 * @returns {Record<string, boolean>} クリア状況マップ
 */
export function parseHighDifficultyClearedData(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

/**
 * ローカルとサーバーの高難易度クリア状況マップをORマージする
 * @param {Record<string, boolean>} local - ローカルのクリアマップ
 * @param {Record<string, boolean>} server - サーバーのクリアマップ
 * @returns {Record<string, boolean>} マージ後のクリアマップ
 */
export function mergeHighDifficultyClearedData(local, server) {
  return { ...(server || {}), ...(local || {}) };
}

/**
 * ローカル側にサーバー未送信の高難易度クリア済みボスが存在するか判定する
 * @param {Record<string, boolean>} local - ローカルのクリアマップ
 * @param {Record<string, boolean>} server - サーバーのクリアマップ
 * @returns {boolean} 未送信データが存在するかどうか
 */
export function hasUnsyncedHighDifficultyClear(local, server) {
  for (const [charId, cleared] of Object.entries(local || {})) {
    if (cleared && !server?.[charId]) {
      return true;
    }
  }
  return false;
}

/**
 * 現在の LocalStorage および GameState から最新の所持情報（インベントリ、スキン、プレイマット、アイコン、プレミアムカード）を取得・統合します。
 *
 * @returns {{
 *   inventory: Record<string, number>,
 *   unlockedSkins: Array<string>,
 *   unlockedPlaymats: Array<string>,
 *   unlockedIcons: Array<string>,
 *   unlockedPremiumCards: Array<string>
 * }} 最新の所持情報オブジェクト
 */
export function getLatestOwnership() {
  const storedInventory = safeParseObject(INVENTORY_KEY) || {};
  const stateInventory =
    GameState.playerInventory && typeof GameState.playerInventory === 'object'
      ? GameState.playerInventory
      : {};

  // LocalStorageとGameStateの両方のカードキーを網羅し、各カードの最大所持枚数を安全にマージ（古いGameStateによる上書き・データ消失を完全に防止）
  const allCardIds = new Set([
    ...Object.keys(storedInventory),
    ...Object.keys(stateInventory),
  ]);
  const inventory = {};
  for (const cardId of allCardIds) {
    inventory[cardId] = Math.max(
      storedInventory[cardId] || 0,
      stateInventory[cardId] || 0
    );
  }

  const unlockedSkins = [
    ...new Set([
      ...safeParseArray(UNLOCKED_SKINS_KEY),
      ...(Array.isArray(GameState.unlockedSkins)
        ? GameState.unlockedSkins
        : []),
    ]),
  ];

  const unlockedPlaymats = [
    ...new Set([
      ...safeParseArray(OWNED_PLAYMATS_KEY),
      ...(Array.isArray(GameState.ownedPlaymats)
        ? GameState.ownedPlaymats
        : []),
    ]),
  ];

  const unlockedIcons = [
    ...new Set([
      ...safeParseArray(UNLOCKED_ICONS_KEY),
      ...(Array.isArray(GameState.unlockedIcons)
        ? GameState.unlockedIcons
        : []),
    ]),
  ];

  const unlockedPremiumCards = [
    ...new Set([
      ...safeParseArray(UNLOCKED_PREMIUM_KEY),
      ...(Array.isArray(GameState.unlockedPremiumCards)
        ? GameState.unlockedPremiumCards
        : []),
    ]),
  ];

  return {
    inventory,
    unlockedSkins,
    unlockedPlaymats,
    unlockedIcons,
    unlockedPremiumCards,
  };
}

/**
 * 交換所ラインナップとプレイヤーの所持情報から、消費された累計ポイントを算出します。
 *
 * @param {Array<Object>} lineup - 交換所アイテム定義配列
 * @param {Object|null} [ownership=null] - 所持状況オブジェクト（指定がない場合はgetLatestOwnershipから取得）
 * @returns {number} 消費された累計ポイント
 */
export function calculateSpentPoints(lineup, ownership = null) {
  if (!Array.isArray(lineup) || lineup.length === 0) return 0;

  const toObject = (value, fallbackValue) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? value
      : fallbackValue || {};
  const toArray = (value, fallbackValue) =>
    Array.isArray(value) ? value : fallbackValue || [];

  const fallback = ownership ? null : getLatestOwnership();

  const inventory = toObject(
    ownership?.inventory,
    fallback?.inventory ?? getLatestOwnership().inventory
  );
  const unlockedSkins = toArray(
    ownership?.unlockedSkins,
    fallback?.unlockedSkins ?? getLatestOwnership().unlockedSkins
  );
  const unlockedPlaymats = toArray(
    ownership?.unlockedPlaymats,
    fallback?.unlockedPlaymats ?? getLatestOwnership().unlockedPlaymats
  );
  const unlockedIcons = toArray(
    ownership?.unlockedIcons,
    fallback?.unlockedIcons ?? getLatestOwnership().unlockedIcons
  );
  const unlockedPremium = toArray(
    ownership?.unlockedPremiumCards ?? ownership?.unlockedPremium,
    fallback?.unlockedPremiumCards ?? getLatestOwnership().unlockedPremiumCards
  );

  let spent = 0;
  for (const item of lineup) {
    if (!item || !Number.isFinite(item.cost) || item.cost <= 0) continue;

    if (item.type === 'card') {
      const count = inventory[item.id] || 0;
      spent += count * item.cost;
    } else if (item.type === 'skin') {
      if (unlockedSkins.includes(item.id)) {
        spent += item.cost;
      }
    } else if (item.type === 'playmat') {
      if (unlockedPlaymats.includes(item.id)) {
        spent += item.cost;
      }
    } else if (item.type === 'icon') {
      if (unlockedIcons.includes(item.id)) {
        spent += item.cost;
      }
    } else if (item.type === 'premium') {
      if (unlockedPremium.includes(item.id)) {
        spent += item.cost;
      }
    }
  }

  return spent;
}

/**
 * 運命の邂逅（Fortuneモード）の特級目標クリアデータから累計獲得ポイントの理論値を算出します。
 * @param {Object|string|null} [clearedAutomata=null] - マキナのクリアデータ、または { automata: {...}, valkyria: {...}, daughter: {...} } を含む全体オブジェクト/JSON文字列
 * @param {Object|null} [clearedValkyria=null] - アンジェのクリアデータ
 * @param {Object|null} [clearedDaughter=null] - ベルカのクリアデータ
 * @returns {number} 特級目標達成による累計獲得ポイント
 */
export function calculateFortuneTotalPointsFromCleared(
  clearedAutomata = null,
  clearedValkyria = null,
  clearedDaughter = null
) {
  // 第1引数に { automata: {...}, valkyria: {...}, daughter: {...} } または JSON文字列が渡された場合
  if (
    clearedAutomata &&
    (typeof clearedAutomata === 'string' ||
      (typeof clearedAutomata === 'object' &&
        (clearedAutomata.automata ||
          clearedAutomata.valkyria ||
          clearedAutomata.daughter ||
          clearedAutomata.fortune_cleared)))
  ) {
    let raw = clearedAutomata;
    if (typeof raw === 'object' && raw.fortune_cleared) {
      raw = raw.fortune_cleared;
    }
    let parsed = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.automata || parsed.valkyria || parsed.daughter) {
        let total = 0;
        total += calculateHandicapPointsFromMap(
          parsed.automata?.clearedHandicaps || parsed.automata
        );
        total += calculateHandicapPointsFromMap(
          parsed.valkyria?.clearedHandicaps || parsed.valkyria
        );
        total += calculateHandicapPointsFromMap(
          parsed.daughter?.clearedHandicaps || parsed.daughter
        );
        return total;
      }
    }
  }

  const autoData = clearedAutomata || loadFortuneClearedData('automata');
  const valkData = clearedValkyria || loadFortuneClearedData('valkyria');
  const daugData = clearedDaughter || loadFortuneClearedData('daughter');

  let totalEarned = 0;
  totalEarned += calculateHandicapPointsFromMap(autoData?.clearedHandicaps);
  totalEarned += calculateHandicapPointsFromMap(valkData?.clearedHandicaps);
  totalEarned += calculateHandicapPointsFromMap(daugData?.clearedHandicaps);

  return totalEarned;
}

/**
 * 指定されたモードが共通ポイント変換対象として許可されているか検証し、その設定を取得します（ホワイトリスト方式）。
 *
 * @param {string} mode - モード識別子
 * @returns {Object|null} 変換モード設定オブジェクト（未許可モードまたは不正な値の場合はnull）
 */
export function getPointConversionModeConfig(mode) {
  if (!mode || typeof mode !== 'string') return null;
  return POINT_CONVERSION_MODES.find((m) => m.id === mode) || null;
}

/**
 * 指定されたモードの共通ポイント変換累計ポイントを取得します。
 * ホワイトリストに登録された許可モードのみを対象とし、未登録モードは 0 を返します。
 *
 * @param {string} mode - モード識別子 ('defense' | 'challenge' | 'tournament' | 'high_difficulty')
 * @returns {number} 共通ポイントへ変換した累計ポイント数
 */
export function getConvertedPointsByMode(mode) {
  const config = getPointConversionModeConfig(mode);
  if (!config) return 0;
  return parseInt(localStorage.getItem(config.convertedKey), 10) || 0;
}

/**
 * 指定されたモードの共通ポイント変換累計ポイントを加算して永続化します。
 * ホワイトリストに登録された許可モードのみを対象とします。
 *
 * @param {string} mode - モード識別子 ('defense' | 'challenge' | 'tournament' | 'high_difficulty')
 * @param {number} amount - 加算するポイント数
 * @returns {number} 加算後の累計ポイント数（未許可モードは 0）
 */
export function addConvertedPointsByMode(mode, amount) {
  const config = getPointConversionModeConfig(mode);
  if (!config) return 0;
  const addVal = Math.max(0, parseInt(amount, 10) || 0);
  if (addVal <= 0) return getConvertedPointsByMode(mode);
  const current = parseInt(localStorage.getItem(config.convertedKey), 10) || 0;
  const next = current + addVal;
  localStorage.setItem(config.convertedKey, String(next));
  return next;
}

/**
 * 交換所ラインナップオブジェクトから対応するゲームモード識別子を逆引き判定します。
 *
 * @param {Array<Object>} lineup - 交換所ラインナップ配列
 * @returns {string|null} モード識別子（判定不能時はnull）
 */
export function resolveModeFromLineup(lineup) {
  if (!Array.isArray(lineup) || lineup.length === 0) return null;
  for (const [modeKey, mLineup] of Object.entries(EXCHANGE_LINEUPS_BY_MODE)) {
    if (mLineup === lineup) return modeKey;
  }
  // 参照一致で特定できない場合は推測による誤判定やポイント消失を防ぐためnullを返す
  return null;
}

/**
 * 累計ポイント、交換済みアイテム消費ポイント、および共通ポイント変換消費ポイントから、
 * 所持ポイントの期待値（失われたポイントの復元・補填および変換減算の正確な維持）を検証・修復します。
 *
 * @param {number} currentPoints - 現在の所持ポイント
 * @param {number} totalPoints - 累計獲得ポイント
 * @param {Array<Object>} lineup - 当該交換所のラインナップ
 * @param {Object|null} [ownership=null] - 所持状況オブジェクト
 * @param {string|null} [mode=null] - ゲームモード識別子（省略時はlineupから自動判定）
 * @returns {{ current: number, total: number, spent: number, itemSpent: number, convertedSpent: number, reconciled: boolean }} 修復後のポイント情報
 */
export function reconcilePointsWithPurchases(
  currentPoints,
  totalPoints,
  lineup,
  ownership = null,
  mode = null
) {
  const cPts = Math.max(0, parseInt(currentPoints, 10) || 0);
  const tPts = Math.max(0, parseInt(totalPoints, 10) || 0);
  const targetMode = mode || resolveModeFromLineup(lineup);

  const itemSpent = calculateSpentPoints(lineup, ownership);
  const convertedSpent = targetMode ? getConvertedPointsByMode(targetMode) : 0;
  const totalSpent = itemSpent + convertedSpent;

  let finalCurrent = cPts;
  let reconciled = false;

  // 交換所アイテムの所持情報または共通ポイント変換履歴が存在する場合（totalSpent > 0）、
  // 総ポイントから消費ポイント（アイテム消費＋共通ポイント変換消費）を差し引いた正確な残高を算出して所持ポイントを補填・補正する
  if (totalSpent > 0) {
    const expectedCurrent = Math.max(0, tPts - totalSpent);
    if (cPts !== expectedCurrent) {
      finalCurrent = expectedCurrent;
      reconciled = true;
    }
  }

  return {
    current: finalCurrent,
    total: tPts,
    spent: totalSpent,
    itemSpent,
    convertedSpent,
    reconciled,
  };
}

/**
 * 特定のゲームモードのポイント情報をローカルとサーバーで同期・復旧します。
 * 交換済みアイテムと総ポイントに基づくポイント自己修復も自動実行します。
 *
 * @param {string} mode - 'challenge', 'tournament', 'defense', 'fortune', 'high_difficulty' のいずれか
 * @param {Object} serverPlayerData - サーバーから取得した当該UUIDのプレイヤーデータオブジェクト(未指定の場合はスキップ)
 * @returns {Promise<Object|null>} 同期後の { points, totalPoints, ...extraData } または同期不要なら null
 */
export async function syncModePoints(mode, serverPlayerData = null) {
  if (!mode) return null;

  try {
    let localPts = 0;
    let localTotal = 0;
    let pointsKey = '';
    let pointsTotalKey = '';
    let endpoint = '';
    let extraData = {};
    let sPts = 0;
    let sTotal = 0;

    const lineup = EXCHANGE_LINEUPS_BY_MODE[mode] || [];

    if (mode === 'challenge') {
      pointsKey = CHALLENGE_POINTS_KEY;
      pointsTotalKey = CHALLENGE_TOTAL_POINTS_KEY;
      localPts = parseInt(localStorage.getItem(CHALLENGE_POINTS_KEY), 10) || 0;
      localTotal =
        parseInt(localStorage.getItem(CHALLENGE_TOTAL_POINTS_KEY), 10) || 0;
      const maxStreak =
        parseInt(localStorage.getItem(DUNGEON_MAX_STREAK_KEY), 10) || 0;

      endpoint = 'update_challenge_points.php';
      extraData = { max_streak: maxStreak };

      if (serverPlayerData) {
        sPts = serverPlayerData.challenge_points || 0;
        sTotal = serverPlayerData.challenge_total_points || 0;
      }
    } else if (mode === 'tournament') {
      pointsKey = TOURNAMENT_POINTS_KEY;
      pointsTotalKey = TOURNAMENT_TOTAL_POINTS_KEY;
      localPts = parseInt(localStorage.getItem(TOURNAMENT_POINTS_KEY), 10) || 0;
      localTotal =
        parseInt(localStorage.getItem(TOURNAMENT_TOTAL_POINTS_KEY), 10) || 0;

      endpoint = 'update_tournament_points.php';

      if (serverPlayerData) {
        sPts = serverPlayerData.tournament_points || 0;
        sTotal = serverPlayerData.tournament_total_points || 0;
      }
    } else if (mode === 'defense') {
      pointsKey = DEFENSE_POINTS_KEY;
      pointsTotalKey = DEFENSE_TOTAL_POINTS_KEY;
      localPts = parseInt(localStorage.getItem(DEFENSE_POINTS_KEY), 10) || 0;
      localTotal =
        parseInt(localStorage.getItem(DEFENSE_TOTAL_POINTS_KEY), 10) || 0;
      const localWins =
        parseInt(localStorage.getItem(DEFENSE_WINS_KEY), 10) || 0;
      const serverWins = serverPlayerData
        ? parseInt(serverPlayerData.defense_wins, 10) || 0
        : 0;
      // サーバー側の防衛勝利数がローカルより進んでいる場合（防衛戦TOPを開く前にランキング等を開いた場合）に
      // 古いローカル値でサーバーの defense_wins を上書き巻き戻ししないよう最大値を採用する。
      // ※ローカルの DEFENSE_WINS_KEY 自体はここでは更新せず、DefenseMenuScreen での防衛成功通知を保持する。
      const mergedWins = Math.max(localWins, serverWins);

      endpoint = 'update_points.php';
      extraData = { defense_wins: mergedWins };

      if (serverPlayerData) {
        sPts = serverPlayerData.points || 0;
        sTotal = serverPlayerData.total_points || 0;
      }
    } else if (mode === 'fortune') {
      pointsKey = FORTUNE_POINTS_KEY;
      pointsTotalKey = FORTUNE_TOTAL_POINTS_KEY;
      localPts = parseInt(localStorage.getItem(FORTUNE_POINTS_KEY), 10) || 0;
      localTotal =
        parseInt(localStorage.getItem(FORTUNE_TOTAL_POINTS_KEY), 10) || 0;
      const clearedAutomata = loadFortuneClearedData('automata');
      const clearedValkyria = loadFortuneClearedData('valkyria');
      const clearedDaughter = loadFortuneClearedData('daughter');

      // クリア済み特級目標から理論上の累計ポイントを算出し、正規の総ポイントとして確定
      const minFortuneTotal = calculateFortuneTotalPointsFromCleared(
        clearedAutomata,
        clearedValkyria,
        clearedDaughter
      );
      localTotal = minFortuneTotal;

      const maxGrade = Math.max(
        clearedAutomata.maxGradeLevel || 0,
        clearedValkyria.maxGradeLevel || 0,
        clearedDaughter.maxGradeLevel || 0,
        0
      );

      endpoint = 'update_fortune_points.php';
      extraData = {
        fortune_max_grade: maxGrade,
        fortune_max_total_cost_automata: clearedAutomata.maxTotalCost || 0,
        fortune_max_total_cost_valkyria: clearedValkyria.maxTotalCost || 0,
        fortune_max_total_cost_daughter: clearedDaughter.maxTotalCost || 0,
        fortune_cleared: JSON.stringify({
          automata: clearedAutomata.clearedHandicaps || {},
          valkyria: clearedValkyria.clearedHandicaps || {},
          daughter: clearedDaughter.clearedHandicaps || {},
        }),
      };

      if (serverPlayerData) {
        sPts = serverPlayerData.fortune_points || 0;
        sTotal = serverPlayerData.fortune_total_points || 0;
      }
    } else if (mode === 'high_difficulty') {
      pointsKey = HIGH_DIFFICULTY_POINTS_KEY;
      pointsTotalKey = HIGH_DIFFICULTY_TOTAL_POINTS_KEY;
      localPts =
        parseInt(localStorage.getItem(HIGH_DIFFICULTY_POINTS_KEY), 10) || 0;
      localTotal =
        parseInt(localStorage.getItem(HIGH_DIFFICULTY_TOTAL_POINTS_KEY), 10) ||
        0;
      const localCleared = loadHighDifficultyClearedData();
      const serverCleared = serverPlayerData
        ? parseHighDifficultyClearedData(
            serverPlayerData.high_difficulty_cleared
          )
        : {};
      const mergedCleared = mergeHighDifficultyClearedData(
        localCleared,
        serverCleared
      );

      // サーバー側にローカル未反映のクリア済みボスがあればローカルのLocalStorageに復元・保存
      if (
        serverPlayerData &&
        Object.keys(mergedCleared).length > Object.keys(localCleared).length
      ) {
        try {
          localStorage.setItem(
            HIGH_DIFFICULTY_CLEARED_KEY,
            JSON.stringify(mergedCleared)
          );
        } catch (e) {
          console.error('高難易度クリア状態の復元保存に失敗しました:', e);
        }
      }

      endpoint = 'update_high_difficulty_points.php';
      extraData = {
        high_difficulty_cleared: JSON.stringify(mergedCleared),
      };

      if (serverPlayerData) {
        sPts = serverPlayerData.high_difficulty_points || 0;
        sTotal = serverPlayerData.high_difficulty_total_points || 0;
      }
    } else {
      return null;
    }

    // 共通ポイント変換対象モードの場合、サーバーとローカルの変換累計ポイントをマージ
    const convConfig = getPointConversionModeConfig(mode);
    let shouldSyncConverted = false;
    if (convConfig) {
      const localConverted =
        parseInt(localStorage.getItem(convConfig.convertedKey), 10) || 0;
      const serverConverted = serverPlayerData
        ? ((convConfig.serverConvertedKey
            ? serverPlayerData[convConfig.serverConvertedKey]
            : null) ??
          serverPlayerData.converted_points ??
          0)
        : 0;
      const mergedConverted = Math.max(localConverted, serverConverted);

      // キャッシュ消去等でローカル値がサーバー値を下回っていれば復元（自己修復時の二重復元を防止）
      if (mergedConverted > localConverted) {
        localStorage.setItem(convConfig.convertedKey, String(mergedConverted));
      }

      // サーバー同期用データに最新の累計変換ポイントを含める
      extraData.converted_points = mergedConverted;
      if (convConfig.serverConvertedKey) {
        extraData[convConfig.serverConvertedKey] = mergedConverted;
      }

      // サーバー側の値よりローカル値が進んでいれば同期対象とする
      if (serverPlayerData && localConverted > serverConverted) {
        shouldSyncConverted = true;
      }
    }

    // サーバーデータが存在する場合
    if (serverPlayerData) {
      const serverAutomataMaxCost =
        resolveFortuneMaxCostAutomata(serverPlayerData);
      const serverValkyriaMaxCost =
        serverPlayerData.fortune_max_total_cost_valkyria ?? 0;
      const serverDaughterMaxCost =
        serverPlayerData.fortune_max_total_cost_daughter ?? 0;

      // Fortuneモードにおいて、ローカル側の進行情報（最大グレードや最大累計コスト）がサーバーを上回っているか判定
      const shouldSyncFortuneProgress =
        mode === 'fortune' &&
        ((extraData.fortune_max_grade || 0) >
          (serverPlayerData.fortune_max_grade || 0) ||
          (extraData.fortune_max_total_cost_automata || 0) >
            serverAutomataMaxCost ||
          (extraData.fortune_max_total_cost_valkyria || 0) >
            serverValkyriaMaxCost ||
          (extraData.fortune_max_total_cost_daughter || 0) >
            serverDaughterMaxCost);

      // High Difficultyモードにおいて、ローカルにサーバー未送信のクリア済みボスが存在するか判定
      const localCleared = loadHighDifficultyClearedData();
      const serverCleared = parseHighDifficultyClearedData(
        serverPlayerData.high_difficulty_cleared
      );
      const shouldSyncHighDifficultyProgress =
        mode === 'high_difficulty' &&
        hasUnsyncedHighDifficultyClear(localCleared, serverCleared);

      // ローカルとサーバーの値をマージした上で、交換済みアイテムと総ポイントの整合性修復を実行
      const mergedTotal =
        mode === 'fortune' ? localTotal : Math.max(localTotal, sTotal);
      const mergedCurrent = Math.max(localPts, sPts);
      const recon = reconcilePointsWithPurchases(
        mergedCurrent,
        mergedTotal,
        lineup,
        null,
        mode
      );
      const finalPts = recon.current;
      const finalTotal = recon.total;

      // ローカルストレージに修復・マージ後の値を保存
      if (pointsKey) {
        localStorage.setItem(pointsKey, String(finalPts));
      }
      if (pointsTotalKey) {
        localStorage.setItem(pointsTotalKey, String(finalTotal));
      }

      const mergedAutomataMaxCost = Math.max(
        extraData.fortune_max_total_cost_automata || 0,
        serverAutomataMaxCost || 0
      );
      const mergedValkyriaMaxCost = Math.max(
        extraData.fortune_max_total_cost_valkyria || 0,
        serverValkyriaMaxCost || 0
      );
      const mergedDaughterMaxCost = Math.max(
        extraData.fortune_max_total_cost_daughter || 0,
        serverDaughterMaxCost || 0
      );

      const syncExtraData =
        mode === 'fortune'
          ? {
              ...extraData,
              fortune_max_grade: Math.max(
                extraData.fortune_max_grade || 0,
                serverPlayerData.fortune_max_grade || 0
              ),
              fortune_max_total_cost_automata: mergedAutomataMaxCost,
              fortune_max_total_cost_valkyria: mergedValkyriaMaxCost,
              fortune_max_total_cost_daughter: mergedDaughterMaxCost,
              fortune_max_total_cost: Math.max(
                extraData.fortune_max_total_cost || 0,
                serverPlayerData.fortune_max_total_cost || 0,
                mergedAutomataMaxCost,
                mergedValkyriaMaxCost,
                mergedDaughterMaxCost
              ),
            }
          : extraData;

      // サーバー側の値と不一致、または修復・進行情報更新がある場合はサーバーへ同期
      if (
        finalTotal !== sTotal ||
        finalPts !== sPts ||
        recon.reconciled ||
        shouldSyncConverted ||
        shouldSyncFortuneProgress ||
        shouldSyncHighDifficultyProgress
      ) {
        const saved = await savePointsToServer(
          endpoint,
          finalPts,
          finalTotal,
          syncExtraData
        );
        if (!saved) return null;
        return { points: finalPts, totalPoints: finalTotal, ...syncExtraData };
      }
    } else {
      // サーバーデータがない場合（新規プレイヤーまたはオフライン時）
      const recon = reconcilePointsWithPurchases(
        localPts,
        localTotal,
        lineup,
        null,
        mode
      );
      const finalPts = recon.current;
      const finalTotal = recon.total;

      if (pointsKey) {
        localStorage.setItem(pointsKey, String(finalPts));
      }
      if (pointsTotalKey) {
        localStorage.setItem(pointsTotalKey, String(finalTotal));
      }

      const hasFortuneProgress =
        mode === 'fortune' &&
        (extraData.fortune_max_grade > 0 ||
          extraData.fortune_max_total_cost_automata > 0 ||
          extraData.fortune_max_total_cost_valkyria > 0 ||
          extraData.fortune_max_total_cost_daughter > 0);

      const hasHighDiffProgress =
        mode === 'high_difficulty' &&
        Object.keys(loadHighDifficultyClearedData()).length > 0;

      const hasConvertedProgress = Boolean(
        convConfig &&
        (parseInt(localStorage.getItem(convConfig.convertedKey), 10) || 0) > 0
      );

      if (
        finalTotal > 0 ||
        hasConvertedProgress ||
        hasFortuneProgress ||
        hasHighDiffProgress
      ) {
        const saved = await savePointsToServer(
          endpoint,
          finalPts,
          finalTotal,
          extraData
        );
        if (!saved) return null;
        return { points: finalPts, totalPoints: finalTotal, ...extraData };
      }
    }
  } catch (e) {
    console.error(`Failed to sync points for mode ${mode}:`, e);
  }
  return null;
}

/**
 * プロフィール（名前・アイコンなど）をサーバーと同期します。
 *
 * @param {string} uuid - プレイヤーのUUID
 * @param {string} name - プレイヤー名
 * @param {string} icon - アイコンID
 * @param {string} character - 選択キャラクターID (オプション)
 * @returns {Promise<boolean>} 成功したかどうか
 */
export async function syncUserProfile(
  uuid,
  name,
  icon,
  character,
  favoriteCard
) {
  if (!uuid) return false;

  try {
    // undefinedの場合のみ既存値にフォールバック（nullは解除を意味する）
    const favCardToSync =
      favoriteCard !== undefined
        ? favoriteCard
        : GameState.userProfile?.favoriteCard || null;

    const result = await asyncPost(
      'update_profile.php',
      {
        uuid,
        name,
        icon: resolveValidIconId(icon),
        character,
        favoriteCard: favCardToSync,
      },
      { timeout: DEFAULT_API_TIMEOUT_MS }
    );

    if (!result) return false;
    if (result.success) {
      console.log('Profile successfully synced to server.');
      return true;
    } else {
      console.warn('Server failed to sync profile:', result.error);
      return false;
    }
  } catch (err) {
    console.warn('Failed to sync profile to server, saved locally only:', err);
    return false;
  }
}

/**
 * 防衛戦の対戦結果を防衛対象者(targetUuid)のサーバー防衛履歴へ送信します。
 *
 * @param {string} targetUuid - 防衛者のUUID
 * @param {Object} data - { attackerName, attackerCharacter, attackerSkin, attackerTotalPoints, attackerDeck, defenderCharacter, defenderSkin, defenderDeck, result }
 * @returns {Promise<boolean>} 成功したかどうか
 */
export async function recordDefenseBattleToServer(targetUuid, data) {
  if (!targetUuid) return false;

  try {
    const resData = await asyncPost(
      'record_defense_battle.php',
      {
        target_uuid: targetUuid,
        attacker_uuid: data.attackerUuid || getOrCreateUUID(),
        attacker_name: data.attackerName,
        attacker_character: data.attackerCharacter,
        attacker_skin: data.attackerSkin || 'default',
        attacker_total_points: data.attackerTotalPoints,
        attacker_deck: data.attackerDeck,
        defender_character: data.defenderCharacter,
        defender_skin: data.defenderSkin || 'default',
        defender_deck: data.defenderDeck,
        result: data.result,
      },
      {
        timeout: DEFENSE_RECORD_TIMEOUT_MS,
        keepalive: true,
      }
    );

    return !!resData?.success;
  } catch (err) {
    console.error('Failed to record defense battle to server:', err);
    return false;
  }
}

/**
 * クイックマッチの対人戦（PvP）結果をサーバーの対戦履歴（recent_quick_battles.json）へ送信します。
 *
 * 【二重記録防止の徹底】
 * クライアント側では勝者のみがこの関数を呼び出す設計とし、
 * 万が一両者が送信した場合やネットワーク再送時でもサーバー側で同一 match_id の重複を自動排除します。
 *
 * @param {Object} data - クイックマッチ対戦結果データ
 * @param {string} data.matchId - 対戦一意ID
 * @param {string} data.winnerUuid - 勝者UUID
 * @param {string} data.winnerName - 勝者名
 * @param {string} data.winnerCharacter - 勝者キャラクターID
 * @param {string} data.winnerSkin - 勝者スキンID
 * @param {number} data.winnerRating - 勝者レート
 * @param {Array} data.winnerDeck - 勝者デッキ
 * @param {string} data.loserUuid - 敗者UUID
 * @param {string} data.loserName - 敗者名
 * @param {string} data.loserCharacter - 敗者キャラクターID
 * @param {string} data.loserSkin - 敗者スキンID
 * @param {number} data.loserRating - 敗者レート
 * @param {Array} data.loserDeck - 敗者デッキ
 * @param {number} [data.turns] - 経過ターン数
 * @param {string} [data.result='win'] - 結果
 * @returns {Promise<boolean>} 成功したかどうか
 */
export async function recordQuickBattleToServer(data) {
  if (!data || !data.matchId) return false;

  try {
    const resData = await asyncPost(
      'record_quick_battle.php',
      {
        match_id: data.matchId,
        winner_uuid: data.winnerUuid,
        winner_name: data.winnerName,
        winner_character: data.winnerCharacter,
        winner_skin: data.winnerSkin || 'default',
        winner_rating: data.winnerRating,
        winner_deck: data.winnerDeck,
        loser_uuid: data.loserUuid,
        loser_name: data.loserName,
        loser_character: data.loserCharacter,
        loser_skin: data.loserSkin || 'default',
        loser_rating: data.loserRating,
        loser_deck: data.loserDeck,
        turns: data.turns,
        result: data.result || 'win',
        timestamp: Math.floor(Date.now() / 1000),
      },
      {
        timeout: DEFENSE_RECORD_TIMEOUT_MS,
        keepalive: true,
      }
    );

    return !!resData?.success;
  } catch (err) {
    console.error('Failed to record quick battle to server:', err);
    return false;
  }
}

/**
 * サーバーからクイックマッチの対戦履歴ログを取得します。
 * 時間帯傾向グラフの集計・可視化等に使用します。
 *
 * @returns {Promise<Array<Object>>} クイックマッチ対戦履歴の配列
 * @throws {Error} 取得失敗またはレスポンス形式が不正な場合
 */
export async function fetchQuickBattleHistory() {
  let primaryError = null;
  try {
    const res = await asyncGet(
      'get_quick_battles.php',
      {},
      {
        timeout: DEFAULT_API_TIMEOUT_MS,
      }
    );
    if (res && res.success && Array.isArray(res.recent_quick_battles)) {
      return res.recent_quick_battles;
    }
    throw new Error('クイックマッチ対戦履歴の形式が不正です');
  } catch (err) {
    primaryError = err;
    // 本番環境ではローカルJSON直接取得は行わず、失敗を呼び出し側へ通知
    if (!import.meta.env.DEV) {
      console.error('get_quick_battles.php からの取得に失敗しました:', err);
      throw err;
    }
    console.warn(
      'get_quick_battles.php からの取得に失敗（ローカル開発環境）。ローカルJSONを試行します:',
      err
    );
  }

  // ローカル開発環境（Vite等、PHP非稼働環境）向けフォールバック: api/decks/recent_quick_battles.json を直接フェッチ
  try {
    const fallbackRes = await asyncGet(
      'decks/recent_quick_battles.json',
      {},
      {
        timeout: DEFAULT_API_TIMEOUT_MS,
      }
    );
    if (Array.isArray(fallbackRes)) {
      return fallbackRes;
    }
    if (fallbackRes && Array.isArray(fallbackRes.recent_quick_battles)) {
      return fallbackRes.recent_quick_battles;
    }
    throw new Error('ローカル対戦履歴JSONの形式が不正です');
  } catch (fallbackErr) {
    console.error('クイックマッチ対戦履歴の取得に失敗しました:', fallbackErr);
    throw primaryError || fallbackErr;
  }
}

/**
 * 現在の実行環境がクローラー、bot、またはヘッドレス自動操作環境であるかを判定します。
 * サーバへの不要なデータ作成や負荷を防ぐために使用します。
 *
 * @returns {boolean} botまたは自動操作環境と判定された場合は true、通常ブラウザなら false
 */
export function isBotOrAutomatedEnvironment() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return true;
  }

  // 自動化ツール（Headless Chrome, Puppeteer, Playwright, Selenium等）のフラグ判定
  if (navigator.webdriver) {
    return true;
  }

  // クローラー・検索エンジンbot等の一般的なUser-Agent判定（空UAも自動化環境として扱う）
  const ua = navigator.userAgent || '';
  if (
    !ua ||
    /bot|crawl|spider|slurp|googlebot|bingbot|yandex|baidu|headless|lighthouse|ptst/i.test(
      ua
    )
  ) {
    return true;
  }

  return false;
}

/**
 * ゲームプレイ時のハートビートをサーバに送信します。
 * プレイヤーの存在・プロフィール・所持カード・プレミアム解放・全登録デッキに加え、
 * 引継ぎ用の全セーブスナップショットをサーバへ同期し、端末世代トークンの検証・更新を行います。
 *
 * 【ガード仕様】
 * - クローラー・bot・ヘッドレス環境の場合は送信を即座にスキップします。
 * - 別端末へ引継ぎ済み（transferred: true）が返却された場合は、即座に旧端末初期化ハンドラを起動します。
 *
 * @param {Object} [options={}] - 送信オプション
 * @param {boolean} [options.forceSaveSnapshot=false] - 前回送信から差分がなくても save_data を強制付与するか
 * @param {boolean} [options.keepalive=false] - 画面離脱時の keepalive 送信を試行するか（60KB未満時のみ適用）
 * @returns {Promise<boolean>} 送信成功したかどうか
 */
export async function sendHeartbeat({
  forceSaveSnapshot = false,
  keepalive = false,
} = {}) {
  if (isHeartbeatInFlight && !keepalive) {
    return false;
  }
  isHeartbeatInFlight = true;
  let trackedSaveSync = false;
  let dispatchSeq = 0;
  const startedListenerSessionId = activeListenerSessionId;
  try {
    // クローラー・bot・自動操作ツールの場合はサーバーデータ作成を完全に抑止
    if (isBotOrAutomatedEnvironment()) {
      return false;
    }

    const uuid = getOrCreateUUID();
    if (!uuid) return false;

    const deviceToken = getOrCreateDeviceToken();
    const saveSnapshot = collectLocalSaveSnapshot();
    saveSnapshot.mini_card_battle_uuid = uuid;
    const currentSignature = computeSnapshotSignature(saveSnapshot);
    const shouldIncludeSaveData =
      forceSaveSnapshot ||
      !lastSyncedSnapshotSignature ||
      currentSignature !== lastSyncedSnapshotSignature ||
      inFlightSaveSyncCount > 0 ||
      hasFailedSaveSync;

    // スナップショットを伴うハートビートも軽量同期と同一の未完了カウンタ・リビジョン管理へ参加させる
    if (shouldIncludeSaveData) {
      inFlightSaveSyncCount++;
      trackedSaveSync = true;
      dispatchSeq = ++saveSyncDispatchSeq;
    }

    // プロフィール情報をLocalStorageから取得（不正値はデフォルトにフォールバック）
    const name = resolvePlayerName();
    const icon = resolveValidIconId(localStorage.getItem(PROFILE_ICON_KEY));

    // 所持カード（インベントリ）をLocalStorage/GameStateから取得
    let inventory = {};
    try {
      const invSaved = localStorage.getItem(INVENTORY_KEY);
      if (invSaved) {
        inventory = JSON.parse(invSaved);
      } else if (GameState.playerInventory) {
        inventory = GameState.playerInventory;
      }
    } catch {
      inventory = GameState.playerInventory || {};
    }

    // 解放済みプレミアムカードをLocalStorage/GameStateから取得
    let unlockedPremiumCards = [];
    try {
      const premSaved = localStorage.getItem(UNLOCKED_PREMIUM_KEY);
      if (premSaved) {
        unlockedPremiumCards = JSON.parse(premSaved);
      } else if (GameState.unlockedPremiumCards) {
        unlockedPremiumCards = GameState.unlockedPremiumCards;
      }
    } catch {
      unlockedPremiumCards = GameState.unlockedPremiumCards || [];
    }

    // 解放済みアイコンをLocalStorage/GameStateから取得
    let unlockedIcons = [];
    try {
      const iconsSaved = localStorage.getItem(UNLOCKED_ICONS_KEY);
      if (iconsSaved) {
        unlockedIcons = JSON.parse(iconsSaved);
      } else if (
        Array.isArray(GameState.unlockedIcons) &&
        GameState.unlockedIcons.length > 0
      ) {
        unlockedIcons = GameState.unlockedIcons;
      }
    } catch {
      unlockedIcons = Array.isArray(GameState.unlockedIcons)
        ? GameState.unlockedIcons
        : [];
    }

    // 所持プレイマットをLocalStorage/GameStateから取得
    let ownedPlaymats = [];
    try {
      const playmatsSaved = localStorage.getItem(OWNED_PLAYMATS_KEY);
      if (playmatsSaved) {
        ownedPlaymats = JSON.parse(playmatsSaved);
      } else if (
        Array.isArray(GameState.ownedPlaymats) &&
        GameState.ownedPlaymats.length > 0
      ) {
        ownedPlaymats = GameState.ownedPlaymats;
      }
    } catch {
      ownedPlaymats = Array.isArray(GameState.ownedPlaymats)
        ? GameState.ownedPlaymats
        : [];
    }

    // 解放済みスキンをLocalStorage/GameStateから取得
    let unlockedSkins = [];
    try {
      const skinsSaved = localStorage.getItem(UNLOCKED_SKINS_KEY);
      if (skinsSaved) {
        unlockedSkins = JSON.parse(skinsSaved);
      } else if (
        Array.isArray(GameState.unlockedSkins) &&
        GameState.unlockedSkins.length > 0
      ) {
        unlockedSkins = GameState.unlockedSkins;
      }
    } catch {
      unlockedSkins = Array.isArray(GameState.unlockedSkins)
        ? GameState.unlockedSkins
        : [];
    }

    // 全登録デッキ一覧をLocalStorage/GameStateから取得
    let registeredDecks = [];
    try {
      const decksSaved = localStorage.getItem('mini_card_battle_decks');
      if (decksSaved) {
        registeredDecks = JSON.parse(decksSaved);
      } else if (Array.isArray(GameState.decks) && GameState.decks.length > 0) {
        registeredDecks = GameState.decks;
      }
    } catch {
      registeredDecks = Array.isArray(GameState.decks) ? GameState.decks : [];
    }

    // クイックマッチレートをLocalStorageから取得
    let quickRating = 0;
    try {
      const ratingSaved = localStorage.getItem('mini_card_battle_quick_rating');
      if (ratingSaved) {
        quickRating = Math.max(0, parseInt(ratingSaved, 10) || 0);
      }
    } catch {
      quickRating = 0;
    }

    // 解放済みバトルパスおよび各ポイントをLocalStorageから取得
    let unlockedBattlePasses = [];
    const battlePassPoints = {};
    try {
      const passSaved = localStorage.getItem(
        'mini_card_battle_unlocked_battle_passes'
      );
      if (passSaved) {
        unlockedBattlePasses = JSON.parse(passSaved);
      }
      if (Array.isArray(unlockedBattlePasses)) {
        unlockedBattlePasses.forEach((pId) => {
          if (pId) {
            const rawPts = localStorage.getItem(
              `mini_card_battle_battle_pass_points_${pId}`
            );
            if (rawPts !== null) {
              battlePassPoints[pId] = Math.max(0, parseInt(rawPts, 10) || 0);
            }
          }
        });
      }
    } catch {
      unlockedBattlePasses = [];
    }

    // 解放済みシャインカードをLocalStorage/GameStateから取得
    let unlockedShineCards = [];
    try {
      const shineSaved = localStorage.getItem(UNLOCKED_SHINE_CARDS_KEY);
      if (shineSaved) {
        unlockedShineCards = JSON.parse(shineSaved);
      } else if (GameState.unlockedShineCards) {
        unlockedShineCards = GameState.unlockedShineCards;
      }
    } catch {
      unlockedShineCards = GameState.unlockedShineCards || [];
    }

    // 所持シャインチケット数を取得
    let shineTickets = 0;
    try {
      const ticketsSaved = localStorage.getItem(SHINE_TICKETS_KEY);
      if (ticketsSaved !== null) {
        shineTickets = Math.max(0, parseInt(ticketsSaved, 10) || 0);
      } else if (typeof GameState.shineTickets === 'number') {
        shineTickets = Math.max(0, GameState.shineTickets);
      }
    } catch {
      shineTickets = 0;
    }

    const payload = {
      uuid,
      name,
      icon,
      device_token: deviceToken || null,
      quick_rating: quickRating,
      inventory,
      unlocked_premium_cards: unlockedPremiumCards,
      unlocked_shine_cards: unlockedShineCards,
      shine_tickets: shineTickets,
      unlocked_icons: unlockedIcons,
      unlocked_skins: unlockedSkins,
      owned_playmats: ownedPlaymats,
      unlocked_battle_passes: unlockedBattlePasses,
      battle_pass_points: battlePassPoints,
      registered_decks: registeredDecks,
      ...(shouldIncludeSaveData ? { save_data: saveSnapshot } : {}),
    };

    // Fetch keepalive はブラウザ仕様上 64KB 超過で失敗するため、安全閾値未満時のみ有効化する
    const useKeepalive = keepalive && canUseKeepalivePayload(payload);

    lastSaveSyncTimestamp = Date.now();
    const result = await asyncPost('heartbeat.php', payload, {
      timeout: HEARTBEAT_TIMEOUT_MS,
      keepalive: useKeepalive,
    });

    if (!result) {
      if (trackedSaveSync) {
        markSaveSnapshotFailed(dispatchSeq, !keepalive);
      }
      return false;
    }
    if (result.transferred) {
      const currentUuid = (
        localStorage.getItem('mini_card_battle_uuid') || ''
      ).trim();
      if (currentUuid === uuid) {
        hasPendingSaveSync = false;
        clearSaveSyncFailureState();
      }
      handleDeviceTransferred({ uuid, deviceToken });
      return false;
    }
    if (result.success && !result.bot) {
      if (shouldIncludeSaveData && result.saveSynced !== false) {
        markSaveSnapshotSynced(dispatchSeq, currentSignature, true);
      }
      // 送信成功時にタイムスタンプを記録
      localStorage.setItem(LAST_HEARTBEAT_KEY, String(Date.now()));
      console.log(
        `ハートビート送信成功${result.isNewPlayer ? '（新規プレイヤー登録）' : ''}`
      );
      return true;
    }
    if (result.bot) {
      console.warn(
        'ハートビート送信はbotまたは無効なUser-Agent環境としてサーバー側でスキップされました'
      );
      if (trackedSaveSync && dispatchSeq >= latestFailedDispatchSeq) {
        clearSaveSyncFailureState();
      }
    } else if (trackedSaveSync) {
      if (NON_RETRYABLE_SAVE_SYNC_ERROR_CODES.has(result.errorCode || '')) {
        if (dispatchSeq >= latestFailedDispatchSeq) {
          clearSaveSyncFailureState();
        }
      } else {
        markSaveSnapshotFailed(dispatchSeq, !keepalive);
      }
    }
    return false;
  } catch (err) {
    console.error('ハートビート送信で通信エラーが発生しました:', err);
    if (trackedSaveSync) {
      markSaveSnapshotFailed(dispatchSeq, !keepalive);
    }
    return false;
  } finally {
    isHeartbeatInFlight = false;
    if (trackedSaveSync) {
      finalizeInFlightSaveSync(startedListenerSessionId);
    }
  }
}

/**
 * 引継ぎ用の最新セーブスナップショットのみを軽量エンドポイント（sync_save.php）へ送信します。
 * 公開データ（api/decks/players/{uuid}.json）へは書き込まず、api/saves/{uuid}.json のみを更新することで
 * 個別APIとの2重書き込みおよびペイロードの二重送信を排除します。
 *
 * - スナップショット付きハートビートと共通の未完了カウンタ・リビジョン番号で直列化および前後関係を管理します。
 * - 送信中に通常同期が要求された場合は破棄せず保留し、すべての送信完了後に最新状態を再収集して再予約します。
 * - 一時的な通信障害等で失敗した場合は未同期として保持し、回数上限付きバックオフまたは回線復帰時に再送します。
 *
 * @param {Object} [options={}] - 送信オプション
 * @param {boolean} [options.force=false] - 前回同期から差分がなくても強制送信するか
 * @param {boolean} [options.keepalive=false] - 画面離脱時の keepalive 送信を試行するか（60KB未満時のみ適用）
 * @returns {Promise<boolean>} 送信成功したかどうか
 */
export async function syncSaveSnapshotToServer({
  force = false,
  keepalive = false,
} = {}) {
  if (inFlightSaveSyncCount > 0 && !keepalive) {
    // 送信中に発火した同期要求は破棄せず保留し、全送信完了後に最新差分を再評価する
    hasPendingSaveSync = true;
    return false;
  }
  const startedListenerSessionId = activeListenerSessionId;
  inFlightSaveSyncCount++;
  let dispatchSeq = 0;
  try {
    if (typeof localStorage === 'undefined' || isBotOrAutomatedEnvironment()) {
      return false;
    }

    const uuid = getOrCreateUUID();
    if (!uuid) return false;

    const deviceToken = getOrCreateDeviceToken();
    if (!deviceToken) return false;

    const saveSnapshot = collectLocalSaveSnapshot();
    saveSnapshot.mini_card_battle_uuid = uuid;
    const currentSignature = computeSnapshotSignature(saveSnapshot);

    // 他の未完了送信および未解決の失敗状態がない場合のみ、前回署名一致による省略を行う
    if (
      !force &&
      !hasFailedSaveSync &&
      inFlightSaveSyncCount === 1 &&
      currentSignature &&
      currentSignature === lastSyncedSnapshotSignature
    ) {
      clearSaveSyncFailureState();
      return true;
    }

    dispatchSeq = ++saveSyncDispatchSeq;

    const payload = {
      uuid,
      name: resolvePlayerName(),
      device_token: deviceToken,
      save_data: saveSnapshot,
    };

    const useKeepalive = keepalive && canUseKeepalivePayload(payload);
    lastSaveSyncTimestamp = Date.now();

    const result = await asyncPost('sync_save.php', payload, {
      timeout: HEARTBEAT_TIMEOUT_MS,
      keepalive: useKeepalive,
    });

    if (!result) {
      markSaveSnapshotFailed(dispatchSeq, !keepalive);
      return false;
    }
    if (result.transferred) {
      // 引継ぎ済み端末は送信時 UUID が現行と一致する場合のみ再試行対象から外し、旧端末初期化ハンドラを起動する
      const currentUuid = (
        localStorage.getItem('mini_card_battle_uuid') || ''
      ).trim();
      if (currentUuid === uuid) {
        hasPendingSaveSync = false;
        clearSaveSyncFailureState();
      }
      handleDeviceTransferred({ uuid, deviceToken });
      return false;
    }
    if (result.success && !result.bot) {
      markSaveSnapshotSynced(
        dispatchSeq,
        currentSignature,
        result.saveSynced !== false
      );
      return true;
    }
    if (
      result.bot ||
      NON_RETRYABLE_SAVE_SYNC_ERROR_CODES.has(result.errorCode || '')
    ) {
      if (dispatchSeq >= latestFailedDispatchSeq) {
        clearSaveSyncFailureState();
      }
      return false;
    }

    // サーバー一時エラー（LOCK_FAILED 等）は未同期として保持し再送対象とする
    markSaveSnapshotFailed(dispatchSeq, !keepalive);
    return false;
  } catch (err) {
    console.error('セーブスナップショット同期で通信エラーが発生しました:', err);
    markSaveSnapshotFailed(dispatchSeq, !keepalive);
    return false;
  } finally {
    finalizeInFlightSaveSync(startedListenerSessionId);
  }
}

/**
 * ローカルセーブデータに未同期の差分がある場合のみ、デバウンス付きで sync_save.php へ自動同期します。
 * 連続操作時の過剰なリクエストや公開データ側への2重書き込みを防ぎつつ、常に最新状態を維持します。
 * 通常タイマー発火時にも直前の送信開始時刻（ハートビート含む）から最短間隔（5秒）を再確認し、
 * 未達の場合は残り時間だけ再予約します。
 *
 * @param {Object} [options={}] - 同期オプション
 * @param {boolean} [options.immediate=false] - デバウンスを待たず即時送信するか
 * @param {boolean} [options.keepalive=false] - 画面離脱時の keepalive 送信を行うか
 * @returns {void}
 */
export function scheduleSaveSync({
  immediate = false,
  keepalive = false,
} = {}) {
  if (typeof localStorage === 'undefined' || isBotOrAutomatedEnvironment()) {
    return;
  }

  // 新規の保存契機が発生したため、旧失敗に対するバックオフ待機をリセットして新しい同期を優先する
  saveSyncRetryCount = 0;
  clearSaveSyncRetryTimer();

  const triggerIfDirty = () => {
    saveSyncDebounceTimer = null;
    if (!immediate && !keepalive) {
      const currentElapsed = Date.now() - lastSaveSyncTimestamp;
      if (currentElapsed < SAVE_SYNC_MIN_INTERVAL_MS) {
        const remaining = SAVE_SYNC_MIN_INTERVAL_MS - currentElapsed;
        saveSyncDebounceTimer = setTimeout(triggerIfDirty, remaining);
        return;
      }
    }
    syncSaveSnapshotToServer({ force: false, keepalive });
  };

  if (immediate) {
    if (saveSyncDebounceTimer !== null) {
      clearTimeout(saveSyncDebounceTimer);
      saveSyncDebounceTimer = null;
    }
    triggerIfDirty();
    return;
  }

  if (saveSyncDebounceTimer !== null) {
    clearTimeout(saveSyncDebounceTimer);
  }

  const elapsed = Date.now() - lastSaveSyncTimestamp;
  const delay = Math.max(
    SAVE_SYNC_DEBOUNCE_MS,
    SAVE_SYNC_MIN_INTERVAL_MS - elapsed
  );
  saveSyncDebounceTimer = setTimeout(triggerIfDirty, delay);
}

/**
 * タブ非表示化（visibilitychange）、ページ離脱（pagehide）、およびオンライン復帰（online）時に、
 * 未同期のセーブ差分をサーバーへ自動送信するライフサイクルリスナーを登録します。
 * React の useEffect クリーンアップ互換の解除関数を返します。
 *
 * @returns {() => void} リスナーおよび保留タイマーのクリーンアップ関数
 */
export function setupAutoSaveSyncListeners() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const sessionId = ++listenerSessionSeq;
  activeListenerSessionId = sessionId;

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      scheduleSaveSync({ immediate: true, keepalive: true });
    }
  };

  const handlePageHide = () => {
    scheduleSaveSync({ immediate: true, keepalive: true });
  };

  const handleOnline = () => {
    if (hasFailedSaveSync || hasPendingSaveSync) {
      saveSyncRetryCount = 0;
      clearSaveSyncRetryTimer();
      scheduleSaveSync({ immediate: false, keepalive: false });
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('online', handleOnline);

  return () => {
    if (activeListenerSessionId === sessionId) {
      activeListenerSessionId = null;
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('online', handleOnline);
    if (saveSyncDebounceTimer !== null) {
      clearTimeout(saveSyncDebounceTimer);
      saveSyncDebounceTimer = null;
    }
    clearSaveSyncRetryTimer();
  };
}

/**
 * テスト用に自動セーブ同期スケジューラの内部状態をすべて初期化します。
 *
 * @returns {void}
 */
export function resetSaveSyncSchedulerForTest() {
  if (saveSyncDebounceTimer !== null) {
    clearTimeout(saveSyncDebounceTimer);
    saveSyncDebounceTimer = null;
  }
  clearSaveSyncRetryTimer();
  lastSyncedSnapshotSignature = '';
  lastSaveSyncTimestamp = 0;
  isHeartbeatInFlight = false;
  inFlightSaveSyncCount = 0;
  hasPendingSaveSync = false;
  hasFailedSaveSync = false;
  needsSaveSyncRetrySchedule = false;
  saveSyncRetryCount = 0;
  saveSyncDispatchSeq = 0;
  lastSyncedDispatchSeq = 0;
  latestFailedDispatchSeq = 0;
  activeListenerSessionId = null;
}

/**
 * テスト用に自動セーブ同期スケジューラの内部状態スナップショットを返却します。
 *
 * @returns {{
 *   inFlightSaveSyncCount: number,
 *   hasPendingSaveSync: boolean,
 *   hasFailedSaveSync: boolean,
 *   saveSyncRetryCount: number,
 *   hasDebounceTimer: boolean,
 *   hasRetryTimer: boolean,
 *   lastSaveSyncTimestamp: number,
 *   lastSyncedSnapshotSignature: string
 * }} 現在のスケジューラ内部状態
 */
export function getSaveSyncSchedulerStateForTest() {
  return {
    inFlightSaveSyncCount,
    hasPendingSaveSync,
    hasFailedSaveSync,
    saveSyncRetryCount,
    hasDebounceTimer: saveSyncDebounceTimer !== null,
    hasRetryTimer: saveSyncRetryTimer !== null,
    lastSaveSyncTimestamp,
    lastSyncedSnapshotSignature,
  };
}

/**
 * 現在の共通ポイント所持数を取得する
 * @returns {number} 現在の共通ポイント
 */
export function getCommonPoints() {
  try {
    const raw = localStorage.getItem(COMMON_POINTS_KEY);
    return raw !== null ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

/**
 * 現在の共通ポイント累計数を取得する
 * @returns {number} 累計共通ポイント
 */
export function getCommonTotalPoints() {
  try {
    const raw = localStorage.getItem(COMMON_TOTAL_POINTS_KEY);
    return raw !== null ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

/**
 * 共通ポイントを加算し、LocalStorageに保存してサーバーへ非同期同期する
 * @param {number} amount - 加算する共通ポイント数
 * @returns {{ newPoints: number, newTotalPoints: number }} 更新後のポイント情報
 */
export function addCommonPoints(amount) {
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  if (add === 0) {
    return {
      newPoints: getCommonPoints(),
      newTotalPoints: getCommonTotalPoints(),
    };
  }

  const curPoints = getCommonPoints();
  const curTotal = getCommonTotalPoints();
  const newPoints = curPoints + add;
  const newTotal = curTotal + add;

  localStorage.setItem(COMMON_POINTS_KEY, String(newPoints));
  localStorage.setItem(COMMON_TOTAL_POINTS_KEY, String(newTotal));

  savePointsToServer('update_common_points.php', newPoints, newTotal).catch(
    (e) => {
      console.warn(
        '[CommonPoints] update_common_points server sync failed:',
        e
      );
    }
  );

  return { newPoints, newTotalPoints: newTotal };
}
