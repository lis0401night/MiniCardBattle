/**
 * 新能力「左翼（left_wing）」「右翼（right_wing）」および
 * 新カード「灼熱の獄卒（mezuki）」「極寒の獄卒（gozuki）」の網羅検証テスト
 *
 * 検証項目:
 * 1. スキルマスタ・日英ローカライズ・ポイント・カテゴリ登録
 * 2. 新カード2枚（mezuki / gozuki）の正本定義確認
 * 3. 実戦召喚制約（getValidSummonLanes / playCard）：通常ターン・先攻1T中央制限・封印レーン・召喚後オンプレイ発動
 * 4. 「召喚（checkConstraints=true）」と「配置（checkConstraints=false）」の厳密区別（engine/core.js）
 * 5. AI思考（Normal AI: getBestSimulatedMove / simulateMove、Easy AI: getEasyDecision）の合法レーン厳守
 *
 * 実行コマンド: node scripts/test_wing_constraints.js
 */

// Node.js 実行用の最小ブラウザモック（モジュール読み込み前に定義）
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, val) => storage.set(key, String(val)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/', search: '' };
globalThis.document = {
  documentElement: { lang: 'ja' },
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
  cloneNode() {
    return this;
  }
  addEventListener() {}
  removeEventListener() {}
};

const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { AI_LEVEL } = await import('../src/utils/constants/config.js');
const {
  SKILLS,
  PASSIVE_SKILLS,
  CONSTRAINT_DISMISS_SKILL_IDS,
  BOARD_NEVER_SHOW_SKILL_IDS,
} = await import('../src/utils/constants/skills.js');
const { SKILL_POINTS } = await import('../src/utils/constants/skill_points.js');
const { changeLanguage, t } = await import('../src/i18n/index.js');
const { getSkillName, getSkillBadgeName } =
  await import('../src/i18n/masterAccessors.js');
const { getSkillDesc } = await import('../src/i18n/skillDescResolver.js');
const { GameState } = await import('../src/state/gameState.js');
const { getValidSummonLanes, playCard } =
  await import('../src/game/battle/battleCombat.js');
const { getBestSimulatedPlacementLane } =
  await import('../src/game/engine/core.js');
const { getBestSimulatedMove, simulateMove } =
  await import('../src/game/ai_normal.js');
const { getEasyDecision } = await import('../src/game/ai_easy.js');

let passedCount = 0;
let failedCount = 0;

/**
 * テストアサーションを実行し、結果を出力・集計する。
 *
 * @param {boolean} condition - 期待条件
 * @param {string} message - 検証内容メッセージ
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
 * 正本 CARD_MASTER からテスト用カードインスタンスを生成する。
 *
 * @param {string} id - カードID
 * @param {'blue' | 'red'} [owner='blue'] - 所有陣営
 * @returns {object} カードインスタンス
 */
function makeCard(id, owner = 'blue') {
  const master = CARD_MASTER.find((c) => c.id === id);
  const cloned = JSON.parse(JSON.stringify(master));
  return {
    ...cloned,
    baseId: id,
    uid: `test_${owner}_${id}_${Math.random().toString(36).slice(2, 7)}`,
    owner,
    basePower: cloned.power,
    currentPower: cloned.power,
  };
}

/**
 * バトル用 GameState を標準状態（2ターン目・封印なし）へ初期化する。
 *
 * @returns {void}
 */
function resetState() {
  GameState.gameMode = 'free';
  GameState.isBattleEnded = false;
  GameState.turnCount = 2;
  GameState.firstPlayer = 'blue';
  GameState.currentTurn = 'player';
  GameState.playerHP = 20;
  GameState.enemyHP = 20;
  GameState.playerMaxHP = 20;
  GameState.enemyMaxHP = 20;
  GameState.playerSP = 0;
  GameState.enemySP = 0;
  GameState.playerBoard = [null, null, null];
  GameState.enemyBoard = [null, null, null];
  GameState.playerHand = [];
  GameState.enemyHand = [];
  GameState.playerDeck = [];
  GameState.enemyDeck = [];
  GameState.playerDiscard = [];
  GameState.enemyDiscard = [];
  GameState.playerSpecialDeck = [];
  GameState.enemySpecialDeck = [];
  GameState.playerSealedLanes = [0, 0, 0];
  GameState.enemySealedLanes = [0, 0, 0];
  GameState.valkyriaGuardBlue = 0;
  GameState.valkyriaGuardRed = 0;
  GameState.aiLevel = AI_LEVEL.NORMAL;
  GameState.aiDecision = { actionQueue: [], choiceIndexQueue: [] };
  GameState.extraTurnCount = 0;
  GameState.attackSkipCount = 0;
  GameState.battleSeed = 77;
}

const hasJapanese = (str) => /[\u3040-\u30ff\u3400-\u9fff]/.test(str);

// =========================================================================
// 1. スキルマスタ・日英ローカライズ・ポイント・カテゴリ検証
// =========================================================================
console.log('\n=== 1. 左翼・右翼スキルマスタと日英ローカライズ ===');
assert(
  SKILLS.left_wing?.name === '左翼' &&
    SKILLS.left_wing?.desc() === '左のレーンにしか召喚できない。',
  'SKILLS.left_wing が正しく定義されていること'
);
assert(
  SKILLS.right_wing?.name === '右翼' &&
    SKILLS.right_wing?.desc() === '右のレーンにしか召喚できない。',
  'SKILLS.right_wing が正しく定義されていること'
);
assert(
  PASSIVE_SKILLS.includes('left_wing') &&
    PASSIVE_SKILLS.includes('right_wing') &&
    CONSTRAINT_DISMISS_SKILL_IDS.includes('left_wing') &&
    CONSTRAINT_DISMISS_SKILL_IDS.includes('right_wing') &&
    BOARD_NEVER_SHOW_SKILL_IDS.includes('left_wing') &&
    BOARD_NEVER_SHOW_SKILL_IDS.includes('right_wing'),
  'PASSIVE_SKILLS / CONSTRAINT_DISMISS_SKILL_IDS / BOARD_NEVER_SHOW_SKILL_IDS に登録されていること'
);
assert(
  SKILL_POINTS.left_wing?.base === -2 && SKILL_POINTS.right_wing?.base === -2,
  'SKILL_POINTS に left_wing / right_wing が登録されていること'
);

await changeLanguage('en');
const enLeftDesc = getSkillDesc('left_wing', 0, { id: 'left_wing' });
const enRightDesc = getSkillDesc('right_wing', 0, { id: 'right_wing' });
const enLeftConstraint = t('battle:constraints.leftWing', {
  cardName: 'Mezuki',
});
const enRightConstraint = t('battle:constraints.rightWing', {
  cardName: 'Gozuki',
});
assert(
  getSkillName('left_wing') === 'Left Wing' &&
    getSkillBadgeName('left_wing') === 'L.Wing' &&
    getSkillName('right_wing') === 'Right Wing' &&
    getSkillBadgeName('right_wing') === 'R.Wing',
  '英語スキル名・バッジ短縮名（Left Wing / L.Wing, Right Wing / R.Wing）が正しいこと'
);
assert(
  enLeftDesc === 'Can only be summoned to the Left lane.' &&
    enRightDesc === 'Can only be summoned to the Right lane.' &&
    !hasJapanese(enLeftConstraint) &&
    !hasJapanese(enRightConstraint),
  '英語説明文および制約メッセージに日本語混入がないこと'
);
await changeLanguage('ja');

// =========================================================================
// 2. 新カード2枚（mezuki / gozuki）の正本定義確認
// =========================================================================
console.log('\n=== 2. 新カード（mezuki / gozuki）の正本定義 ===');
const mezukiMaster = CARD_MASTER.find((c) => c.id === 'mezuki');
const gozukiMaster = CARD_MASTER.find((c) => c.id === 'gozuki');
assert(
  Boolean(mezukiMaster) &&
    mezukiMaster.name === '灼熱の獄卒' &&
    mezukiMaster.rarity === 2 &&
    mezukiMaster.power === 5 &&
    mezukiMaster.skills.some((s) => s.id === 'left_wing') &&
    mezukiMaster.skills.some((s) => s.id === 'spread' && s.value === 2),
  'mezuki（灼熱の獄卒 / シルバー / パワー5 / 左翼・拡散2）が正しく定義されていること'
);
assert(
  Boolean(gozukiMaster) &&
    gozukiMaster.name === '極寒の獄卒' &&
    gozukiMaster.rarity === 2 &&
    gozukiMaster.power === 5 &&
    gozukiMaster.skills.some((s) => s.id === 'right_wing') &&
    gozukiMaster.skills.some((s) => s.id === 'freeze' && s.value === 1),
  'gozuki（極寒の獄卒 / シルバー / パワー5 / 右翼・凍結1）が正しく定義されていること'
);

// =========================================================================
// 3. 実戦召喚制約（getValidSummonLanes / playCard）
// =========================================================================
console.log(
  '\n=== 3. 実戦召喚制約（通常ターン・先攻1T・封印・オンプレイ） ==='
);
resetState();
const mezukiCard = makeCard('mezuki', 'blue');
const gozukiCard = makeCard('gozuki', 'blue');

assert(
  JSON.stringify(getValidSummonLanes('blue', mezukiCard)) === '[0]',
  '通常ターン: 左翼(mezuki)の合法召喚レーンが [0] のみであること'
);
assert(
  JSON.stringify(getValidSummonLanes('blue', gozukiCard)) === '[2]',
  '通常ターン: 右翼(gozuki)の合法召喚レーンが [2] のみであること'
);

// 先攻1ターン目（中央1のみ制限との重複）
GameState.turnCount = 1;
GameState.firstPlayer = 'blue';
assert(
  getValidSummonLanes('blue', mezukiCard).length === 0 &&
    getValidSummonLanes('blue', gozukiCard).length === 0,
  '先攻1ターン目: 左翼・右翼ともに中央制限と競合し合法召喚レーンが空 [] になること'
);

// 封印レーン時
resetState();
GameState.playerSealedLanes = [1, 0, 1];
assert(
  getValidSummonLanes('blue', mezukiCard).length === 0 &&
    getValidSummonLanes('blue', gozukiCard).length === 0,
  '対象レーン封印時: 左翼(0封印)・右翼(2封印)ともに召喚不可となること'
);

// playCard: 違反レーンは拒否され、正規レーンは召喚成功＋オンプレイ（拡散2 / 凍結1）発動
resetState();
GameState.playerHand = [makeCard('mezuki', 'blue'), makeCard('gozuki', 'blue')];
GameState.enemyBoard = [
  makeCard('golem', 'red'),
  makeCard('golem', 'red'),
  makeCard('golem', 'red'),
];
const badLeft1 = await playCard('blue', 0, 1);
const badLeft2 = await playCard('blue', 0, 2);
assert(
  badLeft1 === false && badLeft2 === false && GameState.playerHand.length === 2,
  'playCard: 左翼(mezuki)を中央(1)や右(2)へ召喚しようとすると拒否されること'
);
const badRight0 = await playCard('blue', 1, 0);
const badRight1 = await playCard('blue', 1, 1);
assert(
  badRight0 === false && badRight1 === false,
  'playCard: 右翼(gozuki)を左(0)や中央(1)へ召喚しようとすると拒否されること'
);

const okLeft = await playCard('blue', 0, 0);
assert(
  okLeft !== false &&
    GameState.playerBoard[0]?.baseId === 'mezuki' &&
    GameState.enemyBoard[0]?.currentPower === 3 &&
    GameState.enemyBoard[1]?.currentPower === 3 &&
    GameState.enemyBoard[2]?.currentPower === 5,
  'playCard: 左翼(mezuki)を左(0)へ召喚成功し、拡散2が正面(0)と隣(1)へ発動すること(5→3, 5→3, 5)'
);
// mezuki消費後、index 0 が gozuki
const okRight = await playCard('blue', 0, 2);
assert(
  okRight !== false &&
    GameState.playerBoard[2]?.baseId === 'gozuki' &&
    (GameState.enemyBoard[2]?.stunTurns || 0) >= 1 &&
    (GameState.enemyBoard[1]?.stunTurns || 0) >= 1 &&
    (GameState.enemyBoard[0]?.stunTurns || 0) === 0,
  `playCard: 右翼(gozuki)を右(2)へ召喚成功し、凍結1が正面(レーン2)と隣(レーン1)をスタン状態にすること (stuns: [${GameState.enemyBoard.map((c) => c?.stunTurns || 0).join(',')}])`
);

// =========================================================================
// 4. 「召喚」と「配置」の厳密区別（engine/core.js）
// =========================================================================
console.log(
  '\n=== 4. 召喚(checkConstraints=true)と配置(checkConstraints=false)の区別 ==='
);
const engineState = {
  playerHP: 20,
  enemyHP: 20,
  playerMaxHP: 20,
  enemyMaxHP: 20,
  playerBoard: [null, null, null],
  enemyBoard: [null, null, null],
  playerHand: [],
  enemyHand: [],
  playerDeck: [],
  enemyDeck: [],
  playerDiscard: [],
  enemyDiscard: [],
  playerSealedLanes: [0, 0, 0],
  enemySealedLanes: [0, 0, 0],
  turnCount: 2,
  firstPlayer: 'blue',
};
const summonLaneLeft = getBestSimulatedPlacementLane(
  engineState,
  'blue',
  makeCard('mezuki', 'blue'),
  [0, 1, 2],
  true
);
const summonLaneLeftBlocked = getBestSimulatedPlacementLane(
  engineState,
  'blue',
  makeCard('mezuki', 'blue'),
  [1, 2],
  true
);
const placeLaneLeftFree = getBestSimulatedPlacementLane(
  engineState,
  'blue',
  makeCard('mezuki', 'blue'),
  [1, 2],
  false
);
const summonLaneRight = getBestSimulatedPlacementLane(
  engineState,
  'blue',
  makeCard('gozuki', 'blue'),
  [0, 1, 2],
  true
);
const placeLaneRightFree = getBestSimulatedPlacementLane(
  engineState,
  'blue',
  makeCard('gozuki', 'blue'),
  [0, 1],
  false
);
assert(
  summonLaneLeft === 0 && summonLaneLeftBlocked === -1,
  'エンジン召喚(checkConstraints=true): 左翼はレーン0のみ許可され、候補[1,2]では -1 を返すこと'
);
assert(
  placeLaneLeftFree === 1 || placeLaneLeftFree === 2,
  `エンジン配置(checkConstraints=false): 左翼でも配置時は制約無視で候補[1,2]へ配置できること (actual: ${placeLaneLeftFree})`
);
assert(
  summonLaneRight === 2 &&
    (placeLaneRightFree === 0 || placeLaneRightFree === 1),
  `エンジン: 右翼も召喚時は2限定・配置時は候補[0,1]へ配置できること (summon: ${summonLaneRight}, place: ${placeLaneRightFree})`
);

// =========================================================================
// 5. AI思考（Normal AI / Easy AI）の左翼・右翼制約厳守
// =========================================================================
console.log('\n=== 5. AI思考（Normal / Easy）の左翼・右翼制約厳守 ===');
// Normal AI: mezuki のみ手札
resetState();
GameState.aiLevel = AI_LEVEL.NORMAL;
GameState.enemyHand = [makeCard('mezuki', 'red')];
GameState.playerBoard = [
  makeCard('golem', 'blue'), // レーン0に敵がいても、左翼はレーン0しか召喚できない
  null,
  null,
];
const normalLeft = getBestSimulatedMove();
assert(
  normalLeft && normalLeft.index === 0 && normalLeft.lane === 0,
  `Normal AI: 左翼(mezuki)を必ずレーン0にのみ召喚すること (decision: ${JSON.stringify({ index: normalLeft?.index, lane: normalLeft?.lane })})`
);
assert(
  simulateMove(
    0,
    1,
    GameState.enemyHand,
    GameState.enemyBoard,
    GameState.playerBoard,
    20
  ) === null &&
    simulateMove(
      0,
      2,
      GameState.enemyHand,
      GameState.enemyBoard,
      GameState.playerBoard,
      20
    ) === null,
  'Normal AI (simulateMove): 左翼をレーン1・2へ召喚する手は null で拒否されること'
);

// Normal AI: gozuki のみ手札
resetState();
GameState.aiLevel = AI_LEVEL.NORMAL;
GameState.enemyHand = [makeCard('gozuki', 'red')];
const normalRight = getBestSimulatedMove();
assert(
  normalRight && normalRight.index === 0 && normalRight.lane === 2,
  `Normal AI: 右翼(gozuki)を必ずレーン2にのみ召喚すること (decision: ${JSON.stringify({ index: normalRight?.index, lane: normalRight?.lane })})`
);

// Normal AI: 先攻1ターン目は mezuki / gozuki ともにプレイ不可（index === -1）
resetState();
GameState.aiLevel = AI_LEVEL.NORMAL;
GameState.turnCount = 1;
GameState.firstPlayer = 'red';
GameState.enemyHand = [makeCard('mezuki', 'red'), makeCard('gozuki', 'red')];
const normalT1 = getBestSimulatedMove();
assert(
  normalT1 && normalT1.index === -1,
  `Normal AI: 先攻1Tの中央制限時は左翼・右翼ともに出せずパス(index=-1)すること (actual: ${JSON.stringify({ index: normalT1?.index, lane: normalT1?.lane })})`
);

// Easy AI: 2ターン目および先攻1ターン目
resetState();
GameState.aiLevel = AI_LEVEL.EASY;
GameState.enemyHand = [makeCard('mezuki', 'red')];
const easyLeft = getEasyDecision();
GameState.enemyHand = [makeCard('gozuki', 'red')];
const easyRight = getEasyDecision();
GameState.turnCount = 1;
GameState.firstPlayer = 'red';
GameState.enemyHand = [makeCard('mezuki', 'red'), makeCard('gozuki', 'red')];
const easyT1 = getEasyDecision();
assert(
  easyLeft?.lane === 0 && easyRight?.lane === 2 && easyT1?.index === -1,
  `Easy AI: 左翼→レーン0、右翼→レーン2、先攻1T→パス(index=-1)を守ること (left: ${easyLeft?.lane}, right: ${easyRight?.lane}, t1Index: ${easyT1?.index})`
);

console.log(`\n========================================`);
console.log(`結果: ${passedCount}件成功 / ${failedCount}件失敗`);
console.log(`========================================`);
if (failedCount > 0) {
  process.exit(1);
}
