import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.js';
import { getCardName } from '../i18n/masterAccessors.js';
import {
  confirmOverwrittenLane,
  dispatchBattleAction,
  endPlayerTurn,
  returnToTitle,
} from '../game/battle/index.js';
import {
  setSummonAnimationHook,
  setUpdateBattleUIHook,
  setUpdateCardDetailHook,
  showEnemySkillConfirm,
  showSkillConfirm,
} from '../services/uiBattle.js';
import MissionResultOverlay from '../components/battle/MissionResultOverlay.jsx';
import MissionListModal from '../components/battle/MissionListModal.jsx';
import {
  CHALLENGE_MISSIONS,
  MISSION_MAX_SCORE,
} from '../utils/constants/missions.js';
import { evaluateMission } from '../game/missionLogic.js';
import { showConfirmModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import {
  getStageBackgroundStyle,
  resolveBattleStageId,
} from '../utils/constants/stages.js';
import {
  checkShowMissionButton,
  getCardImgUrl,
  hasSkill,
  isTransitioning,
  playSound,
} from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';
import { DECK_SIZE } from '../utils/constants/config.js';

import Board from '../components/battle/Board.jsx';
import EnemyArea from '../components/battle/EnemyArea.jsx';
import Hand from '../components/battle/Hand.jsx';
import PlayerArea from '../components/battle/PlayerArea.jsx';
import TurnOrderOverlay from '../components/battle/TurnOrderOverlay.jsx';
import DisconnectWaitOverlay from '../components/battle/DisconnectWaitOverlay.jsx';
import {
  advanceTutorialMessage,
  filterEndTurn,
  filterFinishEnemyTargetSelection,
  filterFinishHandSelection,
  filterHandCardClick,
  filterLaneClick,
  filterLeaderSkill,
  isTutorialMode,
  notifyTutorialHandLongPress,
  notifyTutorialLongPress,
  setTutorialMessageCallback,
  notifyCardPlaced,
} from '../game/tutorialEngine.js';
import { openCardPreview } from '../services/uiGallery.js';
import { BATTLE_PHASE } from '../game/battle/phases/phaseTypes.js';
import { checkIsOpponentThinking } from '../game/battle/thinkingState.js';

/**
 * バトル画面全体の表示・入力制御を行うメインページコンポーネント。
 * 盤面・手札・リーダースキル・各種カード/レーン選択モードのUIおよびイベント連携を管理する。
 *
 * @returns {JSX.Element} バトル画面要素
 */
export default function BattleScreen() {
  const { t } = useI18n();
  const [_renderVersion, setRenderVersion] = useState(0);
  const [cardDetailHtml, setCardDetailHtml] = useState('');
  const [cardDetailColor, setCardDetailColor] = useState('#94a3b8');
  const [showMissions, setShowMissions] = useState(false);
  // バトルボーナスは対象のモード（ストーリー・フリー対戦・高難易度イベント）でのみ機能する
  const showMissionButton = checkShowMissionButton();
  // バトル中に判定可能な（timing: 'instant'の）ボーナスの現在スコアを集計
  const missionScore = showMissionButton
    ? CHALLENGE_MISSIONS.reduce((sum, m) => {
        if (m.timing !== 'instant') return sum;
        return evaluateMission(m.id, GameState) ? sum + (m.points || 1) : sum;
      }, 0)
    : 0;
  const missionGaugePercent = Math.min(
    (missionScore / MISSION_MAX_SCORE) * 100,
    100
  );
  const isInitializing = GameState.isInitializing;
  const [startTurnOrderAnim, setStartTurnOrderAnim] = useState({
    active: false,
    firstPlayer: 'blue',
  });
  const [summonAnim, setSummonAnim] = useState({
    active: false,
    card: null,
    owner: 'blue',
  });
  const summonTimeoutRef = useRef(null);
  const summonResolveRef = useRef(null);

  // チュートリアルメッセージ表示用
  const [tutorialMessage, setTutorialMessage] = useState(null);

  // 強制再描画フックの登録
  useEffect(() => {
    setUpdateBattleUIHook(() => setRenderVersion((v) => v + 1));

    setUpdateCardDetailHook((html, color) => {
      setCardDetailHtml(html);
      setCardDetailColor(color);
    });

    setSummonAnimationHook((card, owner) => {
      // 前回のタイマーをクリア
      if (summonTimeoutRef.current) {
        clearTimeout(summonTimeoutRef.current);
        summonTimeoutRef.current = null;
      }
      // 前回のPromiseをresolve
      if (summonResolveRef.current) {
        summonResolveRef.current();
        summonResolveRef.current = null;
      }

      if (!card) return Promise.resolve();

      const fullImgUrl = getCardImgUrl(card, false);

      return new Promise((resolve) => {
        /**
         * 画像ロード完了後にアニメーション要素をDOMにマウントする
         * CutinOverlayと完全に同じ方式：ロード完了してからマウント＝アニメーション開始
         */
        const startAnimation = () => {
          summonResolveRef.current = resolve;
          setSummonAnim({ active: true, card, owner });
          summonTimeoutRef.current = setTimeout(() => {
            setSummonAnim({ active: false, card: null, owner: 'blue' });
            if (summonResolveRef.current) {
              const res = summonResolveRef.current;
              summonResolveRef.current = null;
              res();
            }
          }, 1100); // 1.1秒間アニメーションを表示
        };

        if (!fullImgUrl) {
          startAnimation();
          return;
        }

        // JavaScript側でnew Image()を使って画像のロード完了を待つ
        // （React DOMの<img>のonLoadではなく、マウント前にJS側で完了を確認する）
        const preImg = new Image();
        let settled = false;

        preImg.onload = () => {
          if (settled) return;
          settled = true;
          startAnimation();
        };

        preImg.onerror = () => {
          if (settled) return;
          settled = true;
          startAnimation();
        };

        preImg.src = fullImgUrl;

        // 既にブラウザキャッシュで同期的にロード完了している場合
        if (preImg.complete && !settled) {
          settled = true;
          startAnimation();
          return;
        }

        // タイムアウト保険（500ms待ってもonloadが来ない場合は強制進行）
        setTimeout(() => {
          if (!settled) {
            settled = true;
            startAnimation();
          }
        }, 500);
      });
    });

    // チュートリアルメッセージコールバック登録
    setTutorialMessageCallback((msg) => setTutorialMessage(msg));

    return () => {
      setUpdateBattleUIHook(null);
      setUpdateCardDetailHook(null);
      setSummonAnimationHook(null);
      setTutorialMessageCallback(null);
      if (summonTimeoutRef.current) {
        clearTimeout(summonTimeoutRef.current);
        summonTimeoutRef.current = null;
      }
      if (summonResolveRef.current) {
        summonResolveRef.current();
        summonResolveRef.current = null;
      }
      if (GameState.longPressTimer) {
        clearTimeout(GameState.longPressTimer);
        GameState.longPressTimer = null;
      }
    };
  }, []);

  // バトル進行側(battle.js)からのターン開始シグナルを受け取る
  useEffect(() => {
    window.startTurnOrderReact = (firstPlayer) => {
      setStartTurnOrderAnim({ active: true, firstPlayer });
    };

    // プリセット使用時（TurnOrderOverlayをスキップする場合）の初期化完了通知
    window.onBattlePresetReady = () => {
      GameState.isInitializing = false;
      setRenderVersion((v) => v + 1);
    };

    // マウント時にすでにバトルフェーズが進行している場合のフェイルセーフ
    if (GameState.battlePhase && GameState.battlePhase !== BATTLE_PHASE.INIT) {
      GameState.isInitializing = false;
      setRenderVersion((v) => v + 1);
    }

    // マウント完了と演出関数の準備が整ったことをバトル進行側に通知
    if (typeof window.onBattleScreenReady === 'function') {
      window.onBattleScreenReady();
    }

    return () => {
      window.startTurnOrderReact = null;
      window.onBattlePresetReady = null;
    };
  }, []);

  const handleTurnOrderComplete = React.useCallback(() => {
    setStartTurnOrderAnim({ active: false, firstPlayer: 'blue' });
    if (window.finishTurnOrder) {
      window.finishTurnOrder();
    }
    setRenderVersion((v) => v + 1);
  }, []);

  /**
   * 盤面セルまたは盤面上のカードがクリックされた際のイベントハンドラ。
   * 配置・ターゲット選択・「招来」破棄選択モード時は専用ハンドラへ委譲し、
   * 通常時は手札からの召喚判定（配置制約・降臨制限を含む）またはカード詳細表示を行う。
   *
   * @param {number} lane - クリックされたレーンインデックス (0〜2)
   * @param {string} side - クリックされた陣営 ('player' | 'enemy')
   * @param {object|null} card - そのレーンに存在するカードオブジェクト（空きレーン時は null）
   * @returns {Promise<void>}
   */
  const handleCellClick = async (lane, side, card) => {
    if (
      isInitializing ||
      typeof GameState.isProcessing === 'undefined' ||
      typeof isTransitioning === 'undefined'
    )
      return;

    // チュートリアル: レーンクリックのフィルタリング
    if (
      isTutorialMode() &&
      GameState.selectedCardIndex !== null &&
      side === 'player'
    ) {
      if (filterLaneClick(lane, side)) return;
    }
    if (GameState.isPlacementMode) {
      if (side === 'player' && window.handlePlacementLaneClick)
        window.handlePlacementLaneClick(lane);
      return;
    }
    if (GameState.isEnemyTargetMode) {
      if (side === 'enemy' && window.handleEnemyLaneClick)
        window.handleEnemyLaneClick(lane);
      return;
    }
    if (GameState.isAlliedTargetMode) {
      if (side === 'player' && window.handleAlliedLaneClick)
        window.handleAlliedLaneClick(lane);
      return;
    }
    if (GameState.isInvokeSelectMode) {
      if (side === 'player' && window.handleInvokeBoardClick)
        window.handleInvokeBoardClick(lane);
      return;
    }
    if (GameState.isEvolveSelectMode) {
      if (side === 'player' && window.handleEvolveBoardClick)
        window.handleEvolveBoardClick(lane);
      return;
    }
    if (
      GameState.isProcessing ||
      (typeof isTransitioning === 'function' && isTransitioning())
    )
      return;

    // 相手ターン中または戦闘中（攻撃アニメーション等）は操作不可
    if (
      GameState.currentTurn !== 'player' ||
      GameState.battlePhase === BATTLE_PHASE.COMBAT
    )
      return;

    // カード配置処理
    if (GameState.selectedCardIndex !== null && side === 'player') {
      const newCard = GameState.playerHand[GameState.selectedCardIndex];

      // 「降臨（advent）」制限チェック：通常の手札プレイでは召喚不可
      if (hasSkill && hasSkill(newCard, 'advent')) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.advent', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      if (
        GameState.turnCount === 1 &&
        GameState.firstPlayer === 'blue' &&
        lane !== 1
      ) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.turn1Center'),
          () => {},
          null,
          true
        );
        return;
      }

      if (hasSkill && hasSkill(newCard, 'legendary') && lane !== 1) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.legendary', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      if (hasSkill && hasSkill(newCard, 'left_wing') && lane !== 0) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.leftWing', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      if (hasSkill && hasSkill(newCard, 'right_wing') && lane !== 2) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.rightWing', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      if (
        hasSkill &&
        hasSkill(newCard, 'takeover') &&
        GameState.playerBoard[lane] === null
      ) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.takeover', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      if (
        hasSkill &&
        hasSkill(newCard, 'challenge') &&
        GameState.enemyBoard[lane] === null
      ) {
        playSound(SOUNDS.seDamage);
        showConfirmModal(
          t('battle:constraints.challenge', { cardName: getCardName(newCard) }),
          () => {},
          null,
          true
        );
        return;
      }

      // 頂点（apex）制約チェック：自分の場の同レーンに伝説カードがいることが必要
      if (hasSkill && hasSkill(newCard, 'apex')) {
        if (
          !GameState.playerBoard[lane] ||
          !hasSkill(GameState.playerBoard[lane], 'legendary')
        ) {
          playSound(SOUNDS.seDamage);
          showConfirmModal(
            t('battle:constraints.apex', { cardName: getCardName(newCard) }),
            () => {},
            null,
            true
          );
          return;
        }
      }

      // 既存カードがあるレーンへの召喚時の確認モーダル（起動・合体・装備・破棄を共通関数で一元管理）
      // ※ 手札プレイの確認は playCard アクション送信前に自端末だけで完結し、相手端末は確認を待たないため、
      //    オンライン同期（syncRemote）は無効にする（送信すると相手側で不要な選択データとして残るため）
      if (GameState.playerBoard[lane] !== null) {
        const confirmed = await confirmOverwrittenLane(
          'blue',
          newCard,
          lane,
          false
        );
        if (!confirmed) return;
      }

      // 旧UIのもっさり感を消すため、クリック時点で即座に選択状態（ハイライト）を解除
      const targetHandIndex = GameState.selectedCardIndex;
      GameState.selectedCardIndex = null;
      if (window.updateCardDetail) window.updateCardDetail(null);

      if (isTutorialMode()) {
        notifyCardPlaced(newCard.id, newCard.baseId, lane);
      }

      dispatchBattleAction({
        type: 'playCard',
        owner: 'blue',
        handIndex: targetHandIndex,
        lane,
      });
      setRenderVersion((v) => v + 1);
      return;
    }

    // カード選択 / 確認処理
    if (
      GameState.selectedCardIndex !== null ||
      (GameState.isProcessing && !GameState.isDiscardingMode)
    )
      return;
    playSound(SOUNDS.seClick);
    if (
      GameState.selectedBoardLaneIndex === lane &&
      GameState.selectedBoardSide === side
    ) {
      GameState.selectedBoardLaneIndex = null;
      GameState.selectedBoardSide = null;
      if (window.updateCardDetail) window.updateCardDetail(null);
    } else {
      GameState.selectedBoardLaneIndex = lane;
      GameState.selectedBoardSide = side;
      GameState.selectedCardIndex = null;
      if (window.updateCardDetail) window.updateCardDetail(card);
    }
    setRenderVersion((v) => v + 1);
  };

  /**
   * 手札のカードクリック時のハンドラ
   * 通常時はカード選択・レーンハイライトを行い、手札破棄モード（isDiscardingMode）および
   * 「招来」破棄選択モード（isInvokeSelectMode）時は対象カードの選択・解除を管理します。
   * 1枚指定（discardMaxCount === 1）時は別のカードをクリックした際に即座に選択対象を差し替えます。
   * @param {number} idx - クリックされた手札カードのインデックス
   * @returns {void}
   */
  const handleHandCardClick = (idx) => {
    // 【重要システム処理】手札破棄モード（isDiscardingMode）または「招来」「進化（evolve）」選択モード中は、
    // システムが明示的にプレイヤーへ手札選択を要求しているため、
    // ターン制限（敵ターン中である等）や処理中フラグ（isProcessing）などのすべての制限を完全にバイパスしてクリックを許可する。
    if (
      !GameState.isDiscardingMode &&
      !GameState.isInvokeSelectMode &&
      !GameState.isEvolveSelectMode
    ) {
      if (GameState.isProcessing) return;
      if (
        GameState.battlePhase !== BATTLE_PHASE.MULLIGAN &&
        (GameState.currentTurn !== 'player' ||
          GameState.battlePhase === BATTLE_PHASE.COMBAT)
      ) {
        return;
      }
    }

    // チュートリアル: 手札クリックのフィルタリング
    if (isTutorialMode() && filterHandCardClick(idx)) return;

    playSound(SOUNDS.seClick);

    if (GameState.isInvokeSelectMode) {
      if (window.handleInvokeHandClick) window.handleInvokeHandClick(idx);
      setRenderVersion((v) => v + 1);
      return;
    }

    if (GameState.isEvolveSelectMode) {
      if (window.handleEvolveHandClick) window.handleEvolveHandClick(idx);
      setRenderVersion((v) => v + 1);
      return;
    }

    if (GameState.isDiscardingMode) {
      if (GameState.discardSelectedIndices.includes(idx)) {
        // 既に選択されているカードを再クリックした場合は選択解除
        const arrIdx = GameState.discardSelectedIndices.indexOf(idx);
        GameState.discardSelectedIndices.splice(arrIdx, 1);
      } else {
        // 【1枚指定の切り替え対応】1枚指定（discardMaxCount === 1）時は、
        // 既に別のカードが選択されていても自動的に新しいカードへと選択を差し替える。
        if (GameState.discardMaxCount === 1) {
          GameState.discardSelectedIndices = [idx];
        } else if (
          GameState.discardSelectedIndices.length < GameState.discardMaxCount
        ) {
          // 複数枚指定時は上限枚数まで選択を追加
          GameState.discardSelectedIndices.push(idx);
        }
      }
      setRenderVersion((v) => v + 1);
      return;
    }

    if (GameState.selectedCardIndex === idx) {
      GameState.selectedCardIndex = null;
      if (window.updateCardDetail) window.updateCardDetail(null);
    } else {
      GameState.selectedCardIndex = idx;
      GameState.selectedBoardLaneIndex = null;
      GameState.selectedBoardSide = null;
      if (window.updateCardDetail)
        window.updateCardDetail(GameState.playerHand[idx]);
    }
    setRenderVersion((v) => v + 1);
    if (window.highlightLanes) window.highlightLanes();
  };

  const handleCardLongPress = (card, side, lane) => {
    openCardPreview(card, { isBoard: true, side, lane });
    // チュートリアル: 場のカード長押し通知
    if (isTutorialMode() && side !== undefined && lane !== undefined) {
      notifyTutorialLongPress(side, lane);
    }
  };

  // チュートリアル: 手札のカード長押し
  const handleHandCardLongPress = (card) => {
    openCardPreview(card, { isBoard: false });
    if (isTutorialMode() && card) {
      notifyTutorialHandLongPress(card.id, card.baseId);
    }
  };

  const stageId = resolveBattleStageId(GameState);
  const battleStyle = {
    backgroundColor: '#0f172a',
    ...getStageBackgroundStyle(stageId),
  };

  return (
    <div id="screen-battle" className="screen active" style={battleStyle}>
      {showMissionButton && (
        <div
          className="mission-gauge-ring btn-battle-mission-ring"
          style={{
            background: `conic-gradient(#22c55e ${missionGaugePercent}%, #000 ${missionGaugePercent}%)`,
          }}
        >
          <button
            className="btn-circle btn-battle-missions"
            aria-label={t('battle:hud.checkBattleBonusAria')}
            onClick={(e) => {
              e.stopPropagation();
              playSound(SOUNDS.seClick);
              setShowMissions(true);
            }}
          >
            📋
          </button>
        </div>
      )}
      <button
        className={`btn-circle btn-battle-retire ${GameState.lastBattleResult ? 'disabled' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          if (!GameState.lastBattleResult) {
            playSound(SOUNDS.seClick);
            returnToTitle();
          }
        }}
        disabled={!!GameState.lastBattleResult}
      >
        🏳
      </button>

      <EnemyArea
        enemyConfig={GameState.enemyConfig}
        enemyHP={GameState.enemyHP}
        enemyMaxHP={GameState.enemyMaxHP === 0 ? 1 : GameState.enemyMaxHP}
        deckCount={GameState.enemyDeck.length}
        maxDeckCount={GameState.initialEnemyDeckCount || DECK_SIZE}
        dropCount={GameState.enemyDiscard.length}
        specialDeckCount={GameState.enemySpecialDeck?.length || 0}
      />

      <div className="turn-area">
        {(() => {
          // CPU戦・オンライン戦の双方で相手思考中（メイン待機＋選択・割り込み待ち）を統一判定する
          const isOpponentThinking = checkIsOpponentThinking(GameState);
          const turnStatusColor =
            GameState.battlePhase === BATTLE_PHASE.MULLIGAN
              ? '#fff'
              : GameState.lastBattleResult === 'win'
                ? '#facc15'
                : GameState.lastBattleResult === 'lose'
                  ? '#fff'
                  : isOpponentThinking
                    ? 'var(--color-red)'
                    : GameState.currentTurn === 'player'
                      ? 'var(--color-blue)'
                      : GameState.currentTurn === 'enemy'
                        ? 'var(--color-red)'
                        : '#facc15';
          const turnStatusText =
            GameState.battlePhase === BATTLE_PHASE.MULLIGAN &&
            GameState.placementMessage
              ? GameState.placementMessage
              : GameState.battlePhase === BATTLE_PHASE.MULLIGAN
                ? 'MULLIGAN'
                : GameState.lastBattleResult === 'win'
                  ? 'YOU WIN!'
                  : GameState.lastBattleResult === 'lose'
                    ? 'YOU LOSE...'
                    : GameState.lastBattleResult === 'draw'
                      ? 'DRAW'
                      : isOpponentThinking
                        ? t('battle:hud.thinking')
                        : GameState.currentTurn === 'player'
                          ? 'YOUR TURN'
                          : GameState.currentTurn === 'enemy'
                            ? 'ENEMY TURN'
                            : '';
          return (
            <div
              id="turn-status"
              style={{
                color: turnStatusColor,
                fontSize: '16px',
              }}
            >
              {turnStatusText}
            </div>
          );
        })()}
        {GameState.enemyConfig?.leaderSkill && (
          <button
            className="action-btn enemy-skill-btn"
            onClick={(e) => {
              e.stopPropagation();
              playSound(SOUNDS.seClick);
              showEnemySkillConfirm();
            }}
          >
            {t('battle:hud.enemySkill')}
          </button>
        )}
      </div>

      <Board
        playerBoard={GameState.playerBoard}
        enemyBoard={GameState.enemyBoard}
        selectedBoardLaneIndex={GameState.selectedBoardLaneIndex}
        selectedBoardSide={GameState.selectedBoardSide}
        onCellClick={handleCellClick}
        onCardLongPress={(card, lane) =>
          handleCardLongPress(card, lane >= 3 ? 'enemy' : 'player', lane % 3)
        }
        tutorialMode={isTutorialMode()}
      />

      <PlayerArea
        playerConfig={GameState.playerConfig}
        playerHP={GameState.playerHP}
        playerMaxHP={GameState.playerMaxHP === 0 ? 1 : GameState.playerMaxHP}
        deckCount={GameState.playerDeck.length}
        maxDeckCount={GameState.initialPlayerDeckCount || DECK_SIZE}
        dropCount={GameState.playerDiscard.length}
        specialDeckCount={GameState.playerSpecialDeck?.length || 0}
        spCount={GameState.playerSP}
        maxSpCount={
          GameState.playerConfig?.leaderSkill
            ? GameState.playerConfig.leaderSkill.cost
            : 0
        }
        onLeaderSkillClick={() => {
          playSound(SOUNDS.seClick);
          if (isTutorialMode() && filterLeaderSkill()) return;
          showSkillConfirm();
        }}
      />

      <div className="card-detail-wrapper">
        <div
          id="card-detail-view"
          className="card-detail-box"
          style={{ color: cardDetailColor }}
          dangerouslySetInnerHTML={{
            __html:
              cardDetailHtml ||
              (GameState.isDiscardingMode
                ? `<div class="skill-info" style="color:#facc15; font-weight:bold;">${
                    GameState.battlePhase === BATTLE_PHASE.MULLIGAN
                      ? t(
                          GameState.isDiscardingExact
                            ? 'ui:battleGuide.mulliganExact'
                            : 'ui:battleGuide.mulliganUpTo',
                          {
                            turnOrder:
                              GameState.firstPlayer === 'blue'
                                ? t('common:terms.firstTurn')
                                : t('common:terms.secondTurn'),
                            count: GameState.discardMaxCount,
                          }
                        )
                      : t(
                          GameState.isDiscardingExact
                            ? 'ui:battleGuide.discardExact'
                            : 'ui:battleGuide.discardUpTo',
                          { count: GameState.discardMaxCount }
                        )
                  }</div>`
                : GameState.isInvokeSelectMode
                  ? `<div class="skill-info" style="color:#facc15; font-weight:bold;">${t('ui:battleGuide.invokeSelect', { power: 0 })}</div>`
                  : GameState.isEvolveSelectMode
                    ? `<div class="skill-info" style="color:#facc15; font-weight:bold;">${t('ui:battleGuide.evolveSelect', { count: 0 })}</div>`
                    : ''),
          }}
        ></div>
      </div>

      {/* 初期化中（ターン順アニメーション中）はコントロール領域全体を無効化 */}
      <div
        className="controls"
        style={{ pointerEvents: isInitializing ? 'none' : 'auto' }}
      >
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            id="btn-leader-skill"
            className={`action-btn leader-skill-btn ${GameState.playerConfig?.leaderSkill && GameState.playerSP >= GameState.playerConfig.leaderSkill.cost && !GameState.isPlacementMode && !GameState.isDiscardingMode && !GameState.isEnemyTargetMode && !GameState.isAlliedTargetMode && !GameState.isInvokeSelectMode && !GameState.isEvolveSelectMode ? 'ready glow active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              playSound(SOUNDS.seClick);
              if (isTutorialMode() && filterLeaderSkill()) return;
              showSkillConfirm();
            }}
          >
            {t('common:terms.leaderSkill')}
          </button>
          {GameState.isPlacementMode ? (
            (() => {
              const isPlacementConfirmDisabled =
                !GameState.isPlacementCancelable &&
                (GameState.placementSelectedLanes?.length || 0) <
                  (GameState.placementCount || 0);
              return (
                <button
                  id="btn-end-turn"
                  className="action-btn"
                  disabled={isPlacementConfirmDisabled}
                  style={{
                    background: isPlacementConfirmDisabled
                      ? '#475569'
                      : '#ef4444',
                    color: isPlacementConfirmDisabled ? '#94a3b8' : '#fff',
                    borderColor: isPlacementConfirmDisabled
                      ? '#334155'
                      : '#dc2626',
                    pointerEvents: isPlacementConfirmDisabled ? 'none' : 'auto',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isPlacementConfirmDisabled) return;
                    playSound(SOUNDS.seClick);
                    if (window.finishPlacement) window.finishPlacement();
                  }}
                >
                  {GameState.placementButtonText ||
                    t('battle:hud.confirmPlace')}
                </button>
              );
            })()
          ) : GameState.isInvokeSelectMode ? (
            <button
              id="btn-end-turn"
              className="action-btn"
              style={{ background: '#ef4444', borderColor: '#dc2626' }}
              onClick={(e) => {
                e.stopPropagation();
                playSound(SOUNDS.seClick);
                if (window.finishInvokeSelection)
                  window.finishInvokeSelection();
              }}
            >
              {t('battle:hud.confirmSelection')}
            </button>
          ) : GameState.isEvolveSelectMode ? (
            <button
              id="btn-end-turn"
              className="action-btn"
              style={{ background: '#ef4444', borderColor: '#dc2626' }}
              onClick={(e) => {
                e.stopPropagation();
                playSound(SOUNDS.seClick);
                if (window.finishEvolveSelection)
                  window.finishEvolveSelection();
              }}
            >
              {t('battle:hud.confirmSelection')}
            </button>
          ) : GameState.isDiscardingMode ? (
            (() => {
              const isDiscardConfirmDisabled =
                GameState.isDiscardingExact &&
                GameState.discardSelectedIndices.length !==
                  Math.min(
                    GameState.playerHand.length,
                    GameState.discardMaxCount
                  );
              return (
                <button
                  id="btn-end-turn"
                  className="action-btn"
                  disabled={isDiscardConfirmDisabled}
                  style={{
                    background: isDiscardConfirmDisabled
                      ? '#475569'
                      : '#ef4444',
                    color: isDiscardConfirmDisabled ? '#94a3b8' : '#fff',
                    borderColor: isDiscardConfirmDisabled
                      ? '#334155'
                      : '#dc2626',
                    pointerEvents: isDiscardConfirmDisabled ? 'none' : 'auto',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isDiscardConfirmDisabled) return;
                    playSound(SOUNDS.seClick);
                    if (isTutorialMode() && filterFinishHandSelection()) return;
                    if (window.finishHandSelection)
                      window.finishHandSelection();
                  }}
                >
                  {t('battle:hud.confirmSelection')}
                </button>
              );
            })()
          ) : GameState.isEnemyTargetMode ? (
            (() => {
              const isEnemyConfirmDisabled =
                !GameState.isTargetCancelable &&
                (GameState.targetSelectedLanes?.length || 0) <
                  (GameState.targetMaxCount || 0);
              return (
                <button
                  id="btn-end-turn"
                  className="action-btn"
                  disabled={isEnemyConfirmDisabled}
                  style={{
                    background: isEnemyConfirmDisabled ? '#475569' : '#ef4444',
                    color: isEnemyConfirmDisabled ? '#94a3b8' : '#fff',
                    borderColor: isEnemyConfirmDisabled ? '#334155' : '#dc2626',
                    pointerEvents: isEnemyConfirmDisabled ? 'none' : 'auto',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isEnemyConfirmDisabled) return;
                    playSound(SOUNDS.seClick);
                    if (isTutorialMode() && filterFinishEnemyTargetSelection())
                      return;
                    if (window.finishEnemyTargetSelection)
                      window.finishEnemyTargetSelection();
                  }}
                >
                  {t('battle:hud.confirmSelection')}
                </button>
              );
            })()
          ) : GameState.isAlliedTargetMode ? (
            (() => {
              const isAlliedConfirmDisabled =
                !GameState.isTargetCancelable &&
                (GameState.targetSelectedLanes?.length || 0) <
                  (GameState.targetMaxCount || 0);
              return (
                <button
                  id="btn-end-turn"
                  className="action-btn"
                  disabled={isAlliedConfirmDisabled}
                  style={{
                    background: isAlliedConfirmDisabled ? '#475569' : '#ef4444',
                    color: isAlliedConfirmDisabled ? '#94a3b8' : '#fff',
                    borderColor: isAlliedConfirmDisabled
                      ? '#334155'
                      : '#dc2626',
                    pointerEvents: isAlliedConfirmDisabled ? 'none' : 'auto',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isAlliedConfirmDisabled) return;
                    playSound(SOUNDS.seClick);
                    if (window.finishAlliedSelection)
                      window.finishAlliedSelection();
                  }}
                >
                  {t('battle:hud.confirmSelection')}
                </button>
              );
            })()
          ) : (
            <button
              id="btn-end-turn"
              className="action-btn"
              onClick={(e) => {
                e.stopPropagation();
                playSound(SOUNDS.seClick);
                if (isTutorialMode() && filterEndTurn()) return;
                endPlayerTurn();
              }}
            >
              {t('battle:hud.endTurn')}
            </button>
          )}
        </div>
      </div>

      <Hand
        playerHand={GameState.playerHand}
        selectedCardIndex={GameState.selectedCardIndex}
        isDiscardingMode={
          GameState.isDiscardingMode ||
          GameState.isInvokeSelectMode ||
          GameState.isEvolveSelectMode
        }
        discardSelectedIndices={GameState.discardSelectedIndices}
        onCardClick={handleHandCardClick}
        onCardLongPress={handleHandCardLongPress}
      />

      <TurnOrderOverlay
        startAnim={startTurnOrderAnim.active}
        firstPlayer={startTurnOrderAnim.firstPlayer}
        onComplete={handleTurnOrderComplete}
      />

      {/* 召喚アニメーション用DOM：画像ロード完了後にマウントされるため、マウント＝アニメーション開始 */}
      {summonAnim.active && summonAnim.card && (
        <div className="summon-anim-overlay">
          <div
            className={`summon-anim-card card ${summonAnim.card.owner || summonAnim.owner} rarity-${summonAnim.card.rarity || 1} ${summonAnim.owner === 'blue' ? 'from-bottom' : 'from-top'}`}
          >
            <img
              className="card-bg"
              src={getCardImgUrl(summonAnim.card)}
              alt={getCardName(summonAnim.card) || ''}
              loading="eager"
              decoding="sync"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                position: 'absolute',
                top: 0,
                left: 0,
                pointerEvents: 'none',
                filter: summonAnim.card.filter || 'none',
              }}
            />
            <div
              className="card-power"
              style={{ fontSize: '3.5rem', right: '10px', bottom: '5px' }}
            >
              {summonAnim.card.currentPower !== undefined
                ? summonAnim.card.currentPower
                : summonAnim.card.power}
            </div>
          </div>
        </div>
      )}

      {/* チュートリアルメッセージUI */}
      {tutorialMessage && (
        <div
          className="tutorial-overlay"
          onClick={() => advanceTutorialMessage()}
        >
          <div className="tutorial-message-box">
            <div className="tutorial-icon-wrapper">
              <img
                src="assets/icons/icon_light.webp"
                alt=""
                className="tutorial-icon"
              />
            </div>
            <div className="tutorial-text">
              {tutorialMessage.split('\n').map((line, i) => (
                <React.Fragment key={i}>
                  {line}
                  {i < tutorialMessage.split('\n').length - 1 && <br />}
                </React.Fragment>
              ))}
            </div>
            <div className="tutorial-tap-hint">
              {t('battle:hud.tutorialTapNext')}
            </div>
          </div>
        </div>
      )}

      <MissionResultOverlay />
      {showMissions && (
        <MissionListModal onClose={() => setShowMissions(false)} />
      )}

      {/* オンライン対戦切断待機オーバーレイ */}
      <DisconnectWaitOverlay />
    </div>
  );
}
