import { GameState } from '../state/gameState.js';
import {
  debugLog,
  getCardCurrentPower,
  getCardMaterialSlots,
  getSeededRandom,
  hasSkill,
  matchesAssembleTarget,
  matchesCardIds,
  matchesCardKeyword,
  matchesEvolveTarget,
  matchesInvokeTarget,
  matchesPuppetTarget,
  matchesResurrectTarget,
  matchesSummonTarget,
  shuffleArray,
} from '../utils/gameUtils.js';
import { simulateMove } from './ai_normal.js';
import { getValidSummonLanes } from './battle/index.js';
import {
  isReverseActive,
  isWatchActive,
  PORTENT_THRESHOLD_HP,
} from './engine.js';

/**
 * ミニカードバトル - 敵AIロジック（初級・ランダム版）
 */

/**
 * 初級難易度の意思決定
 * @return {Object} { index, lane, isOverwrite, useSkill }
 */
export function getEasyDecision() {
  // 全ての合法な移動パターンをリストアップ
  const allCandidates = [];
  const handIndices = [...Array(GameState.enemyHand.length).keys(), -1]; // 手札インデックス + パス

  for (let idx of handIndices) {
    const card = idx === -1 ? null : GameState.enemyHand[idx];
    const possibleLanes = [];

    if (idx === -1) {
      possibleLanes.push(-1);
    } else if (hasSkill(card, 'advent')) {
      // 「降臨」を持つカードは通常の手札プレイでは召喚不可
      continue;
    } else {
      const mySealedLanes = GameState.enemySealedLanes || [0, 0, 0];
      const emptyLanes = [0, 1, 2].filter(
        (l) => GameState.enemyBoard[l] === null && mySealedLanes[l] === 0
      );
      const occupiedLanes = [0, 1, 2].filter(
        (l) => GameState.enemyBoard[l] !== null && mySealedLanes[l] === 0
      );

      let validSpaces = [];
      if (hasSkill(card, 'legendary')) {
        validSpaces = [1].filter((l) => mySealedLanes[l] === 0);
      } else if (hasSkill(card, 'left_wing')) {
        validSpaces = [0].filter((l) => mySealedLanes[l] === 0);
      } else if (hasSkill(card, 'right_wing')) {
        validSpaces = [2].filter((l) => mySealedLanes[l] === 0);
      } else if (hasSkill(card, 'takeover')) {
        validSpaces = [...occupiedLanes];
      } else {
        // 空きを優先するが、空きがなければ上書きも候補
        if (emptyLanes.length > 0) {
          validSpaces = [...emptyLanes];
        } else {
          validSpaces = [0, 1, 2].filter((l) => mySealedLanes[l] === 0);
        }
      }

      // 1ターン目の制限 (先攻RED: 中央レーンのみ召喚可能。左翼・右翼との複合時は合法レーンなしとなる)
      if (GameState.turnCount === 1 && GameState.firstPlayer === 'red') {
        validSpaces = validSpaces.filter((l) => l === 1);
      }
      if (hasSkill(card, 'legendary')) {
        validSpaces = validSpaces.filter((l) => l === 1);
      }
      if (hasSkill(card, 'left_wing')) {
        validSpaces = validSpaces.filter((l) => l === 0);
      }
      if (hasSkill(card, 'right_wing')) {
        validSpaces = validSpaces.filter((l) => l === 2);
      }
      if (hasSkill(card, 'takeover')) {
        validSpaces = validSpaces.filter(
          (idx) => GameState.enemyBoard[idx] !== null
        );
      }
      if (hasSkill(card, 'challenge')) {
        validSpaces = validSpaces.filter(
          (idx) => GameState.playerBoard[idx] !== null
        );
      }

      validSpaces.forEach((l) => possibleLanes.push(l));
    }

    for (let lane of possibleLanes) {
      // シミュレーション実行
      const sim = simulateMove(
        idx,
        lane,
        GameState.enemyHand,
        GameState.enemyBoard,
        GameState.playerBoard,
        GameState.enemyHP,
        false,
        GameState.enemySP
      );
      // simulateMove が無効な結果を返した場合はスキップ
      if (!sim) continue;
      allCandidates.push({
        index: idx,
        lane: lane,
        isOverwrite: lane !== -1 && GameState.enemyBoard[lane] !== null,
        useSkill: false,
        enemyHP: sim.enemyHP,
        playerHP: sim.playerHP,
      });
    }
  }

  // --- 戦略的フィルタリング ---

  // 1. 速攻のリーサル (相手のHPを0にできるなら、それを選択)
  const lethalMoves = allCandidates.filter((c) => c.playerHP <= 0);
  if (lethalMoves.length > 0) {
    debugLog('Easy AI: Lethal detected!');
    return lethalMoves[Math.floor(getSeededRandom() * lethalMoves.length)];
  }

  // 2. 自滅回避 (自分のHPが0になる移動を除外)
  // ただし、全ての移動が自滅なら仕方ないのでそのまま
  let safeCandidates = allCandidates.filter((c) => c.enemyHP > 0);
  if (safeCandidates.length === 0) safeCandidates = allCandidates;

  // 3. リーサル回避 (パスをすると自分が死ぬ場合、生き残れる移動を優先)
  const passMove = safeCandidates.find((c) => c.index === -1);
  if (passMove && passMove.enemyHP <= 0) {
    const survivalMoves = safeCandidates.filter((c) => c.enemyHP > 0);
    if (survivalMoves.length > 0) {
      debugLog('Easy AI: Survival move prioritized!');
      return survivalMoves[
        Math.floor(getSeededRandom() * survivalMoves.length)
      ];
    }
  }

  // 4. 通常のランダム決定（安全な候補から選択）
  // パス以外の有効な行動（手札を出す）が存在するなら、必ずそれを選択する（手札があるのにパスはしない）
  let playMoves = safeCandidates.filter((c) => c.index !== -1);

  // 【追加】初級AIでも、手札から「虚空（token_void）」を出すことや、
  // パワー0かつ味方不在で出現後即座に自壊するカード（味方不在時のレイジ等）は避ける
  const viablePlayMoves = playMoves.filter((c) => {
    const card = GameState.enemyHand[c.index];
    if (!card) return false;
    if (card.id === 'token_void' || card.baseId === 'token_void') return false;
    // 味方が不在の状況で、出現後即座に自壊して盤面やHPに一切寄与しないカード（味方不在時のレイジ等）は除外
    if (
      !GameState.enemyBoard.some((b) => b !== null) &&
      isImmediatelySelfDestructiveOnPlay(card)
    ) {
      return false;
    }
    return true;
  });

  if (viablePlayMoves.length > 0) {
    playMoves = viablePlayMoves;
  } else {
    // 有効なプレイ候補がない（即自壊するカードしかない）場合は、無駄撃ちを避けてパスする
    playMoves = [];
  }

  if (playMoves.length > 0) {
    return playMoves[Math.floor(getSeededRandom() * playMoves.length)];
  }

  // もし有効な手札プレイがなければ、無駄撃ちを避けてパスを選択する
  const passMoveFinal = safeCandidates.find((c) => c.index === -1);
  if (passMoveFinal) {
    return passMoveFinal;
  }
  return safeCandidates[Math.floor(getSeededRandom() * safeCandidates.length)];
}

/**
 * 味方が不在の盤面でカードを手札からプレイした際、盤面・HP・手札・相手等に有効な効果を及ぼさず
 * 出現後即座に自壊（パワー0破壊ルール等による墓地送り）してしまう無駄なカードであるかを判定する。
 *
 * 【判定ロジック】
 * 1. 元々のパワーが1以上のカードは、ユニットとして盤面に残り戦闘できるため自壊しない（false）。
 * 2. 変身（metamorph）・複製（replicate）・自己強化（self_buff/growth/awake）等により
 *    自身がユニット化またはパワー上昇するカードは自壊しない（false）。
 * 3. パワー0であっても、味方がいない状況で発動して意味のある出現時スキル
 *    （選択肢、トークン配置・召喚、相手直接攻撃・弱体化、プレイヤーHP回復、リソース獲得等）
 *    を1つでも持っているカード（例:「森の祈り」「初級魔術」「ドラゴンファイア」「航空支援」「雷撃」等）は
 *    有効なアクションであるため除外しない（false）。
 * 4. 味方カードが存在して初めて効果を発揮するスキル（鼓舞、味方強化、味方回復、味方加護等）しか持たず、
 *    味方が0体では対象不在で不発となり、即座にパワー0で自壊するカード（例:「レイジ」や「虚空」等）のみ true を返す。
 * @param {Object|null|undefined} card - 判定対象のカードオブジェクト
 * @param {'red' | 'blue'} [owner='red'] - カードをプレイする陣営
 * @param {Object} [gameState=GameState] - 現在のゲームステート
 * @return {boolean} 味方不在時に即自壊して無駄になるカードであれば true、それ以外は false
 */
export function isImmediatelySelfDestructiveOnPlay(
  card,
  owner = 'red',
  gameState = GameState
) {
  if (!card) return false;

  // 元々のパワーが 1 以上のカードはユニットとして盤面に残るため自壊しない
  const originalPower =
    card.basePower !== undefined && card.basePower !== null
      ? card.basePower
      : card.power;
  if ((originalPower || 0) > 0) {
    return false;
  }

  // 自身を変身・複製・強化してユニット化またはパワー上昇するスキルを持つ場合は自壊しない
  if (
    hasSkill(card, 'metamorph') ||
    hasSkill(card, 'replicate') ||
    hasSkill(card, 'self_buff') ||
    hasSkill(card, 'growth') ||
    hasSkill(card, 'awake')
  ) {
    return false;
  }

  // 味方が不在でも盤面・プレイヤーHP・敵盤面・手札等に好影響を及ぼすスキル一覧
  const standaloneBeneficialSkills = [
    'choice', // 選択肢スキル（森の祈り、初級魔術、ドラゴンファイア、聖なるゴブレット等）
    'servant', // 使役（トークン配置）
    'ambush', // 奇襲（トークン配置＋即攻撃）
    'summon', // 召喚（追加ユニット召喚）
    'assemble', // 召集（デッキからの召喚）
    'invoke', // 招来（手札・場のカードを捨てて降臨カードを召喚）
    'evolve', // 覚醒（旧名: 進化。手札・場のカードを素材として捨てて特殊デッキから召喚。※TODO: 内部ID将来リネーム予定）
    'call', // 号令（デッキトップ召喚）
    'clone', // 分身（隣接分身配置）
    'resurrect', // 復活（自墓地配置）
    'puppet', // 傀儡（敵墓地配置）
    'forge', // 鍛造
    'reanimate', // 反魂
    'snipe', // 狙撃（敵ユニット/リーダー直接攻撃）
    'artillery', // 砲撃（全体攻撃）
    'toxic', // 有毒（正面のカードへ「腐食」状態を付与）
    'bind', // 拘束（敵足止め）
    'freeze', // 氷結（敵凍結）
    'silence', // 忘却（正面のカードの全能力無効）
    'oblivion', // 沈黙（お互いの場の全カードの全能力無効）
    'cull', // 選別（敵破壊）
    'execute', // 処刑（敵破壊）
    'dominate', // 支配（敵強奪）
    'burial', // 埋葬
    'decree', // 宣告
    'portent', // 凶兆
    'invade', // 侵略
    'heal', // 回復（プレイヤーHP回復）
    'draw', // ドロー
    'charge', // チャージ（SP増加）
    'convert', // 変換
    'explore', // 探索
    'leap', // 跳躍
    'seal', // 封印
  ];

  // 味方不在でも有効な出現時スキルを1つでも所持し、かつ現在の盤面・リソース状態で実際に解決可能であれば自壊（除外）対象としない
  const hasBeneficialSkill = standaloneBeneficialSkills.some(
    (skillId) =>
      hasSkill(card, skillId) &&
      canResolveStandaloneSkill(card, skillId, gameState, owner)
  );
  if (hasBeneficialSkill) {
    return false;
  }

  // choices 配列を直接持っている場合も安全のため除外対象としない
  if (Array.isArray(card.choices) && card.choices.length > 0) {
    return false;
  }

  // 上記のいずれにも該当しないパワー0カード（例: 味方対象の鼓舞しか持たない「レイジ」や「虚空」等）は
  // 味方不在時に出しても即自壊し盤面に何も残らないため true
  return true;
}

/**
 * 単独発動系スキル（号令、召集、召喚、復活、傀儡、有毒、沈黙、忘却等）が、現在のゲーム状況において
 * 実際に解決可能（対象となるカードが存在し、不発にならない）かどうかを判定する。
 * 実戦（skillLogic.js）の対象判定条件と同一ロジックで評価する。
 *
 * @param {Object} card - スキルを持つカードオブジェクト
 * @param {string} skillId - 判定対象のスキルID
 * @param {Object} [gameState=GameState] - 現在のゲームステート
 * @param {'red' | 'blue'} [owner='red'] - スキルを発動する陣営（'red': 敵AI, 'blue': プレイヤー）
 * @return {boolean} スキルが解決可能であれば true、対象不在で不発になる場合は false
 */
export function canResolveStandaloneSkill(
  card,
  skillId,
  gameState = GameState,
  owner = 'red'
) {
  if (!card || !skillId) return false;

  const skObj = Array.isArray(card.skills)
    ? card.skills.find((s) =>
        typeof s === 'string' ? s === skillId : s?.id === skillId
      )
    : null;
  const skillValue =
    typeof skObj === 'object' && skObj !== null ? skObj.value : undefined;

  // 陣営（owner）に応じたリソース参照の分離
  const isBlue = owner === 'blue';
  const myDeck = isBlue ? gameState.playerDeck : gameState.enemyDeck;
  const myHand = isBlue ? gameState.playerHand : gameState.enemyHand;
  const myDiscard = isBlue ? gameState.playerDiscard : gameState.enemyDiscard;
  const oppDiscard = isBlue ? gameState.enemyDiscard : gameState.playerDiscard;
  const myBoard = isBlue ? gameState.playerBoard : gameState.enemyBoard;
  const oppBoard = isBlue ? gameState.enemyBoard : gameState.playerBoard;
  const presentBoardCards = (myBoard || []).filter(Boolean);
  const presentBoardIds = presentBoardCards
    .flatMap((c) => [c.id, c.baseId])
    .filter(Boolean);

  switch (skillId) {
    case 'toxic':
      // 有毒（正面のカードを腐食状態にする）: 相手盤面に1枚でもカードが存在するか判定
      return (oppBoard || []).some(Boolean);

    case 'oblivion':
    case 'silence':
      // 沈黙（お互いの場の全カードの全能力無効）/ 忘却（正面のカードの全能力無効）:
      // 相手盤面に無効化対象となるスキルを持つカードが存在するか判定
      return (oppBoard || []).some(
        (target) =>
          target &&
          Array.isArray(target.skills) &&
          target.skills.some((skill) =>
            typeof skill === 'string' ? skill !== 'none' : skill?.id !== 'none'
          )
      );

    case 'call': {
      // 号令（デッキトップから召喚）: 監視発動時は召喚不可
      if (isWatchActive(gameState)) return false;
      // 自身のデッキトップに対象カードが存在するか判定
      const deck = myDeck || [];
      if (deck.length === 0) return false;
      const topCard = deck[deck.length - 1];
      if (!topCard) return false;

      const targetIds = Array.isArray(skObj?.targetIds)
        ? skObj.targetIds
        : skObj?.targetId
          ? [skObj.targetId]
          : [];
      const targetKeyword = skObj?.targetKeyword;

      if (targetIds.length > 0) {
        return matchesCardIds(topCard, targetIds);
      } else if (typeof targetKeyword === 'string' && targetKeyword) {
        return matchesCardKeyword(topCard, targetKeyword);
      } else if (skillValue !== undefined && skillValue !== null) {
        return (topCard.power || 0) <= skillValue;
      }
      return true;
    }

    case 'assemble': {
      // 召集（デッキ内から条件合致カードを召喚）: 監視発動時は召喚不可
      if (isWatchActive(gameState)) return false;
      // 自身のデッキ内に対象カードが存在するか判定
      const deck = myDeck || [];
      if (deck.length === 0) return false;

      const selfId = card.baseId || card.id;

      return deck.some((candidate) =>
        matchesAssembleTarget(candidate, skObj || { id: 'assemble' }, {
          selfId,
          presentBoardIds,
          presentBoardCards,
        })
      );
    }

    case 'summon': {
      // 召喚（手札から条件合致カードを召喚）: 自分以外の手札に対象カードが存在するか判定
      const hand = myHand || [];
      const selfId = card.baseId || card.id;

      return hand.some((hCard) => {
        if (!hCard || hCard === card) return false;
        return matchesSummonTarget(hCard, skObj || { id: 'summon' }, {
          selfId,
          presentBoardIds,
          presentBoardCards,
        });
      });
    }

    case 'invoke': {
      // 招来（手札・自陣カードを捨て、合計パワー以下の降臨カードを手札・山札から召喚）
      // 相手盤面に「監視（watch）」が存在する場合、デッキからの召喚は不可（手札からの召喚のみ可）
      const oppHasWatch = (oppBoard || []).some(
        (bCard) => bCard && hasSkill(bCard, 'watch')
      );
      const hand = (myHand || []).filter((hCard) => hCard && hCard !== card);
      const deck = myDeck || [];
      let maxTotalPower = getCardCurrentPower(card);
      for (const hCard of hand) {
        maxTotalPower += getCardCurrentPower(hCard);
      }
      for (const bCard of presentBoardCards) {
        maxTotalPower += getCardCurrentPower(bCard);
      }
      return (
        hand.some((hCard) => matchesInvokeTarget(hCard, maxTotalPower)) ||
        (!oppHasWatch &&
          deck.some((dCard) => matchesInvokeTarget(dCard, maxTotalPower)))
      );
    }

    case 'evolve': {
      // 進化（手札・自陣カードを素材として捨て、完全一致する特殊デッキカードを召喚）
      // 相手盤面に「監視（watch）」が存在する場合は自身の素材破棄では解除できないため不可
      const oppHasWatch = (oppBoard || []).some(
        (bCard) => bCard && hasSkill(bCard, 'watch')
      );
      if (oppHasWatch) return false;
      const myWatchCards = presentBoardCards.filter((bCard) =>
        hasSkill(bCard, 'watch')
      );
      const specialDeck = isBlue
        ? gameState?.playerSpecialDeck || []
        : gameState?.enemySpecialDeck || [];
      if (!Array.isArray(specialDeck) || specialDeck.length === 0) return false;
      const pool = [
        card,
        ...presentBoardCards,
        ...(myHand || []).filter((hCard) => hCard && hCard !== card),
      ];
      return specialDeck.some((spCard) => {
        const slots = getCardMaterialSlots(spCard);
        if (!slots || slots.length === 0 || slots.length > pool.length) {
          return false;
        }
        const chosen = [];
        const dfs = (startIdx) => {
          if (chosen.length === slots.length) {
            // 自陣盤面に監視カードがある場合、全ての監視カードを素材として捨て切る必要がある
            if (
              myWatchCards.length > 0 &&
              !myWatchCards.every((wCard) => chosen.includes(wCard))
            ) {
              return false;
            }
            return matchesEvolveTarget(spCard, chosen);
          }
          const remainNeeded = slots.length - chosen.length;
          for (let i = startIdx; i <= pool.length - remainNeeded; i++) {
            chosen.push(pool[i]);
            if (dfs(i + 1)) return true;
            chosen.pop();
          }
          return false;
        };
        return dfs(0);
      });
    }

    case 'resurrect': {
      // 復活（自墓地からカードを配置）: 自分の墓地に有効な対象カードが存在するか判定
      const discard = myDiscard || [];
      if (discard.length === 0) return false;

      return discard.some((dCard) =>
        matchesResurrectTarget(dCard, skObj || { id: 'resurrect' }, {
          presentBoardIds,
          presentBoardCards,
        })
      );
    }

    case 'puppet': {
      // 傀儡（相手墓地からカードを配置）: 相手の墓地に有効な対象カードが存在するか判定
      const oppDiscardCards = oppDiscard || [];
      if (oppDiscardCards.length === 0) return false;

      return oppDiscardCards.some((candidate) =>
        matchesPuppetTarget(candidate, skObj || { id: 'puppet' }, {
          presentBoardIds,
          presentBoardCards,
        })
      );
    }

    case 'portent': {
      // 凶兆（13 - 自分リーダーHP だけパワー増減、反転時は符号反転）:
      // 発動後のパワーが1以上となり場に残れる場合のみ有効と判定する
      const currentHp = isBlue
        ? (gameState?.playerHP ?? 0)
        : (gameState?.enemyHP ?? 0);
      const rawDiff = PORTENT_THRESHOLD_HP - currentHp;
      const effectiveDiff = isReverseActive(gameState) ? -rawDiff : rawDiff;
      return getCardCurrentPower(card) + effectiveDiff > 0;
    }

    default:
      // その他のスキル（選択肢、使役、奇襲、分身、回復、狙撃等）は外部カードの存在に依存せず実行可能
      return true;
  }
}

/**
 * 初級難易度（Easy AI）におけるトークンおよびスキル配置対象レーンの決定
 *
 * 【初級AIの配置方針】
 * 空きレーンが存在する場合は空きレーンを最優先でランダムに選択する。
 * 空きレーンが指定配置数に満たない場合は、空きレーンをすべて使い切った上で、
 * 既存カードが存在する埋まっているレーンからランダムに上書き先を選択する。
 *
 * @param {Array<number>} allLanes - 選択候補レーンの配列 (例: [0, 1, 2])
 * @param {'red' | 'blue'} [owner='red'] - 配置を行う陣営
 * @param {object|null} [_tokenCard=null] - 配置対象のカードまたはトークンオブジェクト
 * @param {number} [count=1] - 配置を決定するレーン数
 * @param {boolean} [canCancel=false] - キャンセル可否フラグ（空きレーン不足時に自陣を破壊せずキャンセルする）
 * @param {boolean} [_checkConstraints=true] - 制約チェックフラグ
 * @param {Array<object>} [_pendingSkills=[]] - 後続スキルリスト
 * @return {Array<number>} 決定されたレーンインデックス配列
 */
export function getEasyTokenLanes(
  allLanes,
  owner = 'red',
  _tokenCard = null,
  count = 1,
  canCancel = false,
  _checkConstraints = true,
  _pendingSkills = []
) {
  const board = owner === 'red' ? GameState.enemyBoard : GameState.playerBoard;
  const emptyLanes = allLanes.filter((l) => board[l] === null);

  if (emptyLanes.length >= count) {
    return shuffleArray(emptyLanes).slice(0, count);
  }

  // キャンセルが許可されている場合、味方カードの上書き自壊を避けるため空きレーンのみを使用する
  // （空きレーンが存在しない場合のみキャンセル＝空配列を返す）
  if (canCancel) {
    return shuffleArray(emptyLanes);
  }

  // キャンセル不可の場合のみ、空きレーンをすべて使い、不足分は埋まっているレーンからランダムに選ぶ
  const occupiedLanes = allLanes.filter((l) => board[l] !== null);
  return [...shuffleArray(emptyLanes), ...shuffleArray(occupiedLanes)].slice(
    0,
    count
  );
}

/**
 * 初級難易度（Easy AI）における誘発（trigger）スキルの最適手決定
 *
 * 【初級AIの誘発方針】
 * 手札にある誘発可能カードを先頭から走査し、召喚制約を満たすレーンのうち
 * 空きレーンが存在すればそこに即座に出し、空きがなければ召喚可能レーンの先頭に出す。
 * 複雑な盤面・未来シミュレーションは行わず、シンプルな初級用ヒューリスティックで決定する。
 *
 * @param {Array<object>} validTriggerCards - 手札にある召喚可能な誘発スキル所持カード群
 * @param {string} [owner='red'] - 誘発を行う陣営（AI側の 'red' のみ対応）
 * @return {{ cardIdx: number, laneIdx: number, score: number }|null} 最善手オブジェクト（配置不可時は null）
 */
export function getEasyTriggerMove(validTriggerCards, owner = 'red') {
  if (owner !== 'red' || !validTriggerCards || validTriggerCards.length === 0) {
    return null;
  }

  for (let i = 0; i < validTriggerCards.length; i++) {
    const card = validTriggerCards[i];
    const validLanes = getValidSummonLanes(owner, card);
    if (validLanes && validLanes.length > 0) {
      const emptyLane = validLanes.find(
        (l) => GameState.enemyBoard[l] === null
      );
      const lane = emptyLane !== undefined ? emptyLane : validLanes[0];
      const cardIdx = (GameState.enemyHand || []).indexOf(card);
      if (cardIdx !== -1) {
        return { cardIdx, laneIdx: lane, score: 0 };
      }
    }
  }

  return null;
}
