/**
 * Mini Card Battle - Internationalization (i18n) Core Module
 *
 * i18next / react-i18next を基盤とし、React コンポーネント内（useI18n）および
 * Pure JS ロジック層（t / tSegments / getCurrentLanguage）の双方から
 * 同期的に利用できる多言語化コアモジュールを提供します。
 */
import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { ensureCharacterDialoguesEnLoaded } from './characterDialoguesLoader.js';

import commonJa from '../locales/ja/common.json' with { type: 'json' };
import uiJa from '../locales/ja/ui.json' with { type: 'json' };
import screensJa from '../locales/ja/screens.json' with { type: 'json' };
import battleJa from '../locales/ja/battle.json' with { type: 'json' };
import tutorialJa from '../locales/ja/tutorial.json' with { type: 'json' };
import exchangeJa from '../locales/ja/exchange.json' with { type: 'json' };
import modesJa from '../locales/ja/modes.json' with { type: 'json' };
import rulesJa from '../locales/ja/rules.json' with { type: 'json' };
import commonEn from '../locales/en/common.json' with { type: 'json' };
import uiEn from '../locales/en/ui.json' with { type: 'json' };
import screensEn from '../locales/en/screens.json' with { type: 'json' };
import battleEn from '../locales/en/battle.json' with { type: 'json' };
import tutorialEn from '../locales/en/tutorial.json' with { type: 'json' };
import exchangeEn from '../locales/en/exchange.json' with { type: 'json' };
import modesEn from '../locales/en/modes.json' with { type: 'json' };
import rulesEn from '../locales/en/rules.json' with { type: 'json' };
import cardsEn from '../locales/en/cards.json' with { type: 'json' };
import cardFlavorsEn from '../locales/en/cardFlavors.json' with { type: 'json' };
import skillsEn from '../locales/en/skills.json' with { type: 'json' };
import skillDescsEn from '../locales/en/skillDescs.json' with { type: 'json' };
import leaderSkillsEn from '../locales/en/leaderSkills.json' with { type: 'json' };
import leaderSkillDescsEn from '../locales/en/leaderSkillDescs.json' with { type: 'json' };
import charactersEn from '../locales/en/characters.json' with { type: 'json' };
import skinsEn from '../locales/en/skins.json' with { type: 'json' };
import statusesEn from '../locales/en/statuses.json' with { type: 'json' };
import statusDescsEn from '../locales/en/statusDescs.json' with { type: 'json' };
import achievementsEn from '../locales/en/achievements.json' with { type: 'json' };
import characterProfilesEn from '../locales/en/characterProfiles.json' with { type: 'json' };

/** localStorage に保存する言語設定キー（既存セーブデータとは完全独立） */
export const LANGUAGE_STORAGE_KEY = 'mini_card_battle_lang';

/** サポート対象言語の一覧 */
export const SUPPORTED_LANGUAGES = Object.freeze(['ja', 'en']);

/** デフォルト言語 */
export const DEFAULT_LANGUAGE = 'ja';

/**
 * ブラウザ言語に基づく初回自動英語切替を有効にするかどうかのフィーチャーフラグ。
 * true の場合、未保存ユーザー（localStorage 未設定・?lang 未指定）の初回アクセス時に
 * 日本語ブラウザなら 'ja'、それ以外の海外ブラウザなら 'en' を自動選択する。
 */
export const ENABLE_AUTO_LANGUAGE_DETECTION = true;

/**
 * 言語変更時の購読リスナー集合（Pure JS 層やレガシーフックとの同期用）
 * @type {Set<(lang: string) => void>}
 */
const languageChangeListeners = new Set();

/**
 * 遅延ロード済み名前空間のキャッシュ（`${lang}:${namespace}`）
 * @type {Set<string>}
 */
const loadedDynamicNamespaces = new Set();

/**
 * 入力文字列をサポート言語コード（'ja' | 'en'）へ正規化する。
 *
 * @param {string|null|undefined} rawLang - 言語文字列（例: 'en-US', 'ja-JP', 'en'）
 * @returns {'ja'|'en'|null} 正規化済み言語コード。非対応の場合は null
 */
export function normalizeLanguageCode(rawLang) {
  if (typeof rawLang !== 'string') return null;
  const lower = rawLang.trim().toLowerCase();
  if (!lower) return null;
  if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return null;
}

/**
 * 初回起動時の言語コードを優先順位に従って解決する。
 * 優先順位:
 * 1. URL クエリパラメータ（?lang=en / ?lang=ja）
 * 2. localStorage 保存値（mini_card_battle_lang）
 * 3. ブラウザ言語自動判定（ENABLE_AUTO_LANGUAGE_DETECTION === true 時のみ）
 * 4. DEFAULT_LANGUAGE（'ja'）
 *
 * @returns {'ja'|'en'} 解決された初期言語コード
 */
export function resolveInitialLanguage() {
  try {
    if (typeof window !== 'undefined' && window.location?.search) {
      const params = new URLSearchParams(window.location.search);
      const queryLang = normalizeLanguageCode(params.get('lang'));
      if (queryLang) return queryLang;
    }
  } catch {
    // URLSearchParams 利用不可・不正クエリ時は安全にフォールバック
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const savedLang = normalizeLanguageCode(
        localStorage.getItem(LANGUAGE_STORAGE_KEY)
      );
      if (savedLang) return savedLang;
    }
  } catch {
    // localStorage 読み取り失敗時は安全にフォールバック
  }

  if (ENABLE_AUTO_LANGUAGE_DETECTION) {
    try {
      if (typeof navigator !== 'undefined') {
        const browserLang =
          navigator.language ||
          (Array.isArray(navigator.languages) ? navigator.languages[0] : '');
        if (typeof browserLang === 'string' && browserLang.trim()) {
          const normalized = normalizeLanguageCode(browserLang);
          // 日本語環境なら ja、それ以外の海外ブラウザは en へ自動誘導
          return normalized === 'ja' ? 'ja' : 'en';
        }
      }
    } catch {
      // navigator 参照失敗時はデフォルトへフォールバック
    }
  }

  return DEFAULT_LANGUAGE;
}

/**
 * HTML ルート要素（<html lang="...">）の言語属性を同期する。
 *
 * @param {'ja'|'en'} lang - 設定する言語コード
 * @returns {void}
 */
function syncDocumentLangAttribute(lang) {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang;
    }
  } catch {
    // Node.js テスト環境等では無視
  }
}

const initialLanguage = resolveInitialLanguage();

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      ja: {
        common: commonJa,
        ui: uiJa,
        screens: screensJa,
        battle: battleJa,
        tutorial: tutorialJa,
        exchange: exchangeJa,
        modes: modesJa,
        rules: rulesJa,
      },
      en: {
        common: commonEn,
        ui: uiEn,
        screens: screensEn,
        battle: battleEn,
        tutorial: tutorialEn,
        exchange: exchangeEn,
        modes: modesEn,
        rules: rulesEn,
        cards: cardsEn,
        cardFlavors: cardFlavorsEn,
        skills: skillsEn,
        skillDescs: skillDescsEn,
        leaderSkills: leaderSkillsEn,
        leaderSkillDescs: leaderSkillDescsEn,
        characters: charactersEn,
        skins: skinsEn,
        statuses: statusesEn,
        statusDescs: statusDescsEn,
        achievements: achievementsEn,
        characterProfiles: characterProfilesEn,
      },
    },
    lng: initialLanguage,
    fallbackLng: DEFAULT_LANGUAGE,
    defaultNS: 'common',
    ns: [
      'common',
      'ui',
      'screens',
      'battle',
      'tutorial',
      'exchange',
      'modes',
      'rules',
      'cards',
      'cardFlavors',
      'skills',
      'skillDescs',
      'leaderSkills',
      'leaderSkillDescs',
      'characters',
      'skins',
      'statuses',
      'statusDescs',
      'achievements',
      'characterProfiles',
    ],
    interpolation: {
      // React 側でエスケープされるため二重エスケープを防止
      escapeValue: false,
    },
    returnNull: false,
    returnEmptyString: false,
    react: {
      useSuspense: false,
    },
  });
}

syncDocumentLangAttribute(initialLanguage);
if (initialLanguage === 'en') {
  ensureCharacterDialoguesEnLoaded();
}

/**
 * 現在の表示言語コードを取得する。
 *
 * @returns {'ja'|'en'} 現在の言語コード
 */
export function getCurrentLanguage() {
  return (
    normalizeLanguageCode(i18n.resolvedLanguage || i18n.language) ||
    DEFAULT_LANGUAGE
  );
}

/**
 * 現在の表示言語が英語かどうかを判定する。
 *
 * @returns {boolean} 英語表示中であれば true
 */
export function isEnglish() {
  return getCurrentLanguage() === 'en';
}

/** 言語切替の非同期競合（古い切替要求による後勝ち上書き）を防ぐ単調増加要求ID */
let languageChangeRequestId = 0;

/**
 * 表示言語を変更し、localStorage への永続化・DOM 属性同期・リスナー通知を行う。
 * 英語へ切り替えた場合は遅延ロード対象の英語バトル掛け合い辞書も確実にプリロードする。
 * 後続の言語切替要求が発生した場合は、待機中の古い要求を無効化して状態の巻き戻りを防ぐ。
 * 既存のゲームセーブデータには一切干渉しない。
 *
 * @param {'ja'|'en'} nextLang - 切り替え先の言語コード
 * @returns {Promise<'ja'|'en'>} 確定した言語コード
 */
export async function changeLanguage(nextLang) {
  const requestId = ++languageChangeRequestId;
  const normalized = normalizeLanguageCode(nextLang) || DEFAULT_LANGUAGE;
  if (normalized === 'en') {
    await ensureCharacterDialoguesEnLoaded();
  }
  if (requestId !== languageChangeRequestId) {
    return getCurrentLanguage();
  }
  await i18n.changeLanguage(normalized);
  if (requestId !== languageChangeRequestId) {
    return getCurrentLanguage();
  }
  syncDocumentLangAttribute(normalized);

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    }
  } catch (err) {
    console.warn('[i18n] Failed to persist language setting:', err);
  }

  languageChangeListeners.forEach((listener) => {
    try {
      listener(normalized);
    } catch (err) {
      console.error('[i18n] Language change listener error:', err);
    }
  });

  return normalized;
}

/**
 * 言語切替イベントを購読する（Pure JS 層・キャッシュ再生成用）。
 *
 * @param {(lang: 'ja'|'en') => void} listener - 言語変更時に呼ばれるコールバック
 * @returns {() => void} 購読解除関数
 */
export function subscribeLanguageChange(listener) {
  if (typeof listener !== 'function') return () => {};
  languageChangeListeners.add(listener);
  return () => {
    languageChangeListeners.delete(listener);
  };
}

/**
 * Pure JS 層・React 外から同期的に翻訳テキストを取得する。
 *
 * @param {string} key - 翻訳キー（例: 'common:actions.summon' または 'actions.summon'）
 * @param {Object} [options] - i18next 補間パラメータおよびオプション
 * @returns {string} 翻訳済み文字列
 */
export function t(key, options) {
  return i18n.t(key, options);
}

/**
 * プレースホルダートークンを含む翻訳テンプレートから、
 * テキストとクリック可能リンクが混在する構造化セグメント配列を生成する。
 * 日本語（SOV）と英語（SVO）の語順差異を吸収しつつ、カード/スキルリンク配列を構築するために使用する。
 *
 * 例:
 * テンプレート: "Add {{voidLink}} to hand."
 * segmentsMap: { voidLink: { type: 'link', value: '"Void (P:0)"', targetId: 'token_void' } }
 * 結果: [{ type: 'text', value: 'Add ' }, { type: 'link', ... }, { type: 'text', value: ' to hand.' }]
 *
 * @param {string} key - 翻訳キー
 * @param {Record<string, Object|Array<Object>>} [segmentsMap={}] - トークン名と差し込むセグメント（または配列）の対応表
 * @param {Object} [options={}] - 通常の i18next 補間パラメータ（val 等）
 * @returns {Array<{type: string, value: string, targetId?: string, targetKeyword?: string, targetSkillId?: string}>} セグメント配列
 */
export function tSegments(key, segmentsMap = {}, options = {}) {
  const tokenKeys = Object.keys(segmentsMap || {});
  const sentinelByToken = {};
  const interpolationOptions = { ...options };

  tokenKeys.forEach((tokenKey, idx) => {
    const sentinel = `__MCB_SEG_${idx}__`;
    sentinelByToken[sentinel] = segmentsMap[tokenKey];
    interpolationOptions[tokenKey] = sentinel;
  });

  const rendered = i18n.t(key, interpolationOptions);
  if (typeof rendered !== 'string' || rendered.length === 0) {
    return [];
  }
  if (tokenKeys.length === 0) {
    return [{ type: 'text', value: rendered }];
  }

  const splitRegex = /(__MCB_SEG_\d+__)/g;
  const parts = rendered.split(splitRegex);
  const segments = [];

  for (const part of parts) {
    if (!part) continue;
    if (Object.prototype.hasOwnProperty.call(sentinelByToken, part)) {
      const injected = sentinelByToken[part];
      if (Array.isArray(injected)) {
        injected.forEach((seg) => {
          if (seg) segments.push(seg);
        });
      } else if (injected) {
        segments.push(injected);
      }
    } else {
      segments.push({ type: 'text', value: part });
    }
  }

  return segments;
}

/**
 * ストーリー・イベント会話・用語集などの大容量名前空間を動的インポートで遅延ロードする。
 * 既にロード済みの場合はキャッシュから即座に完了を返し、存在しないチャンク時は安全に false を返す。
 *
 * @param {string} namespace - 名前空間名（例: 'story_android', 'glossary'）
 * @param {() => Promise<{default?: Object}|Object>} loader - Vite 動的 import ローダー関数
 * @param {'ja'|'en'} [lang=getCurrentLanguage()] - 読み込み先言語コード
 * @returns {Promise<boolean>} ロード成功時は true、失敗時は false
 */
export async function loadLocaleNamespace(
  namespace,
  loader,
  lang = getCurrentLanguage()
) {
  const normalizedLang = normalizeLanguageCode(lang) || DEFAULT_LANGUAGE;
  const cacheKey = `${normalizedLang}:${namespace}`;
  if (loadedDynamicNamespaces.has(cacheKey)) {
    return true;
  }

  try {
    const mod = await loader();
    const bundle = mod?.default || mod;
    if (bundle && typeof bundle === 'object') {
      i18n.addResourceBundle(normalizedLang, namespace, bundle, true, true);
      loadedDynamicNamespaces.add(cacheKey);
      return true;
    }
  } catch (err) {
    console.warn(
      `[i18n] Optional locale namespace "${cacheKey}" could not be loaded:`,
      err
    );
  }
  return false;
}

/**
 * React コンポーネント向けの多言語化カスタムフック。
 * 言語切替時にコンポーネントを自動的に再描画する。
 *
 * @param {string|Array<string>} [ns='common'] - 参照する名前空間
 * @returns {{t: Function, lang: 'ja'|'en', isEn: boolean, changeLanguage: Function, i18n: Object}} i18n 操作オブジェクト
 */
export function useI18n(ns = 'common') {
  const { t: translate, i18n: i18nInstance } = useTranslation(ns);
  const lang =
    normalizeLanguageCode(
      i18nInstance.resolvedLanguage || i18nInstance.language
    ) || DEFAULT_LANGUAGE;
  return {
    t: translate,
    lang,
    isEn: lang === 'en',
    changeLanguage,
    i18n: i18nInstance,
  };
}

export default i18n;
