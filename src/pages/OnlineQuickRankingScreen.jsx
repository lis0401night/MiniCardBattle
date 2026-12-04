/**
 * Mini Card Battle - クイックマッチ レートランキング画面
 *
 * クイックマッチで獲得した「レート」のランキングを表示します。
 * 共通のRankingScreenコンポーネントを使用し、全国のプレイヤーとレートを競います。
 */

import RankingScreen from '../components/common/RankingScreen.jsx';
import { useI18n } from '../i18n/index.js';

/**
 * クイックマッチ レートランキング画面コンポーネント
 * @returns {import('react').ReactElement} クイックマッチランキング画面
 */
export default function OnlineQuickRankingScreen() {
  const { t } = useI18n();
  return (
    <RankingScreen
      id="screen-online-quick-ranking"
      backgroundImage="background_online.webp"
      titleColor="#38bdf8"
      backTo="screen-online-quick-match"
      tabs={[
        {
          label: t('modes:online.ranking.ratingTab'),
          pointField: 'quick_rating',
          fallbackPointField: 'quick_rating',
          unit: 'Pt',
        },
      ]}
    />
  );
}
