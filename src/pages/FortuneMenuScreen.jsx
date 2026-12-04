import MenuButton from '../components/common/MenuButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { switchScreen } from '../utils/gameUtils.js';
import {
  showEventMenu,
  showFortune,
  showFortuneExchange,
  showFortuneRules,
} from '../services/uiMainCore.js';

/**
 * 運命の邂逅イベントのトップメニュー画面コンポーネント。
 * ルール確認、ランキング、バトル挑戦、交換所への遷移を提供する。
 *
 * @returns {JSX.Element} 運命の邂逅メニュー画面
 */
export default function FortuneMenuScreen() {
  const { t } = useI18n();

  return (
    <ScreenLayout
      id="screen-fortune-menu"
      backgroundImage="background_fortune01.webp"
      title={t('modes:fortune.title')}
      titleColor="#f97316"
      titleGlow={true}
      onBackClick={() => showEventMenu?.()}
    >
      <div className="menu-button-container">
        <MenuButton
          label={t('modes:commonMenu.rules')}
          variant="yellow"
          onClick={() => showFortuneRules?.()}
        />
        <MenuButton
          label={t('modes:commonMenu.ranking')}
          variant="blue"
          onClick={() => switchScreen?.('screen-fortune-ranking')}
        />
        <MenuButton
          label={t('modes:commonMenu.challenge')}
          variant="red"
          onClick={() => showFortune?.()}
        />
        <MenuButton
          label={t('modes:commonMenu.exchange')}
          variant="orange"
          onClick={() => showFortuneExchange?.()}
        />
      </div>
    </ScreenLayout>
  );
}
