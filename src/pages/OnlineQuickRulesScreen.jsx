import { useEffect, useRef } from 'react';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { showOnlineQuickMatch } from '../services/uiMainCore.js';

/**
 * オンライン対戦 - クイックマッチ ルール説明画面コンポーネント
 * クイックマッチの対戦仕様、マッチング、制限時間、通信切断復帰ルールなどを説明する。
 * @returns {import('react').ReactElement} クイックマッチルール画面
 */
export default function OnlineQuickRulesScreen() {
  const { t } = useI18n('rules');
  const containerRef = useRef(null);

  useEffect(() => {
    // 画面切り替え時にルールテキストボックスのスクロール位置を最上部に初期化
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, []);

  return (
    <ScreenLayout
      id="screen-online-quick-rules"
      backgroundImage="background_online.webp"
      title={t('rules:common.title')}
      titleColor="#38bdf8"
      titleGlow={true}
      onBackClick={() => showOnlineQuickMatch?.()}
      backHasBorder={false}
    >
      <div
        ref={containerRef}
        id="online-quick-rules-container"
        className="rule-box"
        style={{ overflowY: 'auto' }}
      >
        <ul>
          <li>{t('rules:onlineQuick.item1')}</li>
          <li>{t('rules:onlineQuick.item2')}</li>
          <li>{t('rules:onlineQuick.item3')}</li>
          <li>{t('rules:onlineQuick.item4')}</li>
          <li>{t('rules:onlineQuick.item5')}</li>
          <li
            style={{ color: '#fb7185', marginTop: '10px', listStyle: 'none' }}
          >
            <b>{t('rules:onlineQuick.note')}</b>
          </li>
        </ul>
      </div>
    </ScreenLayout>
  );
}
