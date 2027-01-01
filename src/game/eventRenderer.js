import { t } from '../i18n/index.js';
import { resolveSkillPopupLabel } from '../i18n/masterAccessors.js';
import {
  renderBoard,
  renderHand,
  showSpeechBubble,
  updateCardPowerOnly,
  updateDeckDisplay,
  updateHPBar,
  updateSPOrbs,
} from '../services/uiBattle.js';
import { GameState } from '../state/gameState.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import {
  MAX_HAND_CAPACITY,
  PLACE_ANIMATION_DURATION,
  VALKYRIA_GUARD_POPUP_COLOR,
} from '../utils/constants/config.js';
import { STATUSES } from '../utils/constants/statuses.js';
import { playCardVoice } from '../utils/constants/voices.js';
import {
  addDamagePopupHook,
  applyEquipMerge,
  applyUnleashSkill,
  clearCardAbilities,
  createDamagePopup,
  getSeededRandom,
  grantCardStatus,
  hasSkill,
  mergeCardSkills,
  playSound,
  sleep,
  triggerShakeAnimation,
} from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';
import { scanMissionEvents } from './missionLogic.js';

const SNIPE_SKILLS = ['snipe', 'snipe_void', 'spread', 'intercept'];
const SNIPE_DELAY_SKILLS = ['snipe', 'snipe_void', 'intercept'];

/** 召喚・変身演出のポップアップラベル定義（source → スキルIDおよび日本語フォールバック） */
const SUMMON_SOURCE_POPUP_LABELS = {
  split: { id: 'split', ja: '分裂' },
  // TODO: 内部ID 'awake' / 'awake_legendary' は将来 'transform' / 'transform_legendary' 等へリネーム予定
  awake: { id: 'awake', ja: '変身' },
  awake_legendary: { id: 'awake_legendary', ja: '変身(伝説)' },
  madness: { id: 'madness', ja: '狂気' },
  trigger: { id: 'trigger', ja: '誘発' },
  reanimate: { id: 'reanimate', ja: '反魂' },
};

async function triggerSnipeVfx(source, side, lane) {
  if (!SNIPE_SKILLS.includes(source) || !window.triggerVfx) {
    return false;
  }

  const triggerSide = side === 'blue' ? 'red' : 'blue';
  window.triggerVfx('anm_skill_snipe', triggerSide, lane); // 非同期にしてテンポを向上

  if (SNIPE_DELAY_SKILLS.includes(source)) {
    await sleep(150); // 400msの演出開始に合わせて次の処理へ
  }

  return true;
}

let discardCardRef = null;
/**
 * 循環参照を回避しつつ、battle.jsのdiscardCard関数を登録するための依存性注入用関数
 */
export function registerDiscardCard(fn) {
  discardCardRef = fn;
}

let triggerMadnessSkillRef = null;
/**
 * 循環参照を回避しつつ、battleCombat.jsのtriggerMadnessSkill関数を登録するための依存性注入用関数
 * @param {Function} fn - triggerMadnessSkill関数
 */
export function registerTriggerMadnessSkill(fn) {
  triggerMadnessSkillRef = fn;
}

let discardCardsFromDeckRef = null;
/**
 * 循環参照を回避しつつ、battleCombat.jsのdiscardCardsFromDeck関数を登録するための依存性注入用関数
 * @param {Function} fn - discardCardsFromDeck関数
 */
export function registerDiscardCardsFromDeck(fn) {
  discardCardsFromDeckRef = fn;
}

let discardCardsFromHandRef = null;
/**
 * 循環参照を回避しつつ、battleCombat.jsのdiscardCardsFromHand関数を登録するための依存性注入用関数。
 * 手札からのカード破棄処理および狂気スキルの召喚を一元管理します。
 *
 * @param {Function} fn - discardCardsFromHand関数
 * @returns {void}
 */
export function registerDiscardCardsFromHand(fn) {
  discardCardsFromHandRef = fn;
}

/**
 * engine.js が生成したイベントログの配列を受け取り、
 * 順番にアニメーション、ポップアップ、効果音を再生する描画専用モジュール (Renderer)
 *
 * @param {Array} events - { type, side, lane, amount, source, ... } の配列
 */
export async function playEvents(events) {
  if (!events || !Array.isArray(events) || events.length === 0) return;

  // ボーナス用にイベントをスキャン
  scanMissionEvents(GameState, events);

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const sidePrefix = ev.side === 'blue' ? 'player' : 'enemy';
    const nextEv = events[i + 1];
    const isNextDamage =
      nextEv &&
      ['damage_card', 'damage_player', 'deadly'].includes(nextEv.type);

    switch (ev.type) {
      case 'vfx_trigger': {
        if (window.triggerVfx && ev.vfxId) {
          window.triggerVfx(ev.vfxId, ev.side, ev.lane);
          await sleep(200); // 演出が始まるまで少し待機
        }
        break;
      }
      case 'damage_card': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        if (board[ev.lane]) {
          board[ev.lane].currentPower -= ev.amount;
          board[ev.lane].hasTakenDamage = true;
        }

        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );

        // 狙撃（snipe, snipe_void）および拡散（spread）、迎撃（intercept）用VFX
        await triggerSnipeVfx(ev.source, ev.side, ev.lane);

        if (cEl) {
          cEl.classList.remove('anim-shake');
          void cEl.offsetWidth; // reflow
          cEl.classList.add('anim-shake');
          // 【システム処理】
          // ダメージ時に付与する「anim-shake」クラスは、使用後に外さないと
          // 後続の破壊エフェクト等でアニメーションが再発火しなくなる（ブラウザの最適化による影響）。
          // そのため、アニメーション終了イベント（animationend）を一度だけ（once: true）検知し、確実にクラスをクリーンアップする。
          cEl.addEventListener(
            'animationend',
            () => cEl.classList.remove('anim-shake'),
            { once: true }
          );

          let label = `-${ev.amount}`;
          if (ev.source === 'explode') {
            label = t('battle:popups.labeledValue', {
              label: resolveSkillPopupLabel('explode', '誘爆'),
              value: label,
            });
          }

          createDamagePopup(cEl, label, '#ef4444');
        }
        updateCardPowerOnly(ev.lane, sidePrefix);
        if (!isNextDamage) {
          playSound(SOUNDS.seDamage);
          await sleep(300);
        }
        break;
      }
      case 'immune_block': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );

        // 狙撃（snipe, snipe_void）および拡散（spread）、迎撃（intercept）用VFX
        await triggerSnipeVfx(ev.source, ev.side, ev.lane);

        if (cEl) {
          createDamagePopup(cEl, t('battle:popups.immune'), '#94a3b8');
        }
        if (!SNIPE_SKILLS.includes(ev.source)) {
          playSound(SOUNDS.seSkill);
        }
        await sleep(200);
        break;
      }
      case 'sturdy_block': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('sturdy', '頑丈'),
            '#64748b'
          );
        }
        playSound(SOUNDS.seSkill);
        await sleep(200);
        break;
      }
      case 'dodge_block': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );

        // 狙撃（snipe, snipe_void）および拡散（spread）、迎撃（intercept）用VFX
        await triggerSnipeVfx(ev.source, ev.side, ev.lane);

        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('dodge', '回避'),
            '#38bdf8'
          );
        }
        if (!SNIPE_SKILLS.includes(ev.source)) {
          playSound(SOUNDS.seSkill);
        }
        await sleep(200);
        break;
      }
      case 'double_strike_proc': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('double_strike', '連撃'),
            '#64748b'
          );
        }
        playSound(SOUNDS.seSkill);
        await sleep(200);
        break;
      }
      case 'power_change': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const oppBoard =
          ev.side === 'blue' ? GameState.enemyBoard : GameState.playerBoard;

        // 支配(奪う)効果時の対応：相手の盤面からカードを同時に消去して、一瞬消えるのを防ぐ
        if (ev.stealFromLane !== undefined) {
          oppBoard[ev.stealFromLane] = null;
        }
        if (board[ev.lane]) {
          if (ev.source !== 'equip') {
            board[ev.lane].currentPower += ev.amount; // 増減そのまま
          }
          if (ev.source === 'holy_march' || ev.source === 'death_target') {
            board[ev.lane].power += ev.amount; // 永続バフとして記録
            board[ev.lane].basePower = board[ev.lane].power;
          }

          // 【バグ修正】復活装備アタッチ時のスキルマージ・装備品同期
          if (ev.source === 'equip' && ev.card) {
            applyEquipMerge(board[ev.lane], ev.card);
          }
        }

        if (ev.isReversed) {
          ['player', 'enemy'].forEach((sideKey) => {
            const b =
              sideKey === 'player'
                ? GameState.playerBoard
                : GameState.enemyBoard;
            b.forEach((card, laneIdx) => {
              if (card && hasSkill(card, 'reverse')) {
                const reverseEl = document.querySelector(
                  `#${sideKey}-lanes .cell[data-lane="${laneIdx}"] .card`
                );
                if (reverseEl)
                  createDamagePopup(
                    reverseEl,
                    resolveSkillPopupLabel('reverse', '反転'),
                    '#a8a29e'
                  );
              }
            });
          });
        }

        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl && ev.amount !== 0) {
          const isBuff = ev.amount > 0;
          const prefix = isBuff ? '+' : '';
          const color = isBuff ? '#4ade80' : '#ef4444';

          let label = `${prefix}${ev.amount}`;
          if (ev.source === 'growth') {
            label = t('battle:popups.labeledValue', {
              label: resolveSkillPopupLabel('growth', '成長'),
              value: label,
            });
          } else if (ev.source === 'corrosion') {
            label = t('battle:popups.labeledValue', {
              label: resolveSkillPopupLabel('corrosion', '腐食'),
              value: label,
            });
          } else if (ev.source === 'soul_bind') {
            label = t('battle:popups.labeledValue', {
              label: resolveSkillPopupLabel('soul_bind', '魂縛'),
              value: label,
            });
          } else if (ev.source === 'retaliate') {
            label = t('battle:popups.labeledValue', {
              label: resolveSkillPopupLabel('retaliate', '報復'),
              value: label,
            });
          }

          createDamagePopup(cEl, label, color);
        }
        updateCardPowerOnly(ev.lane, sidePrefix);
        if (ev.source === 'equip' && ev.card) {
          // 「武装」による重ね配置の演出（配置音＋重ねられたトークン/装備カードの出現ボイス）
          playSound(SOUNDS.sePlace);

          // 土台のカードではなく、実際に上に重ねられた最新の装備/武装カードを取得してボイスを再生
          let targetCardForVoice = ev.card;
          if (ev.card.equippedCards && ev.card.equippedCards.length > 0) {
            const lastEquip =
              ev.card.equippedCards[ev.card.equippedCards.length - 1];
            if (lastEquip) {
              targetCardForVoice = lastEquip;
            }
          }

          if (targetCardForVoice) {
            playCardVoice(targetCardForVoice, 'play');
          }
          await sleep(200);
        } else {
          // 通常のパワー変動（バフ等）
          if (ev.amount !== 0) {
            playSound(ev.amount > 0 ? SOUNDS.seSkill : SOUNDS.seDamage);
            await sleep(200);
          }
        }
        break;
      }
      case 'deadly': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        if (board[ev.lane]) board[ev.lane].currentPower = 0;

        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          triggerShakeAnimation(cEl);

          createDamagePopup(cEl, t('battle:popups.destroy'), '#991b1b');
        }
        updateCardPowerOnly(ev.lane, sidePrefix);
        if (!isNextDamage) {
          playSound(SOUNDS.seDamage);
          await sleep(300);
        }
        break;
      }
      case 'damage_player': {
        if (ev.side === 'blue') GameState.playerHP -= ev.amount;
        else GameState.enemyHP -= ev.amount;

        if (
          (ev.source === 'artillery' || ev.source === 'fate') &&
          window.triggerVfx
        ) {
          const triggerSide = ev.side === 'blue' ? 'red' : 'blue'; // 被害側がblueなら発動側はred
          window.triggerVfx('anm_skill_artillery', triggerSide); // 非同期実行にしてテンポを向上
          await sleep(150); // 400msの爆発開始の瞬間に合わせてダメージ処理に移行
        }

        const hpFill = document.getElementById(`${sidePrefix}-hp-fill`);
        if (hpFill) {
          const label = `-${ev.amount}`;

          // 連続するリーダーダメージのポップアップが重ならないようYオフセットを計算
          let yOffset = 0;
          for (let j = i - 1; j >= 0; j--) {
            if (
              events[j].type === 'damage_player' &&
              events[j].side === ev.side
            ) {
              yOffset += 24; // 1つ前のポップアップ分だけ下にずらす
            } else {
              break;
            }
          }

          // HPバーの塗りつぶし(hp-bar-fill)はtransitionで幅が変動するため、
          // 幅が固定の親要素(hp-bar-bg)を基準に座標を算出し、位置ずれを防止する
          const hpBg = hpFill.parentElement;
          const rect = hpBg.getBoundingClientRect();
          const x = rect.left + rect.width / 2 - 10;
          const y = rect.top + yOffset;
          if (addDamagePopupHook) {
            addDamagePopupHook(x, y, label, '#ef4444');
          } else {
            createDamagePopup(hpFill, label, '#ef4444');
          }
        }

        // プレイヤー側の画面揺らし
        const playmat = document.getElementById(`playmat-${sidePrefix}`);
        // TODO: 現在CSSに .card.anim-shake しか定義がないため、playmat への anim-shake は発動しない（デッドコード）。
        // playmat の揺れを有効にするには .playmat.anim-shake 等のCSSルール追加が必要。
        triggerShakeAnimation(playmat);

        updateHPBar();
        showSpeechBubble(ev.side, ev.amount);
        if (ev.source === 'absorb') {
          if (ev.lane !== undefined) {
            const cEl = document.querySelector(
              `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
            );
            if (cEl)
              createDamagePopup(
                cEl,
                resolveSkillPopupLabel('absorb', '吸収'),
                '#4ade80'
              );
          }
        }

        // 瘴気による回復反転ダメージの場合、盤面の瘴気カード上に「瘴気」ポップアップを同時に表示
        const isHealReversal =
          ev.source === 'heal' ||
          ev.source === 'absorb' ||
          ev.source === 'god_flame' ||
          ev.source === 'astral_order' ||
          ev.source === 'condemnation';

        if (isHealReversal) {
          ['player', 'enemy'].forEach((sideKey) => {
            const board =
              sideKey === 'player'
                ? GameState.playerBoard
                : GameState.enemyBoard;
            board.forEach((card, laneIdx) => {
              if (card && hasSkill(card, 'miasma')) {
                const miasmaEl = document.querySelector(
                  `#${sideKey}-lanes .cell[data-lane="${laneIdx}"] .card`
                );
                if (miasmaEl)
                  createDamagePopup(
                    miasmaEl,
                    resolveSkillPopupLabel('miasma', '瘴気'),
                    '#a8a29e'
                  );
              }
            });
          });
        }
        if (!isNextDamage) {
          playSound(SOUNDS.seDamage);
          await sleep(300);
        }
        break;
      }
      case 'heal_player': {
        let actualHeal = 0;
        if (ev.side === 'blue') {
          const before = GameState.playerHP;
          GameState.playerHP = Math.min(
            GameState.playerMaxHP,
            GameState.playerHP + ev.amount
          );
          actualHeal = GameState.playerHP - before;
        } else {
          const before = GameState.enemyHP;
          GameState.enemyHP = Math.min(
            GameState.enemyMaxHP,
            GameState.enemyHP + ev.amount
          );
          actualHeal = GameState.enemyHP - before;
        }

        if (actualHeal > 0) {
          const hpFill = document.getElementById(`${sidePrefix}-hp-fill`);
          if (hpFill) createDamagePopup(hpFill, `+${actualHeal}`, '#4ade80');

          if (ev.source === 'absorb' && ev.lane !== undefined) {
            const cEl = document.querySelector(
              `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
            );
            if (cEl)
              createDamagePopup(
                cEl,
                resolveSkillPopupLabel('absorb', '吸収'),
                '#4ade80'
              );
          }
        }
        updateHPBar();
        // VFX演出がない回復（吸収等）の場合のみ、通常のSEを再生する（VFX側でseSkillが再生されるため重複防止）
        if (!['heal', 'heal_void'].includes(ev.source)) {
          playSound(SOUNDS.seSkill);
        }
        await sleep(300);
        break;
      }
      case 'charge_sp': {
        if (ev.side === 'blue') {
          const pMaxSP = GameState.playerConfig?.leaderSkill?.cost || 5;
          GameState.playerSP = Math.min(
            pMaxSP,
            Math.max(0, GameState.playerSP + ev.amount)
          );
        } else {
          const eMaxSP = GameState.enemyConfig?.leaderSkill?.cost || 5;
          GameState.enemySP = Math.min(
            eMaxSP,
            Math.max(0, GameState.enemySP + ev.amount)
          );
        }
        updateSPOrbs(ev.side);
        playSound(SOUNDS.seSkillCharge);
        await sleep(200);
        break;
      }
      case 'grant_skill': {
        renderBoard();
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          const grantedSkillIds = new Set([
            'deadly',
            'pierce',
            'absorb',
            'sturdy',
          ]);
          const popupText = grantedSkillIds.has(ev.skillId)
            ? t('battle:popups.grantSkillFormat', {
                skill: resolveSkillPopupLabel(ev.skillId),
              })
            : t('battle:popups.skillGranted');
          createDamagePopup(cEl, popupText, '#fbbf24');
        }
        playSound(SOUNDS.seSkill);
        await sleep(300);
        break;
      }

      case 'equip_card': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const boardCard = board[ev.lane];
        if (boardCard) {
          boardCard.power =
            (boardCard.power || 0) + (ev.card.currentPower || 0);
          boardCard.basePower =
            (boardCard.basePower || 0) + (ev.card.currentPower || 0);
          boardCard.currentPower =
            (boardCard.currentPower || 0) + (ev.card.currentPower || 0);
          boardCard.equippedCards = boardCard.equippedCards || [];
          boardCard.equippedCards.push(JSON.parse(JSON.stringify(ev.card)));
          let addedSkills = [];
          if (Array.isArray(ev.card.skills))
            ev.card.skills.forEach((s) => {
              if (s && s.id !== 'equip') addedSkills.push({ ...s });
            });
          mergeCardSkills(boardCard, addedSkills, {
            equipUid: ev.card.uid || ev.card.id,
            sourceChoices: ev.card.choices,
            sourceChoices2: ev.card.choices2,
            sourceSupremacySkills: ev.card.supremacySkills,
          });

          renderBoard();
          playSound(SOUNDS.sePlace);

          const laneEl = document.getElementById(`${ev.side}-lane-${ev.lane}`);
          if (laneEl) {
            laneEl.classList.add('flash-effect');
            setTimeout(() => laneEl.classList.remove('flash-effect'), 500);
          }
        }
        break;
      }

      case 'summon_token':
      case 'summon_card': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const oppBoard =
          ev.side === 'blue' ? GameState.enemyBoard : GameState.playerBoard;

        // 支配(奪う)効果時の対応：相手の盤面からカードを同時に消去して、一瞬消えるのを防ぐ
        if (ev.stealFromLane !== undefined) {
          oppBoard[ev.stealFromLane] = null;
        }
        // 上書き配置時の既存カード破棄（装備カードの墓地送り漏れを防ぐ）
        if (
          board[ev.lane] &&
          board[ev.lane].uid !== ev.card?.uid &&
          discardCardRef
        ) {
          const existingUid = board[ev.lane].uid;
          const alreadyDiscarded =
            existingUid &&
            [GameState.playerDiscard, GameState.enemyDiscard].some(
              (discardList) =>
                discardList?.some((c) => c && c.uid === existingUid)
            );
          if (!alreadyDiscarded) {
            await discardCardRef(ev.side, board[ev.lane], ev.lane, false);
          }
        } else if (board[ev.lane] && board[ev.lane].uid !== ev.card?.uid) {
          console.warn(
            '[eventRenderer] discardCardRef not registered, existing card may not be properly discarded'
          );
        }
        const wasAlreadyResolving = Boolean(ev.card?.isSkillResolving);
        board[ev.lane] = ev.card;

        // 保護フラグを即座に適用
        if (ev.card) ev.card.isSkillResolving = true;

        renderBoard();
        playSound(SOUNDS.sePlace);

        let targetCardForVoice = ev.card;
        if (
          ev.source === 'equip' &&
          ev.card &&
          ev.card.equippedCards &&
          ev.card.equippedCards.length > 0
        ) {
          const lastEquip =
            ev.card.equippedCards[ev.card.equippedCards.length - 1];
          if (lastEquip) {
            targetCardForVoice = lastEquip;
          }
        }

        if (targetCardForVoice) {
          if (!targetCardForVoice.voiceCategory) {
            const baseId = targetCardForVoice.baseId || targetCardForVoice.id;
            const cMaster = CARD_MASTER.find(
              (m) => m.id === baseId || m.name === targetCardForVoice.name
            );
            if (cMaster && cMaster.voiceCategory) {
              targetCardForVoice.voiceCategory = cMaster.voiceCategory;
            }
          }
          playCardVoice(targetCardForVoice, 'play');
        }

        setTimeout(() => {
          const cEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
          );
          if (cEl) {
            const popupDef = SUMMON_SOURCE_POPUP_LABELS[ev.source];
            if (popupDef) {
              createDamagePopup(
                cEl,
                resolveSkillPopupLabel(popupDef.id, popupDef.ja),
                '#facc15'
              );
            }
          }
        }, 50);

        await sleep(PLACE_ANIMATION_DURATION);
        // 呼び出し元で事前に isSkillResolving が立てられていた場合（または keepSkillResolving 指定時）は、
        // 直後の「誘発」チェックおよび自身の召喚時スキル解決が完了するまで保護フラグを維持する。
        if (ev.card && !wasAlreadyResolving && !ev.keepSkillResolving) {
          ev.card.isSkillResolving = false;
        }
        break;
      }

      case 'add_hand': {
        const hand =
          ev.side === 'blue' ? GameState.playerHand : GameState.enemyHand;
        if (hand.length < MAX_HAND_CAPACITY) {
          if (!ev.card.uid) {
            ev.card.uid = `${ev.side}_${Math.floor(getSeededRandom() * 1000000000)}_${getSeededRandom().toString(36).substr(2, 5)}`;
          }
          hand.push(ev.card);
        }
        renderHand();
        updateDeckDisplay(ev.side);
        playSound(SOUNDS.seDraw);
        await sleep(200);
        break;
      }
      case 'discard': {
        const hand =
          ev.side === 'blue' ? GameState.playerHand : GameState.enemyHand;
        if (ev.card) {
          let idx = -1;
          if (ev.card.uid) {
            idx = hand.findIndex((c) => c.uid === ev.card.uid);
          }
          // フォールバック: UIDで見つからなかった場合、非同期ズレ対策として名前やIDが一致するカードを手札の最後から探して破棄する
          if (idx === -1) {
            // uid比較ではなく、最も一致度が高いもの（基本は後ろのもの）を選ぶ
            for (let j = hand.length - 1; j >= 0; j--) {
              const c = hand[j];
              if (
                (c.uid && ev.card.uid && c.uid === ev.card.uid) ||
                c.id === ev.card.id ||
                (c.name === ev.card.name && c.power === ev.card.power)
              ) {
                idx = j;
                break;
              }
            }
          }
          if (idx !== -1) {
            const discardedCard = hand.splice(idx, 1)[0];

            // 破棄と狂気召喚の解決は共通関数（discardCardsFromHand）へ委譲し、処理順序・初期化処理を一元化する
            if (discardCardsFromHandRef) {
              await discardCardsFromHandRef(ev.side, [discardedCard]);
              break;
            }

            // フォールバック: discardCardsFromHandRef が未登録の場合
            // 手札から捨てられた時かつ「狂気」を持つ場合、召喚を試行
            if (
              !discardedCard.isToken &&
              hasSkill(discardedCard, 'madness') &&
              triggerMadnessSkillRef
            ) {
              const summoned = await triggerMadnessSkillRef(
                ev.side,
                discardedCard
              );
              if (summoned) {
                updateDeckDisplay(ev.side);
                renderHand();
                break;
              }
            }

            if (discardCardRef) {
              await discardCardRef(
                ev.side,
                discardedCard,
                undefined,
                false,
                false
              );
            } else {
              const discardArr =
                ev.side === 'blue'
                  ? GameState.playerDiscard
                  : GameState.enemyDiscard;
              if (!discardedCard.isToken) {
                discardArr.push(discardedCard);
              }
            }
          }
        }
        updateDeckDisplay(ev.side);
        renderHand();
        break;
      }
      case 'oblivion_clear': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        clearCardAbilities(board[ev.lane]);

        if (window.updateCardVisualsReact) {
          window.updateCardVisualsReact(ev.lane, sidePrefix);
        }

        if (
          !ev.silent &&
          ev.source !== 'targeted_destruction' &&
          ev.source !== 'elf_polarbear_combo'
        ) {
          const cEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
          );
          if (cEl) {
            createDamagePopup(
              cEl,
              resolveSkillPopupLabel('oblivion', '沈黙'),
              '#cbd5e1'
            );
          }
          playSound(SOUNDS.seSkill);
          await sleep(200);
        }
        break;
      }
      case 'silence_clear': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        clearCardAbilities(board[ev.lane]);

        if (window.updateCardVisualsReact) {
          window.updateCardVisualsReact(ev.lane, sidePrefix);
        }

        if (!ev.silent) {
          const cEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
          );
          if (cEl) {
            createDamagePopup(
              cEl,
              resolveSkillPopupLabel('silence', '忘却'),
              '#cbd5e1'
            );
          }
          playSound(SOUNDS.seSkill);
          await sleep(200);
        }
        break;
      }
      case 'add_skill': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const targetCard = board ? board[ev.lane] : null;
        if (targetCard) {
          // STATUSES に定義された状態（invincible等）の場合は独立した状態エントリとして付与
          // （非正値0以下が渡された場合は grantCardStatus により安全に解除扱いとなり、値0の状態スロット生成を防止）
          if (STATUSES[ev.skillId]) {
            grantCardStatus(targetCard, ev.skillId, ev.value ?? 1);
          } else {
            if (!Array.isArray(targetCard.skills)) targetCard.skills = [];
            targetCard.skills.push({ id: ev.skillId, value: ev.value ?? 1 });
          }
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(ev.lane, sidePrefix);
          }
        }

        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );

        let skillNameText =
          ev.skillId === 'invincible'
            ? resolveSkillPopupLabel('invincible', '無敵')
            : t('battle:popups.skillGranted');
        if (ev.source === 'stealth') {
          skillNameText = resolveSkillPopupLabel('stealth', '潜伏');
        }
        if (cEl) createDamagePopup(cEl, skillNameText, '#facc15');

        if (ev.source === 'stealth' && window.triggerVfx) {
          await window.triggerVfx('anm_skill_stealth', ev.side, ev.lane);
        } else {
          playSound(SOUNDS.seSkill);
          await sleep(200);
        }
        break;
      }
      case 'add_status': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const targetCard = board ? board[ev.lane] : null;
        // STATUSES マスターを参照し、定義されている全状態（corrosion, valkyria_guard, stun, invincible, cant_attack等）を汎用的に付与
        // （非正値0以下が渡された場合は grantCardStatus により安全に解除扱いとなり、値0の状態スロット生成を防止）
        if (targetCard && STATUSES[ev.status]) {
          grantCardStatus(targetCard, ev.status, ev.value ?? 1);
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(ev.lane, sidePrefix);
          }
        }
        break;
      }
      case 'unleash': {
        const board =
          ev.side === 'blue' ? GameState.playerBoard : GameState.enemyBoard;
        const targetCard = board ? board[ev.lane] : null;
        // 「解放」スキルによる防御スキルの喪失およびスタン状態・バッジの完全解除
        if (targetCard) {
          applyUnleashSkill(targetCard);
          if (window.updateCardVisualsReact) {
            window.updateCardVisualsReact(ev.lane, sidePrefix);
          } else {
            renderBoard();
          }
        }
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('unleash', '解放'),
            '#38bdf8'
          );
          playSound(SOUNDS.seSkill);
        }
        await sleep(200);
        break;
      }
      case 'invincible_block': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('invincible', '無敵'),
            '#cbd5e1'
          );
          playSound(SOUNDS.seSkill);
        }
        await sleep(300);
        break;
      }
      case 'reflect_block': {
        const cEl = document.querySelector(
          `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
        );
        if (cEl) {
          createDamagePopup(
            cEl,
            resolveSkillPopupLabel('reflect', '反射'),
            '#a78bfa'
          ); // purple
          playSound(SOUNDS.seSkill);
        }
        await sleep(300);
        break;
      }
      case 'valkyria_guard_block': {
        const guardLabel = resolveSkillPopupLabel('valkyria_guard', '加護');
        if (ev.lane !== undefined && ev.lane !== null) {
          const cEl = document.querySelector(
            `#${sidePrefix}-lanes .cell[data-lane="${ev.lane}"] .card`
          );
          if (cEl) {
            createDamagePopup(cEl, guardLabel, VALKYRIA_GUARD_POPUP_COLOR);
          }
        } else {
          const hpFill = document.getElementById(`${sidePrefix}-hp-fill`);
          if (hpFill) {
            createDamagePopup(hpFill, guardLabel, VALKYRIA_GUARD_POPUP_COLOR);
          }
        }
        playSound(SOUNDS.seSkill);
        await sleep(200);
        break;
      }
      case 'skill_popup': {
        const atkPfx = ev.side === 'blue' ? 'player' : 'enemy';
        // カードが破壊・離脱済みでも発動元レーン上に表示できるよう、レーン要素（.cell）を直接参照する
        const cEl = document.querySelector(
          `#${atkPfx}-lanes .cell[data-lane="${ev.lane}"]`
        );
        if (cEl) {
          const localizedPopupLabel = resolveSkillPopupLabel(
            ev.skillId,
            ev.skillName
          );
          createDamagePopup(cEl, localizedPopupLabel, ev.color || '#facc15');
          // 簒奪 (extort) の場合は専用のVFXを発火させる（言語非依存の skillId を優先判定）
          if (
            (ev.skillId === 'extort' || ev.skillName === '簒奪') &&
            window.triggerVfx
          ) {
            await window.triggerVfx('anm_skill_extort', ev.side, ev.lane);
          } else {
            playSound(SOUNDS.seSkill);
            await sleep(300);
          }
        }
        break;
      }
      case 'leader_skill': {
        playSound(SOUNDS.seSkill);
        await sleep(400);
        break;
      }
      case 'deck_mill': {
        const targetDeck =
          ev.side === 'blue' ? GameState.playerDeck : GameState.enemyDeck;
        if (targetDeck && targetDeck.length > 0) {
          const milledCards = targetDeck.splice(0, ev.count);
          if (discardCardsFromDeckRef) {
            await discardCardsFromDeckRef(ev.side, milledCards);
          } else {
            const targetDiscard =
              ev.side === 'blue'
                ? GameState.playerDiscard
                : GameState.enemyDiscard;
            targetDiscard.push(...milledCards);
          }
        }
        updateDeckDisplay(ev.side);
        playSound(SOUNDS.seDraw);
        await sleep(200);
        break;
      }
      case 'attack': {
        const atkPfx = ev.attackerSide === 'blue' ? 'player' : 'enemy';
        const atkEl = document.querySelector(
          `#${atkPfx}-lanes .cell[data-lane="${ev.lane}"]`
        );
        if (atkEl) {
          atkEl.style.animation = 'none'; // リセット
          void atkEl.offsetHeight; // リフロー

          if (ev.attackerSide === 'blue') {
            atkEl.style.animation =
              'attack-up 1.0s cubic-bezier(0.4, 0, 0.2, 1) forwards';
          } else {
            atkEl.style.animation =
              'attack-down 1.0s cubic-bezier(0.4, 0, 0.2, 1) forwards';
          }
          atkEl.style.zIndex = '20';
          playSound(SOUNDS.seAttack);

          // 1秒のアニメーション終了後にスタイルを元に戻す
          setTimeout(() => {
            if (atkEl) {
              atkEl.style.animation = '';
              atkEl.style.zIndex = '';
            }
          }, 1000);
        }
        // アニメーションが衝突するタイミング（約0.5秒）まで待機してから次のダメージ処理へ進む
        await sleep(500);
        break;
      }
      case 'destroy_cards': {
        if (!ev.targets || ev.targets.length === 0) break;

        let anyValidTarget = false;
        let playedVoices = new Set();

        // フェーズ1: 一斉にアニメーションと音を再生
        for (const target of ev.targets) {
          const sidePrefix = target.side === 'blue' ? 'player' : 'enemy';
          const deadCard = target.card; // engine.jsによって既にboardから消えnullになっているため、event内のキャッシュを使う

          if (deadCard) {
            const cell = document.querySelector(
              `#${sidePrefix}-lanes .cell[data-lane="${target.lane}"]`
            );
            if (cell) {
              const cardEl = cell.querySelector('.card');
              triggerShakeAnimation(cardEl);
            }

            // 誘爆(explode)スキルのVFXトリガー
            if (hasSkill(deadCard, 'explode') && window.triggerVfx) {
              window.triggerVfx(
                'anm_skill_explode',
                target.side === 'blue' ? 'blue' : 'red',
                target.lane
              );
            }

            if (
              deadCard.voiceCategory &&
              !playedVoices.has(deadCard.voiceCategory)
            ) {
              playCardVoice(deadCard, 'death');
              playedVoices.add(deadCard.voiceCategory);
            }
            anyValidTarget = true;
          }
        }

        if (!anyValidTarget) break;

        playSound(SOUNDS.seDestroy); // SEは1回だけ
        await sleep(400); // 破壊アニメーション待ち

        // フェーズ2: 一斉にデータを消去・墓地送りにして再描画
        for (const target of ev.targets) {
          const sidePrefix = target.side === 'blue' ? 'player' : 'enemy';
          const board =
            target.side === 'blue'
              ? GameState.playerBoard
              : GameState.enemyBoard;
          const deadCard = target.card;

          if (deadCard) {
            board[target.lane] = null; // 安全のため再度null化
            if (deadCard.equippedCards && deadCard.equippedCards.length > 0) {
              for (const eqCard of deadCard.equippedCards) {
                let restoredEq;
                // 【傀儡】装備カードが傀儡で奪ったものの場合、元の持ち主の墓地へ返す
                const eqOwner =
                  eqCard.puppetOriginalOwner || eqCard.owner || target.side;
                const discard =
                  eqOwner === 'blue'
                    ? GameState.playerDiscard
                    : GameState.enemyDiscard;
                const eqMaster = CARD_MASTER.find(
                  (m) => m.id === (eqCard.baseId || eqCard.id)
                );
                if (eqMaster) {
                  restoredEq = JSON.parse(JSON.stringify(eqMaster));
                  restoredEq.uid = eqCard.uid;
                  restoredEq.owner = eqOwner;
                  restoredEq.baseId = eqCard.baseId || eqCard.id;
                  if (eqCard.isPremium !== undefined)
                    restoredEq.isPremium = eqCard.isPremium;
                  if (eqCard.isShine !== undefined)
                    restoredEq.isShine = eqCard.isShine;
                  restoredEq.basePower = restoredEq.power;
                  restoredEq.currentPower = restoredEq.power;
                } else {
                  restoredEq = { ...eqCard };
                  if (restoredEq.puppetOriginalOwner)
                    delete restoredEq.puppetOriginalOwner;
                }
                if (!restoredEq.isToken) {
                  discard.push(restoredEq);
                }
              }
              deadCard.equippedCards = [];
              updateDeckDisplay(target.side);
            }

            if (deadCard.unionMaterials && deadCard.unionMaterials.length > 0) {
              for (const matCard of deadCard.unionMaterials) {
                let restoredMat;
                // 【傀儡対応】合体素材に puppetOriginalOwner がある場合は元の持ち主の墓地に返却
                const matOwner =
                  matCard.puppetOriginalOwner || matCard.owner || target.side;
                const discard =
                  matOwner === 'blue'
                    ? GameState.playerDiscard
                    : GameState.enemyDiscard;
                const matMaster = CARD_MASTER.find(
                  (m) => m.id === (matCard.baseId || matCard.id)
                );
                if (matMaster) {
                  restoredMat = JSON.parse(JSON.stringify(matMaster));
                  restoredMat.uid = matCard.uid;
                  restoredMat.owner = matOwner;
                  restoredMat.baseId = matCard.baseId || matCard.id;
                  if (matCard.isPremium !== undefined)
                    restoredMat.isPremium = matCard.isPremium;
                  if (matCard.isShine !== undefined)
                    restoredMat.isShine = matCard.isShine;
                  restoredMat.basePower = restoredMat.power;
                  restoredMat.currentPower = restoredMat.power;
                } else {
                  restoredMat = { ...matCard };
                }
                if (restoredMat.puppetOriginalOwner)
                  delete restoredMat.puppetOriginalOwner;
                if (!restoredMat.isToken) {
                  discard.push(restoredMat);
                }
              }
              deadCard.unionMaterials = [];
              updateDeckDisplay(target.side);
            }

            if (deadCard.originalRevertTarget) {
              const rvTarget = deadCard.originalRevertTarget;
              // 【傀儡対応】石化された元カードに puppetOriginalOwner がある場合は元の持ち主の墓地に返却
              const rvOwner = rvTarget.puppetOriginalOwner || target.side;
              const discard =
                rvOwner === 'blue'
                  ? GameState.playerDiscard
                  : GameState.enemyDiscard;
              const masterData = CARD_MASTER.find(
                (m) => m.id === (rvTarget.baseId || rvTarget.id)
              );
              let restoredCard;
              if (masterData) {
                restoredCard = JSON.parse(JSON.stringify(masterData));
                restoredCard.uid = rvTarget.uid;
                restoredCard.owner = rvOwner;
                restoredCard.baseId = rvTarget.baseId || rvTarget.id;
                if (rvTarget.isPremium !== undefined)
                  restoredCard.isPremium = rvTarget.isPremium;
                if (rvTarget.isShine !== undefined)
                  restoredCard.isShine = rvTarget.isShine;
                restoredCard.basePower = restoredCard.power;
                restoredCard.currentPower = restoredCard.power;
              } else {
                restoredCard = { ...rvTarget };
                restoredCard.equippedCards = [];
              }
              if (restoredCard.puppetOriginalOwner)
                delete restoredCard.puppetOriginalOwner;
              if (!restoredCard.isToken) {
                discard.push(restoredCard);
              }
              updateDeckDisplay(rvOwner);
            } else if (!deadCard.isToken) {
              // 【傀儡】傀儡スキルで奪ったカードは元の持ち主の墓地へ返す
              const deadOwner = deadCard.puppetOriginalOwner || target.side;
              const discard =
                deadOwner === 'blue'
                  ? GameState.playerDiscard
                  : GameState.enemyDiscard;

              const masterData = CARD_MASTER.find(
                (m) => m.id === (deadCard.baseId || deadCard.id)
              );
              let restoredCard;
              if (masterData) {
                restoredCard = JSON.parse(JSON.stringify(masterData));
                restoredCard.uid = deadCard.uid;
                restoredCard.owner = deadOwner;
                restoredCard.baseId = deadCard.baseId || deadCard.id;
                if (deadCard.isPremium !== undefined)
                  restoredCard.isPremium = deadCard.isPremium;
                if (deadCard.isShine !== undefined)
                  restoredCard.isShine = deadCard.isShine;
                restoredCard.basePower = restoredCard.power;
                restoredCard.currentPower = restoredCard.power;
              } else {
                restoredCard = { ...deadCard };
                if ('basePower' in restoredCard)
                  restoredCard.power = restoredCard.basePower;
                restoredCard.currentPower = restoredCard.power;
                restoredCard.skills = [];
                if (restoredCard.puppetOriginalOwner)
                  delete restoredCard.puppetOriginalOwner;
              }

              discard.push(restoredCard);
              updateDeckDisplay(deadOwner);
            }
            board[target.lane] = null;

            // アニメーション用クラスのクリーンアップ
            const cell = document.querySelector(
              `#${sidePrefix}-lanes .cell[data-lane="${target.lane}"]`
            );
            if (cell) {
              const cardEl = cell.querySelector('.card');
              if (cardEl) {
                cardEl.classList.remove('anim-shake');
              }
            }
          }
        }

        renderBoard();
        break;
      }
    }
  }

  // 全てのアニメーションが完了するのを確実に待つためのバッファ
  await sleep(600);
}
