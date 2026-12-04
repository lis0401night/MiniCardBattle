import RankingScreen from '../components/common/RankingScreen.jsx';
import { useI18n } from '../i18n/index.js';
import { getLocalizedLeaderDisplayNameInfo } from '../i18n/masterAccessors.js';
import { CHARACTERS } from '../utils/constants/characters.js';

/**
 * 運命の邂逅ランキング画面コンポーネント
 * @returns {JSX.Element} 運命の邂逅ランキング画面
 */
export default function FortuneRankingScreen() {
  const { t } = useI18n();

  return (
    <RankingScreen
      id="screen-fortune-ranking"
      backgroundImage="background_fortune01.webp"
      titleColor="#f97316"
      backTo="screen-fortune-menu"
      tabs={[
        {
          label: t('modes:fortune.rankingTotalPoints'),
          pointField: 'fortune_total_points',
          fallbackPointField: 'fortune_points',
          unit: '',
        },
        {
          label: t('modes:fortune.rankingTotalCost', {
            name: getLocalizedLeaderDisplayNameInfo(CHARACTERS.automata).name,
          }),
          pointField: 'fortune_total_cost_automata',
          unit: '',
        },
        {
          label: t('modes:fortune.rankingTotalCost', {
            name: getLocalizedLeaderDisplayNameInfo(CHARACTERS.valkyria).name,
          }),
          pointField: 'fortune_total_cost_valkyria',
          unit: '',
        },
        {
          label: t('modes:fortune.rankingTotalCost', {
            name: getLocalizedLeaderDisplayNameInfo(CHARACTERS.daughter).name,
          }),
          pointField: 'fortune_total_cost_daughter',
          unit: '',
        },
      ]}
    />
  );
}
