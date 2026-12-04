import MenuButton from '../components/common/MenuButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { showEventMenu, startGameMode } from '../services/uiMainCore.js';
import { switchScreen } from '../utils/gameUtils.js';

export default function TournamentMenuScreen() {
  const { t } = useI18n();
  return (
    <ScreenLayout
      id="screen-tournament-menu"
      backgroundImage="background_tournament01.webp"
      title={t('modes:tournament.title')}
      titleColor="#60a5fa"
      titleGlow={true}
      onBackClick={() => showEventMenu?.()}
    >
      <div className="menu-button-container">
        <MenuButton
          label={t('modes:commonMenu.rules')}
          variant="yellow"
          onClick={() => switchScreen?.('screen-tournament-rules')}
        />
        <MenuButton
          label={t('modes:commonMenu.ranking')}
          variant="blue"
          onClick={() => switchScreen?.('screen-tournament-ranking')}
        />
        <MenuButton
          label={t('modes:commonMenu.challenge')}
          variant="red"
          onClick={() => startGameMode?.('tournament')}
        />
        <MenuButton
          label={t('modes:commonMenu.exchange')}
          variant="orange"
          onClick={() => switchScreen?.('screen-tournament-exchange')}
        />
      </div>
    </ScreenLayout>
  );
}
