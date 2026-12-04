import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n/index.js';
import { saveDeck } from '../services/deck.js';
import {
  showCardAcquisitionModal,
  showIconAcquisitionModal,
  showPlaymatAcquisitionModal,
  showPremiumAcquisitionModal,
  showSkinAcquisitionModal,
} from '../services/uiGallery.js';
import { showAlertModal } from '../services/uiModals.js';
import { GameState } from '../state/gameState.js';
import {
  calculateFortuneTotalPointsFromCleared,
  fetchPlayerDecks,
  getLatestOwnership,
  getPointConversionModeConfig,
  reconcilePointsWithPurchases,
  savePointsToServer,
} from '../utils/apiUtils.js';
import {
  CHALLENGE_POINTS_KEY,
  CHALLENGE_TOTAL_POINTS_KEY,
  DEFENSE_POINTS_KEY,
  DEFENSE_TOTAL_POINTS_KEY,
  EXCHANGE_LINEUPS_BY_MODE,
  FORTUNE_POINTS_KEY,
  FORTUNE_TOTAL_POINTS_KEY,
  HIGH_DIFFICULTY_POINTS_KEY,
  HIGH_DIFFICULTY_TOTAL_POINTS_KEY,
  INVENTORY_KEY,
  MAX_CARD_COPIES,
  OWNED_PLAYMATS_KEY,
  TOURNAMENT_POINTS_KEY,
  TOURNAMENT_TOTAL_POINTS_KEY,
  UNLOCKED_ICONS_KEY,
  UNLOCKED_PREMIUM_KEY,
  UNLOCKED_SKINS_KEY,
} from '../utils/constants/config.js';
import { setOwnedPlaymats } from '../utils/constants/playmats.js';
import {
  getOrCreateUUID,
  playSound,
  safeParseArray,
} from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

const KEY_MAPPING = {
  challenge: {
    points: CHALLENGE_POINTS_KEY,
    total: CHALLENGE_TOTAL_POINTS_KEY,
  },
  tournament: {
    points: TOURNAMENT_POINTS_KEY,
    total: TOURNAMENT_TOTAL_POINTS_KEY,
  },
  defense: {
    points: DEFENSE_POINTS_KEY,
    total: DEFENSE_TOTAL_POINTS_KEY,
  },
  fortune: {
    points: FORTUNE_POINTS_KEY,
    total: FORTUNE_TOTAL_POINTS_KEY,
  },
  high_difficulty: {
    points: HIGH_DIFFICULTY_POINTS_KEY,
    total: HIGH_DIFFICULTY_TOTAL_POINTS_KEY,
  },
};

/**
 * 交換所画面共通のカスタムフック。
 * ポイントの読み込み、自己修復、サーバー同期、安全なアイテム交換トランザクションを提供します。
 *
 * @param {Object} options
 * @param {string} options.pointsKey - モード識別キー ('fortune' | 'challenge' | 'tournament' | 'defense' | 'high_difficulty')
 * @param {string} [options.pointsLocalKey] - LocalStorage上の所持ポイントキー
 * @param {string} [options.pointsTotalLocalKey] - LocalStorage上の累計ポイントキー
 * @param {string} options.apiEndpoint - サーバー同期先APIファイル名（例: 'update_fortune_points.php'）
 * @param {Array<Object>} [options.lineup] - 交換所アイテム配列（省略時は EXCHANGE_LINEUPS_BY_MODE より解決）
 *   注意: この値は参照が安定している必要があります。ポイント同期 useEffect の依存に含まれるため、
 *   インライン配列リテラルを渡すとサーバー同期が毎レンダーで再実行されます。
 *   動的に生成する場合は、呼び出し側で useMemo などにより参照を固定してください。
 * @returns {Object} 交換所ステートおよびハンドラ関数群
 */
export function useExchangeScreen({
  pointsKey,
  pointsLocalKey: customPointsLocalKey,
  pointsTotalLocalKey: customTotalLocalKey,
  apiEndpoint,
  lineup: customLineup,
}) {
  const pointsLocalKey =
    customPointsLocalKey ||
    KEY_MAPPING[pointsKey]?.points ||
    `mini_card_battle_${pointsKey}_points`;
  const pointsTotalLocalKey =
    customTotalLocalKey ||
    KEY_MAPPING[pointsKey]?.total ||
    `mini_card_battle_${pointsKey}_total_points`;
  const responsePointsField =
    pointsKey === 'defense' ? 'points' : `${pointsKey}_points`;
  const responseTotalPointsField =
    pointsKey === 'defense' ? 'total_points' : `${pointsKey}_total_points`;

  const resolvedLineup = useMemo(
    () => customLineup || EXCHANGE_LINEUPS_BY_MODE[pointsKey] || [],
    [customLineup, pointsKey]
  );

  const [points, setPoints] = useState(() => {
    const rawCur = parseInt(localStorage.getItem(pointsLocalKey), 10) || 0;
    let rawTot = parseInt(localStorage.getItem(pointsTotalLocalKey), 10) || 0;
    // 運命の邂逅（Fortune）の場合、クリア済み特級目標から算出した理論値を真値として確定
    if (pointsKey === 'fortune') {
      rawTot = calculateFortuneTotalPointsFromCleared();
    }
    const initialRecon = reconcilePointsWithPurchases(
      rawCur,
      rawTot,
      resolvedLineup,
      getLatestOwnership(),
      pointsKey
    );
    return {
      current: initialRecon.current,
      total: initialRecon.total,
    };
  });

  const [unlockedSkins, setUnlockedSkins] = useState(() =>
    safeParseArray(UNLOCKED_SKINS_KEY)
  );
  const [unlockedPlaymats, setUnlockedPlaymats] = useState(() =>
    safeParseArray(OWNED_PLAYMATS_KEY)
  );
  const [unlockedIcons, setUnlockedIcons] = useState(() =>
    safeParseArray(UNLOCKED_ICONS_KEY)
  );
  const [unlockedPremium, setUnlockedPremium] = useState(() =>
    safeParseArray(UNLOCKED_PREMIUM_KEY)
  );

  const [inventory, setInventory] = useState(
    () => getLatestOwnership().inventory
  );

  const [pointsUpdated, setPointsUpdated] = useState(false);
  const isExchangingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let currentPts = parseInt(localStorage.getItem(pointsLocalKey), 10) || 0;
    let totalPts = parseInt(localStorage.getItem(pointsTotalLocalKey), 10) || 0;

    // 運命の邂逅（Fortune）の場合、クリア済み特級目標から理論値を確定
    if (pointsKey === 'fortune') {
      totalPts = calculateFortuneTotalPointsFromCleared();
    }

    const fetchPoints = async () => {
      try {
        const result = await fetchPlayerDecks();
        if (cancelled) return;
        const latestOwnership = getLatestOwnership();

        if (result.success && getOrCreateUUID) {
          const myUuid = getOrCreateUUID();
          const myData = result.players?.find((p) => p.uuid === myUuid);
          if (myData) {
            const serverPts = myData[responsePointsField] || 0;
            const serverTotalPts =
              myData[responseTotalPointsField] || serverPts || 0;

            // 共通ポイント変換対象モードの場合、サーバーとローカルの変換累計ポイントをマージ・復元
            const convConfig = getPointConversionModeConfig(pointsKey);
            let shouldSyncConverted = false;
            let convExtraData = {};
            if (convConfig) {
              const localConverted =
                parseInt(localStorage.getItem(convConfig.convertedKey), 10) ||
                0;
              const serverConverted =
                (convConfig.serverConvertedKey
                  ? myData[convConfig.serverConvertedKey]
                  : null) ??
                myData.converted_points ??
                0;
              const mergedConverted = Math.max(localConverted, serverConverted);

              if (mergedConverted > localConverted) {
                localStorage.setItem(
                  convConfig.convertedKey,
                  String(mergedConverted)
                );
              }

              convExtraData.converted_points = mergedConverted;
              if (convConfig.serverConvertedKey) {
                convExtraData[convConfig.serverConvertedKey] = mergedConverted;
              }

              if (localConverted > serverConverted) {
                shouldSyncConverted = true;
              }
            }

            const mergedTotal =
              pointsKey === 'fortune'
                ? calculateFortuneTotalPointsFromCleared()
                : Math.max(totalPts, serverTotalPts);
            const mergedCurrent = Math.max(currentPts, serverPts);

            // 交換済みアイテムと総ポイントによる整合性修復を実行
            const recon = reconcilePointsWithPurchases(
              mergedCurrent,
              mergedTotal,
              resolvedLineup,
              latestOwnership,
              pointsKey
            );

            if (cancelled) return;

            const finalPts = recon.current;
            const finalTotalPts = recon.total;

            setPoints({ current: finalPts, total: finalTotalPts });
            localStorage.setItem(pointsLocalKey, String(finalPts));
            localStorage.setItem(pointsTotalLocalKey, String(finalTotalPts));

            // ローカル・サーバー間の齟齬、または修復が発生した場合はサーバーに最新値を同期
            if (
              currentPts !== finalPts ||
              totalPts !== finalTotalPts ||
              serverPts !== finalPts ||
              serverTotalPts !== finalTotalPts ||
              recon.reconciled ||
              shouldSyncConverted
            ) {
              savePointsToServer(
                apiEndpoint,
                finalPts,
                finalTotalPts,
                convExtraData
              );
            }
          } else {
            // サーバーにプレイヤーデータがない場合でも自己修復を実施
            const convConfig = getPointConversionModeConfig(pointsKey);
            let convExtraData = {};
            if (convConfig) {
              const localConverted =
                parseInt(localStorage.getItem(convConfig.convertedKey), 10) ||
                0;
              convExtraData.converted_points = localConverted;
              if (convConfig.serverConvertedKey) {
                convExtraData[convConfig.serverConvertedKey] = localConverted;
              }
            }

            const recon = reconcilePointsWithPurchases(
              currentPts,
              totalPts,
              resolvedLineup,
              latestOwnership,
              pointsKey
            );
            if (cancelled) return;
            if (recon.reconciled) {
              setPoints({ current: recon.current, total: recon.total });
              localStorage.setItem(pointsLocalKey, String(recon.current));
              localStorage.setItem(pointsTotalLocalKey, String(recon.total));
              savePointsToServer(
                apiEndpoint,
                recon.current,
                recon.total,
                convExtraData
              );
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('ポイント取得・同期中にエラーが発生しました:', err);
        }
      }
    };
    fetchPoints();

    return () => {
      cancelled = true;
    };
  }, [
    pointsUpdated,
    apiEndpoint,
    pointsKey,
    pointsLocalKey,
    pointsTotalLocalKey,
    responsePointsField,
    responseTotalPointsField,
    resolvedLineup,
  ]);

  /**
   * アイテム交換処理。
   * 指定された個数（count）分の交換を行い、サーバー同期の成功を待ってから
   * ローカルストレージ・インベントリをアトミックに確定します。
   *
   * @param {Object} item - 交換対象アイテム
   * @param {number} [count=1] - 交換個数
   * @returns {Promise<void>} 交換処理の完了を示すPromise
   */
  const handleExchange = async (item, count = 1) => {
    if (isExchangingRef.current) return;
    const isCard = item.type === 'card';
    const isPlaymat = item.type === 'playmat';
    const isIcon = item.type === 'icon';
    const isPremium = item.type === 'premium';
    let isAlreadyUnlocked = false;

    // 最新のインベントリから所持枚数と残り交換可能枠を安全に算出
    const currentCardCount = isCard
      ? getLatestOwnership().inventory[item.id] || 0
      : 0;
    const remainingCount = Math.max(0, MAX_CARD_COPIES - currentCardCount);
    const requestedCount = Math.max(1, Math.floor(Number(count) || 1));
    // 請求個数は残り枠を上限として安全に制限（過剰請求・ポイント消失バグを防止）
    const safeCount = isCard ? Math.min(requestedCount, remainingCount) : 1;

    if (isCard) {
      isAlreadyUnlocked = safeCount === 0;
    } else if (isPlaymat) {
      isAlreadyUnlocked = unlockedPlaymats.includes(item.id);
    } else if (isIcon) {
      isAlreadyUnlocked = unlockedIcons.includes(item.id);
    } else if (isPremium) {
      isAlreadyUnlocked = unlockedPremium.includes(item.id);
    } else {
      isAlreadyUnlocked = unlockedSkins.includes(item.id);
    }

    if (isAlreadyUnlocked) {
      showAlertModal(t('exchange:alerts.alreadyMaxedOrUnlocked'));
      return;
    }

    if (!Number.isFinite(item.cost) || item.cost < 0) {
      showAlertModal(t('exchange:alerts.invalidExchangeInfo'));
      return;
    }

    const totalCost = item.cost * safeCount;
    if (points.current < totalCost) {
      showAlertModal(t('exchange:alerts.insufficientPoints'));
      return;
    }

    isExchangingRef.current = true;

    try {
      playSound(SOUNDS?.seCardPlace);
      const newPts = points.current - totalCost;

      // 【重要】サーバーへの同期完了（成功）を厳格に確認してからローカルのポイント減算・アイテム付与を確定
      const saveSuccess = await savePointsToServer(
        apiEndpoint,
        newPts,
        points.total
      );

      if (!saveSuccess) {
        showAlertModal(t('exchange:alerts.syncFailed'));
        return;
      }

      // サーバー同期成功時のみローカルデータをアトミックに更新
      localStorage.setItem(pointsLocalKey, String(newPts));
      setPoints((prev) => ({ ...prev, current: newPts }));

      if (item.type === 'card') {
        const latestInventory = getLatestOwnership().inventory;
        const currentCount = latestInventory[item.id] || 0;
        const newInventory = {
          ...latestInventory,
          [item.id]: Math.min(MAX_CARD_COPIES, currentCount + safeCount),
        };
        Object.assign(GameState, { playerInventory: newInventory });
        localStorage.setItem(INVENTORY_KEY, JSON.stringify(newInventory));
        setInventory(newInventory);
        if (typeof saveDeck === 'function') saveDeck();
        showCardAcquisitionModal(item.id);
      } else if (item.type === 'playmat') {
        const newUnlocked = [
          ...new Set([
            ...safeParseArray(OWNED_PLAYMATS_KEY),
            ...(Array.isArray(GameState.ownedPlaymats)
              ? GameState.ownedPlaymats
              : []),
            item.id,
          ]),
        ];
        localStorage.setItem(OWNED_PLAYMATS_KEY, JSON.stringify(newUnlocked));
        Object.assign(GameState, { ownedPlaymats: newUnlocked });
        setOwnedPlaymats(newUnlocked);
        setUnlockedPlaymats(newUnlocked);
        showPlaymatAcquisitionModal(item.name, item.id);
      } else if (item.type === 'icon') {
        const newUnlocked = [
          ...new Set([
            ...safeParseArray(UNLOCKED_ICONS_KEY),
            ...(Array.isArray(GameState.unlockedIcons)
              ? GameState.unlockedIcons
              : []),
            item.id,
          ]),
        ];
        localStorage.setItem(UNLOCKED_ICONS_KEY, JSON.stringify(newUnlocked));
        Object.assign(GameState, { unlockedIcons: newUnlocked });
        setUnlockedIcons(newUnlocked);
        showIconAcquisitionModal(item.name, item.id);
      } else if (item.type === 'premium') {
        const newUnlocked = [
          ...new Set([
            ...safeParseArray(UNLOCKED_PREMIUM_KEY),
            ...(Array.isArray(GameState.unlockedPremiumCards)
              ? GameState.unlockedPremiumCards
              : []),
            item.id,
          ]),
        ];
        localStorage.setItem(UNLOCKED_PREMIUM_KEY, JSON.stringify(newUnlocked));
        Object.assign(GameState, { unlockedPremiumCards: newUnlocked });
        setUnlockedPremium(newUnlocked);
        showPremiumAcquisitionModal(item.id);
      } else {
        const newUnlocked = [
          ...new Set([
            ...safeParseArray(UNLOCKED_SKINS_KEY),
            ...(Array.isArray(GameState.unlockedSkins)
              ? GameState.unlockedSkins
              : []),
            item.id,
          ]),
        ];
        localStorage.setItem(UNLOCKED_SKINS_KEY, JSON.stringify(newUnlocked));
        Object.assign(GameState, { unlockedSkins: newUnlocked });
        setUnlockedSkins(newUnlocked);
        showSkinAcquisitionModal(item.name, item.id);
      }

      setPointsUpdated((prev) => !prev);
    } catch (e) {
      console.error('交換処理中に例外が発生しました:', e);
      showAlertModal(t('exchange:alerts.exchangeError'));
    } finally {
      isExchangingRef.current = false;
    }
  };

  /**
   * デバッグ用のポイント付与関数。
   * 指定されたポイントを加算し、LocalStorageとサーバーへの保存、および整合性修復と再同期契機（pointsUpdated）を発火します。
   *
   * @param {number} [amount=100] - 付与するポイント量
   * @returns {void}
   */
  const grantDebugPoints = (amount = 100) => {
    const rawCur =
      parseInt(localStorage.getItem(pointsLocalKey), 10) || points.current || 0;
    const rawTot =
      parseInt(localStorage.getItem(pointsTotalLocalKey), 10) ||
      points.total ||
      0;
    const nextCurrent = rawCur + amount;
    const nextTotal = rawTot + amount;

    localStorage.setItem(pointsLocalKey, String(nextCurrent));
    localStorage.setItem(pointsTotalLocalKey, String(nextTotal));
    setPoints({ current: nextCurrent, total: nextTotal });

    if (apiEndpoint) {
      savePointsToServer(apiEndpoint, nextCurrent, nextTotal);
    }
    setPointsUpdated((prev) => !prev);
  };

  return {
    points,
    setPoints,
    unlockedSkins,
    unlockedPlaymats,
    unlockedIcons,
    unlockedPremium,
    inventory,
    lineup: resolvedLineup,
    handleExchange,
    grantDebugPoints,
    pointsUpdated,
    setPointsUpdated,
  };
}
