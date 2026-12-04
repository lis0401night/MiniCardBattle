import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';

/**
 * 運命の邂逅ルール説明画面コンポーネント。
 *
 * @returns {import('react').ReactElement} 運命の邂逅ルール画面
 */
export default function FortuneRulesScreen() {
  const { t } = useI18n('rules');

  return (
    <ScreenLayout
      id="screen-fortune-rules"
      backgroundImage="background_fortune01.webp"
      title={t('rules:common.title')}
      titleColor="#f97316"
      titleGlow={true}
      backTo="screen-fortune-menu"
      backHasBorder={false}
    >
      <div className="rule-box">
        <ul>
          <li>{t('rules:fortune.item1')}</li>
          <li>{t('rules:fortune.item2')}</li>
          <li>{t('rules:fortune.item3')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:fortune.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
