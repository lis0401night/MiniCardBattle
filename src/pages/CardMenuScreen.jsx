import MenuImageButton from '../components/common/MenuImageButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { showCardList } from '../services/uiGallery.js';
import { goToModeSelect, showDeckEditMenu } from '../services/uiMainCore.js';
import { UI_IMAGES } from '../utils/constants/uiImages.js';

/**
 * カード関連メニュー画面コンポーネント
 * デッキ編成およびカード一覧への導線を提供する。
 *
 * @returns {import('react').ReactElement} カードメニュー画面
 */
export default function CardMenuScreen() {
  const { t } = useI18n();
  const images = UI_IMAGES || {};

  return (
    <ScreenLayout
      id="screen-card-menu"
      title={t('screens:menu.cards')}
      titleColor="#facc15"
      backgroundImage="background_select.webp"
      onBackClick={() => goToModeSelect?.()}
      backHasBorder={true}
    >
      <div className="menu-btn-grid">
        <MenuImageButton
          label={t('screens:menu.deckEdit')}
          style={{ backgroundColor: '#1e40af' }}
          onClick={() => showDeckEditMenu?.()}
        />
        <MenuImageButton
          label={t('screens:menu.cardList')}
          image={images.GALLERY_CARD_LIST}
          onClick={() => showCardList?.()}
        />
      </div>
    </ScreenLayout>
  );
}
