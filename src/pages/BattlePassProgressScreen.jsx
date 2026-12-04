/**
 * Mini Card Battle - バトルパス達成状況画面
 *
 * 選択されたバトルパスの蓄積ポイント、進行中設定、および15段階の達成レベル進捗を表示します。
 * 「運命の邂逅」の達成状況画面のUIデザインを踏襲しています。
 */

import { useEffect, useState } from 'react';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useEasterEgg } from '../hooks/useEasterEgg.js';
import { useI18n } from '../i18n/index.js';
import { getBattlePassName } from '../i18n/masterAccessors.js';
import {
  showCommonPointsAcquisitionModal,
  showIconAcquisitionModal,
  showItemAcquisitionModal,
  showPlaymatAcquisitionModal,
  showPremiumAcquisitionModal,
  showSkinAcquisitionModal,
} from '../services/uiGallery.js';
import { showBattlePassMenu } from '../services/uiMainCore.js';
import {
  showAlertModal,
  showBattlePassSyncModal,
  showConfirmModal,
} from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import {
  BATTLE_PASS_MASTER,
  checkIsBattlePassUnlocked,
  claimLevelReward,
  getBattlePassById,
  getBattlePassClaimedLevels,
  getBattlePassPoints,
  getSelectedBattlePassId,
  getUnallocatedQuickRating,
  setBattlePassLevelClaimed,
  setSelectedBattlePass,
  unlockAllBattlePass,
} from '../utils/constants/battlePass.js';
import { playSound } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/**
 * バトルパス達成状況画面コンポーネント
 * @returns {import('react').ReactElement} バトルパス達成状況画面
 */
export default function BattlePassProgressScreen() {
  const { t, isEn } = useI18n();
  // 現在閲覧中のバトルパスID（未設定の場合はvol1）
  const [activePassId, setActivePassId] = useState(
    () => GameState?.activeBattlePassId || 'battle_pass_vol1'
  );
  const passData = getBattlePassById(activePassId) || BATTLE_PASS_MASTER[0];
  const passDisplayName = getBattlePassName(passData);

  const [currentPoints, setCurrentPoints] = useState(() =>
    getBattlePassPoints(activePassId)
  );
  const [claimedLevels, setClaimedLevels] = useState(() =>
    getBattlePassClaimedLevels(activePassId)
  );
  const [selectedPassId, setSelectedPassId] = useState(() =>
    getSelectedBattlePassId()
  );

  // 画面アクティブ時などに表示対象パスID・最新ポイント・進行中設定・受取済み状況を再取得
  useEffect(() => {
    /**
     * 表示中のバトルパス状態を最新化する内部ハンドラ
     * @returns {void}
     */
    const handleRefresh = () => {
      const nextPassId = GameState?.activeBattlePassId || 'battle_pass_vol1';
      setActivePassId(nextPassId);
      setSelectedPassId(getSelectedBattlePassId());
      setCurrentPoints(getBattlePassPoints(nextPassId));
      setClaimedLevels(getBattlePassClaimedLevels(nextPassId));
    };

    window.addEventListener('focus', handleRefresh);
    const screen = document.getElementById('screen-battle-pass-progress');
    let observer = null;
    if (screen) {
      observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (
            mutation.attributeName === 'class' &&
            screen.classList.contains('active')
          ) {
            handleRefresh();
          }
        });
      });
      observer.observe(screen, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    return () => {
      window.removeEventListener('focus', handleRefresh);
      observer?.disconnect();
    };
  }, []);

  /**
   * バトルパスの全レベル達成を実行し、ポイントと受取状況を更新する内部ヘルパー
   * @returns {void}
   */
  const executeUnlockAll = () => {
    const res = unlockAllBattlePass(activePassId);
    setCurrentPoints(res.currentPoints);
    setClaimedLevels(res.claimedLevels);
    setSelectedPassId(getSelectedBattlePassId());
    playSound?.(SOUNDS?.sePowerUp || SOUNDS?.seClick);
    showAlertModal?.(t('modes:battlePass.debugUnlockDone'));
  };

  /**
   * デバッグ・イースターエッグによるバトルパス全レベル達成確認ダイアログの表示ハンドラ
   * （開発環境限定: import.meta.env.DEV のみ動作）
   * タイトルやヘッダーを10回クリックすることで確認ダイアログを表示し、
   * 確定後に全レベルを達成状態にします。
   *
   * @returns {void}
   */
  const handleDebugUnlockAll = () => {
    // 本番環境では絶対に実行されないよう環境ガード
    if (!import.meta.env.DEV) return;

    showConfirmModal(
      t('modes:battlePass.debugUnlockConfirm'),
      executeUnlockAll
    );
  };

  // 10回クリックで全解放（開発環境のみ発動。本番環境では Infinity となり発動不可）
  const handleTitleClick = useEasterEgg(handleDebugUnlockAll);

  /**
   * 閲覧中のバトルパスを「進行中」に設定し、未同期レートを同期して説明モーダルを表示するハンドラ
   * @returns {void}
   */
  const handleSetActivePass = () => {
    const res = setSelectedBattlePass(activePassId);
    if (!res.success) return;

    playSound?.(SOUNDS?.sePowerUp || SOUNDS?.seClick);
    setSelectedPassId(res.passId);
    setCurrentPoints(res.newPoints);

    showBattlePassSyncModal(passDisplayName, res.syncedPoints, res.newPoints);
  };

  /**
   * バトルパス達成レベルの報酬表示ラベルを現在言語で解決する。
   * 日本語時は正本マスタ（threshold.rewardName）を維持し、英語時は種別・数量に応じて翻訳する。
   *
   * @param {Object} threshold - 達成レベル定義オブジェクト
   * @returns {string} 現在言語の報酬表示名
   */
  const getLevelRewardLabel = (threshold) => {
    if (!isEn) {
      return threshold.rewardName || t('modes:battlePass.rewardPending');
    }
    if (!threshold.rewardType) {
      return t('modes:battlePass.rewardPending');
    }
    if (threshold.rewardType === 'common_points') {
      return t('modes:battlePass.rewardCommonPoints', {
        count: threshold.count || 20,
      });
    }
    if (threshold.rewardType === 'shine_ticket') {
      return t('exchange:shineTicket.name');
    }
    return t(`exchange:itemTypes.${threshold.rewardType}`, {
      defaultValue: threshold.rewardName || t('modes:battlePass.rewardPending'),
    });
  };

  /**
   * 個別達成レベルの報酬受取処理
   * @param {Object} threshold - 達成レベル定義オブジェクト
   * @returns {void}
   */
  const handleClaimReward = (threshold) => {
    if (!threshold.rewardType || claimedLevels.includes(threshold.level))
      return;

    claimLevelReward(threshold);
    const next = setBattlePassLevelClaimed(activePassId, threshold.level);
    setClaimedLevels(next);
    playSound?.(SOUNDS?.sePowerUp || SOUNDS?.seClick);

    if (threshold.rewardType === 'skin') {
      showSkinAcquisitionModal?.(
        threshold.rewardDisplayName,
        threshold.rewardId
      );
    } else if (threshold.rewardType === 'playmat') {
      showPlaymatAcquisitionModal?.(
        threshold.rewardDisplayName,
        threshold.rewardId
      );
    } else if (threshold.rewardType === 'icon') {
      showIconAcquisitionModal?.(
        threshold.rewardDisplayName,
        threshold.rewardId
      );
    } else if (threshold.rewardType === 'shine_ticket') {
      showItemAcquisitionModal?.(
        t('exchange:shineTicket.name'),
        threshold.count || 1,
        {
          itemType: 'shine_ticket',
          title: t('modes:battlePass.rewardModalTitle'),
          description: t('modes:battlePass.rewardShineDesc'),
          iconEmoji: '🎟️',
        }
      );
    } else if (threshold.rewardType === 'premium') {
      showPremiumAcquisitionModal?.(threshold.rewardId);
    } else if (threshold.rewardType === 'common_points') {
      showCommonPointsAcquisitionModal?.(threshold.count || 20, {
        title: t('modes:battlePass.rewardModalTitle'),
        message: t('modes:battlePass.rewardCommonPointsMessage', {
          count: threshold.count || 20,
        }),
      });
    }
  };

  const maxPoints = passData?.maxPoints || 150;
  const isCompleted = currentPoints >= maxPoints;
  const isSelected = selectedPassId === activePassId;
  const isUnlocked = checkIsBattlePassUnlocked(activePassId);
  const unallocatedRating = getUnallocatedQuickRating();
  const overallPercentage = Math.min(
    100,
    Math.round((currentPoints / maxPoints) * 100)
  );

  return (
    <ScreenLayout
      id="screen-battle-pass-progress"
      title={t('modes:battlePass.progressTitle', { name: passDisplayName })}
      titleColor="#f59e0b"
      titleGlow={true}
      backgroundImage="background_online.webp"
      onBackClick={() => showBattlePassMenu?.()}
      showBackButton={true}
      backHasBorder={true}
      onTitleClick={import.meta.env.DEV ? handleTitleClick : undefined}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '12px',
          padding: '0 16px',
          boxSizing: 'border-box',
        }}
      >
        {/* 全体サマリー枠 */}
        <div
          style={{
            width: '100%',
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid #334155',
            borderRadius: '12px',
            padding: '16px',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '8px',
            }}
          >
            <span
              onClick={import.meta.env.DEV ? handleTitleClick : undefined}
              style={{
                fontSize: '1rem',
                fontWeight: 'bold',
                color: '#f8fafc',
                cursor: import.meta.env.DEV ? 'pointer' : 'default',
                userSelect: 'none',
              }}
              title={
                import.meta.env.DEV
                  ? t('modes:battlePass.devUnlockTooltip')
                  : undefined
              }
            >
              {t('modes:battlePass.totalPointsLabel')}
            </span>
            <span
              style={{
                fontSize: '1.25rem',
                fontWeight: 'bold',
                color: '#facc15',
                textShadow: '0 0 10px rgba(250, 204, 21, 0.4)',
              }}
            >
              {currentPoints} / {maxPoints} Pt
            </span>
          </div>

          {/* 全体プログレスバー */}
          <div
            style={{
              width: '100%',
              background: '#0f172a',
              borderRadius: '6px',
              height: '14px',
              overflow: 'hidden',
              border: '1px solid #334155',
              marginBottom: '10px',
            }}
          >
            <div
              style={{
                width: `${overallPercentage}%`,
                height: '100%',
                background:
                  overallPercentage >= 100
                    ? '#10b981'
                    : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>

          <p
            style={{
              fontSize: '0.8rem',
              color: '#94a3b8',
              margin: 0,
              lineHeight: 1.4,
              textAlign: 'center',
            }}
          >
            {t('modes:battlePass.quickMatchHint')}
          </p>

          {isUnlocked && (
            <div
              style={{
                marginTop: '10px',
                paddingTop: '10px',
                borderTop: '1px solid #1e293b',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                {t('modes:battlePass.unallocatedRating')}{' '}
                <strong
                  style={{
                    color: unallocatedRating > 0 ? '#facc15' : '#94a3b8',
                  }}
                >
                  {unallocatedRating} Pt
                </strong>
              </span>

              {isSelected ? (
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 'bold',
                    color: '#34d399',
                  }}
                >
                  {t('modes:battlePass.activeStatusText')}
                </span>
              ) : isCompleted ? (
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 'bold',
                    color: '#10b981',
                  }}
                >
                  {t('modes:battlePass.allClearedText')}
                </span>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={handleSetActivePass}
                  style={{
                    padding: '5px 14px',
                    fontSize: '0.78rem',
                    fontWeight: 'bold',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    color: '#000000',
                    borderRadius: '6px',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(245, 158, 11, 0.35)',
                  }}
                >
                  {t('modes:battlePass.setActiveButton')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 達成レベル一覧（15段階） */}
        <div
          style={{
            width: '100%',
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid #334155',
            borderRadius: '12px',
            padding: '12px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              color: '#cbd5e1',
              fontWeight: 'bold',
              fontSize: '0.95rem',
              marginBottom: '10px',
              padding: '0 4px',
            }}
          >
            <span>{t('modes:battlePass.achievementLevelsTitle')}</span>
            <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
              {t('modes:battlePass.totalStages', {
                count: passData?.levels?.length || 10,
              })}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              maxHeight: '420px',
              overflowY: 'auto',
              paddingRight: '4px',
            }}
          >
            {passData?.levels?.map((threshold) => {
              const isCleared = currentPoints >= threshold.points;
              const levelProgress = Math.min(
                100,
                Math.round((currentPoints / threshold.points) * 100)
              );

              const bgColor = isCleared
                ? 'rgba(16, 185, 129, 0.15)'
                : 'rgba(0, 0, 0, 0.45)';
              const borderColor = isCleared ? '#10b981' : '#334155';
              const titleColor = isCleared ? '#34d399' : '#f8fafc';

              return (
                <div
                  key={threshold.level}
                  style={{
                    background: bgColor,
                    border: `1px solid ${borderColor}`,
                    borderRadius: '8px',
                    padding: '10px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    flexShrink: 0,
                    boxShadow: isCleared
                      ? '0 0 8px rgba(16, 185, 129, 0.15)'
                      : 'none',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '6px',
                    }}
                  >
                    <span
                      style={{
                        color: titleColor,
                        fontWeight: 'bold',
                        fontSize: '0.95rem',
                      }}
                    >
                      {t('modes:battlePass.levelRequirement', {
                        level: threshold.level,
                        points: threshold.points,
                      })}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: '#facc15' }}>
                      {t('modes:commonMenu.rewardLabel')}{' '}
                      {getLevelRewardLabel(threshold)}
                    </span>
                  </div>

                  {/* レベルごとのプログレスバー */}
                  <div
                    style={{
                      width: '100%',
                      background: '#0f172a',
                      borderRadius: '4px',
                      height: '10px',
                      marginBottom: '6px',
                      overflow: 'hidden',
                      border: '1px solid #334155',
                    }}
                  >
                    <div
                      style={{
                        width: `${levelProgress}%`,
                        height: '100%',
                        background: isCleared ? '#10b981' : '#3b82f6',
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                      {t('modes:battlePass.progressShort', {
                        current: Math.min(currentPoints, threshold.points),
                        target: threshold.points,
                      })}
                    </span>

                    {threshold.rewardType ? (
                      claimedLevels.includes(threshold.level) ? (
                        <span
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 'bold',
                            color: '#94a3b8',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('modes:commonMenu.claimed')}
                        </span>
                      ) : (
                        <button
                          className="btn"
                          disabled={!isCleared}
                          onClick={() => handleClaimReward(threshold)}
                          style={{
                            padding: '3px 12px',
                            fontSize: '0.75rem',
                            fontWeight: 'bold',
                            background: isCleared
                              ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                              : '#334155',
                            color: isCleared ? '#000000' : '#64748b',
                            borderRadius: '6px',
                            border: 'none',
                            cursor: isCleared ? 'pointer' : 'default',
                            boxShadow: isCleared
                              ? '0 2px 6px rgba(245, 158, 11, 0.4)'
                              : 'none',
                          }}
                        >
                          {t('modes:commonMenu.claimShort')}
                        </button>
                      )
                    ) : (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 'bold',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: isCleared
                            ? 'rgba(16, 185, 129, 0.25)'
                            : 'rgba(100, 116, 139, 0.2)',
                          color: isCleared ? '#34d399' : '#94a3b8',
                          border: `1px solid ${isCleared ? '#10b981' : '#475569'}`,
                        }}
                      >
                        {isCleared
                          ? t('modes:commonMenu.achieved')
                          : t('modes:commonMenu.notAchieved')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}
