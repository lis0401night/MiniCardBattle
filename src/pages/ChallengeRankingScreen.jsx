import RankingScreen from '../components/common/RankingScreen.jsx';
import { useI18n } from '../i18n/index.js';

export default function ChallengeRankingScreen() {
  const { t } = useI18n();
  return (
    <RankingScreen
      id="screen-challenge-ranking"
      backgroundImage="background_challenge.webp"
      titleColor="#c084fc"
      backTo="screen-dungeon-menu"
      tabs={[
        {
          label: t('modes:dungeon.rankingTotalPoints'),
          pointField: 'challenge_total_points',
          fallbackPointField: 'challenge_points',
          unit: 'Pt',
        },
        {
          label: t('modes:dungeon.rankingMaxFloor'),
          pointField: 'challenge_max_streak',
          fallbackPointField: 'challenge_max_streak',
          unit: t('modes:dungeon.rankingFloorUnit'),
        },
      ]}
    />
  );
}
