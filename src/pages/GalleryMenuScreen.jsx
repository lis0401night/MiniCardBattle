import ScreenLayout from '../components/common/ScreenLayout.jsx';
import MenuImageButton from '../components/common/MenuImageButton.jsx';
import { useI18n } from '../i18n/index.js';
import {
  showAchievements,
  showCardList,
  showGlossary,
} from '../services/uiGallery.js';
import { goToModeSelect } from '../services/uiMainCore.js';
import { UI_IMAGES } from '../utils/constants/uiImages.js';
import { hasUnclaimedAchievements } from '../utils/constants/achievements.js';

/**
 * ギャラリーメニュー画面コンポーネント
 * カード一覧・実績・用語集への導線を提供する。
 *
 * @returns {import('react').ReactElement} ギャラリーメニュー画面
 */
export default function GalleryMenuScreen() {
  const { t } = useI18n();
  const images = UI_IMAGES || {};
  const hasUnclaimed = hasUnclaimedAchievements();

  return (
    <ScreenLayout
      id="screen-gallery-menu"
      title={t('screens:menu.gallery')}
      titleColor="#facc15"
      backgroundImage="background_gallery.webp"
      onBackClick={() => goToModeSelect?.()}
      backHasBorder={true}
    >
      <div className="menu-btn-grid">
        <MenuImageButton
          label={t('screens:menu.cardList')}
          image={images.GALLERY_CARD_LIST}
          onClick={() => showCardList?.()}
        />
        <MenuImageButton
          label={t('screens:menu.achievements')}
          image={images.GALLERY_ACHIEVEMENTS}
          onClick={() => showAchievements?.()}
          notificationBadge={hasUnclaimed}
        />
        <MenuImageButton
          label={t('screens:menu.glossary')}
          image={images.GALLERY_GLOSSARY}
          onClick={() => showGlossary?.()}
        />
      </div>
    </ScreenLayout>
  );
}
