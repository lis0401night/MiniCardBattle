import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';

/**
 * 夢幻の闘技祭ルール説明画面コンポーネント。
 *
 * @returns {import('react').ReactElement} 夢幻の闘技祭ルール画面
 */
export default function TournamentRulesScreen() {
  const { t } = useI18n('rules');

  return (
    <ScreenLayout
      id="screen-tournament-rules"
      backgroundImage="background_tournament01.webp"
      title={t('rules:common.title')}
      titleColor="#60a5fa"
      titleGlow={true}
      backTo="screen-tournament-menu"
      backHasBorder={false}
    >
      <div className="rule-box">
        <ul>
          <li>{t('rules:tournament.item1')}</li>
          <li>{t('rules:tournament.item2')}</li>
          <li>{t('rules:tournament.item3')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:tournament.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
