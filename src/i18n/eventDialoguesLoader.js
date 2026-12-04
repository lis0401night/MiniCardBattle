/**
 * Mini Card Battle - Event / Dungeon / Tournament Dialogues (EN) Lazy Loader
 *
 * 試練の宮殿（導入・モブ敵・リーダー会話）、夢幻の闘技祭（大会会話・実況）、
 * 運命の邂逅（3イベント）、高難易度イベント（11イベント）の英語版テキストを
 * 各モード・イベント実行時のみ Vite 動的インポートで独立チャンクとして遅延ロードするモジュール。
 * 日本語モード時は一切読み込まれず、演出メタデータ（speaker 等）は日本語正本から非破壊継承する。
 */

/** 運命の邂逅イベントキー一覧（全3イベント） */
export const ALL_FORTUNE_EVENT_KEYS = [
  'event_automata_fortune',
  'event_valkyria_fortune',
  'event_daughter_fortune',
];

/** 高難易度イベントキー一覧（全11イベント） */
export const ALL_HIGH_EVENT_KEYS = [
  'event_satan_high',
  'event_android_high',
  'event_dragon_high',
  'event_knight_high',
  'event_cthulhu_high',
  'event_elf_high',
  'event_cleric_high',
  'event_devilhunter_high',
  'event_witch_high',
  'event_oni_high',
  'event_priest_high',
];

/** @type {Map<string, object>} */
const loadedChunks = new Map();

/** @type {Map<string, Promise<object|null>>} */
const loadingPromises = new Map();

/**
 * チャンクキーに対応する Vite 動的インポートを実行する。
 *
 * @param {string} chunkKey - チャンク識別キー
 * @returns {Promise<{ default?: object }>|null} 動的インポート Promise
 */
function importEventChunk(chunkKey) {
  switch (chunkKey) {
    case 'dungeonIntro':
      return import('../locales/en/events/dungeonIntro.js');
    case 'dungeonMob':
      return import('../locales/en/events/dungeonMob.js');
    case 'dungeonTalk':
      return import('../locales/en/events/dungeonTalk.js');
    case 'tournament':
      return import('../locales/en/events/tournament.js');
    case 'event_automata_fortune':
      return import('../locales/en/events/fortune_automata.js');
    case 'event_valkyria_fortune':
      return import('../locales/en/events/fortune_valkyria.js');
    case 'event_daughter_fortune':
      return import('../locales/en/events/fortune_daughter.js');
    case 'event_satan_high':
      return import('../locales/en/events/high_satan.js');
    case 'event_android_high':
      return import('../locales/en/events/high_android.js');
    case 'event_dragon_high':
      return import('../locales/en/events/high_dragon.js');
    case 'event_knight_high':
      return import('../locales/en/events/high_knight.js');
    case 'event_cthulhu_high':
      return import('../locales/en/events/high_cthulhu.js');
    case 'event_elf_high':
      return import('../locales/en/events/high_elf.js');
    case 'event_cleric_high':
      return import('../locales/en/events/high_cleric.js');
    case 'event_devilhunter_high':
      return import('../locales/en/events/high_devilhunter.js');
    case 'event_witch_high':
      return import('../locales/en/events/high_witch.js');
    case 'event_oni_high':
      return import('../locales/en/events/high_oni.js');
    case 'event_priest_high':
      return import('../locales/en/events/high_priest.js');
    default:
      return null;
  }
}

/**
 * 共通の遅延ロード実行＆キャッシュヘルパー（多重ロード防止付き）。
 *
 * @param {string} chunkKey - チャンク識別キー
 * @returns {Promise<object|null>} ロード済み辞書オブジェクト
 */
async function ensureChunkLoaded(chunkKey) {
  if (!chunkKey) return null;
  if (loadedChunks.has(chunkKey)) {
    return loadedChunks.get(chunkKey);
  }
  if (!loadingPromises.has(chunkKey)) {
    const loader = importEventChunk(chunkKey);
    if (!loader) return null;
    const promise = loader
      .then((mod) => {
        const data = mod?.default || mod || null;
        if (data && typeof data === 'object') {
          loadedChunks.set(chunkKey, data);
          return data;
        }
        return null;
      })
      .catch((err) => {
        console.warn(
          `[i18n] Failed to lazy-load EN event chunk "${chunkKey}":`,
          err
        );
        loadingPromises.delete(chunkKey);
        return null;
      });
    loadingPromises.set(chunkKey, promise);
  }
  return loadingPromises.get(chunkKey);
}

/**
 * 試練の宮殿（導入会話）英語版辞書を遅延ロードする。
 *
 * @returns {Promise<object|null>} ロード済み辞書
 */
export function ensureDungeonIntroEnLoaded() {
  return ensureChunkLoaded('dungeonIntro');
}

/**
 * ロード済みの試練の宮殿（導入会話）英語版辞書を同期取得する。
 *
 * @returns {object|null} キャッシュ済み辞書（未ロード時は null）
 */
export function getLoadedDungeonIntroEn() {
  return loadedChunks.get('dungeonIntro') || null;
}

/**
 * 試練の宮殿（モブ敵台詞）英語版辞書を遅延ロードする。
 *
 * @returns {Promise<object|null>} ロード済み辞書
 */
export function ensureDungeonMobEnLoaded() {
  return ensureChunkLoaded('dungeonMob');
}

/**
 * ロード済みの試練の宮殿（モブ敵台詞）英語版辞書を同期取得する。
 *
 * @returns {object|null} キャッシュ済み辞書（未ロード時は null）
 */
export function getLoadedDungeonMobEn() {
  return loadedChunks.get('dungeonMob') || null;
}

/**
 * 試練の宮殿（リーダー会話）英語版辞書を遅延ロードする。
 *
 * @returns {Promise<object|null>} ロード済み辞書
 */
export function ensureDungeonTalkEnLoaded() {
  return ensureChunkLoaded('dungeonTalk');
}

/**
 * ロード済みの試練の宮殿（リーダー会話）英語版辞書を同期取得する。
 *
 * @returns {object|null} キャッシュ済み辞書（未ロード時は null）
 */
export function getLoadedDungeonTalkEn() {
  return loadedChunks.get('dungeonTalk') || null;
}

/**
 * 夢幻の闘技祭（大会会話・実況）英語版辞書を遅延ロードする。
 *
 * @returns {Promise<object|null>} ロード済み辞書
 */
export function ensureTournamentEnLoaded() {
  return ensureChunkLoaded('tournament');
}

/**
 * ロード済みの夢幻の闘技祭（大会会話・実況）英語版辞書を同期取得する。
 *
 * @returns {object|null} キャッシュ済み辞書（未ロード時は null）
 */
export function getLoadedTournamentEn() {
  return loadedChunks.get('tournament') || null;
}

/**
 * 指定イベントモードキー（`event_*_high` / `event_*_fortune`）の英語版辞書を遅延ロードする。
 *
 * @param {string|null|undefined} modeKey - イベントモードキー
 * @returns {Promise<object|null>} ロード済み辞書
 */
export function ensureEventDialogueEnLoaded(modeKey) {
  return ensureChunkLoaded(modeKey);
}

/**
 * ロード済みの指定イベントモード英語版辞書を同期取得する。
 *
 * @param {string|null|undefined} modeKey - イベントモードキー
 * @returns {object|null} キャッシュ済み辞書（未ロード時は null）
 */
export function getLoadedEventDialogueEn(modeKey) {
  if (!modeKey) return null;
  return loadedChunks.get(modeKey) || null;
}

/**
 * 正本イベント会話ノード配列のメタデータ（speaker 等）を非破壊継承しつつ、
 * 英語テキスト配列を安全にオーバーレイした新規配列を生成する。
 *
 * @param {Array<object>|null|undefined} jaNodes - 日本語正本ノード配列
 * @param {Array<string>|null|undefined} enTexts - 英語テキスト配列
 * @returns {Array<object>} オーバーレイ済み新規ノード配列
 */
export function overlayEventDialogueNodes(jaNodes, enTexts) {
  if (!Array.isArray(jaNodes)) return [];
  const canOverlay =
    Array.isArray(enTexts) && enTexts.length === jaNodes.length;
  return jaNodes.map((node, idx) => {
    const cloned = node && typeof node === 'object' ? { ...node } : node;
    if (
      canOverlay &&
      cloned &&
      typeof cloned === 'object' &&
      typeof enTexts[idx] === 'string' &&
      enTexts[idx].length > 0
    ) {
      cloned.text = enTexts[idx];
    }
    return cloned;
  });
}
