/**
 * @file dataTransfer.js
 * ワンタイム引継ぎコード方式（8桁ID＋6桁パスワード）によるデータ引継ぎ、
 * ローカルセーブスナップショットの収集・ロールバック付き復元、および
 * 世代トークン不一致（別端末移行済み）検知時の旧端末初期化処理を提供するモジュール。
 */

import { t } from '../i18n/index.js';
import {
  DECKS_BACKUP_KEY,
  DECKS_KEY,
  DEVICE_TOKEN_KEY,
  GAME_KEY_PREFIX,
  TRANSFER_EXCLUDED_KEYS,
} from '../utils/constants/config.js';
import { asyncPost } from '../utils/fetch.js';
import { getOrCreateUUID, resolvePlayerName } from '../utils/gameUtils.js';
import { showAlertModal } from './uiModals.js';

/** 引継ぎ関連 API 通信のタイムアウト時間 (ms) */
const TRANSFER_API_TIMEOUT_MS = 12000;

/** 引継ぎIDの正規桁数 */
export const TRANSFER_ID_LENGTH = 8;

/** 引継ぎパスワードの正規桁数 */
export const TRANSFER_PASSWORD_LENGTH = 6;

/** 引継ぎID・パスワードに使用する視認性重視の許可文字セット（0/O, 1/I/L 除外） */
const TRANSFER_CODE_ALPHABET_REGEX = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]+$/;

/** LocalStorage キーの許可パターン（サーバー側 sanitizeSaveSnapshot と一致させる） */
const SAFE_SAVE_KEY_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

/** iOS / Safari PWA の SQLite 永続化フラッシュ完了待機時間 (ms) */
const PWA_STORAGE_FLUSH_WAIT_MS = 1200;

/** 完了モーダル表示から自動リロードまでの待機時間 (ms) */
const RELOAD_AFTER_DONE_DELAY_MS = 800;

/** 同一ブラウザ複数タブ間での復元書き込みと旧世代初期化を直列化する Web Locks 名 */
const TRANSFER_STORAGE_LOCK_NAME = 'mini_card_battle_transfer_storage';

/** 旧端末移行済み検知ハンドラの多重発火を防止するガードフラグ */
let isHandlingDeviceTransfer = false;

/**
 * ユーザー入力の引継ぎIDから空白・ハイフンを除去し、大文字へ正規化します。
 *
 * @param {string|number|null|undefined} rawId - 入力された引継ぎID
 * @returns {string} 正規化済みの英大文字文字列
 */
export function normalizeTransferIdInput(rawId) {
  if (rawId === null || rawId === undefined) return '';
  return String(rawId)
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

/**
 * ユーザー入力の引継ぎパスワードから空白を除去し、大文字へ正規化します。
 *
 * @param {string|number|null|undefined} rawPassword - 入力されたパスワード
 * @returns {string} 正規化済みの英大文字文字列
 */
export function normalizeTransferPasswordInput(rawPassword) {
  if (rawPassword === null || rawPassword === undefined) return '';
  return String(rawPassword).replace(/\s+/g, '').toUpperCase();
}

/**
 * 正規化済み引継ぎIDが形式要件（8桁・許可アルファベット）を満たすかを検証します。
 *
 * @param {string} rawId - 検証対象の引継ぎID
 * @returns {boolean} 妥当な形式であれば true
 */
export function isValidTransferIdFormat(rawId) {
  const normalized = normalizeTransferIdInput(rawId);
  return (
    normalized.length === TRANSFER_ID_LENGTH &&
    TRANSFER_CODE_ALPHABET_REGEX.test(normalized)
  );
}

/**
 * 正規化済み引継ぎパスワードが形式要件（6桁・許可アルファベット）を満たすかを検証します。
 *
 * @param {string} rawPassword - 検証対象のパスワード
 * @returns {boolean} 妥当な形式であれば true
 */
export function isValidTransferPasswordFormat(rawPassword) {
  const normalized = normalizeTransferPasswordInput(rawPassword);
  return (
    normalized.length === TRANSFER_PASSWORD_LENGTH &&
    TRANSFER_CODE_ALPHABET_REGEX.test(normalized)
  );
}

/**
 * 8桁の引継ぎIDを視認しやすい XXXX-XXXX 形式へ整形します。
 *
 * @param {string} rawId - 引継ぎID
 * @returns {string} ハイフン区切りの表示文字列
 */
export function formatTransferIdDisplay(rawId) {
  const normalized = normalizeTransferIdInput(rawId);
  if (normalized.length === TRANSFER_ID_LENGTH) {
    return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

/** 端末世代トークンの有効形式（32〜128桁の16進数文字列） */
const DEVICE_TOKEN_REGEX = /^[a-f0-9]{32,128}$/i;

/**
 * 暗号論的に安全な 64桁16進数の端末世代トークン（deviceToken）をクライアント側で生成します。
 * Web Crypto API が利用できない環境では Math.random によるフォールバック生成を行います。
 *
 * @returns {string} 64桁の小文字16進数トークン
 */
export function generateClientDeviceToken() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let token = '';
  for (let i = 0; i < 64; i++) {
    token += Math.floor(Math.random() * 16).toString(16);
  }
  return token;
}

/**
 * LocalStorage から端末世代トークン（deviceToken）を安全に取得します。
 *
 * @param {Storage|null} [storage] - 使用するストレージ（省略時はブラウザの localStorage）
 * @returns {string} 保存済みトークン（未保存・形式不正時は空文字）
 */
export function getStoredDeviceToken(
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  if (!storage) return '';
  try {
    const val = storage.getItem(DEVICE_TOKEN_KEY);
    if (typeof val !== 'string') return '';
    const trimmed = val.trim().toLowerCase();
    return DEVICE_TOKEN_REGEX.test(trimmed) ? trimmed : '';
  } catch {
    return '';
  }
}

/**
 * 端末世代トークン（deviceToken）を LocalStorage から取得し、未保存の場合は
 * サーバー通信前にクライアント側で新規生成・永続化して返却します。
 * これにより初回通信途中切れ時のトークン欠落を防ぎ、サーバー側の空トークン許可を完全に不要化します。
 *
 * @param {Storage|null} [storage] - 使用するストレージ（省略時はブラウザの localStorage）
 * @returns {string} 有効な端末世代トークン（ストレージ利用不可時は空文字）
 */
export function getOrCreateDeviceToken(
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  const existing = getStoredDeviceToken(storage);
  if (existing) return existing;
  if (!storage) return '';
  const created = generateClientDeviceToken();
  return saveDeviceToken(created, storage) ? created : '';
}

/**
 * 端末世代トークン（deviceToken）を LocalStorage へ保存します。
 *
 * @param {string} token - 保存するトークン文字列（32〜128桁の16進数）
 * @param {Storage|null} [storage] - 使用するストレージ（省略時はブラウザの localStorage）
 * @returns {boolean} 保存成功時は true
 */
export function saveDeviceToken(
  token,
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  if (!storage || typeof token !== 'string') return false;
  const trimmed = token.trim().toLowerCase();
  if (!DEVICE_TOKEN_REGEX.test(trimmed)) return false;
  try {
    storage.setItem(DEVICE_TOKEN_KEY, trimmed);
    return true;
  } catch (e) {
    console.warn('[dataTransfer] deviceToken の保存に失敗しました:', e);
    return false;
  }
}

/**
 * LocalStorage から引継ぎ・常時保存対象の全ゲームデータ（mini_card_battle_*）を収集します。
 * 一時・認証系メタキー（TRANSFER_EXCLUDED_KEYS）は除外し、キー順を安定化させて返却します。
 *
 * @param {Storage|null} [storage] - 対象ストレージ（省略時はブラウザの localStorage）
 * @returns {Record<string, string>} セーブスナップショット連想配列
 */
export function collectLocalSaveSnapshot(
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  const snapshot = {};
  if (!storage) return snapshot;

  try {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (
        typeof key === 'string' &&
        key.startsWith(GAME_KEY_PREFIX) &&
        SAFE_SAVE_KEY_REGEX.test(key) &&
        !TRANSFER_EXCLUDED_KEYS.includes(key)
      ) {
        keys.push(key);
      }
    }
    keys.sort();
    for (const key of keys) {
      const val = storage.getItem(key);
      if (typeof val === 'string') {
        snapshot[key] = val;
      }
    }
  } catch (e) {
    console.warn(
      '[dataTransfer] セーブスナップショットの収集に失敗しました:',
      e
    );
  }
  return snapshot;
}

/**
 * スナップショットの差分検知に使用する決定的な署名文字列を生成します。
 *
 * @param {Record<string, string>} snapshot - collectLocalSaveSnapshot() の戻り値
 * @returns {string} 安定した JSON シリアライズ文字列
 */
export function computeSnapshotSignature(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return '';
  try {
    return JSON.stringify(snapshot);
  } catch {
    return '';
  }
}

/**
 * 端末内の全ゲームデータ（mini_card_battle_*）を削除し、iOS / Safari PWA 向けに
 * ストレージのフラッシュを促進します。
 *
 * @param {Storage|null} [storage] - 対象ストレージ（省略時はブラウザの localStorage）
 * @returns {void}
 */
export function clearAllLocalGameData(
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  if (!storage) return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (typeof key === 'string' && key.startsWith(GAME_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => storage.removeItem(key));

    // iOS / Safari PWA の SQLite へ削除を即時コミットさせるためのダミーI/O
    storage.setItem('mini_card_battle_last_write_t', String(Date.now()));
    storage.getItem('mini_card_battle_last_write_t');
    storage.removeItem('mini_card_battle_last_write_t');
  } catch (e) {
    console.error(
      '[dataTransfer] ローカルデータ初期化中にエラーが発生しました:',
      e
    );
  }
}

/**
 * Web Locks API が利用可能な環境で、同一ブラウザ複数タブ間のセーブ復元書き込みと
 * 旧世代初期化処理を同一ロック名で直列化実行します。
 * Web Locks 非対応環境やロック取得不可時はフォールバックとしてそのまま実行します。
 *
 * @template T
 * @param {() => T | Promise<T>} task - 排他区間内で実行する処理
 * @returns {Promise<T>} 処理結果
 */
async function runWithTransferStorageLock(task) {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    try {
      return await navigator.locks.request(TRANSFER_STORAGE_LOCK_NAME, () =>
        task()
      );
    } catch (lockErr) {
      // task 自体が投げた例外は呼び出し元へそのまま伝播し、ロック機構固有のエラーのみフォールバック
      if (
        !lockErr ||
        (lockErr.name !== 'SecurityError' &&
          lockErr.name !== 'NotSupportedError' &&
          lockErr.name !== 'AbortError')
      ) {
        throw lockErr;
      }
    }
  }
  return await task();
}

/**
 * サーバーから「別端末へ移行済み（transferred: true）」を受信した際の共通ハンドラです。
 * リクエスト送信時の UUID・端末トークンと現在の LocalStorage 内容をタブ間排他ロック下で照合し、
 * 別タブで既に新世代セーブへ復元済みの場合は復元データを削除せず安全にスキップします。
 * 一致した場合のみ移行元端末のデータを即時初期化した上で案内モーダルを表示し再起動します。
 *
 * @param {object} [requestContext={}] - 送信時資格情報とテスト用ストレージ指定
 * @param {string} [requestContext.uuid] - リクエスト送信時に使用した UUID
 * @param {string} [requestContext.deviceToken] - リクエスト送信時に使用した端末世代トークン
 * @param {Storage|null} [requestContext.storage] - 対象ストレージ（省略時はブラウザの localStorage）
 * @returns {boolean|Promise<boolean>} 初期化を実行した場合は true、別世代切替済み等でスキップした場合は false
 */
export function handleDeviceTransferred(requestContext = {}) {
  if (isHandlingDeviceTransfer) return false;

  const storage =
    requestContext?.storage !== undefined
      ? requestContext.storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
  const expectedUuid =
    typeof requestContext?.uuid === 'string' ? requestContext.uuid.trim() : '';
  const expectedToken =
    typeof requestContext?.deviceToken === 'string'
      ? requestContext.deviceToken.trim().toLowerCase()
      : '';

  /**
   * 現在のストレージが送信時と同じ旧世代アカウントである場合のみ初期化と再起動を実行する。
   *
   * @returns {boolean} 初期化を実行した場合は true、別世代へ切替済みなら false
   */
  const executeIfStillMatching = () => {
    if (isHandlingDeviceTransfer) return false;

    if (storage && (expectedUuid !== '' || expectedToken !== '')) {
      try {
        const currentUuid = (
          storage.getItem('mini_card_battle_uuid') || ''
        ).trim();
        const currentToken = getStoredDeviceToken(storage);

        if (expectedUuid !== '' && currentUuid !== expectedUuid) {
          return false;
        }
        if (expectedToken !== '' && currentToken !== expectedToken) {
          return false;
        }
      } catch {
        // ストレージ読み取り不可時は安全側へ倒し誤削除を回避する
        return false;
      }
    }

    isHandlingDeviceTransfer = true;

    // モーダル無視でのタスクキル・オフライン再起動による旧データ残存を防ぐため先行削除する
    clearAllLocalGameData(storage);

    const reloadApp = () => {
      if (
        typeof location !== 'undefined' &&
        typeof location.reload === 'function'
      ) {
        location.reload();
      }
    };

    try {
      showAlertModal(t('modes:services.data.transferredNotice'), reloadApp);
    } catch {
      reloadApp();
    }
    return true;
  };

  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks
      .request(TRANSFER_STORAGE_LOCK_NAME, () => executeIfStillMatching())
      .catch(() => executeIfStillMatching());
  }

  return executeIfStillMatching();
}

/**
 * テスト用に旧端末移行済みハンドラの多重発火ガード状態をリセットします。
 *
 * @returns {void}
 */
export function resetTransferHandlerGuardForTest() {
  isHandlingDeviceTransfer = false;
}

/**
 * サーバーから受信した復元用セーブデータを、失敗時ロールバック保護付きで LocalStorage へ一括適用します。
 *
 * @param {Record<string, string>} saveData - 復元するキー・値の連想配列
 * @param {string} uuid - 復元対象の正規プレイヤー UUID
 * @param {string} newDeviceToken - 引継ぎ成立時にサーバーが新規発行した端末世代トークン
 * @param {Storage|null} [storage] - 対象ストレージ（省略時はブラウザの localStorage）
 * @returns {number} 書き込んだセーブエントリ件数
 * @throws {Error} 入力データ不正またはストレージ書き込み失敗時（旧データは自動ロールバック）
 */
export function applyRestoredSaveData(
  saveData,
  uuid,
  newDeviceToken,
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  if (!storage) {
    throw new Error('LocalStorage is unavailable.');
  }
  if (!saveData || typeof saveData !== 'object' || Array.isArray(saveData)) {
    throw new Error('Invalid restored save data.');
  }
  if (typeof uuid !== 'string' || uuid.trim().length < 10) {
    throw new Error('Invalid restored UUID.');
  }
  if (
    typeof newDeviceToken !== 'string' ||
    !DEVICE_TOKEN_REGEX.test(newDeviceToken.trim())
  ) {
    throw new Error('Invalid restored device token.');
  }

  // 書き込み前にすべてのエントリを事前検証・ステージング
  const validatedEntries = [];
  for (const [key, value] of Object.entries(saveData)) {
    if (
      typeof key !== 'string' ||
      !key.startsWith(GAME_KEY_PREFIX) ||
      !SAFE_SAVE_KEY_REGEX.test(key)
    ) {
      throw new Error(`Invalid save entry key: ${key}`);
    }
    if (TRANSFER_EXCLUDED_KEYS.includes(key)) {
      continue;
    }
    if (value === null || value === undefined) {
      continue;
    }
    validatedEntries.push([key, String(value)]);
  }

  if (validatedEntries.length === 0) {
    throw new Error('Restored save data is empty.');
  }

  // 既存データをメモリへ完全退避（書き込み中の容量超過等の障害時にロールバック復元するため）
  const previousEntries = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (typeof key === 'string' && key.startsWith(GAME_KEY_PREFIX)) {
      const prevVal = storage.getItem(key);
      if (prevVal !== null) {
        previousEntries.push([key, prevVal]);
      }
    }
  }

  try {
    previousEntries.forEach(([key]) => storage.removeItem(key));

    validatedEntries.forEach(([key, val]) => {
      storage.setItem(key, val);
    });

    // UUID および新端末世代トークンをサーバー返却の正規値で確実に設定
    storage.setItem('mini_card_battle_uuid', uuid.trim());
    storage.setItem(DEVICE_TOKEN_KEY, newDeviceToken.trim().toLowerCase());

    // 通常デッキが存在する場合は、デッキ破損保護バックアップキーも同時復元する
    const restoredDecks = storage.getItem(DECKS_KEY);
    if (restoredDecks) {
      storage.setItem(DECKS_BACKUP_KEY, restoredDecks);
    }

    // iOS / Safari PWA の SQLite データベースへ強制コミット・フラッシュを促すためのダミーI/O
    storage.setItem('mini_card_battle_last_write_t', String(Date.now()));
    storage.getItem('mini_card_battle_last_write_t');
    storage.removeItem('mini_card_battle_last_write_t');

    return validatedEntries.length;
  } catch (err) {
    // 失敗時は中途半端な書き込みを破棄し、退避していた旧データを全復元
    try {
      const currentKeys = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (typeof key === 'string' && key.startsWith(GAME_KEY_PREFIX)) {
          currentKeys.push(key);
        }
      }
      currentKeys.forEach((key) => storage.removeItem(key));
      previousEntries.forEach(([key, val]) => storage.setItem(key, val));
    } catch (rollbackErr) {
      console.error(
        '[dataTransfer] ロールバック復元にも失敗しました:',
        rollbackErr
      );
    }
    throw err;
  }
}

/**
 * 現在のセーブデータをサーバーへ確定保存し、ワンタイム引継ぎコード（8桁ID＋6桁パスワード）を発行します。
 *
 * @returns {Promise<{
 *   success: boolean,
 *   transferId?: string,
 *   rawTransferId?: string,
 *   password?: string,
 *   expiresAt?: number,
 *   summary?: Object,
 *   transferred?: boolean,
 *   errorCode?: string,
 *   error?: string
 * }>} 発行結果オブジェクト
 */
export async function createTransferCode() {
  const uuid = getOrCreateUUID();
  const deviceToken = getOrCreateDeviceToken();
  const saveData = collectLocalSaveSnapshot();
  saveData.mini_card_battle_uuid = uuid;

  const result = await asyncPost(
    'create_transfer_code.php',
    {
      uuid,
      name: resolvePlayerName(),
      device_token: deviceToken,
      save_data: saveData,
    },
    { timeout: TRANSFER_API_TIMEOUT_MS }
  );

  if (result?.transferred) {
    handleDeviceTransferred({ uuid, deviceToken });
    return {
      success: false,
      transferred: true,
      errorCode: 'TRANSFERRED',
      error: result.error || 'Transferred',
    };
  }

  return (
    result || {
      success: false,
      errorCode: 'NETWORK_ERROR',
      error: 'Empty server response',
    }
  );
}

/**
 * 引継ぎIDとパスワードをサーバーへ照合し、コードを消費せずに復元対象データのプレビュー情報を取得します。
 *
 * @param {string} transferId - 入力された引継ぎID
 * @param {string} password - 入力されたパスワード
 * @returns {Promise<{
 *   success: boolean,
 *   transferId?: string,
 *   summary?: { playerName: string, cardSpeciesCount: number, totalCardCount: number, deckCount: number },
 *   updatedAt?: number,
 *   expiresAt?: number,
 *   remainingAttempts?: number,
 *   errorCode?: string,
 *   error?: string
 * }>} プレビュー結果
 */
export async function previewTransferCode(transferId, password) {
  const normalizedId = normalizeTransferIdInput(transferId);
  const normalizedPassword = normalizeTransferPasswordInput(password);

  const result = await asyncPost(
    'preview_transfer_code.php',
    {
      transferId: normalizedId,
      password: normalizedPassword,
    },
    { timeout: TRANSFER_API_TIMEOUT_MS }
  );

  return (
    result || {
      success: false,
      errorCode: 'NETWORK_ERROR',
      error: 'Empty server response',
    }
  );
}

/**
 * 引継ぎ確定リクエストの再試行識別子（claimRequestId）を生成します。
 * 引継ぎ確定直後の応答ロスト時に、同一移行先からの再試行に限り確定済み結果を安全に再取得するために使用します。
 *
 * @returns {string} 64桁の小文字16進数識別子
 */
export function generateClaimRequestId() {
  return generateClientDeviceToken();
}

/**
 * 引継ぎIDとパスワードを消費してサーバーからセーブデータを取得・復元し、
 * iOS / Safari PWA 向けのフラッシュ待機を経てアプリを再起動します。
 *
 * @param {string} transferId - 確認済み引継ぎID
 * @param {string} password - 確認済みパスワード
 * @param {(phase: 'writing' | 'done') => void} [onProgress] - 進行状態コールバック
 * @param {string} [claimRequestId=''] - 応答ロスト時の冪等再取得に使用する再試行識別子
 * @returns {Promise<{
 *   success: boolean,
 *   remainingAttempts?: number,
 *   errorCode?: string,
 *   error?: string
 * }>} 復元処理結果
 */
export async function claimTransferCode(
  transferId,
  password,
  onProgress,
  claimRequestId = ''
) {
  const normalizedId = normalizeTransferIdInput(transferId);
  const normalizedPassword = normalizeTransferPasswordInput(password);
  const normalizedRequestId =
    typeof claimRequestId === 'string' &&
    DEVICE_TOKEN_REGEX.test(claimRequestId.trim())
      ? claimRequestId.trim().toLowerCase()
      : generateClaimRequestId();

  const result = await asyncPost(
    'claim_transfer_code.php',
    {
      transferId: normalizedId,
      password: normalizedPassword,
      claimRequestId: normalizedRequestId,
    },
    { timeout: TRANSFER_API_TIMEOUT_MS }
  );

  if (!result || !result.success) {
    return (
      result || {
        success: false,
        errorCode: 'NETWORK_ERROR',
        error: 'Empty server response',
      }
    );
  }

  onProgress?.('writing');

  // 他タブの旧世代 transferred 応答による誤削除と競合しないようタブ間排他ロック下で復元を書き込む
  await runWithTransferStorageLock(() => {
    applyRestoredSaveData(result.saveData, result.uuid, result.deviceToken);
  });

  // iOS / Safari PWA の非同期ディスクフラッシュ完了を確実に待つため、
  // 書き込み中通知を表示した状態で 1200ms 待機してから完了通知 → 800ms 後に再起動する
  try {
    if (typeof showAlertModal === 'function') {
      showAlertModal(t('modes:services.data.transferWriting'));
    }
  } catch (error) {
    console.warn('引継ぎ書き込み中モーダルの表示に失敗しました:', error);
  }

  await new Promise((resolve) => {
    setTimeout(() => {
      try {
        onProgress?.('done');
        if (typeof showAlertModal === 'function') {
          showAlertModal(t('modes:services.data.transferDone'));
        }
      } catch (error) {
        console.warn('引継ぎ完了の表示に失敗しました:', error);
      } finally {
        setTimeout(() => {
          resolve();
          if (
            typeof location !== 'undefined' &&
            typeof location.reload === 'function'
          ) {
            location.reload();
          }
        }, RELOAD_AFTER_DONE_DELAY_MS);
      }
    }, PWA_STORAGE_FLUSH_WAIT_MS);
  });

  return { success: true };
}

/**
 * 発行した引継ぎID・パスワード・有効期限をクリップボードへコピーします。
 * navigator.clipboard が利用不可な環境（非 HTTPS 等）では一時 textarea によるフォールバックを行います。
 *
 * @param {string} text - コピーする整形済みテキスト
 * @returns {Promise<boolean>} コピーに成功した場合は true
 */
export async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 権限拒否・非HTTPS環境時はフォールバックへ進む
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
