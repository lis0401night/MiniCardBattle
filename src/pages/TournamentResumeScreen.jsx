import { useEffect, useMemo, useRef, useState } from 'react';
import BackButton from '../components/BackButton.jsx';
import {
  clearTournamentSave,
  loadTournamentProgress,
  readTournamentSaveData,
} from '../game/tournament.js';
import { useI18n } from '../i18n/index.js';
import {
  formatPlayerDisplayName,
  getLocalizedLeaderDisplayNameInfo,
} from '../i18n/masterAccessors.js';
import { showAlertModal, showConfirmModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import { savePointsToServer } from '../utils/apiUtils.js';
import {
  CHARACTERS,
  getIconFramePath,
  getSkinImage,
} from '../utils/constants/characters.js';
import {
  DEFAULT_PLAYER_NAME,
  TOURNAMENT_POINTS_KEY,
  TOURNAMENT_TOTAL_POINTS_KEY,
  appendVersionQuery,
} from '../utils/constants/config.js';
import { reportStorageFailure } from '../utils/errorReporter.js';
import { playSound, switchScreen } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/**
 * トーナメントの決勝ラウンド数（全4回戦）
 */
const TOURNAMENT_FINAL_ROUND = 4;

/**
 * キャラクターのレアリティに応じたボーダー・テキスト色を取得する
 *
 * @param {number} rarity - レアリティ数値（1: Bronze, 2: Silver, 3: Gold, 4: Legend）
 * @returns {string} カラーコード（HEX文字列）
 */
const getRarityColor = (rarity) => {
  switch (rarity) {
    case 1:
      return '#b45309'; // Bronze
    case 2:
      return '#94a3b8'; // Silver
    case 3:
      return '#facc15'; // Gold
    case 4:
      return '#c084fc'; // Legend
    default:
      return '#475569';
  }
};

/**
 * トーナメントの勝利数に応じた獲得大会ポイント一覧（0勝: 0pt, 1勝: 1pt, 2勝: 3pt, 3勝: 6pt, 4勝(全勝): 10pt）
 */
const TOURNAMENT_WIN_POINTS_MAP = [0, 1, 3, 6, 10];

/**
 * トーナメント中断データの再開・結果確認画面コンポーネント
 *
 * 保存されたトーナメント進行状況（ラウンド数、勝敗、使用リーダー等）を表示し、
 * バトル再開・リタイア（ポイント獲得）・デッキ確認の各操作を提供する。
 *
 * @returns {JSX.Element} トーナメント再開画面要素
 */
export default function TournamentResumeScreen() {
  const { t } = useI18n();
  // リタイア確定処理の二重実行（連打による大会ポイント二重加算）を防ぐフラグ
  const isRetiringRef = useRef(false);

  // 破損データ検知時の自動クリアや削除未確認の再検証は副作用を伴うため、描画中ではなく useEffect で実行する
  const [saveData, setSaveData] = useState(null);
  const [isSaveLoaded, setIsSaveLoaded] = useState(false);

  useEffect(() => {
    setSaveData(readTournamentSaveData());
    setIsSaveLoaded(true);
  }, []);

  const tState = saveData?.tournament;
  const pConf = useMemo(() => {
    const rawConf = saveData?.playerConfig || {
      name: formatPlayerDisplayName(DEFAULT_PLAYER_NAME),
      rarity: 4,
      icon: CHARACTERS.android.icon,
    };
    // rawConf.id が 'player' (トーナメント用識別子) の場合は charId や leaderId を優先参照する
    const charId =
      (rawConf.id !== 'player' && CHARACTERS[rawConf.id] ? rawConf.id : null) ||
      rawConf.charId ||
      rawConf.leaderId ||
      'android';
    const charObj = CHARACTERS[charId] || CHARACTERS.android;

    // トーナメントモードでは常に学園スキン（school）を使用する
    let iconSrc =
      getSkinImage(charObj, 'school', 'icon') ||
      getSkinImage(charObj, 'school', 'image') ||
      rawConf.icon ||
      rawConf.image ||
      charObj.icon ||
      charObj.image;

    if (iconSrc) {
      iconSrc = iconSrc.replace(/\.(png|jpg|jpeg|gif)$/i, '.webp');
    }

    // セーブデータの属性消失を防ぎつつ、正しいマスタ情報（leaderSkill等）を上書き展開
    return {
      ...rawConf,
      ...charObj,
      name: rawConf.name || charObj.name,
      charId,
      icon: iconSrc,
      image: iconSrc,
      leaderSkill: charObj.leaderSkill || rawConf.leaderSkill || null,
    };
  }, [saveData]);
  const currentRound = tState?.round || 1;
  // 保存済みトーナメントでは、playerLost は敗退、round が TOURNAMENT_FINAL_ROUND 超過は決勝勝利後を示す。
  // この判定は結果表示と操作可能なボタンを統一する。
  const isPlayerLost = Boolean(tState?.playerLost);
  const isChampion = !isPlayerLost && currentRound > TOURNAMENT_FINAL_ROUND;
  const isFinished = isPlayerLost || currentRound > TOURNAMENT_FINAL_ROUND;

  const pConfDisplayName =
    getLocalizedLeaderDisplayNameInfo(pConf, 'school').fullName || pConf.name;

  /**
   * トーナメント進行データを復元し、対戦またはブラケット画面へ遷移する
   * @returns {void}
   */
  const handleResume = () => {
    playSound(SOUNDS.seClick);
    loadTournamentProgress();
  };

  /**
   * トーナメントをリタイアし、勝利数に応じた大会ポイントを精算して初期化する。
   * 二重実行ガード・サーバー同期・ゲームモード復帰を含めて安全に完了させる。
   * @returns {void}
   */
  const handleRestart = () => {
    if (isRetiringRef.current) return;
    showConfirmModal(t('modes:tournament.retireConfirm'), () => {
      if (isRetiringRef.current) return;
      isRetiringRef.current = true;

      playSound(SOUNDS.seClick);
      const winCount = Math.max(0, currentRound - 1);
      const points =
        TOURNAMENT_WIN_POINTS_MAP[
          Math.min(winCount, TOURNAMENT_WIN_POINTS_MAP.length - 1)
        ] || 0;
      clearTournamentSave();
      // トーナメント終了後、通常モードに戻すためGameStateをリセット（ブラケット終了時と統一）
      GameState.gameMode = 'free';

      if (points > 0) {
        let currentPts =
          parseInt(localStorage.getItem(TOURNAMENT_POINTS_KEY), 10) || 0;
        let totalPts =
          parseInt(localStorage.getItem(TOURNAMENT_TOTAL_POINTS_KEY), 10) || 0;
        currentPts += points;
        totalPts += points;
        try {
          localStorage.setItem(TOURNAMENT_POINTS_KEY, String(currentPts));
          localStorage.setItem(TOURNAMENT_TOTAL_POINTS_KEY, String(totalPts));
        } catch (error) {
          console.error('大会ポイントのローカル保存に失敗しました:', error);
          reportStorageFailure('set', TOURNAMENT_POINTS_KEY, {
            error,
            reason: 'exception',
            expected: String(currentPts),
            screen: 'screen-tournament-resume',
          });
        }

        // サーバーに大会ポイントを同期（keepalive: true により画面遷移後も送信を完了）
        savePointsToServer(
          'update_tournament_points.php',
          currentPts,
          totalPts
        );

        showAlertModal?.(
          t('modes:tournament.retiredAlert', { wins: winCount, points }),
          () => {
            switchScreen('screen-tournament-menu');
          }
        );
      } else {
        switchScreen('screen-tournament-menu');
      }
    });
  };

  /**
   * トーナメントで使用中のプレイヤーデッキ確認モーダルを表示する
   * @returns {void}
   */
  const handleCheckDeck = () => {
    playSound(SOUNDS.seClick);
    if (saveData && saveData.playerConfig) {
      GameState.playerConfig = saveData.playerConfig;
    }
    if (window.showEnemyDeckModal) {
      const savedStr = localStorage.getItem(
        'mini_card_battle_tournament_deck_obj'
      );
      let deck = null;
      if (savedStr) {
        try {
          deck = JSON.parse(savedStr);
        } catch (e) {
          console.error(e);
        }
      }
      if (!deck) {
        deck = GameState.decks?.[GameState.currentDeckIndex] || null;
      }
      if (deck && deck.cards) {
        window.showEnemyDeckModal(
          deck.cards,
          t('modes:commonMenu.checkDeck'),
          pConf.leaderSkill,
          {
            isPlayerDeck: true,
            premiumCards: deck.premiumCards || [],
          }
        );
      } else {
        showAlertModal(t('modes:tournament.deckPreviewUnavailable'));
      }
    }
  };

  if (!isSaveLoaded) {
    return (
      <div
        id="screen-tournament-resume"
        className="screen active"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      />
    );
  }

  if (!saveData) {
    return (
      <div
        id="screen-tournament-resume"
        className="screen active"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <p style={{ color: '#fff' }}>{t('modes:tournament.noSaveData')}</p>
        <button
          className="btn"
          onClick={() => switchScreen('screen-tournament-menu')}
        >
          {t('common:actions.back')}
        </button>
      </div>
    );
  }

  return (
    <div
      id="screen-tournament-resume"
      className="screen active"
      style={{
        backgroundImage: `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_tournament01.webp')}')`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: '40px',
      }}
    >
      <h2
        style={{
          color: '#60a5fa',
          marginBottom: '30px',
          textShadow: '0 0 15px rgba(59, 130, 246, 0.6)',
        }}
      >
        {t('modes:tournament.resumeTitle')}
      </h2>

      <div
        style={{
          background: 'rgba(30, 41, 59, 0.8)',
          padding: '20px',
          borderRadius: '12px',
          border: '1px solid #334155',
          marginBottom: '30px',
          textAlign: 'center',
          color: '#fff',
        }}
      >
        <div style={{ fontSize: '1.2rem', marginBottom: '10px' }}>
          {t('modes:commonMenu.progress')}{' '}
          <span
            style={{
              color: isChampion
                ? '#fbbf24'
                : isPlayerLost
                  ? '#ef4444'
                  : '#facc15',
              fontWeight: 'bold',
            }}
          >
            {isChampion
              ? t('modes:tournament.championClaimable')
              : isPlayerLost
                ? t('modes:tournament.roundLost', {
                    round: Math.min(currentRound, TOURNAMENT_FINAL_ROUND),
                  })
                : t('modes:tournament.roundCurrent', { round: currentRound })}
          </span>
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
            {/* 他モードと統一されたアイコンフレーム付きリーダー表示 */}
            <div className="banner-icon-wrapper" style={{ margin: 0 }}>
              <img
                src={pConf.icon || pConf.image}
                className="banner-icon"
                alt={pConfDisplayName}
              />
              <img
                src={getIconFramePath(pConf.charId || pConf.id || 'android')}
                className="banner-icon-frame"
                alt="frame"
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
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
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
            background: isChampion
              ? 'linear-gradient(45deg, #f59e0b, #d97706)'
              : 'linear-gradient(45deg, #10b981, #059669)',
            padding: '12px',
          }}
          onClick={handleResume}
        >
          {isFinished
            ? t('modes:tournament.checkResultAndClaim')
            : t('modes:commonMenu.resume')}
        </button>
        {!isFinished && (
          <button
            className="btn"
            style={{ width: '220px', background: '#334155', color: '#fff' }}
            onClick={handleRestart}
          >
            {t('modes:commonMenu.retire')}
          </button>
        )}
      </div>

      <BackButton to="screen-tournament-menu" style={{ marginTop: '40px' }} />
    </div>
  );
}
