import { useI18n } from '../../i18n/index.js';
import { getBattleMissionName } from '../../i18n/masterAccessors.js';
import { GameState } from '../../state/gameState.js';
import { BATTLE_PHASE } from '../../game/battle/phases/phaseTypes.js';
import {
  CHALLENGE_MISSIONS,
  MISSION_POINTS_PER_PACK,
  MISSION_MAX_PACKS,
} from '../../utils/constants/missions.js';
import { SOUNDS } from '../../utils/sounds.js';
import { playSound } from '../../utils/gameUtils.js';
import { evaluateMission } from '../../game/missionLogic.js';

/**
 * バトルボーナス（達成条件と獲得ポイント）一覧モーダルコンポーネント。
 *
 * @param {object} props - コンポーネント引数
 * @param {Function} props.onClose - モーダルを閉じるコールバック
 * @returns {import('react').ReactElement} モーダル要素
 */
export default function MissionListModal({ onClose }) {
  const { t } = useI18n();
  // battlePhaseは戦闘終了後もリセットされないため、isBattleEndedも合わせて確認する
  // （そうしないと前回のバトルの達成状況が次のバトル開始前まで残ってしまう）
  const isInBattle =
    GameState.battlePhase &&
    GameState.battlePhase !== BATTLE_PHASE.INIT &&
    !GameState.isBattleEnded;

  const handleClose = () => {
    playSound(SOUNDS.seClick);
    if (onClose) onClose();
  };

  return (
    <div
      className="modal-overlay"
      style={{ zIndex: 3000, display: 'flex' }}
      onClick={handleClose}
    >
      <div
        className="skill-modal-box modal-pop-animation mission-list-box"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mission-list-title">{t('battle:missions.listTitle')}</h2>

        <div className="card-list-container mission-list-scroll">
          {CHALLENGE_MISSIONS.map((m) => ({
            ...m,
            isAchieved:
              isInBattle &&
              m.timing === 'instant' &&
              evaluateMission(m.id, GameState),
          }))
            .sort((a, b) => (b.isAchieved ? 1 : 0) - (a.isAchieved ? 1 : 0))
            .map((m) => (
              <div
                key={m.id}
                className={`mission-row${m.isAchieved ? ' achieved' : ''}`}
              >
                <span className="mission-row-name">
                  {getBattleMissionName(m)}
                </span>
                <div className="mission-row-status">
                  {m.isAchieved && (
                    <span className="mission-clear-text">CLEAR!</span>
                  )}
                  <span className="mission-row-points">
                    {t('battle:missions.pointsFormat', {
                      points: m.points || 1,
                    })}
                  </span>
                </div>
              </div>
            ))}
        </div>

        <div className="mission-list-note">
          {t('battle:missions.notePerPack', {
            points: MISSION_POINTS_PER_PACK,
          })}
          <br />
          {t('battle:missions.noteMaxPacks', { max: MISSION_MAX_PACKS })}
        </div>

        <button className="btn mission-list-close-btn" onClick={handleClose}>
          {t('common:actions.close')}
        </button>
      </div>

      <style>{`
        .mission-list-box {
          width: 95%;
          max-width: 440px;
          max-height: 92vh;
          max-height: 92dvh;
          padding: 16px 14px;
          overflow: hidden;
        }
        .mission-list-title {
          color: #facc15;
          margin: 0 0 12px;
          width: 100%;
          text-align: center;
          font-size: clamp(1.1rem, 4.5vw, 1.35rem);
          flex-shrink: 0;
        }
        .mission-list-scroll {
          display: flex;
          flex-direction: column;
          gap: 8px;
          width: 100%;
          flex: 1 1 auto;
          min-height: 140px;
          height: auto;
          max-height: 55vh;
          max-height: 55dvh;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 8px 6px;
          margin: 0;
        }
        .mission-row {
          background: rgba(255, 255, 255, 0.05);
          border-left: 3px solid #64748b;
          padding: 10px;
          border-radius: 4px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }
        .mission-row.achieved {
          background: rgba(34, 197, 94, 0.15);
          border-left-color: #22c55e;
        }
        .mission-row-name {
          color: #cbd5e1;
          font-size: clamp(0.8rem, 3.4vw, 0.9rem);
          line-height: 1.35;
          flex: 1 1 auto;
          min-width: 0;
          overflow-wrap: break-word;
        }
        .mission-row.achieved .mission-row-name {
          color: #fff;
          font-weight: bold;
        }
        .mission-row-status {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          flex-shrink: 0;
        }
        .mission-clear-text {
          color: #22c55e;
          font-size: 0.9rem;
          font-weight: 900;
          white-space: nowrap;
          text-shadow: 0 0 8px rgba(34, 197, 94, 0.5);
        }
        .mission-row-points {
          color: #fbbf24;
          font-size: 0.85rem;
          font-weight: 700;
          white-space: nowrap;
          text-align: right;
          flex-shrink: 0;
        }
        .mission-list-note {
          margin-top: 12px;
          color: #94a3b8;
          font-size: 0.82rem;
          line-height: 1.4;
          text-align: center;
          flex-shrink: 0;
        }
        .mission-list-close-btn {
          margin-top: 10px;
          margin-bottom: 0;
          width: 100%;
          flex-shrink: 0;
        }
      `}</style>
    </div>
  );
}
