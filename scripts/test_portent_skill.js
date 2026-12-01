/**
 * 「凶兆（portent）」スキルの増減仕様・反転相互作用・保護仕様・AI判定のユニットテスト
 * 実行コマンド: node scripts/test_portent_skill.js
 */

// Node.js 環境用モックの定義（モジュール読み込み前）
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, val) => storage.set(key, String(val)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/' };
globalThis.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  createElement: () => ({
    style: {},
    classList: { add: () => {}, remove: () => {} },
  }),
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
  addEventListener() {}
  removeEventListener() {}
};

const {
  applyActiveSkillLogic,
  PORTENT_THRESHOLD_HP,
  processDestructionTriggers,
} = await import('../src/game/engine.js');
const { SKILLS } = await import('../src/utils/constants/skills.js');
const { canResolveStandaloneSkill, isImmediatelySelfDestructiveOnPlay } =
  await import('../src/game/ai_easy.js');
const { simulateMove } = await import('../src/game/ai_normal.js');
const { GameState } = await import('../src/state/gameState.js');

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
 * テスト用の最小バトル状態オブジェクトを生成する。
 *
 * @param {object} [overrides={}] - 上書きする状態プロパティ
 * @returns {object} テスト用バトル状態オブジェクト
 */
function createTestState(overrides = {}) {
  return {
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerHand: [],
    enemyHand: [],
    playerDeck: [],
    enemyDeck: [],
    playerDiscard: [],
    enemyDiscard: [],
    playerHP: 20,
    enemyHP: 20,
    playerMaxHP: 20,
    enemyMaxHP: 20,
    playerSP: 0,
    enemySP: 0,
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
    valkyriaGuardBlue: 0,
    valkyriaGuardRed: 0,
    ...overrides,
  };
}

/**
 * テスト用の凶兆カードオブジェクトを生成する。
 *
 * @param {number} [power=0] - カードの初期パワー
 * @param {'blue'|'red'} [owner='blue'] - 所有陣営
 * @returns {object} 凶兆カードオブジェクト
 */
function createPortentCard(power = 0, owner = 'blue') {
  return {
    id: 'jason',
    baseId: 'jason',
    name: '不吉な殺人鬼',
    owner,
    power,
    basePower: power,
    currentPower: power,
    skills: [{ id: 'portent' }],
  };
}

/**
 * テスト用の反転（reverse）カードオブジェクトを生成する。
 *
 * @param {'blue'|'red'} [owner='red'] - 所有陣営
 * @returns {object} 反転カードオブジェクト
 */
function createReverseCard(owner = 'red') {
  return {
    id: 'test_reverse',
    baseId: 'test_reverse',
    name: '反転テストカード',
    owner,
    power: 5,
    basePower: 5,
    currentPower: 5,
    skills: [{ id: 'reverse' }],
  };
}

console.log('=== 1. 基本仕様（HPと基準値13との差分による増減） ===');
{
  assert(
    PORTENT_THRESHOLD_HP === 13,
    `PORTENT_THRESHOLD_HP が 13 であること (actual: ${PORTENT_THRESHOLD_HP})`
  );

  // HP = 20 -> 13 - 20 = -7 (素パワー0)
  {
    const card = createPortentCard(0, 'blue');
    const state = createTestState({
      playerHP: 20,
      playerBoard: [card, null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    const powerEv = events.find((e) => e.type === 'power_change');
    const destroyEv = events.find((e) => e.type === 'destroy_cards');
    assert(
      card.currentPower === -7,
      `HP=20・素パワー0: 13-20=-7 により currentPower が -7 になること (actual: ${card.currentPower})`
    );
    assert(
      powerEv !== undefined &&
        powerEv.amount === -7 &&
        powerEv.source === 'portent' &&
        powerEv.isReversed === false,
      'HP=20: power_change イベント (amount: -7, source: portent, isReversed: false) が発行されること'
    );
    assert(
      destroyEv !== undefined && state.playerBoard[0] === null,
      'HP=20・素パワー0: パワー-7により destroy_cards イベント発行および盤面から除去されること'
    );
  }

  // HP = 20 -> 13 - 20 = -7 (バフ済みパワー10 -> 3で生存)
  {
    const card = createPortentCard(10, 'blue');
    const state = createTestState({
      playerHP: 20,
      playerBoard: [card, null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    assert(
      card.currentPower === 3,
      `HP=20・パワー10: 10 + (-7) = 3 となること (actual: ${card.currentPower})`
    );
    processDestructionTriggers(state, []);
    assert(
      state.playerBoard[0] === card,
      'HP=20・パワー10: パワー3で盤面に残ること'
    );
  }

  // HP = 20 -> 13 - 20 = -7 (パワー7 -> 0で破壊)
  {
    const card = createPortentCard(7, 'blue');
    const state = createTestState({
      playerHP: 20,
      playerBoard: [card, null, null],
    });
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, []);
    assert(
      card.currentPower === 0,
      `HP=20・パワー7: 7 + (-7) = 0 となること (actual: ${card.currentPower})`
    );
    processDestructionTriggers(state, []);
    assert(
      state.playerBoard[0] === null,
      'HP=20・パワー7: パワー0のため破壊されること'
    );
  }

  // HP = 10 -> 13 - 10 = +3 (素パワー0 -> 3で生存)
  {
    const card = createPortentCard(0, 'blue');
    const state = createTestState({
      playerHP: 10,
      playerBoard: [card, null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    assert(
      card.currentPower === 3,
      `HP=10・素パワー0: 13-10=+3 により currentPower が 3 になること (actual: ${card.currentPower})`
    );
    assert(
      events.length === 1 &&
        events[0].type === 'power_change' &&
        events[0].amount === 3 &&
        events[0].source === 'portent' &&
        events[0].isReversed === false,
      'HP=10: power_change イベント (amount: +3, source: portent, isReversed: false) が発行されること'
    );
    processDestructionTriggers(state, []);
    assert(
      state.playerBoard[0] === card,
      'HP=10・素パワー0: パワー3で盤面に残ること'
    );
  }

  // HP = 13 -> 13 - 13 = 0 (変動なし)
  {
    const card = createPortentCard(5, 'blue');
    const state = createTestState({
      playerHP: 13,
      playerBoard: [card, null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    assert(
      card.currentPower === 5,
      `HP=13・パワー5: 変動せず 5 のままであること (actual: ${card.currentPower})`
    );
    assert(events.length === 0, 'HP=13: 差分0のためイベントが発行されないこと');
  }

  // 赤陣営 (owner = 'red') の enemyHP 参照および境界値 (HP=30, HP=0)
  {
    const redCardHigh = createPortentCard(20, 'red');
    const stateHigh = createTestState({
      playerHP: 5,
      enemyHP: 30,
      enemyBoard: [null, redCardHigh, null],
    });
    const eventsHigh = [];
    applyActiveSkillLogic(stateHigh, 'red', 1, 'portent', 0, eventsHigh);
    assert(
      redCardHigh.currentPower === 3 && eventsHigh[0]?.amount === -17,
      `赤陣営 HP=30・パワー20: enemyHPを参照し 13-30=-17 でパワー3になること (actual: ${redCardHigh.currentPower})`
    );

    const redCardZero = createPortentCard(0, 'red');
    const stateZero = createTestState({
      playerHP: 20,
      enemyHP: 0,
      enemyBoard: [null, redCardZero, null],
    });
    const eventsZero = [];
    applyActiveSkillLogic(stateZero, 'red', 1, 'portent', 0, eventsZero);
    assert(
      redCardZero.currentPower === 13 && eventsZero[0]?.amount === 13,
      `赤陣営 HP=0・パワー0: 13-0=+13 でパワー13になること (actual: ${redCardZero.currentPower})`
    );
  }
}

console.log('\n=== 2. 反転（reverse）スキルとの相互作用 ===');
{
  // HP = 20 + 反転 -> -7 が反転して +7
  {
    const card = createPortentCard(0, 'blue');
    const state = createTestState({
      playerHP: 20,
      playerBoard: [card, null, null],
      enemyBoard: [createReverseCard('red'), null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    assert(
      card.currentPower === 7,
      `HP=20 + 反転: -7 が反転して +7 になること (actual: ${card.currentPower})`
    );
    assert(
      events.length === 1 &&
        events[0].amount === 7 &&
        events[0].isReversed === true,
      'HP=20 + 反転: isReversed=true, amount=+7 のイベントが発行されること'
    );
  }

  // HP = 10 + 反転 -> +3 が反転して -3
  {
    const card = createPortentCard(0, 'blue');
    const state = createTestState({
      playerHP: 10,
      playerBoard: [card, null, null],
      enemyBoard: [createReverseCard('red'), null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    const powerEv = events.find((e) => e.type === 'power_change');
    const destroyEv = events.find((e) => e.type === 'destroy_cards');
    assert(
      card.currentPower === -3,
      `HP=10 + 反転: +3 が反転して -3 になること (actual: ${card.currentPower})`
    );
    assert(
      powerEv !== undefined &&
        powerEv.amount === -3 &&
        powerEv.source === 'portent' &&
        powerEv.isReversed === true,
      'HP=10 + 反転: isReversed=true, amount=-3 の power_change イベントが発行されること'
    );
    assert(
      destroyEv !== undefined && state.playerBoard[0] === null,
      'HP=10 + 反転・素パワー0: パワー-3により destroy_cards イベント発行および盤面から除去されること'
    );
  }

  // HP = 13 + 反転 -> 差分0のため変動なし
  {
    const card = createPortentCard(5, 'blue');
    const state = createTestState({
      playerHP: 13,
      playerBoard: [card, null, null],
      enemyBoard: [createReverseCard('red'), null, null],
    });
    const events = [];
    applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, events);

    assert(
      card.currentPower === 5 && events.length === 0,
      'HP=13 + 反転: 差分0のため変動もイベント発行もされないこと'
    );
  }
}

console.log('\n=== 3. スキル解決中保護（isSkillResolving）との整合 ===');
{
  const card = createPortentCard(0, 'blue');
  card.isSkillResolving = true;
  const state = createTestState({
    playerHP: 20,
    playerBoard: [card, null, null],
  });
  applyActiveSkillLogic(state, 'blue', 0, 'portent', 0, []);
  processDestructionTriggers(state, []);
  assert(
    state.playerBoard[0] === card && card.currentPower === -7,
    '解決中(isSkillResolving=true)はパワー-7でも途中破壊されず残ること'
  );

  // 後続バフでパワー+10されれば3となり、保護解除後も生存する
  applyActiveSkillLogic(state, 'blue', 0, 'buff', 10, []);
  card.isSkillResolving = false;
  processDestructionTriggers(state, []);
  assert(
    state.playerBoard[0] === card && card.currentPower === 3,
    '解決中の後続バフ(+10)でパワー3となれば保護解除後も生存すること'
  );
}

console.log('\n=== 4. 初級AI（ai_easy.js）の凶兆自壊判定 ===');
{
  const jason = createPortentCard(0, 'red');

  // HP = 20（反転なし）-> 自壊するため不発/自壊扱い
  const stateHp20 = createTestState({ enemyHP: 20 });
  assert(
    canResolveStandaloneSkill(jason, 'portent', stateHp20, 'red') === false &&
      isImmediatelySelfDestructiveOnPlay(jason, 'red', stateHp20) === true,
    '初級AI HP=20(反転なし): パワー0凶兆カードは即自壊と判定されること'
  );

  // HP = 13（反転なし）-> 自壊するため不発/自壊扱い
  const stateHp13 = createTestState({ enemyHP: 13 });
  assert(
    canResolveStandaloneSkill(jason, 'portent', stateHp13, 'red') === false &&
      isImmediatelySelfDestructiveOnPlay(jason, 'red', stateHp13) === true,
    '初級AI HP=13(反転なし): パワー0凶兆カードは即自壊と判定されること'
  );

  // HP = 10（反転なし）-> パワー3で残るため有効
  const stateHp10 = createTestState({ enemyHP: 10 });
  assert(
    canResolveStandaloneSkill(jason, 'portent', stateHp10, 'red') === true &&
      isImmediatelySelfDestructiveOnPlay(jason, 'red', stateHp10) === false,
    '初級AI HP=10(反転なし): パワー0凶兆カードは有効と判定されること'
  );

  // HP = 20（反転あり）-> パワー7で残るため有効
  const stateHp20Rev = createTestState({
    enemyHP: 20,
    playerBoard: [createReverseCard('blue'), null, null],
  });
  assert(
    canResolveStandaloneSkill(jason, 'portent', stateHp20Rev, 'red') === true &&
      isImmediatelySelfDestructiveOnPlay(jason, 'red', stateHp20Rev) === false,
    '初級AI HP=20(反転あり): パワー0凶兆カードは有効と判定されること'
  );

  // HP = 10（反転あり）-> パワー-3で自壊するため無効
  const stateHp10Rev = createTestState({
    enemyHP: 10,
    playerBoard: [createReverseCard('blue'), null, null],
  });
  assert(
    canResolveStandaloneSkill(jason, 'portent', stateHp10Rev, 'red') ===
      false &&
      isImmediatelySelfDestructiveOnPlay(jason, 'red', stateHp10Rev) === true,
    '初級AI HP=10(反転あり): パワー0凶兆カードは即自壊と判定されること'
  );
}

console.log('\n=== 5. 通常AI（simulateMove）の武装＋凶兆シミュレーション ===');
{
  const savedTurn = GameState.turnCount;
  const savedFirst = GameState.firstPlayer;
  const savedExtra = GameState.extraTurnCount;
  const savedPlayerHP = GameState.playerHP;
  const savedEnemyHP = GameState.enemyHP;
  const savedPlayerDeck = GameState.playerDeck;
  const savedEnemyDeck = GameState.enemyDeck;
  const savedPlayerDiscard = GameState.playerDiscard;
  const savedEnemyDiscard = GameState.enemyDiscard;
  const savedPlayerHand = GameState.playerHand;
  const savedEnemyHand = GameState.enemyHand;
  const savedPlayerBoard = GameState.playerBoard;
  const savedEnemyBoard = GameState.enemyBoard;
  const savedPlayerSealed = GameState.playerSealedLanes;
  const savedEnemySealed = GameState.enemySealedLanes;

  try {
    GameState.turnCount = 3;
    GameState.firstPlayer = 'blue';
    // 追加ターンで戦闘をスキップし、装備合体直後の盤面状態を直接検証する
    GameState.extraTurnCount = 1;
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerDeck = [];
    GameState.enemyDeck = [];
    GameState.playerDiscard = [];
    GameState.enemyDiscard = [];
    GameState.playerHand = [];
    GameState.playerBoard = [null, null, null];
    GameState.playerSealedLanes = [0, 0, 0];
    GameState.enemySealedLanes = [0, 0, 0];

    // パワー5の武装カード + 不吉な殺人鬼 (HP=20 -> 5-7=-2 -> 即時破壊)
    const armCard5 = {
      id: 'test_arm_5',
      baseId: 'test_arm_5',
      name: '武装テスト5',
      owner: 'red',
      power: 5,
      basePower: 5,
      currentPower: 5,
      skills: [{ id: 'arm_self' }],
    };
    const handJason = [createPortentCard(0, 'red')];
    GameState.enemyHand = handJason;
    GameState.enemyBoard = [armCard5, null, null];

    const simDestroyed = simulateMove(
      0,
      0,
      handJason,
      [armCard5, null, null],
      [null, null, null],
      20,
      false,
      0
    );
    assert(
      simDestroyed !== null && simDestroyed.enemyBoard[0] === null,
      '通常AI simulateMove: HP=20でパワー5武装カードに凶兆を装備合体すると破壊(null)されること'
    );

    // パワー10の武装カード + 不吉な殺人鬼 (HP=20 -> 10-7=3 -> パワー3で生存)
    const armCard10 = {
      id: 'test_arm_10',
      baseId: 'test_arm_10',
      name: '武装テスト10',
      owner: 'red',
      power: 10,
      basePower: 10,
      currentPower: 10,
      skills: [{ id: 'arm_self' }],
    };
    GameState.enemyBoard = [armCard10, null, null];
    const simSurvived = simulateMove(
      0,
      0,
      handJason,
      [armCard10, null, null],
      [null, null, null],
      20,
      false,
      0
    );
    assert(
      simSurvived !== null &&
        simSurvived.enemyBoard[0] !== null &&
        simSurvived.enemyBoard[0].currentPower === 3,
      `通常AI simulateMove: HP=20でパワー10武装カードに凶兆を装備合体するとパワー3で残ること (actual: ${simSurvived?.enemyBoard?.[0]?.currentPower})`
    );
  } finally {
    GameState.turnCount = savedTurn;
    GameState.firstPlayer = savedFirst;
    GameState.extraTurnCount = savedExtra;
    GameState.playerHP = savedPlayerHP;
    GameState.enemyHP = savedEnemyHP;
    GameState.playerDeck = savedPlayerDeck;
    GameState.enemyDeck = savedEnemyDeck;
    GameState.playerDiscard = savedPlayerDiscard;
    GameState.enemyDiscard = savedEnemyDiscard;
    GameState.playerHand = savedPlayerHand;
    GameState.enemyHand = savedEnemyHand;
    GameState.playerBoard = savedPlayerBoard;
    GameState.enemyBoard = savedEnemyBoard;
    GameState.playerSealedLanes = savedPlayerSealed;
    GameState.enemySealedLanes = savedEnemySealed;
  }
}

console.log('\n=== 6. スキルマスタ説明文の整合性 ===');
{
  const desc = SKILLS.portent.desc();
  assert(
    SKILLS.portent.name === '凶兆',
    `SKILLS.portent.name が「凶兆」であること (actual: ${SKILLS.portent.name})`
  );
  assert(
    typeof desc === 'string' &&
      desc.includes('13') &&
      desc.includes('下回っている') &&
      desc.includes('上回っている') &&
      desc.includes('パワーを上げ') &&
      desc.includes('パワーを下げる'),
    `SKILLS.portent.desc() が増減両方を説明していること (actual: ${desc})`
  );
}

console.log(`\n結果: ${passedCount}件成功 / ${failedCount}件失敗`);
if (failedCount > 0) {
  process.exit(1);
}
