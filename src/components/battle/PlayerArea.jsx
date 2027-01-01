import { useI18n } from '../../i18n/index.js';
import { resolveBattleLeaderDisplayName } from '../../i18n/masterAccessors.js';
import { GameState } from '../../state/gameState.js';
import {
  getSkinImage,
  getIconFramePath,
  getLeaderNameStyle,
} from '../../utils/constants/characters.js';
import {
  MAX_DISCARD_PREVIEW_COUNT,
  DECK_SIZE,
} from '../../utils/constants/config.js';
import { checkIsTutorialMode } from '../../utils/gameUtils.js';
import DeckIcon from './DeckIcon.jsx';

/**
 * プレイヤー（自分）のステータス表示エリアコンポーネント
 * HP、SP、アイコン、デッキ残数、墓地枚数を表示する
 *
 * @param {Object} props
 * @param {Object} props.playerConfig プレイヤーキャラクター設定データ
 * @param {number} props.playerHP 現在のHP
 * @param {number} props.playerMaxHP 最大HP
 * @param {number} props.deckCount 山札の残り枚数
 * @param {number} [props.maxDeckCount] デッキの最大枚数
 * @param {number} props.dropCount 墓地の枚数
 * @param {number} [props.specialDeckCount=0] 特殊デッキの残り枚数
 * @param {number} props.spCount 現在のSP量
 * @param {number} props.maxSpCount 最大SP量
 * @param {Function} props.onLeaderSkillClick リーダースキル発動ボタンのクリックハンドラ
 * @returns {JSX.Element|null}
 */
export default function PlayerArea({
  playerConfig,
  playerHP,
  playerMaxHP,
  deckCount,
  maxDeckCount = DECK_SIZE,
  dropCount,
  specialDeckCount = 0,
  spCount,
  maxSpCount,
  onLeaderSkillClick,
}) {
  const { t } = useI18n();
  if (!playerConfig) return null;

  // チュートリアル時は常にデフォルトスキンのアイコンを使用する
  const playerSkinId = checkIsTutorialMode()
    ? 'default'
    : GameState.playerSkins?.[playerConfig.id];

  return (
    <div className="hp-area">
      <div className="status-container">
        <div
          className="icon-wrapper"
          id="player-icon-wrap"
          onClick={onLeaderSkillClick}
          style={{ cursor: 'pointer' }}
        >
          <div
            className={`char-icon-bg blue ${playerHP <= 0 ? 'dead' : ''}`}
          ></div>
          <div className={`char-icon-container ${playerHP <= 0 ? 'dead' : ''}`}>
            <img
              id="player-icon"
              className="char-icon"
              src={
                getSkinImage(playerConfig, playerSkinId, 'icon') ||
                playerConfig.icon ||
                playerConfig.image
              }
              alt="player icon"
            />
          </div>
          {/* 敵対勢力（魔族）のリーダーは赤フレーム、それ以外は金フレームを使用 */}
          <img
            src={getIconFramePath(playerConfig.id)}
            className="icon-frame"
            alt="frame"
          />
          <div id="player-sp-orbs" className="sp-orbs">
            {Array.from({ length: maxSpCount }).map((_, i) => (
              <div
                key={`sp-${i}`}
                className={`orb ${i < spCount ? 'filled' : ''}`}
              ></div>
            ))}
          </div>
        </div>
        <div id="player-speech" className="speech-bubble">
          {t('battle:hud.speechDefaultPlayer')}
        </div>
        <div className="player-status">
          {(() => {
            const playerNameText = resolveBattleLeaderDisplayName(
              playerConfig,
              playerSkinId
            );
            const playerNameStyle = getLeaderNameStyle(playerNameText);
            return (
              <div
                className="status-name"
                id="player-name"
                style={{ color: 'var(--color-blue)', ...playerNameStyle }}
              >
                {playerNameText}
              </div>
            );
          })()}
          <div className="hp-bar-bg">
            <div
              className="hp-bar-fill blue"
              id="player-hp-fill"
              style={{
                width: `${playerMaxHP > 0 ? Math.max(0, playerHP / playerMaxHP) * 100 : 0}%`,
              }}
            ></div>
            <div className="hp-text" id="player-hp-text">
              {playerHP} / {playerMaxHP}
            </div>
          </div>
          <div
            id="deck-info"
            className="deck-info"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '6px',
              minWidth: 0,
            }}
          >
            <DeckIcon count={deckCount} max={maxDeckCount} />
            <span
              style={{
                display: 'inline-block',
                fontVariantNumeric: 'tabular-nums',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {t('battle:hud.deckShort', { deck: deckCount })}
            </span>
            <button
              type="button"
              className="action-btn deck-zone-btn"
              onClick={(e) => {
                e.stopPropagation();
                window.showDiscardSelectionModalReact?.(
                  GameState.playerDiscard,
                  MAX_DISCARD_PREVIEW_COUNT,
                  null,
                  true
                );
              }}
            >
              {t('battle:hud.graveyardShort', { drop: dropCount })}
            </button>
            <button
              type="button"
              className="action-btn deck-zone-btn deck-zone-btn--special"
              title={t('battle:hud.specialDeckTooltip', {
                count: specialDeckCount,
              })}
              onClick={(e) => {
                e.stopPropagation();
                window.showDiscardSelectionModalReact?.(
                  GameState.playerSpecialDeck || [],
                  MAX_DISCARD_PREVIEW_COUNT,
                  null,
                  {
                    isViewOnly: true,
                    title: t('battle:modals.specialDeckTitle'),
                    emptyText: t('battle:modals.specialDeckEmpty'),
                  }
                );
              }}
            >
              {t('battle:hud.specialDeckShort', { count: specialDeckCount })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
