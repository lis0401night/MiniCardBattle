/**
 * ===========================================
 * battleSelection.js
 *
 * バトル中のプレイヤー入力を待機する処理群を提供します。
 * 配置先の選択、カードの選択、スキルの選択など、主にユーザーからの
 * 選択完了を非同期で待機し、結果を返す関数の集まりです。
 * ===========================================
 */
import { t } from '../../i18n/index.js';
import { getCardName } from '../../i18n/masterAccessors.js';
import {
  evaluateBestLanesForToken,
  evaluateAdhocDominateChoice,
  evaluateAdhocSkillChoice,
} from '../ai.js';
import { getAIDiscardIndices } from '../../utils/aiDiscardLogic.js';
import { applyActiveSkillLogic, calculateCombatPhase } from '../engine.js';
import {
  isTutorialMode,
  filterPlacementLaneClick,
  restoreTutorialPlacementTargetLane,
} from '../tutorialEngine.js';
import { GameState } from '../../state/gameState.js';
import {
  checkIsEasyAI,
  checkIsOnlineMode,
  hasSkill,
  getSeededRandom,
  shuffleArray,
  playSound,
  matchesUnionMaterial,
} from '../../utils/gameUtils.js';
import { SOUNDS } from '../../utils/sounds.js';
import {
  updateBattleUIHook,
  renderHand,
  updateCardDetail,
} from '../../services/uiBattle.js';
import { PLACEMENT_CONFIRM_DELAY_MS } from '../../utils/constants/config.js';
import { waitAIThinkingDelay } from './thinkingState.js';
import {
  closeConfirmModal,
  showAlertModal,
  showConfirmModal,
} from '../../services/uiModals.js';
import { consumeAIAction } from './battleCombat.js';
import {
  CHOICE_KIND,
  resolveRemoteChoiceWait,
  submitLocalChoice,
  waitRemoteChoice,
} from './onlineChoiceSync.js';
import { battleEvents } from './events/battleEventEmitter.js';
import { startOnlineTimer, stopOnlineTimer } from './onlineTimer.js';
import {
  checkIsOnlineTimerEnabled,
  ONLINE_TIMER_MULLIGAN_SEC,
  ONLINE_TIMER_FAILSAFE_MARGIN_MS,
  ONLINE_OVERWRITE_CONFIRM_TIMEOUT_RESULT,
} from '../../utils/constants/onlineTimer.js';
import { BATTLE_PHASE } from './phases/phaseTypes.js';

/**
 * オンライン対戦でリモートから受信した選択データ（配列、プレーンオブジェクト、カンマ区切り文字列、単一値）を
 * 安全に数値インデックスの配列（number[]）に正規化する。
 * Firebase RTDB のオブジェクト化（{ "0": 1, "1": 2 }）やカンマ区切り文字列（"1,2"）にも完全対応。
 * @param {*} rawVal - リモートから受信した未加工の選択データ
 * @returns {number[]} 重複を除外した数値インデックス配列
 */
export function normalizeRemoteChoiceIndices(rawVal) {
  if (
    rawVal === null ||
    rawVal === undefined ||
    rawVal === '' ||
    rawVal === -1
  ) {
    return [];
  }
  let result = [];
  if (Array.isArray(rawVal)) {
    result = rawVal;
  } else if (typeof rawVal === 'object') {
    result = Object.values(rawVal);
  } else if (typeof rawVal === 'string') {
    if (rawVal.includes(',')) {
      result = rawVal
        .split(',')
        .map((x) => x.trim())
        .filter((x) => x !== '');
    } else {
      result = [rawVal];
    }
  } else if (typeof rawVal === 'number') {
    result = [rawVal];
  }

  return Array.from(
    new Set(
      result
        .map((x) => {
          if (typeof x === 'number') return x;
          // 部分一致の数値化（parseInt("1abc") -> 1）やカードUID誤変換を防ぐため、完全一致の整数文字列のみを数値化
          if (typeof x === 'string' && /^-?\d+$/.test(x.trim())) {
            return Number(x.trim());
          }
          return NaN;
        })
        .filter((x) => Number.isInteger(x))
    )
  );
}

/**
 * 配置または召喚において、特定レーンが盤面状況および制約条件に合致しているかを判定するヘルパー関数。
 * 封印レーン、指定可能レーン、先攻初手中央制約、伝説・生贄・頂点・挑戦等の制約を包括的にチェックする。
 *
 * @param {number} lane - 判定対象のレーンインデックス (0, 1, 2)
 * @param {Object} ctx - 判定コンテキスト
 * @param {Array<Object|null>} ctx.board - 配置側プレイヤーの盤面配列
 * @param {Array<number>} ctx.sealedLanes - 配置側プレイヤーの封印レーン状態配列
 * @param {Array<number>|null} [ctx.tokenLanes] - 配置可能レーン制限（指定がある場合）
 * @param {boolean} [ctx.checkConstraints=false] - 召喚制約（伝説・生贄・頂点・挑戦など）を適用するかどうか
 * @param {Object|null} [ctx.tokenCard] - 配置・召喚するカードオブジェクト
 * @param {'blue'|'red'} ctx.owner - 配置を行うプレイヤー
 * @returns {boolean} 合法な配置候補レーンであれば true
 */
function isPlacementCandidateLane(lane, ctx) {
  const { board, sealedLanes, tokenLanes, checkConstraints, tokenCard, owner } =
    ctx;
  if (sealedLanes[lane] !== 0) return false;
  if (
    tokenLanes !== null &&
    Array.isArray(tokenLanes) &&
    !tokenLanes.includes(lane)
  ) {
    return false;
  }
  if (checkConstraints && tokenCard) {
    if (
      GameState.turnCount === 1 &&
      GameState.firstPlayer === owner &&
      lane !== 1
    ) {
      return false;
    }
    const hasLegendary = hasSkill(tokenCard, 'legendary');
    const hasLeftWing = hasSkill(tokenCard, 'left_wing');
    const hasRightWing = hasSkill(tokenCard, 'right_wing');
    const hasTakeover = hasSkill(tokenCard, 'takeover');
    const hasApex = hasSkill(tokenCard, 'apex');
    const hasChallenge = hasSkill(tokenCard, 'challenge');

    if (hasLegendary && lane !== 1) {
      return false;
    }
    if (hasLeftWing && lane !== 0) {
      return false;
    }
    if (hasRightWing && lane !== 2) {
      return false;
    }
    if (hasTakeover && board[lane] === null) {
      return false;
    }
    if (hasApex) {
      const targetCard = board[lane];
      if (!targetCard || !hasSkill(targetCard, 'legendary')) {
        return false;
      }
    }
    if (hasChallenge) {
      const oppBoard =
        owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
      if (oppBoard[lane] === null) {
        return false;
      }
    }
  }
  return true;
}

/**
 * キャンセル不可の配置選択において、未選択枠を制約に合致するレーンから自動補完する（空き枠優先、次に既存上書き）。
 * 選択済みレーンの重複追加を確実に防止する（DRY原則）。
 *
 * @param {Array<number>} selectedLanes - 現在選択済みのレーン配列
 * @param {number} targetCount - 要求される総配置数
 * @param {Object} ctx - 判定コンテキスト
 * @param {Array<Object|null>} ctx.board - 配置側プレイヤーの盤面配列
 * @param {Array<number>} ctx.sealedLanes - 配置側プレイヤーの封印レーン状態配列
 * @param {Array<number>|null} [ctx.tokenLanes] - 配置可能レーン制限
 * @param {boolean} [ctx.checkConstraints=false] - 召喚制約の有効フラグ
 * @param {Object|null} [ctx.tokenCard] - 配置・召喚するカードオブジェクト
 * @param {'blue'|'red'} ctx.owner - 配置を行うプレイヤー
 * @returns {Array<number>} 補完後のレーン配列
 */
function fillRemainingPlacementLanes(selectedLanes, targetCount, ctx) {
  const result = [...selectedLanes];
  const { board } = ctx;

  // 1. 空きレーンのうち、未選択かつ合法な候補を優先追加
  const validEmptyLanes = [0, 1, 2].filter(
    (i) =>
      board[i] === null &&
      !result.includes(i) &&
      isPlacementCandidateLane(i, ctx)
  );
  while (result.length < targetCount && validEmptyLanes.length > 0) {
    result.push(validEmptyLanes.shift());
  }

  // 2. 占有レーン（上書き）のうち、未選択かつ合法な候補を追加
  const validOccupiedLanes = [0, 1, 2].filter(
    (i) =>
      board[i] !== null &&
      !result.includes(i) &&
      isPlacementCandidateLane(i, ctx)
  );
  while (result.length < targetCount && validOccupiedLanes.length > 0) {
    result.push(validOccupiedLanes.shift());
  }

  return result;
}

/**
 * プレイヤーまたはAIのカード配置レーン選択を非同期で待機する。
 * @param {number} count - 配置を行う枚数
 * @param {string} owner - プレイヤー種別 ('blue' | 'red')
 * @param {object} tokenCard - 配置対象のカードオブジェクト
 * @param {boolean} [_isLeaderSkill=false] - リーダースキルによる配置かどうかのフラグ
 * @param {Array<number>} [tokenLanes=null] - 配置可能レーンの指定
 * @param {boolean} [checkConstraints=true] - 制約（「伝説」「生贄」等の配置制約）のチェックを行うかどうかのフラグ
 * @param {boolean} [canCancel=false] - キャンセル可能かどうかのフラグ
 * @param {string} [buttonText='配置終了'] - 決定ボタンのテキスト
 * @param {boolean} [_skipImmediateDiscard=false] - 即時破棄スキップフラグ
 * @param {Array<object>} [pendingSkills=[]] - 後続で待機している未解決スキル群
 * @returns {Promise<Array<number>|null>} 選択されたレーンインデックスの配列（キャンセルの場合はnull）
 */
export async function waitPlayerLaneSelection(
  count,
  owner,
  tokenCard,
  _isLeaderSkill = false,
  tokenLanes = null,
  checkConstraints = true,
  canCancel = false,
  buttonText = null,
  _skipImmediateDiscard = false, // 【追加】後続の playCard 等で破棄を行う場合、この関数内での即時破棄をスキップするフラグ
  pendingSkills = []
) {
  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const sealedLanes =
    owner === 'blue'
      ? GameState.playerSealedLanes || [0, 0, 0]
      : GameState.enemySealedLanes || [0, 0, 0];
  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    const placementCtx = {
      board,
      sealedLanes,
      tokenLanes,
      checkConstraints,
      tokenCard,
      owner,
    };

    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト（相手の応答途絶）時：
        // キャンセル不可なら送信側と同一の決定論的補完を行い、キャンセル可能なら空で解決
        const fallback = !canCancel
          ? fillRemainingPlacementLanes([], count, placementCtx)
          : [];
        resolveRemoteChoiceWait(fallback);
      },
    });

    const rawVal = await waitRemoteChoice(CHOICE_KIND.LANE);

    stopOnlineTimer();

    // Firebase RTDB のオブジェクト化やカンマ区切りを含む受信データを安全に number[] に正規化
    let parsedLanes = normalizeRemoteChoiceIndices(rawVal);

    // 合法なレーン (validLanes) の算出
    let validLanes = [0, 1, 2].filter((i) => sealedLanes[i] === 0);

    if (tokenLanes !== null && Array.isArray(tokenLanes)) {
      validLanes = validLanes.filter((i) => tokenLanes.includes(i));
    }

    if (checkConstraints && tokenCard) {
      const oppBoard =
        owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
      const hasLegendary = hasSkill(tokenCard, 'legendary');
      const hasLeftWing = hasSkill(tokenCard, 'left_wing');
      const hasRightWing = hasSkill(tokenCard, 'right_wing');
      const hasTakeover = hasSkill(tokenCard, 'takeover');
      const hasApex = hasSkill(tokenCard, 'apex');
      const hasChallenge = hasSkill(tokenCard, 'challenge');

      validLanes = validLanes.filter((i) => {
        if (
          GameState.turnCount === 1 &&
          GameState.firstPlayer === owner &&
          i !== 1
        ) {
          return false;
        }
        if (hasLegendary && i !== 1) {
          return false;
        }
        if (hasLeftWing && i !== 0) {
          return false;
        }
        if (hasRightWing && i !== 2) {
          return false;
        }
        if (hasTakeover && board[i] === null) {
          return false;
        }
        if (hasApex) {
          const targetCard = board[i];
          if (!targetCard || !hasSkill(targetCard, 'legendary')) {
            return false;
          }
        }
        if (hasChallenge && oppBoard[i] === null) {
          return false;
        }
        return true;
      });
    }

    // 送信値が合法手か検証
    let resultLanes = parsedLanes.filter((i) => validLanes.includes(i));

    // 送信側から未達または空でキャンセル不可の場合は決定論的に補完して盤面乖離を防止
    if (resultLanes.length < count && !canCancel && validLanes.length > 0) {
      resultLanes = fillRemainingPlacementLanes(
        resultLanes,
        count,
        placementCtx
      );
    }

    return resultLanes.slice(0, count);
  }

  // AIの場合：
  if (owner === 'red') {
    const availableAI = [0, 1, 2].filter((l) => sealedLanes[l] === 0);
    let selectedLanes;
    // AIが意図的に「配置しない」と決定した場合のフラグ
    let intentionalEmpty = false;

    if (
      tokenLanes !== null &&
      Array.isArray(tokenLanes) &&
      tokenLanes.length > 0
    ) {
      selectedLanes = tokenLanes.splice(0, count);
      // tokenLanesが渡されて消費された場合、もしGameState.aiDecision.cardTokenLanesにも同一の指示が残っていれば同期消費する
      if (
        typeof GameState.aiDecision !== 'undefined' &&
        GameState.aiDecision &&
        Array.isArray(GameState.aiDecision.cardTokenLanes) &&
        GameState.aiDecision.cardTokenLanes.length > 0
      ) {
        GameState.aiDecision.cardTokenLanes.splice(0, count);
        if (GameState.aiDecision.cardTokenLanes.length === 0) {
          delete GameState.aiDecision.cardTokenLanes;
        }
      }
    } else if (
      tokenLanes !== null &&
      Array.isArray(tokenLanes) &&
      tokenLanes.length === 0
    ) {
      // AIが意図的に空配列を渡した場合（例: summonのキャンセル、holy_marchの0体バフのみ）、配置なしとして返す
      selectedLanes = [];
      intentionalEmpty = true;
      if (
        typeof GameState.aiDecision !== 'undefined' &&
        GameState.aiDecision &&
        Array.isArray(GameState.aiDecision.cardTokenLanes)
      ) {
        delete GameState.aiDecision.cardTokenLanes;
      }
    } else {
      // 事前計画キューに残骸があれば消費（クリーンアップ）する
      if (
        typeof GameState.aiDecision !== 'undefined' &&
        GameState.aiDecision &&
        GameState.aiDecision.cardTokenLanes &&
        GameState.aiDecision.cardTokenLanes.length > 0
      ) {
        GameState.aiDecision.cardTokenLanes.splice(0, count);
        if (GameState.aiDecision.cardTokenLanes.length === 0) {
          delete GameState.aiDecision.cardTokenLanes;
        }
      } else {
        consumeAIAction([
          'devilhunter_resurrect',
          'daemon_call',
          'demonic_call',
          'servant',
          'call',
          'assemble',
          'leader_skill',
          'clone',
          'move',
          'elf_polarbear_combo',
          'token_placement',
          'puppet',
        ]);
      }

      // 事前計画の固定レーン再生ではなく、常に最新盤面に基づいた直前シミュレーションを実行して最善レーンを決定する
      const effectivePending =
        Array.isArray(pendingSkills) && pendingSkills.length > 0
          ? pendingSkills
          : Array.isArray(tokenCard?.pendingSkills)
            ? tokenCard.pendingSkills
            : [];
      selectedLanes = evaluateBestLanesForToken(
        availableAI,
        owner,
        tokenCard,
        count,
        canCancel,
        checkConstraints,
        effectivePending
      );
    }

    // カード制約の適用 (ランダムフォールバック発生時に備えて安全弁として適用)
    if (checkConstraints && tokenCard) {
      if (GameState.turnCount === 1 && GameState.firstPlayer === owner) {
        selectedLanes = selectedLanes.filter((i) => i === 1);
      }
      const hasLegendary = hasSkill(tokenCard, 'legendary');
      const hasLeftWing = hasSkill(tokenCard, 'left_wing');
      const hasRightWing = hasSkill(tokenCard, 'right_wing');
      const hasTakeover = hasSkill(tokenCard, 'takeover');
      const hasApex = hasSkill(tokenCard, 'apex');

      if (hasLegendary) {
        selectedLanes = selectedLanes.filter((i) => i === 1);
      }
      if (hasLeftWing) {
        selectedLanes = selectedLanes.filter((i) => i === 0);
      }
      if (hasRightWing) {
        selectedLanes = selectedLanes.filter((i) => i === 2);
      }
      if (hasTakeover) {
        selectedLanes = selectedLanes.filter((i) => board[i] !== null);
      }
      if (hasApex) {
        selectedLanes = selectedLanes.filter(
          (i) => board[i] && hasSkill(board[i], 'legendary')
        );
      }
      const hasChallenge = hasSkill(tokenCard, 'challenge');
      if (hasChallenge) {
        const oppBoard =
          owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
        selectedLanes = selectedLanes.filter((i) => oppBoard[i] !== null);
      }
    }

    // それでも足りない場合、空きレーンや重複を許容する（キャンセル可能な場合はAIの「配置しない・数を絞る」という判断を尊重して強制補充しない）
    if (selectedLanes.length < count && !canCancel && !intentionalEmpty) {
      let validEmptyLanes = board
        .map((c, i) => (c === null && sealedLanes[i] === 0 ? i : -1))
        .filter((i) => i !== -1);
      let validOccupiedLanes = [0, 1, 2].filter(
        (i) =>
          !validEmptyLanes.includes(i) &&
          !selectedLanes.includes(i) &&
          sealedLanes[i] === 0
      );

      if (checkConstraints && tokenCard) {
        if (GameState.turnCount === 1 && GameState.firstPlayer === owner) {
          validEmptyLanes = validEmptyLanes.filter((i) => i === 1);
          validOccupiedLanes = validOccupiedLanes.filter((i) => i === 1);
        }
        const hasLegendary = hasSkill(tokenCard, 'legendary');
        const hasLeftWing = hasSkill(tokenCard, 'left_wing');
        const hasRightWing = hasSkill(tokenCard, 'right_wing');
        const hasTakeover = hasSkill(tokenCard, 'takeover');
        const hasApex = hasSkill(tokenCard, 'apex');

        if (hasLegendary) {
          validEmptyLanes = validEmptyLanes.filter((i) => i === 1);
          validOccupiedLanes = validOccupiedLanes.filter((i) => i === 1);
        }
        if (hasLeftWing) {
          validEmptyLanes = validEmptyLanes.filter((i) => i === 0);
          validOccupiedLanes = validOccupiedLanes.filter((i) => i === 0);
        }
        if (hasRightWing) {
          validEmptyLanes = validEmptyLanes.filter((i) => i === 2);
          validOccupiedLanes = validOccupiedLanes.filter((i) => i === 2);
        }
        if (hasTakeover) {
          validEmptyLanes = []; // 生贄（takeover）は空きレーン不可
        }
        if (hasApex) {
          validEmptyLanes = validEmptyLanes.filter(
            (i) => board[i] && hasSkill(board[i], 'legendary')
          );
          validOccupiedLanes = validOccupiedLanes.filter(
            (i) => board[i] && hasSkill(board[i], 'legendary')
          );
        }
        const hasChallenge = hasSkill(tokenCard, 'challenge');
        if (hasChallenge) {
          const oppBoard =
            owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
          validEmptyLanes = validEmptyLanes.filter((i) => oppBoard[i] !== null);
          validOccupiedLanes = validOccupiedLanes.filter(
            (i) => oppBoard[i] !== null
          );
        }
      }

      while (selectedLanes.length < count && validEmptyLanes.length > 0) {
        selectedLanes.push(validEmptyLanes.shift());
      }
      // 上書き対象を決める簡易評価（パワーが低い順）
      validOccupiedLanes.sort(
        (a, b) => (board[a]?.currentPower || 0) - (board[b]?.currentPower || 0)
      );
      while (selectedLanes.length < count && validOccupiedLanes.length > 0) {
        selectedLanes.push(validOccupiedLanes.shift());
      }
    }

    // 最終的に配置先レーンが1つも確保できず、キャンセル可能なら中止する
    // （分身等で隣接レーンが1枠しかない場合など、一部のみ確保できた場合は選ばれたレーンへの配置を続行する）
    if (selectedLanes.length === 0 && canCancel) {
      return [];
    }

    // 不正なレーンが混ざった場合の最終安全装置
    selectedLanes = selectedLanes.filter((i) => sealedLanes[i] === 0);

    return selectedLanes.slice(0, count);
  }

  // プレイヤーの場合：手動選択
  return new Promise((resolve) => {
    const placementCtx = {
      board,
      sealedLanes,
      tokenLanes,
      checkConstraints,
      tokenCard,
      owner,
    };
    const validLanes = [0, 1, 2].filter((lane) =>
      isPlacementCandidateLane(lane, placementCtx)
    );
    const effectiveMaxCount = Math.min(count, validLanes.length);
    // 必要選択数が1以下（または合法候補が1レーン以下）の場合は従来の1タップ即決定を維持し、
    // 2レーン以上選択できる場合のみトグル選択／解除＋完了ボタン確定モードにする
    const isMultiSelect = effectiveMaxCount > 1;

    GameState.isPlacementMode = true;
    GameState.placementCount = effectiveMaxCount;
    GameState.placementToken = tokenCard || null;
    GameState.placementSelectedLanes = [];
    GameState.placementValidLanes = [...validLanes];
    GameState.isPlacementCancelable = canCancel;
    GameState.placementCheckConstraints = checkConstraints;
    GameState.placementButtonText = buttonText || t('battle:hud.confirmPlace');
    GameState.placementRestrictLanes = tokenLanes || null;
    GameState.selectedCardIndex = null; // 配置モード開始時に手札の選択解除
    updateCardDetail(null);

    // 【多重実行防止】カウント到達時の setTimeout と「配置完了」ボタンの
    // 両方から cleanUp が呼ばれうるため、実行済みフラグで再入を防ぐ。
    // 2回目の実行を許すと、空の選択結果がオンライン相手へ再送信される。
    let isCleanedUp = false;

    /**
     * 配置選択モードを確定・終了し、最終的な選択レーン配列をオンライン同期して返す。
     * トグル操作中の途中経過は送信せず、確定時の最終配列のみを1回だけ送信する。
     *
     * @returns {Promise<number[]>} 重複排除・合法性検証済みの最終選択レーン配列
     */
    const cleanUp = async () => {
      if (isCleanedUp) return [];
      isCleanedUp = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }

      // キャンセル不可（!canCancel）で未選択枠が残っている場合（タイムアウト時等）、有効レーンから決定論的に補完する
      if (
        !canCancel &&
        GameState.placementSelectedLanes.length < effectiveMaxCount
      ) {
        GameState.placementSelectedLanes = fillRemainingPlacementLanes(
          GameState.placementSelectedLanes,
          effectiveMaxCount,
          placementCtx
        );
      }

      const result = [...new Set(GameState.placementSelectedLanes)]
        .filter((lane) => validLanes.includes(lane))
        .slice(0, effectiveMaxCount);

      GameState.isPlacementMode = false;
      GameState.placementCount = 0;
      GameState.placementToken = null;
      GameState.placementValidLanes = null;
      GameState.isPlacementCancelable = false;
      GameState.placementCheckConstraints = true;
      GameState.placementButtonText = t('battle:hud.confirmPlace');
      GameState.placementRestrictLanes = null;
      GameState.placementSelectedLanes = [];
      window.handlePlacementLaneClick = null;
      window.finishPlacement = null;
      battleEvents.off('PLACEMENT_FINISH', onFinishPlacement);
      battleEvents.off('PLACEMENT_LANE_CLICK', onPlacementLaneClick);
      updateCardDetail(null);

      // 【オンライン同期】確定した最終選択結果のみを順番・種類付きで相手端末へ1回だけ送信（オフライン時は何もしない）
      await submitLocalChoice(CHOICE_KIND.LANE, result);

      if (updateBattleUIHook) updateBattleUIHook();
      return result;
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: async () => {
          if (isCleanedUp) return;
          resolve(await cleanUp());
        },
      });
    }

    /**
     * 配置・召喚の完了ボタン押下時ハンドラ。
     * キャンセル不可かつ必要数未達（トグル解除直後等）の場合は確定送信をブロックする。
     *
     * @returns {Promise<void>}
     */
    const onFinishPlacement = async () => {
      if (isCleanedUp) return;
      // チュートリアル中はまだ配置先がある場合ブロック
      if (isTutorialMode()) {
        const t = GameState.tutorial;
        if (
          (t.placementTargetLane !== undefined &&
            t.placementTargetLane !== null) ||
          (Array.isArray(t.placementTargetLanes) &&
            t.placementTargetLanes.length > 0)
        ) {
          playSound(SOUNDS.seDamage);
          return;
        }
      }
      // キャンセル不可で必要枚数に満たない場合は、不完全な選択配列の確定・オンライン送信を防ぐ
      if (
        !canCancel &&
        GameState.placementSelectedLanes.length < effectiveMaxCount
      ) {
        playSound(SOUNDS.seDamage);
        return;
      }
      playSound(SOUNDS.seClick);
      resolve(await cleanUp());
    };

    /**
     * 自陣レーンクリック時の選択／トグル解除ハンドラ。
     *
     * @param {number} laneIndex - クリックされたレーンインデックス (0〜2)
     * @returns {Promise<void>}
     */
    const onPlacementLaneClick = async (laneIndex) => {
      if (isCleanedUp) return;

      // すでに選択済みのレーンを再クリックした場合：複数選択時のみトグル解除する
      const existingPos = GameState.placementSelectedLanes.indexOf(laneIndex);
      if (existingPos >= 0) {
        if (!isMultiSelect) return;
        GameState.placementSelectedLanes.splice(existingPos, 1);
        restoreTutorialPlacementTargetLane(laneIndex);
        playSound(SOUNDS.seClick);
        if (updateBattleUIHook) updateBattleUIHook();
        return;
      }

      // 連打防止・上限ガード: effectiveMaxCount 分のレーンが既に選択済みなら新規追加を無視
      if (GameState.placementSelectedLanes.length >= effectiveMaxCount) return;
      if (sealedLanes[laneIndex] > 0) {
        playSound(SOUNDS.seDamage);
        return;
      }
      if (
        GameState.placementRestrictLanes &&
        !GameState.placementRestrictLanes.includes(laneIndex)
      ) {
        playSound(SOUNDS.seDamage);
        return;
      }
      // チュートリアルのレーン制限フィルタ
      if (filterPlacementLaneClick(laneIndex)) return;
      playSound(SOUNDS.seClick);

      const newCard = GameState.placementToken;
      if (newCard && checkConstraints) {
        if (
          GameState.turnCount === 1 &&
          GameState.firstPlayer === 'blue' &&
          laneIndex !== 1
        ) {
          playSound(SOUNDS.seDamage);
          showAlertModal(t('battle:constraints.turn1CenterPeriod'));
          return;
        }
        if (hasSkill(newCard, 'legendary') && laneIndex !== 1) {
          playSound(SOUNDS.seDamage);
          showAlertModal(
            t('battle:constraints.legendaryCard', {
              cardName: getCardName(newCard),
            })
          );
          return;
        }
        if (hasSkill(newCard, 'left_wing') && laneIndex !== 0) {
          playSound(SOUNDS.seDamage);
          showAlertModal(
            t('battle:constraints.leftWingCard', {
              cardName: getCardName(newCard),
            })
          );
          return;
        }
        if (hasSkill(newCard, 'right_wing') && laneIndex !== 2) {
          playSound(SOUNDS.seDamage);
          showAlertModal(
            t('battle:constraints.rightWingCard', {
              cardName: getCardName(newCard),
            })
          );
          return;
        }
        if (hasSkill(newCard, 'takeover') && board[laneIndex] === null) {
          playSound(SOUNDS.seDamage);
          showAlertModal(
            t('battle:constraints.takeoverCard', {
              cardName: getCardName(newCard),
            })
          );
          return;
        }
        if (hasSkill(newCard, 'apex')) {
          const targetCard = board[laneIndex];
          if (!targetCard || !hasSkill(targetCard, 'legendary')) {
            playSound(SOUNDS.seDamage);
            showAlertModal(
              t('battle:constraints.apexCard', {
                cardName: getCardName(newCard),
              })
            );
            return;
          }
        }
        if (hasSkill(newCard, 'challenge')) {
          const oppBoard =
            owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
          if (oppBoard[laneIndex] === null) {
            playSound(SOUNDS.seDamage);
            showAlertModal(
              t('battle:constraints.challengeFront', {
                cardName: getCardName(newCard),
              })
            );
            return;
          }
        }
      }

      // 根本的リファクタリングにより、既存カードの破棄・確認処理は呼び出し元で一元管理するため、ここでは何もしません。

      GameState.placementSelectedLanes.push(laneIndex);
      if (updateBattleUIHook) updateBattleUIHook();

      // 1レーンのみ選択するケースでは現行どおりタップ即決定（遅延確定）を維持し、
      // 複数レーン選択時は完了ボタン押下までトグルによる選び直しを許可する
      if (
        !isMultiSelect &&
        GameState.placementSelectedLanes.length >= effectiveMaxCount
      ) {
        setTimeout(async () => {
          if (isCleanedUp) return;
          resolve(await cleanUp());
        }, PLACEMENT_CONFIRM_DELAY_MS);
      }
    };

    // 【移行措置】battleEvents への完全移行が完了するまで、旧 window グローバル経由の
    // 呼び出しも受け付ける。UI 側が両方を発火した場合でも、onPlacementLaneClick の
    // 重複ガードと cleanUp の isCleanedUp フラグにより二重処理を防ぐ。
    window.finishPlacement = onFinishPlacement;
    window.handlePlacementLaneClick = onPlacementLaneClick;
    battleEvents.on('PLACEMENT_FINISH', onFinishPlacement);
    battleEvents.on('PLACEMENT_LANE_CLICK', onPlacementLaneClick);

    if (updateBattleUIHook) updateBattleUIHook();
  });
}

/**
 * 対象カードに配置カードを装備可能かどうかを判定する共通ヘルパー関数
 * （憑依・反射などの装備禁止スキル持ちのカードは除外する）
 * @param {object} playingCard - 配置・移動しようとしているカード
 * @param {object} targetCard - 盤面の配置先にあるカード
 * @returns {boolean} 装備可能ならtrue、不可能ならfalse
 */
export function canEquipCard(playingCard, targetCard) {
  if (!playingCard || !targetCard) return false;

  // 1. 基本的な装備スキル/武装スキルの所持チェック
  const hasEquipAbility =
    hasSkill(playingCard, 'equip') || hasSkill(targetCard, 'arm_self');
  if (!hasEquipAbility) return false;

  // 2. 装備禁止（憑依・反射）のチェック
  const hasRestriction =
    hasSkill(targetCard, 'possession') ||
    hasSkill(playingCard, 'possession') ||
    hasSkill(targetCard, 'reflect') ||
    hasSkill(playingCard, 'reflect');

  return !hasRestriction;
}

/**
 * 上書き確認ダイアログに表示するメッセージを、既存カードと配置カードの関係から決定する。
 * 判定の優先順位は「起動 → 合体 → 装備 → 通常の破棄配置」（playCard 等の実処理と同じ順序）。
 * @param {object} existingCard - 配置先レーンに既に存在するカード
 * @param {object|null} tokenCard - 配置しようとしているカード
 * @returns {string} 確認ダイアログのメッセージ
 */
function buildOverwriteConfirmMessage(existingCard, tokenCard) {
  const tokenName = tokenCard
    ? getCardName(tokenCard)
    : t('common:terms.token');
  const existingName = getCardName(existingCard);

  // 0. 起動の判定（合体や装備に優先して処理される）
  if (hasSkill(existingCard, 'startup')) {
    return t('battle:confirm.overwriteStartup', {
      tokenName,
      existingName,
    });
  }

  // 1. 合体の判定
  const unionSkill =
    tokenCard &&
    tokenCard.skills &&
    tokenCard.skills.find((s) => s.id === 'union');
  if (unionSkill && matchesUnionMaterial(existingCard, unionSkill)) {
    return t('battle:confirm.overwriteUnion', { existingName });
  }

  // 2. 装備の判定（共通ヘルパーcanEquipCardで憑依・反射等の制限を考慮して判定）
  if (canEquipCard(tokenCard, existingCard)) {
    return t('battle:confirm.overwriteEquip', {
      existingName,
      tokenName,
    });
  }

  // 3. 通常の破棄配置
  return t('battle:confirm.overwriteReplace', {
    existingName,
    tokenName,
  });
}

/**
 * 自分（blue）の上書き確認ダイアログを表示し、回答を待機する。
 * オンライン対戦では制限時間（選択タイマー）を設け、時間切れ時はダイアログを閉じて既定の回答で確定する。
 * @param {string} message - 確認ダイアログのメッセージ
 * @param {boolean} useTimer - 選択タイマーを使用するか
 * @returns {Promise<boolean>} 「はい」なら true、「いいえ」なら false
 */
function showOverwriteConfirmDialog(message, useTimer) {
  return new Promise((resolve) => {
    let isDone = false;
    const finish = (result) => {
      if (isDone) return;
      isDone = true;
      // 選択タイマーを停止（退避中のメインタイマーがあれば自動的に再開される）
      if (useTimer) stopOnlineTimer();
      resolve(result);
    };

    if (useTimer) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isDone) return;
          closeConfirmModal();
          finish(ONLINE_OVERWRITE_CONFIRM_TIMEOUT_RESULT);
        },
      });
    }

    showConfirmModal(
      message,
      () => finish(true),
      () => finish(false)
    );
  });
}

/**
 * 相手（red）が上書き確認ダイアログで選んだ回答を受信して返す（オンライン対戦専用）。
 * 相手の応答が途絶えた場合は、相手側の時間切れと同じ既定の回答で確定する。
 * @returns {Promise<boolean>} 相手の回答（続行なら true）
 */
async function waitRemoteOverwriteConfirm() {
  startOnlineTimer({
    type: 'choice',
    owner: 'red',
    onFailsafeTimeout: () => {
      resolveRemoteChoiceWait(ONLINE_OVERWRITE_CONFIRM_TIMEOUT_RESULT);
    },
  });

  const rawVal = await waitRemoteChoice(CHOICE_KIND.CONFIRM);

  stopOnlineTimer();

  // Firebase 経由で文字列化される可能性も考慮して真偽値に正規化する
  if (rawVal === true || rawVal === 'true') return true;
  if (rawVal === false || rawVal === 'false') return false;
  console.warn(
    '[online] 上書き確認の回答が不正なため既定の回答を適用します:',
    rawVal
  );
  return ONLINE_OVERWRITE_CONFIRM_TIMEOUT_RESULT;
}

/**
 * 既存カードがあるレーンへの配置・移動・召喚時に、起動・合体・装備・破棄の確認モーダルを表示します。
 * 状態の変更（カードの破棄など）は行いません。
 * 本関数は確認モーダルの表示のみを担当します。「伝説」「生贄」等の配置制約チェックは
 * 呼び出し元（waitPlayerLaneSelection / playCard）が既に完了させている前提です。
 *
 * 【オンライン対戦での同期】
 * 呼び出し元はレーン選択の確定後に本関数を呼び、「いいえ」なら選び直し・スキップ・中止を行う。
 * 自分の回答を相手端末へ送信し、相手端末では実際の回答を受信して同じ分岐を辿らせることで、
 * 「自分は選び直したのに相手端末では最初のレーンに配置された」といった盤面の乖離を防ぐ。
 *
 * @param {string} owner - 'blue' | 'red'
 * @param {object} tokenCard - 配置しようとしているカード
 * @param {number} laneIndex - 配置先レーン
 * @param {boolean} [syncRemote=true] - オンライン対戦時に回答を相手端末と同期するか。
 *   相手端末で同じ確認処理が実行されない呼び出し（手札からのプレイ前確認など）では false を指定する。
 * @returns {Promise<boolean>} 配置を続行してよいならtrue、キャンセルされたならfalse
 */
export async function confirmOverwrittenLane(
  owner,
  tokenCard,
  laneIndex,
  syncRemote = true
) {
  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  if (board[laneIndex] === null) return true;

  const existingCard = board[laneIndex];
  const isOnlineSync = syncRemote && checkIsOnlineMode(GameState.gameMode);

  if (owner !== 'blue') {
    // オンライン対戦：相手プレイヤーが確認ダイアログで選んだ回答に従う
    if (isOnlineSync) {
      return waitRemoteOverwriteConfirm();
    }
    // AI の場合は、確認モーダルを出さずに自動的に承諾したものとして進行する
    return true;
  }

  const message = buildOverwriteConfirmMessage(existingCard, tokenCard);
  const confirmed = await showOverwriteConfirmDialog(
    message,
    isOnlineSync && checkIsOnlineTimerEnabled(GameState.gameMode)
  );

  // 【オンライン同期】回答を相手端末へ送信し、相手端末でも同じ分岐（続行／選び直し／中止）を辿らせる
  if (isOnlineSync) {
    await submitLocalChoice(CHOICE_KIND.CONFIRM, confirmed);
  }

  return confirmed;
}

/**
 * 相手の場のカードを選択させるユーティリティ（破壊スキル用など）
 */
export async function waitPlayerEnemyLaneSelection(
  count,
  owner,
  canCancel = false,
  message = null,
  allowEmpty = false,
  maxPower = null, // 【追加】支配などでパワー上限制限を設けるためのフィルター
  restrictLanes = null // 【追加】選択可能なレーンを制限するための配列
) {
  const isBlue = owner === 'blue';
  const targetBoard = isBlue ? GameState.enemyBoard : GameState.playerBoard;

  // ターゲット可能なレーンを取得（allowEmptyがtrueなら空レーンも含む、かつmaxPower指定時はそれを超えるカードを除外）
  let validLanes = allowEmpty
    ? [0, 1, 2]
    : targetBoard
        .map((c, i) => {
          if (c === null) return -1;
          if (
            maxPower !== null &&
            (c.currentPower ?? c.power ?? 0) > maxPower
          ) {
            return -1;
          }
          return i;
        })
        .filter((i) => i !== -1);

  if (restrictLanes !== null) {
    validLanes = validLanes.filter((i) => restrictLanes.includes(i));
  }

  if (validLanes.length === 0) return [];

  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト時：キャンセル不可なら有効レーンから決定論的に補完
        resolveRemoteChoiceWait(
          !canCancel && validLanes.length > 0 ? validLanes.slice(0, count) : []
        );
      },
    });

    // 【オンライン同期】現在アクション内の順番・種類（相手レーン選択）が一致する選択のみ受け取る
    const rawVal = await waitRemoteChoice(CHOICE_KIND.ENEMY_LANE);

    stopOnlineTimer();

    // Firebase RTDB のオブジェクト化やカンマ区切りを含む受信データを安全に number[] に正規化
    let parsedLanes = normalizeRemoteChoiceIndices(rawVal);
    let resultLanes = parsedLanes.filter((i) => validLanes.includes(i));

    // 補正は送信側（blue の確定時）で確定済み。受信側で独自補正すると盤面が分岐するため行わない
    if (resultLanes.length === 0 && !canCancel && validLanes.length > 0) {
      console.warn(
        '[online] 空の敵レーン選択を受信しました。送信側の確定値をそのまま適用します。'
      );
    }

    return resultLanes.slice(0, count);
  }

  // AIの場合：常に最新盤面に基づいた直前全通りシミュレーションで最善レーンを選択する
  if (owner === 'red') {
    if (GameState.aiDecision?.cardTokenLanes?.length > 0) {
      delete GameState.aiDecision.cardTokenLanes;
    }

    if (checkIsEasyAI()) {
      // Easy AI: パワーが高いカードを優先して狙う
      const sortedLanes = [...validLanes].sort((a, b) => {
        const pA = targetBoard[a] ? targetBoard[a].currentPower : -1;
        const pB = targetBoard[b] ? targetBoard[b].currentPower : -1;
        const diff = pB - pA;
        if (diff !== 0) return diff;
        return a - b; // インデックスが小さい方（左）を優先
      });
      return sortedLanes.slice(0, count);
    } else {
      // Normal以上: 常に最新盤面に基づいた直前シミュレーションで最善レーン（またはキャンセル）を決定
      const bestLane = evaluateAdhocDominateChoice(
        validLanes,
        maxPower !== null ? maxPower : 999,
        owner
      );
      if (bestLane !== null && bestLane >= 0) {
        return [bestLane];
      } else {
        // キャンセル（奪わない）が最善の場合は空配列を返却
        return [];
      }
    }
  }

  return new Promise((resolve) => {
    const effectiveMaxCount = Math.min(count, validLanes.length);
    // 必要選択数が1以下（または有効候補が1レーン以下）の場合は従来の1タップ即決定を維持し、
    // 2レーン以上選択できる場合のみトグル選択／解除＋完了ボタン確定モードにする
    const isMultiSelect = effectiveMaxCount > 1;

    GameState.isEnemyTargetMode = true;
    GameState.targetMaxCount = effectiveMaxCount;
    GameState.targetSelectedLanes = [];
    GameState.targetValidLanes = [...validLanes];
    GameState.isTargetCancelable = canCancel;
    GameState.isEnemyTargetAllowEmpty = allowEmpty;

    if (message) {
      updateCardDetail(message);
    } else {
      updateCardDetail(null);
    }

    let isCleanedUp = false;
    /**
     * 敵レーン選択モードのUI状態・タイマー・イベントリスナーをすべて解除する。
     * @returns {void}
     */
    const cleanUp = () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      GameState.isEnemyTargetMode = false;
      GameState.targetSelectedLanes = [];
      GameState.targetValidLanes = null;
      GameState.targetMaxCount = 0;
      GameState.isEnemyTargetAllowEmpty = false;
      GameState.isTargetCancelable = false;
      window.handleEnemyLaneClick = null;
      window.finishEnemyTargetSelection = null;
      battleEvents.off('ENEMY_LANE_CLICK', onEnemyLaneClick);
      battleEvents.off(
        'ENEMY_TARGET_SELECTION_FINISH',
        onFinishEnemyTargetSelectionByUser
      );
      updateCardDetail(null);
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isCleanedUp) return;
          if (!canCancel) {
            for (const lane of validLanes) {
              if (GameState.targetSelectedLanes.length >= effectiveMaxCount)
                break;
              if (!GameState.targetSelectedLanes.includes(lane)) {
                GameState.targetSelectedLanes.push(lane);
              }
            }
          }
          onFinishEnemyTargetSelection(true);
        },
      });
    }

    /**
     * 敵陣レーンクリック時の選択／トグル解除ハンドラ。
     *
     * @param {number} laneIndex - クリックされた敵陣レーンインデックス (0〜2)
     * @returns {void}
     */
    const onEnemyLaneClick = (laneIndex) => {
      if (isCleanedUp) return;

      // すでに選択済みのレーンを再クリックした場合：複数選択時のみトグル解除する
      const existingPos = GameState.targetSelectedLanes.indexOf(laneIndex);
      if (existingPos >= 0) {
        if (!isMultiSelect) return;
        GameState.targetSelectedLanes.splice(existingPos, 1);
        restoreTutorialPlacementTargetLane(laneIndex);
        playSound(SOUNDS.seClick);
        if (updateBattleUIHook) updateBattleUIHook();
        return;
      }

      // 連打防止・上限ガード: effectiveMaxCount 分のレーンが既に選択済みなら新規追加を無視
      if (GameState.targetSelectedLanes.length >= effectiveMaxCount) return;
      if (!validLanes.includes(laneIndex)) {
        playSound(SOUNDS.seDamage);
        return;
      }

      // チュートリアルのレーン制限フィルタ（配置やターゲット選択用）
      if (filterPlacementLaneClick && filterPlacementLaneClick(laneIndex))
        return;

      playSound(SOUNDS.seClick);
      GameState.targetSelectedLanes.push(laneIndex);
      if (updateBattleUIHook) updateBattleUIHook(); // 選択ハイライト更新

      // 1レーン選択時は現行どおり300ms後に即決定し、複数レーン選択時は完了ボタン押下まで待機する
      if (
        !isMultiSelect &&
        GameState.targetSelectedLanes.length >= effectiveMaxCount
      ) {
        setTimeout(() => {
          // 自身の選択が既に終了している場合は確定しない（後続の選択待ちを誤確定させないため）
          if (isCleanedUp) return;
          onFinishEnemyTargetSelection(true);
        }, 300);
      }
    };

    /**
     * 敵レーン選択の確定・オンライン送信を行う内部完了処理。
     * トグル解除後に不足した状態で手動確定された場合は送信をブロックする。
     *
     * @param {boolean} [allowAutoFill=false] - タイムアウトや1枠自動確定など強制補完を許容する経路なら true
     * @returns {Promise<void>}
     */
    const onFinishEnemyTargetSelection = async (allowAutoFill = false) => {
      if (isCleanedUp) return;
      // キャンセル不可かつ必要数未達での手動確定（トグル解除直後の誤押下等）をブロック
      if (
        !allowAutoFill &&
        !canCancel &&
        GameState.targetSelectedLanes.length < effectiveMaxCount
      ) {
        playSound(SOUNDS.seDamage);
        return;
      }
      playSound(SOUNDS.seClick);

      // キャンセル不可で未達（タイムアウト等）の場合、有効レーンから決定論的に補完
      if (
        !canCancel &&
        GameState.targetSelectedLanes.length < effectiveMaxCount &&
        validLanes.length > 0
      ) {
        for (const lane of validLanes) {
          if (GameState.targetSelectedLanes.length >= effectiveMaxCount) break;
          if (!GameState.targetSelectedLanes.includes(lane)) {
            GameState.targetSelectedLanes.push(lane);
          }
        }
      }

      const result = [...new Set(GameState.targetSelectedLanes)]
        .filter((lane) => validLanes.includes(lane))
        .slice(0, effectiveMaxCount);
      cleanUp();

      // 【オンライン同期】確定した最終選択結果のみを順番・種類付きで相手端末へ1回だけ送信（オフライン時は何もしない）
      await submitLocalChoice(CHOICE_KIND.ENEMY_LANE, result);

      if (updateBattleUIHook) updateBattleUIHook();
      resolve(result);
    };

    /**
     * ユーザー操作（「選択完了」ボタン／イベント）から確定処理を呼び出すラッパー。
     * イベント引数が allowAutoFill に誤混入するのを防ぐ。
     *
     * @returns {Promise<void>}
     */
    const onFinishEnemyTargetSelectionByUser = () =>
      onFinishEnemyTargetSelection(false);

    window.handleEnemyLaneClick = onEnemyLaneClick;
    window.finishEnemyTargetSelection = onFinishEnemyTargetSelectionByUser;
    battleEvents.on('ENEMY_LANE_CLICK', onEnemyLaneClick);
    battleEvents.on(
      'ENEMY_TARGET_SELECTION_FINISH',
      onFinishEnemyTargetSelectionByUser
    );

    if (updateBattleUIHook) updateBattleUIHook();
  });
}

/**
 * 自分のボード上のカードやレーンを選択させる処理（非同期ユーティリティ）
 * 主に「分身」「転向」「鍛造」「跳躍」「処刑」「強化」などの、自分のカードまたはレーンを選択して発動するアクティブスキルの解決時に呼び出される。
 *
 * @param {number} count - 選択させるカードやレーンの目標数
 * @param {string} owner - 誰が選択を行うか ('blue': プレイヤー, 'red': 敵/AI)
 * @param {boolean} [canCancel=false] - 選択キャンセルが許容されるか
 * @param {number[]} [excludedLanes=[]] - 選択候補から除外する自陣レーンインデックスの配列（例: 自身が配置されているレーン）
 * @returns {Promise<number[]>} 選択された自陣のレーンインデックス（0〜2）の配列を返す Promise
 */
export async function waitPlayerAlliedLaneSelection(
  count,
  owner,
  canCancel = false,
  excludedLanes = []
) {
  const isBlue = owner === 'blue';
  // 選択を行う側の盤面（自陣ボード）を取得する
  const targetBoard = isBlue ? GameState.playerBoard : GameState.enemyBoard;

  // すでにカードが配置されており、かつ除外対象外のレーン（ターゲット候補となるインデックス）を取得
  const occupiedLanes = targetBoard
    .map((c, i) => (c !== null && !excludedLanes.includes(i) ? i : -1))
    .filter((i) => i !== -1);

  // 味方の盤面に1枚もカードがなければ、選択の余地がないため即座に空配列を返す
  if (occupiedLanes.length === 0) return [];

  // 【フェーズ 1】オンライン対戦かつ相手プレイヤーの選択待ちの場合
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト時：キャンセル不可なら占有レーンから決定論的に補完
        resolveRemoteChoiceWait(
          !canCancel && occupiedLanes.length > 0
            ? occupiedLanes.slice(0, count)
            : []
        );
      },
    });

    // 【オンライン同期】現在アクション内の順番・種類（味方レーン選択）が一致する選択のみ受け取る
    const rawVal = await waitRemoteChoice(CHOICE_KIND.ALLIED_LANE);

    stopOnlineTimer();

    // 受信データを数値配列 [laneIndex] に正規化する
    let parsedLanes = normalizeRemoteChoiceIndices(rawVal).filter(
      (x) => x >= 0 && x < 3
    );
    // 実際にカードが存在するレーンのみを抽出
    let resultLanes = parsedLanes.filter((i) => occupiedLanes.includes(i));

    // 補正は送信側（blue の確定時）で確定済み。受信側で独自補正すると盤面が分岐するため行わない
    if (resultLanes.length === 0 && !canCancel && occupiedLanes.length > 0) {
      console.warn(
        '[online] 空の味方レーン選択を受信しました。送信側の確定値をそのまま適用します。'
      );
    }

    return resultLanes.slice(0, count);
  }

  // 【フェーズ 2】AI（敵またはシミュレーション）が選択を行う場合
  if (owner === 'red') {
    // ターゲット可能なレーンの中で、現在のパワーが最も高いカードを優先して選択する
    const sortedLanes = [...occupiedLanes].sort((a, b) => {
      const diff = targetBoard[b].currentPower - targetBoard[a].currentPower;
      if (diff !== 0) return diff;
      return a - b; // パワーが同じなら左側（インデックス小）を優先
    });
    return sortedLanes.slice(0, count);
  }

  // 【フェーズ 3】プレイヤーが画面上で手動選択を行う場合
  return new Promise((resolve) => {
    const effectiveMaxCount = Math.min(count, occupiedLanes.length);
    // 必要選択数が1以下（または対象カードが1枚以下）の場合は従来の1タップ即決定を維持し、
    // 2レーン以上選択できる場合のみトグル選択／解除＋完了ボタン確定モードにする
    const isMultiSelect = effectiveMaxCount > 1;

    // グローバル状態に自分のカード/レーン選択モードであることを設定する
    GameState.isAlliedTargetMode = true;
    GameState.targetMaxCount = effectiveMaxCount;
    GameState.targetSelectedLanes = [];
    GameState.targetValidLanes = [...occupiedLanes];
    GameState.isTargetCancelable = canCancel;
    updateCardDetail(null);

    let isCleanedUp = false;
    /**
     * 味方レーン選択モードのUI状態・タイマー・イベントリスナーをすべて解除する。
     * @returns {void}
     */
    const cleanUp = () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      GameState.isAlliedTargetMode = false;
      GameState.targetSelectedLanes = [];
      GameState.targetValidLanes = null;
      GameState.targetMaxCount = 0;
      GameState.isTargetCancelable = false;
      window.handleAlliedLaneClick = null;
      window.finishAlliedSelection = null;
      battleEvents.off('ALLIED_LANE_CLICK', onAlliedLaneClick);
      battleEvents.off(
        'ALLIED_SELECTION_FINISH',
        onFinishAlliedSelectionByUser
      );
      updateCardDetail(null);
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isCleanedUp) return;
          if (!canCancel) {
            for (const lane of occupiedLanes) {
              if (GameState.targetSelectedLanes.length >= effectiveMaxCount)
                break;
              if (!GameState.targetSelectedLanes.includes(lane)) {
                GameState.targetSelectedLanes.push(lane);
              }
            }
          }
          onFinishAlliedSelection(true);
        },
      });
    }

    /**
     * 自分のカードやレーンがクリックされた時の選択／トグル解除イベントハンドラ。
     *
     * @param {number} laneIndex - クリックされた自陣レーンインデックス (0〜2)
     * @returns {void}
     */
    const onAlliedLaneClick = (laneIndex) => {
      if (isCleanedUp) return;

      // すでに選択済みのレーンを再クリックした場合：複数選択時のみトグル解除する
      const existingPos = GameState.targetSelectedLanes.indexOf(laneIndex);
      if (existingPos >= 0) {
        if (!isMultiSelect) return;
        GameState.targetSelectedLanes.splice(existingPos, 1);
        playSound(SOUNDS.seClick);
        if (updateBattleUIHook) updateBattleUIHook();
        return;
      }

      // 連打防止・上限ガード: 目標数のレーンが既に選択済みなら新規追加を無視
      if (GameState.targetSelectedLanes.length >= effectiveMaxCount) return;
      // 対象レーンにカードがない、または範囲外・不正なレーンの場合は処理をスキップ
      if (!occupiedLanes.includes(laneIndex)) return;
      playSound(SOUNDS.seClick);

      GameState.targetSelectedLanes.push(laneIndex);
      if (updateBattleUIHook) updateBattleUIHook(); // 選択ハイライトのUI表示を更新

      // 1レーン選択時は現行どおり300ms後に即決定し、複数レーン選択時は「選択完了」ボタン押下まで待機する
      if (
        !isMultiSelect &&
        GameState.targetSelectedLanes.length >= effectiveMaxCount
      ) {
        // タップ決定演出のために300ms待ってから、非同期で決定処理を呼び出す
        setTimeout(() => {
          // 自身の選択が既に終了している場合は確定しない（後続の選択待ちを誤確定させないため）
          if (isCleanedUp) return;
          onFinishAlliedSelection(true);
        }, 300);
      }
    };

    /**
     * 選択処理を確定させ、最終的な選択配列をオンライン同期した上で選択モードを解除する。
     * キャンセル不可かつ必要数未達（トグル解除直後等）の手動確定はブロックする。
     *
     * @param {boolean} [allowAutoFill=false] - タイムアウトや1枠自動確定など強制補完を許容する経路なら true
     * @returns {Promise<void>}
     */
    const onFinishAlliedSelection = async (allowAutoFill = false) => {
      if (isCleanedUp) return;
      // キャンセル不可かつ必要枚数未達での手動確定（トグル解除直後の誤送信等）をブロック
      if (
        !allowAutoFill &&
        !canCancel &&
        GameState.targetSelectedLanes.length < effectiveMaxCount
      ) {
        playSound(SOUNDS.seDamage);
        return;
      }
      playSound(SOUNDS.seClick);

      // キャンセル不可で未達（タイムアウト等）の場合、有効レーンから決定論的に補完
      if (
        !canCancel &&
        GameState.targetSelectedLanes.length < effectiveMaxCount &&
        occupiedLanes.length > 0
      ) {
        for (const lane of occupiedLanes) {
          if (GameState.targetSelectedLanes.length >= effectiveMaxCount) break;
          if (!GameState.targetSelectedLanes.includes(lane)) {
            GameState.targetSelectedLanes.push(lane);
          }
        }
      }

      const result = [...new Set(GameState.targetSelectedLanes)]
        .filter((lane) => occupiedLanes.includes(lane))
        .slice(0, effectiveMaxCount);
      cleanUp();

      // 【オンライン同期】確定した最終選択結果のみを順番・種類付きで相手端末へ1回だけ送信（オフライン時は何もしない）
      await submitLocalChoice(CHOICE_KIND.ALLIED_LANE, result);

      if (updateBattleUIHook) updateBattleUIHook(); // UIハイライト等の状態更新をトリガー
      resolve(result); // 非同期の呼び出し元へ選択結果配列を返却する
    };

    /**
     * ユーザー操作（「選択完了」ボタン／イベント）から確定処理を呼び出すラッパー。
     * イベント引数が allowAutoFill に誤混入するのを防ぐ。
     *
     * @returns {Promise<void>}
     */
    const onFinishAlliedSelectionByUser = () => onFinishAlliedSelection(false);

    window.handleAlliedLaneClick = onAlliedLaneClick;
    window.finishAlliedSelection = onFinishAlliedSelectionByUser;
    battleEvents.on('ALLIED_LANE_CLICK', onAlliedLaneClick);
    battleEvents.on('ALLIED_SELECTION_FINISH', onFinishAlliedSelectionByUser);

    if (updateBattleUIHook) updateBattleUIHook();
  });
}

/**
 * プレイヤーまたはAIに手札からカードを選択させるユーティリティ（入替スキル用）
 */
export async function waitPlayerHandSelection(
  count,
  owner,
  forceExact = false,
  message = null
) {
  const hand = owner === 'blue' ? GameState.playerHand : GameState.enemyHand;
  const isMulligan = GameState.battlePhase === BATTLE_PHASE.MULLIGAN;

  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    let mulliganFailsafeId = null;
    if (isMulligan) {
      // マリガン時は並行選択のため、相手が無応答（切断・放置）でも最大時間（30秒＋通信猶予4秒）で自動的に引き直しなし([])として解決
      const failsafeMs =
        ONLINE_TIMER_MULLIGAN_SEC * 1000 + ONLINE_TIMER_FAILSAFE_MARGIN_MS;
      mulliganFailsafeId = setTimeout(() => {
        resolveRemoteChoiceWait([]);
      }, failsafeMs);
    } else {
      startOnlineTimer({
        type: 'choice',
        owner: 'red',
        onFailsafeTimeout: () => {
          // フェイルセーフタイムアウト時：強制選択なら手札末尾から決定論的に補完
          const fallback = forceExact
            ? Array.from(
                { length: Math.min(count, hand.length) },
                (_, i) => hand.length - 1 - i
              )
            : [];
          resolveRemoteChoiceWait(fallback);
        },
      });
    }

    // 【オンライン同期】現在アクション内の順番・種類（手札選択）が一致する選択のみ受け取る
    // ※ マリガンはアクション処理外のため、スコープなし（NO_CHOICE_SCOPE）として照合される
    const rawVal = await waitRemoteChoice(CHOICE_KIND.HAND);

    if (mulliganFailsafeId) {
      clearTimeout(mulliganFailsafeId);
      mulliganFailsafeId = null;
    }

    if (!isMulligan) {
      stopOnlineTimer();
    }

    // number[] に正規化
    let parsedIndices = normalizeRemoteChoiceIndices(rawVal);
    let resultIndices = parsedIndices.filter((i) => i >= 0 && i < hand.length);

    if (forceExact && resultIndices.length < count) {
      for (
        let i = hand.length - 1;
        i >= 0 && resultIndices.length < count;
        i--
      ) {
        if (!resultIndices.includes(i)) resultIndices.push(i);
      }
    }

    return resultIndices.slice(0, count);
  }

  // AIの場合：事前計画キュー（actionQueue）から破棄予定カードを取得し、シミュレーション通りの最善カードを選択
  if (owner === 'red') {
    const plannedIndices = [];
    for (let i = 0; i < count; i++) {
      const plannedAction = consumeAIAction('discard');
      if (plannedAction) {
        // UID優先照合（手札配列の変動やインデックスずれに影響されない確実な特定）
        if (plannedAction.targetUid) {
          const matchIdx = hand.findIndex(
            (c, idx) =>
              c &&
              !plannedIndices.includes(idx) &&
              (c.uid === plannedAction.targetUid ||
                c.baseId === plannedAction.targetUid ||
                c.id === plannedAction.targetUid)
          );
          if (matchIdx !== -1) {
            plannedIndices.push(matchIdx);
            continue;
          }
        }
        // インデックス照合（フォールバック）
        if (
          plannedAction.targetIdx !== undefined &&
          plannedAction.targetIdx >= 0 &&
          plannedAction.targetIdx < hand.length &&
          !plannedIndices.includes(plannedAction.targetIdx)
        ) {
          plannedIndices.push(plannedAction.targetIdx);
          continue;
        }
      }
    }

    // 事前計画で規定枚数すべてのカードが特定できた場合はそのまま確定
    if (plannedIndices.length === count) {
      return plannedIndices;
    }

    // 計画が一部のみ特定できた場合、残りの枚数をフォールバックで補う
    if (plannedIndices.length > 0) {
      const remainingCount = count - plannedIndices.length;
      const remainingHand = hand.map((c, i) =>
        plannedIndices.includes(i) ? null : c
      );
      const fallbackIndices = getAIDiscardIndices(
        remainingHand,
        remainingCount,
        forceExact
      );
      return [...plannedIndices, ...fallbackIndices].slice(0, count);
    }

    // 事前計画が存在しない場合（相手のハンデス効果等）：共通のAI破棄選択ロジックで最適インデックスを決定
    return getAIDiscardIndices(hand, count, forceExact);
  }

  // プレイヤーの場合：手動選択
  return new Promise((resolve) => {
    GameState.discardSelectedIndices = [];

    // 手札入れ替え用のプロンプトを表示
    GameState.isDiscardingMode = true;
    GameState.isDiscardingExact = forceExact;
    GameState.discardMaxCount = count;

    if (message) {
      updateCardDetail(message);
    } else {
      updateCardDetail(null);
    }

    renderHand(); // 描画更新
    // カード説明の表示を確実にReact描画に反映させる
    if (updateBattleUIHook) updateBattleUIHook();

    const cleanUp = () => {
      GameState.isDiscardingMode = false;
      GameState.isDiscardingExact = false;
      // マリガン選択完了時も含め、手札選択を決定したら即座にタイマー（および火花警告演出）を停止する
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      const result = [...GameState.discardSelectedIndices];
      GameState.discardSelectedIndices = [];
      GameState.discardMaxCount = 0;
      window.finishHandSelection = null;
      updateCardDetail(null);
      renderHand(); // 通常の状態に戻す
      if (updateBattleUIHook) updateBattleUIHook();
      return result;
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode) && !isMulligan) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (forceExact) {
            for (
              let i = hand.length - 1;
              i >= 0 && GameState.discardSelectedIndices.length < count;
              i--
            ) {
              if (!GameState.discardSelectedIndices.includes(i)) {
                GameState.discardSelectedIndices.push(i);
              }
            }
          }
          if (typeof window.finishHandSelection === 'function') {
            window.finishHandSelection();
          }
        },
      });
    }

    window.finishHandSelection = async () => {
      // チュートリアル中: カードを選ばずに終了することをブロック
      if (isTutorialMode() && GameState.discardSelectedIndices.length === 0) {
        playSound(SOUNDS.seDamage);
        return;
      }
      playSound(SOUNDS.seClick);
      const indices = cleanUp();

      // 【オンライン同期】選択結果を順番・種類付きで相手端末へ送信（オフライン時は何もしない）
      await submitLocalChoice(CHOICE_KIND.HAND, indices);

      resolve(indices);
    };
  });
}

/** 単一墓地・山札選択のオンライン同期で UID 未設定カードを位置付き識別するトークン接頭辞 */
const SINGLE_DISCARD_TOKEN_PREFIX = '__card__:';

/** 両墓地選択（再帰等）のオンライン同期で UID 未設定カードを出所・位置付き識別するトークン接頭辞 */
const DUAL_DISCARD_TOKEN_PREFIX = '__dual__:';

/**
 * URL エンコードされたカードIDトークンを安全にデコードする。
 * 不正なエスケープ文字列を受信した場合でも例外を投げず生文字列を返す。
 *
 * @param {string} raw - デコード対象文字列
 * @returns {string} デコード結果文字列
 */
function safeDecodeSelectionTokenPart(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * オンライン受信ペイロード（文字列・配列・オブジェクト）を1選択ごとのトークン配列へ正規化する。
 *
 * @param {string|Array<*>|object|null|undefined} choicePayload - リモートから受信した選択データ
 * @returns {Array<string|object>} 正規化されたトークン配列
 */
function normalizeRemoteChoiceTokens(choicePayload) {
  if (Array.isArray(choicePayload)) {
    return choicePayload.filter(
      (item) => item !== null && item !== undefined && item !== ''
    );
  }
  if (typeof choicePayload === 'string' && choicePayload) {
    return choicePayload.split(',').filter((part) => part.length > 0);
  }
  if (choicePayload && typeof choicePayload === 'object') {
    return [choicePayload];
  }
  return [];
}

/**
 * 指定カード配列内から、まだ消費されていない対象カードのインデックスを特定する。
 * 明示位置（preferredIndex）→ 参照一致 → UID一致 → ID+個体属性一致 → ID一致の順で検索する。
 *
 * @param {Array<object>} pool - 検索対象のカード配列
 * @param {object} targetCard - 対象カード
 * @param {Set<number>} usedIndices - 既にエンコード消費済みのインデックス集合
 * @param {number|null} [preferredIndex=null] - モーダル等から引き継いだ元インデックス
 * @returns {number} 見つかった未使用インデックス（見つからない場合は -1）
 */
function findUnusedPoolIndex(
  pool,
  targetCard,
  usedIndices,
  preferredIndex = null
) {
  if (!Array.isArray(pool) || !targetCard) return -1;
  const targetId = targetCard.id ?? targetCard.baseId;

  if (
    Number.isInteger(preferredIndex) &&
    preferredIndex >= 0 &&
    preferredIndex < pool.length &&
    !usedIndices.has(preferredIndex) &&
    pool[preferredIndex]
  ) {
    const candidate = pool[preferredIndex];
    const candId = candidate.id ?? candidate.baseId;
    if (
      targetId === undefined ||
      candId === targetId ||
      candidate.baseId === targetId
    ) {
      return preferredIndex;
    }
  }

  for (let i = 0; i < pool.length; i++) {
    if (!usedIndices.has(i) && pool[i] === targetCard) return i;
  }
  if (targetCard.uid) {
    for (let i = 0; i < pool.length; i++) {
      if (!usedIndices.has(i) && pool[i]?.uid === targetCard.uid) return i;
    }
  }
  const hasStyleFlags =
    targetCard.isPremium !== undefined || targetCard.isShine !== undefined;
  if (hasStyleFlags && targetId !== undefined) {
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      if (
        !usedIndices.has(i) &&
        c &&
        (c.id === targetId || (c.baseId || c.id) === targetId) &&
        Boolean(c.isPremium) === Boolean(targetCard.isPremium) &&
        Boolean(c.isShine) === Boolean(targetCard.isShine)
      ) {
        return i;
      }
    }
  }
  if (targetId !== undefined) {
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      if (
        !usedIndices.has(i) &&
        c &&
        (c.id === targetId || (c.baseId || c.id) === targetId)
      ) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * 単一墓地・山札選択で選んだカード群をオンライン同期用トークン配列へエンコードする。
 * 一意な `uid` を持つカードは既存形式互換のためそのまま `uid` を返し、
 * `uid` 未設定カードは配列内位置とIDを含む個体トークン（`__card__:<idx>:<id>`）を生成する。
 *
 * @param {Array<object>} selectedCards - 選択されたカード配列
 * @param {Array<object>} validCards - 選択元の候補カード配列
 * @returns {Array<string>} 送信トークン配列
 */
export function encodeSingleDiscardSelectionTokens(selectedCards, validCards) {
  if (!Array.isArray(selectedCards) || selectedCards.length === 0) return [];
  const safePool = Array.isArray(validCards) ? validCards : [];
  const usedIndices = new Set();

  return selectedCards.filter(Boolean).map((card) => {
    if (card.uid) return String(card.uid);
    const idx = findUnusedPoolIndex(safePool, card, usedIndices);
    if (idx !== -1) usedIndices.add(idx);
    const rawId = card.id ?? card.baseId ?? '';
    return `${SINGLE_DISCARD_TOKEN_PREFIX}${idx}:${encodeURIComponent(String(rawId))}`;
  });
}

/**
 * 単一墓地・山札選択の受信データから、1選択トークンにつき未使用の1個体だけを復元する。
 * これにより `uid` 未設定の同名カードが複数ある場合でも、未選択カードが巻き込まれるのを防ぐ。
 *
 * @param {string|Array<*>|object|null|undefined} choicePayload - 受信した選択データ
 * @param {Array<object>} validCards - 受信側の候補カード配列
 * @param {number} maxChoices - 最大選択数
 * @returns {Array<object>} 復元されたカード配列（最大 maxChoices 件）
 */
export function decodeSingleDiscardSelectionEntries(
  choicePayload,
  validCards,
  maxChoices
) {
  const safePool = Array.isArray(validCards) ? validCards : [];
  const tokens = normalizeRemoteChoiceTokens(choicePayload);
  const resolved = [];
  const usedIndices = new Set();

  for (const token of tokens) {
    if (resolved.length >= maxChoices) break;
    let matchedIdx = -1;

    if (
      typeof token === 'string' &&
      token.startsWith(SINGLE_DISCARD_TOKEN_PREFIX)
    ) {
      const body = token.slice(SINGLE_DISCARD_TOKEN_PREFIX.length);
      const sepIdx = body.indexOf(':');
      const idxStr = sepIdx === -1 ? body : body.slice(0, sepIdx);
      const encodedId = sepIdx === -1 ? '' : body.slice(sepIdx + 1);
      const targetIdx = /^\d+$/.test(idxStr) ? Number(idxStr) : -1;
      const decodedId = safeDecodeSelectionTokenPart(encodedId);

      if (
        targetIdx >= 0 &&
        targetIdx < safePool.length &&
        !usedIndices.has(targetIdx) &&
        safePool[targetIdx] &&
        (!decodedId ||
          safePool[targetIdx].id === decodedId ||
          safePool[targetIdx].baseId === decodedId)
      ) {
        matchedIdx = targetIdx;
      } else if (decodedId) {
        matchedIdx = safePool.findIndex(
          (c, i) =>
            !usedIndices.has(i) &&
            c &&
            (c.id === decodedId || c.baseId === decodedId)
        );
      }
    } else {
      const targetId =
        token && typeof token === 'object' ? token.uid || token.id : token;
      if (targetId !== undefined && targetId !== null && targetId !== '') {
        // 一意 UID 一致を最優先し、見つからない場合のみ未使用の ID 一致から1個体だけ消費する
        matchedIdx = safePool.findIndex(
          (c, i) => !usedIndices.has(i) && c && c.uid === targetId
        );
        if (matchedIdx === -1) {
          matchedIdx = safePool.findIndex(
            (c, i) => !usedIndices.has(i) && c && c.id === targetId
          );
        }
      }
    }

    if (matchedIdx !== -1) {
      usedIndices.add(matchedIdx);
      resolved.push(safePool[matchedIdx]);
    }
  }

  return resolved;
}

/**
 * 両墓地選択（再帰等）で選んだカード群をオンライン同期用トークン配列へエンコードする。
 * 一意な `uid` を持つカードは既存形式との後方互換を保つためそのまま `uid` を出力し、
 * `uid` 未設定カードは送信者視点の出所墓地（`self` / `opp`）・配列内位置・IDを含む
 * 個体トークン（`__dual__:<self|opp>:<idx>:<id>`）を出力する。
 *
 * @param {Array<object>} selectedCards - 選択されたカード配列（`fromTab` / `fromIndex` 保持推奨）
 * @param {Array<object>} blueCards - 現在の端末における青陣営（`blue`）の墓地カード配列
 * @param {Array<object>} redCards - 現在の端末における赤陣営（`red`）の墓地カード配列
 * @param {'blue'|'red'} [senderOwner='blue'] - 選択主体陣営（通常送信は `'blue'`、受信側フェイルセーフ代理生成は `'red'`）
 * @returns {Array<string>} 送信トークン配列
 */
export function encodeDualDiscardSelectionTokens(
  selectedCards,
  blueCards,
  redCards,
  senderOwner = 'blue'
) {
  if (!Array.isArray(selectedCards) || selectedCards.length === 0) return [];
  const safeBlue = Array.isArray(blueCards) ? blueCards : [];
  const safeRed = Array.isArray(redCards) ? redCards : [];
  const usedByTab = { blue: new Set(), red: new Set() };

  return selectedCards.filter(Boolean).map((card) => {
    if (card.uid) return String(card.uid);

    let tab =
      card.fromTab === 'blue' || card.fromTab === 'red' ? card.fromTab : null;
    let idx = -1;

    if (tab) {
      const pool = tab === 'blue' ? safeBlue : safeRed;
      idx = findUnusedPoolIndex(
        pool,
        card,
        usedByTab[tab],
        Number.isInteger(card.fromIndex) ? card.fromIndex : null
      );
    } else {
      idx = findUnusedPoolIndex(safeBlue, card, usedByTab.blue);
      if (idx !== -1) {
        tab = 'blue';
      } else {
        idx = findUnusedPoolIndex(safeRed, card, usedByTab.red);
        tab = idx !== -1 ? 'red' : 'blue';
      }
    }

    if (idx !== -1) usedByTab[tab].add(idx);

    // 送信者視点で「送信者自身の墓地」を self、「送信者から見た相手の墓地」を opp として正規化する
    const sideKey = tab === senderOwner ? 'self' : 'opp';
    const rawId = card.id ?? card.baseId ?? '';
    return `${DUAL_DISCARD_TOKEN_PREFIX}${sideKey}:${idx}:${encodeURIComponent(String(rawId))}`;
  });
}

/**
 * 両墓地選択（再帰等）の受信データから、1選択トークンにつき未使用の1個体だけを復元する。
 * `__dual__:<self|opp>:<idx>:<id>` 形式では送信者視点を反転（`self` → 受信側 `red`、`opp` → 受信側 `blue`）して
 * 正しい墓地の該当個体のみを復元し、旧形式の UID / ID 受信時も1選択1個体に制限して未選択カードの巻き込みを防ぐ。
 *
 * @param {string|Array<*>|object|null|undefined} choicePayload - 受信した選択データ
 * @param {Array<{card: object, tab: 'blue'|'red', index: number}>} taggedAllCards - 受信側の両墓地エントリ配列
 * @param {number} maxChoices - 最大選択数
 * @returns {Array<{card: object, tab: 'blue'|'red', index: number}>} 復元された墓地エントリ配列
 */
export function decodeDualDiscardSelectionEntries(
  choicePayload,
  taggedAllCards,
  maxChoices
) {
  const safeEntries = Array.isArray(taggedAllCards) ? taggedAllCards : [];
  const tokens = normalizeRemoteChoiceTokens(choicePayload);
  const resolved = [];
  const usedEntries = new Set();
  const usedUids = new Set();

  /**
   * 対象エントリが未消費かつ（UID ありの場合）UID 重複していないかを判定する。
   * @param {{card: object, tab: 'blue'|'red', index: number}} entry - 検証対象エントリ
   * @returns {boolean} 選択可能なら true
   */
  const isAvailable = (entry) => {
    if (!entry || usedEntries.has(entry)) return false;
    if (entry.card?.uid && usedUids.has(entry.card.uid)) return false;
    return true;
  };

  for (const token of tokens) {
    if (resolved.length >= maxChoices) break;
    let matchedEntry = null;

    if (
      typeof token === 'string' &&
      token.startsWith(DUAL_DISCARD_TOKEN_PREFIX)
    ) {
      const body = token.slice(DUAL_DISCARD_TOKEN_PREFIX.length);
      const firstSep = body.indexOf(':');
      const secondSep = firstSep === -1 ? -1 : body.indexOf(':', firstSep + 1);
      const sideKey = firstSep === -1 ? '' : body.slice(0, firstSep);
      const idxStr =
        firstSep === -1
          ? ''
          : secondSep === -1
            ? body.slice(firstSep + 1)
            : body.slice(firstSep + 1, secondSep);
      const encodedId = secondSep === -1 ? '' : body.slice(secondSep + 1);

      // 受信側は相手（red）の選択を再現しているため、送信者の self は受信側 red、opp は受信側 blue に対応する
      const targetTab =
        sideKey === 'self' ? 'red' : sideKey === 'opp' ? 'blue' : null;
      const targetIdx = /^\d+$/.test(idxStr) ? Number(idxStr) : -1;
      const decodedId = safeDecodeSelectionTokenPart(encodedId);

      if (targetTab) {
        // 1. 出所墓地・インデックス・ID の完全一致
        if (targetIdx >= 0) {
          matchedEntry =
            safeEntries.find(
              (entry) =>
                isAvailable(entry) &&
                entry.tab === targetTab &&
                entry.index === targetIdx &&
                (!decodedId ||
                  entry.card?.id === decodedId ||
                  entry.card?.baseId === decodedId)
            ) || null;
        }
        // 2. インデックスずれ時のフォールバック：対象墓地内の同 ID 未使用エントリから1個体のみ
        if (!matchedEntry && decodedId) {
          matchedEntry =
            safeEntries.find(
              (entry) =>
                isAvailable(entry) &&
                entry.tab === targetTab &&
                (entry.card?.id === decodedId ||
                  entry.card?.baseId === decodedId)
            ) || null;
        }
      }
    } else {
      const targetId =
        token && typeof token === 'object' ? token.uid || token.id : token;
      if (targetId !== undefined && targetId !== null && targetId !== '') {
        // 一意 UID 一致を最優先し、見つからない場合のみ未使用の ID 一致から1個体だけ消費する
        matchedEntry =
          safeEntries.find(
            (entry) => isAvailable(entry) && entry.card?.uid === targetId
          ) ||
          safeEntries.find(
            (entry) => isAvailable(entry) && entry.card?.id === targetId
          ) ||
          null;
      }
    }

    if (matchedEntry) {
      usedEntries.add(matchedEntry);
      if (matchedEntry.card?.uid) usedUids.add(matchedEntry.card.uid);
      resolved.push(matchedEntry);
    }
  }

  return resolved;
}

/**
 * 墓地から選択する共有ユーティリティ（復活、回収等）
 * @param {Array} validCards - 選択対象のカードリスト
 * @param {number} maxPow - 選択可能な最大パワー
 * @param {string} owner - 'blue' | 'red'
 * @param {string} title - モーダルのタイトル
 * @param {string} desc - モーダルの説明文
 * @param {boolean} [canCancel=true] - キャンセル可能か
 * @param {number} [maxChoices=1] - 最大選択数
 * @param {string|null} [skillId=null] - 選択を要求しているスキルの英語ID
 */
export async function waitPlayerDiscardSelection(
  validCards,
  maxPow,
  owner,
  title,
  desc,
  canCancel = true,
  maxChoices = 1,
  skillId = null
) {
  if (!validCards || validCards.length === 0) return maxChoices > 1 ? [] : null;

  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト時：キャンセル可能なら未選択、不可なら先頭から決定論的に補完
        if (canCancel) {
          resolveRemoteChoiceWait(maxChoices > 1 ? [] : null);
        } else {
          const fallbackCards =
            validCards.length > 0
              ? maxChoices > 1
                ? validCards.slice(0, maxChoices)
                : [validCards[0]]
              : [];
          const fallbackTokens = encodeSingleDiscardSelectionTokens(
            fallbackCards,
            validCards
          );
          resolveRemoteChoiceWait(
            maxChoices > 1 ? fallbackTokens : fallbackTokens[0] || null
          );
        }
      },
    });

    // 【オンライン同期】現在アクション内の順番・種類（墓地等選択）が一致する選択のみ受け取る
    const choiceStr = await waitRemoteChoice(CHOICE_KIND.DISCARD);

    stopOnlineTimer();

    if (!choiceStr || choiceStr === -1) {
      if (!canCancel) {
        if (validCards.length > 0) {
          return maxChoices > 1 ? [validCards[0]] : validCards[0];
        }
        throw new Error(
          'Invalid online action: Discard selection cannot be cancelled.'
        );
      }
      return maxChoices > 1 ? [] : null;
    }

    // 1選択トークンにつき未使用の1個体のみを復元し、UIDなし同名カードの誤増殖を防ぐ
    const selected = decodeSingleDiscardSelectionEntries(
      choiceStr,
      validCards,
      maxChoices
    );

    if (maxChoices > 1) {
      // 補正は送信側で確定済み。受信側で独自補正すると盤面が分岐するため行わない
      if (selected.length === 0 && !canCancel && validCards.length > 0) {
        console.warn(
          '[online] 空の手札選択を受信しました。送信側の確定値をそのまま適用します。'
        );
      }
      return selected;
    } else {
      const matchingCard = selected[0] || null;
      if (!matchingCard && !canCancel && validCards.length > 0) {
        console.warn(
          '[online] 手札選択なしを受信しました。送信側の確定値をそのまま適用します。'
        );
      }
      return matchingCard;
    }
  }

  // AIの場合
  if (
    owner === 'red' &&
    GameState.gameMode !== 'online' &&
    GameState.gameMode !== 'pvp'
  ) {
    const aiAction = consumeAIAction([
      'resurrect',
      'devilhunter_resurrect',
      'daemon_call',
      'demonic_call',
      'overdrive',
      'call',
      'assemble',
      'salvage',
      'choice',
      'puppet',
    ]);
    if (aiAction) {
      if (maxChoices > 1) {
        let selected = [];
        if (aiAction.targetUid) {
          const uids = String(aiAction.targetUid).split(',');
          selected = validCards.filter(
            (c) => uids.includes(c.uid) || uids.includes(c.id)
          );
        }
        if (selected.length > 0) return selected.slice(0, maxChoices);
      } else {
        // targetUid が存在する場合はUID優先で照合（フィルタ済みvalidCardsとのインデックスずれを防ぐ）
        if (aiAction.targetUid) {
          const byUid = validCards.find(
            (c) => c.uid === aiAction.targetUid || c.id === aiAction.targetUid
          );
          if (byUid) return byUid;
        }
        // フォールバック: targetIdx がそのまま使える場合
        if (
          aiAction.targetIdx !== undefined &&
          validCards[aiAction.targetIdx]
        ) {
          return validCards[aiAction.targetIdx];
        }
      }
    }
    // フォールバック: ランダムに選択（回収などのシミュレーション除外スキル用）
    if (maxChoices > 1) {
      const shuffled = shuffleArray([...validCards]);
      return shuffled.slice(0, maxChoices);
    } else {
      // 探索（explore）・召集（assemble）・次元斬（daemon_call）・万魔の招来（demonic_call）のフォールバック時は、選べる中で最大パワーのカードからランダムに選ぶ
      if (
        skillId === 'explore' ||
        skillId === 'assemble' ||
        skillId === 'daemon_call' ||
        skillId === 'demonic_call'
      ) {
        const maxP = Math.max(...validCards.map((c) => c.power || 0));
        const bestCards = validCards.filter((c) => (c.power || 0) === maxP);
        return bestCards[Math.floor(getSeededRandom() * bestCards.length)];
      }
      const randomIndex = Math.floor(getSeededRandom() * validCards.length);
      return validCards[randomIndex];
    }
  }

  // プレイヤーの場合
  if (window.showDiscardSelectionModalReact) {
    if (maxChoices > 1) {
      let isDone = false;
      let modalResolve = null;

      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        startOnlineTimer({
          type: 'choice',
          owner: 'blue',
          onTimeout: () => {
            if (isDone) return;
            isDone = true;
            if (window.closeDiscardSelectionModalReact) {
              window.closeDiscardSelectionModalReact();
            }
            const fallback = canCancel ? [] : validCards.slice(0, maxChoices);
            if (modalResolve) modalResolve(fallback);
          },
        });
      }

      const selectedCards = await new Promise((resolve) => {
        modalResolve = resolve;
        window.showDiscardSelectionModalReact(
          validCards,
          maxPow,
          (cards) => {
            if (isDone) return;
            isDone = true;
            resolve(cards);
          },
          { title, desc, canCancel, maxChoices }
        );
      });

      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }

      // キャンセル不可かつ未選択の場合、有効カードから補完
      const effectiveCards =
        !canCancel &&
        (!selectedCards || selectedCards.length === 0) &&
        validCards.length > 0
          ? validCards.slice(0, maxChoices)
          : selectedCards;

      // 【オンライン同期】選択結果を順番・種類付きで相手端末へ送信（オフライン時は何もしない）
      const multiTokens = encodeSingleDiscardSelectionTokens(
        effectiveCards || [],
        validCards
      );
      const multiChoiceStr =
        multiTokens.length > 0 ? multiTokens.join(',') : null;
      await submitLocalChoice(CHOICE_KIND.DISCARD, multiChoiceStr);
      return effectiveCards || [];
    } else {
      let isDone = false;
      let modalResolve = null;

      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        startOnlineTimer({
          type: 'choice',
          owner: 'blue',
          onTimeout: () => {
            if (isDone) return;
            isDone = true;
            if (window.closeDiscardSelectionModalReact) {
              window.closeDiscardSelectionModalReact();
            }
            const fallback = canCancel ? null : validCards[0];
            if (modalResolve) modalResolve(fallback);
          },
        });
      }

      const card = await new Promise((resolve) => {
        modalResolve = resolve;
        window.showDiscardSelectionModalReact(
          validCards,
          maxPow,
          (c) => {
            if (isDone) return;
            isDone = true;
            resolve(c);
          },
          { title, desc, canCancel }
        );
      });

      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }

      // キャンセル不可かつ未選択の場合、有効カードから補完
      const effectiveCard =
        !canCancel && !card && validCards.length > 0 ? validCards[0] : card;

      // 【オンライン同期】選択結果を順番・種類付きで相手端末へ送信（オフライン時は何もしない）
      const singleTokens = effectiveCard
        ? encodeSingleDiscardSelectionTokens([effectiveCard], validCards)
        : [];
      const singleChoiceStr = singleTokens[0] || null;
      await submitLocalChoice(CHOICE_KIND.DISCARD, singleChoiceStr);
      return effectiveCard;
    }
  } else {
    return maxChoices > 1 ? [] : validCards[0];
  }
}

/**
 * 複数タブ（自分/相手の墓地）の選択を待機する
 */
export async function waitPlayerDualDiscardSelection(
  blueCards,
  redCards,
  maxChoices,
  owner,
  title,
  desc,
  canCancel = true
) {
  // 両方の墓地が空の場合は選択処理自体を即時スキップして解決
  const safeBlueCards = Array.isArray(blueCards) ? blueCards : [];
  const safeRedCards = Array.isArray(redCards) ? redCards : [];
  const totalCardsCount = safeBlueCards.length + safeRedCards.length;
  if (totalCardsCount === 0) {
    return [];
  }

  // どちらの墓地由来か（fromTab）と墓地内位置（fromIndex）を全経路（ローカル・AI・オンライン受信・補完）で一貫付与するための配列
  const taggedAllCards = [
    ...safeBlueCards.map((card, index) => ({ card, tab: 'blue', index })),
    ...safeRedCards.map((card, index) => ({ card, tab: 'red', index })),
  ];
  /**
   * タグ付き墓地エントリ配列を、fromTab / fromIndex 属性付きのカードオブジェクト配列へ変換する。
   * @param {Array<{card: object, tab: 'blue' | 'red', index: number}>} entries - タグ付き墓地エントリ配列
   * @returns {Array<object>} fromTab / fromIndex 付与済みカード配列
   */
  const toTaggedResult = (entries) =>
    entries.map(({ card, tab, index }) => ({
      ...card,
      fromTab: tab,
      fromIndex: index,
    }));

  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト時：キャンセル不可なら両墓地の先頭から決定論的に補完
        const fallbackCards =
          !canCancel && taggedAllCards.length > 0
            ? toTaggedResult(taggedAllCards.slice(0, maxChoices))
            : [];
        resolveRemoteChoiceWait(
          encodeDualDiscardSelectionTokens(
            fallbackCards,
            safeBlueCards,
            safeRedCards,
            'red'
          )
        );
      },
    });

    // 【オンライン同期】現在アクション内の順番・種類（両墓地選択）が一致する選択のみ受け取る
    const choiceStr = await waitRemoteChoice(CHOICE_KIND.DUAL_DISCARD);

    stopOnlineTimer();

    if (!choiceStr || choiceStr === -1) {
      if (!canCancel) {
        return toTaggedResult(taggedAllCards.slice(0, maxChoices));
      }
      return [];
    }

    // 1選択トークンにつき未使用の1個体のみを復元し、UIDなし同名カードの誤増殖と墓地取り違えを防ぐ
    const uniqueSelectedEntries = decodeDualDiscardSelectionEntries(
      choiceStr,
      taggedAllCards,
      maxChoices
    );

    // 補正は送信側で確定済み。受信側で独自補正すると盤面が分岐するため行わない
    if (
      uniqueSelectedEntries.length === 0 &&
      !canCancel &&
      taggedAllCards.length > 0
    ) {
      console.warn(
        '[online] 空のデュアル選択を受信しました。送信側の確定値をそのまま適用します。'
      );
    }

    return toTaggedResult(uniqueSelectedEntries);
  }

  // AIの場合
  if (
    owner === 'red' &&
    GameState.gameMode !== 'online' &&
    GameState.gameMode !== 'pvp'
  ) {
    // 回帰など: デッキ切れを防ぐため、相手の墓地からは選ばず自分の墓地（redCards）からのみランダムに選ぶ
    // 【重要】シード付き乱数を使い、同一シードでの再現性を保証する
    const ownEntries = shuffleArray(
      safeRedCards.map((card, index) => ({ card, tab: 'red', index }))
    );
    return toTaggedResult(ownEntries.slice(0, maxChoices));
  }

  // プレイヤーの場合
  if (window.showDiscardSelectionModalReact) {
    let isDone = false;
    let modalResolve = null;

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isDone) return;
          isDone = true;
          if (window.closeDiscardSelectionModalReact) {
            window.closeDiscardSelectionModalReact();
          }
          const fallback = canCancel
            ? []
            : toTaggedResult(taggedAllCards.slice(0, maxChoices));
          if (modalResolve) modalResolve(fallback);
        },
      });
    }

    const selectedCards = await new Promise((resolve) => {
      modalResolve = resolve;
      window.showDiscardSelectionModalReact(
        safeBlueCards,
        Infinity,
        (cards) => {
          if (isDone) return;
          isDone = true;
          resolve(cards);
        },
        {
          title,
          desc,
          canCancel,
          isDual: true,
          redCards: safeRedCards,
          maxChoices,
        }
      );
    });

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      stopOnlineTimer();
    }

    // キャンセル不可かつ未選択の場合、全対象カードから補完
    const effectiveCards =
      !canCancel &&
      (!selectedCards || selectedCards.length === 0) &&
      taggedAllCards.length > 0
        ? toTaggedResult(taggedAllCards.slice(0, maxChoices))
        : selectedCards;

    // 【オンライン同期】選択結果を順番・種類付きで相手端末へ送信（オフライン時は何もしない）
    const dualTokens = encodeDualDiscardSelectionTokens(
      effectiveCards || [],
      safeBlueCards,
      safeRedCards,
      'blue'
    );
    const choiceStr = dualTokens.length > 0 ? dualTokens.join(',') : null;
    await submitLocalChoice(CHOICE_KIND.DUAL_DISCARD, choiceStr);
    return effectiveCards || [];
  } else {
    return [];
  }
}

/**
 * 召喚時スキル「選択」の選択を待機する
 * @param {Array<object>} choices - 選択可能なスキル定義配列
 * @param {'blue' | 'red'} owner - 選択を行う側のプレイヤー
 * @param {object} card - 発動元カードオブジェクト
 * @param {number} [maxChoices=1] - 選択可能な最大数
 * @param {boolean} [isForce=false] - 「命令 (force)」スキルによる強制選択か否か
 * @param {number} [sourceLane=-1] - 発動元カードが召喚された元のレーン番号（破壊後の参照用）
 * @returns {Promise<Array<object> | object | null>} 選択されたスキルまたはスキル配列
 */
export async function waitSkillChoice(
  choices,
  owner,
  card,
  maxChoices = 1,
  isForce = false,
  sourceLane = -1
) {
  if (!choices || choices.length === 0) return null;

  // Check for Remote Choice Wait
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        // フェイルセーフタイムアウト時：選択肢の先頭から決定論的に補完
        resolveRemoteChoiceWait(
          choices.slice(0, Math.min(maxChoices, choices.length))
        );
      },
    });

    // 【オンライン同期】現在アクション内の順番・種類（スキル選択）が一致する選択のみ受け取る
    // ※ 「ランペイジ」等で同種の選択が連続しても、順番（連番）で個々の選択を区別する
    const rawVal = await waitRemoteChoice(CHOICE_KIND.SKILL);

    stopOnlineTimer();
    if (
      rawVal === null ||
      rawVal === undefined ||
      rawVal === '' ||
      rawVal === -1
    ) {
      if (isForce) {
        throw new Error(
          'Invalid online action: Forced skill choice cannot be cancelled.'
        );
      }
      return [];
    }

    const choiceKey = (choice) =>
      [
        choice?.id ?? '',
        choice?.value ?? '',
        choice?.choiceGroup ?? '',
        choice?.summonId ?? '',
        choice?.targetId ?? '',
        choice?.targetSkill ?? '',
      ].join('|');

    let results = [];
    const parseItem = (item) => {
      if (item === null || item === undefined) return;
      if (typeof item === 'object') {
        const key = choiceKey(item);
        const match = choices.find((c) => choiceKey(c) === key);
        if (match) results.push(match);
      } else if (typeof item === 'number') {
        if (choices[item]) results.push(choices[item]);
      } else if (typeof item === 'string') {
        const idx = parseInt(item, 10);
        if (!isNaN(idx) && choices[idx]) {
          results.push(choices[idx]);
        } else {
          const match = choices.find((c) => c && c.id === item);
          if (match) results.push(match);
        }
      }
    };

    let itemsToProcess = [];
    if (Array.isArray(rawVal)) {
      itemsToProcess = rawVal;
    } else if (rawVal && typeof rawVal === 'object') {
      const keys = Object.keys(rawVal);
      if (keys.length > 0 && keys.every((k) => !isNaN(Number(k)))) {
        itemsToProcess = keys
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => rawVal[k]);
      } else {
        itemsToProcess = [rawVal];
      }
    } else {
      itemsToProcess = [rawVal];
    }
    itemsToProcess.forEach(parseItem);

    // 意図的な重複選択（拡散と拡散など）を許容するため、SeenKeyによる一律の重複除去を廃止
    const validResults = results.filter(Boolean);

    if (validResults.length === 0 && choices.length > 0) {
      if (isForce) {
        throw new Error(
          'Invalid online action: Forced skill choice result cannot be empty.'
        );
      }
      return [choices[0]];
    }
    return validResults.slice(0, maxChoices);
  }

  // AIの場合
  if (owner === 'red') {
    // 【命令スキル】AIが相手のスキル選択肢から選ぶ
    // カードオーナー（プレイヤー）がforceカードを出し、AIがどのスキルを発動させるか決定する
    if (isForce) {
      await waitAIThinkingDelay();

      // Easy AI: ランダム選択
      if (checkIsEasyAI()) {
        const shuffled = shuffleArray([...choices]);
        return shuffled.slice(0, Math.min(maxChoices, choices.length));
      }

      // Normal/Hard AI: シミュレーションで最もAIに有利な選択肢を選ぶ
      // 命令スキルでは「相手が選ぶ」ため、AIは自分に有利な結果を選ぶ
      const cardOwner = 'blue'; // forceの場合、AIが選択者＝カードオーナーはプレイヤー
      const lane =
        sourceLane >= 0 && sourceLane <= 2
          ? sourceLane
          : GameState.playerBoard.indexOf(card);

      if (lane === -1) {
        // レーンが見つからない場合はランダムフォールバック
        const shuffled = shuffleArray([...choices]);
        return shuffled.slice(0, Math.min(maxChoices, choices.length));
      }

      // リソース変動ペナルティ係数（デッキ/手札の増減を微小に評価）
      const RESOURCE_PENALTY = 0.1;
      const scoredChoices = [];

      // 現在のリソース数を記録
      const baseAiHand = GameState.enemyHand.length;
      const baseAiDeck = GameState.enemyDeck.length;
      const basePlHand = GameState.playerHand.length;
      const basePlDeck = GameState.playerDeck.length;

      for (let i = 0; i < choices.length; i++) {
        const cloneCard = (c) => (c ? JSON.parse(JSON.stringify(c)) : null);
        const simState = {
          playerBoard: GameState.playerBoard.map(cloneCard),
          enemyBoard: GameState.enemyBoard.map(cloneCard),
          playerHand: GameState.playerHand.map(cloneCard),
          enemyHand: GameState.enemyHand.map(cloneCard),
          playerDeck: GameState.playerDeck.map(cloneCard),
          enemyDeck: GameState.enemyDeck.map(cloneCard),
          playerDiscard: GameState.playerDiscard.map(cloneCard),
          enemyDiscard: GameState.enemyDiscard.map(cloneCard),
          playerHP: GameState.playerHP,
          enemyHP: GameState.enemyHP,
          playerSP: GameState.playerSP,
          enemySP: GameState.enemySP,
          playerMaxHP: GameState.playerMaxHP,
          enemyMaxHP: GameState.enemyMaxHP,
          extraTurnCount: GameState.extraTurnCount,
          attackSkipCount: GameState.attackSkipCount,
          valkyriaGuardBlue: GameState.valkyriaGuardBlue || 0,
          valkyriaGuardRed: GameState.valkyriaGuardRed || 0,
        };

        // 1. スキル効果を適用（カードオーナー=blue側で発動）
        applyActiveSkillLogic(
          simState,
          cardOwner,
          lane,
          choices[i].id,
          choices[i].value,
          [],
          null,
          undefined,
          choices[i]
        );
        // 2. カードオーナーのターン戦闘フェーズ
        calculateCombatPhase(simState, cardOwner);
        // 3. 次のAIターンの戦闘フェーズ
        calculateCombatPhase(simState, 'red');

        // AIにとっての評価（高いほどAIに有利）
        let score = simState.enemyHP - simState.playerHP;
        for (const b of simState.enemyBoard) if (b) score += b.currentPower;
        for (const b of simState.playerBoard) if (b) score -= b.currentPower;

        // リソース変動ペナルティ: AI側の減少はマイナス、プレイヤー側の減少はプラス
        score += (simState.enemyHand.length - baseAiHand) * RESOURCE_PENALTY;
        score += (simState.enemyDeck.length - baseAiDeck) * RESOURCE_PENALTY;
        score -= (simState.playerHand.length - basePlHand) * RESOURCE_PENALTY;
        score -= (simState.playerDeck.length - basePlDeck) * RESOURCE_PENALTY;

        scoredChoices.push({ choice: choices[i], score });
      }

      scoredChoices.sort((a, b) => b.score - a.score);
      return scoredChoices
        .slice(0, Math.min(maxChoices, choices.length))
        .map((x) => x.choice);
    }

    // 古い事前計画キューが残っていればクリーンアップ（消費・破棄）
    consumeAIAction(['choice', 'force']);
    if (GameState.aiDecision?.choiceIndexQueue) {
      delete GameState.aiDecision.choiceIndexQueue;
    }
    if (GameState.aiDecision?.choiceIndex !== undefined) {
      delete GameState.aiDecision.choiceIndex;
    }

    if (checkIsEasyAI()) {
      // Easy AI: ランダム
      const shuffled = shuffleArray([...choices]);
      return shuffled.slice(0, Math.min(maxChoices, choices.length));
    } else {
      // Normal以上: 常に最新盤面に基づいた直前全通りシミュレーションで最善の選択肢を決定
      if (!checkIsOnlineMode(GameState.gameMode)) await waitAIThinkingDelay();
      return evaluateAdhocSkillChoice(
        card,
        choices,
        maxChoices,
        'red',
        sourceLane
      );
    }
  }

  // プレイヤーの場合
  return new Promise((resolve) => {
    let isDone = false;

    const handleSelect = async (selectedSkill) => {
      if (isDone) return;
      isDone = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      // 【オンライン同期】選択結果を順番・種類付きで相手端末へ送信（オフライン時は何もしない）
      await submitLocalChoice(CHOICE_KIND.SKILL, selectedSkill);
      resolve(selectedSkill); // App returns Array here automatically handled in UI
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isDone) return;
          if (window.closeSkillChoiceModalReact) {
            window.closeSkillChoiceModalReact();
          }
          const defaultSkill = choices.slice(
            0,
            Math.min(maxChoices, choices.length)
          );
          handleSelect(defaultSkill);
        },
      });
    }

    if (window.showSkillChoiceModalReact) {
      window.showSkillChoiceModalReact(
        choices,
        handleSelect,
        maxChoices,
        isForce,
        card
      );
    } else {
      // フォールバック（通常は発生しない）
      const shuffled = shuffleArray([...choices]);
      handleSelect(shuffled.slice(0, Math.min(maxChoices, choices.length)));
    }
  });
}

/**
 * 「招来（invoke）」スキル発動時に、自分の手札および自分の場のカードから
 * 望む枚数（0枚〜任意枚数）選択して捨てる入力を待機する。
 *
 * @param {'blue' | 'red'} owner - 選択を行う陣営
 * @returns {Promise<{ handIndices: number[], boardLanes: number[] }>} 選択された手札インデックス配列と自陣レーン番号配列
 */
export async function waitPlayerInvokeSacrificeSelection(owner) {
  const hand = owner === 'blue' ? GameState.playerHand : GameState.enemyHand;
  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const occupiedLanes = [0, 1, 2].filter((idx) => board[idx] !== null);

  if (hand.length === 0 && occupiedLanes.length === 0) {
    return { handIndices: [], boardLanes: [] };
  }

  // 【オンライン対戦】相手（red）の選択完了をリモートから待機する場合
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        resolveRemoteChoiceWait({ totalCount: 0 });
      },
    });

    const rawChoice = await waitRemoteChoice(CHOICE_KIND.INVOKE_SACRIFICE);
    stopOnlineTimer();

    if (!rawChoice || typeof rawChoice !== 'object') {
      return { handIndices: [], boardLanes: [] };
    }

    const handIndices = normalizeRemoteChoiceIndices(
      rawChoice.handIndices
    ).filter((idx) => idx >= 0 && idx < hand.length);
    const boardLanes = normalizeRemoteChoiceIndices(
      rawChoice.boardLanes
    ).filter((lane) => occupiedLanes.includes(lane));

    return { handIndices, boardLanes };
  }

  // 【プレイヤー操作】手札と自分の場のカードを同時にトグル選択できるモードを開始
  return new Promise((resolve) => {
    GameState.selectedCardIndex = null;
    GameState.selectedBoardLaneIndex = null;
    GameState.selectedBoardSide = null;
    GameState.isInvokeSelectMode = true;
    GameState.discardSelectedIndices = [];
    GameState.targetSelectedLanes = [];

    updateCardDetail(null);
    renderHand();
    if (updateBattleUIHook) updateBattleUIHook();

    let isCleanedUp = false;

    /**
     * 選択モードのUI状態・タイマー・グローバルハンドラを一括解除し、確定した選択内容を返す。
     * @returns {{ handIndices: number[], boardLanes: number[] }} 確定した選択結果
     */
    const cleanUp = () => {
      if (isCleanedUp) {
        return { handIndices: [], boardLanes: [] };
      }
      isCleanedUp = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      const handIndices = [...GameState.discardSelectedIndices];
      const boardLanes = [...GameState.targetSelectedLanes];
      GameState.isInvokeSelectMode = false;
      GameState.discardSelectedIndices = [];
      GameState.targetSelectedLanes = [];
      window.handleInvokeHandClick = null;
      window.handleInvokeBoardClick = null;
      window.finishInvokeSelection = null;
      updateCardDetail(null);
      renderHand();
      if (updateBattleUIHook) updateBattleUIHook();
      return { handIndices, boardLanes };
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isCleanedUp) return;
          if (typeof window.finishInvokeSelection === 'function') {
            window.finishInvokeSelection();
          }
        },
      });
    }

    /**
     * 「招来」破棄選択モード中に手札のカードがクリックされた際のトグル処理。
     * @param {number} idx - クリックされた手札インデックス
     * @returns {void}
     */
    window.handleInvokeHandClick = (idx) => {
      if (isCleanedUp) return;
      if (idx < 0 || idx >= hand.length) return;
      const existingPos = GameState.discardSelectedIndices.indexOf(idx);
      if (existingPos >= 0) {
        GameState.discardSelectedIndices.splice(existingPos, 1);
      } else {
        GameState.discardSelectedIndices.push(idx);
      }
      updateCardDetail(null);
      renderHand();
      if (updateBattleUIHook) updateBattleUIHook();
    };

    /**
     * 「招来」破棄選択モード中に自陣レーンがクリックされた際のトグル処理。
     * @param {number} laneIndex - クリックされた自陣レーン番号 (0〜2)
     * @returns {void}
     */
    window.handleInvokeBoardClick = (laneIndex) => {
      if (isCleanedUp) return;
      if (!occupiedLanes.includes(laneIndex)) return;
      playSound(SOUNDS.seClick);
      const existingPos = GameState.targetSelectedLanes.indexOf(laneIndex);
      if (existingPos >= 0) {
        GameState.targetSelectedLanes.splice(existingPos, 1);
      } else {
        GameState.targetSelectedLanes.push(laneIndex);
      }
      updateCardDetail(null);
      if (updateBattleUIHook) updateBattleUIHook();
    };

    /**
     * 「招来」破棄選択モードの「選択完了」ボタン押下時ハンドラ。
     * @returns {Promise<void>}
     */
    window.finishInvokeSelection = async () => {
      if (isCleanedUp) return;
      const selected = cleanUp();
      // Firebase RTDB は空配列を保存しないため、totalCount を同梱して確実にオブジェクトを同期する
      await submitLocalChoice(CHOICE_KIND.INVOKE_SACRIFICE, {
        handIndices: selected.handIndices,
        boardLanes: selected.boardLanes,
        totalCount: selected.handIndices.length + selected.boardLanes.length,
      });
      resolve(selected);
    };
  });
}

/**
 * 「招来（invoke）」スキルでカードを捨てた後、条件（合計パワー以下の降臨値）を満たす
 * 手札または山札の「降臨」カードから召喚する1枚を段分けモーダルで選択待機する。
 *
 * @param {Array<object>} handCards - 手札内の召喚対象候補カード配列
 * @param {Array<object>} deckCards - 山札内の召喚対象候補カード配列
 * @param {number} maxAdventVal - 召喚可能な「降臨」の最大値（捨てたカードのパワー合計）
 * @param {'blue' | 'red'} owner - 選択を行う陣営
 * @returns {Promise<{ card: object, zone: 'hand' | 'deck' } | null>} 選択されたカードと元ゾーン（キャンセル時は null）
 */
export async function waitPlayerInvokeCardSelection(
  handCards,
  deckCards,
  maxAdventVal,
  owner
) {
  const safeHandCards = Array.isArray(handCards) ? handCards : [];
  const safeDeckCards = Array.isArray(deckCards) ? deckCards : [];

  if (safeHandCards.length === 0 && safeDeckCards.length === 0) {
    return null;
  }

  // 【オンライン対戦】相手（red）の選択完了をリモートから待機する場合
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        resolveRemoteChoiceWait('cancel');
      },
    });

    const rawChoice = await waitRemoteChoice(CHOICE_KIND.INVOKE_TARGET);
    stopOnlineTimer();

    if (
      !rawChoice ||
      rawChoice === 'cancel' ||
      rawChoice === -1 ||
      typeof rawChoice !== 'object'
    ) {
      return null;
    }

    const zone = rawChoice.zone === 'hand' ? 'hand' : 'deck';
    const pool = zone === 'hand' ? safeHandCards : safeDeckCards;
    const matched =
      (rawChoice.uid && pool.find((c) => c.uid === rawChoice.uid)) ||
      pool.find(
        (c) => (c.baseId || c.id) === rawChoice.id || c.id === rawChoice.id
      ) ||
      null;

    return matched ? { card: matched, zone } : null;
  }

  if (!window.showDiscardSelectionModalReact) {
    return null;
  }

  let isDone = false;
  let modalResolve = null;

  if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
    startOnlineTimer({
      type: 'choice',
      owner: 'blue',
      onTimeout: () => {
        if (isDone) return;
        isDone = true;
        if (window.closeDiscardSelectionModalReact) {
          window.closeDiscardSelectionModalReact();
        }
        if (modalResolve) modalResolve(null);
      },
    });
  }

  const selected = await new Promise((resolve) => {
    modalResolve = resolve;
    window.showDiscardSelectionModalReact(
      [],
      maxAdventVal,
      (res) => {
        if (isDone) return;
        isDone = true;
        resolve(res || null);
      },
      {
        title: t('battle:prompts.invokeModalTitle'),
        desc: t('battle:prompts.invokeModalDesc', { maxAdvent: maxAdventVal }),
        canCancel: true,
        sections: [
          {
            key: 'hand',
            label: t('common:terms.hand'),
            cards: safeHandCards,
            emptyText: t('battle:prompts.invokeHandEmpty'),
          },
          {
            key: 'deck',
            label: t('common:terms.deck'),
            cards: safeDeckCards,
            emptyText: t('battle:prompts.invokeDeckEmpty'),
          },
        ],
      }
    );
  });

  if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
    stopOnlineTimer();
  }

  await submitLocalChoice(
    CHOICE_KIND.INVOKE_TARGET,
    selected && selected.card
      ? {
          zone: selected.zone,
          uid: selected.card.uid || null,
          id: selected.card.baseId || selected.card.id,
        }
      : 'cancel'
  );

  return selected || null;
}

/**
 * 「進化（evolve）」スキル発動時に、自分の手札および自分の場のカードから
 * TODO: 内部ID 'evolve' は将来 'awaken' 等へリネーム予定
 * 素材として捨てるカードを望む数（0枚〜任意枚数）選択する入力を待機する。
 *
 * @param {'blue' | 'red'} owner - 選択を行う陣営
 * @returns {Promise<{ handIndices: number[], boardLanes: number[] }>} 選択された手札インデックス配列と自陣レーン番号配列
 */
export async function waitPlayerEvolveSacrificeSelection(owner) {
  const hand = owner === 'blue' ? GameState.playerHand : GameState.enemyHand;
  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const occupiedLanes = [0, 1, 2].filter((idx) => board[idx] !== null);

  if (hand.length === 0 && occupiedLanes.length === 0) {
    return { handIndices: [], boardLanes: [] };
  }

  // 【オンライン対戦】相手（red）の選択完了をリモートから待機する場合
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        resolveRemoteChoiceWait({ totalCount: 0 });
      },
    });

    const rawChoice = await waitRemoteChoice(CHOICE_KIND.EVOLVE_SACRIFICE);
    stopOnlineTimer();

    if (!rawChoice || typeof rawChoice !== 'object') {
      return { handIndices: [], boardLanes: [] };
    }

    const handIndices = normalizeRemoteChoiceIndices(
      rawChoice.handIndices
    ).filter((idx) => idx >= 0 && idx < hand.length);
    const boardLanes = normalizeRemoteChoiceIndices(
      rawChoice.boardLanes
    ).filter((lane) => occupiedLanes.includes(lane));

    return { handIndices, boardLanes };
  }

  // 【プレイヤー操作】手札と自分の場のカードを同時にトグル選択できるモードを開始
  return new Promise((resolve) => {
    GameState.selectedCardIndex = null;
    GameState.selectedBoardLaneIndex = null;
    GameState.selectedBoardSide = null;
    GameState.isEvolveSelectMode = true;
    GameState.discardSelectedIndices = [];
    GameState.targetSelectedLanes = [];

    updateCardDetail(null);
    renderHand();
    if (updateBattleUIHook) updateBattleUIHook();

    let isCleanedUp = false;

    /**
     * 進化素材選択モードのUI状態・タイマー・グローバルハンドラを一括解除し、確定した選択内容を返す。
     * @returns {{ handIndices: number[], boardLanes: number[] }} 確定した選択結果
     */
    const cleanUp = () => {
      if (isCleanedUp) {
        return { handIndices: [], boardLanes: [] };
      }
      isCleanedUp = true;
      if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
        stopOnlineTimer();
      }
      const handIndices = [...GameState.discardSelectedIndices];
      const boardLanes = [...GameState.targetSelectedLanes];
      GameState.isEvolveSelectMode = false;
      GameState.discardSelectedIndices = [];
      GameState.targetSelectedLanes = [];
      window.handleEvolveHandClick = null;
      window.handleEvolveBoardClick = null;
      window.finishEvolveSelection = null;
      updateCardDetail(null);
      renderHand();
      if (updateBattleUIHook) updateBattleUIHook();
      return { handIndices, boardLanes };
    };

    if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
      startOnlineTimer({
        type: 'choice',
        owner: 'blue',
        onTimeout: () => {
          if (isCleanedUp) return;
          if (typeof window.finishEvolveSelection === 'function') {
            window.finishEvolveSelection();
          }
        },
      });
    }

    /**
     * 「進化」素材選択モード中に手札のカードがクリックされた際のトグル処理。
     * @param {number} idx - クリックされた手札インデックス
     * @returns {void}
     */
    window.handleEvolveHandClick = (idx) => {
      if (isCleanedUp) return;
      if (idx < 0 || idx >= hand.length) return;
      const existingPos = GameState.discardSelectedIndices.indexOf(idx);
      if (existingPos >= 0) {
        GameState.discardSelectedIndices.splice(existingPos, 1);
      } else {
        GameState.discardSelectedIndices.push(idx);
      }
      updateCardDetail(null);
      renderHand();
      if (updateBattleUIHook) updateBattleUIHook();
    };

    /**
     * 「進化」素材選択モード中に自陣レーンがクリックされた際のトグル処理。
     * @param {number} laneIndex - クリックされた自陣レーン番号 (0〜2)
     * @returns {void}
     */
    window.handleEvolveBoardClick = (laneIndex) => {
      if (isCleanedUp) return;
      if (!occupiedLanes.includes(laneIndex)) return;
      playSound(SOUNDS.seClick);
      const existingPos = GameState.targetSelectedLanes.indexOf(laneIndex);
      if (existingPos >= 0) {
        GameState.targetSelectedLanes.splice(existingPos, 1);
      } else {
        GameState.targetSelectedLanes.push(laneIndex);
      }
      updateCardDetail(null);
      if (updateBattleUIHook) updateBattleUIHook();
    };

    /**
     * 「進化」素材選択モードの「選択完了」ボタン押下時ハンドラ。
     * @returns {Promise<void>}
     */
    window.finishEvolveSelection = async () => {
      if (isCleanedUp) return;
      const selected = cleanUp();
      // Firebase RTDB は空配列を保存しないため、totalCount を同梱して確実にオブジェクトを同期する
      await submitLocalChoice(CHOICE_KIND.EVOLVE_SACRIFICE, {
        handIndices: selected.handIndices,
        boardLanes: selected.boardLanes,
        totalCount: selected.handIndices.length + selected.boardLanes.length,
      });
      resolve(selected);
    };
  });
}

/**
 * 「進化（evolve）」スキルで素材カードを捨てた後、素材条件に完全一致する
 * 特殊デッキ内の召喚候補から1枚を選択モーダルで待機する。
 *
 * @param {Array<object>} specialDeckCards - 特殊デッキ内の進化召喚候補カード配列
 * @param {'blue' | 'red'} owner - 選択を行う陣営
 * @returns {Promise<object | null>} 選択されたカードオブジェクト（キャンセル時は null）
 */
export async function waitPlayerEvolveCardSelection(specialDeckCards, owner) {
  const safeCards = Array.isArray(specialDeckCards) ? specialDeckCards : [];
  if (safeCards.length === 0) {
    return null;
  }

  // 【オンライン対戦】相手（red）の選択完了をリモートから待機する場合
  if (checkIsOnlineMode(GameState.gameMode) && owner === 'red') {
    startOnlineTimer({
      type: 'choice',
      owner: 'red',
      onFailsafeTimeout: () => {
        resolveRemoteChoiceWait('cancel');
      },
    });

    const rawChoice = await waitRemoteChoice(CHOICE_KIND.EVOLVE_TARGET);
    stopOnlineTimer();

    if (
      !rawChoice ||
      rawChoice === 'cancel' ||
      rawChoice === -1 ||
      typeof rawChoice !== 'object'
    ) {
      return null;
    }

    const matched =
      (rawChoice.uid && safeCards.find((c) => c.uid === rawChoice.uid)) ||
      safeCards.find(
        (c) => (c.baseId || c.id) === rawChoice.id || c.id === rawChoice.id
      ) ||
      null;

    return matched;
  }

  if (!window.showDiscardSelectionModalReact) {
    return null;
  }

  let isDone = false;
  let modalResolve = null;

  if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
    startOnlineTimer({
      type: 'choice',
      owner: 'blue',
      onTimeout: () => {
        if (isDone) return;
        isDone = true;
        if (window.closeDiscardSelectionModalReact) {
          window.closeDiscardSelectionModalReact();
        }
        if (modalResolve) modalResolve(null);
      },
    });
  }

  const selected = await new Promise((resolve) => {
    modalResolve = resolve;
    window.showDiscardSelectionModalReact(
      safeCards,
      999,
      (res) => {
        if (isDone) return;
        isDone = true;
        resolve(res || null);
      },
      {
        title: t('battle:prompts.evolveModalTitle'),
        desc: t('battle:prompts.evolveModalDesc'),
        emptyText: t('battle:prompts.evolveSpecialDeckEmpty'),
        canCancel: true,
      }
    );
  });

  if (checkIsOnlineTimerEnabled(GameState.gameMode)) {
    stopOnlineTimer();
  }

  await submitLocalChoice(
    CHOICE_KIND.EVOLVE_TARGET,
    selected
      ? {
          uid: selected.uid || null,
          id: selected.baseId || selected.id,
        }
      : 'cancel'
  );

  return selected || null;
}
