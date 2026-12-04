// ==========================================
// バトルターン進行制御モジュール
// ターン開始処理（スタン減算・スキル発動・移動・SP加算・戦闘）、
// ターン終了処理（手札上限チェック・封印カウントダウン・ターン交替）を管理する。
// ==========================================

import { t } from '../../i18n/index.js';
import { resolveSkillPopupLabel } from '../../i18n/masterAccessors.js';
import {
  renderBoard,
  renderHand,
  updateBattleUIHook,
  updateCardDetail,
  updateHPBar,
  updateSPOrbs,
} from '../../services/uiBattle.js';
import { getIsHost } from '../../services/multiplayer.js';
import { GameState } from '../../state/gameState.js';
import { CARD_MASTER } from '../../utils/constants/cards.js';
import {
  PLACE_ANIMATION_DURATION,
  MAX_HAND_SIZE_END_TURN,
} from '../../utils/constants/config.js';
import {
  checkIsOnlineMode,
  clearStatusDecaySkips,
  consumeStartupSkill,
  createDamagePopup,
  decayCardStatus,
  getSeededRandom,
  hasSkill,
  playSound,
  sleep,
  matchesUnionMaterial,
} from '../../utils/gameUtils.js';
import { SOUNDS } from '../../utils/sounds.js';
import { clearValkyriaGuard } from '../engine.js';
import { evaluateAIMoves } from '../ai_normal.js';
import { showConfirmModal } from '../../services/uiModals.js';
import { triggerStartTurnPassive } from '../skillLogic.js';
import { checkWinCondition } from './battleResult.js';
import {
  executeCombatPhase,
  discardCard,
  discardCardsFromHand,
  cleanupDestroyedCards,
  drawCard,
  createUnionCard,
  applyEquipment,
} from './battleCombat.js';
import {
  waitPlayerLaneSelection,
  waitPlayerHandSelection,
  confirmOverwrittenLane,
  canEquipCard,
} from './battleSelection.js';
import { dispatchBattleAction, getIsQueueProcessing } from './battleQueue.js';
import { BATTLE_PHASE, TURN_SUB_PHASE } from './phases/phaseTypes.js';
import { runPhases } from './phases/PhaseRunner.js';
import { getAIDiscardIndices } from '../../utils/aiDiscardLogic.js';
import { startOnlineTimer } from './onlineTimer.js';
import {
  ONLINE_TIMER_MAIN_PHASE_SEC,
  checkIsOnlineTimerEnabled,
} from '../../utils/constants/onlineTimer.js';

/**
 * 移動先レーンに既存カードがある場合の解決処理を行う。
 * 起動消滅 > 合体 > 装備 > 通常の破棄配置 の優先順位で判定する。
 * AI とプレイヤーの両経路から呼び出し、挙動の非対称を防ぐ。
 * @param {string} owner - 移動を行う側 ('blue' | 'red')
 * @param {Array} board - 対象陣営の盤面
 * @param {number} fromLane - 移動元レーン
 * @param {number} toLane - 移動先レーン
 * @param {Set} [movedIds] - 同一ターン内の再移動を防ぐためのID集合
 * @returns {Promise<boolean>} 処理が完了した場合は true
 */
async function resolveMoveDestination(
  owner,
  board,
  fromLane,
  toLane,
  movedIds
) {
  const movingCard = board[fromLane];
  const existingCard = board[toLane];
  if (!movingCard) return false;

  // 1. 起動消滅 (startup) スキルの判定
  if (existingCard && hasSkill(existingCard, 'startup')) {
    consumeStartupSkill(existingCard);
    await discardCard(owner, movingCard, fromLane, false);

    const targetEl = document.querySelector(
      `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${toLane}"] .card`
    );
    if (targetEl) {
      createDamagePopup(
        targetEl,
        resolveSkillPopupLabel('startup', '起動'),
        '#38bdf8'
      );
    }
    board[fromLane] = null;
    return true;
  }

  // 2. 合体 (union) スキルの判定
  if (existingCard && hasSkill(movingCard, 'union')) {
    const unionSkill = movingCard.skills.find((s) => s.id === 'union');
    if (unionSkill && matchesUnionMaterial(existingCard, unionSkill)) {
      const mergedCard = CARD_MASTER.find(
        (mc) => mc.id === unionSkill.summonId
      );
      if (mergedCard) {
        const targetEl = document.querySelector(
          `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${toLane}"] .card`
        );
        if (targetEl) {
          createDamagePopup(
            targetEl,
            t('battle:popups.unionExclaim'),
            '#a855f7'
          );
        }
        playSound(SOUNDS.seSummon);

        const newInstance = createUnionCard(
          owner,
          existingCard,
          movingCard,
          mergedCard
        );

        board[toLane] = newInstance;
        board[fromLane] = null;
        if (movedIds) movedIds.add(newInstance.uid);

        await sleep(PLACE_ANIMATION_DURATION);
        renderBoard();
        return true;
      }
    }
  }

  // 3. 装備 (equip) スキルの判定
  if (existingCard && canEquipCard(movingCard, existingCard)) {
    const targetEl = document.querySelector(
      `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${toLane}"] .card`
    );
    if (targetEl) {
      createDamagePopup(targetEl, t('battle:popups.equipExclaim'), '#eab308');
    }
    playSound(SOUNDS.sePlace);

    applyEquipment(existingCard, movingCard, movedIds);
    board[fromLane] = null;

    await sleep(PLACE_ANIMATION_DURATION);
    renderBoard();
    return true;
  }

  // 4. 通常の移動（移動先に既存カードがあれば破棄して上書き移動）
  if (existingCard) {
    await discardCard(owner, existingCard, toLane, false);
  }
  board[toLane] = movingCard;
  board[fromLane] = null;
  if (movedIds) movedIds.add(movingCard.uid || movingCard.id);
  return true;
}

/**
 * ターン開始時における移動関連スキル（神出・移動・起動消滅等）の移動処理を非同期で解決する。
 * @param {string} owner - ターンを開始するプレイヤー ('blue' | 'red')
 */
export async function handleMoveSkills(owner) {
  const currentBoard =
    owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const curSealed =
    owner === 'blue'
      ? GameState.playerSealedLanes || [0, 0, 0]
      : GameState.enemySealedLanes || [0, 0, 0];

  // 1. 神出 (teleport) スキルの自動解決
  const teleportMovedIds = new Set();
  for (let i = 0; i < 3; i++) {
    const c = currentBoard[i];
    if (
      c &&
      typeof hasSkill === 'function' &&
      hasSkill(c, 'teleport') &&
      (c.stunTurns || 0) === 0 &&
      !teleportMovedIds.has(c.uid || c.id)
    ) {
      const emptyLanes = [];
      for (let j = 0; j < 3; j++) {
        if (currentBoard[j] === null && curSealed[j] === 0) {
          emptyLanes.push(j);
        }
      }

      if (emptyLanes.length > 0) {
        const randomIndex = Math.floor(getSeededRandom() * emptyLanes.length);
        const targetLane = emptyLanes[randomIndex];

        // 演出（元の位置でポップアップ表示）
        const originalEl = document.querySelector(
          `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${i}"] .card`
        );
        if (originalEl) {
          createDamagePopup(
            originalEl,
            resolveSkillPopupLabel('teleport', '神出'),
            '#facc15'
          );
          await sleep(250);
        }
        playSound(SOUNDS.sePlace);

        // 移動実行
        currentBoard[targetLane] = c;
        currentBoard[i] = null;
        teleportMovedIds.add(c.uid || c.id);

        await sleep(PLACE_ANIMATION_DURATION);
        renderBoard();
      }
    }
  }

  // 2. 移動 (move) スキルの解決
  const b = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const movedIds = new Set();

  if (owner !== 'blue' && !checkIsOnlineMode(GameState.gameMode)) {
    // AIの移動判断
    const bestMoves = evaluateAIMoves(GameState);
    if (bestMoves) {
      for (let move of bestMoves) {
        // 演出（元の位置でポップアップ表示）
        const fromEl = document.querySelector(
          `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${move.from}"] .card`
        );
        if (fromEl) {
          createDamagePopup(
            fromEl,
            resolveSkillPopupLabel('move', '移動'),
            '#facc15'
          );
          await sleep(250);
        }

        await resolveMoveDestination(owner, b, move.from, move.to, movedIds);
        playSound(SOUNDS.seClick);
        await cleanupDestroyedCards();
        await sleep(PLACE_ANIMATION_DURATION);
        renderBoard();
      }
    }
    return;
  }

  for (let i = 0; i < 3; i++) {
    const c = b[i];
    if (
      c &&
      typeof hasSkill === 'function' &&
      hasSkill(c, 'move') &&
      (c.stunTurns || 0) === 0 &&
      !movedIds.has(c.uid || c.id)
    ) {
      const possibleLanes = [];
      if (i > 0 && curSealed[i - 1] === 0) possibleLanes.push(i - 1);
      if (i < 2 && curSealed[i + 1] === 0) possibleLanes.push(i + 1);
      if (possibleLanes.length === 0) continue;

      let successMove = false;
      try {
        // 自分の「移動」発動中は、どのカードが移動対象かを明示するため移動元レーンを青枠ハイライトする
        if (owner === 'blue') {
          GameState.moveSourceLane = i;
        }
        while (!successMove) {
          if (owner === 'blue') {
            GameState.placementMessage = t('battle:prompts.moveSelectLane');
            if (updateBattleUIHook) updateBattleUIHook();
          }

          const targetIdx = await waitPlayerLaneSelection(
            1,
            owner,
            c,
            false,
            possibleLanes,
            false,
            true,
            t('battle:hud.confirmMove')
          );

          if (owner === 'blue') {
            GameState.placementMessage = null;
          }
          if (!targetIdx || targetIdx.length === 0) {
            // 移動選択自体をキャンセルした場合は移動を終了
            break;
          }
          const target = targetIdx[0];
          if (target !== i) {
            // 根本的リファクタリング：移動先レーンに既存カードがある場合の上書き確認
            const proceed = await confirmOverwrittenLane(owner, c, target);
            if (!proceed) {
              await sleep(200);
              continue; // キャンセルされた場合はレーン選択からやり直す
            }

            // 移動確定後は移動アニメーション前に移動元ハイライトを解除する
            if (owner === 'blue') {
              GameState.moveSourceLane = null;
              if (updateBattleUIHook) updateBattleUIHook();
            }

            // 演出（元の位置でポップアップ表示）
            const fromEl = document.querySelector(
              `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${i}"] .card`
            );
            if (fromEl) {
              createDamagePopup(
                fromEl,
                resolveSkillPopupLabel('move', '移動'),
                '#facc15'
              );
              await sleep(250);
            }

            // AI 経路と同一の解決ロジックを使用し、挙動の非対称を防ぐ
            await resolveMoveDestination(owner, b, i, target, movedIds);
            playSound(SOUNDS.sePlace);
            await cleanupDestroyedCards();
            await sleep(100);
            renderBoard();
            successMove = true;
          } else {
            // 同じレーンをクリックした場合は何もせず移動終了
            successMove = true;
          }
        }
      } finally {
        if (owner === 'blue') {
          const hadHighlight = GameState.moveSourceLane !== null;
          GameState.moveSourceLane = null;
          GameState.placementMessage = null;
          if (hadHighlight && updateBattleUIHook) updateBattleUIHook();
        }
      }
    }
  }
}

/**
 * ターン開始時におけるユニットの状態異常（スタン・攻撃不能等）カウントを減算する。
 * 共通API（decayCardStatus）を用いて直接プロパティとスキル枠スロットの同期・解除を行う。
 * @param {string} owner - プレイヤー種別 ('blue' | 'red')
 */
function decrementStatusCounters(owner) {
  const myBoard =
    owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  myBoard.forEach((c) => {
    if (!c) return;
    decayCardStatus(c, 'stun');
    decayCardStatus(c, 'cant_attack');
  });
}

/**
 * チュートリアルモードにおける一時停止処理を行う。
 * UIにメッセージを表示し、プレイヤーの進行操作（Resume通知）を待機する。
 * @param {string} owner - ターン所有者 ('blue' | 'red')
 * @param {'beforeEnemyTurn' | 'beforeCombat'} pausePoint - 一時停止ポイントの識別子
 */
async function tutorialPauseIfNeeded(owner, pausePoint) {
  if (!GameState.tutorial) return;

  if (
    pausePoint === 'beforeEnemyTurn' &&
    owner === 'red' &&
    GameState.tutorial.pauseBeforeEnemyTurn
  ) {
    GameState.tutorial.pauseBeforeEnemyTurn = false;
    GameState.isProcessing = false;
    if (updateBattleUIHook) updateBattleUIHook();
    await new Promise((resolve) => {
      GameState.tutorial.enemyTurnResumeResolver = resolve;
    });
    GameState.isProcessing = true;
  } else if (
    pausePoint === 'beforeCombat' &&
    owner === 'blue' &&
    GameState.tutorial.pauseBeforeCombat
  ) {
    GameState.tutorial.pauseBeforeCombat = false;
    GameState.isProcessing = false;
    if (updateBattleUIHook) updateBattleUIHook();
    await new Promise((resolve) => {
      GameState.tutorial.combatResumeResolver = resolve;
    });
    GameState.isProcessing = true;
  }
}

/**
 * ターン開始時にプレイヤー/敵のSPを1加算する。
 * 先攻の1ターン目（turnCount が 1）と、攻撃スキップが残っている間は加算しない。
 * 追加ターンでは turnCount が加算されるため、SPも加算される。
 * @param {string} owner - プレイヤー種別 ('blue' | 'red')
 */
function incrementSP(owner) {
  const c = owner === 'blue' ? GameState.playerConfig : GameState.enemyConfig;
  if (GameState.turnCount > 1 && GameState.attackSkipCount === 0) {
    if (c.leaderSkill && c.leaderSkill.cost) {
      if (owner === 'blue')
        GameState.playerSP = Math.min(
          c.leaderSkill.cost,
          GameState.playerSP + 1
        );
      else
        GameState.enemySP = Math.min(c.leaderSkill.cost, GameState.enemySP + 1);
    }
    updateSPOrbs(owner);
  }
}

/**
 * 戦闘フェーズ（攻撃スキップ判定および各レーン攻撃実行）を行う。
 * @param {string} owner - ターン所有者 ('blue' | 'red')
 * @returns {Promise<boolean>} 戦闘実行中に勝敗が決した場合は true
 */
async function executeCombatIfPossible(owner) {
  let skipAttack = false;
  if (GameState.attackSkipCount > 0) {
    skipAttack = true;
    GameState.attackSkipCount--;
  }

  if (!skipAttack) {
    const board =
      owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board.some((x) => x !== null)) {
      await executeCombatPhase(owner);
      if (checkWinCondition()) return true;
    }
  }

  return false;
}

/**
 * ターン開始処理の終了後にカードをドローし、適切な次の操作フェイズ（MAIN_ACTIONまたはAI行動 dispatch）へ遷移する。
 * @param {string} owner - ターン所有者 ('blue' | 'red')
 */
function transitionAfterTurnStart(owner) {
  if (owner === 'blue') {
    GameState.selectedCardIndex = null;
    updateCardDetail(null);
    renderHand();
    renderBoard();
    if (!getIsQueueProcessing()) {
      GameState.isProcessing = false;
    }
    GameState.battlePhase = BATTLE_PHASE.MAIN_ACTION;

    // 自分のメインフェイズタイマー（60秒）を開始（オンライン・プラクティス時）
    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'main',
        durationSec: ONLINE_TIMER_MAIN_PHASE_SEC,
        owner: 'blue',
        onTimeout: () => {
          // メインフェイズ制限時間終了: 未操作のまま強制ターン終了アクションを送信
          GameState.selectedCardIndex = null;
          GameState.selectedBoardLaneIndex = null;
          GameState.selectedBoardSide = null;
          updateCardDetail(null);
          renderHand();
          renderBoard();
          if (updateBattleUIHook) updateBattleUIHook();
          dispatchBattleAction({ type: 'endTurn', owner: 'blue' });
        },
      });
    }
  } else {
    renderBoard(); // 重要: 敵ターン開始前の状態（戦闘結果等）を画面に反映
    if (!getIsQueueProcessing()) {
      GameState.isProcessing = false;
    }
    // 敵ターンのメインフェイズ（思考・行動入力待ち）へ遷移したことを明示する
    GameState.battlePhase = BATTLE_PHASE.MAIN_ACTION;
    // オンライン対戦時：相手のメインフェイズタイマー（60秒）を開始
    if (checkIsOnlineMode(GameState.gameMode)) {
      startOnlineTimer({
        type: 'main',
        durationSec: ONLINE_TIMER_MAIN_PHASE_SEC,
        owner: 'red',
        onFailsafeTimeout: () => {
          // 【ホスト権威モデル】
          // 相手が制限時間＋通信猶予を超過しても無応答の場合、ホスト端末のみが相手手番の終了を確定し自手番へ移行する。
          // クライアント側がローカルのみで強制終了するとスプリットブレイン（同期乖離）が発生するため抑止する。
          // （ホスト側でendTurnが処理された後、battleQueueによって最新盤面syncStateがクライアントへ自動同期される）
          if (getIsHost()) {
            dispatchBattleAction({ type: 'endTurn', owner: 'red' }, true);
          }
        },
      });
    }
    dispatchBattleAction({ type: 'enemyTurn' });
  }
}

/**
 * ターン開始シーケンスを構成するサブフェイズ定義配列。
 * PhaseRunner エンジンによりデータ駆動で順次実行される。
 * @type {Array<import('./phases/PhaseRunner.js').PhaseDefinition>}
 */
const TURN_PHASES = [
  {
    id: TURN_SUB_PHASE.STATUS_COUNTDOWN,
    execute: (ctx) => {
      decrementStatusCounters(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.TUTORIAL_PAUSE_BEFORE_ENEMY_TURN,
    execute: (ctx) => tutorialPauseIfNeeded(ctx.owner, 'beforeEnemyTurn'),
    shouldSkip: (ctx) => ctx.owner !== 'red',
  },
  {
    id: TURN_SUB_PHASE.INCREMENT_TURN_COUNT,
    execute: () => {
      GameState.turnCount++;
    },
  },
  {
    id: TURN_SUB_PHASE.TURN_START_SKILLS,
    // 戻り値を PhaseRunner の中断シグナル（true）と誤認させないよう明示的に遮断
    execute: async (ctx) => {
      await triggerStartTurnSkills(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.VALKYRIA_CLEAR,
    // 戻り値を PhaseRunner の中断シグナル（true）と誤認させないよう明示的に遮断
    execute: (ctx) => {
      clearValkyriaGuard(GameState, ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.MOVE_SKILLS,
    // 戻り値を PhaseRunner の中断シグナル（true）と誤認させないよう明示的に遮断
    execute: async (ctx) => {
      await handleMoveSkills(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.SP_INCREMENT,
    // 戻り値を PhaseRunner の中断シグナル（true）と誤認させないよう明示的に遮断
    execute: (ctx) => {
      incrementSP(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.TUTORIAL_PAUSE_BEFORE_COMBAT,
    execute: (ctx) => tutorialPauseIfNeeded(ctx.owner, 'beforeCombat'),
    shouldSkip: (ctx) => ctx.owner !== 'blue',
  },
  {
    id: TURN_SUB_PHASE.COMBAT,
    execute: (ctx) => {
      GameState.battlePhase = BATTLE_PHASE.COMBAT;
      return executeCombatIfPossible(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.DRAW,
    // drawCard の戻り値を PhaseRunner の中断シグナル（true）と誤認させないよう明示的に遮断
    execute: async (ctx) => {
      await drawCard(ctx.owner);
    },
  },
  {
    id: TURN_SUB_PHASE.TRANSITION,
    execute: (ctx) => {
      transitionAfterTurnStart(ctx.owner);
    },
  },
];

/**
 * ターン開始シーケンスを実行するメインエントリー関数。
 * PhaseRunner を使用し、TURN_PHASES 配列に定義された各サブフェイズをデータ駆動で順番に実行する。
 * @param {string} owner - ターンを開始するプレイヤー ('blue' | 'red')
 */
export async function startTurn(owner) {
  if (GameState.isBattleEnded) return;
  GameState.isProcessing = true;
  // ターン開始演出（スタン減算・契約・移動・ドロー等）中はメイン入力待ちフェイズではないことを明示
  GameState.battlePhase = BATTLE_PHASE.BATTLE;

  GameState.currentTurn = owner === 'blue' ? 'player' : 'enemy';
  if (updateBattleUIHook) updateBattleUIHook();
  renderBoard(); // スタン状態の見た目更新のため描画
  await sleep(50); // Reactの再描画(DOM更新)を確実に行わせるための待機時間

  // データ駆動フェイズランナーにより TURN_PHASES シーケンスを順次実行
  await runPhases(TURN_PHASES, { owner });
}

/**
 * プレイヤーが手動でターン終了ボタンを押下した際の処理。
 * 確認モーダルを表示し、承認された場合はターン終了アクションをディスパッチする。
 */
export async function endPlayerTurn() {
  if (GameState.isProcessing) return;
  // 確認モーダルを表示
  const confirmed = await new Promise((resolve) => {
    showConfirmModal(
      t('battle:confirm.endTurnCanStillPlay'),
      () => resolve(true),
      () => resolve(false)
    );
  });
  if (!confirmed) return;
  // ※タイマー停止は dispatchBattleAction({ type: 'endTurn' }) 内で stopOnlineTimer(true) が実行されるため、ここでの明示的停止は不要
  GameState.selectedCardIndex = null;
  GameState.selectedBoardLaneIndex = null;
  GameState.selectedBoardSide = null;
  updateCardDetail(null);
  renderHand();
  renderBoard();
  if (updateBattleUIHook) updateBattleUIHook();
  // processActionQueue内でロックするため、ここは解除しておく（または最初からセットしない）
  if (!getIsQueueProcessing()) {
    GameState.isProcessing = false;
  }
  dispatchBattleAction({ type: 'endTurn', owner: 'blue' });
}

/**
 * ターン終了のロジック（封印レーンの減算、手札上限オーバー時の超過カード捨て選択、追加ターン判定、次ターン開始）を実行する。
 * @param {string} o - ターンを終了するプレイヤー ('blue' | 'red')
 */
export async function endTurnLogic(o) {
  if (!GameState.isBattleEnded) {
    if (o === 'blue') {
      if (GameState.playerSealedLanes)
        GameState.playerSealedLanes = GameState.playerSealedLanes.map((v) =>
          Math.max(0, v - 1)
        );
    } else {
      if (GameState.enemySealedLanes)
        GameState.enemySealedLanes = GameState.enemySealedLanes.map((v) =>
          Math.max(0, v - 1)
        );
    }

    const hand = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    if (hand.length > MAX_HAND_SIZE_END_TURN) {
      const discardCount = hand.length - MAX_HAND_SIZE_END_TURN;
      GameState.placementMessage = null;
      if (updateBattleUIHook) updateBattleUIHook();

      if (o === 'blue') {
        const indices = await waitPlayerHandSelection(
          discardCount,
          'blue',
          true,
          t('battle:prompts.handLimitDiscard')
        );
        const sortedIndices = [...indices].sort((a, b) => b - a);
        const droppedCards = [];
        for (const idx of sortedIndices) {
          const dropped = GameState.playerHand.splice(idx, 1)[0];
          if (dropped) droppedCards.push(dropped);
        }
        await discardCardsFromHand('blue', droppedCards);
      } else {
        let indices;
        if (checkIsOnlineMode(GameState.gameMode)) {
          indices = await waitPlayerHandSelection(discardCount, 'red', true);
        } else {
          // AIの破棄選択は共通ロジックへ統一する（手札オーバー破棄はピッタリ枚数が必要なため true）
          indices = getAIDiscardIndices(
            GameState.enemyHand,
            discardCount,
            true
          );
        }
        const sortedIndices = [...indices].sort((a, b) => b - a);
        const droppedCards = [];
        for (const idx of sortedIndices) {
          const dropped = GameState.enemyHand.splice(idx, 1)[0];
          if (dropped) droppedCards.push(dropped);
        }
        await discardCardsFromHand('red', droppedCards);
      }

      GameState.placementMessage = null;
      renderHand();
    }

    // 【状態の初回減衰スキップ解除】
    // ターンを終えたプレイヤーの盤面について、状態スロットの skipNextDecay を解除する。
    // これにより、自分の手番中に付与された状態（待機・通常召喚時の潜伏等）は次の自分のターン開始時から通常どおり減衰し、
    // 相手の手番中に付与された状態（拘束・凍結・誘発時の潜伏等）だけが直後の1回の減衰をスキップする。
    // ※手札上限破棄による「狂気」等の召喚も自分の手番中の付与として扱うため、破棄処理の後に実行する。
    clearStatusDecaySkips(
      o === 'blue' ? GameState.playerBoard : GameState.enemyBoard
    );

    renderBoard();
    let nextOwner = o === 'blue' ? 'red' : 'blue';
    if (GameState.extraTurnCount > 0) {
      GameState.extraTurnCount--;
      nextOwner = o;
    }
    await startTurn(nextOwner);
  }
}

/**
 * 盤面上のカードが保持するターン開始時パッシブスキル（「契約」の自傷ダメージ等）を全レーンで評価・発動する。
 * @param {string} owner - ターンを開始するプレイヤー ('blue' | 'red')
 */
export async function triggerStartTurnSkills(owner) {
  let triggered = false;

  for (let i = 0; i < 3; i++) {
    const tr = await triggerStartTurnPassive(owner, i);
    if (tr) {
      triggered = true;
      if (checkWinCondition()) return;
      updateHPBar();
      await sleep(300);
    }
  }
  if (triggered) {
    renderBoard();
    await sleep(200);
  }
}
