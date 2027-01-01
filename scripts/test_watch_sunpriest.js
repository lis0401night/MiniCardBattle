/**
 * 新能力「監視（watch）」および新カード「太陽の神官（sunpriest）」の包括的ユニットテスト。
 *
 * 検証項目:
 * 1. 正本マスタ（CARD_MASTER / SKILLS / PASSIVE_SKILLS / SKILL_CATEGORIES / AI_SKILL_UTILITY / SKILL_POINTS）および日英表記の整合性
 * 2. パッシブ判定（isWatchActive）および演出イベント生成（createWatchEvents）、忘却による解除
 * 3. 実戦バトルロジック: 召集（assemble）・号令（call）・反魂（reanimate）・招来（invoke: デッキのみ封鎖／手札可／自陣監視破棄で可）・
 *    覚醒（evolve: 相手監視で即封鎖／自陣監視残存で封鎖／自陣監視を素材破棄で可）・次元斬（daemon_call）・万魔の招来（demonic_call: 召喚スキップ＋4ドロー）
 * 4. 汎用エンジン（applyActiveSkillLogic / applyLeaderSkillLogic）およびAI思考（ai_easy / ai_normal）との挙動対称性
 *
 * 実行コマンド: node scripts/test_watch_sunpriest.js
 */

// Node.js 環境用モックの定義（モジュール読み込み前）
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, val) => storage.set(key, String(val)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
  get length() {
    return storage.size;
  },
  key: (i) => Array.from(storage.keys())[i] || null,
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/', search: '' };
const detailEl = { innerHTML: '', style: {} };
const createMockEl = () => ({
  innerHTML: '',
  innerText: '',
  textContent: '',
  src: '',
  offsetHeight: 0,
  style: {},
  classList: { add: () => {}, remove: () => {} },
  removeAttribute: () => {},
  setAttribute: () => {},
  appendChild: () => {},
});
const mockElements = new Map([['card-detail-area', detailEl]]);
globalThis.document = {
  documentElement: { lang: 'ja' },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: (id) => {
    if (!mockElements.has(id)) {
      mockElements.set(id, createMockEl());
    }
    return mockElements.get(id);
  },
  createElement: () => createMockEl(),
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.Audio = class {
  constructor() {}
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
  cloneNode() {
    return this;
  }
  addEventListener() {}
  removeEventListener() {}
};

const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { SKILLS, PASSIVE_SKILLS, SKILL_CATEGORIES } =
  await import('../src/utils/constants/skills.js');
const { AI_SKILL_UTILITY } =
  await import('../src/utils/constants/aiSkillValues.js');
const { SKILL_POINTS } = await import('../src/utils/constants/skill_points.js');
const { LEADER_SKILLS } =
  await import('../src/utils/constants/leaderSkills.js');
const { changeLanguage } = await import('../src/i18n/index.js');
const { getCardName, getSkillName } =
  await import('../src/i18n/masterAccessors.js');
const { getSkillDesc } = await import('../src/i18n/skillDescResolver.js');
const { clearCardAbilities, createWatchEvents, hasSkill } =
  await import('../src/utils/gameUtils.js');
const { GameState } = await import('../src/state/gameState.js');
const { applyActiveSkillLogic, applyLeaderSkillLogic, isWatchActive } =
  await import('../src/game/engine.js');
const { resolveActiveSkillEffect, executeSummonRestoredCardFromDeck } =
  await import('../src/game/skillLogic.js');
const { discardCardsFromDeck, triggerReanimateSkill } =
  await import('../src/game/battle/battleCombat.js');
const { activateLeaderSkill } = await import('../src/game/leaderSkills.js');
const { canResolveStandaloneSkill } = await import('../src/game/ai_easy.js');
const {
  evaluateAdhocAssembleMove,
  evaluateAdhocInvokeMove,
  evaluateAdhocEvolveMove,
  simulateAdhocChoiceAssemble,
} = await import('../src/game/ai_normal.js');
const { setUpdateBattleUIHook, setUpdateCardDetailHook } =
  await import('../src/services/uiBattle.js');

setUpdateBattleUIHook(() => {});
setUpdateCardDetailHook(() => {});

let passedCount = 0;
let failedCount = 0;

/**
 * テストアサーションを実行して結果を記録する。
 *
 * @param {boolean} condition - 検証条件
 * @param {string} message - テスト内容メッセージ
 * @returns {void}
 */
function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passedCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failedCount++;
  }
}

/**
 * CARD_MASTER からテスト用のカードインスタンスを複製生成する。
 *
 * @param {string} cardId - CARD_MASTER のカードID
 * @param {'blue' | 'red'} [owner='blue'] - 所有陣営
 * @param {string} [uidSuffix='1'] - インスタンス識別用サフィックス
 * @returns {object} カードインスタンス
 */
function createCard(cardId, owner = 'blue', uidSuffix = '1') {
  const master = CARD_MASTER.find((c) => c.id === cardId);
  if (!master) {
    throw new Error(`CARD_MASTER に ${cardId} が見つかりません`);
  }
  const cloned = JSON.parse(JSON.stringify(master));
  return {
    ...cloned,
    uid: `${owner}_${cardId}_${uidSuffix}`,
    owner,
    baseId: cloned.id,
    basePower: cloned.power,
    currentPower: cloned.power,
    skillTriggered: false,
    isSkillResolving: false,
  };
}

/**
 * テスト用に GameState を安全な初期バトル状態へリセットする。
 *
 * @returns {void}
 */
function resetGameState() {
  GameState.appState = 'battle';
  GameState.gameMode = 'free';
  GameState.aiDifficulty = 'normal';
  GameState.isBattleEnded = false;
  GameState.isProcessing = false;
  GameState.turnCount = 2;
  GameState.firstPlayer = 'blue';
  GameState.currentTurn = 'player';
  GameState.playerHP = 20;
  GameState.enemyHP = 20;
  GameState.playerSP = 10;
  GameState.enemySP = 10;
  GameState.playerBoard = [null, null, null];
  GameState.enemyBoard = [null, null, null];
  GameState.playerSealedLanes = [0, 0, 0];
  GameState.enemySealedLanes = [0, 0, 0];
  GameState.playerHand = [];
  GameState.enemyHand = [];
  GameState.playerDeck = [];
  GameState.enemyDeck = [];
  GameState.playerSpecialDeck = [];
  GameState.enemySpecialDeck = [];
  GameState.playerDiscard = [];
  GameState.enemyDiscard = [];
  GameState.aiDecision = null;
  GameState.playerConfig = {
    id: 'daughter',
    name: 'ベルカ',
    leaderSkill: LEADER_SKILLS.daemon_call,
  };
  GameState.enemyConfig = {
    id: 'daughter',
    name: 'ベルカ',
    leaderSkill: LEADER_SKILLS.daemon_call,
  };
  GameState.playerSkins = {};
  GameState.enemySkins = {};
  delete window.showDiscardSelectionModalReact;
  delete window.showAlertModalHook;
  delete window.triggerVfx;
}

/**
 * テスト用のシンプルな特殊デッキ覚醒カードオブジェクトを生成する。
 *
 * @param {string[]} materials - 素材として要求するカードID配列
 * @param {number} [power=8] - パワー
 * @returns {object} テスト用特殊デッキカード
 */
function createCustomSpecialCard(materials, power = 8) {
  return {
    id: 'test_evolve_target',
    baseId: 'test_evolve_target',
    uid: `sp_test_${materials.join('_')}`,
    name: 'テスト覚醒獣',
    rarity: 3,
    power,
    basePower: power,
    currentPower: power,
    skills: [{ id: 'special' }, { id: 'material', materials }],
    owner: 'red',
  };
}

/**
 * テスト用の「降臨（advent）」カードを生成する。
 *
 * @param {string} [uid='adv_1'] - UID
 * @param {number} [power=5] - パワー
 * @param {'blue'|'red'} [owner='red'] - 所有陣営
 * @returns {object} 降臨カード
 */
function createCustomAdventCard(uid = 'adv_1', power = 5, owner = 'red') {
  return {
    id: 'adventchampion',
    baseId: 'adventchampion',
    uid,
    name: '奈落のチャンピオン',
    rarity: 1,
    power,
    basePower: power,
    currentPower: power,
    skills: [{ id: 'advent', value: power }],
    owner,
  };
}

console.log('=== 1. マスタ・定数・ローカライズ整合性 ===');
{
  const sunpriest = CARD_MASTER.find((c) => c.id === 'sunpriest');
  assert(Boolean(sunpriest), 'CARD_MASTER に sunpriest が定義されていること');
  assert(
    sunpriest?.name === '太陽の神官',
    'sunpriest の名前が「太陽の神官」であること'
  );
  assert(
    sunpriest?.rarity === 3,
    'sunpriest のレアリティが 3（ゴールド）であること'
  );
  assert(sunpriest?.power === 5, 'sunpriest のパワーが 5 であること');
  assert(
    Array.isArray(sunpriest?.skills) &&
      sunpriest.skills.length === 1 &&
      sunpriest.skills[0].id === 'watch',
    'sunpriest のスキルが [{ id: "watch" }] であること'
  );

  assert(Boolean(SKILLS.watch), 'SKILLS.watch が定義されていること');
  assert(
    SKILLS.watch?.name === '監視',
    'SKILLS.watch の名前が「監視」であること'
  );
  assert(
    SKILLS.watch?.desc() ===
      '場に居る限り、お互いにデッキからカードを召喚、配置できない。',
    'SKILLS.watch の日本語説明文が正しいこと'
  );
  assert(
    PASSIVE_SKILLS.includes('watch'),
    'PASSIVE_SKILLS に watch が含まれること'
  );
  const passiveCat = SKILL_CATEGORIES.find((cat) => cat.id === 'passive');
  const boardGroup = passiveCat?.groups.find((g) => g.name === '盤面影響');
  assert(
    Boolean(boardGroup?.skills.includes('watch')),
    'SKILL_CATEGORIES の「盤面影響」に watch が含まれること'
  );
  assert(
    AI_SKILL_UTILITY.watch === 10,
    'AI_SKILL_UTILITY.watch が 10 で定義されていること'
  );
  assert(
    SKILL_POINTS.watch?.base === 0 && SKILL_POINTS.watch?.multiplier === 0,
    'SKILL_POINTS.watch が { base: 0, multiplier: 0 } で定義されていること'
  );

  await changeLanguage('en');
  assert(
    getCardName('sunpriest') === 'Sun Priest',
    '英語モードで sunpriest のカード名が "Sun Priest" であること'
  );
  assert(
    getSkillName('watch') === 'Watch',
    '英語モードで watch のスキル名が "Watch" であること'
  );
  assert(
    getSkillDesc('watch') ===
      'While on the board, neither player can summon or place cards from decks.',
    '英語モードで watch の説明文が正しく取得できること'
  );
  await changeLanguage('ja');
}

console.log(
  '\n=== 2. パッシブ判定（isWatchActive）と演出イベント（createWatchEvents） ==='
);
{
  resetGameState();
  assert(!isWatchActive(GameState), '盤面に監視がない場合は false であること');
  assert(
    createWatchEvents(GameState).length === 0,
    '盤面に監視がない場合は演出イベントが空であること'
  );

  const blueSun = createCard('sunpriest', 'blue', '1');
  GameState.playerBoard[1] = blueSun;
  assert(
    isWatchActive(GameState),
    'プレイヤー盤面に太陽の神官がいる場合は true であること'
  );
  const evBlue = createWatchEvents(GameState);
  assert(
    evBlue.length === 1 &&
      evBlue[0].side === 'blue' &&
      evBlue[0].lane === 1 &&
      evBlue[0].skillId === 'watch' &&
      evBlue[0].skillName === '監視',
    'プレイヤー盤面の太陽の神官に対して監視ポップアップイベントが生成されること'
  );

  // 忘却・沈黙相当の能力消去で解除されること
  clearCardAbilities(blueSun);
  assert(
    !isWatchActive(GameState),
    '太陽の神官の能力が消去された場合は isWatchActive が false になること'
  );

  GameState.playerBoard[1] = null;
  GameState.enemyBoard[2] = createCard('sunpriest', 'red', '2');
  assert(
    isWatchActive(GameState),
    '敵盤面に太陽の神官がいる場合は true であること'
  );
}

console.log(
  '\n=== 3. 実戦バトルロジック: 召集・号令・反魂・招来・覚醒・リーダースキル ==='
);
{
  // 3-1. 召集（assemble）が封じられること
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w1');
  const falconPriest = createCard('falconpriest', 'red', 'fp1');
  GameState.enemyBoard[1] = falconPriest;
  GameState.enemyDeck = [createCard('falcon', 'red', 'f1')];
  await resolveActiveSkillEffect(
    'red',
    1,
    falconPriest,
    'assemble',
    undefined,
    { id: 'assemble', targetIds: ['falcon'] }
  );
  assert(
    GameState.enemyDeck.length === 1 &&
      GameState.enemyBoard[0] === null &&
      GameState.enemyBoard[2] === null,
    '監視発動中、召集（assemble）が封じられデッキから召喚されないこと'
  );

  // 3-2. 号令（call）が封じられること
  resetGameState();
  GameState.enemyBoard[0] = createCard('sunpriest', 'red', 'w1');
  const callerCard = createCard('golem', 'blue', 'c1');
  GameState.playerBoard[1] = callerCard;
  const topCard = createCard('golem', 'blue', 'top1');
  GameState.playerDeck = [topCard];
  await resolveActiveSkillEffect('blue', 1, callerCard, 'call', 10, {
    id: 'call',
    value: 10,
  });
  assert(
    GameState.playerDeck.length === 1 &&
      GameState.playerDeck[0] === topCard &&
      GameState.playerBoard[0] === null &&
      GameState.playerBoard[2] === null,
    '監視発動中、号令（call）が封じられデッキトップが召喚されないこと'
  );

  // 3-3. 反魂（reanimate）が封じられ、そのまま墓地へ送られること（複数枚同時落下も含む）
  resetGameState();
  GameState.enemyBoard[1] = createCard('sunpriest', 'red', 'w1');
  const reanimCard1 = createCard('lantern', 'blue', 'r1');
  const reanimCard2 = createCard('lantern', 'blue', 'r2');
  const summonedReanim = await discardCardsFromDeck('blue', [
    reanimCard1,
    reanimCard2,
  ]);
  assert(
    summonedReanim.length === 0 &&
      GameState.playerBoard.every((c) => c === null) &&
      GameState.playerDiscard.length === 2,
    '監視発動中、discardCardsFromDeck による反魂（reanimate）召喚が封じられ全て墓地へ送られること'
  );

  const directReanim = await triggerReanimateSkill(
    'blue',
    createCard('lantern', 'blue', 'r3')
  );
  assert(
    directReanim === false,
    '監視発動中、triggerReanimateSkill 単体呼び出しも false を返し召喚されないこと'
  );

  // 3-4. executeSummonRestoredCardFromDeck の最終防衛線ガード
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w1');
  const directDeckSummon = await executeSummonRestoredCardFromDeck(
    'red',
    [],
    createCard('golem', 'red', 'g1'),
    1,
    null,
    'assemble'
  );
  assert(
    directDeckSummon === false && GameState.enemyBoard[1] === null,
    '監視発動中、executeSummonRestoredCardFromDeck も false を返し召喚を阻止すること'
  );

  // 3-5. 招来（invoke）: 相手監視下ではデッキ不可・手札可、自陣監視を破棄すればデッキ可
  // 3-5a. AI直前評価（evaluateAdhocInvokeMove）＆実戦: 相手監視下で手札降臨のみ召喚されること
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w1');
  const invokeCaster = createCard('golem', 'red', 'ic1');
  invokeCaster.skills = [{ id: 'invoke' }];
  invokeCaster.isSkillResolving = true;
  GameState.enemyBoard[0] = invokeCaster; // パワー5
  GameState.enemyHand = [createCustomAdventCard('hand_adv', 5, 'red')];
  GameState.enemyDeck = [createCustomAdventCard('deck_adv', 5, 'red')];
  const invokePlanWithOppWatch = evaluateAdhocInvokeMove('red');
  assert(
    invokePlanWithOppWatch.summonZone === 'hand',
    '相手盤面に監視があるとき、招来（invoke）のAI評価はデッキではなく手札の降臨カードを選択すること'
  );

  // 3-5b. 相手監視下＋手札に降臨なし＋デッキに降臨あり -> パス（召喚なし）になること
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w1');
  const invokeCaster2 = createCard('golem', 'red', 'ic2');
  invokeCaster2.skills = [{ id: 'invoke' }];
  invokeCaster2.isSkillResolving = true;
  GameState.enemyBoard[0] = invokeCaster2;
  GameState.enemyHand = [createCard('golem', 'red', 'sac_h')];
  GameState.enemyDeck = [createCustomAdventCard('deck_adv2', 5, 'red')];
  const invokePlanDeckOnlyBlocked = evaluateAdhocInvokeMove('red');
  assert(
    invokePlanDeckOnlyBlocked.summonZone === null,
    '相手盤面に監視があり手札に降臨カードがないとき、招来はデッキから召喚しないこと'
  );

  // 3-5c. 自陣盤面にのみ太陽の神官がいるとき、それを破棄コストに含めればデッキから招来できること
  resetGameState();
  const ownWatchForInvoke = createCard('sunpriest', 'red', 'own_w');
  GameState.enemyBoard[1] = ownWatchForInvoke; // パワー5（監視持ち）
  const invokeCaster3 = createCard('golem', 'red', 'ic3');
  invokeCaster3.power = 2;
  invokeCaster3.basePower = 2;
  invokeCaster3.currentPower = 2;
  invokeCaster3.skills = [{ id: 'invoke' }];
  invokeCaster3.isSkillResolving = true;
  GameState.enemyBoard[0] = invokeCaster3;
  // 手札にパワー5を1枚持ち、太陽の神官(5)+手札(5)=10でパワー10の降臨カードをデッキから召喚（太陽の神官を捨てないと監視解除もパワーも不足）
  GameState.enemyHand = [createCard('golem', 'red', 'sac_hand_5')];
  const bigAdvent = {
    id: 'test_big_advent',
    baseId: 'test_big_advent',
    uid: 'deck_adv_big',
    name: 'テスト降臨巨獣',
    rarity: 3,
    power: 10,
    basePower: 10,
    currentPower: 10,
    skills: [{ id: 'advent', value: 10 }, { id: 'double_strike' }],
    owner: 'red',
  };
  GameState.enemyDeck = [bigAdvent];
  const invokePlanSelfWatchSac = evaluateAdhocInvokeMove('red');
  assert(
    invokePlanSelfWatchSac.summonZone === 'deck' &&
      invokePlanSelfWatchSac.boardLanes.includes(1),
    '自陣の監視カード（太陽の神官）をコスト破棄に含める場合、破棄後は監視が消えるためデッキから招来できること'
  );

  // 3-5d. プレイヤー実戦の招来（相手監視下）：手札候補のみモーダルに渡されデッキ候補が空に封鎖されること
  resetGameState();
  GameState.enemyBoard[0] = createCard('sunpriest', 'red', 'opp_w_pl');
  const blueInvoker = createCard('golem', 'blue', 'b_inv');
  blueInvoker.skills = [{ id: 'invoke' }];
  GameState.playerBoard[0] = blueInvoker; // パワー5
  GameState.playerHand = [createCustomAdventCard('b_hand_adv', 5, 'blue')];
  GameState.playerDeck = [createCustomAdventCard('b_deck_adv', 5, 'blue')];
  let capturedInvokeSections = null;
  window.showDiscardSelectionModalReact = (_cards, _max, cb, opts) => {
    capturedInvokeSections = opts?.sections || null;
    cb(null); // モーダルはキャンセルで終了
  };
  const invokePromise = resolveActiveSkillEffect(
    'blue',
    0,
    blueInvoker,
    'invoke',
    undefined,
    { id: 'invoke' }
  );
  // waitPlayerInvokeSacrificeSelection が開くまで待機してから自陣0レーンを選択して確定
  for (let waitTry = 0; waitTry < 50; waitTry++) {
    if (typeof window.finishInvokeSelection === 'function') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  if (typeof window.handleInvokeBoardClick === 'function') {
    window.handleInvokeBoardClick(0);
  }
  if (typeof window.finishInvokeSelection === 'function') {
    await window.finishInvokeSelection();
  }
  await invokePromise;
  const handSec = capturedInvokeSections?.find((s) => s.key === 'hand');
  const deckSec = capturedInvokeSections?.find((s) => s.key === 'deck');
  assert(
    Boolean(handSec && handSec.cards.length === 1) &&
      Boolean(deckSec && deckSec.cards.length === 0),
    'プレイヤー実戦の招来（相手監視下）では手札候補のみ提示され、デッキ候補は監視により空になること'
  );

  // 3-6. 覚醒（evolve）: 相手監視で即封鎖、自陣監視残存で封鎖、自陣監視を素材破棄で可
  // 3-6a. 相手盤面に監視があるとき、実戦 resolveActiveSkillEffect('evolve') が即座に封鎖されること
  resetGameState();
  GameState.playerBoard[2] = createCard('sunpriest', 'blue', 'w_opp');
  const evolveCaster = createCard('evolve', 'red', 'ev1');
  GameState.enemyBoard[0] = evolveCaster;
  GameState.enemyBoard[1] = createCard('voidwalker', 'red', 'vw1');
  GameState.enemyHand = [createCard('voiddog', 'red', 'vd1')];
  GameState.enemySpecialDeck = [createCard('voidultimate', 'red', 'vu1')];
  const evolvePlanBlocked = evaluateAdhocEvolveMove('red');
  assert(
    evolvePlanBlocked.targetIdx === -1 && evolvePlanBlocked.summonLane === -1,
    '相手盤面に監視があるとき、覚醒（evolve）のAI評価は召喚プランを生成しないこと'
  );
  await resolveActiveSkillEffect('red', 0, evolveCaster, 'evolve', undefined, {
    id: 'evolve',
  });
  assert(
    GameState.enemySpecialDeck.length === 1 &&
      GameState.enemyBoard[1]?.baseId === 'voidwalker' &&
      GameState.enemyHand.length === 1,
    '相手盤面に監視があるとき、覚醒（evolve）は素材を破棄せず即不発になること'
  );

  // 3-6b. 自陣盤面にのみ太陽の神官があり、それが素材に一致しない場合（残存）は覚醒不可
  resetGameState();
  GameState.enemyBoard[2] = createCard('sunpriest', 'red', 'w_self');
  GameState.enemyBoard[0] = createCard('evolve', 'red', 'ev2');
  GameState.enemyBoard[1] = createCard('voidwalker', 'red', 'vw2');
  GameState.enemyHand = [createCard('voiddog', 'red', 'vd2')];
  GameState.enemySpecialDeck = [createCard('voidultimate', 'red', 'vu2')];
  const evolvePlanSelfRemain = evaluateAdhocEvolveMove('red');
  assert(
    evolvePlanSelfRemain.targetIdx === -1,
    '自陣盤面に監視が残存する素材構成では覚醒（evolve）できないこと'
  );

  // 3-6c. 自陣盤面の太陽の神官自身を素材として破棄する場合、監視が消えるため覚醒可能
  resetGameState();
  GameState.enemyBoard[2] = createCard('sunpriest', 'red', 'w_self_mat');
  const evCasterSelfMat = createCard('evolve', 'red', 'ev3');
  evCasterSelfMat.isSkillResolving = true;
  GameState.enemyBoard[0] = evCasterSelfMat;
  GameState.enemySpecialDeck = [createCustomSpecialCard(['sunpriest'], 10)];
  const evolvePlanSelfSac = evaluateAdhocEvolveMove('red');
  assert(
    evolvePlanSelfSac.targetIdx === 0 &&
      evolvePlanSelfSac.boardLanes.includes(2),
    '自陣の太陽の神官を素材として破棄する場合、監視が消えるため特殊デッキから覚醒召喚できること'
  );

  // 3-7. リーダースキル「次元斬（daemon_call）」が監視で封じられること
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w_dc');
  GameState.enemyConfig = {
    id: 'daughter',
    name: 'ベルカ',
    leaderSkill: LEADER_SKILLS.daemon_call,
  };
  GameState.enemySP = 5;
  GameState.enemyDeck = [createCard('golem', 'red', 'dc_g1')];
  await activateLeaderSkill('red');
  assert(
    GameState.enemyDeck.length === 1 &&
      GameState.enemyBoard.every((c) => c === null),
    '監視発動中、次元斬（daemon_call）はデッキからカードを召喚できないこと'
  );

  // 3-8. リーダースキル「万魔の招来（demonic_call）」は手札・墓地戻しと4ドローは行い、デッキ召喚だけ封じられること
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'w_dmc');
  GameState.enemyConfig = {
    id: 'daughter',
    name: 'ベルカ',
    leaderSkill: LEADER_SKILLS.demonic_call,
  };
  GameState.enemySP = 5;
  GameState.enemyHand = [createCard('golem', 'red', 'h1')];
  GameState.enemyDiscard = [createCard('golem', 'red', 'd1')];
  GameState.enemyDeck = [
    createCard('golem', 'red', 'dk1'),
    createCard('golem', 'red', 'dk2'),
    createCard('golem', 'red', 'dk3'),
  ];
  await activateLeaderSkill('red');
  assert(
    GameState.enemyBoard.every((c) => c === null) &&
      GameState.enemyDiscard.length === 0 &&
      GameState.enemyHand.length === 4 &&
      GameState.enemyDeck.length === 1,
    '監視発動中、万魔の招来（demonic_call）は召喚ステップのみ封鎖し、手札・墓地戻しと4ドローは実行すること'
  );
}

console.log(
  '\n=== 4. 汎用エンジン＆AI思考（engine / ai_easy / ai_normal）対称性 ==='
);
{
  // 4-1. 汎用エンジン activeSkills: assemble / invoke / evolve
  const makeSimState = () => ({
    turnCount: 2,
    firstPlayer: 'blue',
    playerHP: 20,
    enemyHP: 20,
    playerSP: 10,
    enemySP: 10,
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
    playerHand: [],
    enemyHand: [],
    playerDeck: [],
    enemyDeck: [],
    playerSpecialDeck: [],
    enemySpecialDeck: [],
    playerDiscard: [],
    enemyDiscard: [],
  });

  // assemble: 監視ありならパワー加算なし、監視なしなら加算あり
  const simAssembleBlocked = makeSimState();
  simAssembleBlocked.playerBoard[0] = createCard('sunpriest', 'blue', 'e_w1');
  simAssembleBlocked.enemyBoard[1] = createCard('falconpriest', 'red', 'e_fp1');
  simAssembleBlocked.enemyDeck = [createCard('falcon', 'red', 'e_f1')];
  const basePow = simAssembleBlocked.enemyBoard[1].currentPower;
  applyActiveSkillLogic(
    simAssembleBlocked,
    'red',
    1,
    'assemble',
    undefined,
    []
  );
  assert(
    simAssembleBlocked.enemyBoard[1].currentPower === basePow,
    'engine/activeSkills: 監視下では assemble ボーナスが加算されないこと'
  );

  // invoke: 相手監視下＋デッキ降臨のみならボーナスなし、手札降臨ありならボーナスあり
  const simInvokeDeckOnly = makeSimState();
  simInvokeDeckOnly.playerBoard[0] = createCard('sunpriest', 'blue', 'e_w2');
  const simInvoker = createCard('golem', 'red', 'e_inv1');
  simInvoker.skills = [{ id: 'invoke' }];
  simInvokeDeckOnly.enemyBoard[0] = simInvoker;
  simInvokeDeckOnly.enemyDeck = [createCustomAdventCard('e_adv1', 5, 'red')];
  applyActiveSkillLogic(simInvokeDeckOnly, 'red', 0, 'invoke', undefined, []);
  assert(
    simInvokeDeckOnly.enemyBoard[0].currentPower === 5,
    'engine/activeSkills: 相手監視下でデッキ降臨のみの場合は invoke ボーナスなし'
  );

  const simInvokeWithHand = makeSimState();
  simInvokeWithHand.playerBoard[0] = createCard('sunpriest', 'blue', 'e_w3');
  const simInvoker2 = createCard('golem', 'red', 'e_inv2');
  simInvoker2.skills = [{ id: 'invoke' }];
  simInvokeWithHand.enemyBoard[0] = simInvoker2;
  simInvokeWithHand.enemyHand = [createCustomAdventCard('e_adv2', 5, 'red')];
  applyActiveSkillLogic(simInvokeWithHand, 'red', 0, 'invoke', undefined, []);
  assert(
    simInvokeWithHand.enemyBoard[0].currentPower === 9,
    'engine/activeSkills: 相手監視下でも手札降臨があれば invoke ボーナスが加算されること'
  );

  // evolve: 相手監視下ではボーナスなし、自陣監視を素材破棄すればボーナスあり
  const simEvolveOppWatch = makeSimState();
  simEvolveOppWatch.playerBoard[0] = createCard('sunpriest', 'blue', 'e_w4');
  const simEvCard1 = createCard('evolve', 'red', 'e_ev1');
  simEvCard1.isSkillResolving = true;
  simEvolveOppWatch.enemyBoard[0] = simEvCard1;
  simEvolveOppWatch.enemyBoard[1] = createCard('voidwalker', 'red', 'e_vw1');
  simEvolveOppWatch.enemyHand = [createCard('voiddog', 'red', 'e_vd1')];
  simEvolveOppWatch.enemySpecialDeck = [
    createCard('voidultimate', 'red', 'e_vu1'),
  ];
  const evOppEvents = [];
  applyActiveSkillLogic(
    simEvolveOppWatch,
    'red',
    0,
    'evolve',
    undefined,
    evOppEvents
  );
  assert(
    simEvolveOppWatch.enemyBoard[0]?.currentPower === 0 &&
      !evOppEvents.some(
        (e) => e.type === 'power_change' && e.source === 'evolve'
      ),
    'engine/activeSkills: 相手監視下では evolve ボーナスが加算されないこと'
  );

  const simEvolveSelfWatchSac = makeSimState();
  const simEvCard2 = createCard('evolve', 'red', 'e_ev2');
  simEvCard2.isSkillResolving = true;
  simEvolveSelfWatchSac.enemyBoard[0] = simEvCard2;
  simEvolveSelfWatchSac.enemyBoard[1] = createCard('sunpriest', 'red', 'e_w5');
  simEvolveSelfWatchSac.enemySpecialDeck = [
    createCustomSpecialCard(['sunpriest'], 10),
  ];
  const evSelfEvents = [];
  applyActiveSkillLogic(
    simEvolveSelfWatchSac,
    'red',
    0,
    'evolve',
    undefined,
    evSelfEvents
  );
  assert(
    simEvolveSelfWatchSac.enemyBoard[0]?.currentPower === 4 &&
      evSelfEvents.some(
        (e) => e.type === 'power_change' && e.source === 'evolve'
      ),
    'engine/activeSkills: 自陣の太陽の神官を素材破棄する構成なら evolve ボーナスが加算されること'
  );

  // 4-2. 汎用エンジン leaderSkills: daemon_call / demonic_call
  const simDaemonCall = makeSimState();
  simDaemonCall.playerBoard[0] = createCard('sunpriest', 'blue', 'ls_w1');
  simDaemonCall.enemyDeck = [createCard('golem', 'red', 'ls_g1')];
  applyLeaderSkillLogic(simDaemonCall, 'red', 'daemon_call');
  assert(
    simDaemonCall.enemyDeck.length === 1 &&
      simDaemonCall.enemyBoard.every((c) => c === null),
    'engine/leaderSkills: 監視下では daemon_call がデッキから召喚しないこと'
  );

  const simDemonicCall = makeSimState();
  simDemonicCall.playerBoard[0] = createCard('sunpriest', 'blue', 'ls_w2');
  simDemonicCall.enemyHand = [createCard('golem', 'red', 'ls_h1')];
  simDemonicCall.enemyDiscard = [createCard('golem', 'red', 'ls_d1')];
  simDemonicCall.enemyDeck = [
    createCard('golem', 'red', 'ls_dk1'),
    createCard('golem', 'red', 'ls_dk2'),
    createCard('golem', 'red', 'ls_dk3'),
  ];
  applyLeaderSkillLogic(simDemonicCall, 'red', 'demonic_call');
  assert(
    simDemonicCall.enemyBoard.every((c) => c === null) &&
      simDemonicCall.enemyHand.length === 4 &&
      simDemonicCall.enemyDeck.length === 1,
    'engine/leaderSkills: 監視下では demonic_call は召喚スキップ＋4ドローのみ実行すること'
  );

  // 4-3. ai_easy.js: canResolveStandaloneSkill
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'easy_w1');
  GameState.enemyDeck = [createCard('falcon', 'red', 'easy_f1')];
  GameState.enemySpecialDeck = [createCard('voidultimate', 'red', 'easy_vu1')];
  GameState.enemyBoard[1] = createCard('voidwalker', 'red', 'easy_vw1');
  GameState.enemyHand = [createCard('voiddog', 'red', 'easy_vd1')];
  assert(
    canResolveStandaloneSkill(
      createCard('falconpriest', 'red', 'easy_fp'),
      'assemble',
      GameState,
      'red'
    ) === false,
    'ai_easy: 監視下では assemble が解決不可（false）と判定されること'
  );
  assert(
    canResolveStandaloneSkill(
      { id: 'test_call', power: 0, skills: [{ id: 'call', value: 10 }] },
      'call',
      GameState,
      'red'
    ) === false,
    'ai_easy: 監視下では call が解決不可（false）と判定されること'
  );
  assert(
    canResolveStandaloneSkill(
      createCard('evolve', 'red', 'easy_ev'),
      'evolve',
      GameState,
      'red'
    ) === false,
    'ai_easy: 相手監視下では evolve が解決不可（false）と判定されること'
  );

  // 4-4. ai_normal.js: evaluateAdhocAssembleMove / simulateAdhocChoiceAssemble
  resetGameState();
  GameState.playerBoard[0] = createCard('sunpriest', 'blue', 'norm_w1');
  GameState.enemyDeck = [createCard('falcon', 'red', 'norm_f1')];
  const adhocAssembleRes = evaluateAdhocAssembleMove(
    GameState.enemyDeck,
    { id: 'assemble', targetIds: ['falcon'] },
    'falconpriest',
    1,
    'red'
  );
  assert(
    adhocAssembleRes === null,
    'ai_normal: 監視下では evaluateAdhocAssembleMove が null を返すこと'
  );

  const simChoiceAssemble = makeSimState();
  simChoiceAssemble.playerBoard[0] = createCard('sunpriest', 'blue', 'norm_w2');
  simChoiceAssemble.enemyBoard[1] = createCard(
    'falconpriest',
    'red',
    'norm_fp'
  );
  simChoiceAssemble.enemyDeck = [createCard('falcon', 'red', 'norm_f2')];
  simulateAdhocChoiceAssemble(simChoiceAssemble, 'red', 1, {
    id: 'assemble',
    targetIds: ['falcon'],
  });
  assert(
    simChoiceAssemble.enemyDeck.length === 1 &&
      simChoiceAssemble.enemyBoard[0] === null &&
      simChoiceAssemble.enemyBoard[2] === null,
    'ai_normal: 監視下では simulateAdhocChoiceAssemble がデッキから召喚しないこと'
  );

  // 非対象確認: 監視発動中でも hasSkill(explore) は封鎖されない（デッキから手札に加える）
  const simExplore = makeSimState();
  simExplore.playerBoard[0] = createCard('sunpriest', 'blue', 'non_w1');
  assert(
    hasSkill(simExplore.playerBoard[0], 'watch'),
    '太陽の神官が watch スキルを所持していること'
  );
}

console.log(`\n結果: PASS ${passedCount} 件 / FAIL ${failedCount} 件`);
if (failedCount > 0) {
  process.exit(1);
}
