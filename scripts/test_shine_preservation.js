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

const {
  checkIsShineActive,
  consumeShineTicket,
  isTokenCardId,
  toggleShineCard,
} = await import('../src/utils/gameUtils.js');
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
  const baseShine = makeCard('gearA', {
    owner: 'red',
    isPremium: true,
    isShine: true,
  });
  const basePlain = makeCard('gearA', {
    owner: 'red',
    isPremium: false,
    isShine: false,
  });
  const triggerShine = makeCard('gearB', {
    owner: 'red',
    isPremium: false,
    isShine: true,
  });
  const triggerPlain = makeCard('gearB', {
    owner: 'red',
    isPremium: false,
    isShine: false,
  });

  // 土台シャイン × 合体発動側（重ねた側）非シャイン -> 非シャイン（プレミアムは既存仕様通り引き継ぐ）
  const unionBaseOnlyShine = createUnionCard(
    'red',
    baseShine,
    triggerPlain,
    gearC
  );
  assert(
    unionBaseOnlyShine.isShine === false,
    '土台のみがシャインで合体発動側（重ねたカード）が非シャインの場合、合体カードは isShine: false になること'
  );
  assert(
    unionBaseOnlyShine.isPremium === true,
    '合体の isPremium は既存仕様どおり片方がプレミアムなら true を維持すること'
  );

  // 土台非シャイン × 合体発動側（重ねた側）シャイン -> シャイン
  const unionTriggerShine = createUnionCard(
    'red',
    basePlain,
    triggerShine,
    gearC
  );
  assert(
    unionTriggerShine.isShine === true,
    '合体発動側（重ねたカード）がシャインの場合、土台が非シャインでも合体カードが isShine: true になること'
  );

  // 両方シャイン -> シャイン
  const unionBothShine = createUnionCard('red', baseShine, triggerShine, gearC);
  assert(
    unionBothShine.isShine === true,
    '合体素材が両方シャインの場合、合体カードが isShine: true になること'
  );

  // 両方非シャイン -> 非シャイン
  const unionPlain = createUnionCard('red', basePlain, triggerPlain, gearC);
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
    simState.enemyBoard[1]?.baseId === 'token_dragon' &&
      simState.enemyBoard[1]?.isToken === true &&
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
    simState.enemyBoard[0]?.isToken === true &&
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
    simState.enemyBoard[2]?.baseId === 'token_legs' &&
      simState.enemyBoard[2]?.isToken === true &&
      simState.enemyBoard[2]?.isShine === true &&
      simState.enemyBoard[2]?.isPremium === true,
    'エンジン split（processDestructionTriggers）で親カードの isShine / isPremium が分裂トークンに引き継がれること'
  );

  // morph（変化：相手手札へ加える虚空トークン）
  simState.enemyHand = [makeCard('golem', { owner: 'red', isShine: false })];
  simState.playerBoard = [
    makeCard('sniper', { owner: 'blue', isShine: true }),
    null,
    null,
  ];
  applyActiveSkillLogic(simState, 'blue', 0, 'morph', 1, []);
  assert(
    simState.enemyHand[0]?.baseId === 'token_void' &&
      simState.enemyHand[0]?.isToken === true &&
      simState.enemyHand[0]?.isShine === true,
    'エンジン morph で親カードがシャインのとき生成された虚空トークンも isShine: true になること'
  );

  // convert（変換：自分の手札へ加える虚空トークン）
  simState.playerHand = [makeCard('golem', { owner: 'blue', isShine: false })];
  simState.playerBoard = [
    makeCard('sniper', { owner: 'blue', isShine: true }),
    null,
    null,
  ];
  applyActiveSkillLogic(simState, 'blue', 0, 'convert', 1, []);
  const addedConvertVoid = simState.playerHand[simState.playerHand.length - 1];
  assert(
    addedConvertVoid?.baseId === 'token_void' &&
      addedConvertVoid?.isToken === true &&
      addedConvertVoid?.isShine === true,
    'エンジン convert で親カードがシャインのとき生成された虚空トークンも isShine: true になること'
  );

  // petrify（石化：正面の敵カードを置換する石像トークン）
  simState.playerBoard = [
    makeCard('sniper', { owner: 'blue', isShine: true }),
    null,
    null,
  ];
  simState.enemyBoard = [
    makeCard('golem', { owner: 'red', isShine: false }),
    null,
    null,
  ];
  applyActiveSkillLogic(simState, 'blue', 0, 'petrify', 1, []);
  assert(
    simState.enemyBoard[0]?.baseId === 'token_statue' &&
      simState.enemyBoard[0]?.isToken === true &&
      simState.enemyBoard[0]?.isShine === true,
    'エンジン petrify で親カードがシャインのとき生成された石像トークンも isShine: true になること'
  );

  // summon / forge（手札へ加える虚空トークン）
  simState.playerHand = [makeCard('golem', { owner: 'blue', isShine: false })];
  simState.playerBoard = [
    makeCard('sniper', { owner: 'blue', isShine: true }),
    null,
    null,
  ];
  applyActiveSkillLogic(simState, 'blue', 0, 'summon', 1, []);
  const addedSummonVoid = simState.playerHand[simState.playerHand.length - 1];
  assert(
    addedSummonVoid?.baseId === 'token_void' &&
      addedSummonVoid?.isToken === true &&
      addedSummonVoid?.isShine === true,
    'エンジン summon で親カードがシャインのとき手札に加わる虚空トークンも isShine: true になること'
  );

  applyActiveSkillLogic(simState, 'blue', 0, 'forge', 1, []);
  const addedForgeVoid = simState.playerHand[simState.playerHand.length - 1];
  assert(
    addedForgeVoid?.baseId === 'token_void' &&
      addedForgeVoid?.isToken === true &&
      addedForgeVoid?.isShine === true,
    'エンジン forge で親カードがシャインのとき手札に加わる虚空トークンも isShine: true になること'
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
    /resurrectedCard\.isShine = Boolean\(selectedCard && selectedCard\.isShine\);/g
  );
  assert(
    lsUnionShineMatches && lsUnionShineMatches.length >= 2,
    'leaderSkills.js の overdrive / devilhunter_resurrect 合体分岐で合体発動側（selectedCard）の isShine のみが引き継がれていること'
  );

  const engineLeaderSkillsSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/engine/leaderSkills.js'),
    'utf8'
  );
  assert(
    !/\.isShine\s*=\s*Boolean\(\s*existingCard\.isShine\s*\|\|/.test(
      engineLeaderSkillsSrc
    ),
    'engine/leaderSkills.js の全合体分岐で土台側 existingCard.isShine との OR 判定が残っていないこと'
  );

  const engineActiveSkillsSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/engine/activeSkills.js'),
    'utf8'
  );
  assert(
    !/\.isShine\s*=\s*Boolean\(\s*existingCard\.isShine\s*\|\|/.test(
      engineActiveSkillsSrc
    ),
    'engine/activeSkills.js の全合体分岐で土台側 existingCard.isShine との OR 判定が残っていないこと'
  );

  const skillLogicTokenShineMatches = skillLogicSrc.match(
    /isShine:\s*resolveParentCardShine\(c,\s*o\)/g
  );
  assert(
    skillLogicTokenShineMatches && skillLogicTokenShineMatches.length >= 6,
    'skillLogic.js の summon / forge / invoke / petrify / convert / extort 全6箇所で resolveParentCardShine が使われていること'
  );

  const battleCombatSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/battle/battleCombat.js'),
    'utf8'
  );
  assert(
    battleCombatSrc.includes('isShine: Boolean(triggerSourceCard?.isShine)'),
    'battleCombat.js の trigger（誘発）虚空トークン生成で発動元カードの isShine が引き継がれていること'
  );

  const engineCombatSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/game/engine/combat.js'),
    'utf8'
  );
  assert(
    engineCombatSrc.includes('isShine: Boolean(aC?.isShine)'),
    'engine/combat.js の applyExtort（簒奪）虚空トークン生成で攻撃元カードの isShine が引き継がれていること'
  );

  const previewContentSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/components/common/CardPreviewContent.jsx'),
    'utf8'
  );
  assert(
    previewContentSrc.includes('!card.isToken &&') &&
      previewContentSrc.includes("card.owner === 'red' || card.isToken"),
    'CardPreviewContent.jsx でトークンのシャイン切替ボタン非表示と非継承時シャイン抑止が実装されていること'
  );

  const globalModalsSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src/components/GlobalModals.jsx'),
    'utf8'
  );
  assert(
    globalModalsSrc.includes('isTokenCardId(cardId)') &&
      /const nextCard = tObj\.isToken\s*\?\s*\{\s*\.\.\.tObj,\s*isShine:\s*checkIsShineActive\(card\)\s*\}\s*:\s*tObj;/.test(
        globalModalsSrc
      ) &&
      /checkIsShineActive\(\s*skillChoiceData\.sourceCard\s*\)/.test(
        globalModalsSrc
      ),
    'GlobalModals.jsx でトークン単独シャイン化拒否と、能力説明のトークンリンク限定シャイン引き継ぎが実装されていること'
  );
}

// ------------------------------------------------------------
// 6. トークン単独シャイン化禁止・詳細表示シャイン判定検証
// ------------------------------------------------------------
console.log('\n--- 6. トークン単独シャイン化禁止・表示判定検証 ---');
{
  const prevTickets = GameState.shineTickets;
  const prevUnlocked = Array.isArray(GameState.unlockedShineCards)
    ? [...GameState.unlockedShineCards]
    : [];
  const prevShineCards = Array.isArray(GameState.shineCards)
    ? [...GameState.shineCards]
    : [];

  try {
    GameState.shineTickets = 3;
    GameState.unlockedShineCards = [];
    GameState.shineCards = [];

    // 6-1. トークンID判定
    assert(
      isTokenCardId('token_golem') === true &&
        isTokenCardId('token_void') === true &&
        isTokenCardId('token_dragon') === true &&
        isTokenCardId('token_custom_unknown') === true,
      'isTokenCardId が既存トークンID・token_プレフィックスを true と判定すること'
    );
    assert(
      isTokenCardId('golem') === false &&
        isTokenCardId('sniper') === false &&
        isTokenCardId('') === false &&
        isTokenCardId(null) === false,
      'isTokenCardId が通常カードID・空値に対して false を返すこと'
    );

    // 6-2. consumeShineTicket によるトークン単独解放の拒否
    const unlockResult = consumeShineTicket('token_golem');
    assert(
      unlockResult === false &&
        GameState.shineTickets === 3 &&
        !GameState.unlockedShineCards.includes('token_golem') &&
        !GameState.shineCards.includes('token_golem'),
      'consumeShineTicket がトークンIDを拒否し、チケット数・解放配列を変更しないこと'
    );

    // 6-3. toggleShineCard によるトークンON切替の拒否
    toggleShineCard('token_golem', false);
    assert(
      !GameState.shineCards.includes('token_golem'),
      'toggleShineCard がトークンIDを無視し、GameState.shineCards に追加しないこと'
    );

    // 6-4. checkIsShineActive のトークン判定（明示継承のみ許可、shineCardsフォールバック禁止）
    GameState.shineCards = ['token_golem', 'golem'];
    assert(
      checkIsShineActive({ id: 'token_golem', isToken: true }) === false,
      'shineCards に誤ってトークンIDが含まれていても、isShine 未指定トークンは false になること'
    );
    assert(
      checkIsShineActive({ id: 'token_golem', baseId: 'token_golem' }) ===
        false,
      'isToken フラグ欠落時でも isTokenCardId によりトークンIDは shineCards へフォールバックしないこと'
    );
    assert(
      checkIsShineActive({
        id: 'token_golem',
        isToken: true,
        isShine: true,
      }) === true,
      '親カードから引き継いだ isShine: true を持つトークン（バトル中長押し／リンク遷移）は true を返すこと'
    );
    assert(
      checkIsShineActive({
        id: 'token_golem',
        isToken: true,
        isShine: false,
      }) === false,
      '親カードが非シャインのトークン（isShine: false）は false を返すこと'
    );
    assert(
      checkIsShineActive({ id: 'golem', baseId: 'golem' }) === true,
      '通常カードは引き続き GameState.shineCards に基づきシャイン有効判定されること'
    );
  } finally {
    GameState.shineTickets = prevTickets;
    GameState.unlockedShineCards = prevUnlocked;
    GameState.shineCards = prevShineCards;
  }
}

console.log(`\n結果: ${passed}件成功 / ${failed}件失敗`);
if (failed > 0) {
  process.exit(1);
}
