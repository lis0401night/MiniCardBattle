import { useState, useEffect } from 'react';

import BackButton from '../components/BackButton.jsx';
import { useI18n } from '../i18n/index.js';
import { getStageName } from '../i18n/masterAccessors.js';
import { confirmStageSelect, goBackFromStage } from '../services/uiMainCore.js';
import { GameState } from '../state/gameState.js';
import { appendVersionQuery } from '../utils/constants/config.js';
import {
  STAGES,
  canShowUnlockableStage,
  getStageImgUrl,
} from '../utils/constants/stages.js';
import { checkIsFortuneMode, checkIsHighDiffMode } from '../utils/gameUtils.js';

/**
 * バトルステージ選択画面コンポーネント。
 *
 * @returns {import('react').ReactElement} ステージ選択画面
 */
export default function StageSelectScreen() {
  const { t } = useI18n();
  const getStages = () => {
    const stagesObj = STAGES || {};

    return Object.keys(stagesObj)
      .filter((id) => canShowUnlockableStage(id))
      .map((id) => ({
        id,
        ...stagesObj[id],
      }));
  };

  const [stages, setStages] = useState(getStages);

  useEffect(() => {
    const originalInit = window.initStageSelectScreenReact;
    window.initStageSelectScreenReact = () => {
      setStages(getStages());
    };
    return () => {
      window.initStageSelectScreenReact = originalInit;
    };
  }, []);

  const handleSelect = (stageId) => {
    if (confirmStageSelect) {
      confirmStageSelect(stageId);
    }
  };

  const getBackgroundImage = () => {
    // 新規デッキ作成時はgameModeが'create_deck'になるため、前回のモードを参照する
    const mode =
      GameState.gameMode === 'create_deck'
        ? GameState.prevGameModeForCreate || 'free_deck_edit'
        : GameState.gameMode;

    const MODE_BACKGROUND_FILES = {
      tournament: 'assets/backgrounds/background_tournament01.webp',
      defense_register: 'assets/backgrounds/background_defense.webp',
      defense_attack: 'assets/backgrounds/background_defense.webp',
      battle_dungeon: 'assets/backgrounds/background_challenge.webp',
      online_deck_edit: 'assets/backgrounds/background_online.webp',
      online_quick: 'assets/backgrounds/background_online.webp',
    };

    let bgFile = MODE_BACKGROUND_FILES[mode];
    if (!bgFile) {
      if (checkIsHighDiffMode(mode)) {
        bgFile = 'assets/backgrounds/background_highdifficulty.webp';
      } else if (checkIsFortuneMode(mode)) {
        bgFile = 'assets/backgrounds/background_fortune01.webp';
      } else if (mode && mode.startsWith('story')) {
        bgFile = 'assets/backgrounds/background_story01.webp';
      } else {
        bgFile = 'assets/backgrounds/background_select.webp';
      }
    }
    return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery(bgFile)}')`;
  };

  return (
    <div
      id="screen-stage-select"
      className="screen active"
      style={{
        backgroundImage: getBackgroundImage(),
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <h2>{t('screens:stageSelect.title')}</h2>

      <div className="select-scroll-area">
        <div className="char-grid" id="stage-grid">
          {/* ランダムステージの特別表示 */}
          <div
            className="char-card"
            style={{ backgroundColor: '#000000', backgroundImage: 'none' }}
            onClick={() => handleSelect('random')}
          >
            <div
              style={{
                position: 'absolute',
                width: '150%',
                height: '150%',
                top: '-25%',
                left: '-25%',
                background:
                  'radial-gradient(circle, rgba(255,255,255,0.4) 10%, rgba(255,255,255,0) 60%)',
                pointerEvents: 'none',
              }}
            ></div>
            <div className="char-name" style={{ color: '#ffffff', zIndex: 2 }}>
              {getStageName('random')}
            </div>
          </div>

          {/* 各ステージの表示 */}
          {stages.map((stage) => {
            if (stage.id === 'random') return null;
            return (
              <div
                key={stage.id}
                className="char-card"
                style={{
                  backgroundImage: `url('${getStageImgUrl(stage.id, true)}')`,
                }}
                onClick={() => handleSelect(stage.id)}
              >
                <div
                  className="char-name"
                  style={{ color: '#ffffff', zIndex: 2 }}
                >
                  {getStageName(stage.id)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <BackButton
        onClick={() => goBackFromStage?.()}
        style={{ marginTop: '20px' }}
      />
    </div>
  );
}
