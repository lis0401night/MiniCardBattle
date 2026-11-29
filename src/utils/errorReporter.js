/**
 * エラーレポーター
 *
 * クライアントで発生したエラーをサーバーの api/log_error.php へ送信する共通ユーティリティ。
 * レートリミットと重複抑制により、サーバーへの過負荷を防止する。
 */

import { GAME_VERSION } from './constants/config.js';

// --- 定数 ---
/** 1セッション内の最大送信件数 */
const MAX_REPORTS_PER_SESSION = 10;
/** 同一メッセージの再送抑制期間（ミリ秒） */
const DEDUP_INTERVAL_MS = 5 * 60 * 1000;
/** API送信タイムアウト（ミリ秒） */
const SEND_TIMEOUT_MS = 3000;
/** APIエンドポイント */
const ERROR_LOG_ENDPOINT = 'api/log_error.php';

// --- 内部状態 ---
/** 今のセッションで送信した件数 */
let reportCount = 0;
/** 重複抑制用: メッセージ → 最終送信時刻 */
const recentMessages = new Map();

/** switchScreenから通知される現在の画面ID */
let currentScreenId = 'unknown';

/**
 * switchScreen側から現在の画面IDを通知するための関数。
 * gameUtils.js の switchScreen から呼び出される。
 * @param {string} screenId - 画面ID（例: 'screen-battle'）
 */
export function setCurrentScreen(screenId) {
  currentScreenId = screenId;
}

/**
 * 現在の画面IDを取得する。
 * @returns {string} 画面ID
 */
function getCurrentScreen() {
  return currentScreenId;
}

/**
 * プレイヤーのUUIDを取得する（LocalStorageから直接読み取り）。
 * gameUtils.jsのインポート循環を避けるため、直接読み取る。
 * @returns {string} UUID
 */
function getUUID() {
  try {
    return localStorage.getItem('mini_card_battle_uuid') || '';
  } catch {
    return '';
  }
}

/**
 * ResizeObserver のブラウザ仕様による無害なループ通知かどうかを判定する。
 *
 * @param {*} message - 判定対象のエラーメッセージ
 * @returns {boolean} 無害なループ通知であれば true
 */
export function isResizeObserverNotification(message) {
  const str = String(message || '').trim();
  return /^(?:Uncaught\s+(?:Error:\s+|(?:\w+Error:\s+))?)?ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)\.?$/i.test(
    str
  );
}

/**
 * エラーをサーバーに送信する。
 *
 * @param {string} type - エラー種別 ('react_boundary' | 'unhandled_error' | 'unhandled_rejection')
 * @param {string} message - エラーメッセージ
 * @param {string} [stack=''] - スタックトレース
 * @param {Object} [extra={}] - 追加情報（screen等を上書きしたい場合）
 */
export function reportError(type, message, stack = '', extra = {}) {
  try {
    if (isResizeObserverNotification(message)) {
      return;
    }

    // レートリミットチェック
    if (reportCount >= MAX_REPORTS_PER_SESSION) return;

    // 重複抑制: 同一メッセージを短期間に何度も送信しない
    const msgKey = `${type}:${message}`;
    const lastSent = recentMessages.get(msgKey);
    const now = Date.now();
    if (lastSent && now - lastSent < DEDUP_INTERVAL_MS) return;

    // 送信カウント・重複記録を更新
    reportCount++;
    recentMessages.set(msgKey, now);

    // 古い重複記録をクリーンアップ（メモリリーク防止）
    if (recentMessages.size > 50) {
      for (const [key, time] of recentMessages) {
        if (now - time > DEDUP_INTERVAL_MS) recentMessages.delete(key);
      }
    }

    const payload = {
      type,
      message: String(message).substring(0, 2000),
      stack: String(stack || '').substring(0, 3000),
      uuid: getUUID(),
      screen: extra.screen || getCurrentScreen(),
      gameVersion: GAME_VERSION || '',
      userAgent: navigator.userAgent || '',
    };

    // fire-and-forget: 送信失敗してもゲームに影響を与えない
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

    fetch(ERROR_LOG_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true, // 画面遷移やアンマウント後も送信を完了させる
      signal: controller.signal,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timeoutId));
  } catch {
    // エラーレポーター自体のエラーは完全に無視する（二次障害防止）
  }
}

/**
 * LocalStorage のメタ統計情報（キー数・総文字数）を安全に計測する。
 * セーブデータ本文や個人情報は一切含めず、容量超過やストレージ異常の診断のみに使用する。
 *
 * @returns {{ keyCount: number, totalChars: number, storageError?: string }} メタ統計情報
 */
export function getLocalStorageStats() {
  try {
    if (typeof localStorage === 'undefined') {
      return { keyCount: 0, totalChars: 0, storageError: 'unavailable' };
    }
    let totalChars = 0;
    const keyCount = localStorage.length;
    for (let i = 0; i < keyCount; i++) {
      const k = localStorage.key(i);
      if (k) {
        totalChars += k.length;
        const v = localStorage.getItem(k);
        if (typeof v === 'string') {
          totalChars += v.length;
        }
      }
    }
    return { keyCount, totalChars };
  } catch (err) {
    return {
      keyCount: -1,
      totalChars: -1,
      storageError: err?.name || String(err),
    };
  }
}

/**
 * LocalStorage の書き込み・削除に失敗または未反映となった際に、
 * 個人セーブ内容を含まない診断メタ情報のみを既存の reportError 経由でサーバーへ記録する。
 *
 * @param {'set'|'remove'} operation - 失敗した操作種別
 * @param {string} key - 対象の LocalStorage キー名
 * @param {Object} [detail={}] - 診断補助情報
 * @param {unknown} [detail.error] - 発生した例外オブジェクト
 * @param {string} [detail.reason] - 失敗理由（例: 'exception', 'verify_mismatch', 'still_exists'）
 * @param {string|number|null} [detail.expected] - 期待値（数値や長さ等の非機密値）
 * @param {string|number|null} [detail.actual] - 実測値（数値や長さ等の非機密値）
 * @param {string} [detail.screen] - 発生画面ID（省略時は現在の画面ID）
 * @returns {void}
 */
export function reportStorageFailure(operation, key, detail = {}) {
  try {
    const err = detail?.error;
    const reason = detail?.reason || (err ? 'exception' : 'unknown');
    const errorName = err?.name || '';
    const errorMessage = err?.message || (err ? String(err) : '');
    const stats = getLocalStorageStats();

    const summaryMessage = `localStorage.${operation} failed (${reason}) for ${key}${errorName ? `: ${errorName}` : ''}`;
    const diagnosticPayload = JSON.stringify({
      operation,
      key,
      reason,
      errorName,
      errorMessage: errorMessage.substring(0, 300),
      expected: detail?.expected ?? null,
      actual: detail?.actual ?? null,
      keyCount: stats.keyCount,
      totalChars: stats.totalChars,
      storageError: stats.storageError || null,
      isStandalonePwa:
        typeof window !== 'undefined' &&
        (window.navigator?.standalone === true ||
          window.matchMedia?.('(display-mode: standalone)')?.matches === true),
    });

    reportError(
      `storage_${operation}_failed`,
      summaryMessage,
      diagnosticPayload,
      detail?.screen ? { screen: detail.screen } : {}
    );
  } catch {
    // 診断ログ送信の失敗でゲーム処理へ影響させない
  }
}

/**
 * index.html のインラインスクリプトから呼び出すための軽量送信関数。
 * モジュール読み込み完了後に window に公開される。
 */
export function installGlobalErrorReporter() {
  window.__reportError = reportError;
}
