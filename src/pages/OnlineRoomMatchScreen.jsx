import { useEffect, useRef, useState } from 'react';
import MenuButton from '../components/common/MenuButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import RoomTypeSelectModal from '../components/online/RoomTypeSelectModal.jsx';
import { t as i18nT, useI18n } from '../i18n/index.js';
import { createRoom } from '../services/multiplayer.js';
import {
  showOnlineLobby,
  showOnlineMenu,
  showOnlineRules,
  showOnlineSearch,
} from '../services/uiMainCore.js';
import { showAlertModal } from '../services/uiModals.js';
import { resolvePlayerName } from '../utils/gameUtils.js';

/**
 * オンライン対戦 - ルームマッチ画面コンポーネント
 * ルーム作成（公開/非公開選択）、ルーム検索、オンラインルール確認への遷移を提供する。
 * @returns {import('react').ReactElement} ルームマッチ画面
 */
export default function OnlineRoomMatchScreen() {
  const { t } = useI18n();
  const [isMatching, setIsMatching] = useState(false);
  const [showRoomTypeModal, setShowRoomTypeModal] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * ルーム作成ボタンクリック時のハンドラ
   * 公開・非公開選択モーダルを表示する
   * @returns {void}
   */
  const handleCreateRoomClick = () => {
    setShowRoomTypeModal(true);
  };

  /**
   * 選択された公開設定でルームを作成する
   * @param {boolean} isPublic - 公開ルームにするかどうか
   * @returns {void}
   */
  const executeCreateRoom = (isPublic) => {
    setShowRoomTypeModal(false);
    const name = resolvePlayerName();

    setIsMatching(true);
    createRoom(name, { isPublic })
      .then(() => {
        if (isMountedRef.current) {
          setIsMatching(false);
          showOnlineLobby?.();
        }
      })
      .catch((e) => {
        console.error(e);
        if (isMountedRef.current) {
          setIsMatching(false);
        }
        const msg = e?.message || '';
        if (
          e?.code === 'PERMISSION_DENIED' ||
          msg.includes('Permission denied')
        ) {
          showAlertModal?.(i18nT('modes:online.errors.permissionDenied'));
        } else {
          showAlertModal?.(i18nT('modes:online.roomMatch.createFailed'));
        }
      });
  };

  return (
    <ScreenLayout
      id="screen-online-room-match"
      title={t('modes:online.roomMatch.title')}
      titleColor="#38bdf8"
      titleGlow={true}
      backgroundImage="background_online.webp"
      // マッチング中は戻るボタンを無効化（クリックしても何もしない）にする。通常時はオンラインメニューに戻る。
      onBackClick={isMatching ? undefined : () => showOnlineMenu?.()}
      showBackButton={true}
      backHasBorder={false}
    >
      {isMatching ? (
        <div style={{ textAlign: 'center', margin: '40px 0' }}>
          <div className="spinner" style={{ margin: '0 auto 20px' }}></div>
          <h3 style={{ color: '#fff' }}>
            {t('modes:online.roomMatch.creating')}
          </h3>
        </div>
      ) : (
        <div className="menu-button-container">
          <MenuButton
            label={t('modes:online.roomMatch.rules')}
            variant="yellow"
            onClick={() => showOnlineRules?.()}
          />
          <MenuButton
            label={t('modes:online.roomMatch.createRoom')}
            style={{ background: 'linear-gradient(45deg, #0284c7, #0369a1)' }}
            onClick={handleCreateRoomClick}
          />
          <MenuButton
            label={t('modes:online.roomMatch.searchRoom')}
            variant="blue"
            onClick={() => showOnlineSearch?.()}
          />
        </div>
      )}

      {/* ルーム公開 / 非公開 選択モーダル */}
      <RoomTypeSelectModal
        isOpen={showRoomTypeModal}
        onSelectPublic={() => executeCreateRoom(true)}
        onSelectPrivate={() => executeCreateRoom(false)}
        onCancel={() => setShowRoomTypeModal(false)}
      />
    </ScreenLayout>
  );
}
