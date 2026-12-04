import { useEffect, useMemo, useRef, useState } from 'react';
import {
  loadDungeonProgress,
  resolveDungeonDeck,
  retireDungeon,
  saveDungeonProgress,
  selectRentalDeck,
  selectRewardCard,
  startDungeonBattle,
  startDungeonLeaderTalk,
} from '../game/battleDungeon.js';
import { t as i18nT, useI18n } from '../i18n/index.js';
import {
  getCardName,
  getCharacterName,
  getLocalizedLeaderDisplayNameInfo,
} from '../i18n/masterAccessors.js';
import { loadDeck } from '../services/deck.js';
import { setupLongPress } from '../services/uiGallery.js';
import { showAlertModal, showConfirmModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import {
  getRentalDeckOptions,
  hydrateDungeonOpponent,
  hydratePlayerConfig,
} from '../utils/constants/battleDungeon.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import { CHARACTERS, getIconFramePath } from '../utils/constants/characters.js';
import {
  appendVersionQuery,
  DEFAULT_DUNGEON_AI_LEVEL,
  DUNGEON_SAVE_KEY,
} from '../utils/constants/config.js';
import { getCardImgUrl, playSound, switchScreen } from '../utils/gameUtils.js';
import { AUDIO_INSTANCES, SOUNDS } from '../utils/sounds.js';

const getRarityColor = (rarity) => {
  switch (rarity) {
    case 1:
      return '#b45309'; // Bronze
    case 2:
      return '#94a3b8'; // Silver
    case 3:
      return '#facc15'; // Gold
    case 4:
      return '#c084fc'; // Legend (Purple)
    default:
      return '#475569';
  }
};

export default function BattleDungeonScreen() {
  const { t } = useI18n();
  const [dungeonState, setDungeonState] = useState(GameState.dungeonState);
  const [_renderTick, setRenderTick] = useState(0);

  useEffect(() => {
    window.renderBattleDungeonReact = () => {
      setDungeonState(GameState.dungeonState);
      setRenderTick((prev) => prev + 1);
    };
    return () => {
      window.renderBattleDungeonReact = null;
    };
  }, []);

  const handleBack = () => {
    if (
      dungeonState === 'resume_select' ||
      dungeonState === 'select_rental_deck'
    ) {
      // 最初の画面ではセーブデータを消さずに戻る
      playSound(SOUNDS.seClick);
      GameState.gameMode = null;
      loadDeck(); // 通常デッキを正常に復元して汚染を防止
      if (window.showDungeonMenu) {
        window.showDungeonMenu();
      } else {
        switchScreen('screen-dungeon-menu');
      }
    } else {
      // 進行中はリタイア確認
      showConfirmModal(t('modes:dungeon.retireConfirm'), () => {
        retireDungeon();
      });
    }
  };

  const handleSuspendAction = () => {
    showConfirmModal(t('modes:commonMenu.suspendConfirm'), () => {
      playSound(SOUNDS.seClick);
      saveDungeonProgress();
      GameState.gameMode = null;
      loadDeck(); // 通常デッキを正常に復元して汚染を防止
      switchScreen('screen-mode-select');
      playSound(AUDIO_INSTANCES.bgmTitle);
    });
  };

  const renderContent = () => {
    switch (dungeonState) {
      case 'resume_select':
        return <ResumeSelect />;
      case 'select_rental_deck':
        return <RentalDeckSelect />;
      case 'select_opponent':
        return <OpponentSelect />;
      case 'reward':
        return <RewardSelect />;
      case 'battle':
        return <OpponentSelect />;
      default:
        return (
          <div style={{ color: '#fff' }}>
            {t('modes:dungeon.loadingState', { state: dungeonState })}
          </div>
        );
    }
  };

  const getTitle = () => {
    switch (dungeonState) {
      case 'resume_select':
        return t('modes:dungeon.titleResume');
      case 'select_rental_deck':
        return t('modes:dungeon.titleSelectLeader');
      case 'select_opponent':
        return t('modes:dungeon.titleSelectOpponent');
      case 'reward':
        return t('modes:dungeon.titleReward');
      default:
        return t('modes:dungeon.title');
    }
  };

  // 画面下部のボタン表示を制御
  const renderBottomButton = () => {
    if (dungeonState === 'select_opponent') {
      return (
        <div
          style={{
            display: 'flex',
            gap: '12px',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <button
            className="btn"
            style={{
              background: '#475569',
              margin: 0,
              padding: '8px 18px',
              fontSize: '0.95rem',
              minWidth: '110px',
            }}
            onClick={handleSuspendAction}
          >
            {t('modes:commonMenu.suspend')}
          </button>
          <button
            className="btn"
            style={{
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#ffffff',
              margin: 0,
              padding: '8px 18px',
              fontSize: '0.95rem',
              minWidth: '130px',
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.4)',
            }}
            onClick={startDungeonLeaderTalk}
          >
            {t('modes:dungeon.talkToLeader')}
          </button>
        </div>
      );
    }
    // 通常の戻るボタン
    return (
      <button
        className="btn"
        style={{
          background: '#475569',
          margin: 0,
          padding: '8px 24px',
          fontSize: '0.95rem',
          minWidth: '110px',
        }}
        onClick={handleBack}
      >
        {t('common:actions.back')}
      </button>
    );
  };

  return (
    <div
      id="screen-battle-dungeon"
      className="screen active"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
        backgroundImage: `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_challenge.webp')}')`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <h2
        style={{
          color: '#facc15',
          margin: '20px 0',
          textAlign: 'center',
          flexShrink: 0,
        }}
      >
        {getTitle()}
        {dungeonState !== 'resume_select' &&
          dungeonState !== 'select_rental_deck' &&
          t('modes:dungeon.floorSuffix', {
            floor: GameState.dungeonWinStreak + 1,
          })}
      </h2>

      {dungeonState === 'select_rental_deck' && (
        <div
          style={{ textAlign: 'center', flexShrink: 0, marginBottom: '10px' }}
        >
          <div
            style={{
              background: 'rgba(30, 41, 59, 0.8)',
              padding: '15px',
              borderRadius: '12px',
              border: '1px solid #334155',
              display: 'inline-block',
              minWidth: '200px',
            }}
          >
            <div style={{ fontSize: '0.9rem', color: '#94a3b8' }}>
              {t('modes:dungeon.maxFloor', {
                floor: GameState.dungeonMaxWinStreak + 1,
              })}
            </div>
          </div>
        </div>
      )}

      <div
        className="dungeon-content"
        style={{
          flex: 1,
          width: '100%',
          overflowY: dungeonState === 'reward' ? 'hidden' : 'auto',
          boxSizing: 'border-box',
          padding: '10px 0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {renderContent()}
      </div>

      <div
        style={{
          padding: '15px 0 20px 0',
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          flexShrink: 0,
          background: 'transparent',
        }}
      >
        {renderBottomButton()}
      </div>
    </div>
  );
}

/**
 * LocalStorageから試練の宮殿の中断セーブデータを読み込み、パース結果および破損フラグを返します。
 *
 * @returns {{ data: Object|null, corrupted: boolean }} 読み込まれたセーブデータオブジェクト（未保存・破損時はnull）と破損有無フラグ
 */
function readDungeonSave() {
  const json = localStorage.getItem(DUNGEON_SAVE_KEY);
  if (!json) {
    return { data: null, corrupted: false };
  }
  try {
    return { data: JSON.parse(json), corrupted: false };
  } catch (e) {
    console.error('ダンジョンセーブデータのパースに失敗しました:', e);
    return { data: null, corrupted: true };
  }
}

/**
 * 再開・やり直し選択画面
 */
function ResumeSelect() {
  const { t } = useI18n();
  const [saveResult] = useState(() => readDungeonSave());
  const saveData = saveResult.data;

  useEffect(() => {
    // セーブデータが破損していた場合、破損データをクリアして初期状態へ安全にリセットする
    if (saveResult.corrupted) {
      // 【データ整合性担保】破損セーブデータをクリアし、自動的に最初から開始する導線へ強制リセットする
      localStorage.removeItem(DUNGEON_SAVE_KEY);

      GameState.dungeonState = 'select_rental_deck';
      GameState.dungeonWinStreak = 0;
      GameState.dungeonCards = [];
      GameState.dungeonOpponents = [];
      GameState.playerDeckSelection = null;
      delete GameState.dungeonPlayerHP;

      if (window.renderBattleDungeonReact) {
        window.renderBattleDungeonReact();
      }

      if (showAlertModal) {
        showAlertModal(i18nT('modes:dungeon.corruptedSaveAlert'));
      }
    }
  }, [saveResult.corrupted]);
  const pConf = useMemo(() => {
    if (!saveData) return null;
    const charId =
      saveData.charId ||
      saveData.playerConfig?.id ||
      saveData.leaderId ||
      'android';
    return hydratePlayerConfig(
      charId,
      saveData.playerConfig,
      saveData.playerSkins
    );
  }, [saveData]);
  const pConfDisplayName = pConf
    ? getLocalizedLeaderDisplayNameInfo(
        pConf,
        saveData?.playerSkins?.[pConf.id] || 'default'
      ).fullName || pConf.name
    : '';
  const pCurrentHp = saveData?.playerHP !== undefined ? saveData.playerHP : 20;

  const handleResume = () => {
    playSound(SOUNDS.seClick);
    loadDungeonProgress();
  };

  const handleRestart = () => {
    showConfirmModal(t('modes:dungeon.restartConfirm'), () => {
      playSound(SOUNDS.seClick);
      if (saveData && typeof saveData.winStreak !== 'undefined') {
        GameState.dungeonWinStreak = saveData.winStreak;
      }
      retireDungeon();
    });
  };

  const handleCheckPocket = () => {
    playSound(SOUNDS.seClick);
    if (saveData) {
      if (pConf) GameState.playerConfig = pConf;
      if (window.showEnemyDeckModal) {
        window.showEnemyDeckModal(
          saveData.cards || [],
          t('modes:commonMenu.checkOwnedCards'),
          pConf?.leaderSkill,
          { isPlayerDeck: true }
        );
      }
    }
  };

  const handleCheckDeck = () => {
    playSound(SOUNDS.seClick);
    if (saveData) {
      if (pConf) GameState.playerConfig = pConf;
      if (window.showEnemyDeckModal) {
        const deck = saveData.deck || saveData.cards?.slice(0, 20) || [];
        window.showEnemyDeckModal(
          deck,
          t('modes:commonMenu.checkDeck'),
          pConf?.leaderSkill,
          {
            isPlayerDeck: true,
          }
        );
      }
    }
  };

  return (
    <div style={{ textAlign: 'center', color: '#fff', padding: '20px' }}>
      <div
        style={{
          background: 'rgba(30, 41, 59, 0.8)',
          padding: '20px',
          borderRadius: '12px',
          border: '1px solid #334155',
          marginBottom: '30px',
        }}
      >
        <div style={{ fontSize: '1.2rem', marginBottom: '10px' }}>
          {t('modes:dungeon.reachedFloor')}{' '}
          <span style={{ color: '#facc15', fontWeight: 'bold' }}>
            {t('modes:dungeon.floorValue', {
              floor: (saveData?.winStreak || 0) + 1,
            })}
          </span>
        </div>
        <div
          style={{ fontSize: '0.9rem', color: '#94a3b8', marginBottom: '15px' }}
        >
          {t('modes:dungeon.maxFloor', {
            floor: GameState.dungeonMaxWinStreak + 1,
          })}
        </div>

        {saveData && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              marginBottom: '20px',
            }}
          >
            <div
              style={{
                fontSize: '0.9rem',
                color: '#cbd5e1',
                marginBottom: '8px',
                fontWeight: 'bold',
              }}
            >
              {t('modes:commonMenu.currentLeader')}
            </div>
            <div
              className={pConf.rarity === 4 ? 'rarity-4-border' : ''}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '15px',
                background: 'rgba(15, 23, 42, 0.8)',
                padding: '10px 20px',
                borderRadius: '12px',
                border: `2px solid ${getRarityColor(pConf.rarity)}`,
                minWidth: '250px',
              }}
            >
              {/* カードリーダーは従来表示、キャラクターリーダーは統一アイコンフレーム付き表示 */}
              {!!pConf.leaderCardId || !CHARACTERS[pConf.id] ? (
                <div
                  className={pConf.rarity === 4 ? 'rarity-4-border' : ''}
                  style={{
                    width: '50px',
                    height: '50px',
                    borderRadius: '50%',
                    overflow: 'hidden',
                    border: `2px solid ${getRarityColor(pConf.rarity)}`,
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={pConf.icon || pConf.image}
                    alt={pConfDisplayName}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      borderRadius: '50%',
                    }}
                  />
                </div>
              ) : (
                <div className="banner-icon-wrapper" style={{ margin: 0 }}>
                  <img
                    src={pConf.icon || pConf.image}
                    className="banner-icon"
                    alt={pConfDisplayName}
                  />
                  <img
                    src={getIconFramePath(pConf.id)}
                    className="banner-icon-frame"
                    alt="frame"
                  />
                </div>
              )}
              <div style={{ textAlign: 'left' }}>
                <div
                  className={pConf.rarity === 4 ? 'rarity-4-text' : ''}
                  style={{
                    fontWeight: 'bold',
                    color: getRarityColor(pConf.rarity),
                    fontSize: '1.1rem',
                  }}
                >
                  {pConfDisplayName}
                </div>
                <div
                  style={{
                    fontSize: '1.1rem',
                    color: pCurrentHp <= 5 ? '#ef4444' : '#f8fafc',
                    fontWeight: 'bold',
                    marginTop: '2px',
                  }}
                >
                  HP: {pCurrentHp} / 20
                </div>
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
          <button
            className="btn"
            style={{
              fontSize: '0.8rem',
              padding: '10px 12px',
              width: 'auto',
              margin: 0,
              background: '#475569',
            }}
            onClick={handleCheckPocket}
          >
            {t('modes:commonMenu.checkOwnedCards')}
          </button>
          <button
            className="btn"
            style={{
              fontSize: '0.8rem',
              padding: '10px 12px',
              width: 'auto',
              margin: 0,
              background: 'linear-gradient(45deg, #3b82f6, #1d4ed8)',
            }}
            onClick={handleCheckDeck}
          >
            {t('modes:commonMenu.checkDeck')}
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
          alignItems: 'center',
        }}
      >
        <button
          className="btn"
          style={{
            width: '220px',
            background: 'linear-gradient(45deg, #10b981, #059669)',
            padding: '12px',
          }}
          onClick={handleResume}
        >
          {t('modes:commonMenu.resume')}
        </button>
        <button
          className="btn"
          style={{ width: '220px', background: '#334155', color: '#fff' }}
          onClick={handleRestart}
        >
          {t('modes:commonMenu.retire')}
        </button>
      </div>
    </div>
  );
}

/**
 * カードプレビュー対応のミニカードコンポーネント
 */
function DungeonMiniCard({
  id,
  onClick,
  isSelected,
  count,
  showCount = true,
  scale = 1,
}) {
  const card = CARD_MASTER.find((c) => c.id === id);
  const cardRef = useRef(null);

  useEffect(() => {
    if (cardRef.current && card) {
      const cleanup = setupLongPress(cardRef.current, card);
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    }
  }, [card]);

  if (!card) return null;

  return (
    <div
      ref={cardRef}
      onClick={onClick}
      className="dungeon-mini-card-wrapper"
      style={{
        position: 'relative',
        width: `${60 * scale}px`,
        height: `${84 * scale}px`,
        cursor: 'pointer',
        border: isSelected
          ? `${3 * scale}px solid #facc15`
          : `${1 * scale}px solid #475569`,
        boxSizing: 'border-box',
        borderRadius: `${4 * scale}px`,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      <img
        src={getCardImgUrl(card, true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        alt={getCardName(card)}
      />
      {showCount && count > 1 && (
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            right: 0,
            background: 'rgba(0,0,0,0.8)',
            padding: '1px 3px',
            fontSize: '9px',
            color: '#fff',
            borderTopLeftRadius: '4px',
          }}
        >
          x{count}
        </div>
      )}
      {isSelected && (
        <div
          style={{
            position: 'absolute',
            top: '0',
            right: '0',
            background: '#facc15',
            color: '#000',
            width: '18px',
            height: '18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 'bold',
            fontSize: '12px',
            borderBottomLeftRadius: '6px',
          }}
        >
          ✓
        </div>
      )}
    </div>
  );
}

function RentalDeckSelect() {
  const { t } = useI18n();
  // 候補は初回描画時にランダムで3体生成される
  const options = useMemo(() => getRentalDeckOptions(), []);
  const [previewOpt, setPreviewOpt] = useState(null);

  /**
   * レンタルデッキ候補の現在言語における表示名を解決する。
   * キャラクターリーダーは難易度タグ（[初級]/[Easy] 等）を現在言語へ変換し、
   * モブカードリーダーは生成IDではなく `originalData.leaderCardId` を優先してカード名を解決する。
   *
   * @param {Object} opt - レンタルデッキ候補オブジェクト
   * @returns {string} 現在言語の表示名
   */
  const getOptionDisplayName = (opt) => {
    if (!opt) return '';
    if (opt.isCharacterLeader) {
      const charName = getCharacterName(opt.leaderId) || opt.name;
      const diffMatch =
        typeof opt.name === 'string'
          ? opt.name.match(/\[(初級|中級|上級)\]$/)
          : null;
      if (diffMatch) {
        const diffKeyMap = {
          初級: 'modes:services.uiMain.diffEasy',
          中級: 'modes:services.uiMain.diffNormal',
          上級: 'modes:services.uiMain.diffHard',
        };
        const diffLabel = t(diffKeyMap[diffMatch[1]]);
        return `${charName} [${diffLabel}]`;
      }
      return charName;
    }
    const rawCardId =
      opt.originalData?.leaderCardId ||
      (typeof opt.leaderId === 'string' && !opt.leaderId.startsWith('dungeon_')
        ? opt.leaderId
        : '') ||
      (typeof opt.leaderId === 'string' && opt.leaderId.startsWith('dungeon_')
        ? opt.leaderId.replace(/^dungeon_/, '').split('_')[0]
        : '');
    return (rawCardId ? getCardName(rawCardId) : '') || opt.name;
  };

  const handleSelectPreview = (opt) => {
    playSound(SOUNDS.seClick);
    setPreviewOpt(opt);
  };

  const handleConfirm = () => {
    playSound(SOUNDS.seClick);
    selectRentalDeck(previewOpt);
  };

  const handleCancel = () => {
    playSound(SOUNDS.seClick);
    setPreviewOpt(null);
  };

  return (
    <div style={{ textAlign: 'center', color: '#fff' }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
          alignItems: 'center',
        }}
      >
        {options.map((opt, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'stretch',
              gap: '10px',
              width: '100%',
              maxWidth: '400px',
            }}
          >
            <button
              className={`btn-banner ${opt.rarity === 4 && !opt.isCharacterLeader ? 'rarity-4-border' : ''}`}
              style={{
                flex: 1,
                margin: 0,
                borderColor: opt.isCharacterLeader
                  ? 'var(--border-color, #334155)'
                  : getRarityColor(opt.rarity),
                borderWidth: '2px',
              }}
              onClick={() => handleSelectPreview(opt)}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  height: '100%',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  {opt.isCharacterLeader ? (
                    /* プレイヤーキャラのリーダー：共通CSSクラスを適用してアセットの物理サイズ差によるはみ出しを解消 */
                    <div className="banner-icon-wrapper">
                      <img
                        src={opt.icon}
                        className="banner-icon"
                        alt={getOptionDisplayName(opt)}
                      />
                      <img
                        src={`assets/icons/iconframe_${['satan', 'void', 'succubus', 'warlock'].includes(opt.leaderId) ? 'red' : 'gold'}.webp`}
                        className="banner-icon-frame"
                        alt="frame"
                      />
                    </div>
                  ) : (
                    /* カードのリーダー：元の美しいレアリティカラーボーダーおよびレインボーボーダーを完璧に維持する */
                    <div
                      className={opt.rarity === 4 ? 'rarity-4-border' : ''}
                      style={{
                        width: '60px',
                        height: '60px',
                        aspectRatio:
                          '1 / 1' /* 絶対に1:1を死守してサブピクセル歪みを防止 */,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        border: `2px solid ${getRarityColor(opt.rarity)}`,
                        marginRight: '15px',
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={opt.icon}
                        alt={getOptionDisplayName(opt)}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '50%',
                        }}
                      />
                    </div>
                  )}
                  <span
                    className={`banner-text ${opt.rarity === 4 && !opt.isCharacterLeader ? 'rarity-4-text' : ''}`}
                    style={{
                      color: opt.isCharacterLeader
                        ? opt.color || '#fff'
                        : getRarityColor(opt.rarity),
                      textShadow:
                        opt.rarity === 4 && !opt.isCharacterLeader
                          ? 'none'
                          : '0px 0px 4px rgba(0,0,0,0.8)',
                    }}
                  >
                    {getOptionDisplayName(opt)}
                  </span>
                </div>
              </div>
            </button>
          </div>
        ))}
      </div>

      {/* プレビューモーダル */}
      {previewOpt && (
        <div
          className="modal-overlay"
          style={{ zIndex: 2000, display: 'flex' }}
          onClick={handleCancel}
        >
          <div
            className="skill-modal-box modal-pop-animation"
            style={{ width: '95%', maxWidth: '440px', padding: '20px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              className={
                previewOpt.rarity === 4 && !previewOpt.isCharacterLeader
                  ? 'rarity-4-text'
                  : ''
              }
              style={{
                color: previewOpt.isCharacterLeader
                  ? previewOpt.color || '#fff'
                  : getRarityColor(previewOpt.rarity),
                marginBottom: '15px',
                textShadow:
                  previewOpt.rarity === 4 && !previewOpt.isCharacterLeader
                    ? 'none'
                    : 'auto',
              }}
            >
              {getOptionDisplayName(previewOpt)}
            </h2>
            <div
              className="card-list-container"
              style={{ maxHeight: '50vh', overflowY: 'auto' }}
            >
              <div className="card-list-grid-3col" style={{ padding: '10px' }}>
                {(() => {
                  const grouped = {};
                  previewOpt.deck.forEach((cardId) => {
                    if (!grouped[cardId]) grouped[cardId] = 0;
                    grouped[cardId]++;
                  });

                  return Object.keys(grouped).map((cardId) => {
                    const count = grouped[cardId];
                    const template = CARD_MASTER?.find((m) => m.id === cardId);
                    if (!template) return null;

                    const displayCard = { ...template, owner: 'red' };
                    const imgUrl = getCardImgUrl
                      ? getCardImgUrl(displayCard, true)
                      : '';
                    const rarityClass = displayCard.rarity
                      ? ` rarity-${displayCard.rarity}`
                      : '';
                    return (
                      <div
                        key={cardId}
                        className="deck-card-item gallery-card-wrapper"
                        onClick={() =>
                          window.openCardPreview &&
                          window.openCardPreview(displayCard)
                        }
                      >
                        <div className={`card red${rarityClass}`}>
                          <div
                            className="card-bg"
                            style={{ backgroundImage: `url('${imgUrl}')` }}
                          ></div>
                          <div
                            className="card-power"
                            style={{
                              fontSize: '1.4rem',
                              bottom: 0,
                              right: '4px',
                            }}
                          >
                            {displayCard.power}
                          </div>
                          {window.renderSkillTag && (
                            <div
                              dangerouslySetInnerHTML={{
                                __html: window.renderSkillTag(
                                  displayCard,
                                  false
                                ),
                              }}
                            ></div>
                          )}
                          <div
                            style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              background: 'rgba(0,0,0,0.85)',
                              color: '#facc15',
                              padding: '1px 6px',
                              borderRadius: '10px',
                              fontWeight: 'bold',
                              fontSize: '0.75rem',
                              zIndex: 6,
                              border: '1px solid #facc15',
                            }}
                          >
                            x{count}
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                width: '100%',
                marginTop: '20px',
              }}
            >
              <button
                className="btn"
                style={{
                  background: '#475569',
                  margin: 0,
                  padding: '8px',
                  fontSize: '1rem',
                }}
                onClick={() => {
                  playSound(SOUNDS.seClick);
                  if (
                    window.showSkillConfirmModalReact &&
                    previewOpt.originalData &&
                    previewOpt.originalData.leaderSkill
                  ) {
                    window.showSkillConfirmModalReact({
                      skill: previewOpt.originalData.leaderSkill,
                      statusText: '',
                      color: '#94a3b8',
                      canExecute: false,
                    });
                  }
                }}
              >
                {t('common:terms.leaderSkill')}
              </button>
              <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                <button
                  className="btn"
                  style={{ flex: 1, background: '#475569', margin: 0 }}
                  onClick={(e) => {
                    playSound(SOUNDS.seClick);
                    handleCancel(e);
                  }}
                >
                  {t('common:actions.back')}
                </button>
                <button
                  className="btn"
                  style={{
                    flex: 1,
                    background: 'linear-gradient(45deg, #3b82f6, #1d4ed8)',
                    margin: 0,
                  }}
                  onClick={handleConfirm}
                >
                  {t('common:actions.confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OpponentSelect() {
  const { t } = useI18n();
  const rawConf = GameState.playerConfig || {};
  const charId =
    rawConf.id || rawConf.leaderCardId || rawConf.charId || 'android';
  const pConf = hydratePlayerConfig(charId, rawConf, GameState.playerSkins);
  const pConfDisplayName =
    getLocalizedLeaderDisplayNameInfo(
      pConf,
      GameState.playerSkins?.[pConf.id] || 'default'
    ).fullName || pConf.name;

  const opps = (GameState.dungeonOpponents || [])
    .map(hydrateDungeonOpponent)
    .filter(Boolean);

  const handleSelect = (idx) => {
    const oppDisplayName =
      getLocalizedLeaderDisplayNameInfo(opps[idx], 'default').fullName ||
      opps[idx].name;
    showConfirmModal(
      t('modes:dungeon.challengeOpponentConfirm', { name: oppDisplayName }),
      () => {
        startDungeonBattle(idx);
      }
    );
  };

  const handleCheckPocket = () => {
    if (window.showEnemyDeckModal) {
      window.showEnemyDeckModal(
        GameState.dungeonCards,
        t('modes:commonMenu.checkOwnedCards'),
        pConf?.leaderSkill,
        { isPlayerDeck: true }
      );
    }
  };

  const handleCheckDeck = () => {
    if (window.showEnemyDeckModal) {
      const currentDeck = GameState.playerDeckSelection
        ? GameState.playerDeckSelection.filter(Boolean)
        : GameState.dungeonCards.slice(0, 20);
      window.showEnemyDeckModal(
        currentDeck,
        t('modes:commonMenu.checkDeck'),
        pConf?.leaderSkill,
        {
          isPlayerDeck: true,
        }
      );
    }
  };

  const pCurrentHp =
    GameState.dungeonPlayerHP !== undefined ? GameState.dungeonPlayerHP : 20;
  const pMaxHp = 20;

  const getEnemyHp = (r) => {
    const rarity = r || 4;
    return rarity === 1 ? 10 : rarity === 2 ? 15 : 20;
  };

  return (
    <div style={{ color: '#fff', textAlign: 'center' }}>
      <div
        style={{
          background: 'rgba(234, 179, 8, 0.15)',
          padding: '12px',
          borderRadius: '12px',
          marginBottom: '20px',
          border: '1px solid rgba(250, 204, 21, 0.3)',
        }}
      >
        <div
          style={{ color: '#facc15', fontWeight: 'bold', marginBottom: '5px' }}
        >
          {t('modes:dungeon.currentFloor', {
            floor: GameState.dungeonWinStreak + 1,
          })}
        </div>
        <div style={{ fontSize: '0.9rem', color: '#94a3b8' }}>
          {t('modes:dungeon.maxFloor', {
            floor: GameState.dungeonMaxWinStreak + 1,
          })}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            fontSize: '0.9rem',
            color: '#cbd5e1',
            marginBottom: '8px',
            fontWeight: 'bold',
          }}
        >
          {t('modes:commonMenu.currentLeader')}
        </div>
        <div
          className={pConf.rarity === 4 ? 'rarity-4-border' : ''}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            background: 'rgba(15, 23, 42, 0.8)',
            padding: '10px 20px',
            borderRadius: '12px',
            border: `2px solid ${getRarityColor(pConf.rarity)}`,
            minWidth: '250px',
          }}
        >
          <div
            className={pConf.rarity === 4 ? 'rarity-4-border' : ''}
            style={{
              width: '50px',
              height: '50px',
              borderRadius: '50%',
              overflow: 'hidden',
              border: `2px solid ${getRarityColor(pConf.rarity)}`,
            }}
          >
            <img
              src={pConf.icon || pConf.image}
              alt={pConfDisplayName}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '50%',
              }}
            />
          </div>
          <div style={{ textAlign: 'left' }}>
            <div
              className={pConf.rarity === 4 ? 'rarity-4-text' : ''}
              style={{
                fontWeight: 'bold',
                color: getRarityColor(pConf.rarity),
                fontSize: '1.1rem',
              }}
            >
              {pConfDisplayName}
            </div>
            <div
              style={{
                fontSize: '1.1rem',
                color: pCurrentHp <= 5 ? '#ef4444' : '#f8fafc',
                fontWeight: 'bold',
                marginTop: '2px',
              }}
            >
              HP: {pCurrentHp} / {pMaxHp}
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          gap: '10px',
          justifyContent: 'center',
          marginBottom: '20px',
        }}
      >
        <button
          className="btn"
          style={{
            padding: '8px 12px',
            fontSize: '0.8rem',
            width: 'auto',
            background: '#475569',
          }}
          onClick={handleCheckPocket}
        >
          {t('modes:commonMenu.checkOwnedCards')}
        </button>
        <button
          className="btn"
          style={{
            padding: '8px 12px',
            fontSize: '0.8rem',
            width: 'auto',
            background: 'linear-gradient(45deg, #3b82f6, #1d4ed8)',
          }}
          onClick={handleCheckDeck}
        >
          {t('modes:commonMenu.checkDeck')}
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          alignItems: 'center',
        }}
      >
        {opps.map((e, i) => {
          const oppDisplayName =
            getLocalizedLeaderDisplayNameInfo(e, 'default').fullName || e.name;
          return (
            <div
              key={i}
              className={`dungeon-opponent-card ${e.rarity === 4 ? 'rarity-4-border' : ''}`}
              onClick={() => handleSelect(i)}
              style={{
                background: '#1e293b',
                border: `2px solid ${getRarityColor(e.rarity)}`,
                borderRadius: '12px',
                padding: '15px',
                width: '100%',
                maxWidth: '400px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '15px',
              }}
            >
              <div
                className={e.rarity === 4 ? 'rarity-4-border' : ''}
                style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  overflow: 'hidden',
                  border: `3px solid ${getRarityColor(e.rarity)}`,
                  boxShadow: `0 0 10px ${getRarityColor(e.rarity)}`,
                }}
              >
                <img
                  src={e.image}
                  alt={oppDisplayName}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '50%',
                  }}
                />
              </div>
              <div style={{ textAlign: 'left', flex: 1 }}>
                <div
                  className={e.rarity === 4 ? 'rarity-4-text' : ''}
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 'bold',
                    color: getRarityColor(e.rarity),
                  }}
                >
                  {oppDisplayName}
                </div>
                <div
                  style={{
                    fontSize: '0.9rem',
                    color: '#cbd5e1',
                    marginTop: '4px',
                    fontWeight: 'bold',
                  }}
                >
                  HP: {getEnemyHp(e.rarity)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RewardSelect() {
  const { t } = useI18n();
  const rawConf = GameState.playerConfig || {};
  const charId =
    rawConf.id || rawConf.leaderCardId || rawConf.charId || 'android';
  const pConf = hydratePlayerConfig(charId, rawConf, GameState.playerSkins);

  const uniqueCards = useMemo(() => {
    let deck = GameState.enemyConfig?.dungeonDeck;
    if (!deck || deck.length === 0) {
      // 既に空デッキ(0枚)のセーブデータが書き込まれてしまっている場合の強力な救済・フェイルセーフ
      deck = resolveDungeonDeck(
        GameState.enemyConfig?.leaderCardId,
        GameState.enemyConfig?.fixedAiLevel || DEFAULT_DUNGEON_AI_LEVEL
      );
    }
    return [...new Set(deck || [])];
  }, []);

  const handleSelect = (id) => {
    const c = CARD_MASTER.find((m) => m.id === id);
    if (!c) {
      console.error(`カードが見つかりません: ${id}`);
      return;
    }
    showConfirmModal(
      t('modes:dungeon.obtainCardConfirm', { name: getCardName(c) }),
      () => {
        selectRewardCard(id);
      }
    );
  };

  const handleCheckPocket = () => {
    playSound(SOUNDS.seClick);
    if (window.showEnemyDeckModal) {
      window.showEnemyDeckModal(
        GameState.dungeonCards,
        t('modes:commonMenu.checkOwnedCards'),
        pConf?.leaderSkill,
        { isPlayerDeck: true }
      );
    }
  };

  const handleCheckDeck = () => {
    playSound(SOUNDS.seClick);
    if (window.showEnemyDeckModal) {
      const currentDeck = GameState.playerDeckSelection
        ? GameState.playerDeckSelection.filter(Boolean)
        : GameState.dungeonCards.slice(0, 20);
      window.showEnemyDeckModal(
        currentDeck,
        t('modes:commonMenu.checkDeck'),
        pConf?.leaderSkill,
        {
          isPlayerDeck: true,
        }
      );
    }
  };

  const enemy = GameState.enemyConfig;
  const enemyDisplayName = enemy
    ? getLocalizedLeaderDisplayNameInfo(enemy, 'default').fullName || enemy.name
    : '';

  return (
    <div
      id="screen-reward"
      style={{
        color: '#fff',
        textAlign: 'center',
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {enemy && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            marginBottom: '5px',
            marginTop: '10px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '50%',
              overflow: 'hidden',
              border: '3px solid #64748b',
              marginBottom: '5px',
            }}
          >
            <img
              src={enemy.image}
              alt={enemyDisplayName}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
          <div style={{ fontSize: '1.1rem', fontWeight: 'bold' }}>
            {t('modes:dungeon.enemyDeckTitle', { name: enemyDisplayName })}
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          gap: '10px',
          justifyContent: 'center',
          marginBottom: '10px',
          flexShrink: 0,
        }}
      >
        <button
          className="btn"
          style={{
            padding: '8px 12px',
            fontSize: '0.8rem',
            width: 'auto',
            background: '#475569',
            margin: 0,
          }}
          onClick={handleCheckPocket}
        >
          {t('modes:commonMenu.checkOwnedCards')}
        </button>
        <button
          className="btn"
          style={{
            padding: '8px 12px',
            fontSize: '0.8rem',
            width: 'auto',
            background: 'linear-gradient(45deg, #3b82f6, #1d4ed8)',
            margin: 0,
          }}
          onClick={handleCheckDeck}
        >
          {t('modes:commonMenu.checkDeck')}
        </button>
      </div>

      <p
        style={{
          marginBottom: '10px',
          fontSize: '0.85rem',
          color: '#cbd5e1',
          flexShrink: 0,
        }}
      >
        {t('modes:dungeon.rewardPrompt')}
      </p>

      <div
        style={{
          background: 'rgba(15, 23, 42, 0.6)',
          border: '1px solid #475569',
          borderRadius: '8px',
          padding: '15px 5px',
          margin: '0 auto',
          maxWidth: '380px',
          width: '100%',
          boxSizing: 'border-box',
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '15px 5px',
            justifyItems: 'center',
            width: '100%',
          }}
        >
          {uniqueCards.map((id) => {
            const ownedCount = GameState.dungeonCards
              ? GameState.dungeonCards.filter((c) => c === id).length
              : 0;
            const isMaxLimit = ownedCount >= 4;
            return (
              <div
                key={id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '5px',
                  filter: isMaxLimit ? 'brightness(0.5)' : 'none',
                  opacity: isMaxLimit ? 0.7 : 1,
                }}
              >
                <DungeonMiniCard
                  id={id}
                  onClick={() => handleSelect(id)}
                  showCount={false}
                  scale={1.2}
                />
                <div
                  style={{
                    fontSize: '11px',
                    color: '#cbd5e1',
                    width: '70px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {getCardName(id)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
