/**
 * 「付与（grant）」統合スキル仕様（targetSkill指定・自身含む1体選択・重複付与なし）、
 * 表示バッジ・AI分岐・運命の邂逅ピンポイント禁止判定・回避アイコン変更のユニットテスト
 * 実行コマンド: node scripts/test_grant_skill.js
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
  cloneNode() {
    return this;
  }
  addEventListener() {}
  removeEventListener() {}
};

const {
  getSkillBadgeInfo,
  grantCardSkill,
  hasSkill,
  isSkillMergeExcluded,
  TARGET_RULE_SKILLS,
} = await import('../src/utils/gameUtils.js');
const { SKILLS, ACTIVE_SKILLS } =
  await import('../src/utils/constants/skills.js');
const { SKILL_POINTS } = await import('../src/utils/constants/skill_points.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { AI_LEVEL } = await import('../src/utils/constants/config.js');
const {
  HANDICAP_TYPES,
  matchesFortuneSkillBanCondition,
  isCardMatchedByFortuneBanRule,
  findMatchingFortuneBanRule,
} = await import('../src/utils/constants/fortuneHandicaps.js');
const { applyActiveSkillLogic } = await import('../src/game/engine.js');
const { resolveActiveSkillEffect } = await import('../src/game/skillLogic.js');
const {
  evaluateAdhocGrantSkillChoice,
  evaluateAdhocSkillChoice,
  getBestSimulatedMove,
  getUniqueChoiceCombinations,
} = await import('../src/game/ai_normal.js');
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
 * テスト用のカードオブジェクトを生成する。
 *
 * @param {object} [overrides={}] - 上書きプロパティ
 * @returns {object} テスト用カードオブジェクト
 */
function createCard(overrides = {}) {
  const power = overrides.power ?? 4;
  return {
    id: overrides.id || 'test_unit',
    baseId: overrides.baseId || overrides.id || 'test_unit',
    uid: overrides.uid || `uid_${Math.random().toString(36).slice(2, 8)}`,
    name: overrides.name || 'テストユニット',
    owner: overrides.owner || 'blue',
    power,
    basePower: power,
    currentPower: overrides.currentPower ?? power,
    skills: overrides.skills ? overrides.skills.map((s) => ({ ...s })) : [],
    ...overrides,
  };
}

/**
 * テスト用のバトル状態オブジェクトを生成する。
 *
 * @param {object} [overrides={}] - 上書きする状態プロパティ
 * @returns {object} バトル状態オブジェクト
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
 * GameState の現在状態を退避し、復元関数を返す。
 *
 * @returns {Function} 退避した GameState を元に戻す復元関数
 */
function backupGameState() {
  const keys = [
    'gameMode',
    'aiLevel',
    'currentTurn',
    'turnCount',
    'firstPlayer',
    'extraTurnCount',
    'isBattleEnded',
    'playerHP',
    'enemyHP',
    'playerMaxHP',
    'enemyMaxHP',
    'playerSP',
    'enemySP',
    'playerBoard',
    'enemyBoard',
    'playerHand',
    'enemyHand',
    'playerDeck',
    'enemyDeck',
    'playerDiscard',
    'enemyDiscard',
    'playerSealedLanes',
    'enemySealedLanes',
    'playerConfig',
    'enemyConfig',
    'isAlliedTargetMode',
    'targetMaxCount',
    'targetSelectedLanes',
    'targetValidLanes',
    'isTargetCancelable',
  ];
  const snapshot = {};
  for (const k of keys) {
    snapshot[k] = GameState[k];
  }
  return () => {
    for (const k of keys) {
      GameState[k] = snapshot[k];
    }
  };
}

console.log('=== 1. 共通ヘルパー grantCardSkill ===');
{
  const vanilla = createCard({ skills: [{ id: 'none' }] });
  const r1 = grantCardSkill(vanilla, 'deadly');
  assert(
    r1 === true &&
      hasSkill(vanilla, 'deadly') &&
      !vanilla.skills.some((s) => s.id === 'none'),
    '無能力(none)カードへ必殺を付与でき、noneが除去されること'
  );

  const rDup = grantCardSkill(vanilla, 'deadly');
  assert(
    rDup === false &&
      vanilla.skills.filter((s) => s.id === 'deadly').length === 1,
    '既に必殺を所持しているカードへ重複付与されないこと'
  );

  const skilled = createCard({ skills: [{ id: 'pierce' }] });
  const r2 = grantCardSkill(skilled, 'sturdy');
  assert(
    r2 === true && hasSkill(skilled, 'pierce') && hasSkill(skilled, 'sturdy'),
    '既存の能力（貫通）を持つカードにも頑丈を追加付与できること'
  );
}

console.log('\n=== 2. エンジン計算 applyActiveSkillLogic ===');
{
  // simulatedLane 指定: 能力持ちカード・自身への単体付与（他の味方には付与しない）
  {
    const grantDeadlySk = { id: 'grant', targetSkill: 'deadly' };
    const grantSturdySk = { id: 'grant', targetSkill: 'sturdy' };
    const selfCard = createCard({
      id: 'enchanter',
      name: 'ダーク・エンチャンター',
      power: 3,
      skills: [grantDeadlySk],
    });
    const skilledAlly = createCard({
      id: 'ally_pierce',
      power: 5,
      skills: [{ id: 'pierce' }],
    });
    const vanillaAlly = createCard({
      id: 'ally_vanilla',
      power: 3,
      skills: [],
    });
    const state = createTestState({
      playerBoard: [selfCard, skilledAlly, vanillaAlly],
    });
    const events = [];

    // 能力持ちのレーン1へ付与（skillObj省略時は c.skills からフォールバック解決）
    applyActiveSkillLogic(state, 'blue', 0, 'grant', 0, events, null, 1);
    assert(
      hasSkill(skilledAlly, 'deadly') &&
        !hasSkill(selfCard, 'deadly') &&
        !hasSkill(vanillaAlly, 'deadly'),
      'simulatedLane=1 指定時、能力持ちの味方1体のみに必殺が付与され他味方には付与されないこと'
    );
    assert(
      events.length === 1 &&
        events[0].type === 'add_skill' &&
        events[0].lane === 1 &&
        events[0].skillId === 'deadly' &&
        events[0].source === 'grant',
      'add_skill イベントが選択レーン(1)のみに対して1件発行されること'
    );

    // 第9引数 skillObj で頑丈を指定し、発動元自身（レーン0）へ頑丈付与
    const events2 = [];
    applyActiveSkillLogic(
      state,
      'blue',
      0,
      'grant',
      0,
      events2,
      null,
      0,
      grantSturdySk
    );
    assert(
      hasSkill(selfCard, 'sturdy') && !hasSkill(vanillaAlly, 'sturdy'),
      'skillObj指定 + simulatedLane=0 で発動元自身にも頑丈を付与できること'
    );

    // 既に必殺を持つレーン1を再度指定しても重複せずイベントも増えない
    const events3 = [];
    applyActiveSkillLogic(
      state,
      'blue',
      0,
      'grant',
      0,
      events3,
      null,
      1,
      grantDeadlySk
    );
    assert(
      skilledAlly.skills.filter((s) => s.id === 'deadly').length === 1 &&
        events3.length === 0,
      '既に必殺を持つカードへの再付与で重複しないこと'
    );
  }

  // simulatedLane 未指定: 未所持優先・高パワー順で1体のみ付与
  {
    const grantSturdySk = { id: 'grant', targetSkill: 'sturdy' };
    const alreadySturdyHigh = createCard({
      power: 8,
      skills: [{ id: 'sturdy' }],
    });
    const ungrantedMid = createCard({
      power: 5,
      skills: [{ id: 'quick' }],
    });
    const ungrantedLow = createCard({
      power: 2,
      skills: [grantSturdySk],
    });
    const state = createTestState({
      playerBoard: [alreadySturdyHigh, ungrantedMid, ungrantedLow],
    });
    applyActiveSkillLogic(
      state,
      'blue',
      2,
      'grant',
      0,
      [],
      null,
      undefined,
      grantSturdySk
    );
    assert(
      hasSkill(ungrantedMid, 'sturdy') &&
        !hasSkill(ungrantedLow, 'sturdy') &&
        alreadySturdyHigh.skills.filter((s) => s.id === 'sturdy').length === 1,
      'simulatedLane 未指定時、未所持の中で最高パワーの能力持ち味方(レーン1)のみに頑丈が付与されること'
    );
  }
}

console.log(
  '\n=== 3. 実戦ロジック resolveActiveSkillEffect（プレイヤー選択・AI選択） ==='
);
{
  const restore = backupGameState();
  try {
    GameState.gameMode = 'free';
    GameState.isBattleEnded = false;
    GameState.currentTurn = 'player';
    GameState.turnCount = 3;
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerDeck = [];
    GameState.enemyDeck = [];
    GameState.playerDiscard = [];
    GameState.enemyDiscard = [];
    GameState.playerHand = [];
    GameState.enemyHand = [];
    GameState.playerSealedLanes = [0, 0, 0];
    GameState.enemySealedLanes = [0, 0, 0];

    // 3-A. プレイヤー選択（自身・能力持ち・既に必殺持ちの全3体が選択可能であること）
    const grantDeadlySk = { id: 'grant', targetSkill: 'deadly' };
    const enchanter = createCard({
      id: 'enchanter',
      name: 'ダーク・エンチャンター',
      owner: 'blue',
      power: 3,
      skills: [grantDeadlySk],
    });
    const allyWithSkill = createCard({
      id: 'ally_sk',
      owner: 'blue',
      power: 5,
      skills: [{ id: 'double_strike' }],
    });
    const allyAlreadyDeadly = createCard({
      id: 'ally_deadly',
      owner: 'blue',
      power: 3,
      skills: [{ id: 'deadly' }],
    });
    GameState.playerBoard = [enchanter, allyWithSkill, allyAlreadyDeadly];
    GameState.enemyBoard = [null, null, null];

    const resolvePromise = resolveActiveSkillEffect(
      'blue',
      0,
      enchanter,
      'grant',
      undefined,
      grantDeadlySk
    );

    // 選択待ち状態に入るのを待機（ポップアップ後の200msスリープを考慮）
    for (let i = 0; i < 30 && !GameState.isAlliedTargetMode; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }

    assert(
      GameState.isAlliedTargetMode === true,
      'プレイヤー発動時に自陣カード選択モード（isAlliedTargetMode）へ移行すること'
    );
    assert(
      Array.isArray(GameState.targetValidLanes) &&
        GameState.targetValidLanes.length === 3 &&
        GameState.targetValidLanes.includes(0) &&
        GameState.targetValidLanes.includes(1) &&
        GameState.targetValidLanes.includes(2),
      `発動元自身(0)・能力持ち(1)・既に必殺持ち(2)すべてが選択候補に含まれること (actual: ${JSON.stringify(GameState.targetValidLanes)})`
    );

    // 発動元自身（レーン0）を選択して確定
    window.handleAlliedLaneClick(0);
    await resolvePromise;

    assert(
      hasSkill(enchanter, 'deadly') && !hasSkill(allyWithSkill, 'deadly'),
      'プレイヤーが自身(レーン0)を選択した場合、自身のみに必殺が付与されること'
    );

    // 3-B. 既に必殺を持つカード（レーン2）を選択しても重複付与されず正常完了すること
    const resolveDupPromise = resolveActiveSkillEffect(
      'blue',
      0,
      enchanter,
      'grant',
      undefined,
      grantDeadlySk
    );
    for (let i = 0; i < 30 && !GameState.isAlliedTargetMode; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    window.handleAlliedLaneClick(2);
    await resolveDupPromise;

    assert(
      allyAlreadyDeadly.skills.filter((s) => s.id === 'deadly').length === 1,
      '既に必殺を持つカード(レーン2)を選択しても重複付与されないこと'
    );

    // 3-C. 敵側 Easy AI での実行（未所持・最高パワーの味方に付与されること）
    GameState.aiLevel = AI_LEVEL.EASY;
    const grantSturdySk = { id: 'grant', targetSkill: 'sturdy' };
    const redMetalworker = createCard({
      id: 'metalworker',
      name: '教団の職工',
      owner: 'red',
      power: 4,
      skills: [grantSturdySk],
    });
    const redAlreadySturdy = createCard({
      id: 'red_sturdy',
      owner: 'red',
      power: 8,
      skills: [{ id: 'sturdy' }],
    });
    const redSkilledAlly = createCard({
      id: 'red_skilled',
      owner: 'red',
      power: 6,
      skills: [{ id: 'pierce' }],
    });
    GameState.enemyBoard = [redMetalworker, redAlreadySturdy, redSkilledAlly];
    await resolveActiveSkillEffect(
      'red',
      0,
      redMetalworker,
      'grant',
      undefined,
      grantSturdySk
    );
    assert(
      hasSkill(redSkilledAlly, 'sturdy') && !hasSkill(redMetalworker, 'sturdy'),
      'Easy AI が頑丈未所持かつ最高パワーの能力持ち味方(レーン2)を選んで頑丈を付与すること'
    );

    // 3-D. 自陣にカードが1枚も存在しない場合は選択モードに入らず安全に不発終了すること
    GameState.playerBoard = [null, null, null];
    await resolveActiveSkillEffect(
      'blue',
      0,
      enchanter,
      'grant',
      undefined,
      grantDeadlySk
    );
    assert(
      GameState.isAlliedTargetMode === false,
      '自陣に味方カードが存在しない場合、選択モードに入らず安全に不発終了すること'
    );
  } finally {
    restore();
  }
}

console.log('\n=== 4. 通常AI 直前シミュレーション・choice評価・行動決定 ===');
{
  const restore = backupGameState();
  try {
    GameState.gameMode = 'free';
    GameState.aiLevel = AI_LEVEL.NORMAL;
    GameState.currentTurn = 'enemy';
    GameState.turnCount = 4;
    GameState.firstPlayer = 'blue';
    GameState.extraTurnCount = 0;
    GameState.isBattleEnded = false;
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerMaxHP = 20;
    GameState.enemyMaxHP = 20;
    GameState.playerSP = 0;
    GameState.enemySP = 0;
    GameState.playerDeck = [];
    GameState.enemyDeck = [];
    GameState.playerDiscard = [];
    GameState.enemyDiscard = [];
    GameState.playerHand = [];
    GameState.enemyHand = [];
    GameState.playerSealedLanes = [0, 0, 0];
    GameState.enemySealedLanes = [0, 0, 0];
    GameState.playerConfig = { leaderSkill: null };
    GameState.enemyConfig = { leaderSkill: null };

    // 4-A. evaluateAdhocGrantSkillChoice: 正面に高パワー敵(10)がいるレーン0の低パワー味方(2)に必殺を付けて相打ち撃破を選ぶこと
    const lowAllyFacingBoss = createCard({
      id: 'low_ally',
      owner: 'red',
      power: 2,
      skills: [{ id: 'quick' }],
    });
    const highAllyNoEnemy = createCard({
      id: 'high_ally',
      owner: 'red',
      power: 4,
      skills: [{ id: 'grant', targetSkill: 'deadly' }],
    });
    const hugePlayerCard = createCard({
      id: 'huge_enemy',
      owner: 'blue',
      power: 10,
      skills: [],
    });
    GameState.enemyBoard = [lowAllyFacingBoss, highAllyNoEnemy, null];
    GameState.playerBoard = [hugePlayerCard, null, null];

    const bestDeadlyLane = evaluateAdhocGrantSkillChoice(
      GameState.enemyBoard,
      'deadly',
      'red'
    );
    assert(
      bestDeadlyLane === 0,
      `evaluateAdhocGrantSkillChoice: 正面にパワー10の敵がいるレーン0の味方へ必殺付与を選ぶこと (actual: ${bestDeadlyLane})`
    );

    // 4-B. getUniqueChoiceCombinations & evaluateAdhocSkillChoice:
    // 戦慄の先導者(dread)の choice(grant(deadly) / grant(sturdy)) が重複排除されず2択維持され、有利な必殺を選ぶこと
    const dreadMaster = CARD_MASTER.find((c) => c.id === 'dread');
    const uniqueCombos = getUniqueChoiceCombinations(dreadMaster.choices, 1);
    assert(
      uniqueCombos.length === 2,
      `getUniqueChoiceCombinations: dreadのgrant(deadly)とgrant(sturdy)が別選択肢として2通り維持されること (actual: ${uniqueCombos.length})`
    );

    const dreadCard = createCard({
      ...JSON.parse(JSON.stringify(dreadMaster)),
      owner: 'red',
    });
    GameState.enemyBoard = [lowAllyFacingBoss, dreadCard, null];
    GameState.playerBoard = [hugePlayerCard, null, null];
    const pickedChoices = evaluateAdhocSkillChoice(
      dreadCard,
      dreadCard.choices,
      1,
      'red',
      1
    );
    assert(
      Array.isArray(pickedChoices) &&
        pickedChoices.length === 1 &&
        pickedChoices[0].id === 'grant' &&
        pickedChoices[0].targetSkill === 'deadly',
      `戦慄の先導者の choice 評価が正面の敵(パワー10)突破に有利な grant(deadly) を選択すること (actual: ${JSON.stringify(pickedChoices?.[0])})`
    );

    // 4-C. getBestSimulatedMove: 手札にダーク・エンチャンターのみがある盤面で正常に grant(deadly) アクションを探索・決定できること
    const enchanterMaster = CARD_MASTER.find((c) => c.id === 'enchanter');
    const enchanterHand = createCard({
      ...JSON.parse(JSON.stringify(enchanterMaster)),
      owner: 'red',
    });
    GameState.enemyHand = [enchanterHand];
    GameState.enemyBoard = [null, null, null];
    GameState.playerBoard = [hugePlayerCard, null, null];

    const move = getBestSimulatedMove();
    const hasGrantNode =
      Array.isArray(move?.actionQueue) &&
      move.actionQueue.some(
        (a) => a.type === 'grant' && a.targetSkill === 'deadly'
      );
    assert(
      move && move.index === 0 && move.lane === 0 && hasGrantNode,
      `getBestSimulatedMove: ダーク・エンチャンター単体召喚で正面敵(レーン0)へ出し自身へ必殺付与する手を決定できること (lane: ${move?.lane}, queue: ${JSON.stringify(move?.actionQueue)})`
    );
  } finally {
    restore();
  }
}

console.log(
  '\n=== 5. スキルマスタ・バッジ表示・ポイント・回避アイコン整合性 ==='
);
{
  const genericDesc = SKILLS.grant.desc();
  const deadlyDesc = SKILLS.grant.desc(undefined, {
    id: 'grant',
    targetSkill: 'deadly',
  });
  const sturdyDesc = SKILLS.grant.desc(undefined, {
    id: 'grant',
    targetSkill: 'sturdy',
  });
  const absorbDesc = SKILLS.grant.desc(undefined, {
    id: 'grant',
    targetSkill: 'absorb',
  });

  assert(
    SKILLS.grant.name === '付与' &&
      SKILLS.grant.icon === '🪬' &&
      ACTIVE_SKILLS.includes('grant') &&
      TARGET_RULE_SKILLS.includes('grant') &&
      !SKILLS.grant_deadly &&
      !SKILLS.grant_sturdy &&
      !SKILLS.grant_absorb &&
      SKILL_POINTS.grant?.base === 0 &&
      SKILL_POINTS.grant?.multiplier === 0,
    'SKILLS.grant / ACTIVE_SKILLS / TARGET_RULE_SKILLS / SKILL_POINTS が単一スキル grant（アイコン🪬・基礎点0）へ統合されていること'
  );

  assert(
    genericDesc.includes('指定された能力を付与') &&
      deadlyDesc.includes('「必殺」を付与') &&
      sturdyDesc.includes('「頑丈」を付与') &&
      absorbDesc.includes('「吸収」を付与'),
    `SKILLS.grant.desc が汎用説明および targetSkill 別の具体説明を生成すること (deadly: ${deadlyDesc})`
  );

  const badgeDeadly = getSkillBadgeInfo({ id: 'grant', targetSkill: 'deadly' });
  const badgeSturdy = getSkillBadgeInfo({ id: 'grant', targetSkill: 'sturdy' });
  const badgeAbsorb = getSkillBadgeInfo({ id: 'grant', targetSkill: 'absorb' });
  assert(
    badgeDeadly.fullName === '付与(必殺)' &&
      badgeDeadly.icon === '🪬' &&
      badgeSturdy.fullName === '付与(頑丈)' &&
      badgeAbsorb.fullName === '付与(吸収)' &&
      isSkillMergeExcluded({ id: 'grant', targetSkill: 'deadly' }) === true,
    `getSkillBadgeInfo / isSkillMergeExcluded が召喚・号令と同様に「付与(対象)」表示を返すこと (${badgeDeadly.fullName}, ${badgeSturdy.fullName}, ${badgeAbsorb.fullName})`
  );

  assert(
    SKILLS.dodge.icon === '🪶',
    `SKILLS.dodge のアイコンが羽根(🪶)に変更されていること (actual: ${SKILLS.dodge.icon})`
  );
}

console.log(
  '\n=== 6. 付与(吸収) ({ id: grant, targetSkill: absorb }) のエンジン・実戦・AI検証 ==='
);
{
  const grantAbsorbSk = { id: 'grant', targetSkill: 'absorb' };

  // 6-A. エンジン計算: simulatedLane 指定で能力持ち味方1体のみへ吸収を付与し、重複付与しないこと
  {
    const cultistCard = createCard({
      id: 'cultist',
      name: '紫煙のカルティスト',
      power: 4,
      skills: [grantAbsorbSk],
    });
    const skilledAlly = createCard({
      id: 'ally_pierce',
      power: 6,
      skills: [{ id: 'pierce' }],
    });
    const state = createTestState({
      playerBoard: [cultistCard, skilledAlly, null],
    });
    const events = [];
    applyActiveSkillLogic(
      state,
      'blue',
      0,
      'grant',
      0,
      events,
      null,
      1,
      grantAbsorbSk
    );
    assert(
      hasSkill(skilledAlly, 'absorb') &&
        !hasSkill(cultistCard, 'absorb') &&
        events.length === 1 &&
        events[0].type === 'add_skill' &&
        events[0].skillId === 'absorb' &&
        events[0].lane === 1,
      'エンジン: grant(absorb) で指定レーンの能力持ち味方のみへ吸収が付与されること'
    );

    const eventsDup = [];
    applyActiveSkillLogic(
      state,
      'blue',
      0,
      'grant',
      0,
      eventsDup,
      null,
      1,
      grantAbsorbSk
    );
    assert(
      skilledAlly.skills.filter((s) => s.id === 'absorb').length === 1 &&
        eventsDup.length === 0,
      'エンジン: 既に吸収を持つカードへ重複付与されないこと'
    );
  }

  // 6-B. 実戦ロジック（プレイヤー選択）と通常AI（evaluateAdhocGrantSkillChoice / getBestSimulatedMove）
  const restore = backupGameState();
  try {
    GameState.gameMode = 'free';
    GameState.aiLevel = AI_LEVEL.NORMAL;
    GameState.currentTurn = 'player';
    GameState.turnCount = 4;
    GameState.firstPlayer = 'blue';
    GameState.extraTurnCount = 0;
    GameState.isBattleEnded = false;
    GameState.playerHP = 10;
    GameState.enemyHP = 10;
    GameState.playerMaxHP = 20;
    GameState.enemyMaxHP = 20;
    GameState.playerSP = 0;
    GameState.enemySP = 0;
    GameState.playerDeck = [];
    GameState.enemyDeck = [];
    GameState.playerDiscard = [];
    GameState.enemyDiscard = [];
    GameState.playerHand = [];
    GameState.enemyHand = [];
    GameState.playerSealedLanes = [0, 0, 0];
    GameState.enemySealedLanes = [0, 0, 0];
    GameState.playerConfig = { leaderSkill: null };
    GameState.enemyConfig = { leaderSkill: null };

    // プレイヤー選択: 発動元自身(0)と味方(1)の両方が選べ、選択した味方(1)へ吸収が付与されること
    const pCultist = createCard({
      id: 'cultist',
      name: '紫煙のカルティスト',
      owner: 'blue',
      power: 4,
      skills: [grantAbsorbSk],
    });
    const pBigAlly = createCard({
      id: 'big_ally',
      owner: 'blue',
      power: 8,
      skills: [{ id: 'sturdy' }],
    });
    GameState.playerBoard = [pCultist, pBigAlly, null];
    GameState.enemyBoard = [null, null, null];

    const pPromise = resolveActiveSkillEffect(
      'blue',
      0,
      pCultist,
      'grant',
      undefined,
      grantAbsorbSk
    );
    for (let i = 0; i < 30 && !GameState.isAlliedTargetMode; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert(
      GameState.isAlliedTargetMode === true &&
        GameState.targetValidLanes?.includes(0) &&
        GameState.targetValidLanes?.includes(1),
      '実戦プレイヤー: grant(absorb) 発動時に自身(0)および味方(1)が選択可能であること'
    );
    window.handleAlliedLaneClick(1);
    await pPromise;
    assert(
      hasSkill(pBigAlly, 'absorb') && !hasSkill(pCultist, 'absorb'),
      '実戦プレイヤー: 選択した味方(レーン1)のみへ吸収が付与されること'
    );

    // 通常AI: HP=10で高パワー味方(8)と低パワー味方(2)が並ぶ盤面で、回復量の大きい高パワー味方へ吸収付与を選ぶこと
    GameState.currentTurn = 'enemy';
    const eLow = createCard({
      id: 'e_low',
      owner: 'red',
      power: 2,
      skills: [grantAbsorbSk],
    });
    const eHigh = createCard({
      id: 'e_high',
      owner: 'red',
      power: 8,
      skills: [],
    });
    GameState.enemyBoard = [eLow, eHigh, null];
    GameState.playerBoard = [
      createCard({ id: 'p_blk', owner: 'blue', power: 4, skills: [] }),
      createCard({ id: 'p_blk2', owner: 'blue', power: 4, skills: [] }),
      null,
    ];
    const bestAbsorbLane = evaluateAdhocGrantSkillChoice(
      GameState.enemyBoard,
      'absorb',
      'red'
    );
    assert(
      bestAbsorbLane === 1,
      `evaluateAdhocGrantSkillChoice(absorb): 回復量・生存力に優れる高パワー味方(レーン1)を選ぶこと (actual: ${bestAbsorbLane})`
    );

    // getBestSimulatedMove: 紫煙のカルティスト（grant(absorb)）を手札に持つ通常AIが grant(absorb) アクションを探索・決定できること
    const cultistMaster = CARD_MASTER.find((c) => c.id === 'cultist');
    const cultistHand = createCard({
      ...JSON.parse(JSON.stringify(cultistMaster)),
      owner: 'red',
    });
    GameState.enemyHand = [cultistHand];
    GameState.enemyBoard = [null, eHigh, null];
    GameState.playerBoard = [null, null, null];

    const absorbMove = getBestSimulatedMove();
    const hasAbsorbNode =
      Array.isArray(absorbMove?.actionQueue) &&
      absorbMove.actionQueue.some(
        (a) => a.type === 'grant' && a.targetSkill === 'absorb'
      );
    assert(
      absorbMove && absorbMove.index === 0 && hasAbsorbNode,
      `getBestSimulatedMove: 紫煙のカルティストの召喚で grant(absorb) アクションを決定できること (lane: ${absorbMove?.lane}, queue: ${JSON.stringify(absorbMove?.actionQueue)})`
    );
  } finally {
    restore();
  }
}

console.log(
  '\n=== 7. 運命の邂逅：スキル禁止のピンポイント条件・後方互換検証 ==='
);
{
  const enchanter = CARD_MASTER.find((c) => c.id === 'enchanter');
  const cultist = CARD_MASTER.find((c) => c.id === 'cultist');
  const metalworker = CARD_MASTER.find((c) => c.id === 'metalworker');
  const dread = CARD_MASTER.find((c) => c.id === 'dread');
  const deadlyUnit = createCard({
    id: 'pure_deadly',
    skills: [{ id: 'deadly' }],
  });

  // 7-A. ピンポイント禁止: 「付与(吸収)禁止」は cultist のみに一致
  const banGrantAbsorbRule = {
    id: 'test_ban_grant_absorb',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: [{ id: 'grant', targetSkill: 'absorb' }],
    name: '「付与(吸収)」使用禁止',
    cost: 2,
  };
  assert(
    isCardMatchedByFortuneBanRule(cultist, banGrantAbsorbRule) === true &&
      isCardMatchedByFortuneBanRule(enchanter, banGrantAbsorbRule) === false &&
      isCardMatchedByFortuneBanRule(metalworker, banGrantAbsorbRule) ===
        false &&
      isCardMatchedByFortuneBanRule(dread, banGrantAbsorbRule) === false,
    'ピンポイント禁止 { id: grant, targetSkill: absorb } が紫煙のカルティストのみを禁止すること'
  );

  // 7-B. ピンポイント禁止: 「付与(必殺)禁止」は enchanter と choice内に持つ dread を禁止し、cultist / metalworker は許可
  const banGrantDeadlyRule = {
    id: 'test_ban_grant_deadly',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: [{ id: 'grant', targetSkill: 'deadly' }],
    name: '「付与(必殺)」使用禁止',
    cost: 2,
  };
  assert(
    isCardMatchedByFortuneBanRule(enchanter, banGrantDeadlyRule) === true &&
      isCardMatchedByFortuneBanRule(dread, banGrantDeadlyRule) === true &&
      isCardMatchedByFortuneBanRule(cultist, banGrantDeadlyRule) === false &&
      isCardMatchedByFortuneBanRule(metalworker, banGrantDeadlyRule) ===
        false &&
      isCardMatchedByFortuneBanRule(deadlyUnit, banGrantDeadlyRule) === false,
    'ピンポイント禁止 { id: grant, targetSkill: deadly } が enchanter と dread(choice内)のみを禁止すること'
  );

  // 7-C. 文字列 'grant' 指定: 全ての付与系カードを一括禁止
  const banAllGrantRule = {
    id: 'test_ban_all_grant',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['grant'],
    name: '「付与」使用禁止',
    cost: 2,
  };
  assert(
    isCardMatchedByFortuneBanRule(enchanter, banAllGrantRule) === true &&
      isCardMatchedByFortuneBanRule(cultist, banAllGrantRule) === true &&
      isCardMatchedByFortuneBanRule(metalworker, banAllGrantRule) === true &&
      isCardMatchedByFortuneBanRule(dread, banAllGrantRule) === true &&
      isCardMatchedByFortuneBanRule(deadlyUnit, banAllGrantRule) === false,
    "文字列 'grant' 指定で全ての付与系カード（choice内含む）を一括禁止できること"
  );

  // 7-D. 実マスタ（valkyria: ban_deadly / ban_sturdy）で素の能力とピンポイント付与禁止が連動すること
  const sturdyUnit = createCard({
    id: 'pure_sturdy',
    skills: [{ id: 'sturdy' }],
  });
  const matchedDeadlyPure = findMatchingFortuneBanRule(deadlyUnit, 'valkyria', {
    ban_deadly: true,
  });
  const matchedDeadlyEnchanter = findMatchingFortuneBanRule(
    enchanter,
    'valkyria',
    { ban_deadly: true }
  );
  const matchedDeadlyDread = findMatchingFortuneBanRule(dread, 'valkyria', {
    ban_deadly: true,
  });
  const unmatchedDeadlyCultist = findMatchingFortuneBanRule(
    cultist,
    'valkyria',
    { ban_deadly: true }
  );
  const unmatchedDeadlyMetalworker = findMatchingFortuneBanRule(
    metalworker,
    'valkyria',
    { ban_deadly: true }
  );
  assert(
    matchedDeadlyPure?.id === 'ban_deadly' &&
      matchedDeadlyPure?.name === '「必殺」「付与(必殺)」使用禁止' &&
      matchedDeadlyEnchanter?.id === 'ban_deadly' &&
      matchedDeadlyDread?.id === 'ban_deadly' &&
      unmatchedDeadlyCultist === null &&
      unmatchedDeadlyMetalworker === null,
    'valkyria の ban_deadly が「必殺」および「付与(必殺)」所持カード（choice含む）を禁止し他付与は許可すること'
  );

  const matchedSturdyPure = findMatchingFortuneBanRule(sturdyUnit, 'valkyria', {
    ban_sturdy: true,
  });
  const matchedSturdyMetalworker = findMatchingFortuneBanRule(
    metalworker,
    'valkyria',
    { ban_sturdy: true }
  );
  const matchedSturdyDread = findMatchingFortuneBanRule(dread, 'valkyria', {
    ban_sturdy: true,
  });
  const unmatchedSturdyEnchanter = findMatchingFortuneBanRule(
    enchanter,
    'valkyria',
    { ban_sturdy: true }
  );
  const unmatchedSturdyCultist = findMatchingFortuneBanRule(
    cultist,
    'valkyria',
    { ban_sturdy: true }
  );
  assert(
    matchedSturdyPure?.id === 'ban_sturdy' &&
      matchedSturdyPure?.name === '「頑丈」「付与(頑丈)」使用禁止' &&
      matchedSturdyMetalworker?.id === 'ban_sturdy' &&
      matchedSturdyDread?.id === 'ban_sturdy' &&
      unmatchedSturdyEnchanter === null &&
      unmatchedSturdyCultist === null,
    'valkyria の ban_sturdy が「頑丈」および「付与(頑丈)」所持カード（choice含む）を禁止し他付与は許可すること'
  );

  // 7-E. 将来拡張の targetKeyword ピンポイント一致も機能すること
  assert(
    matchesFortuneSkillBanCondition(
      { id: 'summon', targetKeyword: '傭兵' },
      { id: 'summon', targetKeyword: '傭兵' }
    ) === true &&
      matchesFortuneSkillBanCondition(
        { id: 'summon', targetKeyword: '騎士' },
        { id: 'summon', targetKeyword: '傭兵' }
      ) === false,
    'targetKeyword 条件オブジェクトによるピンポイント一致も正常に機能すること'
  );
}

console.log(`\n結果: ${passedCount}件成功 / ${failedCount}件失敗`);
if (failedCount > 0) {
  process.exit(1);
}
