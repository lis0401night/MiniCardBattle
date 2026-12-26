import { isEnglish } from '../i18n/index.js';
import { getLocalizedPreBattleLine } from '../i18n/characterDialoguesLoader.js';
import {
  ensureEventDialogueEnLoaded,
  getLoadedEventDialogueEn,
  overlayEventDialogueNodes,
} from '../i18n/eventDialoguesLoader.js';
import {
  CHARACTERS,
  getSkinImage,
  getStoredPlayerSkinId,
} from '../utils/constants/characters.js';
import { ENEMY_DECKS } from '../utils/constants/enemy_decks.js';
import { EVENT_DIALOGUES } from '../utils/constants/eventDialogues.js';
import { EVENT_FORTUNE_DIALOGUES } from '../utils/constants/eventFortuneDialogues.js';
import { switchScreen } from '../utils/gameUtils.js';
import { asyncGet } from '../utils/fetch.js';
import { migrateCardId } from '../services/deck.js';
import { GameState } from '../state/gameState.js';
import { AI_LEVEL, DIFFICULTY } from '../utils/constants/config.js';
import {
  setupDialogueScreen,
  showContinueScreen,
} from '../services/uiDialogue.js';
import { performFadeTransition } from '../services/uiMainCore.js';
import { startPreparedBattle } from './progression.js';
import { applySkinToConfig } from './battle/battleInit.js';

/** イベント会話初期化・遷移の多重起動防止フラグ */
let isEventTransitionPending = false;

/**
 * 指定イベントモード・プレイヤーキャラ・スキンに対応する会話ノード配列を現在言語で解決する。
 * 日本語正本ノードの `speaker` 等の演出メタデータを非破壊で継承し、
 * 英語モードかつ該当チャンクがロード済みの場合はテキストのみをオーバーレイする。
 *
 * @param {Record<string, Record<string, Array<object>>>} dialoguesSource - 日本語正本イベント会話マップ
 * @param {string} modeKey - イベントモードキー（例: `'event_satan_high'`）
 * @param {string} playerCharId - プレイヤーキャラクターID
 * @param {string} playerSkinId - プレイヤー適用スキンID
 * @returns {Array<object>} 解決済み会話ノード配列
 */
function resolveEventDialogueList(
  dialoguesSource,
  modeKey,
  playerCharId,
  playerSkinId
) {
  const modeDialogues = dialoguesSource?.[modeKey] || {};
  const skinKey =
    playerSkinId && playerSkinId !== 'default'
      ? `${playerCharId}_${playerSkinId}`
      : null;

  let matchedKey = null;
  if (skinKey && modeDialogues[skinKey]) {
    matchedKey = skinKey;
  } else if (modeDialogues[playerCharId]) {
    matchedKey = playerCharId;
  } else if (modeDialogues['default']) {
    matchedKey = 'default';
  }

  const jaList = matchedKey ? modeDialogues[matchedKey] : [];
  if (!isEnglish() || !matchedKey) {
    return jaList;
  }

  const enModeData = getLoadedEventDialogueEn(modeKey);
  const enTexts = enModeData?.[matchedKey];
  return overlayEventDialogueNodes(jaList, enTexts);
}

/**
 * 汎用：高難易度イベントの初期化（サタン含む全高難易度キャラ共通）。
 * 英語モード時は該当イベントの英語版会話チャンクを遅延ロードしてから導入会話へ遷移する。
 *
 * @param {string} playerCharId - プレイヤーキャラクターID
 * @param {string} enemyCharId - 敵ボスキャラクターID
 * @returns {Promise<void>}
 */
export async function initHighDifficultyEventMode(playerCharId, enemyCharId) {
  if (isEventTransitionPending) return;
  isEventTransitionPending = true;
  try {
    const eventConfig = CHARACTERS[enemyCharId]?.event_high;
    if (!eventConfig) {
      console.error('High difficulty event config not found for', enemyCharId);
      return;
    }

    const modeKey = `event_${enemyCharId}_high`;
    if (isEnglish()) {
      await ensureEventDialogueEnLoaded(modeKey);
    }

    GameState.playerConfig = { ...CHARACTERS[playerCharId] };
    GameState.enemyConfig = {
      ...CHARACTERS[enemyCharId],
      hp: eventConfig.maxHP,
      name: eventConfig.name,
      leaderSkill: eventConfig.leaderSkill,
    };

    GameState.gameMode = modeKey;
    GameState.aiLevel = AI_LEVEL.NORMAL;
    GameState.difficulty = DIFFICULTY.HARD;
    GameState.battleCount = 7;
    GameState.selectedStageId = enemyCharId; // ステージはボスのホーム

    // startGameMode で enemySkins は既にリセット済み
    GameState.enemySkins[enemyCharId] = `${enemyCharId}_high`;

    if (typeof getSkinImage === 'function') {
      GameState.enemyConfig.image = getSkinImage(
        GameState.enemyConfig,
        `${enemyCharId}_high`,
        'image'
      );
      GameState.enemyConfig.imageLose = getSkinImage(
        GameState.enemyConfig,
        `${enemyCharId}_high`,
        'imageLose'
      );
      GameState.enemyConfig.icon = getSkinImage(
        GameState.enemyConfig,
        `${enemyCharId}_high`,
        'icon'
      );
    }

    GameState.appState = 'story_intro';

    const playerSkinId =
      GameState.playerSkins?.[playerCharId] ||
      GameState.playerConfig?.currentSkin ||
      getStoredPlayerSkinId(playerCharId) ||
      'default';
    if (!GameState.playerSkins) GameState.playerSkins = {};
    GameState.playerSkins[playerCharId] = playerSkinId;
    applySkinToConfig(GameState.playerConfig, GameState.playerSkins);

    const dialogues = resolveEventDialogueList(
      EVENT_DIALOGUES,
      modeKey,
      playerCharId,
      playerSkinId
    );

    if (dialogues.length >= 3) {
      GameState.dialogueQueue = [dialogues[0], dialogues[1], dialogues[2]];
    }

    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isEventTransitionPending = false;
  }
}

/**
 * 汎用：運命の邂逅イベントの初期化。
 * 英語モード時は該当イベントの英語版会話チャンクを遅延ロードしてから導入会話へ遷移する。
 *
 * @param {string} playerCharId - プレイヤーキャラクターID
 * @param {string} enemyCharId - 敵キャラクターID
 * @returns {Promise<void>}
 */
export async function initFortuneEventMode(playerCharId, enemyCharId) {
  if (isEventTransitionPending) return;
  isEventTransitionPending = true;
  try {
    const eventConfig = CHARACTERS[enemyCharId]?.event_fortune;
    if (!eventConfig) {
      console.error('Fortune event config not found for', enemyCharId);
      return;
    }

    const modeKey = `event_${enemyCharId}_fortune`;
    if (isEnglish()) {
      await ensureEventDialogueEnLoaded(modeKey);
    }

    GameState.playerConfig = { ...CHARACTERS[playerCharId] };
    GameState.enemyConfig = {
      ...CHARACTERS[enemyCharId],
      hp: CHARACTERS[enemyCharId].hp || 20,
      name: eventConfig.name,
      leaderSkill: CHARACTERS[enemyCharId].leaderSkill,
    };

    GameState.gameMode = modeKey;
    GameState.battleCount = 7;
    GameState.selectedStageId = CHARACTERS[enemyCharId].stageId || enemyCharId;

    GameState.enemySkins[enemyCharId] = 'default';

    GameState.appState = 'story_intro';

    const fortuneSkinId =
      GameState.playerSkins?.[playerCharId] ||
      GameState.playerConfig?.currentSkin ||
      getStoredPlayerSkinId(playerCharId) ||
      'default';
    if (!GameState.playerSkins) GameState.playerSkins = {};
    GameState.playerSkins[playerCharId] = fortuneSkinId;
    applySkinToConfig(GameState.playerConfig, GameState.playerSkins);

    const dialogues = resolveEventDialogueList(
      EVENT_FORTUNE_DIALOGUES,
      modeKey,
      playerCharId,
      fortuneSkinId
    );

    if (dialogues.length >= 3) {
      GameState.dialogueQueue = [dialogues[0], dialogues[1], dialogues[2]];
    } else {
      GameState.dialogueQueue = dialogues;
    }

    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isEventTransitionPending = false;
  }
}

/**
 * イベントモードのアプリ状態に応じて、対峙会話、バトル開始、勝敗後画面遷移を実行する。
 * 戦闘前会話の完了時は、選択済みデッキで共通バトル開始処理を実行する。
 *
 * @returns {void}
 */
export function handleEventProgression() {
  if (GameState.appState === 'story_intro') {
    GameState.appState = 'pre_dialogue';

    if (GameState.gameMode.startsWith('event_')) {
      if (isEnglish()) {
        ensureEventDialogueEnLoaded(GameState.gameMode);
      }
      performFadeTransition(() => {
        setupEventConfrontation();
      });
    }
  } else if (GameState.appState === 'pre_dialogue') {
    // 難易度選択直後にデッキ一覧・編成を完了しているため、
    // 対峙ダイアログ終了後はデッキ編成画面を挟まず、直接バトルを開始する
    performFadeTransition(() => {
      startPreparedBattle();
    });
  } else if (GameState.appState === 'post_dialogue') {
    if (GameState.lastBattleResult === 'lose') {
      // 敗北時はコンテニュー画面へ
      showContinueScreen();
    } else {
      // 勝利時の処理：運命の邂逅時は fortune-menu、高難易度は high-difficulty-menu へ戻る
      let targetScreen = 'screen-event-menu';
      if (GameState.gameMode?.endsWith('_fortune')) {
        targetScreen = 'screen-fortune-menu';
      } else if (GameState.gameMode?.endsWith('_high')) {
        targetScreen = 'screen-high-difficulty-menu';
      }

      performFadeTransition(() => {
        switchScreen(targetScreen);
      });
    }
  }
}

/**
 * 高難易度イベントおよび運命の邂逅イベント共通の対峙ダイアログを設定する。
 * ダイアログ定義配列のインデックス [3] 以降を対峙パートとして抽出し、
 * 6要素を超える場合は [3] 以降の全掛け合いを順番にキューへ積み、
 * 従来形式（6要素以下）で [5] が省略されている場合は preBattleLine で補完する。
 * 英語モード時は該当イベントの英語版チャンクを遅延ロードしてからオーバーレイする。
 *
 * @returns {Promise<void>}
 */
export async function setupEventConfrontation() {
  if (isEventTransitionPending) return;
  isEventTransitionPending = true;
  try {
    GameState.appState = 'pre_dialogue';
    GameState.isSimplifiedDialogue = false;
    const modeKey = GameState.gameMode;
    if (isEnglish() && modeKey) {
      await ensureEventDialogueEnLoaded(modeKey);
      // 英語チャンク読込中にスキップ操作または別モード遷移が行われた場合は通常対峙会話で上書きしない
      if (
        GameState.gameMode !== modeKey ||
        GameState.appState !== 'pre_dialogue' ||
        GameState.isSimplifiedDialogue
      ) {
        return;
      }
    }

    const charId = GameState.playerConfig.id;
    const isFortune = modeKey?.endsWith('_fortune');
    const dialoguesSource = isFortune
      ? EVENT_FORTUNE_DIALOGUES
      : EVENT_DIALOGUES;

    const confrontationSkinId =
      GameState.playerSkins?.[charId] ||
      GameState.playerConfig?.currentSkin ||
      'default';

    const dialogs = resolveEventDialogueList(
      dialoguesSource,
      modeKey,
      charId,
      confrontationSkinId
    );

    let confrontationLines = [];
    if (dialogs.length > 6) {
      // [3] 以降に複数ターンの掛け合いが定義されている場合は全要素を順番に展開する
      confrontationLines = dialogs.slice(3).map((line) => ({ ...line }));
    } else {
      // 3:対峙描写, 4:敵ボス台詞
      if (dialogs[3]) confrontationLines.push({ ...dialogs[3] });
      if (dialogs[4]) confrontationLines.push({ ...dialogs[4] });

      // 5:プレイヤーの返し台詞
      // ミラーマッチ等で [5] に専用台詞が手動設定されている場合はそれを使う。
      // 無い場合でも、キャラクターの preBattleLine があれば動的にそれを第三の台詞として表示する。
      if (dialogs[5]) {
        confrontationLines.push({ ...dialogs[5] });
      } else {
        const baseChar = CHARACTERS[charId] || GameState.playerConfig;
        const skinsObj = GameState.playerConfig?.skins || baseChar?.skins;
        const skinDef =
          confrontationSkinId !== 'default' &&
          skinsObj &&
          (skinsObj[confrontationSkinId] ||
            skinsObj[`${charId}_${confrontationSkinId}`] ||
            (confrontationSkinId.includes('_')
              ? skinsObj[confrontationSkinId.split('_').slice(1).join('_')]
              : null));
        const fallbackLine = getLocalizedPreBattleLine(
          GameState.playerConfig,
          confrontationSkinId,
          isEnglish(),
          skinDef?.preBattleLine || GameState.playerConfig?.preBattleLine || ''
        );
        if (fallbackLine) {
          confrontationLines.push({
            speaker: 'player',
            text: fallbackLine,
          });
        }
      }
    }

    GameState.dialogueQueue = confrontationLines;
    setupDialogueScreen();
  } finally {
    isEventTransitionPending = false;
  }
}

/**
 * 他プレイヤーのデッキデータを取得・解決します。
 * 高速な静的 JSON 形式（api/decks/players/{uuid}.json）を優先取得し、
 * 未移行または未生成の場合は API（api/get_player_deck.php）へのフォールバックを行います。
 * DOM操作（<script>タグ生成等）は行わず、すべて非同期API通信により解決します。
 *
 * @param {string} uuid - 読み込み対象プレイヤーのUUID
 * @return {Promise<Object>} 敵デッキ定義データ（保存済み属性をすべて保持）
 */
export async function loadPlayerDeck(uuid) {
  let data = null;

  // 1. 静的 JSON 形式の直接取得（最速・キャッシュ効率最大）
  try {
    const jsonData = await asyncGet(`decks/players/${uuid}.json`, {
      t: Date.now(),
    });
    // JSONの構造を厳密に検証（空オブジェクトや不完全なレスポンスを弾き、旧形式へフォールバック可能にする）
    if (
      jsonData &&
      typeof jsonData === 'object' &&
      !Array.isArray(jsonData) &&
      Array.isArray(jsonData.deck) &&
      jsonData.deck.length > 0 &&
      typeof jsonData.name === 'string'
    ) {
      data = jsonData;
    }
  } catch {
    // 404（未移行）等の場合はフォールバックAPIへ
  }

  // 2. フォールバック: サーバー側デュアルリードAPI経由での安全取得（DOM操作廃止）
  if (!data) {
    try {
      const res = await asyncGet('get_player_deck.php', {
        uuid,
        t: Date.now(),
      });
      if (
        res &&
        res.success &&
        res.player &&
        typeof res.player === 'object' &&
        Array.isArray(res.player.deck) &&
        res.player.deck.length > 0
      ) {
        data = res.player;
      }
    } catch (apiErr) {
      console.error('Failed to load player deck via fallback API:', apiErr);
    }
  }

  if (!data) {
    throw new Error('Player data could not be loaded');
  }

  // データを安全にマイグレーション
  const migratedDeck = Array.isArray(data.deck)
    ? data.deck.map((item) => migrateCardId(item))
    : [];
  const migratedSpecialDeck = Array.isArray(data.special_deck)
    ? data.special_deck.map((item) => migrateCardId(item))
    : [];

  // 敵デッキデータとして整形（保存済みの全メタ属性を保持した上で上書き補正）
  const enemyDeckData = {
    ...data,
    id: 'player_defense',
    name: data.name,
    character: data.character,
    deck: migratedDeck,
    special_deck: migratedSpecialDeck,
  };
  // ENEMY_DECKSに一時的に登録
  ENEMY_DECKS['player_defense'] = migratedDeck;
  ENEMY_DECKS['player_defense_special'] = migratedSpecialDeck;

  return enemyDeckData;
}
