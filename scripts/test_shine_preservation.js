/**
 * 防衛戦および全モードにおけるシャイン属性（isShine）保持・引き継ぎ回帰テスト
 * 実行コマンド: node scripts/test_shine_preservation.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Node.js 実行環境向け最小ブラウザモック（モジュール読み込み前）
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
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
globalThis.Audio = class MockAudio {
  constructor() {
    this.volume = 1;
    this.loop = false;
  }
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
  cloneNode() {
    return new MockAudio();
  }
  addEventListener() {}
  removeEventListener() {}
};

const { GameState } = await import('../src/state/gameState.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { ENEMY_DECKS } = await import('../src/utils/constants/enemy_decks.js');

const { checkIsShineActive } = await import('../src/utils/gameUtils.js');
const { generateDeck } = await import('../src/services/deck.js');
const { createUnionCard, restoreCardForDiscard } =
  await import('../src/game/battle/battleCombat.js');
const { quietDiscardCard } = await import('../src/game/engine/core.js');
const { applyActiveSkillLogic } =
  await import('../src/game/engine/activeSkills.js');
const { processDestructionTriggers } =
  await import('../src/game/engine/passiveSkills.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

/**
 * テスト条件を検証し、結果を集計・出力する。
 *
 * @param {boolean} condition - 検証条件
 * @param {string} description - テスト項目名
 * @returns {void}
 */
function assert(condition, description) {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${description}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${description}`);
  }
}

/**
 * マスタIDからテスト用のカードインスタンスを生成する。
 *
 * @param {string} cardId - CARD_MASTER のカードID
 * @param {Object} [overrides={}] - 上書きプロパティ
 * @returns {Object} カードオブジェクト
 */
function makeCard(cardId, overrides = {}) {
  const master = CARD_MASTER.find((m) => m.id === cardId);
  if (!master) {
    throw new Error(`CARD_MASTER に ${cardId} が見つかりません`);
  }
  return {
    ...JSON.parse(JSON.stringify(master)),
    baseId: master.id,
    uid: `test_${cardId}_${Math.random().toString(36).slice(2, 8)}`,
    basePower: master.power,
    currentPower: master.power,
    ...overrides,
  };
}

console.log('=== シャイン属性（isShine）保持・引き継ぎ回帰テスト ===\n');

// ------------------------------------------------------------
// 1. restoreCardForDiscard（墓地送り時の復元）検証
// ------------------------------------------------------------
console.log('--- 1. restoreCardForDiscard 検証 ---');
{
  // プレイヤー側では golem をシャインOFF、sniper をシャインON にしておく
  GameState.shineCards = ['sniper'];

  const enemyShineGolem = makeCard('golem', {
    owner: 'red',
    isPremium: true,
    isShine: true,
  });
  const { card: restoredEnemyShine, owner: restoredOwner1 } =
    restoreCardForDiscard(enemyShineGolem, 'red');
  assert(restoredOwner1 === 'red', '敵カードの返却先所有者が red であること');
  assert(
    restoredEnemyShine.isShine === true,
    '敵シャインカードが墓地復元後も isShine: true を保持すること'
  );
  assert(
    restoredEnemyShine.isPremium === true,
    '敵プレミアムカードが墓地復元後も isPremium: true を保持すること'
  );
  assert(
    checkIsShineActive(restoredEnemyShine) === true,
    '墓地復元後の敵シャインカードに対して checkIsShineActive が true を返すこと'
  );

  // 傀儡で奪った相手の非シャインカード（プレイヤーは sniper をシャインON）
  const puppetedEnemyNonShine = makeCard('sniper', {
    owner: 'blue',
    puppetOriginalOwner: 'red',
    isShine: false,
  });
  const { card: restoredPuppeted, owner: restoredOwner2 } =
    restoreCardForDiscard(puppetedEnemyNonShine, 'blue');
  assert(
    restoredOwner2 === 'red',
    '傀儡カードが元の所有者 red の墓地へ返却されること'
  );
  assert(
    restoredPuppeted.isShine === false,
    '傀儡カードの元の非シャイン属性（isShine: false）が維持されること'
  );
  // 元の所有者が非シャインのまま再度プレイヤーに奪われてもプレイヤーのシャイン設定へ化けない
  const rePuppeted = { ...restoredPuppeted, owner: 'blue' };
  assert(
    checkIsShineActive(rePuppeted) === false,
    '元の所有者が非シャインの傀儡カードは、プレイヤー側がシャインONでも非シャインのままであること'
  );

  // 相手の傀儡/オーバードライブで奪われたプレイヤーのシャインカード
  const playerShineSniper = makeCard('sniper', {
    owner: 'blue',
    isShine: true,
  });
  const { card: restoredPlayerShine } = restoreCardForDiscard(
    playerShineSniper,
    'blue'
  );
  const stolenByEnemy = {
    ...restoredPlayerShine,
    owner: 'red',
    puppetOriginalOwner: 'blue',
  };
  assert(
    checkIsShineActive(stolenByEnemy) === true,
    'プレイヤーのシャインカードが墓地経由で敵に奪われても、元の所有者のシャイン状態（true）を維持すること'
  );
}

// ------------------------------------------------------------
// 2. createUnionCard（合体）検証
// ------------------------------------------------------------
console.log('\n--- 2. createUnionCard 検証 ---');
{
  const gearC = CARD_MASTER.find((m) => m.id === 'token_gearC');
  const matA = makeCard('gearA', {
    owner: 'red',
    isPremium: false,
    isShine: true,
  });
  const matB = makeCard('gearB', {
    owner: 'red',
    isPremium: false,
    isShine: false,
  });
  const unionShine = createUnionCard('red', matA, matB, gearC);
  assert(
    unionShine.isShine === true,
    '片方がシャインの合体素材から生成された合体カードが isShine: true になること'
  );

  const matAPlain = makeCard('gearA', {
    owner: 'red',
    isPremium: false,
    isShine: false,
  });
  const unionPlain = createUnionCard('red', matAPlain, matB, gearC);
  assert(
    unionPlain.isShine === false,
    '両方とも非シャインの合体素材から生成された合体カードが isShine: false になること'
  );
}

// ------------------------------------------------------------
// 3. エンジン側（quietDiscardCard / morph / awake / clone / split）検証
// ------------------------------------------------------------
console.log('\n--- 3. エンジン側カード復元・トークン生成検証 ---');
{
  const simState = {
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerHand: [],
    enemyHand: [],
    playerDiscard: [],
    enemyDiscard: [],
    playerDeck: [],
    enemyDeck: [],
    playerHP: 30,
    enemyHP: 30,
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
  };

  // quietDiscardCard
  const enemyCardWithEquip = makeCard('golem', {
    owner: 'red',
    isShine: true,
    isPremium: true,
    equippedCards: [
      makeCard('sniper', { owner: 'red', isShine: true, isPremium: false }),
    ],
  });
  quietDiscardCard(simState, enemyCardWithEquip, 'red');
  assert(
    simState.enemyDiscard.length === 2 &&
      simState.enemyDiscard.every((c) => c.isShine === true),
    'quietDiscardCard で本体・装備品ともに isShine: true が保持されること'
  );

  // morph（変化）による相手手札の墓地送り
  simState.enemyDiscard = [];
  simState.enemyHand = [makeCard('golem', { owner: 'red', isShine: true })];
  simState.playerBoard[0] = makeCard('sniper', { owner: 'blue' });
  applyActiveSkillLogic(simState, 'blue', 0, 'morph', 1, []);
  assert(
    simState.enemyDiscard.length === 1 &&
      simState.enemyDiscard[0].isShine === true,
    'エンジン morph の墓地送りで敵カードの isShine: true が保持されること'
  );

  // awake（覚醒）
  const awakeCard = makeCard('golem', {
    owner: 'red',
    isShine: true,
    isPremium: true,
    skills: [{ id: 'awake', value: 6, summonId: 'token_dragon' }],
  });
  simState.enemyBoard[1] = awakeCard;
  applyActiveSkillLogic(simState, 'red', 1, 'awake', 6, []);
  assert(
    simState.enemyBoard[1]?.isShine === true,
    'エンジン awake で親カードの isShine: true が覚醒トークンに引き継がれること'
  );

  // clone（分身）
  simState.enemyBoard = [null, null, null];
  simState.enemyBoard[1] = makeCard('clone', {
    owner: 'red',
    isShine: true,
    isPremium: false,
  });
  applyActiveSkillLogic(simState, 'red', 1, 'clone', 1, [], [0]);
  assert(
    simState.enemyBoard[0]?.isShine === true,
    'エンジン clone で親カードの isShine: true が分身トークンに引き継がれること'
  );

  // split（分裂）
  simState.enemyBoard = [null, null, null];
  simState.enemyBoard[2] = makeCard('golem', {
    owner: 'red',
    isShine: true,
    isPremium: true,
    currentPower: 0,
    skills: [{ id: 'split', value: 2, summonId: 'token_legs' }],
  });
  processDestructionTriggers(simState, []);
  assert(
    simState.enemyBoard[2]?.isShine === true &&
      simState.enemyBoard[2]?.isPremium === true,
    'エンジン split（processDestructionTriggers）で親カードの isShine / isPremium が分裂トークンに引き継がれること'
  );
}

// ------------------------------------------------------------
// 4. 防衛戦・練習モードの generateDeck 検証
// ------------------------------------------------------------
console.log('\n--- 4. 防衛戦・練習モードの generateDeck 検証 ---');
{
  const prevGameMode = GameState.gameMode;
  const prevEnemyDeck = ENEMY_DECKS.player_defense;
  const prevDecks = GameState.decks;
  const prevPracticeIdx = GameState.practiceEnemyDeckIndex;

  try {
    // 防衛戦：同じカードID（golem）を複数枚含む敵シャインデッキ
    GameState.gameMode = 'defense_attack';
    ENEMY_DECKS.player_defense = [
      { id: 'golem', isShine: true },
      { id: 'golem', isShine: true },
      'sniper',
    ];
    const defenseDeck = generateDeck('red', { id: 'devilhunter' }, 12345);
    const golems = defenseDeck.filter((c) => c.baseId === 'golem');
    assert(
      golems.length === 2 &&
        golems.every((c) => c.isShine === true && checkIsShineActive(c)),
      '防衛戦デッキ生成時、同名シャインカード2枚がどちらもシャイン有効であること'
    );
    // 1枚が墓地に落ちて復活しても、もう1枚とシャイン状態が一致する
    const { card: graveGolem } = restoreCardForDiscard(golems[0], 'red');
    const resurrectedGolem = {
      ...graveGolem,
      id: 'res_test',
      uid: 'res_uid_test',
    };
    assert(
      checkIsShineActive(resurrectedGolem) === checkIsShineActive(golems[1]) &&
        checkIsShineActive(resurrectedGolem) === true,
      '防衛戦で1枚目が墓地経由で復活・蘇生されても2枚目と同じシャイン状態を維持すること'
    );

    // 練習モード
    GameState.gameMode = 'practice';
    GameState.decks = [
      {
        cards: ['golem', 'sniper'],
        premiumCards: ['sniper'],
        shineCards: ['golem'],
      },
    ];
    GameState.practiceEnemyDeckIndex = 0;
    const practiceDeck = generateDeck('red', { id: 'android' }, 12346);
    const pGolem = practiceDeck.find((c) => c.baseId === 'golem');
    const pSniper = practiceDeck.find((c) => c.baseId === 'sniper');
    assert(
      pGolem?.isShine === true && pSniper?.isShine === false,
      '練習モードの敵デッキ生成で shineCards が正しく反映されること'
    );
  } finally {
    GameState.gameMode = prevGameMode;
    ENEMY_DECKS.player_defense = prevEnemyDeck;
    GameState.decks = prevDecks;
    GameState.practiceEnemyDeckIndex = prevPracticeIdx;
  }
}

// ------------------------------------------------------------
// 5. 静的検証（eventRenderer / skillLogic / leaderSkills の重要ポイント）
// ------------------------------------------------------------
console.log('\n--- 5. ソースコード静的整合性検証 ---');
{
  const eventRendererSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/eventRenderer.js'),
    'utf8'
  );
  assert(
    eventRendererSrc.includes('restoredEq.isShine = eqCard.isShine') &&
      eventRendererSrc.includes('restoredMat.isShine = matCard.isShine') &&
      eventRendererSrc.includes('restoredCard.isShine = rvTarget.isShine') &&
      eventRendererSrc.includes('restoredCard.isShine = deadCard.isShine'),
    'eventRenderer.js の装備・合体素材・石化元・本体の全4箇所で isShine が引き継がれていること'
  );

  const skillLogicSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/skillLogic.js'),
    'utf8'
  );
  const ownerRestoreMatches = skillLogicSrc.match(
    /restoredCard\.owner = selectedCard\.owner \|\| o;/g
  );
  assert(
    ownerRestoreMatches && ownerRestoreMatches.length >= 2,
    'skillLogic.js の salvage / explore で restoredCard.owner が設定されていること'
  );

  const leaderSkillsSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/leaderSkills.js'),
    'utf8'
  );
  const lsUnionShineMatches = leaderSkillsSrc.match(
    /resurrectedCard\.isShine = Boolean\(/g
  );
  assert(
    lsUnionShineMatches && lsUnionShineMatches.length >= 2,
    'leaderSkills.js の overdrive / devilhunter_resurrect 合体分岐で isShine が引き継がれていること'
  );
}

console.log(`\n結果: ${passed}件成功 / ${failed}件失敗`);
if (failed > 0) {
  process.exit(1);
}
