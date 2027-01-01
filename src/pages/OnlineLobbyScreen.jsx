import { useEffect, useRef, useState } from 'react';
import { prepareBattle } from '../game/battle/index.js';
import { t as i18nT, useI18n } from '../i18n/index.js';
import { formatPlayerDisplayName } from '../i18n/masterAccessors.js';
import {
  cachedRoomData,
  getCurrentRoomCode,
  getCurrentRoomId,
  getIsHost,
  getServerNow,
  listenToRoom,
  multiplayerCallbacks,
  safeLeaveRoom,
  sendChatMessage,
  setRoomStatusToBattle,
  updatePlayerReady,
  startSessionHeartbeat,
  stopSessionHeartbeat,
  ROOMS_REF,
} from '../services/multiplayer.js';
import {
  navigateToDeckList,
  showOnlineRoomMatch,
} from '../services/uiMainCore.js';
import { showAlertModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import {
  CHARACTERS,
  getSkinImage,
  getPlayerIconPath,
  getIconFramePath,
} from '../utils/constants/characters.js';
import { normalizeDeckCardTemplates } from '../utils/deckUtils.js';
import { playSound, stopAllBGM } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';
import {
  getScreenBackgroundStyle,
  PROFILE_NAME_KEY,
  ONLINE_BATTLE_START_DELAY_MS,
} from '../utils/constants/config.js';

export default function OnlineLobbyScreen() {
  const { t } = useI18n();
  const [roomData, setRoomData] = useState(cachedRoomData || null);
  const [battleStartError, setBattleStartError] = useState(false);
  const [localReadyConfig, setLocalReadyConfig] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef(null);
  const battleStartTimeoutRef = useRef(null);
  const latestRoomDataRef = useRef(null);
  const isMountedRef = useRef(true);

  // Initial config extraction
  useEffect(() => {
    isMountedRef.current = true;
    window.reloadOnlineLobbyConfig = () => {
      const storedName = formatPlayerDisplayName(
        localStorage.getItem(PROFILE_NAME_KEY)
      );

      let selIndex = GameState.currentDeckIndex || 0;
      const decksSrc = localStorage.getItem('mini_card_battle_decks');
      let decks = [];
      if (decksSrc) {
        try {
          decks = JSON.parse(decksSrc);
        } catch (e) {
          console.warn('デッキデータのパースに失敗しました:', e);
        }
      }

      let selStage = 'plain';
      const settingsJson = localStorage.getItem(
        'mini_card_battle_online_last_settings'
      );
      if (settingsJson) {
        try {
          const parsed = JSON.parse(settingsJson);
          if (parsed.stage) selStage = parsed.stage;

          if (parsed.deckId && decks.length > 0) {
            const foundIndex = decks.findIndex((d) => d.id === parsed.deckId);
            if (foundIndex !== -1) {
              selIndex = foundIndex;
              GameState.currentDeckIndex = selIndex;
            }
          }
        } catch (e) {
          console.warn('オンライン設定のパースに失敗しました:', e);
        }
      }

      const activeDeck = decks[selIndex] || decks[0] || null;

      if (activeDeck) {
        const selLeaderId = activeDeck.leaderId || 'android';
        const chara = CHARACTERS[selLeaderId] || CHARACTERS.android;

        const deckCards = normalizeDeckCardTemplates(activeDeck.cards || [], {
          isSelfDeck: true,
          activeDeck,
        });
        const specialDeckCards = normalizeDeckCardTemplates(
          activeDeck.specialCards || [],
          {
            isSelfDeck: true,
            activeDeck,
          }
        );

        const selSkin = activeDeck.playerSkins
          ? activeDeck.playerSkins[selLeaderId]
          : null;

        setLocalReadyConfig({
          name: storedName,
          leaderConfig: chara,
          deck: deckCards,
          specialDeck: specialDeckCards,
          playmat: activeDeck.playmatId || null,
          skin: selSkin || null,
          stage: selStage,
          icon: GameState.userProfile?.icon || 'player',
        });
      } else {
        setLocalReadyConfig({
          name: storedName,
          leaderConfig: CHARACTERS.android,
          deck: [],
          specialDeck: [],
          playmat: null,
          skin: null,
          stage: selStage,
          icon: GameState.userProfile?.icon || 'player',
        });
      }
    };

    window.reloadOnlineLobbyConfig();

    /**
     * 対戦を開始し、ゲーム状態のセットアップと画面遷移を行う共通ヘルパー関数
     * @param {Object} data - 最新のルームデータ
     */
    const executeStartBattle = (data) => {
      stopSessionHeartbeat();
      if (
        !data ||
        !data.host?.leaderConfig?.leaderConfig ||
        !data.client?.leaderConfig?.leaderConfig
      ) {
        // 設定が揃っていない場合もタイマー参照を解除し、以降の再開始をブロックしない
        setBattleStartError(true);
        battleStartTimeoutRef.current = null;
        return;
      }
      const isHost = getIsHost();
      const meData = isHost ? data.host : data.client;
      const opData = isHost ? data.client : data.host;

      const bSeed = data.battleSeed;
      if (typeof bSeed !== 'number') {
        console.error(
          '[executeStartBattle] battleSeed が未確定です。対戦開始を中止します。',
          { roomId: getCurrentRoomId() }
        );
        showAlertModal(i18nT('modes:online.lobby.syncSeedFailed'));
        setBattleStartError(true);
        battleStartTimeoutRef.current = null;
        return;
      }
      setBattleStartError(false);
      GameState.battleSeed = bSeed; // 最新のシードをGameStateに記録
      const hostStage = data.host.leaderConfig?.stage || 'plain';
      const clientStage = data.client.leaderConfig?.stage || 'plain';
      GameState.selectedStageId = bSeed % 2 === 0 ? hostStage : clientStage;

      GameState.playerConfig = {
        ...meData.leaderConfig.leaderConfig,
        deck: normalizeDeckCardTemplates(meData.leaderConfig.deck, {
          isSelfDeck: true,
        }),
        specialDeck: normalizeDeckCardTemplates(
          meData.leaderConfig.specialDeck || [],
          {
            isSelfDeck: true,
          }
        ),
      };
      GameState.enemyConfig = {
        ...opData.leaderConfig.leaderConfig,
        deck: normalizeDeckCardTemplates(opData.leaderConfig.deck, {
          isSelfDeck: false,
        }),
        specialDeck: normalizeDeckCardTemplates(
          opData.leaderConfig.specialDeck || [],
          {
            isSelfDeck: false,
          }
        ),
      };

      GameState.playerConfig.playmat = meData.leaderConfig.playmat || null;
      GameState.enemyConfig.playmat = opData.leaderConfig.playmat || null;
      GameState.selectedPlaymatId = meData.leaderConfig.playmat || null;

      // 前モードのスキン設定をクリアし、設定の漏洩を防ぐ
      GameState.playerSkins = {};
      GameState.enemySkins = {};

      GameState.playerSkins[GameState.playerConfig.id] =
        meData.leaderConfig.skin || 'default';
      GameState.enemySkins[GameState.enemyConfig.id] =
        opData.leaderConfig.skin || 'default';

      GameState.playerConfig.image = getSkinImage(
        GameState.playerConfig,
        meData.leaderConfig.skin || 'default',
        'image'
      );
      GameState.playerConfig.imageLose = getSkinImage(
        GameState.playerConfig,
        meData.leaderConfig.skin || 'default',
        'imageLose'
      );
      GameState.playerConfig.icon = meData.leaderConfig.icon
        ? getPlayerIconPath({ icon: meData.leaderConfig.icon })
        : getSkinImage(
            GameState.playerConfig,
            meData.leaderConfig.skin || 'default',
            'icon'
          );
      GameState.playerConfig.iconDamage = meData.leaderConfig.icon
        ? getPlayerIconPath({ icon: meData.leaderConfig.icon })
        : getSkinImage(
            GameState.playerConfig,
            meData.leaderConfig.skin || 'default',
            'iconDamage'
          ) || GameState.playerConfig.icon;

      GameState.enemyConfig.image = getSkinImage(
        GameState.enemyConfig,
        opData.leaderConfig.skin || 'default',
        'image'
      );
      GameState.enemyConfig.imageLose = getSkinImage(
        GameState.enemyConfig,
        opData.leaderConfig.skin || 'default',
        'imageLose'
      );
      GameState.enemyConfig.icon = opData.leaderConfig.icon
        ? getPlayerIconPath({ icon: opData.leaderConfig.icon })
        : getSkinImage(
            GameState.enemyConfig,
            opData.leaderConfig.skin || 'default',
            'icon'
          );
      GameState.enemyConfig.iconDamage = opData.leaderConfig.icon
        ? getPlayerIconPath({ icon: opData.leaderConfig.icon })
        : getSkinImage(
            GameState.enemyConfig,
            opData.leaderConfig.skin || 'default',
            'iconDamage'
          ) || GameState.enemyConfig.icon;

      // 対戦中の切断時コールバックをセット（クリーンアップを確実に行う）
      multiplayerCallbacks.onRoomClosed = async () => {
        // 対戦終了後（会話中やリザルト処理中）の相手退室による誤爆切断表示を防止
        if (GameState.isBattleEnded || GameState.appState === 'post_dialogue') {
          return;
        }
        GameState.isBattleEnded = true;
        GameState.onlineSubMode = null;
        if (typeof window.setSlowMotionReact === 'function') {
          window.setSlowMotionReact(false);
        }
        if (typeof stopAllBGM === 'function') stopAllBGM();
        await safeLeaveRoom('ルーム解散時の退室処理に失敗しました:');
        showAlertModal(i18nT('modes:online.lobby.roomClosed'), () => {
          showOnlineRoomMatch?.();
        });
      };

      // オンラインサブモードをルームマッチに明示的に設定
      GameState.onlineSubMode = 'room';
      GameState.gameMode = 'online';
      GameState.appState = 'battle';

      window.dispatchEvent(new Event('startOnlineBattle'));
      prepareBattle();
      battleStartTimeoutRef.current = null;
    };

    multiplayerCallbacks.onRoomUpdated = (data) => {
      latestRoomDataRef.current = data;
      setRoomData(data);
      if (data?.status !== 'battle') {
        setBattleStartError(false);
      }

      // 1. DB上の status が 'battle' に確定している場合（対戦開始シーケンス）
      // トランザクションコミット後にサーバー時刻 battleStartedAt が付与された更新を受信した時、
      // 両プレイヤーで同一の基準時刻（battleStartedAt）から残り時間を計算して開始タイマーを起動する。
      if (data?.status === 'battle') {
        if (!Number.isFinite(data.battleStartedAt)) {
          setBattleStartError(true);
          if (battleStartTimeoutRef.current) {
            clearTimeout(battleStartTimeoutRef.current);
          }
          battleStartTimeoutRef.current = null;
          return;
        }

        if (GameState.appState === 'battle') {
          if (battleStartTimeoutRef.current) {
            clearTimeout(battleStartTimeoutRef.current);
            battleStartTimeoutRef.current = null;
          }
          return;
        }

        // すでに開始タイマーが動作中の場合は既存タイマーを継続（二重起動防止）
        if (battleStartTimeoutRef.current) {
          return;
        }

        const elapsed = getServerNow() - data.battleStartedAt;
        const remainingMs = Math.max(0, ONLINE_BATTLE_START_DELAY_MS - elapsed);

        if (remainingMs <= 0) {
          executeStartBattle(data);
        } else {
          battleStartTimeoutRef.current = setTimeout(() => {
            if (GameState.appState === 'battle') {
              battleStartTimeoutRef.current = null;
              return;
            }
            executeStartBattle(latestRoomDataRef.current || data);
          }, remainingMs);
        }
        return;
      }

      // 2. すでに対戦中（appState === 'battle'）の場合は二重対戦開始を防止ためスキップ
      if (GameState.appState === 'battle') {
        if (battleStartTimeoutRef.current) {
          clearTimeout(battleStartTimeoutRef.current);
          battleStartTimeoutRef.current = null;
        }
        return;
      }

      // 3. 開始条件が崩れた場合（相手のReady解除・退室）は開始タイマーを解除する
      // ただし、status が 'battle' の場合は setRoomStatusToBattle により isReady が
      // 消費済み（false化）であるため、タイマーを解除してはならない
      if (
        battleStartTimeoutRef.current &&
        !(data && data.host?.isReady && data.client?.isReady) &&
        data?.status !== 'battle'
      ) {
        clearTimeout(battleStartTimeoutRef.current);
        battleStartTimeoutRef.current = null;
      }

      // 4. 両方がReadyになった場合、ホスト側がトランザクションを発行して status: 'battle' を確定させる
      // ※ コミット前にはタイマーを起動せず、上記 1 の確定データ（status === 'battle'）受信を待つ（片側だけ誤突入する事故を100%防止）
      if (
        data &&
        data.host?.isReady &&
        data.client?.isReady &&
        data.status !== 'battle'
      ) {
        if (getIsHost()) {
          setRoomStatusToBattle()
            .then((startedRoom) => {
              if (!isMountedRef.current) return;
              const currentRoom = latestRoomDataRef.current;
              if (
                startedRoom ||
                currentRoom?.status === 'battle' ||
                !currentRoom?.host?.isReady ||
                !currentRoom?.client?.isReady
              ) {
                return;
              }
              setBattleStartError(true);
              showAlertModal(i18nT('modes:online.lobby.startConditionFailed'));
            })
            .catch((e) => {
              console.warn('setRoomStatusToBattle failed:', e);
              if (!isMountedRef.current) return;
              const currentRoom = latestRoomDataRef.current;
              if (
                !currentRoom ||
                currentRoom.status === 'battle' ||
                !currentRoom.host?.isReady ||
                !currentRoom.client?.isReady
              ) {
                return;
              }
              setBattleStartError(true);
              showAlertModal(i18nT('modes:online.lobby.startBattleFailed'));
            });
        }
      }
    };

    multiplayerCallbacks.onRoomClosed = async () => {
      setRoomData(null);
      await safeLeaveRoom('ルーム解散時の退室処理に失敗しました:');
      showAlertModal(i18nT('modes:online.lobby.roomClosed'), () => {
        showOnlineRoomMatch?.();
      });
    };

    // コンポーネント再マウント時（対戦終了後等）にリスナーを再起動し、確実に最新の状態とコールバックを同期させる
    const roomId = getCurrentRoomId();
    if (roomId) {
      listenToRoom(roomId);
      // ホストとしてロビーで待機中の間、定期生存信号（ハートビート）を送信開始
      if (getIsHost() && GameState.appState !== 'battle') {
        startSessionHeartbeat(roomId, ROOMS_REF);
      }
    }

    return () => {
      isMountedRef.current = false;
      stopSessionHeartbeat();
      window.reloadOnlineLobbyConfig = null;
      // ロビー画面から離脱した場合（対戦開始時を除く）はコールバックを解除
      // 対戦開始時は対戦用のコールバック（切断検知等）を維持するため、バトル状態でない場合のみ null にする
      if (GameState.appState !== 'battle') {
        multiplayerCallbacks.onRoomUpdated = null;
        multiplayerCallbacks.onRoomClosed = null;
      }
      if (battleStartTimeoutRef.current) {
        clearTimeout(battleStartTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [roomData?.chat]);

  const isBattleStarting = roomData?.status === 'battle';

  const handleLeaveRoom = async () => {
    if (isBattleStarting && !battleStartError) return;
    playSound(SOUNDS.seClick);
    GameState.onlineSubMode = null;
    await safeLeaveRoom('退室に失敗しました:');
    setRoomData(null);
    showOnlineRoomMatch?.();
  };

  const handleDeckEdit = () => {
    if (isBattleStarting) return;
    playSound(SOUNDS.seClick);
    GameState.gameMode = 'online_deck_edit';
    navigateToDeckList('select_deck');
  };

  const handleSetReady = async () => {
    if (isBattleStarting) return;
    if (
      !localReadyConfig ||
      !localReadyConfig.deck ||
      localReadyConfig.deck.length < 20
    ) {
      showAlertModal(t('modes:online.lobby.deckIncomplete'));
      return;
    }
    playSound(SOUNDS.seClick);
    try {
      await updatePlayerReady(localReadyConfig, true);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCancelReady = async () => {
    if (isBattleStarting) return;
    playSound(SOUNDS.seClick);
    try {
      await updatePlayerReady(localReadyConfig, false);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (isBattleStarting) return;
    if (!chatInput.trim()) return;
    try {
      const storedName = formatPlayerDisplayName(
        localStorage.getItem(PROFILE_NAME_KEY)
      );
      await sendChatMessage(chatInput, storedName);
      setChatInput('');
    } catch (err) {
      console.error(err);
    }
  };

  const host = roomData?.host;
  const client = roomData?.client;
  const isHost = getIsHost();
  const myData = isHost ? host : client;
  const opData = isHost ? client : host;
  const hasOp = Boolean(opData && opData.name);

  const chats = roomData?.chat
    ? Object.values(roomData.chat).sort((a, b) => a.timestamp - b.timestamp)
    : [];

  const myIconId = myData?.leaderConfig?.icon || myData?.icon;
  const myIcon = myIconId
    ? getPlayerIconPath({ icon: myIconId })
    : myData?.leaderConfig?.leaderConfig
      ? getSkinImage(
          myData.leaderConfig.leaderConfig,
          myData.leaderConfig.skin,
          'icon'
        )
      : getPlayerIconPath({});

  const opIconId = hasOp ? opData?.leaderConfig?.icon || opData?.icon : null;
  const opIcon = hasOp
    ? opIconId
      ? getPlayerIconPath({ icon: opIconId })
      : opData?.leaderConfig?.leaderConfig
        ? getSkinImage(
            opData.leaderConfig.leaderConfig,
            opData.leaderConfig.skin,
            'icon'
          )
        : getPlayerIconPath({})
    : getPlayerIconPath({ icon: 'player' });
  const myName =
    localStorage.getItem(PROFILE_NAME_KEY) || t('modes:online.selfFallback');

  return (
    <div
      id="screen-online-lobby"
      className="screen active"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        overflow: 'hidden',
        padding: '20px',
        boxSizing: 'border-box',
        ...getScreenBackgroundStyle(
          'assets/backgrounds/background_online.webp'
        ),
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '15px', flexShrink: 0 }}>
        <h2
          style={{
            color: '#38bdf8',
            margin: '0 0 6px 0',
            textAlign: 'center',
            textShadow: '0 0 10px rgba(56, 189, 248, 0.5)',
          }}
        >
          {t('modes:online.lobby.title')}
        </h2>
        {/* ルームIDと公開状態の表示 */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(15, 23, 42, 0.7)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            borderRadius: '20px',
            padding: '4px 14px',
            fontSize: '0.85rem',
            color: '#e2e8f0',
          }}
        >
          <span>
            {t('modes:online.lobby.roomIdLabel')}{' '}
            <strong style={{ color: '#fde047', letterSpacing: '1px' }}>
              {roomData?.roomCode ||
                getCurrentRoomCode() ||
                getCurrentRoomId() ||
                t('modes:online.lobby.fetching')}
            </strong>
          </span>
          {/* 公開状態はサーバー同期後にのみ表示し、未確定時の誤表示を防ぐ */}
          {typeof roomData?.isPublic === 'boolean' && (
            <span
              style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '10px',
                background: roomData.isPublic
                  ? 'rgba(16, 185, 129, 0.2)'
                  : 'rgba(239, 68, 68, 0.2)',
                color: roomData.isPublic ? '#6ee7b7' : '#fca5a5',
                border: roomData.isPublic
                  ? '1px solid rgba(16, 185, 129, 0.4)'
                  : '1px solid rgba(239, 68, 68, 0.4)',
              }}
            >
              {roomData.isPublic
                ? t('modes:online.lobby.publicBadge')
                : t('modes:online.lobby.privateBadge')}
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
          width: '100%',
        }}
      >
        {/* 自分 */}
        <div
          style={{
            background: 'rgba(30, 41, 59, 0.8)',
            padding: '15px',
            borderRadius: '12px',
            border: '1px solid #38bdf8',
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            width: '100%',
            boxSizing: 'border-box',
            alignSelf: 'stretch',
          }}
        >
          <div
            className="banner-icon-wrapper"
            style={{ width: '48px', height: '48px', margin: 0 }}
          >
            <img
              src={myIcon || getPlayerIconPath({ icon: 'player' })}
              className="banner-icon"
              alt={myName}
            />
            <img
              src={getIconFramePath(
                myData?.leaderConfig?.leaderConfig?.id || 'android'
              )}
              className="banner-icon-frame"
              alt="frame"
            />
          </div>
          <div style={{ flex: 1 }}>
            <div
              style={{
                color: '#38bdf8',
                fontSize: '0.9rem',
                marginBottom: '5px',
              }}
            >
              {myName}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '5px',
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  color: battleStartError
                    ? '#f87171'
                    : isBattleStarting
                      ? '#38bdf8'
                      : myData?.isReady
                        ? '#10b981'
                        : '#facc15',
                  fontWeight: 'bold',
                }}
              >
                {battleStartError
                  ? t('modes:online.lobby.startErrorExit')
                  : isBattleStarting
                    ? t('modes:online.lobby.battleStart')
                    : myData?.isReady
                      ? t('modes:online.lobby.readyDone')
                      : t('modes:online.lobby.preparing')}
              </div>
              <div>
                {isBattleStarting && !battleStartError ? (
                  <button
                    className="btn"
                    disabled
                    style={{
                      margin: 0,
                      padding: '5px 10px',
                      fontSize: '0.8rem',
                      whiteSpace: 'nowrap',
                      background: '#0284c7',
                      opacity: 0.8,
                      cursor: 'not-allowed',
                      flexShrink: 0,
                    }}
                  >
                    {t('modes:online.lobby.battleStarting')}
                  </button>
                ) : myData?.isReady ? (
                  <button
                    className="btn"
                    style={{
                      margin: 0,
                      padding: '5px 10px',
                      fontSize: '0.8rem',
                      whiteSpace: 'nowrap',
                      background: '#64748b',
                      flexShrink: 0,
                    }}
                    onClick={handleCancelReady}
                  >
                    {t('modes:online.lobby.cancelReady')}
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '5px', flexShrink: 0 }}>
                    <button
                      className="btn"
                      style={{
                        margin: 0,
                        padding: '5px 10px',
                        fontSize: '0.8rem',
                        whiteSpace: 'nowrap',
                        background: '#3b82f6',
                        width: 'auto',
                      }}
                      onClick={handleDeckEdit}
                    >
                      {t('modes:online.lobby.editDeck')}
                    </button>
                    <button
                      className="btn"
                      style={{
                        margin: 0,
                        padding: '5px 10px',
                        fontSize: '0.8rem',
                        whiteSpace: 'nowrap',
                        background: '#10b981',
                        width: 'auto',
                      }}
                      onClick={handleSetReady}
                    >
                      {t('modes:online.lobby.setReady')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 相手 */}
        <div
          style={{
            background: hasOp
              ? 'rgba(30, 41, 59, 0.8)'
              : 'rgba(15, 23, 42, 0.5)',
            padding: '15px',
            borderRadius: '12px',
            border: hasOp ? '1px solid #ef4444' : '1px dashed #475569',
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            width: '100%',
            boxSizing: 'border-box',
            alignSelf: 'stretch',
            transition: 'all 0.2s ease',
          }}
        >
          <div
            className="banner-icon-wrapper"
            style={{
              width: '48px',
              height: '48px',
              margin: 0,
              opacity: hasOp ? 1 : 0.35,
            }}
          >
            <img
              src={opIcon || getPlayerIconPath({ icon: 'player' })}
              className="banner-icon"
              alt={hasOp ? formatPlayerDisplayName(opData.name) : 'Waiting'}
            />
            {hasOp && (
              <img
                src={getIconFramePath(
                  opData?.leaderConfig?.leaderConfig?.id || 'android'
                )}
                className="banner-icon-frame"
                alt="frame"
              />
            )}
          </div>
          <div style={{ flex: 1 }}>
            {hasOp && (
              <div
                style={{
                  color: '#ef4444',
                  fontSize: '0.9rem',
                  marginBottom: '5px',
                }}
              >
                {formatPlayerDisplayName(opData.name)}
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-start',
                alignItems: 'center',
              }}
            >
              {!hasOp ? (
                <div style={{ color: '#94a3b8' }}>
                  {t('modes:online.lobby.waitingOpponent')}
                </div>
              ) : (
                <div
                  style={{
                    color: isBattleStarting
                      ? '#38bdf8'
                      : opData.isReady
                        ? '#10b981'
                        : '#facc15',
                    fontWeight: 'bold',
                  }}
                >
                  {isBattleStarting
                    ? t('modes:online.lobby.battleStart')
                    : opData.isReady
                      ? t('modes:online.lobby.readyDone')
                      : t('modes:online.lobby.preparing')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* チャット */}
        <div
          style={{
            background: 'rgba(30, 41, 59, 0.8)',
            padding: '15px',
            borderRadius: '12px',
            border: '1px solid #475569',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            boxSizing: 'border-box',
            alignSelf: 'stretch',
            minHeight: 0,
          }}
        >
          <div
            style={{
              color: '#cbd5e1',
              fontSize: '0.9rem',
              marginBottom: '5px',
            }}
          >
            {t('modes:online.lobby.chatTitle')}
          </div>
          <div
            style={{
              flex: 1,
              minHeight: '120px',
              overflowY: 'auto',
              background: '#0f172a',
              padding: '10px',
              borderRadius: '8px',
              marginBottom: '10px',
              fontSize: '0.9rem',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ marginTop: 'auto' }}>
              {chats.map((msg, i) => (
                <div
                  key={i}
                  style={{ marginBottom: '5px', wordBreak: 'break-all' }}
                >
                  <span
                    style={{
                      color: msg.sender === myName ? '#38bdf8' : '#ef4444',
                      fontWeight: 'bold',
                    }}
                  >
                    {msg.sender}:
                  </span>
                  <span style={{ color: '#fff', marginLeft: '5px' }}>
                    {msg.text}
                  </span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
          </div>
          <form
            onSubmit={handleSendChat}
            style={{ display: 'flex', gap: '10px' }}
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              style={{
                flex: 1,
                background: '#1e293b',
                color: '#fff',
                border: '1px solid #475569',
                borderRadius: '4px',
                padding: '8px',
              }}
              placeholder={t('modes:online.lobby.chatPlaceholder')}
              maxLength="50"
            />
            <button
              type="submit"
              className="btn"
              disabled={isBattleStarting}
              style={{
                margin: 0,
                padding: '5px 15px',
                width: 'auto',
                background: isBattleStarting ? '#64748b' : '#3b82f6',
                opacity: isBattleStarting ? 0.6 : 1,
                cursor: isBattleStarting ? 'not-allowed' : 'pointer',
              }}
            >
              {t('modes:online.lobby.send')}
            </button>
          </form>
        </div>
      </div>

      <div style={{ marginTop: '15px', textAlign: 'center', flexShrink: 0 }}>
        <button
          className="btn"
          disabled={isBattleStarting && !battleStartError}
          style={{
            margin: '0',
            background:
              isBattleStarting && !battleStartError ? '#64748b' : '#ef4444',
            opacity: isBattleStarting && !battleStartError ? 0.6 : 1,
            cursor:
              isBattleStarting && !battleStartError ? 'not-allowed' : 'pointer',
          }}
          onClick={handleLeaveRoom}
        >
          {isBattleStarting && !battleStartError
            ? t('modes:online.lobby.battleStarting')
            : t('modes:online.lobby.leaveRoom')}
        </button>
      </div>
    </div>
  );
}
