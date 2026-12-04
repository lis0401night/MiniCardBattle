import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { HIGH_DIFFICULTY_REWARD_POINTS } from '../utils/constants/config.js';

/**
 * 高難易度挑戦ルール説明画面コンポーネント。
 *
 * @returns {import('react').ReactElement} 高難易度ルール画面
 */
export default function HighDifficultyRulesScreen() {
  const { t } = useI18n('rules');

  return (
    <ScreenLayout
      id="screen-high-difficulty-rules"
      backgroundImage="background_highdifficulty.webp"
      title={t('rules:common.title')}
      titleColor="#ef4444"
      titleGlow={true}
      backTo="screen-high-difficulty-menu"
      backHasBorder={false}
    >
      <div className="rule-box">
        <ul>
          <li>{t('rules:highDifficulty.item1')}</li>
          <li>
            {t('rules:highDifficulty.item2', {
              first: HIGH_DIFFICULTY_REWARD_POINTS.FIRST_CLEAR,
              repeat: HIGH_DIFFICULTY_REWARD_POINTS.REPEAT_CLEAR,
            })}
          </li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:highDifficulty.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
