import { isEnglish, t } from '../i18n/index.js';
import { getLocalizedPreBattleLine } from '../i18n/characterDialoguesLoader.js';
import {
  ensureDungeonIntroEnLoaded,
  ensureDungeonMobEnLoaded,
  ensureDungeonTalkEnLoaded,
} from '../i18n/eventDialoguesLoader.js';
import { loadDeck, startBattleFlow } from '../services/deck.js';
import { setupDialogueScreen } from '../services/uiDialogue.js';
import {
  performFadeTransition,
  showDungeonMenu,
} from '../services/uiMainCore.js';
import { showPointAcquisitionModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import { savePointsToServer } from '../utils/apiUtils.js';
import {
  generateDungeonOpponentsList,
  hydrateDungeonOpponent,
  hydratePlayerConfig,
} from '../utils/constants/battleDungeon.js';
import { buildDungeonIntroDialogue } from '../utils/constants/dungeonIntroDialogues.js';
import { buildDungeonLeaderTalkDialogue } from '../utils/constants/dungeonTalkDialogues.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import { CHARACTERS } from '../utils/constants/characters.js';
import {
  CHALLENGE_POINTS_KEY,
  CHALLENGE_TOTAL_POINTS_KEY,
  DEFAULT_DUNGEON_AI_LEVEL,
  DEFAULT_DUNGEON_DIFFICULTY,
} from '../utils/constants/config.js';
import { ENEMY_DECKS } from '../utils/constants/enemy_decks.js';
import { checkIsEasyAI, playSound, switchScreen } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/**
 * 敵のスキンを GameState.enemySkins に同期する
 * @param {string} enemyId - 敵のID
 * @param {string} skinName - スキン名
 */
function syncEnemySkin(enemyId, skinName) {
  if (!GameState.enemySkins) GameState.enemySkins = {};
  if (enemyId) {
    GameState.enemySkins[enemyId] = skinName || 'default';
  }
}

/**
 * 試練の宮殿（ダンジョン）用デッキを解決する共通ヘルパー
 * データ破損時や未定義時のフォールバックとしても機能する
 * ダンジョンのデフォルト難易度は hard に統一する
 *
 * @param {string} leaderCardId - リーダーカードID
 * @param {string|number} [aiLevelOrDiff='hard'] - 難易度キー（'normal', 'hard'など）またはAIレベル（省略時は'hard'）
 * @return {Array<string>} 解決されたカードID配列
 */
export function resolveDungeonDeck(leaderCardId, aiLevelOrDiff = 'hard') {
  const leaderId = leaderCardId || 'android';
  const rawDeck = ENEMY_DECKS[leaderId] || ENEMY_DECKS.android;
  if (Array.isArray(rawDeck)) {
    return [...rawDeck];
  }

  let diffKey = 'hard';
  if (typeof aiLevelOrDiff === 'string') {
    diffKey = aiLevelOrDiff;
  } else if (typeof aiLevelOrDiff === 'number') {
    diffKey = checkIsEasyAI({ aiLevel: aiLevelOrDiff }) ? 'easy' : 'hard';
  }

  const resolved = rawDeck[diffKey] || rawDeck.normal || [];
  return [...resolved];
}

/** 試練の宮殿の非同期遷移・会話開始時の多重起動防止フラグ */
let isDungeonActionPending = false;

/**
 * 試練の宮殿モードを初期化し、新規開始または中断再開画面へ遷移する。
 * 英語モード時は試練の宮殿の会話チャンクをバックグラウンドで先行ロードする。
 *
 * @returns {void}
 */
export function initBattleDungeon() {
  playSound(SOUNDS.seClick);
  GameState.gameMode = 'battle_dungeon';

  if (isEnglish()) {
    ensureDungeonIntroEnLoaded();
    ensureDungeonMobEnLoaded();
    ensureDungeonTalkEnLoaded();
  }

  // 中断データがあるか確認
  if (localStorage.getItem('mini_card_battle_dungeon_save')) {
    GameState.dungeonState = 'resume_select';
  } else {
    GameState.dungeonWinStreak = 0;
    GameState.dungeonCards = [];
    GameState.dungeonOpponents = [];
    GameState.playerDeckSelection = null; // デッキ状態をリセットしレンタル構成を優先
    GameState.playerSpecialDeckSelection = [];
    delete GameState.dungeonPlayerHP; // HPをリセット（MAXから開始）
    GameState.dungeonState = 'select_rental_deck';

    // 新規開始時はスキンとプレイマットIDを初期化
    GameState.playerSkins = {};
    GameState.selectedPlaymatId = null;
  }
  switchScreen('screen-battle-dungeon');
}

/**
 * 試練の宮殿用デッキキャッシュ（mini_card_battle_dungeon_deck_obj）の leaderId を同期する
 * キャッシュが存在しない場合は新規に作成・保存して同期漏れを防止する
 * @param {string} charId - 同期するキャラクターIDまたはモブリーダーID
 * @returns {void}
 */
function syncDungeonDeckLeaderId(charId) {
  if (!charId) return;
  try {
    const json = localStorage.getItem('mini_card_battle_dungeon_deck_obj');
    let obj = json ? JSON.parse(json) : null;
    if (obj) {
      if (obj.leaderId !== charId) {
        obj.leaderId = charId;
        localStorage.setItem(
          'mini_card_battle_dungeon_deck_obj',
          JSON.stringify(obj)
        );
      }
    } else {
      const deckCards = (GameState.playerDeckSelection || [])
        .map((c) => (typeof c === 'string' ? c : c?.id || c?.baseId))
        .filter(Boolean);
      const specialDeckCards = (GameState.playerSpecialDeckSelection || [])
        .map((c) => (typeof c === 'string' ? c : c?.id || c?.baseId))
        .filter(Boolean);
      // 現在選択中のスキン設定を引き継ぎ、キャラクター画像の不整合を防止する
      const sanitizedSkins = {};
      if (GameState.playerSkins?.[charId]) {
        sanitizedSkins[charId] = GameState.playerSkins[charId];
      }
      obj = {
        id: 'dungeon_deck',
        name: '試練の宮殿デッキ',
        leaderId: charId,
        playmatId: GameState.selectedPlaymatId || null,
        playerSkins: sanitizedSkins,
        premiumCards: [...(GameState.premiumCards || [])],
        cards: deckCards,
        specialCards: specialDeckCards,
      };
      localStorage.setItem(
        'mini_card_battle_dungeon_deck_obj',
        JSON.stringify(obj)
      );
    }
  } catch (e) {
    console.error('Failed to sync dungeon deck leaderId', e);
  }
}

export function saveDungeonProgress() {
  const pConf = GameState.playerConfig;
  const charId = pConf?.id || pConf?.leaderCardId || 'android';

  // 対戦相手候補のデータから、不要な定数テキスト（台詞、説明文、画像パス等）を除外した超軽量オブジェクトに変換
  const lightweightOpponents = (GameState.dungeonOpponents || [])
    .map((opp) => {
      if (!opp) return null;
      const isBoss =
        (typeof opp.id === 'string' && opp.id.startsWith('dungeon_boss_')) ||
        !!opp.isHighBoss;
      return {
        id: opp.id,
        leaderCardId: isBoss ? undefined : opp.leaderCardId || opp.id,
        // charId はキャラクター由来の敵のみが持つ識別子。
        charId: isBoss ? opp.charId || opp.id : undefined,
        fixedAiLevel: opp.fixedAiLevel,
        hp: opp.hp,
        stageId: opp.stageId,
        color: opp.color,
        currentSkin: opp.currentSkin,
        isDungeonEnemy: opp.isDungeonEnemy,
        isHighBoss: opp.isHighBoss,
        dungeonDeck: opp.dungeonDeck,
      };
    })
    .filter(Boolean);

  // カードリーダー（モブ）の場合は最小限の表示パラメータのみ保存
  const savedPlayerConfig = pConf?.leaderCardId
    ? {
        id: pConf.id,
        leaderCardId: pConf.leaderCardId,
        name: pConf.name,
        rarity: pConf.rarity,
        icon: pConf.icon,
        image: pConf.image,
      }
    : undefined;

  const sanitizedSkins = {};
  if (CHARACTERS[charId] && GameState.playerSkins?.[charId]) {
    sanitizedSkins[charId] = GameState.playerSkins[charId];
  }

  const saveData = {
    winStreak: GameState.dungeonWinStreak,
    cards: GameState.dungeonCards,
    deck: (GameState.playerDeckSelection || []).map((c) => c.id), // デッキ構成を保存
    specialDeck: (GameState.playerSpecialDeckSelection || []).map((c) => c.id), // 特殊デッキ構成を保存
    charId: charId, // キャラクターIDを軽量保存
    playerConfig: savedPlayerConfig,
    opponents: lightweightOpponents,
    dungeonState: GameState.dungeonState,
    playerHP:
      typeof GameState.dungeonPlayerHP !== 'undefined'
        ? GameState.dungeonPlayerHP
        : 20,
    playerSkins: sanitizedSkins, // クリーンなスキン設定を保存
    selectedPlaymatId: GameState.selectedPlaymatId || null, // プレイマットIDを保存
    timestamp: Date.now(),
  };
  localStorage.setItem(
    'mini_card_battle_dungeon_save',
    JSON.stringify(saveData)
  );

  // 一時デッキキャッシュ (mini_card_battle_dungeon_deck_obj) の leaderId も同期
  syncDungeonDeckLeaderId(charId);
}

if (typeof window !== 'undefined') {
  window.saveDungeonProgress = saveDungeonProgress;
}

export function loadDungeonProgress() {
  const json = localStorage.getItem('mini_card_battle_dungeon_save');
  if (!json) return false;

  if (isEnglish()) {
    ensureDungeonMobEnLoaded();
    ensureDungeonTalkEnLoaded();
  }

  let data;
  try {
    data = JSON.parse(json);
  } catch (e) {
    // 【CodeRabbit指摘反映・データ損失防止】JSONパース自体が失敗（データ破損）した場合のみクリアを実行する
    console.error('Failed to parse dungeon save', e);
    clearDungeonSave();
    return false;
  }

  try {
    GameState.dungeonWinStreak = data.winStreak || 0;
    GameState.dungeonCards = data.cards || [];

    // 保存されていたデッキ構成を復元
    if (data.deck) {
      GameState.playerDeckSelection = data.deck
        .map((id) => {
          const template = CARD_MASTER.find((c) => c.id === id);
          return template ? { ...template } : null;
        })
        .filter(Boolean);
    }
    GameState.playerSpecialDeckSelection = Array.isArray(data.specialDeck)
      ? data.specialDeck
          .map((id) => {
            const template = CARD_MASTER.find((c) => c.id === id);
            return template ? { ...template } : null;
          })
          .filter(Boolean)
      : [];

    // マスタデータ（CARD_MASTER / CHARACTERS）から対戦相手情報を動的復元
    let restoredOpponents = (data.opponents || [])
      .map(hydrateDungeonOpponent)
      .filter(Boolean);

    // 10階層の節目（10階, 20階, 30階...）でありながら、復元された敵がボス敵でない場合（旧セーブデータの自動アップグレード補正）
    const currentBattleNumber = (data.winStreak || 0) + 1;
    const isBossFloor = currentBattleNumber % 10 === 0;
    const hasValidBoss = restoredOpponents.some(
      (opp) => opp.id && String(opp.id).startsWith('dungeon_boss_')
    );

    if (isBossFloor && (!hasValidBoss || restoredOpponents.length > 1)) {
      restoredOpponents = generateDungeonOpponentsList(data.winStreak || 0);
    }

    GameState.dungeonOpponents = restoredOpponents;

    // スキンとプレイマットを先に復元（キャラクター画像の適用に使用）
    GameState.playerSkins = data.playerSkins || {};
    GameState.selectedPlaymatId = data.selectedPlaymatId || null;

    // プレイヤーコンフィグの動的復元（キャラリーダー / カードリーダー問わず完璧に対応）
    const playerCharId =
      data.charId || data.playerConfig?.id || data.leaderId || 'android';
    GameState.playerConfig = hydratePlayerConfig(
      playerCharId,
      data.playerConfig,
      GameState.playerSkins
    );

    // デッキキャッシュの leaderId を同期
    syncDungeonDeckLeaderId(playerCharId);

    if (data.enemyConfig) {
      GameState.enemyConfig = data.enemyConfig;
      if (
        !GameState.enemyConfig.dungeonDeck ||
        GameState.enemyConfig.dungeonDeck.length === 0
      ) {
        GameState.enemyConfig.dungeonDeck = resolveDungeonDeck(
          GameState.enemyConfig.leaderCardId,
          GameState.enemyConfig.fixedAiLevel || DEFAULT_DUNGEON_AI_LEVEL
        );
      }
      // 敵のスキンを同期
      syncEnemySkin(data.enemyConfig.id, data.enemyConfig.currentSkin);
    }

    // 再開時は「battle」等の途中状態であっても安全に対戦相手選択画面へ復帰させる
    const restoredState = data.dungeonState || 'select_opponent';
    GameState.dungeonState =
      restoredState === 'battle' ? 'select_opponent' : restoredState;
    if (data.playerHP !== undefined) GameState.dungeonPlayerHP = data.playerHP;
    GameState.gameMode = 'battle_dungeon';

    // 再描画を促す
    if (window.renderBattleDungeonReact) window.renderBattleDungeonReact();
    return true;
  } catch (e) {
    // 【データ損失防止】パース成功後の復元ロジックや描画時（React側）の例外ではセーブデータを保護するため削除しない
    console.error('Failed to restore dungeon save', e);
    return false;
  }
}

export function clearDungeonSave() {
  localStorage.removeItem('mini_card_battle_dungeon_save');
}

/**
 * 選択されたレンタルデッキで試練の宮殿の挑戦を開始し、導入会話画面へ遷移する。
 * 英語モード時は導入会話・モブ台詞チャンクの遅延ロード完了を待ってから会話を構築する。
 *
 * @param {Object} deckData - 選択されたレンタルデッキ候補オブジェクト
 * @returns {Promise<void>}
 */
export async function selectRentalDeck(deckData) {
  if (isDungeonActionPending) return;
  isDungeonActionPending = true;
  try {
    playSound(SOUNDS.seSelect);
    if (isEnglish()) {
      ensureDungeonTalkEnLoaded();
      await Promise.all([
        ensureDungeonIntroEnLoaded(),
        ensureDungeonMobEnLoaded(),
      ]);
    }
    // 初期デッキ付与（所持プール）
    GameState.dungeonCards = [...deckData.deck];
    // 初期デッキ選択状態（デッキ）をセット
    GameState.playerDeckSelection = [...deckData.deck]
      .map((id) => {
        const template = CARD_MASTER.find((c) => c.id === id);
        return template ? { ...template } : null;
      })
      .filter(Boolean);
    GameState.playerSpecialDeckSelection = Array.isArray(deckData.specialDeck)
      ? deckData.specialDeck
          .map((id) => {
            const template = CARD_MASTER.find((c) => c.id === id);
            return template ? { ...template } : null;
          })
          .filter(Boolean)
      : [];

    // モブカードリーダーの場合はロード済み言語の最新台詞へ再同期したプレイヤー設定を適用
    const rawPlayerConfig = deckData.originalData;
    GameState.playerConfig = rawPlayerConfig?.leaderCardId
      ? hydratePlayerConfig(
          rawPlayerConfig.id,
          rawPlayerConfig,
          GameState.playerSkins
        )
      : rawPlayerConfig;

    // 対戦相手候補を生成
    generateNextOpponents();

    // 会話キューの組み立て（選んだリーダーのイラストを中央表示 → ナレーション → セリフ）
    GameState.dialogueQueue = buildDungeonIntroDialogue(deckData);
    GameState.currentDialogueIndex = 0;
    GameState.appState = 'dungeon_intro_dialogue';
    GameState.dungeonState = 'select_opponent';

    // 会話中にリロード・離脱してもデッキや対戦相手が失われないよう即座にセーブ
    saveDungeonProgress();

    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isDungeonActionPending = false;
  }
}

export function generateNextOpponents(callback) {
  GameState.dungeonOpponents = generateDungeonOpponentsList(
    GameState.dungeonWinStreak
  );
  if (callback) callback();
  if (window.renderBattleDungeonReact) window.renderBattleDungeonReact();
}

/**
 * 選択した対戦相手との試練の宮殿バトル前会話へ遷移する。
 * 英語モード時はモブ敵台詞チャンクの遅延ロード完了を待ってから対戦相手を復元する。
 *
 * @param {number} enemyIndex - `GameState.dungeonOpponents` 内の敵インデックス
 * @returns {Promise<void>}
 */
export async function startDungeonBattle(enemyIndex) {
  if (isDungeonActionPending) return;
  isDungeonActionPending = true;
  try {
    playSound(SOUNDS.seClick);
    const rawEnemy = GameState.dungeonOpponents[enemyIndex];
    if (!rawEnemy) return;

    if (isEnglish()) {
      await ensureDungeonMobEnLoaded();
    }

    const enemy = hydrateDungeonOpponent(rawEnemy) || rawEnemy;

    if (!enemy.dungeonDeck || enemy.dungeonDeck.length === 0) {
      enemy.dungeonDeck = resolveDungeonDeck(
        enemy.leaderCardId,
        enemy.fixedAiLevel || DEFAULT_DUNGEON_AI_LEVEL
      );
    }

    // モブカードリーダーをプレイヤーが使用している場合も現在言語の最新台詞へ同期
    if (GameState.playerConfig?.leaderCardId) {
      GameState.playerConfig = hydratePlayerConfig(
        GameState.playerConfig.id,
        GameState.playerConfig,
        GameState.playerSkins
      );
    }

    // 敵の設定を反映
    GameState.enemyConfig = enemy;
    GameState.aiLevel = enemy.fixedAiLevel || DEFAULT_DUNGEON_AI_LEVEL;
    GameState.difficulty = DEFAULT_DUNGEON_DIFFICULTY;
    GameState.dungeonState = 'battle';
    GameState.selectedStageId = 'dungeon';

    // 敵のスキンを同期
    syncEnemySkin(enemy.id, enemy.currentSkin);

    // ダンジョン敵の場合は専用デッキを設定
    if (enemy.dungeonDeck) {
      GameState.enemyDeckConfig = enemy.dungeonDeck;
    }

    // 会話シーンのセットアップへ
    GameState.appState = 'pre_dialogue';
    const enemyPreBattleText = getLocalizedPreBattleLine(
      enemy,
      enemy.currentSkin || 'default',
      isEnglish(),
      enemy.preBattleLine || t('modes:dialogue.defaultPreBattle')
    );
    GameState.dialogueQueue = [{ speaker: 'enemy', text: enemyPreBattleText }];
    setupDialogueScreen();
  } finally {
    isDungeonActionPending = false;
  }
}

export function winDungeonBattle() {
  GameState.dungeonWinStreak += 1;
  if (GameState.dungeonWinStreak > GameState.dungeonMaxWinStreak) {
    GameState.dungeonMaxWinStreak = GameState.dungeonWinStreak;
    localStorage.setItem(
      'mini_card_battle_dungeon_max_streak',
      GameState.dungeonMaxWinStreak
    );
  }
  if (typeof window.incrementStat === 'function') {
    window.incrementStat(
      'maxDungeonFloor',
      null,
      GameState.dungeonWinStreak + 1
    );
  }
  GameState.dungeonState = 'reward';
  GameState.dungeonPlayerHP = GameState.playerHP; // 現在のHPを引き継ぐ

  // 勝利直後に保存（報酬選択前でも中断可能にするため）
  saveDungeonProgress();

  switchScreen('screen-battle-dungeon');
  if (window.renderBattleDungeonReact) window.renderBattleDungeonReact();
}

export function selectRewardCard(cardId) {
  playSound(SOUNDS.seGet);
  GameState.dungeonCards.push(cardId);
  GameState.dungeonState = 'select_opponent';
  generateNextOpponents(() => {
    // 報酬獲得後に保存
    saveDungeonProgress();
  });
}

export function loseDungeonBattle() {
  // 試練の宮殿にリトライ機能はないため、直ちにリタイア処理（ポイント精算）へ移行する
  retireDungeon();
}

export function calculateDungeonPoints(winStreak) {
  if (winStreak <= 0) return 0;

  const basePoints = Math.floor(winStreak / 10) * 10;
  const remainder = winStreak % 10;

  let remainderPoints = 0;
  if (remainder === 1 || remainder === 2) remainderPoints = 1;
  else if (remainder === 3 || remainder === 4) remainderPoints = 2;
  else if (remainder === 5) remainderPoints = 3;
  else if (remainder === 6 || remainder === 7) remainderPoints = 4;
  else if (remainder === 8 || remainder === 9) remainderPoints = 5;

  // 50階ごとの高難易度ボス撃破ボーナス (+10pt/回)
  const highBossBonus = Math.floor(winStreak / 50) * 10;

  return basePoints + remainderPoints + highBossBonus;
}

export function retireDungeon() {
  const currentStreak = GameState.dungeonWinStreak || 0;
  const earnedPoints = calculateDungeonPoints(currentStreak);

  GameState.dungeonCards = [];
  GameState.dungeonWinStreak = 0;
  GameState.dungeonOpponents = [];
  GameState.dungeonState = 'none';
  delete GameState.dungeonPlayerHP;
  GameState.gameMode = null; // ゲームモードをクリア

  // 中断データを削除
  clearDungeonSave();

  // モード終了に伴い、通常デッキをリロードして GameState.decks を正常状態に復元する
  loadDeck();

  if (earnedPoints > 0) {
    let currentPts = parseInt(localStorage.getItem(CHALLENGE_POINTS_KEY)) || 0;
    let totalPts =
      parseInt(localStorage.getItem(CHALLENGE_TOTAL_POINTS_KEY)) || 0;
    currentPts += earnedPoints;
    totalPts += earnedPoints;
    localStorage.setItem(CHALLENGE_POINTS_KEY, currentPts);
    localStorage.setItem(CHALLENGE_TOTAL_POINTS_KEY, totalPts);

    const maxStreak = Math.max(
      GameState.dungeonMaxWinStreak || 0,
      currentStreak
    );

    // サーバーへの同期処理を走らせる（keepalive: true により画面遷移しても裏で最後まで送信されます）
    savePointsToServer('update_challenge_points.php', currentPts, totalPts, {
      max_streak: maxStreak,
    });

    showPointAcquisitionModal({
      title: t('battle:result.dungeonEndTitle'),
      message: t('battle:result.dungeonEndMessage', {
        reached: currentStreak + 1,
        cleared: currentStreak,
        points: earnedPoints,
      }),
      points: earnedPoints,
      totalPoints: totalPts,
      color: '#facc15',
      darkColor: '#eab308',
      onClose: () => {
        showDungeonMenu();
      },
    });
  } else {
    showDungeonMenu(); // ダンジョンメニューに戻る
  }
}

/**
 * 試練の宮殿の「リーダーと話す」会話を開始する。
 * 英語モード時はリーダー会話チャンクの遅延ロード完了を待ってから会話を構築する。
 *
 * @returns {Promise<void>}
 */
export async function startDungeonLeaderTalk() {
  if (isDungeonActionPending) return;
  isDungeonActionPending = true;
  try {
    playSound(SOUNDS.seClick);
    if (isEnglish()) {
      await ensureDungeonTalkEnLoaded();
    }
    const floor = (GameState.dungeonWinStreak || 0) + 1;

    // コンテキスト情報を収集して会話生成関数に渡す
    const context = {
      floor,
      hp: GameState.dungeonPlayerHP ?? 20,
      deckSize: (GameState.dungeonCards || []).length,
    };

    GameState.dialogueQueue = buildDungeonLeaderTalkDialogue(
      context,
      GameState.playerConfig
    );
    GameState.currentDialogueIndex = 0;
    GameState.appState = 'dungeon_talk_dialogue';

    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isDungeonActionPending = false;
  }
}

export function handleBattleDungeonProgression() {
  if (
    GameState.appState === 'dungeon_intro_dialogue' ||
    GameState.appState === 'dungeon_talk_dialogue'
  ) {
    GameState.dungeonState = 'select_opponent';
    saveDungeonProgress();
    performFadeTransition(() => {
      switchScreen('screen-battle-dungeon');
      if (window.renderBattleDungeonReact) window.renderBattleDungeonReact();
    });
  } else if (GameState.appState === 'pre_dialogue') {
    GameState.appState = 'select_player';
    startBattleFlow();
  } else if (GameState.appState === 'post_dialogue') {
    performFadeTransition(() => {
      GameState.appState = 'menu';
      if (GameState.lastBattleResult === 'win') {
        winDungeonBattle();
      } else {
        loseDungeonBattle();
      }
    });
  }
}
