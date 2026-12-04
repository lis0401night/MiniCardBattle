import RankingScreen from '../components/common/RankingScreen.jsx';
import { useI18n } from '../i18n/index.js';

export default function DefenseRankingScreen() {
  const { t } = useI18n();
  return (
    <RankingScreen
      id="screen-defense-ranking"
      backgroundImage="background_defense.webp"
      titleColor="#10b981"
      backTo="screen-defense-menu"
      tabs={[
        {
          label: t('modes:defense.rankingTotalPoints'),
          pointField: 'total_points',
          fallbackPointField: 'points',
          unit: 'Pt',
        },
        {
          label: t('modes:defense.rankingWins'),
          pointField: 'defense_wins',
          fallbackPointField: 'defense_wins',
          unit: t('modes:defense.rankingWinsUnit'),
        },
      ]}
    />
  );
}
