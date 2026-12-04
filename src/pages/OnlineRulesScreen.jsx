import { useEffect, useRef } from 'react';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { showOnlineRoomMatch } from '../services/uiMainCore.js';
import { GameState } from '../state/gameState.js';

/**
 * オンライン対戦 - ルームマッチ ルール説明画面コンポーネント
 * ルーム作成（公開/非公開）、検索、対戦の流れ、制限時間、通信切断復帰ルールなどを説明する。
 * @returns {import('react').ReactElement} ルームマッチルール画面
 */
export default function OnlineRulesScreen() {
  const { t } = useI18n('rules');
  const containerRef = useRef(null);

  useEffect(() => {
    // 画面切り替え時にルールテキストボックスのスクロール位置を最上部に初期化
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, []);

  const getBackgroundImage = () => {
    if (GameState.gameMode === 'tournament') {
      return 'background_tournament01.webp';
    }
    return 'background_online.webp';
  };

  return (
    <ScreenLayout
      id="screen-online-rules"
      backgroundImage={getBackgroundImage()}
      title={t('rules:common.title')}
      titleColor="#facc15"
      titleGlow={true}
      onBackClick={() => showOnlineRoomMatch?.()}
      backHasBorder={false}
    >
      <div
        ref={containerRef}
        id="online-rules-container"
        className="rule-box"
        style={{ overflowY: 'auto' }}
      >
        <ul>
          <li>{t('rules:onlineRoom.item1')}</li>
          <li>{t('rules:onlineRoom.item2')}</li>
          <li>{t('rules:onlineRoom.item3')}</li>
          <li>{t('rules:onlineRoom.item4')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:onlineRoom.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
