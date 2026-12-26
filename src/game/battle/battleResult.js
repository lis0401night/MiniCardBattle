/**
 * @fileoverview バトルの勝敗判定や終了処理、それに伴う報酬付与・ダイアログ設定などを担当するモジュール。
 */

import { isEnglish, t } from '../../i18n/index.js';
import {
  ensureStoryBundleEnLoaded,
  getLocalizedFallbackStoryDialogue,
  getLocalizedPlayerTalks,
  getLocalizedStoryDialogueEntry,
  getLocalizedStoryNarrations,
} from '../../i18n/storyLoader.js';
import {
  ensureDungeonMobEnLoaded,
  ensureTournamentEnLoaded,
} from '../../i18n/eventDialoguesLoader.js';
import { resolveBattleLeaderDisplayName } from '../../i18n/masterAccessors.js';
import { GameState } from '../../state/gameState.js';
import {
  closeSkillConfirm,
  triggerFinishVisuals,
  updateBattleUIHook,
} from '../../services/uiBattle.js';
import { dispatchBattleAction } from './battleQueue.js';
import { resetOnlineChoiceSync } from './onlineChoiceSync.js';
import { resetThinkingState } from './thinkingState.js';
import { battleEvents } from './events/battleEventEmitter.js';
import {
  checkIsBattleRewardEligible,
  checkIsCardDropEligible,
  checkIsFortuneMode,
  checkIsMissionEligible,
  getDialogue,
  getFortuneHandicapsStorageKey,
  getOrCreateUUID,
  getSeededRandom,
  loadHighDifficultyClearedData,
  playSound,
  resolvePlayerName,
  saveHighDifficultyClearedData,
  stopAllBGM,
  switchScreen,
} from '../../utils/gameUtils.js';
import {
  cancelBattleDisconnectHandlers,
  clearActionQueueAndRegenerateSeed,
  clearActiveBattleSession,
  getIsHost,
  markQuickMatchEnded,
  multiplayerCallbacks,
  resetRoomStatusToWaiting,
} from '../../services/multiplayer.js';
import {
  checkFortuneAchievements,
  incrementStat,
} from '../../utils/constants/achievements.js';
import { AUDIO_INSTANCES, SOUNDS } from '../../utils/sounds.js';
import { cleanupVoiceBuffers } from '../../utils/constants/voices.js';
import { cleanupTutorial, handleTutorialEnd } from '../tutorialEngine.js';
import { cleanupOnlineTimer } from './onlineTimer.js';
import { cleanupOnlineDisconnectManager } from './onlineDisconnectManager.js';
import {
  STORY_BGM_CHANGE_BATTLE,
  STORY_LATE_DIALOGUE_BATTLE,
} from '../../utils/constants/storyDialogues.js';
import { getTournamentPostBattleAnnounce } from '../../utils/constants/eventTournamentDialogues.js';
import { saveTournamentProgress } from '../tournament.js';
import { getDungeonCharacterDialogue } from '../../utils/constants/battleDungeonCharacter.js';
import { setupDialogueScreen } from '../../services/uiDialogue.js';
import {
  calculateFortuneTotalPointsFromCleared,
  reconcilePointsWithPurchases,
  recordDefenseBattleToServer,
  recordQuickBattleToServer,
  savePointsToServer,
} from '../../utils/apiUtils.js';
import {
  showAlertModal,
  showConfirmModal,
  showPointAcquisitionModal,
} from '../../services/uiModals.js';
import { recordDailyMissionWin } from '../../services/dailyMissions.js';
import {
  getQuickRating,
  recordQuickMatchWin,
} from '../../utils/constants/battlePass.js';
import {
  DEFENSE_POINTS_KEY,
  DEFENSE_SUCCESS_POINTS,
  DEFENSE_TOTAL_POINTS_KEY,
  DEFENSE_TARGETS_KEY,
  EXCHANGE_LINEUPS_BY_MODE,
  FORTUNE_POINTS_KEY,
  FORTUNE_TOTAL_POINTS_KEY,
  HIGH_DIFFICULTY_POINTS_KEY,
  HIGH_DIFFICULTY_REWARD_POINTS,
  HIGH_DIFFICULTY_TOTAL_POINTS_KEY,
  MAX_CARD_COPIES,
  DIFFICULTY,
} from '../../utils/constants/config.js';
import {
  calculateFortuneRewards,
  loadFortuneClearedData,
  saveFortuneClearedData,
} from '../../utils/constants/fortuneRewards.js';
import { ENEMY_DECKS } from '../../utils/constants/enemy_decks.js';
import { simulateTournamentRound } from '../tournament.js';
import { toDeckObjects } from '../../utils/deckUtils.js';

/** フィニッシュ演出から endBattle 起動までの待機時間 (ms) */
const FINISH_VISUAL_DURATION_MS = 2000;

/** バトル終了から結果処理開始までの待機時間 (ms) */
const BATTLE_RESULT_DELAY_MS = 1500;

/** 防衛戦の獲得ポイント配点 */
const DEFENSE_WIN_POINTS = {
  /** 格下または同格の相手に勝利 */
  EQUAL_OR_LOWER: 1,
  /** 格上の相手に勝利 */
  HIGHER: 3,
  /** 総ポイントが2倍以上の相手に勝利 */
  FAR_HIGHER: 5,
};

/** 「格上」判定を強化する総ポイント倍率 */
const DEFENSE_FAR_HIGHER_RATIO = 2;

/**
 * プレイヤーおよび敵のHPを判定し、勝敗が決したかチェックする。
 * 勝敗確定時はバトル終了フラグを立て、フィニッシュ演出および endBattle を起動する。
 * @returns {boolean} 勝敗が確定した場合は true
 */
export function checkWinCondition() {
  if (GameState.isBattleEnded) return true;

  if (GameState.playerHP <= 0 || GameState.enemyHP <= 0) {
    GameState.isBattleEnded = true;
    triggerFinishVisuals();
    setTimeout(endBattle, FINISH_VISUAL_DURATION_MS);
    return true;
  }
  return false;
}

/**
 * リーダースキル確認モーダルから実行ボタンを押した時の処理
 * dispatchBattleAction（battleQueue.js）に依存するため、結果処理モジュールに配置する
 */
export function executeSkillFromConfirm() {
  // 実行直前にもう一度チェック
  if (
    GameState.isProcessing ||
    GameState.isBattleEnded ||
    GameState.currentTurn !== 'player'
  ) {
    return;
  }
  closeSkillConfirm();
  dispatchBattleAction({ type: 'leaderSkill', owner: 'blue' });
}

/**
 * イベントモード文字列（例: 'event_android_high'）からキャラクターID（例: 'android'）を抽出するヘルパー関数
 * @param {string} gameMode - ゲームモード文字列
 * @param {string} suffix - 接尾辞（例: '_high', '_fortune'）
 * @returns {string} キャラクターID
 */
function extractEventCharacterId(gameMode, suffix) {
  if (!gameMode || typeof gameMode !== 'string') return '';
  return gameMode.replace('event_', '').replace(suffix, '');
}

/**
 * バトル終了時のモードに応じた BGM 再生を行う
 */
function playPostBattleBGM() {
  if (GameState.gameMode === 'battle_dungeon') {
    playSound(AUDIO_INSTANCES.bgmChallenge);
  } else if (GameState.gameMode === 'defense_attack') {
    playSound(AUDIO_INSTANCES.bgmDefense);
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_fortune')
  ) {
    playSound(AUDIO_INSTANCES.bgmFortune1);
  } else if (GameState.gameMode === 'high_difficulty') {
    playSound(AUDIO_INSTANCES.bgmHighDifficulty);
  } else if (GameState.gameMode === 'tournament') {
    playSound(AUDIO_INSTANCES.bgmTournament1);
  } else if (GameState.gameMode === 'story') {
    const targetBgm =
      GameState.battleCount >= STORY_BGM_CHANGE_BATTLE
        ? AUDIO_INSTANCES.bgmStory02
        : AUDIO_INSTANCES.bgmStory01;
    playSound(targetBgm);
  } else {
    playSound(AUDIO_INSTANCES.bgmTitle);
  }
}

/**
 * 勝敗やゲームモードに応じた戦闘後会話ダイアログキューを構築し、`GameState.dialogueQueue` に設定する。
 *
 * @returns {void}
 */
function buildResultDialogueQueue() {
  if (GameState.gameMode === 'story' && GameState.lastBattleResult === 'win') {
    const playerId = GameState.playerConfig.id;
    const isShadow = GameState.enemyConfig.isShadow;
    const enemyId = isShadow ? 'shadow' : GameState.enemyConfig.id;
    const battleCount = GameState.battleCount;
    const useEn = isEnglish();

    const isLate = battleCount >= STORY_LATE_DIALOGUE_BATTLE;
    const postDialogs =
      getLocalizedStoryDialogueEntry(
        playerId,
        enemyId,
        isLate,
        'post',
        useEn
      ) ||
      getLocalizedFallbackStoryDialogue(
        playerId,
        isShadow ? playerId : enemyId,
        false,
        isLate,
        useEn
      );

    const playerTalk = getLocalizedPlayerTalks(
      playerId,
      battleCount,
      useEn
    ) || [
      t('modes:dialogue.defaultPlayerTalk1'),
      t('modes:dialogue.defaultPlayerTalk2'),
    ];
    const postNarrations = getLocalizedStoryNarrations(
      battleCount,
      'post',
      useEn
    ) || [t('modes:dialogue.defaultStoryPostNarration')];

    let queue = [...postDialogs];

    queue.push({
      speaker: 'player',
      text: '',
      isTransition: true,
    });

    if (Array.isArray(playerTalk)) {
      playerTalk.forEach((text) => {
        queue.push({ speaker: 'player', text });
      });
    } else {
      queue.push({ speaker: 'player', text: playerTalk });
    }

    postNarrations.forEach((text) => {
      if (text && typeof text === 'object') {
        queue.push(text);
      } else {
        queue.push({ speaker: 'narrator', text });
      }
    });

    GameState.dialogueQueue = queue;
  } else if (GameState.lastBattleResult === 'win') {
    GameState.dialogueQueue = [
      {
        speaker: 'enemy',
        text: getDialogue(
          GameState.enemyConfig,
          GameState.playerConfig,
          'lose',
          'enemy'
        ),
      },
      {
        speaker: 'player',
        text: getDialogue(
          GameState.playerConfig,
          GameState.enemyConfig,
          'win',
          'player'
        ),
      },
    ];
  } else if (GameState.lastBattleResult === 'lose') {
    GameState.dialogueQueue = [
      {
        speaker: 'player',
        text: getDialogue(
          GameState.playerConfig,
          GameState.enemyConfig,
          'lose',
          'player'
        ),
      },
      {
        speaker: 'enemy',
        text: getDialogue(
          GameState.enemyConfig,
          GameState.playerConfig,
          'win',
          'enemy'
        ),
      },
    ];
  } else {
    GameState.dialogueQueue = [
      { speaker: 'narrator', text: t('battle:result.draw') },
    ];
  }

  if (GameState.gameMode === 'tournament' && GameState.tournament) {
    const currentRound = GameState.tournament.round;
    const playerWon = GameState.lastBattleResult === 'win';
    const announceLines = getTournamentPostBattleAnnounce(
      currentRound,
      playerWon,
      GameState.playerConfig,
      GameState.enemyConfig
    );
    GameState.dialogueQueue = [...GameState.dialogueQueue, ...announceLines];
  }
}

/**
 * 試練の宮殿（ダンジョン）モードの終了処理を実行する。
 * @returns {boolean} 処理を完結し、後続のドロップ抽選等をスキップする場合は true
 */
function resolveDungeonResult() {
  if (GameState.gameMode !== 'battle_dungeon') return false;

  if (GameState.lastBattleResult === 'draw') {
    cleanupBattleState();
    setupDialogueScreen();
    return true;
  }

  const opp = GameState.enemyConfig || {};
  const dialogueData = getDungeonCharacterDialogue(
    opp.id || opp.leaderCardId,
    opp
  );
  const dialogueObj = opp.dialogue || dialogueData?.dialogue || {};
  const endText =
    GameState.lastBattleResult === 'win'
      ? dialogueObj?.lose?.default ||
        dialogueData?.dialogue?.lose?.default ||
        ''
      : dialogueObj?.win?.default || dialogueData?.dialogue?.win?.default || '';

  GameState.dialogueQueue = endText
    ? [{ speaker: 'enemy', text: endText }]
    : [];
  cleanupBattleState();
  setupDialogueScreen();
  return true;
}

/**
 * 防衛戦モードの終了処理（ポイント計算・履歴送信・一覧画面遷移等）を実行する。
 * @returns {boolean} 処理を完結し、後続のドロップ抽選等をスキップする場合は true
 */
function resolveDefenseResult() {
  // 勝敗結果に関わらず消化した防衛ターゲット一覧のキャッシュを消去する
  localStorage.removeItem(DEFENSE_TARGETS_KEY);

  if (GameState.gameMode !== 'defense_attack') return false;

  // 対象の防衛者宛に防衛履歴（勝敗、攻撃者情報、攻撃デッキ）を送信
  const enemyUuid = GameState.enemyConfig?.uuid;
  if (enemyUuid) {
    const activeDeckIdx = GameState.currentDeckIndex || 0;
    const activeDeck = GameState.decks?.[activeDeckIdx] || GameState.decks?.[0];
    const attackerDeckObjects =
      Array.isArray(GameState.battleStartPlayerDeckObjects) &&
      GameState.battleStartPlayerDeckObjects.length > 0
        ? GameState.battleStartPlayerDeckObjects
        : toDeckObjects(
            activeDeck?.cards,
            activeDeck?.premiumCards || GameState.premiumCards
          );
    const attackerName = resolvePlayerName();
    const playerCharId = GameState.playerConfig?.id || 'android';
    const attackerCharacter = playerCharId;
    const attackerSkin =
      (GameState.playerSkins && GameState.playerSkins[playerCharId]) ||
      'default';
    const attackerTotalPoints =
      parseInt(localStorage.getItem(DEFENSE_TOTAL_POINTS_KEY), 10) || 0;

    const defenderDeckObjects =
      Array.isArray(GameState.battleStartEnemyDeckObjects) &&
      GameState.battleStartEnemyDeckObjects.length > 0
        ? GameState.battleStartEnemyDeckObjects
        : toDeckObjects(
            GameState.enemyDeckSelection || GameState.enemyDeck,
            GameState.enemyConfig?.premiumCards || []
          );
    const defenderCharacter =
      GameState.enemyConfig?.character ||
      GameState.enemyConfig?.id ||
      'android';
    // 敵スキンは enemyConfig だけでなく enemySkins マップにも保持されるため両方を参照
    // 解決できない場合は空文字を送り、サーバー側でのプレイヤーデータ補完フォールバックに委ねる
    const defenderCharId = GameState.enemyConfig?.id;
    const defenderSkin =
      GameState.enemyConfig?.skin ||
      (defenderCharId ? GameState.enemySkins?.[defenderCharId] : null) ||
      '';

    recordDefenseBattleToServer(enemyUuid, {
      attackerUuid: getOrCreateUUID(),
      attackerName,
      attackerCharacter,
      attackerSkin,
      attackerTotalPoints,
      attackerDeck: attackerDeckObjects,
      defenderCharacter,
      defenderSkin,
      defenderDeck: defenderDeckObjects,
      result: GameState.lastBattleResult,
    }).catch((err) => console.error('Failed to record defense battle:', err));
  }

  if (GameState.lastBattleResult === 'win') {
    const myCurrentPoints =
      parseInt(localStorage.getItem(DEFENSE_POINTS_KEY), 10) || 0;
    const myTotalPoints =
      parseInt(localStorage.getItem(DEFENSE_TOTAL_POINTS_KEY), 10) ||
      myCurrentPoints;
    const enemyTotalPoints =
      GameState.enemyConfig?.total_points || GameState.enemyConfig?.points || 0;

    let winPoints = DEFENSE_WIN_POINTS.EQUAL_OR_LOWER;
    if (enemyTotalPoints > myTotalPoints) {
      if (
        enemyTotalPoints >= myTotalPoints * DEFENSE_FAR_HIGHER_RATIO &&
        myTotalPoints > 0
      ) {
        winPoints = DEFENSE_WIN_POINTS.FAR_HIGHER;
      } else {
        winPoints = DEFENSE_WIN_POINTS.HIGHER;
      }
    }

    if (GameState.enemyConfig?.calculatedWinPoints) {
      winPoints = GameState.enemyConfig.calculatedWinPoints;
    }

    const newCurrentPoints = myCurrentPoints + winPoints;
    const newTotalPoints = myTotalPoints + winPoints;

    // ローカル保存
    localStorage.setItem(DEFENSE_POINTS_KEY, String(newCurrentPoints));
    localStorage.setItem(DEFENSE_TOTAL_POINTS_KEY, String(newTotalPoints));

    // サーバーへのポイント同期送信
    // ※サーバー送信失敗時もローカル数値を優先更新する。次回の syncModePoints 同期処理にて
    //   Math.max(local, server) により高い方のポイントが自動補正・同期される設計仕様。
    savePointsToServer(
      'update_defense_points.php',
      newCurrentPoints,
      newTotalPoints
    ).catch((err) =>
      console.error('防衛ポイントの同期送信に失敗しました:', err)
    );

    if (typeof incrementStat === 'function') {
      incrementStat('defenseAttackWins');
    }

    playSound(SOUNDS.seSkill);
    showAlertModal(
      t('battle:result.defenseWinMessage', { points: winPoints }),
      () => {
        cleanupBattleState();
        setupDialogueScreen();
      }
    );
    return true;
  } else if (GameState.lastBattleResult === 'lose') {
    // 負けた場合は敵防衛者に3ポイントと防衛回数を付与する
    // ※防衛側プレイヤーへのポイント加算（非冪等）。通信失敗時はログ出力のみ（ゲーム仕様上、厳密な再送処理は不要）。
    if (enemyUuid) {
      savePointsToServer('update_defense_points.php', 0, 0, {
        uuid: enemyUuid,
        points: DEFENSE_SUCCESS_POINTS,
        total_points: DEFENSE_SUCCESS_POINTS,
        increment: true,
        defense_wins: 1,
      }).catch((err) => {
        console.error(
          '防衛側プレイヤーへのポイント加算送信に失敗しました:',
          err
        );
      });
    }

    cleanupBattleState();
    setupDialogueScreen();
    return true;
  } else {
    cleanupBattleState();
    setupDialogueScreen();
    return true;
  }
}

/**
 * 運命の邂逅（Fortune）イベントの報酬およびポイント計算・更新処理を実行する。
 * クリア済み特級目標から正規総ポイントを算出し、所持ポイントの整合性修復およびサーバー同期を確実に実行する。
 * @returns {boolean} 処理を完結し、後続のドロップ抽選等をスキップする場合は true
 */
function resolveFortuneRewards() {
  if (!(
    GameState.lastBattleResult === 'win' &&
    checkIsFortuneMode(GameState.gameMode)
  )) {
    return false;
  }

  const fortuneCharId = extractEventCharacterId(GameState.gameMode, '_fortune');
  if (!fortuneCharId) return false;

  // GameState.fortuneHandicaps が未定義または空の場合は、対戦相手のLocalStorageから安全にフォールバック取得
  let currentHandicaps = GameState.fortuneHandicaps;
  if (!currentHandicaps || typeof currentHandicaps !== 'object') {
    try {
      const storageKey = getFortuneHandicapsStorageKey(fortuneCharId);
      const saved = localStorage.getItem(storageKey);
      currentHandicaps = saved ? JSON.parse(saved) : {};
    } catch {
      currentHandicaps = {};
    }
  }

  const { clearedHandicaps, maxGradeLevel, maxTotalCost } =
    loadFortuneClearedData(fortuneCharId);

  const result = calculateFortuneRewards(
    fortuneCharId,
    currentHandicaps,
    clearedHandicaps,
    maxGradeLevel,
    maxTotalCost
  );

  saveFortuneClearedData(
    fortuneCharId,
    result.newClearedHandicaps,
    result.newMaxGradeLevel,
    result.newMaxTotalCost
  );

  // マキナ・アンジェ・ベルカの最新クリアデータを取得
  const currentClearedAuto = loadFortuneClearedData('automata');
  const currentClearedValk = loadFortuneClearedData('valkyria');
  const currentClearedDaug = loadFortuneClearedData('daughter');

  // クリア済み実績から理論上の正規総ポイントを再計算（最大216Pt）
  const finalTotalPts = calculateFortuneTotalPointsFromCleared(
    currentClearedAuto,
    currentClearedValk,
    currentClearedDaug
  );

  let rawCurrentPts =
    parseInt(localStorage.getItem(FORTUNE_POINTS_KEY), 10) || 0;
  if (result.totalEarned > 0) {
    rawCurrentPts += result.totalEarned;
  }

  // 交換済みアイテムと総ポイントの整合性修復を実行
  const recon = reconcilePointsWithPurchases(
    rawCurrentPts,
    finalTotalPts,
    EXCHANGE_LINEUPS_BY_MODE.fortune,
    null,
    'fortune'
  );
  const finalCurrentPts = recon.current;

  // ローカルストレージに正規化後の値を保存
  localStorage.setItem(FORTUNE_POINTS_KEY, String(finalCurrentPts));
  localStorage.setItem(FORTUNE_TOTAL_POINTS_KEY, String(finalTotalPts));

  const overallMaxGrade = Math.max(
    currentClearedAuto.maxGradeLevel || 0,
    currentClearedValk.maxGradeLevel || 0,
    currentClearedDaug.maxGradeLevel || 0,
    0
  );

  const fortuneSyncExtra = {
    fortune_max_grade: overallMaxGrade,
    fortune_cleared: JSON.stringify({
      automata: currentClearedAuto.clearedHandicaps || {},
      valkyria: currentClearedValk.clearedHandicaps || {},
      daughter: currentClearedDaug.clearedHandicaps || {},
    }),
    fortune_max_total_cost: Math.max(
      currentClearedAuto.maxTotalCost || 0,
      currentClearedValk.maxTotalCost || 0,
      currentClearedDaug.maxTotalCost || 0
    ),
    fortune_max_total_cost_automata: currentClearedAuto.maxTotalCost || 0,
    fortune_max_total_cost_valkyria: currentClearedValk.maxTotalCost || 0,
    fortune_max_total_cost_daughter: currentClearedDaug.maxTotalCost || 0,
  };

  savePointsToServer(
    'update_fortune_points.php',
    finalCurrentPts,
    finalTotalPts,
    fortuneSyncExtra
  ).catch((err) =>
    console.error('運命の邂逅ポイントの同期送信に失敗しました:', err)
  );

  checkFortuneAchievements();

  if (result.totalEarned > 0) {
    let breakdownText = '';
    result.breakdown.forEach((item) => {
      if (item.type === 'handicap') {
        breakdownText += `\n  ${item.name}: +${item.points}pt`;
      } else if (item.type === 'grade') {
        breakdownText += t('battle:result.fortuneGradeBreakdown', {
          label: item.label,
          points: item.points,
        });
      }
    });

    playSound(SOUNDS.seSkill);
    showPointAcquisitionModal({
      title: t('battle:result.fortuneAchievementTitle'),
      message: t('battle:result.fortuneAchievementMessage', {
        points: result.totalEarned,
        breakdown: breakdownText,
      }),
      points: result.totalEarned,
      totalPoints: finalTotalPts,
      color: '#f97316',
      darkColor: '#ea580c',
      onClose: () => {
        cleanupBattleState();
        GameState.appState = 'post_dialogue';
        setupDialogueScreen();
      },
    });
    return true;
  } else {
    cleanupBattleState();
    GameState.appState = 'post_dialogue';
    setupDialogueScreen();
    return true;
  }
}

/**
 * 高難易度イベント（超級）の報酬およびポイント計算・更新処理を実行する。
 * 初回クリア時は HIGH_DIFFICULTY_REWARD_POINTS.FIRST_CLEAR、
 * 2回目以降は HIGH_DIFFICULTY_REWARD_POINTS.REPEAT_CLEAR を付与する。
 * カード獲得演出（RewardOverlay）の終了後、またはドロップ対象カードがない場合に呼び出される。
 * @returns {boolean} 高難易度イベントのポイント付与・モーダル表示を実行した場合は true
 */
export function resolveHighDifficultyRewards() {
  if (!(
    GameState.lastBattleResult === 'win' &&
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_high')
  )) {
    return false;
  }

  const highCharId = extractEventCharacterId(GameState.gameMode, '_high');
  const clearedData = loadHighDifficultyClearedData();
  const isFirstClear = !clearedData[highCharId];
  const earnedPts = isFirstClear
    ? HIGH_DIFFICULTY_REWARD_POINTS.FIRST_CLEAR
    : HIGH_DIFFICULTY_REWARD_POINTS.REPEAT_CLEAR;

  let currentPts =
    parseInt(localStorage.getItem(HIGH_DIFFICULTY_POINTS_KEY), 10) || 0;
  let totalPts =
    parseInt(localStorage.getItem(HIGH_DIFFICULTY_TOTAL_POINTS_KEY), 10) || 0;
  currentPts += earnedPts;
  totalPts += earnedPts;

  localStorage.setItem(HIGH_DIFFICULTY_POINTS_KEY, String(currentPts));
  localStorage.setItem(HIGH_DIFFICULTY_TOTAL_POINTS_KEY, String(totalPts));

  let updatedClearedData = clearedData;
  if (isFirstClear) {
    updatedClearedData = saveHighDifficultyClearedData(highCharId);
  }

  savePointsToServer(
    'update_high_difficulty_points.php',
    currentPts,
    totalPts,
    {
      high_difficulty_cleared: JSON.stringify(updatedClearedData),
    }
  ).catch((err) =>
    console.error('高難易度ポイントの同期送信に失敗しました:', err)
  );

  // 実績・クリア回数のインクリメント
  if (typeof incrementStat === 'function') {
    incrementStat('eventClear', `${highCharId}_high`);
  }

  playSound(SOUNDS.seSkill);
  showPointAcquisitionModal({
    title: isFirstClear
      ? t('battle:result.highDiffFirstClearTitle')
      : t('battle:result.highDiffClearTitle'),
    message: isFirstClear
      ? t('battle:result.highDiffFirstClearMessage', { points: earnedPts })
      : t('battle:result.highDiffClearMessage', { points: earnedPts }),
    points: earnedPts,
    totalPoints: totalPts,
    color: '#ef4444',
    darkColor: '#dc2626',
    onClose: () => {
      cleanupBattleState();
      GameState.appState = 'post_dialogue';
      setupDialogueScreen();
    },
  });

  return true;
}

/**
 * バトル勝利時のカードドロップ抽選および報酬画面への遷移を実行する。
 * ※ ホワイトリスト方式（checkIsCardDropEligible）により、許可されたモード（ストーリー、フリー対戦、高難易度イベント）のみ抽選を行う。
 *   他モード（運命の邂逅、トーナメント、防衛戦、ダンジョン等）は自動的に除外される。
 * @returns {boolean} 報酬画面を表示した場合は true
 */
function resolveCardDrop() {
  if (
    GameState.lastBattleResult !== 'win' ||
    checkIsFortuneMode(GameState.gameMode) ||
    !checkIsCardDropEligible(GameState.gameMode)
  ) {
    return false;
  }

  let recipeId = GameState.enemyConfig?.id;
  if (GameState.gameMode?.startsWith('event_')) {
    if (GameState.gameMode?.endsWith('_high')) {
      const charId = extractEventCharacterId(GameState.gameMode, '_high');
      if (recipeId === charId) recipeId = `${charId}_high`;
    }
  }

  const diff =
    GameState.difficulty || GameState.storyDifficulty || DIFFICULTY.NORMAL;
  const diffKey =
    diff === DIFFICULTY.EASY
      ? 'easy'
      : diff === DIFFICULTY.HARD
        ? 'hard'
        : 'normal';

  let deckList = [];
  if (Array.isArray(ENEMY_DECKS[recipeId])) {
    deckList = ENEMY_DECKS[recipeId];
  } else if (ENEMY_DECKS[recipeId] && ENEMY_DECKS[recipeId][diffKey]) {
    deckList = ENEMY_DECKS[recipeId][diffKey];
  } else if (ENEMY_DECKS[recipeId] && ENEMY_DECKS[recipeId]['normal']) {
    deckList = ENEMY_DECKS[recipeId]['normal'];
  }

  if (deckList.length === 0) return false;

  const uniqueCards = [
    ...new Set(
      deckList
        .map((item) => (typeof item === 'string' ? item : item && item.id))
        .filter(Boolean)
    ),
  ];

  const availableCards = uniqueCards.filter((cid) => {
    const count = GameState.playerInventory?.[cid] || 0;
    return count < MAX_CARD_COPIES;
  });

  if (availableCards.length === 0) return false;

  const rewardCount = 1;
  const baseCards = [];
  const tempInventory = { ...GameState.playerInventory };

  for (let i = 0; i < rewardCount; i++) {
    const currentAvailable = uniqueCards.filter((cid) => {
      const count = tempInventory[cid] || 0;
      return count < MAX_CARD_COPIES;
    });

    if (currentAvailable.length > 0) {
      const rewardCardId =
        currentAvailable[
          Math.floor(getSeededRandom() * currentAvailable.length)
        ];
      baseCards.push(rewardCardId);
      tempInventory[rewardCardId] = (tempInventory[rewardCardId] || 0) + 1;
    }
  }

  const isMissionEligible = checkIsMissionEligible(GameState.gameMode);

  if (
    isMissionEligible &&
    window.showMissionResultReact &&
    baseCards.length > 0
  ) {
    window.showMissionResultReact(baseCards, uniqueCards);
    return true;
  } else if (window.showCardRewardReact && baseCards.length > 0) {
    window.showCardRewardReact(baseCards);
    return true;
  }

  return false;
}

/**
 * バトル終了時の後処理（勝敗画面モーダル表示、報酬計算、解放フラグ更新、BGM切り替え等）を実行する。
 */
export function endBattle() {
  // バトルが正常に決着したため、対戦中の切断コールバックを解除（会話中の相手退室による誤爆切断表示を防止）
  multiplayerCallbacks.onRoomClosed = null;

  if (typeof window.setSlowMotionReact === 'function') {
    window.setSlowMotionReact(false);
  }
  stopAllBGM();

  const isPlayerAlive = GameState.playerHP > 0;
  const isEnemyAlive = GameState.enemyHP > 0;
  if (isPlayerAlive && !isEnemyAlive) {
    GameState.lastBattleResult = 'win';
  } else if (!isPlayerAlive && isEnemyAlive) {
    GameState.lastBattleResult = 'lose';
  } else {
    GameState.lastBattleResult = 'draw';
  }

  GameState.currentTurn = null;
  if (updateBattleUIHook) updateBattleUIHook();
  GameState.isProcessing = false;

  if (
    GameState.gameMode === 'online' ||
    GameState.gameMode === 'online_quick'
  ) {
    if (
      GameState.onlineSubMode === 'quick' ||
      GameState.gameMode === 'online_quick'
    ) {
      // クイックマッチの場合: ルームステータスを 'ended' に変更し、会話中の第三者誤マッチングを完全に遮断
      markQuickMatchEnded().catch((e) =>
        console.warn('markQuickMatchEnded failed:', e)
      );
    } else {
      // ルームマッチの場合: ロビー再戦に向けてルームステータスを 'waiting' に戻す
      resetRoomStatusToWaiting().catch((e) =>
        console.warn('resetRoomStatusToWaiting failed:', e)
      );
      if (getIsHost()) {
        clearActionQueueAndRegenerateSeed();
      }
    }
  }

  if (
    GameState.lastBattleResult === 'win' &&
    typeof incrementStat === 'function' &&
    GameState.gameMode !== 'practice' &&
    GameState.gameMode !== 'tutorial'
  ) {
    incrementStat('freeBattleWins');
  }

  // クイックマッチ勝利数実績のカウント（対人およびCPU対戦）
  if (
    GameState.lastBattleResult === 'win' &&
    typeof incrementStat === 'function' &&
    (GameState.gameMode === 'online_quick' ||
      GameState.gameMode === 'online_quick_cpu' ||
      GameState.onlineSubMode === 'quick')
  ) {
    incrementStat('quickWins');
    // 対戦前の正規レートを取得（サーバーログ送信時、敗者の対戦前レートと基準時点を揃えるため）
    const preBattleRating = getQuickRating();

    // クイックマッチ勝利時のバトルパスポイント加算およびレート加算
    try {
      const isCpu = GameState.gameMode === 'online_quick_cpu';
      recordQuickMatchWin(isCpu);
    } catch (e) {
      console.warn('[BattleResult] recordQuickMatchWin failed:', e);
    }

    // クイックマッチ対人戦（PvP）の全体結果記録
    // ※ 二重送信防止の徹底: 対人戦の勝者（win）のみがサーバーへ結果を送信する（敗者は送信しない）
    const isQuickPvP =
      GameState.gameMode !== 'online_quick_cpu' &&
      (GameState.gameMode === 'online_quick' ||
        GameState.onlineSubMode === 'quick');

    if (isQuickPvP) {
      try {
        const qInfo = GameState.quickMatchInfo || {};
        const myUuid = qInfo.myUuid || getOrCreateUUID();
        const myName = qInfo.myName || resolvePlayerName();
        const myRating = preBattleRating;
        const myDeckObjects =
          Array.isArray(GameState.battleStartPlayerDeckObjects) &&
          GameState.battleStartPlayerDeckObjects.length > 0
            ? GameState.battleStartPlayerDeckObjects
            : toDeckObjects(
                GameState.playerDeckSelection || GameState.playerDeck || [],
                GameState.playerConfig?.premiumCards || []
              );

        const enemyUuid = qInfo.opponentUuid || '';
        const enemyName =
          qInfo.opponentName ||
          resolveBattleLeaderDisplayName(GameState.enemyConfig) ||
          t('battle:result.opponentFallback');
        const enemyRating = qInfo.opponentRating || 0;
        const enemyDeckObjects =
          Array.isArray(GameState.battleStartEnemyDeckObjects) &&
          GameState.battleStartEnemyDeckObjects.length > 0
            ? GameState.battleStartEnemyDeckObjects
            : toDeckObjects(
                GameState.enemyDeckSelection || GameState.enemyDeck || [],
                GameState.enemyConfig?.premiumCards || []
              );

        const winnerCharacter =
          GameState.playerConfig?.character ||
          GameState.playerConfig?.id ||
          'android';
        const winnerSkin =
          GameState.playerConfig?.skin ||
          GameState.playerSkins?.[winnerCharacter] ||
          'default';

        const loserCharacter =
          GameState.enemyConfig?.character ||
          GameState.enemyConfig?.id ||
          'android';
        const loserSkin =
          GameState.enemyConfig?.skin ||
          GameState.enemySkins?.[loserCharacter] ||
          'default';

        const matchId =
          qInfo.matchId ||
          `quick_${GameState.battleSeed || Date.now()}_${myUuid}_${enemyUuid}`;

        recordQuickBattleToServer({
          matchId,
          winnerUuid: myUuid,
          winnerName: myName,
          winnerCharacter,
          winnerSkin,
          winnerRating: myRating,
          winnerDeck: myDeckObjects,
          loserUuid: enemyUuid,
          loserName: enemyName,
          loserCharacter,
          loserSkin,
          loserRating: enemyRating,
          loserDeck: enemyDeckObjects,
          turns: GameState.turnCount || 1,
          result: 'win',
        }).catch((err) => {
          console.warn('[BattleResult] recordQuickBattleToServer failed:', err);
        });
      } catch (err) {
        console.warn('[BattleResult] Quick battle record prep failed:', err);
      }
    }
  }

  // デイリーミッション進捗記録（防衛戦・試練の宮殿・夢幻の闘技祭）
  if (GameState.lastBattleResult === 'win') {
    recordDailyMissionWin(GameState.gameMode);
  }

  if (isEnglish()) {
    if (GameState.gameMode === 'story') {
      ensureStoryBundleEnLoaded(GameState.playerConfig?.id);
    } else if (GameState.gameMode === 'tournament') {
      ensureTournamentEnLoaded();
    } else if (GameState.gameMode === 'battle_dungeon') {
      ensureDungeonMobEnLoaded();
    }
  }

  setTimeout(async () => {
    playPostBattleBGM();
    GameState.appState = 'post_dialogue';

    if (GameState.gameMode === 'tutorial') {
      cleanupBattleState();
      handleTutorialEnd();
      return;
    }

    if (isEnglish()) {
      if (GameState.gameMode === 'story') {
        await ensureStoryBundleEnLoaded(GameState.playerConfig?.id);
      } else if (GameState.gameMode === 'tournament') {
        await ensureTournamentEnLoaded();
      } else if (GameState.gameMode === 'battle_dungeon') {
        await ensureDungeonMobEnLoaded();
      }
    }

    buildResultDialogueQueue();

    // ※ 各resolve関数は内部で画面遷移直前またはモーダルのコールバック内で
    //    cleanupBattleState() を呼ぶため、ここでは呼ばない。
    //    resolveDefenseResult() は内部で battleStartPlayerDeckObjects を参照するため、
    //    cleanupBattleState() は必ず各resolve関数の実行「後」に呼ぶこと。
    if (resolveDungeonResult()) {
      return;
    }
    if (resolveDefenseResult()) {
      return;
    }

    if (
      GameState.lastBattleResult === 'win' &&
      checkIsBattleRewardEligible(GameState.gameMode)
    ) {
      if (
        GameState.gameMode === 'story' &&
        GameState.enemyConfig &&
        typeof incrementStat === 'function'
      ) {
        if (GameState.enemyConfig.id === 'satan') {
          incrementStat('storyClears', GameState.playerConfig.id);
          const currentDiff = GameState.difficulty || GameState.storyDifficulty;
          if (currentDiff === DIFFICULTY.HARD) {
            incrementStat('storyClearsHard', GameState.playerConfig.id);
          }
        } else if (GameState.enemyConfig.id === 'void') {
          incrementStat('voidDefeated');
        } else if (GameState.enemyConfig.id === 'succubus') {
          incrementStat('succubusDefeated');
        } else if (GameState.enemyConfig.id === 'warlock') {
          incrementStat('warlockDefeated');
        }
      }

      // resolveFortuneRewards: 運命の邂逅イベント（カードドロップなし、特級目標ポイント付与・モーダルへ直行）
      if (resolveFortuneRewards()) {
        return;
      }
      // resolveCardDrop: 先にカードドロップ抽選・演出を実行（RewardOverlay閉じ時に高難易度ポイントまたは会話へ遷移）
      if (resolveCardDrop()) {
        return;
      }
      // resolveHighDifficultyRewards: カードドロップがない場合（全所持済み等）の高難易度ポイント付与・モーダル
      if (resolveHighDifficultyRewards()) {
        return;
      }
    }

    if (GameState.gameMode === 'practice') {
      GameState.appState = 'select_deck';
      cleanupBattleState();
      if (typeof window.loadDeck === 'function') window.loadDeck();
      if (window.forceUpdateDeckList) window.forceUpdateDeckList();
      switchScreen('screen-deck-list');
      playSound(AUDIO_INSTANCES.bgmTitle);
      return;
    }

    if (GameState.gameMode === 'tournament') {
      if (!GameState.tournament) {
        console.error('Tournament state is missing at endBattle.');
        cleanupBattleState();
        setupDialogueScreen();
        return;
      }
      if (GameState.lastBattleResult === 'win') {
        const wonRound = GameState.tournament.round;
        incrementStat('eventClear', `tournament_round_${wonRound}`);
        simulateTournamentRound();
      } else {
        GameState.tournament.playerLost = true;
      }
      saveTournamentProgress();
      cleanupBattleState();
      setupDialogueScreen();
      return;
    }

    cleanupBattleState();
    setupDialogueScreen();
  }, BATTLE_RESULT_DELAY_MS);
}

/**
 * 対戦終了時の包括的メモリクリーンアップを実行する。
 * 対戦中に蓄積されたカードオブジェクト配列、アクション履歴、一時ステート、
 * 選択待機リゾルバ、イベントリスナー、およびグローバルコールバックを完全に解放し、
 * iOS (WebKit) のメモリ肥大化および画面遷移後の誤動作を防止する。
 */
export function cleanupBattleState() {
  // 1. 対戦用カード・盤面オブジェクトの参照を解放
  GameState.playerDeck = [];
  GameState.enemyDeck = [];
  GameState.playerSpecialDeck = [];
  GameState.enemySpecialDeck = [];
  GameState.playerHand = [];
  GameState.enemyHand = [];
  GameState.playerDiscard = [];
  GameState.enemyDiscard = [];
  GameState.playerBoard = [null, null, null];
  GameState.enemyBoard = [null, null, null];
  GameState.playerSealedLanes = [0, 0, 0];
  GameState.enemySealedLanes = [0, 0, 0];
  GameState.actionQueue = [];
  GameState.pendingChoices = [];
  GameState.battleStartPlayerDeckObjects = null;
  GameState.battleStartEnemyDeckObjects = null;
  GameState.battleStartPlayerSpecialDeckObjects = null;
  GameState.battleStartEnemySpecialDeckObjects = null;
  GameState.aiDecision = null;
  // 対戦全体に付与されていた戦乙女の加護状態を完全リセット（降参・リタイア後の画面持ち越しを防止）
  GameState.valkyriaGuardBlue = 0;
  GameState.valkyriaGuardRed = 0;

  // 2. モード系フラグおよび選択リゾルバのクリア
  GameState.isPlacementMode = false;
  GameState.placementCount = 0;
  GameState.placementToken = null;
  GameState.placementSelectedLanes = [];
  GameState.placementValidLanes = null;
  GameState.isPlacementCancelable = false;
  GameState.moveSourceLane = null;
  GameState.isEnemyTargetMode = false;
  GameState.isAlliedTargetMode = false;
  GameState.isInvokeSelectMode = false;
  GameState.isEvolveSelectMode = false;
  GameState.targetMaxCount = 0;
  GameState.targetSelectedLanes = [];
  GameState.targetValidLanes = null;
  GameState.isTargetCancelable = false;
  GameState.isEnemyTargetAllowEmpty = false;
  GameState.enemyTargetSkillId = null;
  GameState.targetSelectResolve = null;
  GameState.isDiscardingMode = false;
  GameState.discardSelectedIndices = [];
  GameState.discardMaxCount = 0;
  GameState.isDiscardingExact = false;

  // 3. グローバルコールバック・リゾルバ・イベントリスナーの解除
  // オンライン選択同期（受信キュー・待機中の選択・選択の順番カウンタ）および思考中状態を初期化
  resetOnlineChoiceSync();
  resetThinkingState();
  battleEvents.clearAll();
  window.finishHandSelection = null;
  window.handlePlacementLaneClick = null;
  window.finishPlacement = null;
  window.handleEnemyLaneClick = null;
  window.finishEnemyTargetSelection = null;
  window.handleAlliedLaneClick = null;
  window.finishAlliedSelection = null;
  window.handleInvokeBoardClick = null;
  window.handleInvokeHandClick = null;
  window.finishInvokeSelection = null;
  window.handleEvolveBoardClick = null;
  window.handleEvolveHandClick = null;
  window.finishEvolveSelection = null;

  // 4. 長押しやタイマーのクリア
  if (GameState.longPressTimer) {
    clearTimeout(GameState.longPressTimer);
    GameState.longPressTimer = null;
  }

  // 5. デコード済みボイスバッファの完全解放（メニュー巡回中の生PCMメモリ常駐をゼロにする）
  cleanupVoiceBuffers();

  // 6. デコード済み対戦用画像キャッシュ（HTMLImageElement）の完全解放（GC回収とWebKitテクスチャパージを促進）
  if (Array.isArray(GameState.battleImageCache)) {
    GameState.battleImageCache.forEach((img) => {
      if (img) {
        img.src = '';
      }
    });
  }
  GameState.battleImageCache = null;

  // 7. オンライン対戦タイマーおよび切断監視マネージャーの完全解放、対戦セッション消去、切断ハンドラー解除
  cleanupOnlineTimer();
  cleanupOnlineDisconnectManager();
  clearActiveBattleSession();
  multiplayerCallbacks.onRoomClosed = null;
  cancelBattleDisconnectHandlers().catch(() => {});

  // ※ BGMバッファは sounds.js の LRUキャッシュ（MAX_CACHED_BGMS = 2）によって
  //    自動管理・維持されるため、ここでの明示的パージは行わない（再戦時の再デコード負荷を防止）。
}

/**
 * バトルのリタイア（諦める）またはチュートリアル中断を行い、タイトル画面・選択画面へ遷移する。
 */
export function returnToTitle() {
  // チュートリアルモードの場合はチュートリアル選択画面に戻る
  if (GameState.gameMode === 'tutorial') {
    showConfirmModal(t('battle:confirm.abortTutorial'), () => {
      stopAllBGM();
      cleanupTutorial();
      cleanupBattleState();
      GameState.isBattleEnded = true;
      GameState.isProcessing = false;
      GameState.appState = 'title';
      switchScreen('screen-tutorial-select');
      playSound(AUDIO_INSTANCES.bgmTitle);
    });
    return;
  }
  showConfirmModal(t('battle:confirm.surrenderBattle'), () => {
    dispatchBattleAction({ type: 'retire', owner: 'blue' });
  });
}
