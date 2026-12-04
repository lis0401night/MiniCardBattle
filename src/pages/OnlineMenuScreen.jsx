import { useEffect, useState } from 'react';
import MenuImageButton from '../components/common/MenuImageButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useI18n } from '../i18n/index.js';
import { checkHasPublicWaitingRooms } from '../services/multiplayer.js';
import {
  goToModeSelect,
  showBattlePassMenu,
  showOnlineQuickMatch,
  showOnlineRoomMatch,
} from '../services/uiMainCore.js';
import { UI_IMAGES } from '../utils/constants/uiImages.js';

/**
 * オンライン対戦メニュー画面コンポーネント
 * 「クイックマッチ」「ルームマッチ」および「バトルパス」のモード選択メニューを提供する。
 * @returns {import('react').ReactElement} オンラインメニュー画面
 */
export default function OnlineMenuScreen() {
  const { t } = useI18n();
  const [hasWaitingPublicRooms, setHasWaitingPublicRooms] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // 公開待機ルームの存在有無をチェックして通知バッジを更新
    const refreshWaitingRooms = () => {
      checkHasPublicWaitingRooms()
        .then((hasRooms) => {
          if (isMounted) {
            setHasWaitingPublicRooms(hasRooms);
          }
        })
        .catch((e) => {
          console.warn('公開待機ルームの取得に失敗しました:', e);
        });
    };

    refreshWaitingRooms();

    // 画面アクティブ切り替え検知（別画面からの復帰時に通知を再評価）
    const screen = document.getElementById('screen-online-menu');
    let observer = null;
    if (screen) {
      observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (
            mutation.attributeName === 'class' &&
            screen.classList.contains('active')
          ) {
            refreshWaitingRooms();
          }
        });
      });
      observer.observe(screen, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    return () => {
      isMounted = false;
      observer?.disconnect();
    };
  }, []);

  /**
   * クイックマッチボタンクリック時のハンドラ
   * クイックマッチ画面（ルール・ランキング・挑戦）へ遷移する
   * @returns {void}
   */
  const handleQuickMatchClick = () => {
    showOnlineQuickMatch?.();
  };

  /**
   * ルームマッチボタンクリック時のハンドラ
   * ルームマッチ画面（ルーム作成・検索・ルール）へ遷移する
   * @returns {void}
   */
  const handleRoomMatchClick = () => {
    showOnlineRoomMatch?.();
  };

  /**
   * バトルパスボタンクリック時のハンドラ
   * 解放済みバトルパス一覧画面へ遷移する
   * @returns {void}
   */
  const handleBattlePassClick = () => {
    showBattlePassMenu?.();
  };

  return (
    <ScreenLayout
      id="screen-online-menu"
      title={t('screens:menu.online')}
      titleColor="#38bdf8"
      titleGlow={true}
      backgroundImage="background_online.webp"
      onBackClick={() => goToModeSelect?.()}
      showBackButton={true}
      backHasBorder={true}
    >
      <div className="menu-btn-grid">
        {/* クイックマッチボタン */}
        <MenuImageButton
          label={t('screens:menu.quickMatch')}
          image={UI_IMAGES.ONLINE_QUICK_MATCH}
          onClick={handleQuickMatchClick}
        />

        {/* ルームマッチボタン（従来のオンラインメニューへの遷移） */}
        <MenuImageButton
          label={t('screens:menu.roomMatch')}
          image={UI_IMAGES.ONLINE_ROOM_MATCH}
          onClick={handleRoomMatchClick}
          notificationBadge={hasWaitingPublicRooms}
        />

        {/* バトルパスボタン */}
        <MenuImageButton
          label={t('screens:menu.battlePass')}
          image={UI_IMAGES.ONLINE_BATTLE_PASS}
          onClick={handleBattlePassClick}
        />
      </div>
    </ScreenLayout>
  );
}
