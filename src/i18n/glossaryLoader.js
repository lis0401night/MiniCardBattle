/**
 * Mini Card Battle - Glossary (EN) Lazy Loader
 *
 * 英語版用語集（全3カテゴリ・52用語）を英語モードで用語集画面を開く際のみ
 * Vite 動的インポートで遅延ロードするモジュール。
 * 日本語モード時は一切ロードされないため初期バンドルおよび通信量への影響はゼロ。
 */
import { GLOSSARY_DATA } from '../utils/constants/glossary.js';

/** @type {Array<{ category: string, terms: Array<{ term: string, description: string }> }>|null} */
let loadedGlossaryEn = null;

/** @type {Promise<Array<{ category: string, terms: Array<{ term: string, description: string }> }>|null>|null} */
let loadingPromise = null;

/**
 * 英語版用語集データを動的インポートで遅延ロードする（多重ロード防止付き）。
 *
 * @returns {Promise<Array<{ category: string, terms: Array<{ term: string, description: string }> }>|null>} ロード済み英語版用語集配列（失敗時は null）
 */
export async function ensureGlossaryEnLoaded() {
  if (loadedGlossaryEn) {
    return loadedGlossaryEn;
  }
  if (!loadingPromise) {
    loadingPromise = import('../locales/en/glossary.js')
      .then((mod) => {
        const data = mod?.default || mod || null;
        loadedGlossaryEn = Array.isArray(data) ? data : null;
        return loadedGlossaryEn;
      })
      .catch((err) => {
        console.warn('[i18n] Failed to lazy-load EN glossary:', err);
        loadingPromise = null;
        return null;
      });
  }
  return loadingPromise;
}

/**
 * ロード済みの英語版用語集データを同期的に取得する。
 *
 * @returns {Array<{ category: string, terms: Array<{ term: string, description: string }> }>|null} キャッシュ済み英語版配列、未ロード時は null
 */
export function getLoadedGlossaryEn() {
  return loadedGlossaryEn;
}

/**
 * 指定言語に応じた用語集配列を取得する。
 * 英語モードかつロード済みの場合は英語版配列を返し、それ以外（日本語または未ロード時）は正本 GLOSSARY_DATA を返す。
 *
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @returns {Array<{ category: string, terms: Array<{ term: string, description: string }> }>} 表示用用語集データ配列
 */
export function getLocalizedGlossaryData(useEn = false) {
  if (useEn && Array.isArray(loadedGlossaryEn)) {
    return loadedGlossaryEn;
  }
  return GLOSSARY_DATA;
}
