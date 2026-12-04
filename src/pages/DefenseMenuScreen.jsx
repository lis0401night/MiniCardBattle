import { useEffect, useState } from 'react';

import MenuButton from '../components/common/MenuButton.jsx';
import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { t as i18nT, useI18n } from '../i18n/index.js';
import {
  showDefenseBattleHistory,
  showDefenseBattleList,
  showDefenseRanking,
  showDefenseRules,
  showEventMenu,
  showExchangeScreen,
  startDefenseRegistration,
} from '../services/uiMainCore.js';
import { showPointAcquisitionModal } from '../services/uiModals.js';
import { fetchPlayerDecks, syncModePoints } from '../utils/apiUtils.js';
import {
  DEFENSE_POINTS_KEY,
  DEFENSE_SUCCESS_POINTS,
  DEFENSE_TOTAL_POINTS_KEY,
  DEFENSE_WINS_KEY,
} from '../utils/constants/config.js';
import { reportStorageFailure } from '../utils/errorReporter.js';
import { getOrCreateUUID } from '../utils/gameUtils.js';

/**
 * 同一セッション内で既読処理済みの防衛勝利数（UUID単位で保持）。
 * iOS PWA 等で万一 LocalStorage への保存が反映されない状態になっても、
 * 他画面から防衛戦TOPへ戻るたびに同じ「防衛成功！」ダイアログが無限表示されるのを防止する。
 * @type {{ uuid: string | null, wins: number }}
 */
let sessionAcknowledgedDefenseWins = {
  uuid: null,
  wins: 0,
};

/**
 * 指定されたキーへ数値文字列を書き込み、直後に読み戻して反映されたかを検証する。
 * 例外発生または読み戻し不一致時は既存エラーレポーターへ診断メタ情報を記録する。
 *
 * @param {string} key - 保存先の LocalStorage キー
 * @param {number} numericValue - 保存する非負整数値
 * @returns {boolean} 保存と反映確認に成功した場合は true
 */
function persistDefenseNumericValue(key, numericValue) {
  const strValue = String(numericValue);
  try {
    localStorage.setItem(key, strValue);
    const verified = localStorage.getItem(key);
    if (verified !== strValue) {
      // 1回だけ再書き込みを試行し、それでも不一致なら診断ログを送る
      localStorage.setItem(key, strValue);
      const retryVerified = localStorage.getItem(key);
      if (retryVerified !== strValue) {
        reportStorageFailure('set', key, {
          reason: 'verify_mismatch',
          expected: strValue,
          actual: retryVerified,
          screen: 'screen-defense-menu',
        });
        return false;
      }
    }
    return true;
  } catch (error) {
    reportStorageFailure('set', key, {
      error,
      reason: 'exception',
      expected: strValue,
      screen: 'screen-defense-menu',
    });
    return false;
  }
}

/**
 * 防衛戦メニュー画面コンポーネント。
 * 防衛デッキ登録済みプレイヤーに対してサーバーの防衛戦績を同期し、
 * 新規の防衛成功がある場合は獲得ポイントと累計ポイントの通知モーダルを表示する。
 *
 * @returns {JSX.Element} 防衛戦メニュー画面要素
 */
export default function DefenseMenuScreen() {
  const { t } = useI18n();
  // 初期値でLocalStorageの登録状態を判定（useEffect内での同期的setState回避）
  const [hasRegistered] = useState(
    () => localStorage.getItem('mini_card_battle_deck_defense') !== null
  );

  useEffect(() => {
    const isReg = hasRegistered;
    let cancelled = false;

    if (isReg) {
      /**
       * サーバーから最新の防衛戦績を取得し、ローカル保存・防衛成功通知・共通ポイント同期を行う。
       * @returns {Promise<void>}
       */
      const fetchPoints = async () => {
        try {
          const result = await fetchPlayerDecks();
          if (cancelled) return;
          if (result.success && getOrCreateUUID) {
            const myUuid = getOrCreateUUID();
            const myData = result.players.find((p) => p.uuid === myUuid);
            if (myData) {
              const wins = Math.max(0, parseInt(myData.defense_wins, 10) || 0);
              const pts = Math.max(0, parseInt(myData.points, 10) || 0);
              const totalPts = Math.max(
                0,
                parseInt(myData.total_points, 10) || pts
              );

              const localPts =
                parseInt(localStorage.getItem(DEFENSE_POINTS_KEY), 10) || 0;
              const localTotalPts =
                parseInt(localStorage.getItem(DEFENSE_TOTAL_POINTS_KEY), 10) ||
                0;
              const localLastWins =
                parseInt(localStorage.getItem(DEFENSE_WINS_KEY), 10) || 0;

              // 同一UUIDかつ同一セッション内で既に既読処理した防衛勝利数があれば下限ガードとして適用
              const sessionWins =
                sessionAcknowledgedDefenseWins.uuid === myUuid
                  ? sessionAcknowledgedDefenseWins.wins
                  : 0;
              const lastWins = Math.max(localLastWins, sessionWins);

              // サーバーの値が0でローカルに値がある場合は、サーバーの初期化ミスと判断して上書きを避ける
              const finalPts = pts === 0 && localPts > 0 ? localPts : pts;
              const finalTotalPts =
                totalPts === 0 && localTotalPts > 0
                  ? localTotalPts
                  : Math.max(totalPts, localTotalPts);
              const finalWins =
                wins === 0 && localLastWins > 0 ? localLastWins : wins;
              const newWinsCount = Math.max(0, finalWins - lastWins);
              // 防衛成功による獲得Ptは「新規防衛成功回数 × 1回あたり付与Pt」を基準とし、
              // 交換所や共通ポイント変換での所持Pt消費、他画面での先行同期によるズレを防ぐ。
              // ただし旧データ等で累計ポイント上限を超えないよう最終累計値でクランプする。
              const defenseEarnedPoints = Math.min(
                finalTotalPts,
                newWinsCount * DEFENSE_SUCCESS_POINTS
              );

              // 同一セッション内の既読状態を先に確定し、ダイアログ表示やストレージ失敗時も再表示を遮断する
              sessionAcknowledgedDefenseWins = {
                uuid: myUuid,
                wins: Math.max(lastWins, finalWins),
              };

              // LocalStorage への永続化をダイアログ表示前に個別ガード付きで実行・反映検証する
              persistDefenseNumericValue(DEFENSE_POINTS_KEY, finalPts);
              persistDefenseNumericValue(
                DEFENSE_TOTAL_POINTS_KEY,
                finalTotalPts
              );
              persistDefenseNumericValue(DEFENSE_WINS_KEY, finalWins);

              if (!cancelled && newWinsCount > 0 && showPointAcquisitionModal) {
                showPointAcquisitionModal({
                  title: i18nT('modes:defense.successTitle'),
                  message: i18nT('modes:defense.successMessage', {
                    wins: newWinsCount,
                    points: defenseEarnedPoints,
                  }),
                  points: defenseEarnedPoints,
                  totalPoints: finalTotalPts,
                  color: '#10b981', // エメラルドグリーン系
                  darkColor: '#059669',
                  onClose: () => {},
                });
              }

              // 共通同期ユーティリティを使用 (防衛結果の同期)
              // サーバー生値（myData）を渡すことで、ローカル側が進んでいる場合のサーバー同期・復旧を正しく検知させる
              await syncModePoints('defense', myData);
            }
          }
        } catch (e) {
          console.error(e);
        }
      };

      fetchPoints();
    }

    return () => {
      cancelled = true;
    };
  }, [hasRegistered]);

  return (
    <ScreenLayout
      id="screen-defense-menu"
      title={t('modes:defense.title')}
      titleColor="#10b981"
      backgroundImage="background_defense.webp"
      onBackClick={() => showEventMenu?.()}
    >
      <div className="menu-button-container">
        <MenuButton
          label={t('modes:commonMenu.rules')}
          variant="yellow"
          onClick={() => showDefenseRules?.()}
        />
        <MenuButton
          label={t('modes:commonMenu.ranking')}
          variant="blue"
          onClick={() => showDefenseRanking?.()}
        />
        <MenuButton
          label={t('modes:defense.registerDeck')}
          variant="emerald"
          onClick={() => startDefenseRegistration?.()}
        />
        <MenuButton
          label={
            hasRegistered
              ? t('modes:defense.attackStart')
              : t('modes:defense.attackStartUnregistered')
          }
          variant="red"
          onClick={() => showDefenseBattleList?.()}
          disabled={!hasRegistered}
        />
        <MenuButton
          label={t('modes:defense.history')}
          variant="purple"
          onClick={() => showDefenseBattleHistory?.()}
        />
        <MenuButton
          label={t('modes:commonMenu.exchange')}
          variant="orange"
          onClick={() => showExchangeScreen?.()}
        />
      </div>
    </ScreenLayout>
  );
}
