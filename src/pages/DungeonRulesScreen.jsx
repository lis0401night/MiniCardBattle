import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';

/**
 * 試練の宮殿ルール説明画面コンポーネント。
 *
 * @returns {import('react').ReactElement} 試練の宮殿ルール画面
 */
export default function DungeonRulesScreen() {
  const { t } = useI18n('rules');

  return (
    <ScreenLayout
      id="screen-dungeon-rules"
      backgroundImage="background_challenge.webp"
      title={t('rules:common.title')}
      titleColor="#c084fc"
      titleGlow={true}
      backTo="screen-dungeon-menu"
      backHasBorder={false}
    >
      <div className="rule-box">
        <ul>
          <li>{t('rules:dungeon.item1')}</li>
          <li>{t('rules:dungeon.item2')}</li>
          <li>{t('rules:dungeon.item3')}</li>
          <li>{t('rules:dungeon.item4')}</li>
          <li>{t('rules:dungeon.item5')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:dungeon.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
