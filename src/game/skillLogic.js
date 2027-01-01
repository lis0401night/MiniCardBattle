import { isEnglish, t } from '../i18n/index.js';
import {
  getCardName,
  getKeywordLabel,
  getSkillName,
  resolveSkillPopupLabel,
} from '../i18n/masterAccessors.js';
import { getIsHost } from '../services/multiplayer.js';
import {
  playSummonAnimation,
  renderBoard,
  renderHand,
  showSpeechBubble,
  updateDeckDisplay,
  updateHPBar,
} from '../services/uiBattle.js';
import { GameState } from '../state/gameState.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import { CHARACTERS, getSkinImage } from '../utils/constants/characters.js';
import {
  PLACE_ANIMATION_DURATION,
  VALKYRIA_GUARD_POPUP_COLOR,
} from '../utils/constants/config.js';
import { waitAIThinkingDelay } from './battle/thinkingState.js';
import {
  ACTIVE_SKILLS,
  PASSIVE_SKILLS,
  SKILLS,
} from '../utils/constants/skills.js';
import { playCardVoice } from '../utils/constants/voices.js';
import {
  applyUnleashSkill,
  checkIsEasyAI,
  clearCardAbilities,
  consumeStartupSkill,
  createDamagePopup,
  decayCardStatus,
  findCardIndexInZone,
  getCardCurrentPower,
  getCardImgUrl,
  grantCardSkill,
  grantCardStatus,
  getSeededRandom,
  getSkillTargetKind,
  getSkillTargetLabel,
  getSkillValue,
  hasSkill,
  isLocalEnvironment,
  isSpecialCard,
  playSound,
  registerSkillResolvingSpawn,
  releaseSkillResolvingSpawns,
  shuffleArray,
  sleep,
  createGraveKeeperEvents,
  createWatchEvents,
  resolveCardSupremacySkills,
  triggerShakeAnimation,
  unmergeCardSkills,
  matchesCardIds,
  matchesCardKeyword,
  matchesEvolveTarget,
  matchesInvokeTarget,
  matchesResurrectTarget,
  matchesSummonTarget,
  matchesUnionMaterial,
  matchesAssembleTarget,
  matchesPuppetTarget,
  checkHasAllFormsOnBoard,
  collectPresentBoardTargets,
  checkIsOnlineMode,
} from '../utils/gameUtils.js';
import { SOUNDS, playSkillSound } from '../utils/sounds.js';
import {
  applyEquipment,
  canEquipCard,
  checkWinCondition,
  checkAndTriggerCounter,
  cleanupDestroyedCards,
  confirmOverwrittenLane, // 【追加】根本的リファクタリング用
  consumeAIAction,
  createUnionCard,
  discardCard,
  discardCardsFromHand,
  discardCardsFromDeck,
  drawCard,
  executeSingleCombat,
  hasActiveSkill,
  playCard,
  resolveOnPlaySkill,
  waitPlayerAlliedLaneSelection,
  waitPlayerDiscardSelection,
  waitPlayerDualDiscardSelection,
  waitPlayerEnemyLaneSelection,
  waitPlayerHandSelection,
  waitPlayerInvokeCardSelection,
  waitPlayerInvokeSacrificeSelection,
  waitPlayerEvolveCardSelection,
  waitPlayerEvolveSacrificeSelection,
  waitPlayerLaneSelection,
  waitSkillChoice,
  triggerRetaliateSkill,
  getValidSummonLanes,
} from './battle/index.js';
import {
  applyActiveSkillLogic,
  canCardBeDestroyed,
  getDamageBlockType,
  isLaneSealed,
  isValkyriaGuardActive,
  VALKYRIA_GUARD_TURNS,
  BLOCK_TYPE_EVENT_MAP,
  SUPREMACY_REQUIRED_BASE_POWER,
  isReverseActive,
  isWatchActive,
} from './engine.js';
import { playEvents } from './eventRenderer.js';
import { scanMissionEvents } from './missionLogic.js';
import { hideMessage, showMessage } from './tutorialEngine.js';
import { evaluateBestLanesForToken } from './ai.js';
import {
  evaluateBestResurrectChoice,
  evaluateAdhocInspireChoice,
  evaluateAdhocProtectionChoice,
  evaluateAdhocGrantSkillChoice,
  evaluateAdhocExecuteChoice,
  evaluateAdhocCullChoice,
  evaluateAdhocSummonMove,
  evaluateAdhocAssembleMove,
  evaluateAdhocInvokeMove,
  evaluateAdhocEvolveMove,
} from './ai_normal.js';

/**
 * トークンを生成・追加する親カードがシャイン状態かどうかを解決する共通ヘルパー。
 * カード個別の isShine フラグを優先し、未定義時は非トークンの青側（プレイヤー）カードのみ shineCards 設定へフォールバックする。
 *
 * @param {object|null|undefined} parentCard - トークンを生成する元のカードオブジェクト
 * @param {'blue'|'red'} owner - 親カードの所有者陣営
 * @returns {boolean} 親カードがシャイン状態であれば true
 */
function resolveParentCardShine(parentCard, owner) {
  if (!parentCard) return false;
  if (parentCard.isShine !== undefined) {
    return Boolean(parentCard.isShine);
  }
  if (parentCard.isToken) {
    return false;
  }
  return (
    owner === 'blue' &&
    Boolean(
      GameState.shineCards &&
      GameState.shineCards.includes(parentCard.baseId || parentCard.id)
    )
  );
}

/**
 * 既存カードの「起動(startup)」スキルによる配置消滅処理を実行する共通ヘルパー。
 * 消滅するカード本体および保持している付属物（装備カード・合体素材等）を安全に墓地へ返却・初期化します。
 * @param {string} owner - 起動カードの所有者 ('blue' | 'red')
 * @param {object} existingCard - 盤面の起動カード
 * @param {number} targetLane - 対象レーン
 * @param {object} cardToDiscard - 起動によって消滅（墓地送り）となるカード
 * @param {string} [discardOwner=owner] - 消滅カードの返却先所有者
 */
export async function handleStartupDispelled(
  owner,
  existingCard,
  targetLane,
  cardToDiscard,
  discardOwner = owner
) {
  if (!existingCard) return;

  // 1. 起動カードから startup / defender を除去し、スタン状態・バッジを確実に解除
  consumeStartupSkill(existingCard);

  // 2. 消滅したカードを安全に墓地に送る（付属物の墓地返却・ステータス初期化を含む）
  if (cardToDiscard) {
    await discardCard(discardOwner, cardToDiscard, undefined, false);
  }

  // 3. 起動消滅のVFX/SE再生
  const targetEl = document.querySelector(
    `#${owner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
  );
  if (targetEl) {
    createDamagePopup(
      targetEl,
      resolveSkillPopupLabel('startup', '起動'),
      '#facc15'
    );
    playSound(SOUNDS.seSkill);
  }
}

/**
 * 山札（デッキ）から取り出して初期ステータスへ復元したカードを、指定した自陣レーンへ「召喚」し、
 * 専用VFX・召喚アニメーション・確定直前の封印確認・起動/合体/装備/上書き判定・誘発チェック・召喚時オンプレイ能力解決・デッキシャッフルを一括実行する共通ヘルパー。
 * 「召集（assemble）」、「招来（invoke）」の山札召喚分岐、およびリーダースキル「次元斬（daemon_call）」「万魔の招来（demonic_call）」で共通利用する。
 *
 * @param {'blue' | 'red'} owner - 召喚を行うプレイヤー陣営
 * @param {Array<object>} deck - 対象プレイヤーの山札配列（既に該当カードを取り除いた状態）
 * @param {object} restoredCard - マスタデータから初期ステータスへ復元済みの召喚カード
 * @param {number} targetLane - 召喚先のレーン番号 (0〜2)
 * @param {object|null} [sourceCardForCleanup=null] - スキル発動元カード（cleanupDestroyedCards の誤破壊除外用）
 * @param {string} [eventSource='assemble'] - イベントログに記録する召喚ソース識別子
 * @param {string|null} [summonVfxId=null] - 召喚時にレーンへ再生する専用VFX ID（例: 'anm_summon_daughter'）
 * @param {Function|null} [onCommit=null] - 盤面への召喚確定直前に呼び出される通知コールバック（山札返却ガード解除用）
 * @param {boolean} [shouldShuffleDeck=true] - 召喚完了後に元デッキ配列をシャッフルするかどうか（特殊デッキからの召喚時は false）
 * @returns {Promise<boolean>} 召喚が確定・実行された場合は true、封印レーン等により拒否された場合は false
 */
export async function executeSummonRestoredCardFromDeck(
  owner,
  deck,
  restoredCard,
  targetLane,
  sourceCardForCleanup = null,
  eventSource = 'assemble',
  summonVfxId = null,
  onCommit = null,
  shouldShuffleDeck = true
) {
  if (
    targetLane < 0 ||
    targetLane > 2 ||
    isLaneSealed(GameState, owner, targetLane) ||
    isWatchActive(GameState)
  ) {
    return false;
  }

  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;

  // リーダースキル等による専用召喚VFX（次元斬の次元ゲートなど）を対象レーンに再生
  if (summonVfxId && window.triggerVfx) {
    await sleep(200);
    await window.triggerVfx(summonVfxId, owner, targetLane);
  }

  // カード固有の召喚アニメーションを再生
  await playSummonAnimation(restoredCard, owner);

  // 【最優先グローバルルール】演出待機後の確定直前にも封印状態・監視状態を再確認し、
  // 封印レーンや監視下でのデッキ召喚確定・既存カード上書き破棄を確実に阻止する
  if (isLaneSealed(GameState, owner, targetLane) || isWatchActive(GameState)) {
    return false;
  }

  if (typeof onCommit === 'function') {
    onCommit();
  }

  const existingCard = board[targetLane];
  const unionSkill =
    restoredCard.skills && restoredCard.skills.find((s) => s.id === 'union');
  const unionMasterData =
    existingCard && unionSkill && matchesUnionMaterial(existingCard, unionSkill)
      ? CARD_MASTER.find((c) => c.id === unionSkill.summonId)
      : null;

  if (existingCard && hasSkill(existingCard, 'startup')) {
    await handleStartupDispelled(owner, existingCard, targetLane, restoredCard);
    // 召喚行為の一環として相手の誘発スキルチェック
    await checkAndTriggerCounter(owner, restoredCard, targetLane);
  } else if (existingCard && unionMasterData) {
    const unionCard = createUnionCard(
      owner,
      existingCard,
      restoredCard,
      unionMasterData
    );
    // 合体召喚完了・相手の「誘発」解決中も自身の召喚処理完了まで保護フラグを維持し、例外中断時も確実に解除する
    unionCard.isSkillResolving = true;
    board[targetLane] = unionCard;

    try {
      const callEvents = [
        {
          type: 'summon_card',
          side: owner,
          lane: targetLane,
          card: unionCard,
          source: 'union',
          keepSkillResolving: true,
        },
      ];
      await playEvents(callEvents);

      // 相手の誘発スキルチェック
      await checkAndTriggerCounter(owner, unionCard, targetLane);

      if (hasActiveSkill(unionCard)) {
        await resolveOnPlaySkill(owner, targetLane, unionCard);
      } else {
        unionCard.skillTriggered = true;
      }
    } finally {
      if (unionCard.isSkillResolving) {
        unionCard.isSkillResolving = false;
        releaseSkillResolvingSpawns(unionCard);
      }
    }
    await cleanupDestroyedCards(sourceCardForCleanup);
  } else if (canEquipCard(restoredCard, board[targetLane])) {
    const targetCard = board[targetLane];
    const prevResolving = Boolean(targetCard.isSkillResolving);
    targetCard.isSkillResolving = true;

    try {
      const { equipSkills, mergedSkillRefs } = applyEquipment(
        targetCard,
        restoredCard
      );
      const callEvents = [
        {
          type: 'summon_card',
          side: owner,
          lane: targetLane,
          card: targetCard,
          source: 'equip',
          keepSkillResolving: true,
        },
      ];
      await playEvents(callEvents);

      // 召喚行為の一環として相手の誘発スキルチェック（アクティブスキル解決前）
      await checkAndTriggerCounter(owner, targetCard, targetLane);

      // 装備されたカードが持っていたアクティブスキルを即時発動させる
      if (board[targetLane] === targetCard) {
        for (let i = 0; i < equipSkills.length; i++) {
          const sk = equipSkills[i];
          const canTriggerEquipSkill = board.includes(targetCard)
            ? hasSkill(targetCard, sk.id)
            : Boolean(targetCard.isSkillResolving);
          if (ACTIVE_SKILLS.includes(sk.id) && canTriggerEquipSkill) {
            const remainingEquipSkills = equipSkills
              .slice(i + 1)
              .filter((s) => ACTIVE_SKILLS.includes(s.id));
            await sleep(50);
            const enhancedSk = {
              ...sk,
              _sourceChoices: sk._sourceChoices || restoredCard.choices,
              _sourceChoices2: sk._sourceChoices2 || restoredCard.choices2,
              _sourceSupremacySkills:
                sk._sourceSupremacySkills || restoredCard.supremacySkills,
            };
            await resolveActiveSkillEffect(
              owner,
              targetLane,
              targetCard,
              sk.id,
              sk.value,
              enhancedSk,
              remainingEquipSkills
            );
            const targetSk = mergedSkillRefs?.[i];
            if (targetSk && typeof targetSk === 'object') {
              targetSk.triggered = true;
            }
            if (GameState.isBattleEnded) break;
          }
        }
      }
    } finally {
      if (!prevResolving) {
        targetCard.isSkillResolving = false;
        releaseSkillResolvingSpawns(targetCard);
      }
    }
    await cleanupDestroyedCards(sourceCardForCleanup);
  } else {
    restoredCard.uid = `${owner}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`;
    restoredCard.owner = owner;

    // 配置の瞬間に既存カードを安全に墓地へ送る（直前で非封印を確認済み）
    if (board[targetLane]) {
      if (!(await discardCard(owner, board[targetLane], targetLane, false))) {
        board[targetLane] = null;
      }
    }
    board[targetLane] = restoredCard;

    // 登場演出および相手の「誘発」解決中も自身の召喚処理完了まで保護フラグを立て、例外中断時も確実に解除する
    restoredCard.isSkillResolving = true;

    try {
      const callEvents = [
        {
          type: 'summon_card',
          side: owner,
          lane: targetLane,
          card: restoredCard,
          source: eventSource,
          keepSkillResolving: true,
        },
      ];
      await playEvents(callEvents);

      // 相手の誘発スキルチェック
      await checkAndTriggerCounter(owner, restoredCard, targetLane);

      if (hasActiveSkill(restoredCard)) {
        await resolveOnPlaySkill(owner, targetLane, restoredCard);
      } else {
        restoredCard.skillTriggered = true;
      }
    } finally {
      if (restoredCard.isSkillResolving) {
        restoredCard.isSkillResolving = false;
        releaseSkillResolvingSpawns(restoredCard);
      }
    }
    await cleanupDestroyedCards(sourceCardForCleanup);
  }

  // 山札からの召喚完了後、必要であればデッキをシャッフルして枚数表示を更新する
  if (shouldShuffleDeck) {
    shuffleArray(deck);
  }
  updateDeckDisplay(owner);
  await sleep(300);
  return true;
}

/**
 * リーダーへのダメージを適用し、戦乙女の加護判定およびダメージ演出・ミッション報告を一括処理する共通ヘルパー
 * 加護が有効な場合はダメージを無効化し、「加護」ポップアップを表示します。
 *
 * @param {string} targetSide - ダメージを受ける対象サイド ('blue' または 'red')
 * @param {number} dmg - 与えるダメージ量
 * @param {string} source - ダメージ発生源のスキルID
 * @param {Object|null} [card=null] - アクション発動カード（簒奪判定用）
 * @param {string|null} [owner=null] - アクション発動者サイド ('blue' または 'red')
 * @returns {Promise<boolean>} ダメージが適用された場合は true、加護等で無効化された場合は false
 */
async function applyLeaderDamageWithGuard(
  targetSide,
  dmg,
  source,
  card = null,
  owner = null
) {
  if (dmg <= 0) return false;

  const isTargetEnemy = targetSide === 'red';
  const targetHpEl = document.getElementById(
    isTargetEnemy ? 'enemy-hp-fill' : 'player-hp-fill'
  );
  const targetPlaymat = document.getElementById(
    isTargetEnemy ? 'playmat-enemy' : 'playmat-player'
  );

  if (isValkyriaGuardActive(GameState, targetSide)) {
    if (targetHpEl)
      createDamagePopup(
        targetHpEl,
        resolveSkillPopupLabel('valkyria_guard', '加護'),
        VALKYRIA_GUARD_POPUP_COLOR
      );
    playSound(SOUNDS.seSkill);
    // 加護によりダメージが無効化されたため、簒奪（extort）は発動しない
    updateHPBar();
    await sleep(400);
    return false;
  }

  scanMissionEvents(GameState, [
    {
      type: 'damage_player',
      side: targetSide,
      amount: dmg,
      source: source,
    },
  ]);

  if (isTargetEnemy) {
    GameState.enemyHP = Math.max(0, GameState.enemyHP - dmg);
  } else {
    GameState.playerHP = Math.max(0, GameState.playerHP - dmg);
  }
  if (targetHpEl) createDamagePopup(targetHpEl, `-${dmg}`, '#ef4444');
  triggerShakeAnimation(targetPlaymat);
  showSpeechBubble(targetSide, dmg);

  playSound(SOUNDS.seDamage);

  if (card && owner) {
    await triggerExtortInAction(card, owner);
  }
  updateHPBar();
  checkWinCondition();
  await sleep(400);
  return true;
}

/**
 * Mini Card Battle - Skill Implementation Logic
 * 分割されたスキル実行ロジック
 *
 * =========================================================================
 * 【開発ガイドライン：新規アクティブスキルを追加・更新する際の実装統一ルール】
 *
 * 演出（VFXエフェクトや固有SE）を伴うアクティブスキルを追加する際は、以下の構成に従ってください。
 *
 * 1. 実画面での適用と演出（実プレイ時）
 *    - 実プレイ時の演出と処理は、この「src/game/skillLogic.js」内の
 *      「resolveActiveSkillEffect」の個別ロジック分岐（else if 分岐）で行います。
 *    - その中で直接「window.triggerVfx(...)」を呼び出し、実際の盤面状態やHP等の更新、
 *      およびReact UIの更新（updateCardVisualsReact 等）をその場で一貫して記述します。
 *    - 重複するポップアップや共通のSEを防ぐため、必要に応じて「EXCLUDE_POPUP_SKILLS」や
 *      「playSkillSound」の除外対象リストへ追加します。
 *
 * 2. シミュレーション（AI思考時）
 *    - AIの思考シミュレーション用の処理は、「src/game/engine.js」内の
 *      「applyActiveSkillLogic」で行います。
 *    - シミュレーション用の処理では、描画（VFX、DOM、React等）に一切依存せず、
 *      演出イベント（vfx_trigger等）も一切積まずに、純粋な状態データのみを更新するようにします。
 *
 * ※注意：石化（petrify）、英雄（hero）、逆境（adversity）、代償（sacrifice）は
 *   上記設計（パターンA：直接トリガー型）に統一されています。
 * =========================================================================
 */

/**
 * 複数の対象カードを一括して破壊（無効化、アニメーション、墓地送り）する共通処理。
 * @param {Array<{lane: number, card: Object, side: string}>} targets
 */
async function executeGroupDestruction(targets) {
  if (targets.length === 0) return;

  let anyValidTarget = false;
  let playedVoices = new Set();
  for (let target of targets) {
    const sidePrefix = target.side === 'blue' ? 'player' : 'enemy';
    const tgtEl = document.querySelector(
      `#${sidePrefix}-lanes .cell[data-lane="${target.lane}"] .card`
    );

    if (!canCardBeDestroyed(GameState, target.card, target.side)) {
      // 「無効」または「戦乙女の加護」を持つカードは破壊されない
      if (tgtEl) {
        const isGuard = isValkyriaGuardActive(GameState, target.side);
        createDamagePopup(
          tgtEl,
          isGuard
            ? resolveSkillPopupLabel('valkyria_guard', '加護')
            : t('battle:popups.immune'),
          isGuard ? VALKYRIA_GUARD_POPUP_COLOR : '#94a3b8'
        );
      }
    } else {
      // React State経由で揺れアニメーションクラスを付与
      target.card.animClass = 'anim-shake';

      if (tgtEl) {
        createDamagePopup(tgtEl, t('battle:popups.destroy'), '#ef4444');
      }
      if (
        target.card.voiceCategory &&
        !playedVoices.has(target.card.voiceCategory)
      ) {
        playCardVoice(target.card, 'death');
        playedVoices.add(target.card.voiceCategory);
      }
      anyValidTarget = true;
    }
  }

  // アニメーション表示のために再描画
  renderBoard();

  if (anyValidTarget) {
    playSound(SOUNDS.seDestroy);
  }
  await sleep(400); // 破壊または無効演出待ち

  const destroyedSides = [];
  for (let target of targets) {
    if (canCardBeDestroyed(GameState, target.card, target.side)) {
      delete target.card.animClass;
      const eB =
        target.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
      if (!(await discardCard(target.side, target.card, target.lane, true)))
        eB[target.lane] = null;
      destroyedSides.push(target.side);
    }
  }
  // 破壊された陣営の生存カードに対する「報復」スキルの誘発（全カード除去後に実施）
  for (const side of destroyedSides) {
    triggerRetaliateSkill(side);
  }
  renderBoard();
  await sleep(500);
  // 墓地送り完了後はカードが盤面から消去されるため、DOM操作でのクリーンアップは不要です
}

/**
 * アクティブスキル（召喚時、またはカード選択時）の効果を個別に解決・実行します。
 *
 * @param {'blue'|'red'} o スキルを発動したプレイヤー陣営
 * @param {number} l スキルを発動したレーンインデックス (0〜2)
 * @param {object} c スキルを発動したカードオブジェクト
 * @param {string} skillId 発動するスキルの識別子
 * @param {number|undefined} skillValue スキル効果値（パワーや対象枚数など）
 * @param {object|null} [skObj=null] スキル定義オブジェクト（省略時は c.skills からフォールバック解決）
 * @param {Array<object>} [remainingSkills=[]] 後続で待機している未解決スキル群
 * @returns {Promise<void>}
 */
export async function resolveActiveSkillEffect(
  o,
  l,
  c,
  skillId,
  skillValue,
  skObj = null,
  remainingSkills = []
) {
  if (GameState.isBattleEnded) return;

  // 後続で待機している未解決スキル群（引数、またはカードの pendingSkills プロパティから取得）
  const pendingSkills =
    Array.isArray(remainingSkills) && remainingSkills.length > 0
      ? remainingSkills
      : Array.isArray(c?.pendingSkills)
        ? c.pendingSkills
        : [];

  const currentSkill =
    skObj ||
    (Array.isArray(c?.skills) ? c.skills.find((s) => s.id === skillId) : null);
  const popupBoard =
    o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  // スキル解決途中でカード自身が破壊・離脱した場合（例：慈悲なき提督の自身処刑後の使役）も
  // 発動元レーン上にポップアップを表示できるよう、盤面に見つからない場合は元のレーン l を使用する。
  // また、カード要素（.card）ではなくレーン要素（.cell）を直接参照することで、カード不在時も同一位置に表示する。
  const currentCardLane = c ? popupBoard.indexOf(c) : -1;
  const popupLane = currentCardLane !== -1 ? currentCardLane : l;
  const cEl =
    popupLane !== null && popupLane !== undefined && popupLane !== -1
      ? document.querySelector(
          `#${o === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${popupLane}"]`
        )
      : null;

  // 演出用のポップアップと音（一括した基本演出）
  // 演出用のポップアップと音（一括した基本演出）
  // ※ すでに個別ロジック内で個別の色やタイミングで createDamagePopup を実行しているスキルは除外する
  const EXCLUDE_POPUP_SKILLS = [
    'draw',
    'shuffle',
    'fate',
    'toxic',
    'bind',
    'freeze',
    'loss',
    'burial',
    'recurse',
    'bless',
    'call',
    'reinforce',
    'metamorph',
    'petrify',
    'sacrifice',
    'heal',
    'heal_void',
    'unleash',
  ];

  if (ACTIVE_SKILLS.includes(skillId)) {
    // VFX演出を持つスキルは、VFX側で効果音（se）が再生されるため、ここでの重複再生を無効化する
    if (
      ![
        'hero',
        'adversity',
        'toxic',
        'freeze',
        'bind',
        'seal',
        'snipe',
        'snipe_void',
        'spread',
        'artillery',
        'dominate',
        'heal',
        'heal_void',
        'metamorph',
        'petrify',
        'sacrifice',
        'cull',
        'execute',
        'call',
      ].includes(skillId)
    ) {
      playSkillSound(skillId);
    }
    const labels = {
      support: '援護',
      hero: '英雄',
      lone_wolf: '単騎',
      portent: '凶兆',
      morph: '変化',
      spread: '拡散',
      snipe: '狙撃',
      berserk: '狂乱',
      heal: '回復',
      charge: '充填',
      sacrifice: '代償',
      soul_bind: '魂縛',
      quick: '速攻',
      oblivion: '沈黙',
      silence: '忘却',
      trigger: '誘発',
      choice: '選択',
      artillery: '砲撃',
      decree: '宣告',
      standby: '待機',
      resurrect: '復活',
      servant: '使役',
      summon: '召喚',
      ambush: '奇襲',
      clone: '分身',
      salvage: '回収',
      dispel: '解除',
      seal: '結界',
      crush: '粉砕',
      treason: '反逆',
      adversity: '逆境',
      double_power: '倍化',
      decay: '減衰',
      puppet: '傀儡',
      leap: '跳躍',
      forge: '鍛造',
      explore: '探索',
      cull: '選別',
      execute: '処刑',
      dominate: '支配',
      buff_void: '強化(虚)',
      snipe_void: '狙撃(虚)',
      heal_void: '回復(虚)',
      support_void: '援護(虚)',
      call: '号令',
      bless: '祝福',
      draw: '入替',
      spend: '消費',
      stealth: '潜伏',
      force: '命令',
      // TODO: 内部ID 'metamorph' は将来 'shapeshift' 等へリネーム予定
      metamorph: '変幻',
      shuffle: '攪乱',
      fate: '運命',
      reinforce: '増援',
      toxic: '有毒',
      // deteriorate: '劣化', // 【未実装】劣化能力は現時点では実装を見送り
      convert: '対価',
      invade: '侵略',
      petrify: '石化',
      freeze: '凍結',
      loss: '喪失',
      burial: '埋葬',
      recurse: '再帰',
      replicate: '複製',
      hack: '改竄',
      grant: '付与',
      bind: '拘束',
      buff: '強化',
      reverse: '反転',
      inspire: '鼓舞',
      supremacy: '覇道',
      unleash: '解放',
      assemble: '召集',
      invoke: '招来',
      evolve: '進化',
      protection: '保護',
    };
    const basePopupLabel = resolveSkillPopupLabel(
      skillId,
      labels[skillId] || SKILLS[skillId]?.name || ''
    );
    let popupLabel = basePopupLabel;
    const TARGET_RULE_SKILLS = [
      'summon',
      'call',
      'explore',
      'resurrect',
      'assemble',
      'trigger',
      'grant',
    ];
    if (TARGET_RULE_SKILLS.includes(skillId)) {
      const targetLabel = getSkillTargetLabel(currentSkill);
      if (targetLabel) {
        popupLabel = t('battle:popups.callWithTarget', {
          skill: basePopupLabel,
          target: targetLabel,
        });
      }
    }
    if (!EXCLUDE_POPUP_SKILLS.includes(skillId)) {
      if (cEl) createDamagePopup(cEl, popupLabel, '#facc15');
      await sleep(200); // Popupを見せる間
    }
  }

  // --- ロジックの実行 (Engineの呼び出し) ---
  const currentState = {
    playerBoard: GameState.playerBoard.map((c) =>
      c ? JSON.parse(JSON.stringify(c)) : null
    ),
    enemyBoard: GameState.enemyBoard.map((c) =>
      c ? JSON.parse(JSON.stringify(c)) : null
    ),
    playerHP: GameState.playerHP,
    enemyHP: GameState.enemyHP,
    playerMaxHP: GameState.playerMaxHP,
    enemyMaxHP: GameState.enemyMaxHP,
    playerSP: GameState.playerSP,
    enemySP: GameState.enemySP,
    playerHand: JSON.parse(JSON.stringify(GameState.playerHand)),
    enemyHand: JSON.parse(JSON.stringify(GameState.enemyHand)),
    playerDiscard: JSON.parse(JSON.stringify(GameState.playerDiscard)),
    enemyDiscard: JSON.parse(JSON.stringify(GameState.enemyDiscard)),
    playerSpecialDeck: JSON.parse(
      JSON.stringify(GameState.playerSpecialDeck || [])
    ),
    enemySpecialDeck: JSON.parse(
      JSON.stringify(GameState.enemySpecialDeck || [])
    ),
    playerConfig: GameState.playerConfig,
    enemyConfig: GameState.enemyConfig,
    valkyriaGuardBlue: GameState.valkyriaGuardBlue || 0,
    valkyriaGuardRed: GameState.valkyriaGuardRed || 0,
    turnCount: GameState.turnCount || 0,
    firstPlayer: GameState.firstPlayer,
  };

  if (skillId === 'summon') {
    let selectedIdx = -1;
    let selectedLane = -1;
    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;

    const targetIds =
      currentSkill?.targetIds ||
      (currentSkill?.targetId ? [currentSkill.targetId] : null);
    const targetKeyword = currentSkill?.targetKeyword;
    const rawSkillIds = Array.isArray(currentSkill?.targetSkills)
      ? currentSkill.targetSkills.filter(Boolean)
      : typeof currentSkill?.targetSkills === 'string' &&
          currentSkill.targetSkills.trim() !== ''
        ? [currentSkill.targetSkills.trim()]
        : currentSkill?.targetSkill
          ? [currentSkill.targetSkill]
          : [];
    const targetSkills = [...new Set(rawSkillIds)];
    const reqPower = skillValue;

    const isSelf = Boolean(currentSkill?.self || currentSkill?.targetSelf);
    const isTargetToken = Boolean(
      currentSkill?.targetToken || currentSkill?.targetType === 'token'
    );
    const selfId = c ? c.baseId || c.id : null;
    const isExcludeBoard = Boolean(currentSkill?.excludeBoard);
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const { presentBoardCards, presentBoardIds } = collectPresentBoardTargets(
      myBoard,
      isExcludeBoard
    );

    /**
     * 手札内のカードが召喚スキルの対象として有効か判定する（共通関数 matchesSummonTarget に委譲）。
     *
     * @param {object|null|undefined} card - 判定対象のカードオブジェクト
     * @returns {boolean} 召喚対象として有効であれば true
     */
    const isValidSummonCard = (card) =>
      matchesSummonTarget(card, currentSkill, {
        selfId,
        presentBoardIds,
        presentBoardCards,
      });

    if (
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp'
    ) {
      // 事前計画キューに残骸があれば消費（クリーンアップ）する
      consumeAIAction(skillId);

      if (checkIsEasyAI()) {
        // Easy AI: 条件を満たす最初のカードを選択し、合法なレーンへ安全に召喚
        const foundIdx = h.findIndex((card) => isValidSummonCard(card));
        if (foundIdx !== -1) {
          selectedIdx = foundIdx;
          const pickedCard = h[foundIdx];
          const validLanes = getValidSummonLanes(o, pickedCard);
          if (validLanes.length > 0) {
            const emptyL = validLanes.find(
              (lane) => GameState.enemyBoard[lane] === null
            );
            if (emptyL !== undefined) {
              selectedLane = emptyL;
            } else {
              validLanes.sort(
                (a, b) =>
                  (GameState.enemyBoard[a]?.currentPower || 0) -
                  (GameState.enemyBoard[b]?.currentPower || 0)
              );
              selectedLane = validLanes[0];
            }
          } else {
            selectedLane = l;
          }
        }
      } else {
        // Normal以上: 常に最新の盤面・手札状況に基づき、直前シミュレーションで最善カードと配置レーンを決定
        const summonMove = evaluateAdhocSummonMove(
          h,
          currentSkill,
          selfId,
          presentBoardIds,
          l,
          o,
          presentBoardCards
        );
        if (summonMove && summonMove.selectedIdx !== -1) {
          selectedIdx = summonMove.selectedIdx;
          selectedLane = summonMove.laneIdx ?? l;
        }
      }
    } else {
      const hasPlayableCard = h.some((card) => isValidSummonCard(card));
      if (hasPlayableCard) {
        let success = false;
        while (!success) {
          const targetSkillNames =
            Array.isArray(targetSkills) && targetSkills.length > 0
              ? targetSkills
                  .map((sId) => getSkillName(sId) || SKILLS?.[sId]?.name || sId)
                  .join(isEnglish() ? ', ' : '、')
              : null;
          const localizedKeyword = targetKeyword
            ? getKeywordLabel(targetKeyword)
            : null;
          const promptMsg = targetSkillNames
            ? t('battle:prompts.summonSelectBySkills', {
                skills: targetSkillNames,
              })
            : Array.isArray(targetIds) && targetIds.length > 0
              ? t('battle:prompts.summonSelectAny')
              : localizedKeyword
                ? t('battle:prompts.summonSelectByKeyword', {
                    keyword: localizedKeyword,
                  })
                : isTargetToken
                  ? reqPower !== undefined && reqPower !== null
                    ? t('battle:prompts.summonSelectTokenMaxPower', {
                        power: reqPower,
                      })
                    : t('battle:prompts.summonSelectToken')
                  : reqPower !== undefined && reqPower !== null
                    ? t('battle:prompts.summonSelectMaxPower', {
                        power: reqPower,
                      })
                    : t('battle:prompts.summonSelectAny');
          const arr = await waitPlayerHandSelection(1, o, false, promptMsg);
          if (!arr || arr.length === 0) {
            break; // キャンセル
          }
          const sIdx = arr[0];
          const pickedCard = h[sIdx];

          if (!isValidSummonCard(pickedCard)) {
            if (typeof window.showAlertModal === 'function') {
              const isAlreadyOnBoard =
                isExcludeBoard &&
                (checkHasAllFormsOnBoard(presentBoardCards) ||
                  presentBoardIds.includes(pickedCard.id) ||
                  (pickedCard.baseId &&
                    presentBoardIds.includes(pickedCard.baseId)));
              const alertMsg = isAlreadyOnBoard
                ? t('battle:prompts.summonAlertAlreadyOnBoard')
                : isSelf
                  ? t('battle:prompts.summonAlertSelfOnly')
                  : isTargetToken
                    ? reqPower !== undefined && reqPower !== null
                      ? t('battle:prompts.summonAlertTokenMaxPower', {
                          power: reqPower,
                        })
                      : t('battle:prompts.summonAlertTokenOnly')
                    : targetSkillNames
                      ? t('battle:prompts.summonAlertSkillsOnly', {
                          skills: targetSkillNames,
                        })
                      : Array.isArray(targetIds) && targetIds.length > 0
                        ? t('battle:prompts.summonAlertSpecifiedOnly')
                        : localizedKeyword
                          ? t('battle:prompts.summonAlertKeywordOnly', {
                              keyword: localizedKeyword,
                            })
                          : reqPower !== undefined && reqPower !== null
                            ? t('battle:prompts.summonAlertMaxPowerOnly', {
                                power: reqPower,
                              })
                            : t('battle:prompts.summonAlertInvalid');
              window.showAlertModal(alertMsg);
            }
            await sleep(500);
            continue;
          }

          GameState.placementMessage = t('battle:prompts.summonLaneWithSkill', {
            skill: getSkillName('summon'),
            cardName: getCardName(pickedCard),
          });
          const lanes = await waitPlayerLaneSelection(
            1,
            o,
            pickedCard,
            false, // isLeaderSkill
            null, // 全レーン候補
            true, // checkConstraints（制約チェック有効）
            true, // canCancel（キャンセル可能）
            t('battle:hud.cancel')
          );
          GameState.placementMessage = null;

          if (lanes && lanes.length > 0) {
            const proceed = await confirmOverwrittenLane(
              o,
              pickedCard,
              lanes[0]
            );
            if (!proceed) {
              await sleep(200);
              continue;
            }
            selectedIdx = sIdx;
            selectedLane = lanes[0];
            success = true;
          } else {
            await sleep(200);
            continue;
          }
        }
      }
    }

    if (selectedIdx !== -1 && selectedLane !== -1) {
      // 虚空トークンを手札に追加（playCardの前に追加し、召喚時スキル発動前に手札にある状態にする）
      const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
        name: '虚空',
        power: 0,
      };
      const voidToken = {
        ...voidTpl,
        id: `token_void_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_${skillId}`,
        uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_void${skillId}`,
        baseId: 'token_void',
        filter: voidTpl.filter,
        power: voidTpl.power,
        currentPower: voidTpl.power,
        basePower: voidTpl.power,
        voiceCategory: voidTpl.voiceCategory || 'stone',
        isToken: true,
        isMorphToken: true,
        isShine: resolveParentCardShine(c, o),
      };
      const currentHand =
        o === 'blue' ? GameState.playerHand : GameState.enemyHand;
      currentHand.push(voidToken);
      renderHand();
      await sleep(300);

      await playCard(o, selectedIdx, selectedLane, 0, true);
    }
    return;
  }

  if (skillId === 'forge') {
    let selectedIdx = -1;
    let selectedLane = -1;
    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    const b = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;

    const isArmSelfLanes = [];
    const isOccupiedLanes = [];
    b.forEach((c, idx) => {
      if (c) {
        isOccupiedLanes.push(idx);
        if (hasSkill(c, 'arm_self')) isArmSelfLanes.push(idx);
      }
    });

    const isValidHandCard = (card) => {
      if (hasSkill(card, 'equip')) return isOccupiedLanes.length > 0;
      return isArmSelfLanes.length > 0;
    };

    if (
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp'
    ) {
      let actionIdx = -1;
      if (GameState.aiDecision && GameState.aiDecision.actionQueue) {
        actionIdx = GameState.aiDecision.actionQueue.findIndex(
          (a) => a.type === skillId
        );
      }
      if (actionIdx !== -1) {
        const aiAction = GameState.aiDecision.actionQueue[actionIdx];
        selectedLane = aiAction.laneIdx;
        if (aiAction.targetUid) {
          selectedIdx = h.findIndex(
            (card) =>
              card &&
              (card.uid === aiAction.targetUid ||
                card.id === aiAction.targetUid)
          );
        }
        if (
          selectedIdx === -1 &&
          aiAction.targetIdx !== undefined &&
          aiAction.targetIdx < h.length
        ) {
          selectedIdx = aiAction.targetIdx;
        }
        if (selectedIdx >= 0 && !isValidHandCard(h[selectedIdx]))
          selectedIdx = -1;
        GameState.aiDecision.actionQueue.splice(actionIdx, 1);
      }
    } else {
      const hasPlayableCard = h.some((card) => isValidHandCard(card));
      if (hasPlayableCard) {
        let success = false;
        while (!success) {
          const arr = await waitPlayerHandSelection(
            1,
            o,
            false,
            t('battle:prompts.forgeSelectCard')
          );
          if (!arr || arr.length === 0) break;

          const sIdx = arr[0];
          const pickedCard = h[sIdx];

          if (!isValidHandCard(pickedCard)) {
            if (typeof window.showAlertModal === 'function') {
              window.showAlertModal(
                hasSkill(pickedCard, 'equip')
                  ? t('battle:prompts.forgeNoEquipLaneAlert')
                  : t('battle:prompts.forgeArmSelfOnlyAlert')
              );
            }
            await sleep(500);
            continue;
          }

          const restrictLanes = hasSkill(pickedCard, 'equip')
            ? isOccupiedLanes
            : isArmSelfLanes;
          const lanes = await waitPlayerLaneSelection(
            1,
            o,
            pickedCard,
            false,
            restrictLanes,
            true,
            true,
            t('battle:hud.cancel')
          );

          if (lanes && lanes.length > 0) {
            selectedIdx = sIdx;
            selectedLane = lanes[0];
            success = true;
          }
        }
      }
    }

    if (selectedIdx !== -1 && selectedLane !== -1) {
      const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
        name: '虚空',
        power: 0,
      };
      const voidToken = {
        ...voidTpl,
        id: `token_void_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_${skillId}`,
        uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_void${skillId}`,
        baseId: 'token_void',
        filter: voidTpl.filter,
        power: voidTpl.power,
        currentPower: voidTpl.power,
        basePower: voidTpl.power,
        voiceCategory: voidTpl.voiceCategory || 'stone',
        isToken: true,
        isMorphToken: true,
        isShine: resolveParentCardShine(c, o),
      };
      h.push(voidToken);
      renderHand();
      await sleep(300);

      await playCard(o, selectedIdx, selectedLane, 0, true);
    }
    return;
  }

  // 【招来（invoke）】手札と自分の場のカードを望む数選んで捨て、捨てたカードの合計パワー以下の
  // 「降臨」を持つカードを手札または山札から召喚し、減った手札と同数の「虚空」を手札に加える
  if (skillId === 'invoke') {
    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    const deck = o === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const isOfflineAI =
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp';

    const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
      name: '虚空',
      power: 0,
    };

    /**
     * 「招来」で手札が減った際（手札コスト破棄時または手札からの降臨召喚時）に補填する
     * 「虚空（token_void）」トークンオブジェクトをシード乱数を用いて生成する。
     * @param {string|number} suffix - ID・UID末尾に付与する識別サフィックス
     * @returns {object} 手札追加用の「虚空」トークンオブジェクト
     */
    const createInvokeVoidToken = (suffix) => ({
      ...voidTpl,
      id: `token_void_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_invoke_${suffix}`,
      uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_void_invoke_${suffix}`,
      baseId: 'token_void',
      filter: voidTpl.filter,
      power: voidTpl.power,
      currentPower: voidTpl.power,
      basePower: voidTpl.power,
      voiceCategory: voidTpl.voiceCategory || 'stone',
      isToken: true,
      isMorphToken: true,
      isShine: resolveParentCardShine(c, o),
    });

    let chosenHandIndices = [];
    let chosenBoardLanes = [];
    let aiPlan = null;
    let plannedHandCardRef = null;

    if (isOfflineAI) {
      // 事前計画キューに残骸があればクリーンアップし、最新盤面から完全シミュレーションで最善プランを決定
      consumeAIAction('invoke');
      aiPlan = evaluateAdhocInvokeMove(o);
      chosenHandIndices = Array.isArray(aiPlan.handIndices)
        ? [...aiPlan.handIndices]
        : [];
      chosenBoardLanes = Array.isArray(aiPlan.boardLanes)
        ? [...aiPlan.boardLanes]
        : [];
      if (
        aiPlan.summonZone === 'hand' &&
        aiPlan.targetIdx >= 0 &&
        aiPlan.targetIdx < h.length
      ) {
        plannedHandCardRef = h[aiPlan.targetIdx];
      }
      if (
        chosenHandIndices.length > 0 ||
        chosenBoardLanes.length > 0 ||
        aiPlan.summonZone !== null
      ) {
        await waitAIThinkingDelay();
      }
    } else {
      const sacSelection = await waitPlayerInvokeSacrificeSelection(o);
      chosenHandIndices = Array.isArray(sacSelection?.handIndices)
        ? [...sacSelection.handIndices]
        : [];
      chosenBoardLanes = Array.isArray(sacSelection?.boardLanes)
        ? [...sacSelection.boardLanes]
        : [];
    }

    // 重複排除・範囲検証を行い、破棄前に現在のパワーの合計を算出する
    const validHandIndices = Array.from(new Set(chosenHandIndices))
      .filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < h.length && h[idx]
      )
      .sort((a, b) => b - a);
    const validBoardLanes = Array.from(new Set(chosenBoardLanes)).filter(
      (laneIdx) =>
        Number.isInteger(laneIdx) &&
        laneIdx >= 0 &&
        laneIdx < 3 &&
        myBoard[laneIdx] !== null
    );

    let totalSacrificedPower = 0;
    for (const idx of validHandIndices) {
      totalSacrificedPower += getCardCurrentPower(h[idx]);
    }
    for (const laneIdx of validBoardLanes) {
      totalSacrificedPower += getCardCurrentPower(myBoard[laneIdx]);
    }

    // 1. 選択された自分の場のカードを捨てる（破壊ではなく破棄のため isDestroyed = false）
    if (validBoardLanes.length > 0) {
      for (const laneIdx of validBoardLanes) {
        const boardCard = myBoard[laneIdx];
        if (!boardCard) continue;
        if (!(await discardCard(o, boardCard, laneIdx, false, false))) {
          myBoard[laneIdx] = null;
        }
      }
      renderBoard();
    }

    // 2. 選択された自分の手札を捨て、捨てた枚数と同じ数の「虚空」トークンを手札に加える
    if (validHandIndices.length > 0) {
      const droppedHandCards = [];
      for (const idx of validHandIndices) {
        const removed = h.splice(idx, 1)[0];
        if (removed) droppedHandCards.push(removed);
      }
      droppedHandCards.reverse();

      for (let v = 0; v < droppedHandCards.length; v++) {
        h.push(createInvokeVoidToken(v));
      }
      updateDeckDisplay(o);
      if (o === 'blue') renderHand();

      // 手札破棄に伴う墓地送りおよび「狂気」スキルの解決を一括実行
      await discardCardsFromHand(o, droppedHandCards);
      if (GameState.isBattleEnded) return;
    }

    // 3. 破棄・狂気解決後の最新盤面において、召喚可能な「降臨（合計パワー以下）」カードを抽出する
    const validHandCards = h.filter(
      (cand) =>
        cand &&
        matchesInvokeTarget(cand, totalSacrificedPower) &&
        getValidSummonLanes(o, cand).length > 0
    );
    const rawValidDeckCards = deck.filter((cand) => {
      if (!cand || !matchesInvokeTarget(cand, totalSacrificedPower))
        return false;
      const master = CARD_MASTER.find((m) => m.id === (cand.baseId || cand.id));
      return getValidSummonLanes(o, master || cand).length > 0;
    });
    // 場に「監視（watch）」が存在する場合、デッキからの「招来」召喚は封じられる（手札からの召喚は許可）
    const watchEvents = createWatchEvents(GameState);
    const isWatchBlockingDeck = watchEvents.length > 0;
    if (isWatchBlockingDeck && rawValidDeckCards.length > 0) {
      await playEvents(watchEvents);
    }
    const validDeckCards = isWatchBlockingDeck ? [] : rawValidDeckCards;

    if (validHandCards.length === 0 && validDeckCards.length === 0) {
      await sleep(300);
      return;
    }

    // 4-A. オフラインAIによる「降臨」カードの召喚実行
    if (isOfflineAI) {
      if (!aiPlan || !aiPlan.summonZone || aiPlan.summonLane === -1) {
        return;
      }

      if (aiPlan.summonZone === 'hand') {
        let targetHandIdx = plannedHandCardRef
          ? h.indexOf(plannedHandCardRef)
          : -1;
        if (targetHandIdx === -1 && aiPlan.targetUid) {
          targetHandIdx = h.findIndex(
            (cand) =>
              cand &&
              matchesInvokeTarget(cand, totalSacrificedPower) &&
              (cand.uid === aiPlan.targetUid ||
                cand.id === aiPlan.targetUid ||
                cand.baseId === aiPlan.targetUid)
          );
        }
        if (targetHandIdx === -1) return;

        const targetHandCard = h[targetHandIdx];
        const legalLanes = getValidSummonLanes(o, targetHandCard);
        if (legalLanes.length === 0) return;
        const finalLane = legalLanes.includes(aiPlan.summonLane)
          ? aiPlan.summonLane
          : legalLanes[0];

        // 手札から「降臨」カードを召喚して減る1枚分の「虚空」を playCard 前に手札へ補填する
        h.push(createInvokeVoidToken('summon'));
        updateDeckDisplay(o);
        renderHand();
        await sleep(300);
        await playCard(o, targetHandIdx, finalLane, 0, true);
        return;
      }

      if (aiPlan.summonZone === 'deck') {
        if (isWatchBlockingDeck) return;
        let targetDeckIdx = -1;
        if (aiPlan.targetUid) {
          targetDeckIdx = deck.findIndex(
            (cand) =>
              cand &&
              matchesInvokeTarget(cand, totalSacrificedPower) &&
              (cand.uid === aiPlan.targetUid ||
                cand.id === aiPlan.targetUid ||
                cand.baseId === aiPlan.targetUid)
          );
        }
        if (
          targetDeckIdx === -1 &&
          aiPlan.targetIdx >= 0 &&
          aiPlan.targetIdx < deck.length &&
          matchesInvokeTarget(deck[aiPlan.targetIdx], totalSacrificedPower)
        ) {
          targetDeckIdx = aiPlan.targetIdx;
        }
        if (targetDeckIdx === -1) return;

        const rawDeckCard = deck[targetDeckIdx];
        const masterData = CARD_MASTER.find(
          (m) => m.id === (rawDeckCard.baseId || rawDeckCard.id)
        );
        const restoredCard = masterData
          ? JSON.parse(JSON.stringify(masterData))
          : { ...rawDeckCard };
        restoredCard.baseId = rawDeckCard.baseId || rawDeckCard.id;
        restoredCard.basePower = restoredCard.power;
        restoredCard.currentPower = restoredCard.power;
        if (rawDeckCard.isPremium !== undefined) {
          restoredCard.isPremium = rawDeckCard.isPremium;
        }
        if (rawDeckCard.isShine !== undefined) {
          restoredCard.isShine = rawDeckCard.isShine;
        }

        const legalLanes = getValidSummonLanes(o, restoredCard);
        if (legalLanes.length === 0) return;
        const finalLane = legalLanes.includes(aiPlan.summonLane)
          ? aiPlan.summonLane
          : legalLanes[0];

        deck.splice(targetDeckIdx, 1);
        let shouldRestoreDeckCard = true;
        try {
          await sleep(300);
          await executeSummonRestoredCardFromDeck(
            o,
            deck,
            restoredCard,
            finalLane,
            c,
            'invoke',
            null,
            () => {
              shouldRestoreDeckCard = false;
            }
          );
        } finally {
          if (shouldRestoreDeckCard) {
            deck.splice(targetDeckIdx, 0, rawDeckCard);
            updateDeckDisplay(o);
          }
        }
      }
      return;
    }

    // 4-B. プレイヤー / オンライン対戦における「降臨」カード選択モーダルとレーン選択・召喚実行
    const invokeSelection = await waitPlayerInvokeCardSelection(
      validHandCards,
      validDeckCards,
      totalSacrificedPower,
      o
    );
    if (!invokeSelection || !invokeSelection.card) {
      return;
    }

    if (invokeSelection.zone === 'hand') {
      const pickedHandCard = invokeSelection.card;
      const legalLanes = getValidSummonLanes(o, pickedHandCard);
      if (legalLanes.length === 0) return;

      let successSummon = false;
      let targetLane = -1;
      while (!successSummon) {
        GameState.placementMessage = t('battle:prompts.summonLaneWithSkill', {
          skill: getSkillName('invoke'),
          cardName: getCardName(pickedHandCard),
        });
        let selectedLanes = null;
        try {
          selectedLanes = await waitPlayerLaneSelection(
            1,
            o,
            pickedHandCard,
            false,
            legalLanes,
            true,
            true,
            t('battle:hud.confirmSummonFull'),
            true
          );
        } finally {
          GameState.placementMessage = null;
        }

        if (!selectedLanes || selectedLanes.length === 0) {
          return;
        }
        targetLane = selectedLanes[0];

        const proceed = await confirmOverwrittenLane(
          o,
          pickedHandCard,
          targetLane
        );
        if (!proceed) {
          await sleep(200);
          continue;
        }
        successSummon = true;
      }

      const finalHandIdx = findCardIndexInZone(h, pickedHandCard);
      if (finalHandIdx !== -1 && targetLane !== -1) {
        // 手札から「降臨」カードを召喚して減る1枚分の「虚空」を playCard 前に手札へ補填する
        h.push(createInvokeVoidToken('summon'));
        updateDeckDisplay(o);
        renderHand();
        await sleep(300);
        await playCard(o, finalHandIdx, targetLane, 0, true);
      }
      return;
    }

    if (invokeSelection.zone === 'deck') {
      if (isWatchBlockingDeck) return;
      const selectedDeckCard = invokeSelection.card;
      const removedDeckIdx = findCardIndexInZone(deck, selectedDeckCard);
      if (removedDeckIdx === -1) return;
      deck.splice(removedDeckIdx, 1);

      let shouldRestoreDeckCard = true;
      try {
        const masterData = CARD_MASTER.find(
          (m) => m.id === (selectedDeckCard.baseId || selectedDeckCard.id)
        );
        const restoredCard = masterData
          ? JSON.parse(JSON.stringify(masterData))
          : { ...selectedDeckCard };
        restoredCard.baseId = selectedDeckCard.baseId || selectedDeckCard.id;
        restoredCard.basePower = restoredCard.power;
        restoredCard.currentPower = restoredCard.power;
        if (selectedDeckCard.isPremium !== undefined) {
          restoredCard.isPremium = selectedDeckCard.isPremium;
        }
        if (selectedDeckCard.isShine !== undefined) {
          restoredCard.isShine = selectedDeckCard.isShine;
        }

        const legalLanes = getValidSummonLanes(o, restoredCard);
        if (legalLanes.length === 0) {
          return;
        }

        let successSummon = false;
        let targetLane = -1;
        while (!successSummon) {
          GameState.placementMessage = t('battle:prompts.summonLaneWithSkill', {
            skill: getSkillName('invoke'),
            cardName: getCardName(restoredCard),
          });
          let selectedLanes = null;
          try {
            selectedLanes = await waitPlayerLaneSelection(
              1,
              o,
              restoredCard,
              true,
              legalLanes,
              true,
              true,
              t('battle:hud.confirmSummonFull'),
              true
            );
          } finally {
            GameState.placementMessage = null;
          }

          if (!selectedLanes || selectedLanes.length === 0) {
            return;
          }
          targetLane = selectedLanes[0];

          const proceed = await confirmOverwrittenLane(
            o,
            restoredCard,
            targetLane
          );
          if (!proceed) {
            await sleep(200);
            continue;
          }
          successSummon = true;
        }

        if (targetLane !== -1) {
          await executeSummonRestoredCardFromDeck(
            o,
            deck,
            restoredCard,
            targetLane,
            c,
            'invoke',
            null,
            () => {
              shouldRestoreDeckCard = false;
            }
          );
        }
      } finally {
        if (shouldRestoreDeckCard) {
          // レーン選択キャンセル・封印拒否・確定前例外時は山札の元の位置へ戻し、デッキ順序の改変・消失を防ぐ
          deck.splice(removedDeckIdx, 0, selectedDeckCard);
          updateDeckDisplay(o);
        }
      }
    }
    return;
  }

  // 【進化（evolve）】手札と自分の場のカードを望む数選んで捨て、捨てたカード一式が「覚醒（awakening）」の素材条件に
  // 完全一致するカードを特殊デッキから召喚し、減った手札と同数の「虚空」を手札に加える
  if (skillId === 'evolve') {
    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    const specialDeck =
      o === 'blue'
        ? (GameState.playerSpecialDeck = Array.isArray(
            GameState.playerSpecialDeck
          )
            ? GameState.playerSpecialDeck
            : [])
        : (GameState.enemySpecialDeck = Array.isArray(
            GameState.enemySpecialDeck
          )
            ? GameState.enemySpecialDeck
            : []);
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const oppBoard =
      o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;

    // 相手の盤面に「監視（watch）」が存在する場合、自身の素材破棄では解除できないため即座に不発とする
    if (oppBoard.some((bc) => bc && hasSkill(bc, 'watch'))) {
      const watchEvents = createWatchEvents(GameState);
      if (watchEvents.length > 0) {
        await playEvents(watchEvents);
      }
      return;
    }
    const isOfflineAI =
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp';

    const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
      name: '虚空',
      power: 0,
    };

    /**
     * 「進化」で手札をコストとして捨てた際に補填する「虚空（token_void）」トークンを生成する。
     * @param {string|number} suffix - ID・UID末尾に付与する識別サフィックス
     * @returns {object} 手札追加用の「虚空」トークンオブジェクト
     */
    const createEvolveVoidToken = (suffix) => ({
      ...voidTpl,
      id: `token_void_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_evolve_${suffix}`,
      uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_void_evolve_${suffix}`,
      baseId: 'token_void',
      filter: voidTpl.filter,
      power: voidTpl.power,
      currentPower: voidTpl.power,
      basePower: voidTpl.power,
      voiceCategory: voidTpl.voiceCategory || 'stone',
      isToken: true,
      isMorphToken: true,
      isShine: resolveParentCardShine(c, o),
    });

    let chosenHandIndices = [];
    let chosenBoardLanes = [];
    let aiPlan = null;

    if (isOfflineAI) {
      // 事前計画キューに残骸があればクリーンアップし、最新盤面から完全シミュレーションで最善プランを決定
      consumeAIAction('evolve');
      aiPlan = evaluateAdhocEvolveMove(o);
      chosenHandIndices = Array.isArray(aiPlan.handIndices)
        ? [...aiPlan.handIndices]
        : [];
      chosenBoardLanes = Array.isArray(aiPlan.boardLanes)
        ? [...aiPlan.boardLanes]
        : [];
      if (
        chosenHandIndices.length > 0 ||
        chosenBoardLanes.length > 0 ||
        aiPlan.targetIdx !== -1
      ) {
        await waitAIThinkingDelay();
      }
    } else {
      const sacSelection = await waitPlayerEvolveSacrificeSelection(o);
      chosenHandIndices = Array.isArray(sacSelection?.handIndices)
        ? [...sacSelection.handIndices]
        : [];
      chosenBoardLanes = Array.isArray(sacSelection?.boardLanes)
        ? [...sacSelection.boardLanes]
        : [];
    }

    // 重複排除・範囲検証を行い、破棄前のカード状態（現在パワー・スキル等を含む）を素材判定用に記録する
    const validHandIndices = Array.from(new Set(chosenHandIndices))
      .filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < h.length && h[idx]
      )
      .sort((a, b) => b - a);
    const validBoardLanes = Array.from(new Set(chosenBoardLanes)).filter(
      (laneIdx) =>
        Number.isInteger(laneIdx) &&
        laneIdx >= 0 &&
        laneIdx < 3 &&
        myBoard[laneIdx] !== null
    );

    if (validHandIndices.length === 0 && validBoardLanes.length === 0) {
      return;
    }

    const sacrificedCards = [];
    for (const laneIdx of validBoardLanes) {
      if (myBoard[laneIdx]) {
        sacrificedCards.push({ ...myBoard[laneIdx] });
      }
    }
    for (const idx of validHandIndices) {
      if (h[idx]) {
        sacrificedCards.push({ ...h[idx] });
      }
    }

    // 1. 選択された自分の場のカードを捨てる（進化元カード自身が残っている場合も対象に含められる）
    if (validBoardLanes.length > 0) {
      for (const laneIdx of validBoardLanes) {
        const boardCard = myBoard[laneIdx];
        if (!boardCard) continue;
        if (!(await discardCard(o, boardCard, laneIdx, false, false))) {
          myBoard[laneIdx] = null;
        }
      }
      renderBoard();
    }

    // 2. 選択された自分の手札を捨て、捨てた枚数と同数の「虚空」トークンを手札に加える
    if (validHandIndices.length > 0) {
      const droppedHandCards = [];
      for (const idx of validHandIndices) {
        const removed = h.splice(idx, 1)[0];
        if (removed) droppedHandCards.push(removed);
      }
      droppedHandCards.reverse();

      for (let v = 0; v < droppedHandCards.length; v++) {
        h.push(createEvolveVoidToken(v));
      }
      updateDeckDisplay(o);
      if (o === 'blue') renderHand();

      // 手札破棄に伴う墓地送りおよび「狂気」スキルの解決を一括実行
      await discardCardsFromHand(o, droppedHandCards);
      if (GameState.isBattleEnded) return;
    }

    // 3. 破棄・狂気解決後の最新盤面において、監視が残っている場合は特殊デッキからの召喚を封じる
    const postSacWatchEvents = createWatchEvents(GameState);
    if (postSacWatchEvents.length > 0) {
      await playEvents(postSacWatchEvents);
      return;
    }

    // 3-B. 素材条件に完全一致し召喚可能な特殊デッキカードを抽出する
    const validSpecialCards = specialDeck.filter((cand) => {
      if (!cand || !matchesEvolveTarget(cand, sacrificedCards)) return false;
      const master = CARD_MASTER.find((m) => m.id === (cand.baseId || cand.id));
      return getValidSummonLanes(o, master || cand).length > 0;
    });

    if (validSpecialCards.length === 0) {
      await sleep(300);
      return;
    }

    // 4-A. オフラインAIによる進化先カードの召喚実行
    if (isOfflineAI) {
      if (!aiPlan || aiPlan.summonLane === -1) {
        return;
      }

      let targetSpecialIdx = -1;
      if (aiPlan.targetUid) {
        targetSpecialIdx = specialDeck.findIndex(
          (cand) =>
            cand &&
            matchesEvolveTarget(cand, sacrificedCards) &&
            (cand.uid === aiPlan.targetUid ||
              cand.id === aiPlan.targetUid ||
              cand.baseId === aiPlan.targetUid)
        );
      }
      if (
        targetSpecialIdx === -1 &&
        aiPlan.targetIdx >= 0 &&
        aiPlan.targetIdx < specialDeck.length &&
        matchesEvolveTarget(specialDeck[aiPlan.targetIdx], sacrificedCards)
      ) {
        targetSpecialIdx = aiPlan.targetIdx;
      }
      if (targetSpecialIdx === -1) return;

      const rawSpecialCard = specialDeck[targetSpecialIdx];
      const masterData = CARD_MASTER.find(
        (m) => m.id === (rawSpecialCard.baseId || rawSpecialCard.id)
      );
      const restoredCard = masterData
        ? JSON.parse(JSON.stringify(masterData))
        : JSON.parse(JSON.stringify(rawSpecialCard));
      restoredCard.baseId = rawSpecialCard.baseId || rawSpecialCard.id;
      restoredCard.basePower = restoredCard.power;
      restoredCard.currentPower = restoredCard.power;
      if (rawSpecialCard.isPremium !== undefined) {
        restoredCard.isPremium = rawSpecialCard.isPremium;
      }
      if (rawSpecialCard.isShine !== undefined) {
        restoredCard.isShine = rawSpecialCard.isShine;
      }

      const legalLanes = getValidSummonLanes(o, restoredCard);
      if (legalLanes.length === 0) return;
      const finalLane = legalLanes.includes(aiPlan.summonLane)
        ? aiPlan.summonLane
        : legalLanes[0];

      specialDeck.splice(targetSpecialIdx, 1);
      let shouldRestoreSpecialCard = true;
      try {
        await sleep(300);
        await executeSummonRestoredCardFromDeck(
          o,
          specialDeck,
          restoredCard,
          finalLane,
          c,
          'evolve',
          null,
          () => {
            shouldRestoreSpecialCard = false;
          },
          false
        );
      } finally {
        if (shouldRestoreSpecialCard) {
          specialDeck.splice(targetSpecialIdx, 0, rawSpecialCard);
          updateDeckDisplay(o);
        }
      }
      return;
    }

    // 4-B. プレイヤー / オンライン対戦における特殊デッキ候補選択と召喚実行
    const selectedSpecialCard = await waitPlayerEvolveCardSelection(
      validSpecialCards,
      o
    );
    if (!selectedSpecialCard) {
      return;
    }

    const removedSpecialIdx = findCardIndexInZone(
      specialDeck,
      selectedSpecialCard
    );
    if (removedSpecialIdx === -1) return;
    specialDeck.splice(removedSpecialIdx, 1);

    let shouldRestoreSpecialCard = true;
    try {
      const masterData = CARD_MASTER.find(
        (m) => m.id === (selectedSpecialCard.baseId || selectedSpecialCard.id)
      );
      const restoredCard = masterData
        ? JSON.parse(JSON.stringify(masterData))
        : JSON.parse(JSON.stringify(selectedSpecialCard));
      restoredCard.baseId =
        selectedSpecialCard.baseId || selectedSpecialCard.id;
      restoredCard.basePower = restoredCard.power;
      restoredCard.currentPower = restoredCard.power;
      if (selectedSpecialCard.isPremium !== undefined) {
        restoredCard.isPremium = selectedSpecialCard.isPremium;
      }
      if (selectedSpecialCard.isShine !== undefined) {
        restoredCard.isShine = selectedSpecialCard.isShine;
      }

      const legalLanes = getValidSummonLanes(o, restoredCard);
      if (legalLanes.length === 0) {
        return;
      }

      let successSummon = false;
      let targetLane = -1;
      while (!successSummon) {
        GameState.placementMessage = t('battle:prompts.summonLaneWithSkill', {
          skill: getSkillName('evolve'),
          cardName: getCardName(restoredCard),
        });
        let selectedLanes = null;
        try {
          selectedLanes = await waitPlayerLaneSelection(
            1,
            o,
            restoredCard,
            true,
            legalLanes,
            true,
            true,
            t('battle:hud.confirmSummonFull'),
            true
          );
        } finally {
          GameState.placementMessage = null;
        }

        if (!selectedLanes || selectedLanes.length === 0) {
          return;
        }
        targetLane = selectedLanes[0];

        const proceed = await confirmOverwrittenLane(
          o,
          restoredCard,
          targetLane
        );
        if (!proceed) {
          await sleep(200);
          continue;
        }
        successSummon = true;
      }

      if (targetLane !== -1) {
        await executeSummonRestoredCardFromDeck(
          o,
          specialDeck,
          restoredCard,
          targetLane,
          c,
          'evolve',
          null,
          () => {
            shouldRestoreSpecialCard = false;
          },
          false
        );
      }
    } finally {
      if (shouldRestoreSpecialCard) {
        // レーン選択キャンセル・封印拒否・確定前例外時は特殊デッキの元の位置へ戻し消失を防ぐ
        specialDeck.splice(removedSpecialIdx, 0, selectedSpecialCard);
        updateDeckDisplay(o);
      }
    }
    return;
  }

  // 【跳躍】追加ターンを1回付与（SPなし・攻撃なし）
  if (skillId === 'leap') {
    GameState.extraTurnCount = (GameState.extraTurnCount || 0) + 1;
    GameState.attackSkipCount = (GameState.attackSkipCount || 0) + 1;
    return;
  }

  if (skillId === 'metamorph') {
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] !== c) return;
    // 全マスタカード（トークン除く）からランダムに1枚選択
    const validMasters = CARD_MASTER.filter((c) => !c.isToken);
    const randomMaster =
      validMasters[Math.floor(getSeededRandom() * validMasters.length)];

    // 演出
    playSkillSound(skillId);
    if (cEl) {
      createDamagePopup(
        cEl,
        resolveSkillPopupLabel('metamorph', '変幻'),
        '#facc15'
      );
      const cardEl = cEl.querySelector('.card');
      if (cardEl) cardEl.classList.add('anim-shake');
      await sleep(300);
    }

    // 元のIDを保持（破壊時に戻る用）
    if (!c.originalCardId) c.originalCardId = 'baldanders';

    // 性能の上書き
    c.name = randomMaster.name;
    c.power = randomMaster.power;
    c.currentPower = randomMaster.power;
    c.basePower = randomMaster.power;
    c.skills = randomMaster.skills
      ? JSON.parse(JSON.stringify(randomMaster.skills))
      : [];
    c.choices = randomMaster.choices
      ? JSON.parse(JSON.stringify(randomMaster.choices))
      : [];
    c.choices2 = randomMaster.choices2
      ? JSON.parse(JSON.stringify(randomMaster.choices2))
      : null;
    c.rarity = randomMaster.rarity;

    // イラストの決定（トークン等の特殊なマッピングを考慮）
    let imgUrl = randomMaster.imgUrl;
    if (!imgUrl) {
      if (randomMaster.id === 'token_knight')
        imgUrl = 'assets/cards/card_token_knight.webp';
      else if (randomMaster.id === 'token_ignis') {
        // オーナーがイグニス（dragon）をリーダーとして使用している場合のみスキン画像を参照する
        // イグニス以外のリーダー使用時はスキン情報が存在しないため、デフォルト画像にフォールバック
        const isPlayingAsDragon =
          o === 'blue'
            ? GameState.playerConfig?.id === 'dragon'
            : GameState.enemyConfig?.id === 'dragon';
        if (isPlayingAsDragon) {
          const dragonConfig = CHARACTERS['dragon'];
          const skinId =
            o === 'blue'
              ? GameState.playerSkins?.['dragon'] || 'default'
              : GameState.enemySkins?.['dragon'] || 'default';
          imgUrl =
            getSkinImage(dragonConfig, skinId, 'image') ||
            'assets/characters/char_dragon.webp';
        } else {
          imgUrl = 'assets/characters/char_dragon.webp';
        }
      } else if (randomMaster.id === 'token_satan')
        imgUrl = 'assets/characters/char_satan.webp';
      else imgUrl = `assets/cards/card_${randomMaster.id}.webp`;
    }
    c.imgUrl = imgUrl;

    c.flavor = randomMaster.flavor;
    c.voiceCategory = randomMaster.voiceCategory;

    // 見た目の更新
    renderBoard();
    await sleep(500);

    // 変身後のカードが召喚時スキルを持っていれば発動
    if (hasActiveSkill(c)) {
      await resolveOnPlaySkill(o, l, c);
    }
    await cleanupDestroyedCards(c);
    return;
  }

  if (skillId === 'choice' || skillId === 'force') {
    const baseChoices =
      skObj && skObj._sourceChoices ? skObj._sourceChoices : c.choices;
    const baseChoices2 =
      skObj && skObj._sourceChoices2 ? skObj._sourceChoices2 : c.choices2;
    const choices =
      skObj && skObj.choiceGroup === 2 ? baseChoices2 : baseChoices;

    const adjustedValue = Math.min(
      skillValue || 1,
      choices ? choices.length : skillValue || 1
    );

    let choiceArray;
    if (skillId === 'force') {
      const oppOwner = o === 'blue' ? 'red' : 'blue';
      choiceArray = await waitSkillChoice(
        choices,
        oppOwner,
        c,
        adjustedValue,
        true,
        l
      );
    } else {
      choiceArray = await waitSkillChoice(
        choices,
        o,
        c,
        adjustedValue,
        false,
        l
      );
    }
    if (choiceArray) {
      const arr = Array.isArray(choiceArray) ? choiceArray : [choiceArray];

      // 【命令スキルの根本治療】
      // プレイヤーが選んだ選択肢のインデックスを特定し、AIのアクション予定ブランチを切り替える
      if (
        skillId === 'force' &&
        GameState.aiDecision &&
        GameState.aiDecision.branches
      ) {
        const selectedIndices = [];
        arr.forEach((ch) => {
          const idx = choices.findIndex(
            (cOpt) => cOpt && cOpt.id === ch.id && cOpt.value === ch.value
          );
          if (idx !== -1) selectedIndices.push(idx);
        });

        const branchKey = selectedIndices.sort((a, b) => a - b).join(',');
        let foundBranch = GameState.aiDecision.branches[branchKey];
        if (!foundBranch) {
          // 部分一致（複数選択などで前方一致するもの）を探す
          const matchingKey = Object.keys(GameState.aiDecision.branches).find(
            (k) => k === branchKey || k.startsWith(branchKey + '|')
          );
          if (matchingKey) {
            foundBranch = GameState.aiDecision.branches[matchingKey];
          }
        }

        if (foundBranch) {
          if (isLocalEnvironment()) {
            console.log(
              `[AI Decision Branch Switch] Switched to branch key: ${branchKey}`
            );
            console.log(
              `[AI Decision Branch Switch] foundBranch details: ${JSON.stringify(foundBranch)}`
            );
          }
          GameState.aiDecision.actionQueue = JSON.parse(
            JSON.stringify(foundBranch.actionQueue)
          );
          GameState.aiDecision.cardTokenLanes = [
            ...(foundBranch.cardTokenLanes || []),
          ];
          GameState.aiDecision.choiceIndexQueue = [
            ...(foundBranch.choiceIndexQueue || []),
          ];
        }
      }

      for (let choiceIdx = 0; choiceIdx < arr.length; choiceIdx++) {
        const choice = arr[choiceIdx];
        // もしパッシブスキル（機能が場に留まるスキル）を選んだ場合はカード自身に永続付与する
        if (PASSIVE_SKILLS.includes(choice.id)) {
          if (!Array.isArray(c.skills)) c.skills = [];
          c.skills.push({ ...choice });
          renderBoard(); // UI反映
        }
        // 後続の未解決選択肢および親カードの未解決スキルを引き継いで実行する
        const nextRemainingSkills = [
          ...arr
            .slice(choiceIdx + 1)
            .filter((ch) => ch && ACTIVE_SKILLS.includes(ch.id)),
          ...pendingSkills,
        ];
        // 選択されたスキルを順に実行
        await resolveActiveSkillEffect(
          o,
          l,
          c,
          choice.id,
          choice.value,
          choice,
          nextRemainingSkills
        );
      }
    }
    return;
  }

  if (skillId === 'draw') {
    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    const count = skillValue || 1;
    playSkillSound(skillId);
    createDamagePopup(cEl, resolveSkillPopupLabel('draw', '入替'), '#facc15');
    const selectedIndices = await waitPlayerHandSelection(count, o);
    if (o === 'red' && selectedIndices && selectedIndices.length > 0) {
      // AIの思考時間を演出
      await waitAIThinkingDelay();
    }
    if (selectedIndices && selectedIndices.length > 0) {
      selectedIndices.sort((a, b) => b - a);
      const droppedCards = selectedIndices.map((i) => h.splice(i, 1)[0]);
      for (let i = 0; i < selectedIndices.length; i++) drawCard(o);
      updateDeckDisplay(o);
      if (o === 'blue') renderHand();

      await discardCardsFromHand(o, droppedCards);
    } else if (h.length === 0) {
      drawCard(o);
    }
    await sleep(500);
  } else if (skillId === 'shuffle') {
    playSkillSound(skillId);
    createDamagePopup(
      cEl,
      resolveSkillPopupLabel('shuffle', '攪乱'),
      '#facc15'
    );

    // オンライン対戦時、乱数シードの消費順序をホスト・ゲスト間で一致させるため、ホスト側の盤面から処理する順序に固定
    let processOrder = ['blue', 'red'];
    if (GameState.gameMode === 'online') {
      processOrder = getIsHost() ? ['blue', 'red'] : ['red', 'blue'];
    }

    // 各陣営の手札から減った枚数（トークンを含む戻す直前の手札枚数）を記録
    const removedHandCounts = { blue: 0, red: 0 };

    // お互いの手札のみをデッキに戻す（墓地はリセットせず維持。トークンはデッキに紛れないよう除外・消滅）
    processOrder.forEach((p) => {
      const h = p === 'blue' ? GameState.playerHand : GameState.enemyHand;
      const d = p === 'blue' ? GameState.playerDeck : GameState.enemyDeck;

      // トークンも含めた元の手札枚数を記録（後続の引き直し枚数に使用）
      removedHandCounts[p] = h.length;

      // 手札の全カードをデッキに戻す（トークンは除外、「特殊」カードは特殊デッキへ戻す）
      const specialDeck =
        p === 'blue'
          ? (GameState.playerSpecialDeck = Array.isArray(
              GameState.playerSpecialDeck
            )
              ? GameState.playerSpecialDeck
              : [])
          : (GameState.enemySpecialDeck = Array.isArray(
              GameState.enemySpecialDeck
            )
              ? GameState.enemySpecialDeck
              : []);
      while (h.length > 0) {
        const card = h.pop();
        if (!card.isToken && !card.id?.startsWith('token_')) {
          if (isSpecialCard(card)) {
            specialDeck.push(card);
          } else {
            d.push(card);
          }
        }
      }
    });

    // 手札がデッキに戻った状態で一度待機し、UIを更新
    updateDeckDisplay('blue');
    updateDeckDisplay('red');
    renderHand();
    await sleep(800);

    processOrder.forEach((p) => {
      const h = p === 'blue' ? GameState.playerHand : GameState.enemyHand;
      const d = p === 'blue' ? GameState.playerDeck : GameState.enemyDeck;

      // デッキを再シャッフル
      shuffleArray(d);

      // それぞれ減った手札と同数（トークン含む）だけカードを引く
      // （手札にトークンが含まれており山札が不足した場合は、通常のドロー処理 drawCard による山札補充を適用）
      const drawCount = removedHandCounts[p] || 0;
      for (let i = 0; i < drawCount; i++) {
        if (GameState.isBattleEnded) break;
        const prevLen = h.length;
        drawCard(p);
        if (h.length > prevLen) {
          const card = h[h.length - 1];
          // 新しいUIDを割り当てる（同じカードが手元に戻ってきた時のKey重複エラーを防ぐため）
          card.uid = `${p}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`;
        }
      }
    });

    updateDeckDisplay('blue');
    updateDeckDisplay('red');
    renderHand();
    await sleep(600);
  } else if (skillId === 'servant' || skillId === 'ambush') {
    // 【重要仕様】「使役 X」において X (pValue) はトークンのパワーを指す（0 も有効値として保持）。
    // 個数は常に 1体 であるため、レーン選択数には 1 を指定する。
    const pValue = skillValue ?? 1;

    // 特定のスキルオブジェクト(skObj)があればそのsummonIdを優先、なければカード定義から、それもなければデフォルト
    let tId = skObj?.summonId || c.summonId || 'token_drone';
    let tName = 'ドローン';

    if (tId === 'token_drone' || !tId) {
      const cId = c.baseId || c.id;
      if (cId === 'admiral') {
        tId = 'token_knight';
        tName = '騎士';
      } else if (pValue >= 5) {
        tName = 'ゴーレム';
        tId = 'token_golem';
      }
    }

    const baseTC = CARD_MASTER.find((m) => m.id === tId);
    if (baseTC) tName = baseTC.name;

    const tC = baseTC || {
      id: tId,
      name: tName,
      power: pValue,
      isToken: true,
      rarity: 1,
      voiceCategory: pValue >= 5 ? 'monster' : 'machine_new',
    };

    const simulatedToken = {
      ...tC,
      power: pValue,
      currentPower: pValue,
      basePower: pValue,
      skills: tC.skills ? JSON.parse(JSON.stringify(tC.skills)) : [],
      isAmbush: skillId === 'ambush', // 奇襲による即時攻撃フラグ
    };
    // AIの場合：actionQueueのtoken_placementからservant用のレーン指定を取り出す（cloneと同パターン）
    let summonPredefinedLanes = null;
    let aiSummonCancelled = false;
    if (
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp'
    ) {
      // 事前計画キューに残骸があれば消費（クリーンアップ）する
      if (GameState.aiDecision && GameState.aiDecision.actionQueue) {
        const tpIdx = GameState.aiDecision.actionQueue.findIndex(
          (a) =>
            a.type === 'token_placement' &&
            (a.skillId === 'servant' || a.skillId === 'ambush')
        );
        if (tpIdx !== -1) {
          GameState.aiDecision.actionQueue.splice(tpIdx, 1);
        }
      }
      // 事前計画の固定レーン再生を廃止し、summonPredefinedLanes = null のまま waitPlayerLaneSelection へ進める。
      // waitPlayerLaneSelection 内部で最新盤面に基づいた直前シミュレーション（evaluateBestLanesForToken）が実行される。
    }

    if (!aiSummonCancelled) {
      simulatedToken.pendingSkills = pendingSkills;
      // 個数(count)には 1 を指定（召喚はパワー指定スキルのため）
      const selectedLanes = await waitPlayerLaneSelection(
        1,
        o,
        simulatedToken,
        false,
        summonPredefinedLanes,
        false, // ルール：スキルによる「使役/奇襲」は「配置(Place)」扱いのため、制約チェックは無視する
        true, // canCancel: 動的シミュレーションでパスが最善の場合は空配列を許容
        t('battle:hud.confirmPlace'),
        false,
        pendingSkills
      );
      if (GameState.gameMode !== 'online' && o !== 'blue') await sleep(600); // 敵AIの場合のみ間を空ける

      let events = [];
      const successfullyPlacedLanes = [];
      for (let i = 0; i < selectedLanes.length; i++) {
        const targetLane = selectedLanes[i];

        // 【根本的リファクタリング】既存カードの上書き確認
        const proceed = await confirmOverwrittenLane(
          o,
          simulatedToken,
          targetLane
        );
        if (!proceed) continue;

        const board =
          o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const newToken = {
          id: `sm_${Math.floor(getSeededRandom() * 1000000000)}_${i}`,
          baseId: tId,
          owner: o,
          ...tC,
          isToken: true,
          name: tName,
          isPremium:
            c.isPremium !== undefined
              ? c.isPremium
              : o === 'blue' &&
                (GameState.premiumCards || []).includes(c.baseId || c.id),
          isShine:
            c.isShine !== undefined
              ? c.isShine
              : o === 'blue' &&
                (GameState.shineCards || []).includes(c.baseId || c.id),
          imgUrl:
            typeof getCardImgUrl === 'function' && tC.imgUrl === undefined
              ? getCardImgUrl(tC)
              : tC.imgUrl || `assets/cards/card_${tId}.webp`,
          filter: c.filter,
          power: pValue,
          currentPower: pValue,
          rarity: 1,
          basePower: pValue,
          voiceCategory:
            tC.voiceCategory || (pValue >= 5 ? 'monster' : 'machine_new'),
          // シミュレーション用トークン（simulatedToken）と同一のスキル構成にして評価と実行を一致させる
          skills: tC.skills ? JSON.parse(JSON.stringify(tC.skills)) : [],
        };
        const existingCard = board[targetLane];
        if (existingCard && hasSkill(existingCard, 'startup')) {
          await handleStartupDispelled(o, existingCard, targetLane, newToken);
        } else if (
          existingCard &&
          (hasSkill(newToken, 'equip') || hasSkill(existingCard, 'arm_self')) &&
          !hasSkill(existingCard, 'possession') &&
          !hasSkill(newToken, 'possession') &&
          !hasSkill(existingCard, 'reflect') &&
          !hasSkill(newToken, 'reflect')
        ) {
          // 装備（既存カードの上へ）: applyEquipment に処理を集約
          applyEquipment(existingCard, newToken);
          events.push({
            type: 'power_change',
            side: o,
            lane: targetLane,
            amount: newToken.appliedEquipPower ?? newToken.power,
            source: 'equip',
          });
        } else {
          if (board[targetLane]) {
            if (!(await discardCard(o, board[targetLane], targetLane, false)))
              board[targetLane] = null;
          }
          board[targetLane] = newToken;
          events.push({
            type: 'summon_token',
            side: o,
            lane: targetLane,
            card: newToken,
            source: skillId,
            keepSkillResolving: true,
          });
        }
        successfullyPlacedLanes.push(targetLane);
      }
      await playEvents(events);
      // 親カードの召喚時能力が継続中であれば、生成したトークンの保護フラグも親カードの全能力完了まで維持する
      for (const ev of events) {
        if (ev.card) {
          if (c?.isSkillResolving && skillId !== 'ambush') {
            registerSkillResolvingSpawn(c, ev.card);
          } else if (skillId !== 'ambush') {
            ev.card.isSkillResolving = false;
          }
        }
      }
      await cleanupDestroyedCards(c);

      // 奇襲（ambush）の場合、配置したレーンでただちに攻撃させる
      // ※仕様（CodeRabbit指摘に対する注記）：
      // 「起動(startup)」スキルを持つカードの上に奇襲トークンを出して配置が失敗（消滅）した場合であっても、
      // successfullyPlacedLanesにレーンが記録され、そのレーンの既存のカードがそのまま奇襲攻撃を行うのは仕様通りの意図した挙動です。
      if (skillId === 'ambush') {
        for (let i = 0; i < successfullyPlacedLanes.length; i++) {
          const targetLane = successfullyPlacedLanes[i];
          const board =
            o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
          // 配置先にカードが存在すれば攻撃を誘発
          if (board[targetLane]) {
            await sleep(400); // 攻撃演出の前に少し待つ
            await executeSingleCombat(o, targetLane);
          }
        }
        // 単体戦闘終了後、親カードの召喚時能力解決中であれば保護対象へ登録し、そうでなければ解除してクリーンアップ
        for (const ev of events) {
          if (ev.card) {
            if (c?.isSkillResolving) {
              registerSkillResolvingSpawn(c, ev.card);
            } else {
              ev.card.isSkillResolving = false;
            }
          }
        }
        await cleanupDestroyedCards(c);
      }
    }
  } else if (skillId === 'clone') {
    const myBoardForClone =
      o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (myBoardForClone[l] !== c) return;
    // UI選択部分はbattle/Rendererでは隠蔽しきれないためここに残す
    const count = skillValue || 1;
    const tC = CARD_MASTER.find((m) => m.id === 'token_clone');

    // スキルの引き継ぎ（分身含む全スキル）
    // 分身(clone)は召喚時にしか発動しないため、コピーしても影響がない
    let inheritedSkills = Array.isArray(c.skills) ? [...c.skills] : [];
    const stunTurns = c.stunTurns || 0;

    const simulatedToken = {
      ...tC,
      power: c.power,
      currentPower: c.currentPower,
      skills: inheritedSkills,
      choices: c.choices ? JSON.parse(JSON.stringify(c.choices)) : undefined,
      choices2: c.choices2 ? JSON.parse(JSON.stringify(c.choices2)) : undefined,
      stunTurns: stunTurns,
    };
    // AIの場合：actionQueueのtoken_placementからclone用のレーン指定を取り出す
    let clonePredefinedLanes = null;
    if (
      o === 'red' &&
      GameState.gameMode !== 'online' &&
      GameState.gameMode !== 'pvp'
    ) {
      // 事前計画キューに残骸があれば消費（クリーンアップ）する
      if (GameState.aiDecision && GameState.aiDecision.actionQueue) {
        const tpIdx = GameState.aiDecision.actionQueue.findIndex(
          (a) => a.type === 'token_placement' && a.skillId === 'clone'
        );
        if (tpIdx !== -1) {
          GameState.aiDecision.actionQueue.splice(tpIdx, 1);
        }
      }
      // 事前計画の固定キュー再生を廃止し、常に最新盤面に基づいた直前シミュレーションを実行する
      if (checkIsEasyAI()) {
        // Easy AI: フォールバック配置を許可（clonePredefinedLanes = null のまま）
      } else {
        // Normal以上: 隣接レーン（l - 1, l + 1）から動的シミュレーション評価で最善レーンを選択
        const sealedLanes = GameState.enemySealedLanes || [0, 0, 0];
        const adjacentLanes = [l - 1, l + 1].filter(
          (lane) => lane >= 0 && lane <= 2 && sealedLanes[lane] === 0
        );
        if (adjacentLanes.length > 0) {
          // 分身スキル値（count）に応じたレーン数を動的シミュレーションで評価・決定する（1体固定のハードコードを解消）
          clonePredefinedLanes = evaluateBestLanesForToken(
            adjacentLanes,
            o,
            simulatedToken,
            count,
            true, // canCancel
            false // checkConstraints: 分身は配置(Place)のためfalse
          );
        } else {
          clonePredefinedLanes = [];
        }
      }
    }
    if (
      GameState.gameMode === 'tutorial' &&
      GameState.tutorial?.id === 'leader_cthulhu'
    ) {
      await showMessage(t('tutorial:messages.cloneSkillGuide'));
      hideMessage();
    }

    // 分身スキルの調整：配置先レーンを元のカードがあるレーン l の隣（隣接レーンのみ）に制限する
    const adjacentLanes = l === 1 ? [0, 2] : [1];
    const restrictLanes = Array.isArray(clonePredefinedLanes)
      ? clonePredefinedLanes.filter((lane) => adjacentLanes.includes(lane))
      : adjacentLanes;

    simulatedToken.pendingSkills = pendingSkills;
    const selectedLanes = await waitPlayerLaneSelection(
      count,
      o,
      simulatedToken,
      false,
      restrictLanes,
      false,
      true,
      t('battle:hud.confirmPlace'),
      false,
      pendingSkills
    );
    if (!selectedLanes || selectedLanes.length === 0) return; // キャンセル時はスキル終了
    if (GameState.gameMode !== 'online' && o !== 'blue') await sleep(600); // 敵AIの場合のみ間を空ける

    let events = [];
    events.push({
      type: 'skill',
      skillId: 'clone',
      targetLane: l,
      owner: o,
    });
    for (let i = 0; i < selectedLanes.length; i++) {
      const targetLane = selectedLanes[i];

      // 【根本的リファクタリング】既存カードの上書き確認
      const proceed = await confirmOverwrittenLane(
        o,
        simulatedToken,
        targetLane
      );
      if (!proceed) continue;

      const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
      const newToken = {
        id: `cl_${Math.floor(getSeededRandom() * 1000000000)}_${i}`,
        owner: o,
        baseId: c.baseId || c.id,
        ...tC,
        isToken: true,
        name: '分身',
        isPremium:
          c.isPremium !== undefined
            ? c.isPremium
            : o === 'blue' &&
              (GameState.premiumCards || []).includes(c.baseId || c.id),
        isShine:
          c.isShine !== undefined
            ? c.isShine
            : o === 'blue' &&
              (GameState.shineCards || []).includes(c.baseId || c.id),
        imgUrl: getCardImgUrl(c), // 本体の画像URLを確定させて焼き付ける
        filter: c.filter,
        power: c.power || 0,
        currentPower:
          c.currentPower !== undefined ? c.currentPower : c.power || 0,
        rarity: c.rarity || 1,
        basePower: c.basePower !== undefined ? c.basePower : c.power || 0,
        voiceCategory: c.voiceCategory,
        skills: JSON.parse(JSON.stringify(inheritedSkills)), // スキルを引き継ぐ
        choices: c.choices ? JSON.parse(JSON.stringify(c.choices)) : undefined, // 選択肢を引き継ぐ
        choices2: c.choices2
          ? JSON.parse(JSON.stringify(c.choices2))
          : undefined,
        skillTriggered: true, // 配置扱いのため、引き継いだ召喚時スキルのバッジを表示しない
        stunTurns: stunTurns,
      };
      const existingCard = board[targetLane];
      if (existingCard && hasSkill(existingCard, 'startup')) {
        await handleStartupDispelled(o, existingCard, targetLane, newToken);
      } else if (existingCard && canEquipCard(newToken, existingCard)) {
        applyEquipment(existingCard, newToken);
        events.push({
          type: 'power_change',
          side: o,
          lane: targetLane,
          amount: newToken.appliedEquipPower ?? newToken.power ?? 0,
          source: 'equip',
        });
      } else {
        if (board[targetLane]) {
          if (!(await discardCard(o, board[targetLane], targetLane, false)))
            board[targetLane] = null;
        }
        board[targetLane] = newToken;
        events.push({
          type: 'summon_token',
          side: o,
          lane: targetLane,
          card: newToken,
          source: 'clone',
          keepSkillResolving: true,
        });
      }
    }
    await playEvents(events);
    // 親カードの召喚時能力が継続中であれば保護を維持し、そうでなければ解除
    for (const ev of events) {
      if (ev.card) {
        if (c?.isSkillResolving) {
          registerSkillResolvingSpawn(c, ev.card);
        } else {
          ev.card.isSkillResolving = false;
        }
      }
    }
    await cleanupDestroyedCards(c);
  } else if (skillId === 'fate') {
    const roll = Math.floor(getSeededRandom() * 6) + 1;
    playSound(SOUNDS.seSkill);
    createDamagePopup(cEl, resolveSkillPopupLabel('fate', '運命'), '#facc15');
    await sleep(500);

    if (roll <= 5) {
      // 新しい確率設計：2/6(出目1,2)で1ダメージ、2/6(出目3,4)で2ダメージ、1/6(出目5)で3ダメージ
      let dmg = 1;
      if (roll === 3 || roll === 4) {
        dmg = 2;
      } else if (roll === 5) {
        dmg = 3;
      }
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_artillery', o);
      }
      const targetSide = o === 'blue' ? 'red' : 'blue';
      await applyLeaderDamageWithGuard(targetSide, dmg, 'fate', c, o);
    } else {
      let dmg = 6;
      // 出目6は自傷（発動者自身がダメージを受けるため、反対陣営を指定して自分のHPゲージ位置にVFXを表示）
      if (window.triggerVfx) {
        const oppSide = o === 'blue' ? 'red' : 'blue';
        await window.triggerVfx('anm_skill_artillery', oppSide);
      }
      await applyLeaderDamageWithGuard(o, dmg, 'fate', c, o);
    }
  } else if (skillId === 'quick') {
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] === c) {
      await sleep(400);
      await executeSingleCombat(o, l);
    }
  } else if (skillId === 'oblivion') {
    const myBoard = GameState.playerBoard;
    const oppBoard = GameState.enemyBoard;

    // お互いの場のカードの全ての能力をなくし、一時的効果もクリアする
    const boards = [
      { b: myBoard, side: 'player' },
      { b: oppBoard, side: 'enemy' },
    ];

    for (const { b, side } of boards) {
      for (let i = 0; i < 3; i++) {
        const card = b[i];
        if (card) {
          clearCardAbilities(card);

          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(i, side);
          }
        }
      }
    }

    if (!window.updateCardVisualsReact && window.updateBattleUIHook) {
      window.updateBattleUIHook();
    }
    renderBoard();
    await sleep(400);
  } else if (skillId === 'silence') {
    const oppBoard =
      o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    const oppSide = o === 'blue' ? 'enemy' : 'player';
    const targetCard = oppBoard[l];

    if (targetCard) {
      // 正面のカードの全ての能力をなくし、一時的効果もクリアする
      clearCardAbilities(targetCard);

      // 対象カードのエレメントを取得してポップアップ「忘却」を表示
      const targetSidePrefix = oppSide === 'player' ? 'player' : 'enemy';
      const targetEl = document.querySelector(
        `#${targetSidePrefix}-lanes .cell[data-lane="${l}"] .card`
      );
      if (targetEl) {
        createDamagePopup(
          targetEl,
          resolveSkillPopupLabel('silence', '忘却'),
          '#cbd5e1'
        );
      }

      playSound(SOUNDS.seSkill);

      if (window.updateCardVisualsReact) {
        window.updateCardVisualsReact(l, oppSide);
      }
      if (!window.updateCardVisualsReact && window.updateBattleUIHook) {
        window.updateBattleUIHook();
      }
      renderBoard();
      await sleep(400);
    }
  } else if (skillId === 'toxic') {
    createDamagePopup(cEl, resolveSkillPopupLabel('toxic', '有毒'), '#22c55e');
    const eB = o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    if (eB[l]) {
      const toxVal = skillValue || 1;
      // 【有毒スキル: 腐食状態の付与】
      // 成長スキルの付与ではなく独立した「腐食（corrosion）」状態を付与する。
      // 重ね掛け時はBの仕様（高い方を優先、Math.max）で管理し、スロット順に追加
      grantCardStatus(eB[l], 'corrosion', toxVal);

      const tgtSide = o === 'blue' ? 'enemy' : 'player';

      // VFX演出（SEも triggerVfx 内で自動再生されます）
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_toxic', o, l);
      } else {
        playSound(SOUNDS.seSkillToxic);
      }

      if (window.updateCardVisualsReact)
        window.updateCardVisualsReact(l, tgtSide);
      else {
        const ubHook = window.updateBattleUIHook;
        if (ubHook) ubHook();
      }
    } else {
      // 効果対象が存在しない場合はSEのみ再生
      playSound(SOUNDS.seSkillToxic);
      await sleep(500);
    }
  } else if (skillId === 'petrify') {
    createDamagePopup(
      cEl,
      resolveSkillPopupLabel('petrify', '石化'),
      '#64748b'
    );
    const eB = o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    const oppOwner = o === 'blue' ? 'red' : 'blue';
    const tgtSide = o === 'blue' ? 'enemy' : 'player';

    if (eB[l]) {
      const targetOriginal = JSON.parse(JSON.stringify(eB[l]));
      const statueTpl = CARD_MASTER.find((m) => m.id === 'token_statue') || {
        name: '石像',
        power: 5,
        rarity: 1,
      };
      const statueToken = {
        ...JSON.parse(JSON.stringify(statueTpl)),
        id: `statue_${Math.floor(getSeededRandom() * 1000000000)}`,
        baseId: 'token_statue',
        uid: `${oppOwner}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_statue`,
        power: statueTpl.power,
        currentPower: statueTpl.power,
        basePower: statueTpl.power,
        voiceCategory: statueTpl.voiceCategory || 'stone',
        originalRevertTarget: targetOriginal,
        owner: oppOwner,
        isToken: true,
        isMorphToken: true,
        isShine: resolveParentCardShine(c, o),
        isSkillResolving: true, // 保護フラグ
      };

      if (
        targetOriginal.equippedCards &&
        targetOriginal.equippedCards.length > 0
      ) {
        statueToken.equippedCards = JSON.parse(
          JSON.stringify(targetOriginal.equippedCards)
        );
      }
      if (
        targetOriginal.unionMaterials &&
        targetOriginal.unionMaterials.length > 0
      ) {
        statueToken.unionMaterials = JSON.parse(
          JSON.stringify(targetOriginal.unionMaterials)
        );
      }

      eB[l] = statueToken;
      renderBoard();

      // VFX演出（SEも triggerVfx 内で自動再生されます）
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_petrify', o, l);
      } else {
        playSound(SOUNDS.seSkillMorph);
      }

      await sleep(300);
      statueToken.isSkillResolving = false; // 保護解除

      if (window.updateCardVisualsReact) {
        window.updateCardVisualsReact(l, tgtSide);
      } else if (window.updateBattleUIHook) {
        window.updateBattleUIHook();
      }
    } else {
      playSound(SOUNDS.seSkillMorph);
      await sleep(500);
    }
  } else if (skillId === 'hero') {
    // 【開発ガイドライン適用】直接トリガー型アクティブスキル
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] !== c) return;
    const occ = board.filter((x, idx) => x !== null && idx !== l).length;
    const hVal = occ * (skillValue || 3);
    if (hVal > 0) {
      c.currentPower = (c.currentPower || 0) + hVal;

      // VFX演出（SEも triggerVfx 内で自動再生されます）
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_hero', o, l);
      } else {
        playSound(SOUNDS.seSkill);
      }

      if (cEl) {
        createDamagePopup(cEl, `+${hVal}`, '#4ade80');
      }

      renderBoard();

      if (window.updateCardVisualsReact) {
        window.updateCardVisualsReact(l, o === 'blue' ? 'player' : 'enemy');
      } else if (window.updateBattleUIHook) {
        window.updateBattleUIHook();
      }
      await sleep(200);
    }
  } else if (skillId === 'adversity') {
    // 【開発ガイドライン適用】直接トリガー型アクティブスキル
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] !== c) return;
    const opB = o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    const occ = opB.filter((x) => x !== null).length;
    const advVal = occ * (skillValue || 1);
    if (advVal !== 0) {
      c.currentPower = (c.currentPower || 0) + advVal;

      // VFX演出（SEも triggerVfx 内で自動再生されます）
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_adversity', o, l);
      } else {
        playSound(SOUNDS.seSkill);
      }

      if (cEl) {
        createDamagePopup(cEl, `+${advVal}`, '#10b981');
      }

      renderBoard();

      if (window.updateCardVisualsReact) {
        window.updateCardVisualsReact(l, o === 'blue' ? 'player' : 'enemy');
      } else if (window.updateBattleUIHook) {
        window.updateBattleUIHook();
      }
      await sleep(200);
    }
  } else if (skillId === 'sacrifice') {
    // 【開発ガイドライン適用】直接トリガー型アクティブスキル
    const sidePrefix = o === 'blue' ? 'player' : 'enemy';
    const hpFill = document.getElementById(`${sidePrefix}-hp-fill`);

    const dmg = skillValue || 3;
    if (cEl) {
      createDamagePopup(
        cEl,
        resolveSkillPopupLabel('sacrifice', '代償'),
        '#ef4444'
      );
      await sleep(200);
    }

    if (dmg > 0) {
      // 戦乙女の加護判定: 加護が有効な場合は自傷ダメージを0（無効化）にする
      if (isValkyriaGuardActive(GameState, o)) {
        playSound(SOUNDS.seSkill);
        if (hpFill) {
          createDamagePopup(
            hpFill,
            resolveSkillPopupLabel('valkyria_guard', '加護'),
            VALKYRIA_GUARD_POPUP_COLOR
          );
        }
      } else {
        // 実際のHP減少
        if (o === 'blue') {
          GameState.playerHP = Math.max(0, GameState.playerHP - dmg);
        } else {
          GameState.enemyHP = Math.max(0, GameState.enemyHP - dmg);
        }

        // VFX演出（SEも triggerVfx 内で自動再生されます）
        if (window.triggerVfx) {
          await window.triggerVfx('anm_skill_sacrifice', o, l);
        } else {
          playSound(SOUNDS.seSkillSacrifice);
        }

        // ダメージポップアップと画面揺らし
        if (hpFill) {
          const label = `-${dmg}`;
          createDamagePopup(hpFill, label, '#ef4444');
        }

        const playmat = document.getElementById(`playmat-${sidePrefix}`);
        if (playmat) {
          playmat.classList.remove('anim-shake');
          void playmat.offsetWidth;
          playmat.classList.add('anim-shake');
        }

        playSound(SOUNDS.seDamage);
        updateHPBar();
        showSpeechBubble(o, dmg); // 被害側（自傷した本人）のセリフ

        await sleep(300);
        checkWinCondition();
      }
    }
  } else if (skillId === 'dispel') {
    // 【「解除」スキル処理】
    // 召喚時、お互いの場のすべての「装備」カード（他のカードに装備されているカード、および装備能力を持つカード自身）を対象とする。
    playSound(SOUNDS.seSkillBind);
    const targets = [];

    /**
     * 指定した盤面から「解除」対象（装備カードを保持しているホストカード、または自身が装備スキルのカード）を抽出する内部関数
     * @param {Array} board - プレイヤーまたは敵の盤面配列
     * @param {string} side - 対象陣営 ('blue'|'red')
     */
    const checkTargets = (board, side) => {
      for (let i = 0; i < 3; i++) {
        const card = board[i];
        if (card) {
          const hasEquipSkill = hasSkill(card, 'equip');
          const hasEquippedItems =
            card.equippedCards && card.equippedCards.length > 0;
          if (hasEquipSkill || hasEquippedItems) {
            targets.push({
              lane: i,
              card,
              side,
              isSelf: hasEquipSkill,
              isHost: hasEquippedItems,
            });
          }
        }
      }
    };
    checkTargets(GameState.playerBoard, 'blue');
    checkTargets(GameState.enemyBoard, 'red');

    if (targets.length > 0) {
      const destroyTargets = []; // executeGroupDestruction に渡す「装備」スキルカード自体の直接破壊対象

      for (let t of targets) {
        const targetCard = t.card;
        let targetCardDiscarded = false;

        if (t.isHost) {
          // 1. 装着されている装備カードを全て解除し、墓地（捨て札）へ送る
          let totalPowerLoss = 0;
          for (const eqCard of targetCard.equippedCards) {
            const powerLoss =
              eqCard.appliedEquipPower ??
              eqCard.currentPower ??
              eqCard.power ??
              0;
            totalPowerLoss += powerLoss;

            const equipSkills = (eqCard.skills || []).filter(
              (s) => s.id !== 'equip'
            );
            unmergeCardSkills(targetCard, equipSkills, eqCard);
            await discardCard(t.side, eqCard, undefined, false);
          }

          // 2. 装備解除によるステータス（パワー）の減算処理
          targetCard.equippedCards = [];
          targetCard.power -= totalPowerLoss;
          targetCard.currentPower -= totalPowerLoss;
          targetCard.basePower -= totalPowerLoss;

          // 装備脱着の結果としてパワーが0以下になった場合は、ステータス低下による消滅（墓地送り）処理を行う
          if (targetCard.currentPower <= 0) {
            // パワー低下後の数値と揺れアニメーションを盤面へ反映してから除去する
            targetCard.animClass = 'anim-shake';
            renderBoard();
            playCardVoice(targetCard, 'death');
            playSound(SOUNDS.seDestroy);
            await sleep(400);
            delete targetCard.animClass;

            const eB =
              t.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
            if (!(await discardCard(t.side, targetCard, t.lane, true))) {
              eB[t.lane] = null;
            }
            triggerRetaliateSkill(t.side);
            targetCardDiscarded = true;
          }
        }

        // 3. 自身が「装備」スキルを持つカードは、粉砕・叛逆等と同様に共通破壊対象としてリストアップ
        // （装備解除で既にパワー0以下となり墓地へ送られたカードの二重登録・二重破棄を防止）
        if (t.isSelf && !targetCardDiscarded) {
          destroyTargets.push({ lane: t.lane, card: targetCard, side: t.side });
        }
      }

      // 自身が「装備」スキルを持つカードの直接破壊は、共通の executeGroupDestruction 関数で一括処理する
      if (destroyTargets.length > 0) {
        await executeGroupDestruction(destroyTargets);
      }

      renderBoard();
      await sleep(500);
    }
  } else if (skillId === 'crush') {
    const targets = [];
    const checkTargets = (board, side) => {
      for (let i = 0; i < 3; i++) {
        if (
          board[i] &&
          (hasSkill(board[i], 'defender') || board[i].stunTurns > 0)
        ) {
          targets.push({ lane: i, card: board[i], side });
        }
      }
    };
    checkTargets(GameState.playerBoard, 'blue');
    checkTargets(GameState.enemyBoard, 'red');

    await executeGroupDestruction(targets);
  } else if (skillId === 'treason') {
    // 【仕様】お互いの場の「伝説」を持つカードを全て破壊する。
    const targets = [];
    const checkTargets = (board, side) => {
      for (let i = 0; i < 3; i++) {
        if (board[i] && hasSkill(board[i], 'legendary')) {
          targets.push({ lane: i, card: board[i], side });
        }
      }
    };
    checkTargets(GameState.playerBoard, 'blue');
    checkTargets(GameState.enemyBoard, 'red');

    await executeGroupDestruction(targets);
  } else if (skillId === 'bind') {
    createDamagePopup(cEl, resolveSkillPopupLabel('bind', '拘束'), '#facc15');
    const eB = o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    if (eB[l]) {
      // 【仕様】カードの値どおりのターン数でスタンを付与する（旧仕様の +1 補正は撤廃）。
      // 自分の手番中に相手カードへ付与するため、grantCardStatus が立てる初回減衰スキップにより
      // 直後の相手ターン開始時は減衰しない。val=1 の場合：相手ターン（攻撃不可）→ 自ターン（反撃不可）→ 次の相手ターン開始時に解除。
      // 既存の拘束・待機ターン数と比較し、大きい方の値を維持・適用する（スロット順管理）
      const turns = skillValue || 1;
      grantCardStatus(eB[l], 'stun', turns);

      const tgtSide = o === 'blue' ? 'enemy' : 'player';

      // VFX演出（SEも triggerVfx 内で自動再生されます）
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_bind', o, l);
      } else {
        playSound(SOUNDS.seSkillBind);
      }

      if (window.updateCardVisualsReact)
        window.updateCardVisualsReact(l, tgtSide);
      else if (window.updateBattleUIHook) window.updateBattleUIHook();
    } else {
      playSound(SOUNDS.seSkillBind);
      await sleep(500);
    }
  } else if (skillId === 'seal') {
    const targetSide = o === 'blue' ? 'enemy' : 'player';
    const targetSealedLanes =
      o === 'blue' ? GameState.enemySealedLanes : GameState.playerSealedLanes;

    if (targetSealedLanes) {
      // 既存の封印ターン数と比較し、大きい方の値を維持・適用する
      const turns = skillValue || 1;
      targetSealedLanes[l] = Math.max(targetSealedLanes[l] || 0, turns);

      const tEl = document.querySelector(
        `#${targetSide}-lanes .cell[data-lane="${l}"]`
      );

      // VFX演出
      if (window.triggerVfx) {
        await window.triggerVfx('anm_skill_seal', o, l);
      } else {
        if (SOUNDS.seSkillSeal) playSound(SOUNDS.seSkillSeal);
      }

      if (tEl) {
        tEl.classList.add('anim-shake');
        createDamagePopup(
          tEl,
          resolveSkillPopupLabel('seal', '封印'),
          '#94a3b8'
        );
      }
      if (window.updateBattleUIHook) window.updateBattleUIHook();
      await sleep(500);
      if (tEl) tEl.classList.remove('anim-shake');
    } else {
      await sleep(500);
    }
  } else if (skillId === 'freeze') {
    createDamagePopup(cEl, resolveSkillPopupLabel('freeze', '凍結'), '#93c5fd');
    const eB = o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    let targets = [];
    for (let idx of [l - 1, l, l + 1]) {
      if (idx >= 0 && idx <= 2 && eB[idx]) targets.push(idx);
    }

    if (targets.length > 0) {
      // 【仕様】カードの値どおりのターン数でスタンを付与する（旧仕様の +1 補正は撤廃。bindと同じロジック）。
      // 直後の相手ターン開始時の減衰は、grantCardStatus が立てる初回減衰スキップにより発生しない。
      // 既存の防御・待機ターン数と比較し、大きい方の値を維持・適用する（スロット順管理）
      const turns = skillValue || 1;
      for (const tL of targets) {
        grantCardStatus(eB[tL], 'stun', turns);
      }

      // VFX演出の再生（すべての対象レーンで同時に並列再生）
      if (window.triggerVfx) {
        await Promise.all(
          targets.map((tL) => window.triggerVfx('anm_skill_freeze', o, tL))
        );
      } else {
        playSound(SOUNDS.seSkillFreeze);
      }

      if (window.updateBattleUIHook) window.updateBattleUIHook(); // 反映させる
    } else {
      playSound(SOUNDS.seSkillFreeze);
      await sleep(500);
    }
  } else if (skillId === 'artillery') {
    let dmg = skillValue || 1;
    if (window.triggerVfx) {
      await window.triggerVfx('anm_skill_artillery', o);
    }
    const targetSide = o === 'blue' ? 'red' : 'blue';
    await applyLeaderDamageWithGuard(targetSide, dmg, 'artillery', c, o);
  } else if (skillId === 'decree') {
    const decreeMultiplier = skillValue || 4;
    const myHand = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    const decreeCount = (myHand || []).filter(
      (card) => card && hasSkill(card, 'decree')
    ).length;
    const decreeDmg = decreeCount * decreeMultiplier;
    if (decreeDmg > 0) {
      const targetSide = o === 'blue' ? 'red' : 'blue';
      await applyLeaderDamageWithGuard(targetSide, decreeDmg, 'decree', c, o);
    }
  } else if (skillId === 'heal' || skillId === 'heal_void') {
    if (cEl) {
      const healText =
        skillId === 'heal_void'
          ? resolveSkillPopupLabel('heal_void', '回復(虚)')
          : resolveSkillPopupLabel('heal', '回復');
      createDamagePopup(cEl, healText, '#4ade80');
      await sleep(200);
    }
    if (window.triggerVfx) {
      const vfxPromise = window.triggerVfx('anm_skill_heal', o); // 発動したプレイヤー側（o）に対して回復VFXを再生
      await sleep(150); // 演出開始の瞬間に合わせて回復処理へ移行
      await vfxPromise;
    } else {
      playSound(SOUNDS.seSkillHeal);
      await sleep(150);
    }
    let events = [];
    applyActiveSkillLogic(currentState, o, l, skillId, skillValue || 0, events);
    if (events.length > 0) {
      await playEvents(events);
    }
    // 瘴気によって回復がダメージ（damage_player）に変換された場合、致死判定を実施
    if (events.some((event) => event.type === 'damage_player')) {
      checkWinCondition();
    }
  } else if (skillId === 'loss') {
    playSound(SOUNDS.seSkill);
    createDamagePopup(cEl, resolveSkillPopupLabel('loss', '喪失'), '#8b5cf6');
    const d = o === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const count = skillValue || 1;
    const removedCards = [];
    for (let i = 0; i < count; i++) {
      if (d.length > 0) {
        removedCards.push(d.pop()); // 上から墓地へ送るためpop
      }
    }
    if (removedCards.length > 0) {
      updateDeckDisplay(o);
      await discardCardsFromDeck(o, removedCards);
    }
    await sleep(500);
  } else if (skillId === 'burial') {
    playSound(SOUNDS.seSkill);
    createDamagePopup(cEl, resolveSkillPopupLabel('burial', '埋葬'), '#8b5cf6');
    const targetSide = o === 'blue' ? 'red' : 'blue';
    const d =
      targetSide === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const count = skillValue || 1;
    const removedCards = [];
    for (let i = 0; i < count; i++) {
      if (d.length > 0) {
        removedCards.push(d.pop()); // 上から墓地へ送るためpop
      }
    }
    if (removedCards.length > 0) {
      updateDeckDisplay(targetSide);
      await discardCardsFromDeck(targetSide, removedCards);
    }
    await sleep(500);
  } else if (skillId === 'recurse') {
    playSound(SOUNDS.seSkill);
    createDamagePopup(
      cEl,
      resolveSkillPopupLabel('recurse', '再帰'),
      '#10b981'
    );
    const graveEvents = createGraveKeeperEvents(GameState);
    if (graveEvents.length > 0) {
      await playEvents(graveEvents);
      return;
    }
    const maxChoices = skillValue || 1;
    const selectedCards = await waitPlayerDualDiscardSelection(
      GameState.playerDiscard,
      GameState.enemyDiscard,
      maxChoices,
      o,
      t('battle:prompts.recurseModalTitle'),
      t('battle:prompts.recurseModalDesc', { count: maxChoices })
    );

    if (selectedCards && selectedCards.length > 0) {
      let blueMainCount = 0;
      let redMainCount = 0;
      let blueSpecialCount = 0;
      let redSpecialCount = 0;
      selectedCards.forEach((card) => {
        // fromTab で対象墓地を特定しつつ、万一 fromTab 欠落時も両墓地を findCardIndexInZone で安全に探索する
        let isBlue;
        let idx = -1;
        if (card.fromTab === 'blue') {
          isBlue = true;
          idx = findCardIndexInZone(GameState.playerDiscard, card);
        } else if (card.fromTab === 'red') {
          isBlue = false;
          idx = findCardIndexInZone(GameState.enemyDiscard, card);
        } else {
          idx = findCardIndexInZone(GameState.playerDiscard, card);
          if (idx >= 0) {
            isBlue = true;
          } else {
            idx = findCardIndexInZone(GameState.enemyDiscard, card);
            isBlue = false;
          }
        }
        const sourceDiscard = isBlue
          ? GameState.playerDiscard
          : GameState.enemyDiscard;
        const targetDeck = isBlue ? GameState.playerDeck : GameState.enemyDeck;
        const targetSpecialDeck = isBlue
          ? (GameState.playerSpecialDeck = Array.isArray(
              GameState.playerSpecialDeck
            )
              ? GameState.playerSpecialDeck
              : [])
          : (GameState.enemySpecialDeck = Array.isArray(
              GameState.enemySpecialDeck
            )
              ? GameState.enemySpecialDeck
              : []);

        if (idx >= 0) {
          const removed = sourceDiscard.splice(idx, 1)[0];
          if (isSpecialCard(removed)) {
            targetSpecialDeck.push(removed);
            if (isBlue) blueSpecialCount++;
            else redSpecialCount++;
          } else {
            targetDeck.push(removed);
            if (isBlue) blueMainCount++;
            else redMainCount++;
          }
        }
      });

      if (blueMainCount > 0) {
        shuffleArray(GameState.playerDeck);
      }
      if (blueMainCount > 0 || blueSpecialCount > 0) {
        updateDeckDisplay('blue');
      }
      if (redMainCount > 0) {
        shuffleArray(GameState.enemyDeck);
      }
      if (redMainCount > 0 || redSpecialCount > 0) {
        updateDeckDisplay('red');
      }
      await sleep(500);
    }
  } else if (skillId === 'bless') {
    const hand = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    let targetIndices = [];
    if (o === 'blue' || checkIsOnlineMode(GameState.gameMode)) {
      targetIndices = await waitPlayerHandSelection(
        1,
        o,
        false,
        t('battle:prompts.selectHandOne')
      );
    } else {
      let bestIdx = -1;
      let maxPower = -1;
      for (let i = 0; i < hand.length; i++) {
        if (hand[i] !== null && !hand[i].isToken) {
          if (bestIdx === -1 || (hand[i].power || 0) > maxPower) {
            maxPower = hand[i].power || 0;
            bestIdx = i;
          }
        }
      }
      if (bestIdx === -1) {
        bestIdx = hand.findIndex((c) => c !== null);
      }
      if (bestIdx !== -1) {
        targetIndices = [bestIdx];
        await sleep(600);
      }
    }
    if (targetIndices && targetIndices.length > 0) {
      const idx = targetIndices[0];
      const card = hand[idx];
      card.power = (card.power || 0) + (skillValue || 1);
      card.basePower = (card.basePower || 0) + (skillValue || 1);
      card.currentPower = (card.currentPower || 0) + (skillValue || 1);
      if (cEl)
        createDamagePopup(
          cEl,
          resolveSkillPopupLabel('bless', '祝福'),
          '#facc15'
        );
      playSound(SOUNDS.seSkill);
      renderHand();
      await sleep(300);
    }
  } else if (skillId === 'standby') {
    // 【仕様】カードの値どおりのターン数で自身にスタンを付与する。
    // 自分の手番中の付与であれば、ターン終了時に初回減衰スキップが解除されるため、次の自分のターン開始時から通常どおり減衰する。
    // （相手の手番中に召喚された場合は、bind/freeze と同様に直後の自ターン開始時の減衰が1回スキップされる）
    // 既存の防御・拘束ターン数と比較し、大きい方の値を維持・適用する（スロット順管理）
    const turns = skillValue || 1;
    grantCardStatus(c, 'stun', turns);
    renderBoard();
    await sleep(400);
    /*
  // 【未実装】劣化能力は現時点では実装を見送り
  } else if (skillId === 'deteriorate') {
    const pVal = skillValue || 1;
    // 【劣化スキル: 自身の腐食状態付与】
    // 召喚時、自身に腐食を付与する。Bの仕様（高い方を優先、Math.max）で管理し、スロット順に追加
    grantCardStatus(c, 'corrosion', pVal);
    renderBoard();
    await sleep(400);
  */
  } else if (skillId === 'decay') {
    // パワーを半分にする
    const currentP =
      c.currentPower !== undefined ? c.currentPower : c.power || 1;
    const halfP = Math.floor(currentP / 2);

    c.power = halfP;
    c.currentPower = halfP;
    c.basePower = halfP;

    renderBoard();
    await sleep(400);
  } else if (skillId === 'resurrect') {
    const graveEvents = createGraveKeeperEvents(GameState);
    if (graveEvents.length > 0) {
      await playEvents(graveEvents);
      return;
    }
    const targetIds =
      currentSkill?.targetIds ||
      (currentSkill?.targetId ? [currentSkill.targetId] : null);
    const targetKeyword = currentSkill?.targetKeyword;
    const maxPow = skillValue || 1;
    const discard =
      o === 'blue' ? GameState.playerDiscard : GameState.enemyDiscard;

    const isExcludeBoard = Boolean(currentSkill?.excludeBoard);
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const { presentBoardCards, presentBoardIds } = collectPresentBoardTargets(
      myBoard,
      isExcludeBoard
    );

    // 墓地内の有効な復活対象カード判定（共通関数 matchesResurrectTarget に委譲）
    const validCards = discard.filter((card) =>
      matchesResurrectTarget(card, currentSkill, {
        presentBoardIds,
        presentBoardCards,
      })
    );
    let tokenLanes = null;

    if (validCards.length > 0) {
      let selectedCard = null;
      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        // 事前計画キューに残骸があれば消費（クリーンアップ）する
        consumeAIAction('resurrect');

        if (checkIsEasyAI()) {
          // Easy AI: 最強カードを選択（レーンはフォールバック配置）
          const sortedRes = [...validCards].sort(
            (a, b) => (b.power || 0) - (a.power || 0)
          );
          selectedCard = sortedRes[0] || null;
        } else {
          // Normal以上: 常に最新の盤面・墓地状況に基づき、直前シミュレーションで最善のカードと配置レーンを決定
          const bestChoice = evaluateBestResurrectChoice(validCards, o, false);
          if (bestChoice && bestChoice.selectedCard) {
            selectedCard = bestChoice.selectedCard;
            if (
              bestChoice.laneIdx !== null &&
              bestChoice.laneIdx !== undefined
            ) {
              tokenLanes = [bestChoice.laneIdx];
            }
          } else {
            tokenLanes = [];
          }
        }
        // AIの思考時間を演出
        await waitAIThinkingDelay();
      } else {
        const localizedKeyword = targetKeyword
          ? getKeywordLabel(targetKeyword)
          : null;
        const promptDesc =
          Array.isArray(targetIds) && targetIds.length > 0
            ? isExcludeBoard
              ? t('battle:prompts.resurrectDescTargetExcludeBoard')
              : t('battle:prompts.resurrectDescTarget')
            : localizedKeyword
              ? isExcludeBoard
                ? t('battle:prompts.resurrectDescKeywordExcludeBoard', {
                    keyword: localizedKeyword,
                  })
                : t('battle:prompts.resurrectDescKeyword', {
                    keyword: localizedKeyword,
                  })
              : isExcludeBoard
                ? t('battle:prompts.resurrectDescPowerExcludeBoard', {
                    power: maxPow,
                  })
                : t('battle:prompts.resurrectDescPower', { power: maxPow });
        selectedCard = await waitPlayerDiscardSelection(
          validCards,
          maxPow,
          o,
          t('battle:prompts.resurrectModalTitle'),
          promptDesc
        );
      }

      if (selectedCard) {
        let successRes = false;
        let targetLane = -1;
        while (!successRes) {
          const tLanes = await waitPlayerLaneSelection(
            1,
            o,
            selectedCard,
            false,
            tokenLanes,
            false,
            true
          );
          if (!tLanes || tLanes.length === 0) return; // レーン選択キャンセル時はスキル終了
          targetLane = tLanes[0];

          // 【根本的リファクタリング】既存カードの上書き確認と破棄処理
          const proceed = await confirmOverwrittenLane(
            o,
            selectedCard,
            targetLane
          );
          if (!proceed) {
            await sleep(200);
            continue; // キャンセル時はレーン選択からやり直す
          }
          successRes = true;
        }

        if (targetLane !== -1) {
          // 参照一致優先・uid フォールバック対応の共通検索で墓地から対象カードを取り除く
          const actualIdx = findCardIndexInZone(discard, selectedCard);
          if (actualIdx !== -1) discard.splice(actualIdx, 1);
          updateDeckDisplay(o);

          const board =
            o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
          const existingCard = board[targetLane];
          if (existingCard && hasSkill(existingCard, 'startup')) {
            await handleStartupDispelled(
              o,
              existingCard,
              targetLane,
              selectedCard
            );
          } else if (canEquipCard(selectedCard, board[targetLane])) {
            const targetCard = board[targetLane];
            // ルール：復活は「配置(Place)」扱いのため、applyEquipment の戻り値 equipSkills は
            // 意図的に破棄し、装備由来の召喚時アクティブスキルを発動させない
            applyEquipment(targetCard, selectedCard);
          } else {
            const existingCard = board[targetLane];
            const unionSkill =
              selectedCard.skills &&
              selectedCard.skills.find((s) => s.id === 'union');
            const isUnion =
              unionSkill &&
              existingCard &&
              matchesUnionMaterial(existingCard, unionSkill);

            if (isUnion) {
              const combineId = unionSkill.summonId;
              const masterData = CARD_MASTER.find((c) => c.id === combineId);
              let unionCard = JSON.parse(JSON.stringify(masterData));
              unionCard.uid = `union_${existingCard.uid}_${selectedCard.uid}`;
              unionCard.owner = o;
              unionCard.isPremium = Boolean(
                (existingCard && existingCard.isPremium) ||
                (selectedCard && selectedCard.isPremium)
              );
              // 合体能力を発動させた側（重ねたカード）のシャインのみを引き継ぐ
              unionCard.isShine = Boolean(selectedCard && selectedCard.isShine);
              unionCard.baseId = unionCard.id;
              unionCard.basePower = unionCard.power;
              unionCard.currentPower = unionCard.power;
              unionCard.unionMaterials = [existingCard, selectedCard];
              unionCard.skillTriggered = true; // 配置（復活）からの合体のため召喚時効果は不発
              unionCard.stunTurns = 0;
              unionCard.stunAppliedThisTurn = false;
              board[targetLane] = unionCard;
            } else {
              if (existingCard) {
                if (
                  !(await discardCard(o, board[targetLane], targetLane, false))
                )
                  board[targetLane] = null;
              }
              const newUID = `res_uid_${Math.floor(getSeededRandom() * 1000000000)}`;
              board[targetLane] = {
                ...selectedCard,
                baseId: selectedCard.baseId || selectedCard.id,
                id: `res_${Math.floor(getSeededRandom() * 1000000000)}`,
                uid: newUID,
              };

              // 出現時スキルを持つ場合は即座に保護フラグを立てる
              if (hasActiveSkill(board[targetLane])) {
                board[targetLane].isSkillResolving = true;
              }

              board[targetLane].currentPower = board[targetLane].power;

              board[targetLane].skillTriggered = true; // 召喚効果は発動しない
              board[targetLane].stunTurns = 0;
              board[targetLane].stunAppliedThisTurn = false;
            }
          }

          let voiceCard = board[targetLane];
          if (canEquipCard(selectedCard, board[targetLane])) {
            voiceCard = selectedCard;
          }
          if (voiceCard?.voiceCategory) playCardVoice(voiceCard, 'play');
          playSound(SOUNDS.sePlace);
          renderBoard();
          await sleep(PLACE_ANIMATION_DURATION);
          // 親カードの召喚時能力が継続中であれば保護を維持し、そうでなければ解除
          if (board[targetLane]) {
            if (c?.isSkillResolving) {
              registerSkillResolvingSpawn(c, board[targetLane]);
            } else {
              board[targetLane].isSkillResolving = false;
            }
          }
          await cleanupDestroyedCards(c);
        }
      }
    }
    await sleep(300);
  } else if (skillId === 'puppet') {
    const graveEvents = createGraveKeeperEvents(GameState);
    if (graveEvents.length > 0) {
      await playEvents(graveEvents);
      return;
    }
    // 【傘儀】相手の墓地からカードを展開し、自分の場に配置する（復活の逆版）
    const maxPow = skillValue || 1;
    const oppOwner = o === 'blue' ? 'red' : 'blue';
    const oppDiscard =
      o === 'blue' ? GameState.enemyDiscard : GameState.playerDiscard;
    const isExcludeBoard = Boolean(currentSkill?.excludeBoard);
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const { presentBoardCards, presentBoardIds } = collectPresentBoardTargets(
      myBoard,
      isExcludeBoard
    );

    const validCards = oppDiscard.filter((card) =>
      matchesPuppetTarget(card, currentSkill, {
        presentBoardIds,
        presentBoardCards,
      })
    );
    let tokenLanes = null;

    if (validCards.length > 0) {
      let selectedCard = null;

      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        // 事前計画キューに残骸があれば消費（クリーンアップ）する
        consumeAIAction('puppet');

        if (checkIsEasyAI()) {
          // Easy AI: 最強カードをフォールバック選択
          const sortedPuppet = [...validCards].sort(
            (a, b) => (b.power || 0) - (a.power || 0)
          );
          selectedCard = sortedPuppet[0] || null;
        } else {
          // Normal以上: 常に最新盤面・相手墓地状況に基づき、直前シミュレーションで最善のカードと配置レーンを決定
          const bestChoice = evaluateBestResurrectChoice(validCards, o, true);
          if (bestChoice && bestChoice.selectedCard) {
            selectedCard = bestChoice.selectedCard;
            if (
              bestChoice.laneIdx !== null &&
              bestChoice.laneIdx !== undefined
            ) {
              tokenLanes = [bestChoice.laneIdx];
            }
          } else {
            tokenLanes = [];
          }
        }
        // AIの思考時間を演出
        await waitAIThinkingDelay();
      } else {
        // プレイヤー: 復活と同じ選択モーダルを使用
        selectedCard = await waitPlayerDiscardSelection(
          validCards,
          maxPow,
          o,
          t('battle:prompts.puppetModalTitle'),
          t('battle:prompts.puppetModalDesc', { power: maxPow })
        );
      }

      if (selectedCard) {
        let successPup = false;
        let targetLane = -1;
        while (!successPup) {
          // 配置先レーンを選択（復活と同様、制約チェックなし）
          const tLanes = await waitPlayerLaneSelection(
            1,
            o,
            selectedCard,
            false,
            tokenLanes,
            false,
            true
          );
          if (!tLanes || tLanes.length === 0) return; // レーン選択キャンセル時はスキル終了
          targetLane = tLanes[0];

          // 【根本的リファクタリング】既存カードの上書き確認と破棄処理
          const proceed = await confirmOverwrittenLane(
            o,
            selectedCard,
            targetLane
          );
          if (!proceed) {
            await sleep(200);
            continue; // キャンセル時はレーン選択からやり直す
          }
          successPup = true;
        }

        if (targetLane !== -1) {
          // 相手の墓地から取り除く（参照一致優先・uid フォールバック対応）
          const actualIdx = findCardIndexInZone(oppDiscard, selectedCard);
          if (actualIdx !== -1) oppDiscard.splice(actualIdx, 1);
          updateDeckDisplay(oppOwner);

          const board =
            o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
          const existingCard = board[targetLane];

          if (existingCard && hasSkill(existingCard, 'startup')) {
            await handleStartupDispelled(
              o,
              existingCard,
              targetLane,
              selectedCard,
              oppOwner
            );
          } else if (canEquipCard(selectedCard, existingCard)) {
            // 【傀儡＋装備】選択カードが装備スキルを持ち、レーンに既存カードがある場合は装備扱いにする（復活と同じロジック）
            const targetCard = existingCard;
            selectedCard.puppetOriginalOwner = oppOwner; // 元の持ち主を記録
            applyEquipment(targetCard, selectedCard);

            if (selectedCard?.voiceCategory)
              playCardVoice(selectedCard, 'play');
            playSound(SOUNDS.sePlace);
            renderBoard();
            await sleep(PLACE_ANIMATION_DURATION);
            await cleanupDestroyedCards(c);
          } else {
            // 通常配置（装備なし・または既存カードなし）
            const existingCard2 = board[targetLane];
            const unionSkill =
              selectedCard.skills &&
              selectedCard.skills.find((s) => s.id === 'union');
            const isUnion =
              unionSkill &&
              existingCard2 &&
              matchesUnionMaterial(existingCard2, unionSkill);

            if (isUnion) {
              // 【傀儡＋合体】復活と同じロジックで合体処理を行う（召喚時効果は不発）
              const combineId = unionSkill.summonId;
              const masterData = CARD_MASTER.find((cd) => cd.id === combineId);
              let unionCard = JSON.parse(JSON.stringify(masterData));
              unionCard.uid = `union_${existingCard2.uid}_${selectedCard.uid}`;
              unionCard.owner = o;
              unionCard.isPremium = Boolean(
                (existingCard2 && existingCard2.isPremium) ||
                (selectedCard && selectedCard.isPremium)
              );
              // 合体能力を発動させた側（重ねたカード）のシャインのみを引き継ぐ
              unionCard.isShine = Boolean(selectedCard && selectedCard.isShine);
              unionCard.baseId = unionCard.id;
              unionCard.basePower = unionCard.power;
              unionCard.currentPower = unionCard.power;
              unionCard.unionMaterials = [existingCard2, selectedCard];
              unionCard.skillTriggered = true; // 配置（傀儡）からの合体のため召喚時効果は不発
              unionCard.stunTurns = 0;
              unionCard.stunAppliedThisTurn = false;
              board[targetLane] = unionCard;
            } else {
              if (existingCard2) {
                if (
                  !(await discardCard(o, board[targetLane], targetLane, false))
                )
                  board[targetLane] = null;
              }
              const newUID = `puppet_uid_${Math.floor(getSeededRandom() * 1000000000)}`;
              board[targetLane] = {
                ...selectedCard,
                id: `puppet_${Math.floor(getSeededRandom() * 1000000000)}`,
                uid: newUID,
                owner: o,
                // 【傀儡】元の持ち主を記録しておく。破壊・張り替え時に元の墓地へ戻すために使用する
                puppetOriginalOwner: oppOwner,
                skillTriggered: true, // 配置扱いのため召喚時スキルは発動しない
                stunTurns: 0,
                stunAppliedThisTurn: false,
              };

              // 出現時スキルを持つ場合は即座に保護フラグを立てる
              if (hasActiveSkill(board[targetLane])) {
                board[targetLane].isSkillResolving = true;
              }

              board[targetLane].currentPower = board[targetLane].power; // resurrect と同様に代入後に明示設定
            }

            if (board[targetLane]?.voiceCategory)
              playCardVoice(board[targetLane], 'play');
            playSound(SOUNDS.sePlace);
            renderBoard();
            await sleep(PLACE_ANIMATION_DURATION);
            if (board[targetLane]) {
              if (c?.isSkillResolving) {
                registerSkillResolvingSpawn(c, board[targetLane]);
              } else {
                board[targetLane].isSkillResolving = false;
              }
            }
            await cleanupDestroyedCards(c);
          }
        }
      }
    }
    await sleep(300);
  } else if (skillId === 'salvage') {
    const graveEvents = createGraveKeeperEvents(GameState);
    if (graveEvents.length > 0) {
      await playEvents(graveEvents);
      return;
    }
    const discard =
      o === 'blue' ? GameState.playerDiscard : GameState.enemyDiscard;
    const hand = o === 'blue' ? GameState.playerHand : GameState.enemyHand;

    // 墓地に回収可能なカード（トークン以外のカード）が存在しない場合は手札を捨てる処理をスキップ
    const validCardsInDiscard = discard.filter((card) => !card.isToken);
    if (validCardsInDiscard.length === 0) return;

    const maxDiscardCount = Math.min(
      skillValue || 1,
      validCardsInDiscard.length
    );

    let discardIndices = await waitPlayerHandSelection(
      maxDiscardCount,
      o,
      false,
      t('battle:prompts.discardUpTo', { count: maxDiscardCount })
    );
    if (o === 'red' && discardIndices && discardIndices.length > 0) {
      // AIの思考時間を演出
      await waitAIThinkingDelay();
    }
    if (discardIndices && discardIndices.length > 0) {
      // 後ろから削除するためにインデックスを降順ソート
      const sortedIndices = [...discardIndices].sort((a, b) => b - a);
      const droppedCards = sortedIndices.map((idx) => hand.splice(idx, 1)[0]);
      await discardCardsFromHand(o, droppedCards);

      const validCards = discard.filter((card) => !card.isToken);
      if (validCards.length > 0) {
        const actualMaxChoices = Math.min(
          discardIndices.length,
          validCards.length
        );
        const selectedResult = await waitPlayerDiscardSelection(
          validCards,
          999,
          o,
          t('battle:prompts.salvageModalTitle'),
          t('battle:prompts.salvageModalDesc', { count: actualMaxChoices }),
          false,
          actualMaxChoices
        );
        if (o === 'red' && selectedResult) {
          // AIの思考時間を演出
          await waitAIThinkingDelay();
        }

        const cardsToProcess = Array.isArray(selectedResult)
          ? selectedResult
          : selectedResult
            ? [selectedResult]
            : [];

        for (const selectedCard of cardsToProcess) {
          // 共通ヘルパーで参照一致 → uid 一致 → 個体属性一致の順に検索し墓地から確実に削除する
          const actualIdx = findCardIndexInZone(discard, selectedCard);
          if (actualIdx !== -1) discard.splice(actualIdx, 1);

          // カードのステータスを初期状態にリセット
          const masterData = CARD_MASTER.find(
            (m) => m.id === (selectedCard.baseId || selectedCard.id)
          );
          const restoredCard = masterData
            ? JSON.parse(JSON.stringify(masterData))
            : { ...selectedCard };
          restoredCard.baseId = selectedCard.baseId || selectedCard.id; // 画像URLのための保全
          restoredCard.owner = selectedCard.owner || o;
          restoredCard.basePower = restoredCard.power;
          restoredCard.currentPower = restoredCard.power;
          if (selectedCard.isPremium !== undefined) {
            restoredCard.isPremium = selectedCard.isPremium;
          }
          if (selectedCard.isShine !== undefined) {
            restoredCard.isShine = selectedCard.isShine;
          }

          hand.push({
            ...restoredCard,
            uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`,
          });
          playSound(SOUNDS.seDraw);
          updateDeckDisplay(o);
          renderHand();
        }
      }
    }
    await sleep(400);
  } else if (skillId === 'explore') {
    const deck = o === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const hand = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
    let validCards = [...deck];

    const targetIds = Array.isArray(currentSkill?.targetIds)
      ? currentSkill.targetIds
      : currentSkill?.targetId
        ? [currentSkill.targetId]
        : [];
    const targetKeyword = currentSkill?.targetKeyword;

    if (targetIds.length > 0) {
      validCards = validCards.filter((card) => matchesCardIds(card, targetIds));
    } else if (typeof targetKeyword === 'string' && targetKeyword) {
      validCards = validCards.filter((card) =>
        matchesCardKeyword(card, targetKeyword)
      );
    }

    if (validCards.length > 0) {
      const targetKind = getSkillTargetKind(currentSkill);
      const targetLabel = getSkillTargetLabel(currentSkill);
      const keywordDesc =
        targetKind === 'multi'
          ? t('battle:prompts.exploreDescSpecified')
          : targetLabel
            ? t('battle:prompts.exploreDescTarget', { target: targetLabel })
            : t('battle:prompts.exploreDescAny');
      const selectedCard = await waitPlayerDiscardSelection(
        validCards,
        999,
        o,
        t('battle:prompts.exploreModalTitle'),
        keywordDesc,
        true,
        1,
        'explore'
      );
      if (o === 'red' && selectedCard) {
        // AIの思考時間を演出
        await waitAIThinkingDelay();
      }

      if (selectedCard) {
        // デッキから対象カードを取り除く（参照一致 → uid 一致優先で同名別個体の誤削除を防ぐ）
        const idx = findCardIndexInZone(deck, selectedCard);
        if (idx !== -1) deck.splice(idx, 1);

        // カードのステータスを初期状態にリセット
        const masterData = CARD_MASTER.find(
          (m) => m.id === (selectedCard.baseId || selectedCard.id)
        );
        const restoredCard = masterData
          ? JSON.parse(JSON.stringify(masterData))
          : { ...selectedCard };
        restoredCard.baseId = selectedCard.baseId || selectedCard.id;
        restoredCard.owner = selectedCard.owner || o;
        restoredCard.basePower = restoredCard.power;
        restoredCard.currentPower = restoredCard.power;
        if (selectedCard.isPremium !== undefined) {
          restoredCard.isPremium = selectedCard.isPremium;
        }
        if (selectedCard.isShine !== undefined) {
          restoredCard.isShine = selectedCard.isShine;
        }

        hand.push({
          ...restoredCard,
          uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`,
        });
        playSound(SOUNDS.seDraw);
        updateDeckDisplay(o);
        renderHand();

        // その後、手札を1枚捨てる
        if (hand.length > 0) {
          let discardIndices = await waitPlayerHandSelection(
            1,
            o,
            true,
            t('battle:prompts.discardOne')
          );
          if (o === 'red' && discardIndices && discardIndices.length > 0) {
            // AIの思考時間を演出
            await waitAIThinkingDelay();
          }
          if (discardIndices && discardIndices.length > 0) {
            const discardIdx = discardIndices[0];
            const cardToDiscard = hand.splice(discardIdx, 1)[0];
            await discardCard(o, cardToDiscard, undefined, false, true);
            renderHand();
          }
        }

        // デッキをシャッフルする
        shuffleArray(deck);
        updateDeckDisplay(o);
        await sleep(300);
      }
    }
  } else if (skillId === 'assemble') {
    // 【召集（assemble）】召喚時、デッキから条件に合致するカードを1枚選び、自分のレーンに召喚する
    const watchEvents = createWatchEvents(GameState);
    if (watchEvents.length > 0) {
      await playEvents(watchEvents);
      return;
    }
    const deck = o === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const selfId = c ? c.baseId || c.id : null;
    const isExcludeBoard = Boolean(currentSkill?.excludeBoard);
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const { presentBoardCards, presentBoardIds } = collectPresentBoardTargets(
      myBoard,
      isExcludeBoard
    );

    const validCards = deck.filter((card) =>
      matchesAssembleTarget(card, currentSkill, {
        selfId,
        presentBoardIds,
        presentBoardCards,
      })
    );

    if (validCards.length > 0) {
      const targetKind = getSkillTargetKind(currentSkill);
      const targetLabel = getSkillTargetLabel(currentSkill);
      const keywordDesc =
        targetKind === 'self'
          ? t('battle:prompts.assembleDescSelf')
          : targetKind === 'multi' ||
              Boolean(currentSkill?.targetIds?.length || currentSkill?.targetId)
            ? t('battle:prompts.assembleDescSpecified')
            : targetLabel
              ? t('battle:prompts.assembleDescTarget', { target: targetLabel })
              : skillValue !== undefined && skillValue !== null
                ? t('battle:prompts.assembleDescMaxPower', {
                    power: skillValue,
                  })
                : t('battle:prompts.assembleDescAny');

      // AIのアクションキューから assemble を消費（クリーンアップ）し、最新状況から直前シミュレーションで最善カードを決定
      let selectedCard = null;
      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        consumeAIAction('assemble');

        if (checkIsEasyAI()) {
          // Easy AI: 最大パワーのカードを単純選択
          const sorted = [...validCards].sort(
            (a, b) => (b.power || 0) - (a.power || 0)
          );
          selectedCard = sorted[0] || null;
        } else {
          // Normal以上: 常に最新の盤面・デッキ状況に基づき、直前シミュレーションで最善のカードを評価決定
          selectedCard = evaluateAdhocAssembleMove(
            deck,
            currentSkill,
            selfId,
            l,
            o,
            presentBoardIds,
            presentBoardCards
          );
        }
      } else {
        selectedCard = await waitPlayerDiscardSelection(
          validCards,
          999,
          o,
          t('battle:prompts.assembleModalTitle'),
          keywordDesc,
          true,
          1,
          'assemble'
        );
      }

      if (o === 'red' && selectedCard) {
        // AIの思考時間を演出
        await waitAIThinkingDelay();
      }

      if (selectedCard) {
        // デッキから対象カードを取り除く（キャンセル・封印拒否・例外時の復元用にインデックスを保持）
        const removedDeckIdx = findCardIndexInZone(deck, selectedCard);
        if (removedDeckIdx !== -1) deck.splice(removedDeckIdx, 1);

        let shouldRestoreDeckCard = true;
        try {
          // カードのステータスを初期状態にリセット
          const masterData = CARD_MASTER.find(
            (m) => m.id === (selectedCard.baseId || selectedCard.id)
          );
          const restoredCard = masterData
            ? JSON.parse(JSON.stringify(masterData))
            : { ...selectedCard };
          restoredCard.baseId = selectedCard.baseId || selectedCard.id;
          restoredCard.basePower = restoredCard.power;
          restoredCard.currentPower = restoredCard.power;
          if (selectedCard.isPremium !== undefined) {
            restoredCard.isPremium = selectedCard.isPremium;
          }
          if (selectedCard.isShine !== undefined) {
            restoredCard.isShine = selectedCard.isShine;
          }

          // キャンセル可能なレーン選択（ループによるやり直しに対応）
          let successCall = false;
          let targetLane = -1;
          while (!successCall) {
            GameState.placementMessage = t(
              'battle:prompts.summonLaneWithSkill',
              {
                skill: getSkillName('assemble'),
                cardName: getCardName(restoredCard),
              }
            );
            let selectedLanes = null;
            try {
              selectedLanes = await waitPlayerLaneSelection(
                1,
                o,
                restoredCard,
                true, // isLeaderSkill（手札外からの召喚モード）
                null, // 全レーン候補
                true, // checkConstraints（召喚ルール制約チェック有効）
                true, // canCancel（キャンセル可能）
                t('battle:hud.confirmSummon')
              );
            } finally {
              GameState.placementMessage = null;
            }

            if (!checkIsOnlineMode(GameState.gameMode) && o !== 'blue') {
              await waitAIThinkingDelay(600); // 敵AIの場合のみ思考ディレイを挟む
            }

            if (!selectedLanes || selectedLanes.length === 0) {
              return;
            }
            targetLane = selectedLanes[0];

            // 上書き確認
            const proceed = await confirmOverwrittenLane(
              o,
              restoredCard,
              targetLane
            );
            if (!proceed) {
              await sleep(200);
              continue; // キャンセル時はレーン選択からやり直す
            }
            successCall = true;
          }

          if (targetLane !== -1) {
            await executeSummonRestoredCardFromDeck(
              o,
              deck,
              restoredCard,
              targetLane,
              c,
              'assemble',
              null,
              () => {
                shouldRestoreDeckCard = false;
              }
            );
          }
        } finally {
          if (shouldRestoreDeckCard) {
            // レーン選択キャンセル・封印拒否・確定前例外時は、デッキの元の位置へ戻して終了（デッキ順序の改変を防止）
            if (removedDeckIdx !== -1) {
              deck.splice(removedDeckIdx, 0, selectedCard);
            } else {
              deck.push(selectedCard);
            }
            updateDeckDisplay(o);
          }
        }
      }
    } else {
      // 合致するカードがない場合は不発の待機
      await sleep(300);
    }
  } else if (skillId === 'reinforce') {
    const count = skillValue || 1;
    playSkillSound('summon'); // 汎用の音
    if (cEl)
      createDamagePopup(
        cEl,
        resolveSkillPopupLabel('reinforce', '増援'),
        '#facc15'
      );

    const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;

    // AIは強制と同じロジック（最大枚数を破棄）、プレイヤー（オンライン対戦の相手を含む）は任意選択のUIを待機（0〜count枚まで手動選択）
    const forceExact = !checkIsOnlineMode(GameState.gameMode) && o === 'red';
    const selectedHandIndices = await waitPlayerHandSelection(
      count,
      o,
      forceExact
    );
    if (o === 'red' && selectedHandIndices && selectedHandIndices.length > 0) {
      // AIの思考時間を演出
      await waitAIThinkingDelay();
    }
    let discardedCount = 0;

    if (selectedHandIndices && selectedHandIndices.length > 0) {
      // 降順ソートして削除のずれを防ぐ
      selectedHandIndices.sort((a, b) => b - a);
      const droppedCards = selectedHandIndices.map((i) => h.splice(i, 1)[0]);
      discardedCount = droppedCards.length;
      await discardCardsFromHand(o, droppedCards);
    }

    if (discardedCount > 0) {
      const tokenId = `token_${c.baseId || c.id}`;
      let tC = CARD_MASTER.find((m) => m.id === tokenId);
      if (!tC) {
        tC = CARD_MASTER.find((m) => m.id === 'token_reinforce');
        if (!tC)
          tC = {
            id: 'token_reinforce',
            name: '増援',
            power: c.currentPower,
            rarity: c.rarity || 1,
            isToken: true,
            voiceCategory: c.voiceCategory,
            flavor: '呼び声に応え、現れた仲間。',
          };
      }

      for (let i = 0; i < discardedCount; i++) {
        const newToken = {
          id: `rf_${Math.floor(getSeededRandom() * 1000000000)}_${i}`,
          owner: o,
          ...tC,
          isToken: true,
          isPremium:
            c.isPremium !== undefined
              ? c.isPremium
              : o === 'blue' &&
                (GameState.premiumCards || []).includes(c.baseId || c.id),
          isShine:
            c.isShine !== undefined
              ? c.isShine
              : o === 'blue' &&
                (GameState.shineCards || []).includes(c.baseId || c.id),
          name: '増援',
          power: c.currentPower !== undefined ? c.currentPower : c.power || 0,
          currentPower:
            c.currentPower !== undefined ? c.currentPower : c.power || 0,
          basePower: c.basePower !== undefined ? c.basePower : c.power || 0,
          imgUrl: getCardImgUrl(c),
          filter: c.filter,
          rarity: c.rarity || 1,
          voiceCategory: c.voiceCategory,
          uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`,
        };
        h.push(newToken);
      }
      updateDeckDisplay(o);
      if (o === 'blue') renderHand();
    }
    await sleep(300);
  } else if (skillId === 'convert') {
    const val = skillValue || 1;
    const discardIndices = await waitPlayerHandSelection(val, o, true);
    if (o === 'red' && discardIndices && discardIndices.length > 0) {
      // AIの思考時間を演出
      await waitAIThinkingDelay();
    }
    if (discardIndices && discardIndices.length > 0) {
      const h = o === 'blue' ? GameState.playerHand : GameState.enemyHand;
      discardIndices.sort((a, b) => b - a);
      const droppedCards = discardIndices.map((idx) => h.splice(idx, 1)[0]);

      const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
        name: '虚空',
        power: 0,
      };
      for (let i = 0; i < discardIndices.length; i++) {
        const newToken = {
          id: `void_${Math.floor(getSeededRandom() * 1000000000)}_${i}`,
          owner: o,
          ...voidTpl,
          isToken: true,
          isShine: resolveParentCardShine(c, o),
          power: voidTpl.power ?? 0,
          basePower: voidTpl.power ?? 0,
          currentPower: voidTpl.power ?? 0,
          imgUrl: o === 'blue' ? getCardImgUrl(voidTpl) : '',
          rarity: 1,
          uid: `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`,
        };
        h.push(newToken);
      }
      updateDeckDisplay(o);
      if (o === 'blue') renderHand();

      // 捨てられたカード群の破棄・狂気召喚を一括解決
      await discardCardsFromHand(o, droppedCards);
    }
    await sleep(300);
  } else if (skillId === 'call') {
    // 【号令（call）】監視が存在する場合はデッキからの召喚を封鎖して不発とする
    const watchEvents = createWatchEvents(GameState);
    if (watchEvents.length > 0) {
      await playEvents(watchEvents);
      return;
    }
    const d = o === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
    const hasTopCard = d.length > 0;
    const topCard = hasTopCard ? d[d.length - 1] : null;

    const targetLabel = getSkillTargetLabel(currentSkill);
    const targetIds = Array.isArray(currentSkill?.targetIds)
      ? currentSkill.targetIds
      : currentSkill?.targetId
        ? [currentSkill.targetId]
        : [];
    const targetKeyword = currentSkill?.targetKeyword;

    let isSuccess = false;
    if (hasTopCard) {
      if (targetIds.length > 0) {
        // カード指定号令: 対象カードIDと一致するか判定
        isSuccess = matchesCardIds(topCard, targetIds);
      } else if (typeof targetKeyword === 'string' && targetKeyword) {
        // キーワード号令: カード名に対象キーワードが含まれているか判定
        isSuccess = matchesCardKeyword(topCard, targetKeyword);
      } else if (skillValue !== undefined && skillValue !== null) {
        // 通常号令（パワー制限あり）: パワーが指定値以下か判定
        isSuccess = (topCard.power || 0) <= skillValue;
      } else {
        // 条件なし号令: デッキトップのカードを無条件で召喚可能
        isSuccess = true;
      }
    }

    // 1. まず「号令」ポップアップを出す（成功時は黄色、不発時は灰色）
    if (cEl) {
      const popupColor = isSuccess ? '#facc15' : '#94a3b8';
      const callBase = resolveSkillPopupLabel('call', '号令');
      const popupLabel = targetLabel
        ? t('battle:popups.callWithTarget', {
            skill: callBase,
            target: targetLabel,
          })
        : callBase;
      createDamagePopup(cEl, popupLabel, popupColor);
    }

    // 2. 号令スキルのVFXを再生
    if (typeof window.triggerVfx === 'function') {
      await window.triggerVfx('anm_skill_call', o, l);
    } else {
      playSound(SOUNDS.seSkill);
      await sleep(150);
    }

    // 3. アニメーション完了後に、結果のカード名ポップアップを表示
    if (hasTopCard) {
      if (cEl) {
        const nameColor = isSuccess ? '#fbbf24' : '#94a3b8';
        createDamagePopup(cEl, getCardName(topCard), nameColor);
      }

      if (isSuccess) {
        // デッキトップを取り出す
        d.pop();
        updateDeckDisplay(o);

        // キャンセル可能なレーン選択（ループによるやり直しに対応）
        let successCall = false;
        let targetLane = -1;
        if (
          o === 'red' &&
          GameState.gameMode !== 'online' &&
          GameState.gameMode !== 'pvp'
        ) {
          // 号令はデッキからめくれたカードに対して最新盤面でのリアルタイムシミュレーション（evaluateBestLanesForToken）を行うため、
          // 直前のスキルやアクションの残骸キューによってシミュレーションが誤バイパスされないようクリーンアップする
          if (GameState.aiDecision && GameState.aiDecision.cardTokenLanes) {
            delete GameState.aiDecision.cardTokenLanes;
          }
        }
        while (!successCall) {
          GameState.placementMessage = t('battle:prompts.summonLaneWithSkill', {
            skill: getSkillName('call'),
            cardName: getCardName(topCard),
          });
          const selectedLanes = await waitPlayerLaneSelection(
            1,
            o,
            topCard,
            true,
            null,
            true,
            true,
            t('battle:hud.confirmSummon')
          );
          GameState.placementMessage = null;

          if (GameState.gameMode !== 'online' && o !== 'blue') await sleep(600); // 敵AIの場合のみ間を空ける

          if (!selectedLanes || selectedLanes.length === 0) {
            // レーン選択キャンセル（召喚終了）時は、デッキトップに戻してスキル終了
            d.push(topCard);
            updateDeckDisplay(o);
            return;
          }
          targetLane = selectedLanes[0];

          // 根本的リファクタリング：上書き確認
          const proceed = await confirmOverwrittenLane(o, topCard, targetLane);
          if (!proceed) {
            await sleep(200);
            continue; // キャンセル時はレーン選択からやり直す
          }
          successCall = true;
        }

        if (targetLane !== -1) {
          const board =
            o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;

          // 演出：号令による召喚の場合もアニメーションを再生
          await playSummonAnimation(topCard, o);

          const existingCard = board[targetLane];
          if (existingCard && hasSkill(existingCard, 'startup')) {
            await handleStartupDispelled(o, existingCard, targetLane, topCard);
            // 召喚行為の一環として相手の誘発スキルチェック
            await checkAndTriggerCounter(o, topCard, targetLane);
          } else if (canEquipCard(topCard, board[targetLane])) {
            const targetCard = board[targetLane];
            const prevResolving = Boolean(targetCard.isSkillResolving);
            targetCard.isSkillResolving = true;
            const { equipSkills, mergedSkillRefs } = applyEquipment(
              targetCard,
              topCard
            );

            try {
              let callEvents = [];
              callEvents.push({
                type: 'summon_card',
                side: o,
                lane: targetLane,
                card: targetCard,
                source: 'equip',
                keepSkillResolving: true,
              });
              await playEvents(callEvents);

              // 召喚行為の一環として相手の誘発スキルチェック（アクティブスキル解決前）
              await checkAndTriggerCounter(o, targetCard, targetLane);

              // 装備されたカードが持っていたアクティブスキルを即時発動させる
              // ※ 忘却（silence）や沈黙（oblivion）等で対象カードの能力が消去された場合、または誘発で盤面からカードが除去された場合は不発
              if (board[targetLane] === targetCard) {
                for (let i = 0; i < equipSkills.length; i++) {
                  const sk = equipSkills[i];
                  const canTriggerEquipSkill = board.includes(targetCard)
                    ? hasSkill(targetCard, sk.id)
                    : Boolean(targetCard.isSkillResolving);
                  if (ACTIVE_SKILLS.includes(sk.id) && canTriggerEquipSkill) {
                    const remainingEquipSkills = equipSkills
                      .slice(i + 1)
                      .filter((s) => ACTIVE_SKILLS.includes(s.id));
                    await sleep(50);
                    // 【バグ修正】選択スキルに装備元の選択肢情報を渡すため、enhancedSk オブジェクトを構築して渡す
                    const enhancedSk = {
                      ...sk,
                      _sourceChoices: sk._sourceChoices || topCard.choices,
                      _sourceChoices2: sk._sourceChoices2 || topCard.choices2,
                      _sourceSupremacySkills:
                        sk._sourceSupremacySkills || topCard.supremacySkills,
                    };
                    await resolveActiveSkillEffect(
                      o,
                      targetLane,
                      targetCard,
                      sk.id,
                      sk.value,
                      enhancedSk,
                      remainingEquipSkills
                    );
                    const targetSk = mergedSkillRefs?.[i];
                    if (targetSk && typeof targetSk === 'object') {
                      targetSk.triggered = true;
                    }
                    if (GameState.isBattleEnded) break;
                  }
                }
              }
            } finally {
              if (!prevResolving) {
                targetCard.isSkillResolving = false;
                releaseSkillResolvingSpawns(targetCard);
              }
            }
            await cleanupDestroyedCards(c);
          } else {
            topCard.uid = `${o}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`;
            topCard.owner = o;

            // 根本的リファクタリング：配置の瞬間（代入の直前）に既存のカードを安全に墓地へ送る
            if (board[targetLane]) {
              if (
                !(await discardCard(o, board[targetLane], targetLane, false))
              ) {
                board[targetLane] = null;
              }
            }
            board[targetLane] = topCard;

            // 登場演出および相手の「誘発」解決中も自身の召喚処理完了まで保護フラグを立てる
            topCard.isSkillResolving = true;

            let callEvents = [];

            callEvents.push({
              type: 'summon_card',
              side: o,
              lane: targetLane,
              card: topCard,
              source: 'call',
              keepSkillResolving: true,
            });
            await playEvents(callEvents);

            // 相手の誘発スキルチェック
            await checkAndTriggerCounter(o, topCard, targetLane);

            if (hasActiveSkill(topCard)) {
              await resolveOnPlaySkill(o, targetLane, topCard);
            } else {
              topCard.isSkillResolving = false;
              releaseSkillResolvingSpawns(topCard);
              topCard.skillTriggered = true;
            }
            await cleanupDestroyedCards(c);
          }
        } else {
          // キャンセルされたのでデッキトップに戻す
          d.push(topCard);
          updateDeckDisplay(o);
        }
      } else {
        // 条件を満たさないため失敗時の待機
        await sleep(500);
      }
    } else {
      // デッキが空の場合の待機
      await sleep(500);
    }
  } else if (skillId === 'dominate') {
    // 【支配】召喚時、相手の場のパワーval以下のカード1枚を選び、自分のレーンに移動する。
    const maxPower = skillValue || 0;
    const oppOwner = o === 'blue' ? 'red' : 'blue';
    const oppBoard =
      o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;

    // 自分側の正面レーン封印状態を取得
    const mySealedLanes =
      o === 'blue'
        ? GameState.playerSealedLanes || [0, 0, 0]
        : GameState.enemySealedLanes || [0, 0, 0];

    // 敵の場でパワーがmaxPower以下であり、かつ自分側の同じレーンが封印されていないカードがあるか
    const validOppLanes = [];
    for (let j = 0; j < 3; j++) {
      if (
        oppBoard[j] &&
        (oppBoard[j].currentPower ?? oppBoard[j].power ?? 0) <= maxPower &&
        (mySealedLanes[j] || 0) === 0 // 自分側の同じレーンが封印されていないこと！
      ) {
        validOppLanes.push(j);
      }
    }

    if (validOppLanes.length > 0) {
      let selectedOppLane = -1;

      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        const pLanes = await waitPlayerEnemyLaneSelection(
          1,
          o,
          true,
          null,
          false,
          maxPower, // 支配できるパワー上限をフィルターとして適用
          validOppLanes // 【追加】選択可能なレーンを制限するための配列
        );
        if (pLanes && pLanes.length > 0) {
          selectedOppLane = pLanes[0];
        }
        // AIの思考時間を演出
        await waitAIThinkingDelay();
      } else {
        // プレイヤーの場合
        const pLanes = await waitPlayerEnemyLaneSelection(
          1,
          o,
          true, // canCancel = true
          t('battle:prompts.selectEnemyCardOne'),
          false,
          maxPower, // 支配できるパワー上限をフィルターとして適用
          validOppLanes // 【追加】選択可能なレーンを制限するための配列
        );

        if (pLanes && pLanes.length > 0) {
          selectedOppLane = pLanes[0];
        }
      }

      if (selectedOppLane !== -1 && oppBoard[selectedOppLane]) {
        const selectedCard = oppBoard[selectedOppLane];
        const targetLane = selectedOppLane; // 選択したカードの正面（対面する同じレーン番号）！

        // 【最終安全ガード】移動先（自分側の正面レーン）が封印されている場合は支配不可（不発）にする
        if ((mySealedLanes[targetLane] || 0) > 0) {
          if (cEl)
            createDamagePopup(
              cEl,
              t('battle:popups.sealedCannotDominate'),
              '#ef4444'
            );
          await sleep(300);
          return;
        }

        // 移動先（正面レーン）に既存カードがある場合の確認モーダル表示
        const existingCard = board[targetLane];
        if (existingCard) {
          const proceed = await confirmOverwrittenLane(
            o,
            selectedCard,
            targetLane
          );
          if (!proceed) {
            // キャンセルされた場合は支配処理を中止
            return;
          }
        }

        // 支配する対象カードの中央にVFXを再生
        if (window.triggerVfx) {
          await window.triggerVfx('anm_skill_dominate', o, selectedOppLane);
        } else {
          playSound(SOUNDS.seSkillDominate);
        }

        // 相手のレーンから取り除く
        oppBoard[selectedOppLane] = null;
        updateDeckDisplay(oppOwner);

        // 移動するカードおよびその装備に「元の持ち主」を設定
        selectedCard.puppetOriginalOwner =
          selectedCard.puppetOriginalOwner || selectedCard.owner || oppOwner;
        if (
          selectedCard.equippedCards &&
          selectedCard.equippedCards.length > 0
        ) {
          selectedCard.equippedCards.forEach((eqCard) => {
            eqCard.puppetOriginalOwner =
              eqCard.puppetOriginalOwner || eqCard.owner || oppOwner;
          });
        }

        // --- 移動先レーンでの配置・重ね処理 ---

        // 1. 起動（startup）の判定 (合体や装備に優先して処理される)
        if (existingCard && hasSkill(existingCard, 'startup')) {
          await handleStartupDispelled(
            o,
            existingCard,
            targetLane,
            selectedCard,
            selectedCard.puppetOriginalOwner || oppOwner
          );

          playSound(SOUNDS.sePlace);
          playCardVoice(selectedCard, 'play');
          renderBoard();
          await sleep(PLACE_ANIMATION_DURATION);
          await cleanupDestroyedCards(c);
          return;
        }

        // 2. 合体（union）の判定
        const unionSkill =
          selectedCard.skills &&
          selectedCard.skills.find((s) => s.id === 'union');
        if (
          existingCard &&
          unionSkill &&
          matchesUnionMaterial(existingCard, unionSkill)
        ) {
          const combineId = unionSkill.summonId;
          const masterData = CARD_MASTER.find((mc) => mc.id === combineId);
          if (masterData) {
            const targetEl = document.querySelector(
              `#${o === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
            );
            if (targetEl) {
              createDamagePopup(
                targetEl,
                t('battle:popups.unionExclaim'),
                '#a855f7'
              );
            }
            playSound(SOUNDS.seSummon);

            const unionCard = createUnionCard(
              o,
              existingCard,
              selectedCard,
              masterData
            );
            // ルール：支配は「配置(Place)」扱いのため、合体後の召喚時スキルは発動させない
            unionCard.skillTriggered = true;
            board[targetLane] = unionCard;

            playSound(SOUNDS.sePlace);
            playCardVoice(unionCard, 'play');
            renderBoard();

            await cleanupDestroyedCards(c);

            await sleep(100);
            renderBoard();
            return;
          }
        }

        // 3. 装備（canEquipCard）の判定
        if (existingCard && canEquipCard(selectedCard, existingCard)) {
          // ルール：支配は「配置(Place)」扱いのため、applyEquipment の戻り値 equipSkills は
          // 意図的に破棄し、装備由来の召喚時アクティブスキルを発動させない
          applyEquipment(existingCard, selectedCard);

          if (selectedCard?.voiceCategory) {
            playCardVoice(selectedCard, 'play');
          }
          playSound(SOUNDS.sePlace);
          renderBoard();

          await sleep(PLACE_ANIMATION_DURATION);
          await cleanupDestroyedCards(c);
          return;
        }

        // 4. 通常の上書き配置（または空きレーンへの通常配置）
        if (existingCard) {
          if (!(await discardCard(o, existingCard, targetLane, false))) {
            board[targetLane] = null;
          }
        }

        board[targetLane] = {
          ...selectedCard,
          owner: o,
          skillTriggered: true, // 配置扱いのため召喚時効果は不発
          stunTurns: selectedCard.stunTurns || 0,
          stunAppliedThisTurn: selectedCard.stunAppliedThisTurn || false,
        };

        if (hasActiveSkill(board[targetLane])) {
          board[targetLane].isSkillResolving = true;
        }

        if (board[targetLane]?.voiceCategory) {
          playCardVoice(board[targetLane], 'play');
        }
        playSound(SOUNDS.sePlace);
        renderBoard();
        await sleep(PLACE_ANIMATION_DURATION);
        if (board[targetLane]) {
          if (c?.isSkillResolving) {
            registerSkillResolvingSpawn(c, board[targetLane]);
          } else {
            board[targetLane].isSkillResolving = false;
          }
        }
        await cleanupDestroyedCards(c);
      }
    }
    await sleep(300);
  } else if (skillId === 'cull') {
    // 【選別】召喚時、相手は自分の場のカードを指定枚数選び墓地に送る
    const oppOwner = o === 'blue' ? 'red' : 'blue';
    const oppBoard =
      o === 'blue' ? GameState.enemyBoard : GameState.playerBoard;

    const occupiedLanes = oppBoard
      .map((bc, i) => (bc !== null ? i : -1))
      .filter((i) => i !== -1);

    const hasOppCard = occupiedLanes.length > 0;

    if (hasOppCard) {
      const valCount =
        skillValue === undefined || skillValue === 0 ? 1 : skillValue;
      const selectCount = Math.min(valCount, occupiedLanes.length);
      let selectedLanes = [];

      if (
        oppOwner === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        if (checkIsEasyAI()) {
          // Easy AI: 最もパワーの低いカードを単純選択
          const sortedLanes = [...occupiedLanes].sort((a, b) => {
            const aUndestroyable = !canCardBeDestroyed(
              GameState,
              oppBoard[a],
              oppOwner
            );
            const bUndestroyable = !canCardBeDestroyed(
              GameState,
              oppBoard[b],
              oppOwner
            );
            if (aUndestroyable && !bUndestroyable) return -1;
            if (!aUndestroyable && bUndestroyable) return 1;

            const diff =
              (oppBoard[a].currentPower || 0) - (oppBoard[b].currentPower || 0);
            if (diff !== 0) return diff;
            return a - b;
          });
          selectedLanes = sortedLanes.slice(0, selectCount);
        } else {
          // Normal以上: 常に最新の盤面状況・次ターンの戦闘展開に基づき直前シミュレーションで破壊対象レーンを評価決定
          selectedLanes = evaluateAdhocCullChoice(
            oppBoard,
            selectCount,
            oppOwner
          );
        }
        // AIの思考時間を演出
        await waitAIThinkingDelay();
        // React DOMコミットを確実にするため、再描画してから少し待つ
        renderBoard();
        await sleep(100);
      } else {
        // 相手がプレイヤーの場合：自分の場のカードを選択させる
        selectedLanes = await waitPlayerAlliedLaneSelection(
          selectCount,
          oppOwner
        );
      }

      if (selectedLanes && selectedLanes.length > 0) {
        // 選択された複数のカードを順次破壊する
        for (const targetLane of selectedLanes) {
          const targetCard = oppBoard[targetLane];
          if (targetCard) {
            // 「無効」または「戦乙女の加護」を持つカードは破壊できない
            if (!canCardBeDestroyed(GameState, targetCard, oppOwner)) {
              const tgtEl = document.querySelector(
                `#${oppOwner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
              );
              const isGuard = isValkyriaGuardActive(GameState, oppOwner);
              if (tgtEl)
                createDamagePopup(
                  tgtEl,
                  isGuard
                    ? resolveSkillPopupLabel('valkyria_guard', '加護')
                    : t('battle:popups.immune'),
                  isGuard ? VALKYRIA_GUARD_POPUP_COLOR : '#94a3b8'
                );
              playSound(SOUNDS.seSkill);
              await sleep(300);
            } else {
              // VFX演出（SEも triggerVfx 内で自動再生されます）
              if (typeof window.triggerVfx === 'function') {
                await window.triggerVfx('anm_skill_cull', o, targetLane);
              } else {
                playSound(SOUNDS.seDestroy);
              }
              const tgtEl = document.querySelector(
                `#${oppOwner === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
              );
              if (tgtEl) {
                tgtEl.classList.remove('anim-shake');
                void tgtEl.offsetWidth; // リフローを発生させてアニメーションを再トリガー
                tgtEl.classList.add('anim-shake');
                createDamagePopup(tgtEl, t('battle:popups.destroy'), '#991b1b');
              }
              if (targetCard.voiceCategory) {
                playCardVoice(targetCard, 'death');
              }
              await sleep(300);
              // discardCardで墓地送り（分裂・誘爆・装備・合体素材・石化・傀儡の完全処理）
              if (!(await discardCard(oppOwner, targetCard, targetLane, true)))
                oppBoard[targetLane] = null;
              // 破壊された陣営の生存カードに対する「報復」スキルの誘発
              triggerRetaliateSkill(oppOwner);
              renderBoard();
            }
          }
        }
      }
    }
  } else if (skillId === 'execute') {
    // 【処刑】召喚時、自分のカードを指定枚数選択して破壊する
    const myBoard = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    const occupiedLanes = myBoard
      .map((bc, i) => (bc !== null ? i : -1))
      .filter((i) => i !== -1);

    if (occupiedLanes.length > 0) {
      const valCount =
        skillValue === undefined || skillValue === null || skillValue === 0
          ? 1
          : skillValue;
      const selectCount = Math.min(valCount, occupiedLanes.length);
      let selectedLanes = [];

      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        // 事前計画キューに残骸があれば消費（クリーンアップ）する
        consumeAIAction('execute');

        if (checkIsEasyAI()) {
          // Easy AI: 最もパワーの低いカードを単純選択（破壊不能カードを優先）
          const sortedLanes = [...occupiedLanes].sort((a, b) => {
            const aUndestroyable = !canCardBeDestroyed(
              GameState,
              myBoard[a],
              o
            );
            const bUndestroyable = !canCardBeDestroyed(
              GameState,
              myBoard[b],
              o
            );
            if (aUndestroyable && !bUndestroyable) return -1;
            if (!aUndestroyable && bUndestroyable) return 1;

            const diff =
              (myBoard[a].currentPower || 0) - (myBoard[b].currentPower || 0);
            if (diff !== 0) return diff;
            return a - b;
          });
          selectedLanes = sortedLanes.slice(0, selectCount);
        } else {
          // Normal以上: 常に最新の盤面状況に基づき直前シミュレーションで破壊対象レーン配列を評価決定
          selectedLanes = evaluateAdhocExecuteChoice(myBoard, selectCount, o);
        }
        await waitAIThinkingDelay();
        // React DOMコミットを確実にするため、再描画してから少し待つ
        renderBoard();
        await sleep(100);
      } else {
        // プレイヤー（またはオンライン相手）の場合：自分の場のカードを指定枚数まとめて選択させる
        selectedLanes = await waitPlayerAlliedLaneSelection(selectCount, o);
      }

      if (selectedLanes && selectedLanes.length > 0) {
        const uniqueSelectedLanes = [...new Set(selectedLanes)].slice(
          0,
          selectCount
        );
        // 先行対象の誘爆・分裂等で他レーンのカードが消滅または別トークンに置換された場合の誤破壊を防ぐため、選択時点の参照を保持
        const selectedTargets = uniqueSelectedLanes.map((lane) => ({
          lane,
          card: myBoard[lane],
        }));

        // 選択された複数のカードを順次破壊する
        for (const {
          lane: targetLane,
          card: expectedCard,
        } of selectedTargets) {
          const targetCard = myBoard[targetLane];
          if (targetCard && targetCard === expectedCard) {
            // 「無効」または「戦乙女の加護」を持つカードは破壊できない
            if (!canCardBeDestroyed(GameState, targetCard, o)) {
              const tgtEl = document.querySelector(
                `#${o === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
              );
              const isGuard = isValkyriaGuardActive(GameState, o);
              if (tgtEl)
                createDamagePopup(
                  tgtEl,
                  isGuard
                    ? resolveSkillPopupLabel('valkyria_guard', '加護')
                    : t('battle:popups.immune'),
                  isGuard ? VALKYRIA_GUARD_POPUP_COLOR : '#94a3b8'
                );
              playSound(SOUNDS.seSkill);
              await sleep(300);
            } else {
              // VFX演出（SEも triggerVfx 内で自動再生されます）
              if (typeof window.triggerVfx === 'function') {
                await window.triggerVfx('anm_skill_execute', o, targetLane);
              } else {
                playSound(SOUNDS.seSkillExecute);
              }
              const tgtEl = document.querySelector(
                `#${o === 'blue' ? 'player' : 'enemy'}-lanes .cell[data-lane="${targetLane}"] .card`
              );
              if (tgtEl) {
                tgtEl.classList.remove('anim-shake');
                void tgtEl.offsetWidth; // リフローを発生させてアニメーションを再トリガー
                tgtEl.classList.add('anim-shake');
                createDamagePopup(tgtEl, t('battle:popups.destroy'), '#991b1b');
              }
              if (targetCard.voiceCategory) {
                playCardVoice(targetCard, 'death');
              }
              await sleep(300);
              // discardCardで墓地送り（分裂・誘爆・装備・合体素材・石化・傀儡の完全処理）
              if (!(await discardCard(o, targetCard, targetLane, true)))
                myBoard[targetLane] = null;
              // 破壊された陣営の生存カードに対する「報復」スキルの誘発
              triggerRetaliateSkill(o);
              renderBoard();
            }
          }
        }
      }
    }
  } else if (skillId === 'grant') {
    // 【「付与（grant）」スキル処理】
    // 召喚時、味方カード1体（自身含む・能力の有無問わず）を選択し、targetSkill で指定された能力を付与する（重複付与なし）。
    const isBlue = o === 'blue';
    const myBoard = isBlue ? GameState.playerBoard : GameState.enemyBoard;
    const targetSkill = currentSkill?.targetSkill || null;
    const grantPopupLabel = targetSkill
      ? resolveSkillPopupLabel(targetSkill, SKILLS[targetSkill]?.name || '')
      : '';

    // 自陣の配置済みレーンを収集（自身含む）
    const occupiedLanes = myBoard
      .map((bc, i) => (bc !== null ? i : -1))
      .filter((i) => i !== -1);

    if (!targetSkill || occupiedLanes.length === 0) {
      // 対象となる味方カードが存在しないため不発
      if (cEl) createDamagePopup(cEl, t('battle:popups.noTarget'), '#94a3b8');
      await sleep(300);
    } else {
      let selectedLanes = [];
      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        if (checkIsEasyAI()) {
          // Easy AI: 味方（自身含む）で対象スキル未所持を優先し、最もパワーの高いカードを選択
          const sortedLanes = [...occupiedLanes].sort((a, b) => {
            const hasA = hasSkill(myBoard[a], targetSkill);
            const hasB = hasSkill(myBoard[b], targetSkill);
            if (hasA !== hasB) return hasA ? 1 : -1;
            const diff =
              (myBoard[b].currentPower || 0) - (myBoard[a].currentPower || 0);
            if (diff !== 0) return diff;
            return a - b;
          });
          selectedLanes = [sortedLanes[0]];
        } else {
          // Normal以上: 常に最新盤面に基づいた直前シミュレーションで最善対象を選択
          const bestLane = evaluateAdhocGrantSkillChoice(
            myBoard,
            targetSkill,
            o
          );
          selectedLanes = [bestLane !== null ? bestLane : occupiedLanes[0]];
        }
        await waitAIThinkingDelay();
      } else {
        // プレイヤーの場合：味方カード1枚を選択させる（自身[l]も対象に含めるため除外リストは空）
        selectedLanes = await waitPlayerAlliedLaneSelection(1, o, false, []);
      }

      if (selectedLanes && selectedLanes.length > 0) {
        const targetLane = selectedLanes[0];
        const targetCard = myBoard[targetLane];
        if (targetCard) {
          // 重複付与を防ぎつつ対象スキルを付与（既に所持している場合も選択自体は有効）
          grantCardSkill(targetCard, targetSkill);

          playSound(SOUNDS.seSkill);
          const sidePrefix = isBlue ? 'player' : 'enemy';
          const tEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${targetLane}"] .card`
          );
          if (tEl) {
            createDamagePopup(tEl, grantPopupLabel, '#c084fc');
          }

          renderBoard();
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(targetLane, sidePrefix);
          } else if (window.updateBattleUIHook) {
            window.updateBattleUIHook();
          }
          await sleep(200);
        }
      }
    }
  } else if (skillId === 'buff') {
    // 【「強化」スキル処理】
    // 召喚時、自身のパワーを+xする（自身が既に盤面から離れている場合は不発）
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] !== c) return;
    const isReversed = isReverseActive(GameState);
    let bVal = skillValue || 1;
    if (isReversed) {
      bVal = -bVal;
      ['player', 'enemy'].forEach((sideKey) => {
        const b =
          sideKey === 'player' ? GameState.playerBoard : GameState.enemyBoard;
        b.forEach((card, laneIdx) => {
          if (card && hasSkill(card, 'reverse')) {
            const revEl = document.querySelector(
              `#${sideKey}-lanes .cell[data-lane="${laneIdx}"] .card`
            );
            if (revEl)
              createDamagePopup(
                revEl,
                resolveSkillPopupLabel('reverse', '反転'),
                '#a8a29e'
              );
          }
        });
      });
    }
    c.currentPower = (c.currentPower || 0) + bVal;

    playSound(bVal > 0 ? SOUNDS.seSkill : SOUNDS.seDamage);
    if (cEl) {
      const prefix = bVal > 0 ? '+' : '';
      const color = bVal > 0 ? '#4ade80' : '#ef4444';
      createDamagePopup(cEl, `${prefix}${bVal}`, color);
    }

    renderBoard();
    if (window.updateCardVisualsReact) {
      window.updateCardVisualsReact(l, o === 'blue' ? 'player' : 'enemy');
    } else if (window.updateBattleUIHook) {
      window.updateBattleUIHook();
    }
    await sleep(200);
  } else if (skillId === 'inspire') {
    // 【「鼓舞」スキル処理】
    // 召喚時、自分の場の他カードから1体を選択してパワーを+valする
    const isReversed = isReverseActive(GameState);
    let bVal = skillValue || 1;
    if (isReversed) {
      bVal = -bVal;
      ['player', 'enemy'].forEach((sideKey) => {
        const b =
          sideKey === 'player' ? GameState.playerBoard : GameState.enemyBoard;
        b.forEach((card, laneIdx) => {
          if (card && hasSkill(card, 'reverse')) {
            const revEl = document.querySelector(
              `#${sideKey}-lanes .cell[data-lane="${laneIdx}"] .card`
            );
            if (revEl)
              createDamagePopup(
                revEl,
                resolveSkillPopupLabel('reverse', '反転'),
                '#a8a29e'
              );
          }
        });
      });
    }
    const isBlue = o === 'blue';
    const myBoard = isBlue ? GameState.playerBoard : GameState.enemyBoard;

    // 自身以外の配置済みレーンが存在するかチェック
    const otherOccupiedLanes = myBoard
      .map((bc, i) => (bc !== null && i !== l ? i : -1))
      .filter((i) => i !== -1);

    if (otherOccupiedLanes.length > 0 && bVal !== 0) {
      let selectedLanes = [];
      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        if (checkIsEasyAI()) {
          // Easy AI: 最もパワーの高い他カードを自動選択
          const sortedLanes = [...otherOccupiedLanes].sort((a, b) => {
            const diff =
              (myBoard[b].currentPower || 0) - (myBoard[a].currentPower || 0);
            if (diff !== 0) return diff;
            return a - b;
          });
          selectedLanes = [sortedLanes[0]];
        } else {
          // Normal以上: 常に最新盤面に基づいた直前シミュレーションで最善対象を選択
          const bestLane = evaluateAdhocInspireChoice(myBoard, l, bVal, o);
          selectedLanes = [
            bestLane !== null ? bestLane : otherOccupiedLanes[0],
          ];
        }
        await waitAIThinkingDelay();
      } else {
        // プレイヤーの場合：自身を除外した自陣レーンから1体を選択させる
        selectedLanes = await waitPlayerAlliedLaneSelection(1, o, false, [l]);
      }

      if (selectedLanes && selectedLanes.length > 0) {
        const targetLane = selectedLanes[0];
        const targetCard = myBoard[targetLane];
        if (targetCard) {
          targetCard.currentPower = (targetCard.currentPower || 0) + bVal;

          playSound(bVal > 0 ? SOUNDS.seSkill : SOUNDS.seDamage);
          const sidePrefix = isBlue ? 'player' : 'enemy';
          const tEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${targetLane}"] .card`
          );
          if (tEl) {
            const prefix = bVal > 0 ? '+' : '';
            const color = bVal > 0 ? '#4ade80' : '#ef4444';
            createDamagePopup(tEl, `${prefix}${bVal}`, color);
          }

          renderBoard();
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(targetLane, sidePrefix);
          } else if (window.updateBattleUIHook) {
            window.updateBattleUIHook();
          }
          await sleep(200);
        }
      }
    }
  } else if (skillId === 'protection') {
    // 【「保護」スキル処理】
    // 召喚時、味方カード1体（自身含む）を選択し、次の自分のターン開始時まで「加護」を付与する。
    const isBlue = o === 'blue';
    const myBoard = isBlue ? GameState.playerBoard : GameState.enemyBoard;

    // 自陣の配置済みレーンを収集（自身含む）
    const occupiedLanes = myBoard
      .map((bc, i) => (bc !== null ? i : -1))
      .filter((i) => i !== -1);

    if (occupiedLanes.length === 0) {
      // 対象となる味方カードが存在しないため不発
      if (cEl) createDamagePopup(cEl, t('battle:popups.noTarget'), '#94a3b8');
      await sleep(300);
    } else {
      let selectedLanes = [];
      if (
        o === 'red' &&
        GameState.gameMode !== 'online' &&
        GameState.gameMode !== 'pvp'
      ) {
        if (checkIsEasyAI()) {
          // Easy AI: 味方（自身含む）で最もパワーの高いカード（加護未付与を優先）を選択
          const sortedLanes = [...occupiedLanes].sort((a, b) => {
            const gA = Boolean(myBoard[a].valkyriaGuard);
            const gB = Boolean(myBoard[b].valkyriaGuard);
            if (gA !== gB) return gA ? 1 : -1;
            const diff =
              (myBoard[b].currentPower || 0) - (myBoard[a].currentPower || 0);
            if (diff !== 0) return diff;
            return a - b;
          });
          selectedLanes = [sortedLanes[0]];
        } else {
          // Normal以上: 常に最新盤面に基づいた直前シミュレーションで最善対象を選択
          const bestLane = evaluateAdhocProtectionChoice(myBoard, o);
          selectedLanes = [bestLane !== null ? bestLane : occupiedLanes[0]];
        }
        await waitAIThinkingDelay();
      } else {
        // プレイヤーの場合：味方カード1枚を選択させる（自身[l]も対象に含めるため除外リストは空）
        selectedLanes = await waitPlayerAlliedLaneSelection(1, o, false, []);
      }

      if (selectedLanes && selectedLanes.length > 0) {
        const targetLane = selectedLanes[0];
        const targetCard = myBoard[targetLane];
        if (targetCard) {
          targetCard.valkyriaGuard = true;
          targetCard.valkyriaGuardTurns = VALKYRIA_GUARD_TURNS;

          // 効果音を再生（アンジェのリーダースキルと同じSE: seClock）
          playSound(SOUNDS.seClock);

          const sidePrefix = isBlue ? 'player' : 'enemy';
          const tEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${targetLane}"] .card`
          );
          if (tEl) {
            createDamagePopup(
              tEl,
              resolveSkillPopupLabel('valkyria_guard', '加護'),
              VALKYRIA_GUARD_POPUP_COLOR
            );
          }

          renderBoard();
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(targetLane, sidePrefix);
          } else if (window.updateBattleUIHook) {
            window.updateBattleUIHook();
          }
          await sleep(200);
        }
      }
    }
  } else if (skillId === 'supremacy') {
    // 【「覇道」スキル処理】
    // 召喚時、自分の場に自身以外の元々のパワーが6以上のカードが存在する場合にサブスキル（強化等）を発動する
    const isBlue = o === 'blue';
    const myBoard = isBlue ? GameState.playerBoard : GameState.enemyBoard;

    // 自分の場に自身以外の元々のパワーが6以上のカードが存在するか判定
    const hasOriginal6Plus = myBoard.some((tc, laneIdx) => {
      if (!tc || laneIdx === l) return false;
      const master = CARD_MASTER.find((m) => m.id === (tc.baseId || tc.id));
      const origPower = master?.power ?? tc.power ?? 0;
      return origPower >= SUPREMACY_REQUIRED_BASE_POWER;
    });

    if (hasOriginal6Plus) {
      const supSkills =
        skObj && skObj._sourceSupremacySkills
          ? skObj._sourceSupremacySkills
          : resolveCardSupremacySkills(c);
      if (Array.isArray(supSkills) && supSkills.length > 0) {
        for (const subSk of supSkills) {
          // パッシブスキルが含まれている場合はカード自身に永続付与
          if (PASSIVE_SKILLS.includes(subSk.id)) {
            if (!Array.isArray(c.skills)) c.skills = [];
            c.skills.push({ ...subSk });
            renderBoard();
          }
          // サブスキルを順次実行
          await resolveActiveSkillEffect(o, l, c, subSk.id, subSk.value, subSk);
        }
      }
    }
  } else if (skillId === 'unleash') {
    // 【「解放」スキル処理】
    // 召喚時、自身の防御能力を除去し、スタン状態（待機・拘束・スロットエントリ）を完全解除する
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (board[l] !== c) return;
    applyUnleashSkill(c);

    playSound(SOUNDS.seSkill);
    if (cEl) {
      createDamagePopup(
        cEl,
        resolveSkillPopupLabel('unleash', '解放'),
        '#38bdf8'
      );
    }

    renderBoard();
    if (window.updateCardVisualsReact) {
      window.updateCardVisualsReact(l, o === 'blue' ? 'player' : 'enemy');
    } else if (window.updateBattleUIHook) {
      window.updateBattleUIHook();
    }
    await sleep(200);
  } else {
    // 自身が盤面に残っていないと解決できない自己対象スキルは、上書き後の別カードへ誤爆しないようガードする
    const SELF_TARGET_ENGINE_SKILLS = [
      'double_power',
      'decay',
      'lone_wolf',
      'portent',
      'invade',
      'replicate',
      'standby',
      'stealth',
      'invincible',
      'buff_void',
      'supremacy',
    ];
    const board = o === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
    if (c && SELF_TARGET_ENGINE_SKILLS.includes(skillId) && board[l] !== c) {
      return;
    }

    // 標準的なスキルは完全に Engine と Renderer に移譲
    let events = [];
    applyActiveSkillLogic(currentState, o, l, skillId, skillValue || 0, events);

    // エンジンのイベントによって状態と描画が同期される
    if (events.length > 0) {
      await playEvents(events);
      if (skillId === 'sacrifice') checkWinCondition();
    }
  }
}

export async function triggerStartTurnPassive(owner, lane) {
  const board = owner === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
  const side = owner === 'blue' ? 'player' : 'enemy';
  const c = board[lane];
  if (!c) return false;

  // invincible のターン処理等のために一度 Engine の全体処理を呼ぶべきだが、
  // 既存構成が「カードごとに順次再生」のため、一旦ここで個別評価し、
  // Renderer に流し込む。

  let triggered = false;
  let events = [];

  // 状態・スキルのスロット順解決
  const skillsToResolve = Array.isArray(c.skills) ? [...c.skills] : [];

  for (const sk of skillsToResolve) {
    if (!sk) continue;
    const skId = typeof sk === 'string' ? sk : sk.id;
    const skVal =
      typeof sk === 'object' && sk.value !== undefined ? sk.value : null;

    // 【無敵（状態）のターン経過減衰処理】
    // 共通API（decayCardStatus）を用いて持続ターン数を1減衰し、直接プロパティおよびスロットを同期。
    // ターン満了で解除された場合はUI演出（「無敵終了」ポップアップ）を表示する。
    if (skId === 'invincible') {
      const expired = decayCardStatus(c, 'invincible');
      if (expired) {
        const cEl = document.querySelector(
          `#${side}-lanes .cell[data-lane="${lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(cEl, t('battle:popups.invincibleEnded'), '#94a3b8');
          await sleep(150);
        }
      }
      triggered = true;
      continue;
    } else if (skId === 'corrosion') {
      // 【腐食（状態）のパワー減少処理】
      // 「成長」スキルの対となる状態異常。自分のターン開始時、付与されている腐食の値分パワーを減少させる
      const isReversed = isReverseActive(GameState);
      const baseP = skVal ?? 1;
      const pVal = baseP * (isReversed ? -1 : 1);
      c.power -= pVal; // RendererがcurrentPowerを処理するためpowerを減算
      events.push({
        type: 'power_change',
        side: owner,
        lane,
        amount: -pVal,
        source: 'corrosion',
        isReversed,
      });
      triggered = true;
      continue;
    } else if (skId === 'growth') {
      // 【成長（growth）のパワー増加処理】
      // 自分のターン開始時、自身のパワーを指定値分増加させる
      const isReversed = isReverseActive(GameState);
      const baseV = skVal ?? 1;
      const val = baseV * (isReversed ? -1 : 1);
      c.power += val; // RendererがcurrentPowerを処理するのでここはpowerのみアップ
      events.push({
        type: 'power_change',
        side: owner,
        lane,
        amount: val,
        source: 'growth',
        isReversed,
      });
      triggered = true;
      continue;
    } else if (skId === 'intercept') {
      // 【迎撃（intercept）】ターン開始時に相手の最大パワーカードにダメージ
      const dmg = skVal || 2;
      const eB =
        owner === 'blue' ? GameState.enemyBoard : GameState.playerBoard;
      let maxL = -1,
        maxP = -1;
      for (let j = 0; j < 3; j++) {
        if (eB[j]) {
          const p = eB[j].currentPower;
          // 同値の場合は左（jが小さい方）を優先するため、> を使用
          if (p > maxP) {
            maxP = p;
            maxL = j;
          }
        }
      }
      if (maxL !== -1) {
        // 自分側にスキル発動のポップアップを出す
        events.push({
          type: 'skill_popup',
          side: owner,
          lane: lane,
          skillId: 'intercept',
          skillName: '迎撃',
        });

        const oppOwner = owner === 'blue' ? 'red' : 'blue';
        const blockType = getDamageBlockType(
          eB[maxL],
          dmg,
          true,
          GameState,
          oppOwner
        );
        if (!blockType) {
          events.push({
            type: 'damage_card',
            side: oppOwner,
            lane: maxL,
            amount: dmg,
            source: 'intercept',
          });
        } else if (blockType === 'valkyria_guard') {
          events.push({
            type: 'valkyria_guard_block',
            side: oppOwner,
            lane: maxL,
            amount: dmg,
            source: 'intercept',
          });
        } else {
          events.push({
            type: BLOCK_TYPE_EVENT_MAP[blockType] || `${blockType}_block`,
            side: oppOwner,
            lane: maxL,
            source: 'intercept',
          });
        }
      }
      triggered = true;
      continue;
    } else if (skId === 'contract') {
      // 【契約（contract）】ターン開始時の自傷ダメージ
      const val = skVal || 3;
      // 自分側にスキル発動のポップアップを出す
      events.push({
        type: 'skill_popup',
        side: owner,
        lane: lane,
        skillId: 'contract',
        skillName: '契約',
      });
      // 戦乙女の加護判定: 加護が有効なら damage_player ではなく valkyria_guard_block イベントを生成
      if (isValkyriaGuardActive(GameState, owner)) {
        events.push({
          type: 'valkyria_guard_block',
          side: owner,
          source: 'contract',
          amount: val,
        });
      } else {
        // HP減少はRenderer側で実施されるためここでは行わない
        events.push({
          type: 'damage_player',
          side: owner,
          amount: val,
          source: 'contract',
        });
      }
      triggered = true;
      continue;
    } else if (skId === 'samsara') {
      // 【輪廻（samsara）】ターン開始時、お互いの手札を全て破棄し、お互いにカードを3枚引く
      const cEl = document.querySelector(
        `#${side}-lanes .cell[data-lane="${lane}"]`
      );
      if (cEl) {
        createDamagePopup(
          cEl,
          resolveSkillPopupLabel('samsara', '輪廻'),
          '#facc15'
        );
      }
      playSkillSound('samsara');

      let processOrder = ['blue', 'red'];
      if (GameState.gameMode === 'online') {
        processOrder = getIsHost() ? ['blue', 'red'] : ['red', 'blue'];
      }

      // 1. お互いの手札を全て捨てる
      for (const p of processOrder) {
        const h = p === 'blue' ? GameState.playerHand : GameState.enemyHand;
        // 【システム解説】手札を全て取り出して一括破棄処理（狂気スキルは手札確定後に順次解決）
        const droppedCards = h.splice(0, h.length);
        if (droppedCards.length > 0) {
          await discardCardsFromHand(p, droppedCards);
        }
      }

      updateDeckDisplay('blue');
      updateDeckDisplay('red');
      renderHand();
      await sleep(600);

      // 2. お互いにカードを3枚引く
      for (const p of processOrder) {
        for (let i = 0; i < 3; i++) {
          drawCard(p);
        }
      }

      updateDeckDisplay('blue');
      updateDeckDisplay('red');
      renderHand();
      await sleep(600);

      triggered = true;
      continue;
    } else if (skId === 'awake' || skId === 'awake_legendary') {
      // 【変身（旧名: 覚醒 / 内部ID: awake, awake_legendary）】ターン開始時、同レーンにトークンを配置（置換）
      // TODO: 内部ID 'awake' / 'awake_legendary' は将来 'transform' / 'transform_legendary' 等へリネーム予定
      if (isLaneSealed(GameState, owner, lane)) {
        // 封印（seal）されたレーンでは変身は不発（保留）となり、元のカードのまま場に留まる
        continue;
      }

      const val = skVal || 1;
      // エンジンのロジックを流用してイベントを生成
      const currentState = {
        playerBoard: GameState.playerBoard.map((c) =>
          c ? JSON.parse(JSON.stringify(c)) : null
        ),
        enemyBoard: GameState.enemyBoard.map((c) =>
          c ? JSON.parse(JSON.stringify(c)) : null
        ),
        playerHP: GameState.playerHP,
        enemyHP: GameState.enemyHP,
        playerMaxHP: GameState.playerMaxHP,
        enemyMaxHP: GameState.enemyMaxHP,
        playerDiscard: GameState.playerDiscard,
        enemyDiscard: GameState.enemyDiscard,
        playerHand: GameState.playerHand,
        enemyHand: GameState.enemyHand,
        playerSealedLanes: GameState.playerSealedLanes,
        enemySealedLanes: GameState.enemySealedLanes,
        valkyriaGuardBlue: GameState.valkyriaGuardBlue || 0,
        valkyriaGuardRed: GameState.valkyriaGuardRed || 0,
        turnCount: GameState.turnCount || 0,
        firstPlayer: GameState.firstPlayer,
      };

      let awakeEvents = [];
      applyActiveSkillLogic(currentState, owner, lane, skId, val, awakeEvents);

      if (awakeEvents.length > 0) {
        // 覚醒は該当レーンのみを置換する（盤面配列全体の差し替えによる他レーンのカード参照破損を防止）
        const syncedBoard =
          owner === 'blue' ? currentState.playerBoard : currentState.enemyBoard;
        board[lane] = syncedBoard[lane];

        events.push(...awakeEvents);
        triggered = true;
        break; // カードが置換されたので、他のパッシブ処理を中断
      }
    }
  }

  if (events.length > 0) {
    await playEvents(events);
    // パワーアップ等の結果、HP0以下のカードがあれば破壊（ボイス・揺れ演出を含む）
    await cleanupDestroyedCards();
  }

  return triggered;
}

/**
 * UI側での簒奪（強奪）発動用ヘルパー
 */
async function triggerExtortInAction(c, o) {
  if (!hasSkill(c, 'extort')) return;
  const val = getSkillValue(c, 'extort') || 1;
  const oppSide = o === 'blue' ? 'red' : 'blue';
  const eHandRef =
    oppSide === 'blue' ? GameState.playerHand : GameState.enemyHand;

  if (eHandRef && eHandRef.length > 0) {
    let discardedAmount = 0;

    // 【システム解説】
    // UI側での簒奪（extort）処理: 相手の手札のカードを左（インデックス0から昇順）から優先して捨て、虚空を加える
    const validTargets = eHandRef
      .map((card, idx) => ({ card, idx }))
      .filter((item) => item.card !== null)
      .sort((a, b) => a.idx - b.idx); // 左優先（手札インデックス順）

    const actualCount = Math.min(val, validTargets.length);

    for (let i = 0; i < actualCount; i++) {
      const targetInfo = validTargets[i];
      const removeIdx = eHandRef.findIndex((card) => card === targetInfo.card);
      if (removeIdx === -1) continue;

      const discarded = eHandRef.splice(removeIdx, 1)[0];

      if (!discarded) {
        continue;
      }

      await discardCard(oppSide, discarded, undefined, false, true);

      const voidTpl = CARD_MASTER.find((m) => m.id === 'token_void') || {
        name: '虚空',
        power: 0,
      };
      const voidToken = {
        ...voidTpl,
        id: `token_void_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_extUI${i}`,
        uid: `${oppSide}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}_voidextUI${i}`,
        baseId: 'token_void',
        power: voidTpl.power,
        currentPower: voidTpl.power,
        basePower: voidTpl.power,
        voiceCategory: voidTpl.voiceCategory || 'undead',
        isToken: true,
        isMorphToken: true,
        isShine: resolveParentCardShine(c, o),
      };
      eHandRef.push(voidToken);
      discardedAmount++;
    }

    if (discardedAmount > 0) {
      const lane =
        GameState.playerBoard.indexOf(c) !== -1
          ? GameState.playerBoard.indexOf(c)
          : GameState.enemyBoard.indexOf(c);
      const side = GameState.playerBoard.indexOf(c) !== -1 ? 'player' : 'enemy';
      if (lane !== -1) {
        const cEl = document.querySelector(
          `#${side}-lanes .cell[data-lane="${lane}"] .card`
        );
        if (cEl)
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('extort', '簒奪'),
            '#facc15'
          );
      }
      playSound(SOUNDS.seSkill);
      renderHand();
      await sleep(300);
    }
  }
}
