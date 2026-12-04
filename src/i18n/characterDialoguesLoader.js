/**
 * Mini Card Battle - Character Battle Dialogues (EN) Lazy Loader
 *
 * 全 17 キャラクターおよび各種スキンの英語バトル掛け合い・前口上・ミラー口上辞書を
 * 英語モード時のみ Vite 動的インポートで遅延ロードするモジュール。
 * 日本語モード時は一切ロードされないため初期バンドルおよび通信量への影響はゼロであり、
 * ロード完了後は getDialogue() 等から同期的に英語台詞を参照できる。
 */

/** @type {Record<string, object>|null} */
let loadedDialoguesEn = null;

/** @type {Promise<Record<string, object>|null>|null} */
let loadingPromise = null;

/**
 * 英語キャラクター掛け合い辞書を動的インポートで遅延ロードする（多重ロード防止付き）。
 *
 * @returns {Promise<Record<string, object>|null>} ロード済み英語掛け合いマップ（失敗時は null）
 */
export async function ensureCharacterDialoguesEnLoaded() {
  if (loadedDialoguesEn) {
    return loadedDialoguesEn;
  }
  if (!loadingPromise) {
    loadingPromise = import('../locales/en/dialogues/index.js')
      .then((mod) => {
        const bundle = mod?.default || mod || null;
        loadedDialoguesEn =
          bundle && typeof bundle === 'object' ? bundle : null;
        return loadedDialoguesEn;
      })
      .catch((err) => {
        console.warn('[i18n] Failed to lazy-load EN character dialogues:', err);
        loadingPromise = null;
        return null;
      });
  }
  return loadingPromise;
}

/**
 * ロード済みの英語キャラクター掛け合いマップを同期的に取得する。
 * 未ロード時は null を返し、呼び出し元が安全に日本語正本へフォールバックできるようにする。
 *
 * @returns {Record<string, object>|null} キャッシュ済み英語掛け合いマップ、未ロード時は null
 */
export function getLoadedCharacterDialoguesEn() {
  return loadedDialoguesEn;
}

/**
 * 英語掛け合い辞書エントリ内の skins から、キー揺らぎ（'summer' / 'android_summer' / 'assassin' 等）を
 * 吸収して該当スキン掛け合い定義を解決する。
 *
 * @param {object|null|undefined} enCharEntry - キャラクター単位の英語掛け合いエントリ
 * @param {string|null|undefined} charId - キャラクターID
 * @param {string|null|undefined} skinId - 適用中スキンID
 * @returns {object|null} 該当スキンの英語掛け合い定義（存在しない場合は null）
 */
export function resolveEnCharacterSkinDialogueDef(enCharEntry, charId, skinId) {
  if (!enCharEntry?.skins || !skinId || skinId === 'default') {
    return null;
  }
  const skinsObj = enCharEntry.skins;
  const sId = String(skinId);
  return (
    skinsObj[sId] ||
    (charId ? skinsObj[`${charId}_${sId}`] : null) ||
    (sId.includes('_') ? skinsObj[sId.split('_').slice(1).join('_')] : null) ||
    null
  );
}

/**
 * 指定キャラクターおよびスキンのバトル前口上（preBattleLine）を現在言語で解決する。
 *
 * @param {object|null|undefined} charConfig - キャラクター設定オブジェクト
 * @param {string} [skinId='default'] - 適用中スキンID
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @param {string} [fallbackText=''] - 未定義・未ロード時のフォールバック文言
 * @returns {string} 解決された前口上テキスト
 */
export function getLocalizedPreBattleLine(
  charConfig,
  skinId = 'default',
  useEn = false,
  fallbackText = ''
) {
  if (useEn && charConfig?.id && loadedDialoguesEn) {
    const enChar = loadedDialoguesEn[charConfig.id];
    const enSkin = resolveEnCharacterSkinDialogueDef(
      enChar,
      charConfig.id,
      skinId
    );
    if (enSkin?.preBattleLine) return enSkin.preBattleLine;
    if (enChar?.preBattleLine) return enChar.preBattleLine;
  }
  return fallbackText || '';
}

/**
 * 指定キャラクターおよびスキンのミラー戦イントロ（mirrorIntro）を現在言語で解決する。
 *
 * @param {object|null|undefined} charConfig - キャラクター設定オブジェクト
 * @param {string} [skinId='default'] - 適用中スキンID
 * @param {boolean} [useEn=false] - 英語モードかどうか
 * @param {string} [fallbackText=''] - 未定義・未ロード時のフォールバック文言
 * @returns {string} 解決されたミラー戦イントロテキスト
 */
export function getLocalizedMirrorIntro(
  charConfig,
  skinId = 'default',
  useEn = false,
  fallbackText = ''
) {
  if (useEn && charConfig?.id && loadedDialoguesEn) {
    const enChar = loadedDialoguesEn[charConfig.id];
    const enSkin = resolveEnCharacterSkinDialogueDef(
      enChar,
      charConfig.id,
      skinId
    );
    if (enSkin?.mirrorIntro) return enSkin.mirrorIntro;
    if (enChar?.mirrorIntro) return enChar.mirrorIntro;
  }
  return fallbackText || '';
}
