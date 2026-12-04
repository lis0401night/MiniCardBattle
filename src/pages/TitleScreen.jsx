import { useEffect, useState } from 'react';

import TitleParticles from '../components/common/TitleParticles.jsx';
import { useI18n } from '../i18n/index.js';
import { getCardFlavor, getCardName } from '../i18n/masterAccessors.js';
import { goToModeSelect } from '../services/uiMainCore.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import { appendVersionQuery } from '../utils/constants/config.js';
import {
  TITLE_BG_FIRST_INDEX,
  getTitleBgUrl,
  pickRandomTitleBgIndex,
} from '../utils/constants/uiImages.js';
import { getCardImgUrl } from '../utils/gameUtils.js';
import { preloadAllGameResources } from '../utils/resourceLoader.js';
import { unlockAudio } from '../utils/sounds.js';
import {
  checkCanRejoinActiveBattle,
  clearActiveBattleSession,
} from '../services/multiplayer.js';
import { executeRejoinBattle } from '../game/battle/index.js';
import { showAlertModal, showConfirmModal } from '../services/uiModals.js';

const CARD_ROTATION_INTERVAL_MS = 20000; // カード切り替え間隔（ミリ秒）

export default function TitleScreen() {
  const { t, lang, changeLanguage } = useI18n();
  const [isStarting, setIsStarting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [currentCard, setCurrentCard] = useState(null);
  const [isFading, setIsFading] = useState(false);
  const [bgIndex, setBgIndex] = useState(TITLE_BG_FIRST_INDEX);

  useEffect(() => {
    // ランダムな背景画像をセット（枚数は uiImages.js の MAX_TITLE_BGS で管理）
    setBgIndex(pickRandomTitleBgIndex());

    // 【タイトル画面カード表示】プレイヤーの所持カードからランダムに選んで10秒ごとに切り替える
    let candidateIds = [];
    try {
      // LocalStorageから所持カード情報を取得
      const invSaved = localStorage.getItem('mini_card_battle_inventory');
      if (invSaved) {
        const inv = JSON.parse(invSaved);
        candidateIds = Object.keys(inv);
      }
    } catch (e) {
      console.error('Failed to parse inventory for title screen', e);
    }

    // 候補カードがない場合はデフォルトカードを使用
    if (!candidateIds || candidateIds.length === 0) {
      candidateIds = ['golem', 'clone', 'sniper'];
    }

    // 候補からランダムにカードを1枚選択する関数
    const getRandomCard = () => {
      const randomId =
        candidateIds[Math.floor(Math.random() * candidateIds.length)];
      return (
        CARD_MASTER.find((c) => c.id === randomId) ||
        CARD_MASTER.find((c) => c.id === 'golem')
      );
    };

    // カード画像のプリロードとフェード切り替えを行う関数
    const selectRandomCard = () => {
      const master = getRandomCard();
      if (master) {
        // 画像のプリロードを行い、読み込み完了後にフェード切り替え
        const imgUrl = getCardImgUrl({ ...master, isPremium: false });
        const img = new Image();
        const updateCard = () => {
          setIsFading(true); // まずフェードアウト開始
          setTimeout(() => {
            setCurrentCard(master); // 完全に透明になったタイミングで中身を切り替え
            setIsFading(false); // フェードイン開始
          }, 500); // 0.5秒かけてフェードアウト
        };
        img.onload = updateCard;
        img.onerror = updateCard;
        img.src = imgUrl;
      }
    };

    // 初回はフェードなしで即座に表示するため、直接セットする
    const initialMaster = getRandomCard();
    if (initialMaster) setCurrentCard(initialMaster);

    const interval = setInterval(() => {
      selectRandomCard();
    }, CARD_ROTATION_INTERVAL_MS);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let unmounted = false;
    preloadAllGameResources((prog) => {
      if (!unmounted) setProgress(prog);
    }).then(() => {
      if (!unmounted) setIsLoading(false);
    });
    return () => {
      unmounted = true;
    };
  }, []);

  const handleStart = async () => {
    if (isLoading || isStarting) return;
    setIsStarting(true);

    const proceedToModeSelect = () => {
      if (typeof goToModeSelect === 'function') {
        goToModeSelect();
      }
    };

    try {
      if (typeof unlockAudio === 'function') {
        await unlockAudio().catch((e) =>
          console.warn('[Title] unlockAudio failed, fallback to transition:', e)
        );
      }

      // アプリ落ち（クラッシュ・タスクキル等）からの復帰チェック
      const rejoinInfo = await checkCanRejoinActiveBattle();
      if (rejoinInfo) {
        showConfirmModal(
          t('modes:online.rejoin.confirmPrompt'),
          async () => {
            // 確認モーダル表示中にも盤面進行やタイムアウト決着が起き得るため、押下時点で最新ルーム情報を再取得する
            const latestRejoinInfo = await checkCanRejoinActiveBattle();
            const success = latestRejoinInfo
              ? await executeRejoinBattle(
                  latestRejoinInfo.session,
                  latestRejoinInfo.roomData
                )
              : false;
            if (!success) {
              showAlertModal(t('modes:online.rejoin.failedAlert'), () => {
                proceedToModeSelect();
              });
            }
          },
          () => {
            clearActiveBattleSession();
            proceedToModeSelect();
          }
        );
        setIsStarting(false);
        return;
      }

      proceedToModeSelect();
    } catch (e) {
      console.error('Failed to start:', e);
      setIsStarting(false);
      proceedToModeSelect();
    }
  };

  /**
   * タイトル画面右上のトグルボタンから表示言語を日英で切り替えます。
   * タイトル全体のタップ開始ハンドラ（handleStart）へイベントが伝播しないよう抑止します。
   *
   * @param {React.MouseEvent<HTMLButtonElement>} e - クリックイベント
   * @returns {void}
   */
  const handleToggleLanguage = (e) => {
    e.stopPropagation();
    const nextLang = lang === 'en' ? 'ja' : 'en';
    changeLanguage(nextLang);
  };

  return (
    <div id="screen-title" className="screen active" onClick={handleStart}>
      <button
        type="button"
        className="title-lang-toggle"
        aria-label={t('language.ariaToggle')}
        onClick={handleToggleLanguage}
      >
        <span aria-hidden="true">🌐</span>
        <span className={lang === 'ja' ? 'is-active' : ''}>
          {t('language.shortJa')}
        </span>
        <span className="title-lang-sep">/</span>
        <span className={lang === 'en' ? 'is-active' : ''}>
          {t('language.shortEn')}
        </span>
      </button>
      {!imgError && (
        <img
          src={
            isLoading
              ? appendVersionQuery('assets/ui/title_loading.png')
              : getTitleBgUrl(bgIndex)
          }
          alt="Key Visual"
          className="title-visual"
          onError={() => setImgError(true)}
        />
      )}

      {/* キラキラしたパーティクルエフェクト */}
      {!isLoading && <TitleParticles />}

      {/* タイトルロゴ（画面上部） */}
      {!isLoading && !imgError && (
        <img
          src={appendVersionQuery('assets/ui/title_logo.png')}
          alt="LANE DEFENDERS"
          style={{
            position: 'absolute',
            top: '3%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '85%',
            maxWidth: '650px',
            filter:
              'drop-shadow(0px 8px 12px rgba(0,0,0,0.8)) drop-shadow(0px 0px 20px rgba(255,255,255,0.4))',
            zIndex: 10,
            pointerEvents: 'none',
          }}
          onError={(e) => {
            e.target.style.display = 'none';
            setImgError(true);
          }}
        />
      )}

      {/* 画像読み込みエラー時のフォールバック */}
      {imgError && (
        <h1 className="game-title">
          LANE
          <br />
          DEFENDERS
        </h1>
      )}

      {isLoading ? (
        <div
          className="start-text"
          style={{
            fontSize: '1rem',
            color: '#ccc',
            animation: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '15px',
          }}
        >
          {currentCard && (
            <div
              style={{
                marginBottom: '10px',
                textAlign: 'center',
                transform: 'translateY(-30px)',
                transition: 'opacity 0.5s ease-in-out',
                opacity: isFading ? 0 : 1,
              }}
            >
              <img
                src={getCardImgUrl({ ...currentCard, isPremium: false })}
                alt={getCardName(currentCard)}
                style={{
                  width: '240px',
                  height: '336px',
                  objectFit: 'cover',
                  borderRadius: '12px',
                  boxShadow: '0 8px 16px rgba(0,0,0,0.6)',
                  border: '2px solid rgba(255,255,255,0.2)',
                }}
              />
              <div
                style={{
                  marginTop: '10px',
                  fontSize: '1.2rem',
                  fontWeight: 'bold',
                  color: '#fff',
                  textShadow: '0 2px 4px rgba(0,0,0,0.8)',
                }}
              >
                {getCardName(currentCard)}
              </div>
              <div
                style={{
                  marginTop: '5px',
                  fontSize: '0.9rem',
                  color: '#cbd5e1',
                  maxWidth: '300px',
                  margin: '5px auto 0',
                  lineHeight: '1.5',
                  fontStyle: 'italic',
                  textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                }}
              >
                {getCardFlavor(currentCard)}
              </div>
            </div>
          )}

          <div>{t('title.nowLoading', { progress })}</div>
          <div
            style={{
              width: '200px',
              height: '4px',
              background: '#334155',
              borderRadius: '2px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                background: '#38bdf8',
                transition: 'width 0.2s',
              }}
            ></div>
          </div>
        </div>
      ) : (
        <div className="start-text">TAP TO START</div>
      )}
    </div>
  );
}
