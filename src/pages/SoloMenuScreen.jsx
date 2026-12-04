import ScreenLayout from '../components/common/ScreenLayout.jsx';
import MenuImageButton from '../components/common/MenuImageButton.jsx';
import { useI18n } from '../i18n/index.js';
import {
  goToModeSelect,
  showRules,
  showTutorialSelect,
  startGameMode,
} from '../services/uiMainCore.js';
import { UI_IMAGES } from '../utils/constants/uiImages.js';

/**
 * ソロモードメニュー画面
 * ルール、チュートリアル、ストーリー、フリーバトル、プラクティスへの遷移を提供する。
 * @returns {import('react').ReactElement} ソロモードメニュー画面
 */
export default function SoloMenuScreen() {
  const { t } = useI18n();
  const images = UI_IMAGES || {};

  return (
    <ScreenLayout
      id="screen-solo-menu"
      backgroundImage="background_select.webp"
      title={t('screens:menu.soloMode')}
      titleColor="#facc15"
      onBackClick={() => goToModeSelect?.()}
      backHasBorder={true}
    >
      <div className="menu-btn-grid">
        {/* ルールボタン */}
        <MenuImageButton
          label={t('screens:menu.rules')}
          image={images.GUIDE_RULES}
          onClick={() => showRules?.()}
        />

        {/* チュートリアルボタン */}
        <MenuImageButton
          label={t('screens:menu.tutorial')}
          image={images.GUIDE_TUTORIAL}
          onClick={() => showTutorialSelect?.()}
        />

        {/* ストーリーボタン */}
        <MenuImageButton
          label={t('screens:menu.story')}
          image={images.MENU_STORY}
          onClick={() => startGameMode?.('story')}
          badgeText={t('screens:menu.winToGetCard')}
        />

        {/* フリーバトルボタン */}
        <MenuImageButton
          label={t('screens:menu.freeBattle')}
          image={images.MENU_FREE}
          onClick={() => startGameMode?.('free')}
          badgeText={t('screens:menu.winToGetCard')}
        />

        {/* プラクティスボタン */}
        <MenuImageButton
          label={t('screens:menu.practice')}
          image={images.MENU_PRACTICE}
          onClick={() => startGameMode?.('practice')}
        />
      </div>
    </ScreenLayout>
  );
}
