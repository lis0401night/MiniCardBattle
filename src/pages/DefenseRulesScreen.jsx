import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';

/**
 * 防衛戦ルール説明画面コンポーネント。
 *
 * @returns {import('react').ReactElement} 防衛戦ルール画面
 */
export default function DefenseRulesScreen() {
  const { t } = useI18n('rules');

  return (
    <ScreenLayout
      id="screen-defense-rules"
      backgroundImage="background_defense.webp"
      title={t('rules:common.title')}
      titleColor="#10b981"
      titleGlow={true}
      backTo="screen-defense-menu"
      backHasBorder={false}
    >
      <div className="rule-box">
        <ul>
          <li>{t('rules:defense.item1')}</li>
          <li>{t('rules:defense.item2')}</li>
          <li>{t('rules:defense.item3')}</li>
          <li>{t('rules:defense.item4')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:defense.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
