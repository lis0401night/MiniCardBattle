import MenuImageButton from '../components/common/MenuImageButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import {
  showDefenseMenu,
  showFortuneMenu,
  startGameMode,
  startHighDifficulty,
} from '../services/uiMainCore.js';
import { UI_IMAGES } from '../utils/constants/uiImages.js';
import { playSound, switchScreen } from '../utils/gameUtils.js';
import { AUDIO_INSTANCES } from '../utils/sounds.js';

/**
 * イベントメニュー画面コンポーネント
 * 高難易度・防衛戦・試練の宮殿・夢幻の闘技祭・運命の邂逅への導線を提供する。
 *
 * @returns {import('react').ReactElement} イベントメニュー画面
 */
export default function EventMenuScreen() {
  const { t } = useI18n();
  const images = UI_IMAGES || {};

  return (
    <ScreenLayout
      id="screen-event-menu"
      title={t('screens:menu.events')}
      titleColor="#facc15"
      backgroundImage="background_select.webp"
      backTo="screen-mode-select"
      backHasBorder={true}
    >
      <div className="menu-btn-grid">
        <MenuImageButton
          label={t('screens:menu.highDifficulty')}
          image={images.EVENT_HIGH_DIFF}
          onClick={() => startHighDifficulty?.()}
          badgeText={t('screens:menu.winToGetCard')}
        />
        <MenuImageButton
          label={t('screens:menu.defense')}
          image={images.EVENT_DEFENSE}
          onClick={() => showDefenseMenu?.()}
        />
        <MenuImageButton
          label={t('screens:menu.palaceOfTrials')}
          image={images.MENU_DUNGEON}
          onClick={() => startGameMode?.('battle_dungeon')}
        />
        <MenuImageButton
          label={t('screens:menu.tournament')}
          image={images.EVENT_TOURNAMENT}
          onClick={() => {
            playSound?.(AUDIO_INSTANCES?.bgmTournament1);
            switchScreen?.('screen-tournament-menu');
          }}
        />
        <MenuImageButton
          label={t('screens:menu.fatefulEncounter')}
          image={images.EVENT_FORTUNE}
          onClick={() => showFortuneMenu?.()}
        />
      </div>
    </ScreenLayout>
  );
}
