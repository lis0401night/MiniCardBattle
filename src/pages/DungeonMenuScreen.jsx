import { useEffect } from 'react';

import MenuButton from '../components/common/MenuButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { initBattleDungeon } from '../game/battleDungeon.js';
import { useI18n } from '../i18n/index.js';
import { showDungeonRules, showEventMenu } from '../services/uiMainCore.js';
import { showAlertModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import { switchScreen } from '../utils/gameUtils.js';

export default function DungeonMenuScreen() {
  const { t } = useI18n();
  useEffect(() => {
    GameState.gameMode = 'battle_dungeon_menu';
  }, []);

  const handleExchangeClick = () => {
    switchScreen('screen-challenge-exchange');
  };

  const handleUnlockClick = () => {
    switchScreen('screen-challenge-unlock');
  };

  const handleChallengeClick = () => {
    GameState.gameMode = 'battle_dungeon';
    initBattleDungeon();
  };

  return (
    <ScreenLayout
      id="screen-dungeon-menu"
      backgroundImage="background_challenge.webp"
      title={t('modes:dungeon.title')}
      titleColor="#c084fc"
      titleGlow={true}
      onBackClick={() => showEventMenu?.()}
    >
      <div className="menu-button-container">
        <MenuButton
          label={t('modes:commonMenu.rules')}
          variant="yellow"
          onClick={() =>
            showDungeonRules
              ? showDungeonRules()
              : showAlertModal(t('modes:commonMenu.rulesComingSoon'))
          }
        />
        <MenuButton
          label={t('modes:commonMenu.ranking')}
          variant="blue"
          onClick={() => switchScreen('screen-challenge-ranking')}
        />
        <MenuButton
          label={t('modes:commonMenu.challenge')}
          variant="red"
          onClick={handleChallengeClick}
        />
        <MenuButton
          label={t('modes:dungeon.unlockMenu')}
          variant="purple"
          onClick={handleUnlockClick}
        />
        <MenuButton
          label={t('modes:commonMenu.exchange')}
          variant="orange"
          onClick={handleExchangeClick}
        />
      </div>
    </ScreenLayout>
  );
}
