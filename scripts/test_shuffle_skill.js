/**
 * 「攪乱（shuffle）」スキルの手札のみ山札戻し・墓地維持・トークン消滅・山札切れドローのユニットテスト
 * 実行コマンド: node scripts/test_shuffle_skill.js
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

const { SKILLS } = await import('../src/utils/constants/skills.js');
const { resolveActiveSkillEffect } = await import('../src/game/skillLogic.js');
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
 * @param {string} id - カードID
 * @param {object} [overrides={}] - 上書きプロパティ
 * @returns {object} テスト用カードオブジェクト
 */
function makeCard(id, overrides = {}) {
  const power = overrides.power ?? 3;
  return {
    id,
    baseId: id,
    uid: `orig_${id}_${Math.random().toString(36).slice(2, 7)}`,
    name: overrides.name || id,
    owner: overrides.owner || 'blue',
    power,
    basePower: power,
    currentPower: power,
    skills: [],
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
    'isBattleEnded',
    'playerHP',
    'enemyHP',
    'playerMaxHP',
    'enemyMaxHP',
    'playerBoard',
    'enemyBoard',
    'playerHand',
    'enemyHand',
    'playerDeck',
    'enemyDeck',
    'playerDiscard',
    'enemyDiscard',
    'valkyriaGuardBlue',
    'valkyriaGuardRed',
  ];
  const snap = {};
  for (const k of keys) {
    snap[k] = GameState[k];
  }
  return () => {
    for (const k of keys) {
      GameState[k] = snap[k];
    }
  };
}

const restore = backupGameState();
try {
  GameState.gameMode = 'free';
  GameState.isBattleEnded = false;
  GameState.playerMaxHP = 20;
  GameState.enemyMaxHP = 20;
  GameState.valkyriaGuardBlue = 0;
  GameState.valkyriaGuardRed = 0;

  const shufflerCard = makeCard('shuffler', {
    name: 'シャッフラー',
    power: 5,
    skills: [{ id: 'shuffle' }],
  });

  console.log(
    '=== 1. 通常ケース（手札のみ戻し・お互いの墓地が完全に維持される） ==='
  );
  {
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerBoard = [shufflerCard, null, null];
    GameState.enemyBoard = [null, null, null];

    const pHand1 = makeCard('p_h1');
    const pHand2 = makeCard('p_h2');
    const pDeck = [
      makeCard('p_d1'),
      makeCard('p_d2'),
      makeCard('p_d3'),
      makeCard('p_d4'),
      makeCard('p_d5'),
    ];
    const pGrave = [makeCard('p_g1'), makeCard('p_g2'), makeCard('p_g3')];
    const eHand = [
      makeCard('e_h1', { owner: 'red' }),
      makeCard('e_h2', { owner: 'red' }),
      makeCard('e_h3', { owner: 'red' }),
    ];
    const eDeck = [
      makeCard('e_d1', { owner: 'red' }),
      makeCard('e_d2', { owner: 'red' }),
      makeCard('e_d3', { owner: 'red' }),
      makeCard('e_d4', { owner: 'red' }),
    ];
    const eGrave = [
      makeCard('e_g1', { owner: 'red' }),
      makeCard('e_g2', { owner: 'red' }),
    ];

    const origUids = new Set([
      pHand1.uid,
      pHand2.uid,
      ...pDeck.map((c) => c.uid),
      ...eHand.map((c) => c.uid),
      ...eDeck.map((c) => c.uid),
    ]);

    GameState.playerHand = [pHand1, pHand2];
    GameState.playerDeck = [...pDeck];
    GameState.playerDiscard = [...pGrave];
    GameState.enemyHand = [...eHand];
    GameState.enemyDeck = [...eDeck];
    GameState.enemyDiscard = [...eGrave];

    await resolveActiveSkillEffect(
      'blue',
      0,
      shufflerCard,
      'shuffle',
      undefined
    );

    assert(
      GameState.playerHand.length === 2 && GameState.playerDeck.length === 5,
      `プレイヤー: 手札2枚・山札5枚を維持していること (hand: ${GameState.playerHand.length}, deck: ${GameState.playerDeck.length})`
    );
    assert(
      GameState.playerDiscard.length === 3 &&
        GameState.playerDiscard.map((c) => c.id).join(',') === 'p_g1,p_g2,p_g3',
      `プレイヤー: 墓地3枚がリセットされずそのまま残っていること (grave: ${GameState.playerDiscard.map((c) => c.id).join(',')})`
    );
    assert(
      ![...GameState.playerHand, ...GameState.playerDeck].some((c) =>
        c.id.startsWith('p_g')
      ),
      'プレイヤー: 墓地カードが手札・山札へ混入していないこと'
    );
    assert(
      GameState.enemyHand.length === 3 && GameState.enemyDeck.length === 4,
      `相手: 手札3枚・山札4枚を維持していること (hand: ${GameState.enemyHand.length}, deck: ${GameState.enemyDeck.length})`
    );
    assert(
      GameState.enemyDiscard.length === 2 &&
        GameState.enemyDiscard.map((c) => c.id).join(',') === 'e_g1,e_g2',
      `相手: 墓地2枚がリセットされずそのまま残っていること (grave: ${GameState.enemyDiscard.map((c) => c.id).join(',')})`
    );
    assert(
      ![...GameState.enemyHand, ...GameState.enemyDeck].some((c) =>
        c.id.startsWith('e_g')
      ),
      '相手: 墓地カードが手札・山札へ混入していないこと'
    );
    assert(
      GameState.playerHand.every((c) => !origUids.has(c.uid)) &&
        GameState.enemyHand.every((c) => !origUids.has(c.uid)),
      '引き直された手札カードに新しいユニークUIDが割り当てられていること'
    );
  }

  console.log(
    '\n=== 2. トークン混在ケース（山札十分：トークン消滅＆墓地維持） ==='
  );
  {
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerHand = [
      makeCard('p_normal1'),
      makeCard('token_void', { isToken: true, power: 0 }),
      makeCard('token_void', { isToken: true, power: 0 }),
    ];
    GameState.playerDeck = [
      makeCard('p_d1'),
      makeCard('p_d2'),
      makeCard('p_d3'),
      makeCard('p_d4'),
    ];
    GameState.playerDiscard = [
      makeCard('p_g1'),
      makeCard('p_g2'),
      makeCard('p_g3'),
    ];
    GameState.enemyHand = [];
    GameState.enemyDeck = [makeCard('e_d1', { owner: 'red' })];
    GameState.enemyDiscard = [makeCard('e_g1', { owner: 'red' })];

    await resolveActiveSkillEffect(
      'blue',
      0,
      shufflerCard,
      'shuffle',
      undefined
    );

    assert(
      GameState.playerHand.length === 3 && GameState.playerDeck.length === 2,
      `トークン2枚消滅後、通常1+山札4=5枚から3枚引き直し(手札3・山札2)となること (hand: ${GameState.playerHand.length}, deck: ${GameState.playerDeck.length})`
    );
    assert(
      ![...GameState.playerHand, ...GameState.playerDeck].some(
        (c) => c.isToken || c.id.startsWith('token_')
      ),
      'トークンが山札・手札に紛れ込まず消滅していること'
    );
    assert(
      GameState.playerDiscard.length === 3 && GameState.playerHP === 20,
      `山札十分のため墓地3枚とHP20が一切変更されていないこと (grave: ${GameState.playerDiscard.length}, HP: ${GameState.playerHP})`
    );
  }

  console.log(
    '\n=== 3. トークン混在＋山札不足ケース（通常ドロールールの山札補充が適用） ==='
  );
  {
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerHand = [
      makeCard('p_normal1'),
      makeCard('token_void', { isToken: true, power: 0 }),
      makeCard('token_void', { isToken: true, power: 0 }),
    ];
    GameState.playerDeck = [];
    GameState.playerDiscard = [
      makeCard('p_g1'),
      makeCard('p_g2'),
      makeCard('p_g3'),
      makeCard('p_g4'),
      makeCard('p_g5'),
    ];
    GameState.enemyHand = [];
    GameState.enemyDeck = [makeCard('e_d1', { owner: 'red' })];
    GameState.enemyDiscard = [makeCard('e_g1', { owner: 'red' })];

    await resolveActiveSkillEffect(
      'blue',
      0,
      shufflerCard,
      'shuffle',
      undefined
    );

    assert(
      GameState.playerHand.length === 3 &&
        GameState.playerDeck.length === 3 &&
        GameState.playerDiscard.length === 0 &&
        GameState.playerHP === 10,
      `トークン消滅で山札不足時、通常ドロー補充(墓地→山札＋HP半減)により減った3枚を引き切れること (hand: ${GameState.playerHand.length}, deck: ${GameState.playerDeck.length}, grave: ${GameState.playerDiscard.length}, HP: ${GameState.playerHP})`
    );
  }

  console.log('\n=== 4. 手札0枚陣営の境界ケース ===');
  {
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerHand = [];
    GameState.playerDeck = [
      makeCard('p_d1'),
      makeCard('p_d2'),
      makeCard('p_d3'),
    ];
    GameState.playerDiscard = [
      makeCard('p_g1'),
      makeCard('p_g2'),
      makeCard('p_g3'),
      makeCard('p_g4'),
    ];
    GameState.enemyHand = [
      makeCard('e_h1', { owner: 'red' }),
      makeCard('e_h2', { owner: 'red' }),
    ];
    GameState.enemyDeck = [
      makeCard('e_d1', { owner: 'red' }),
      makeCard('e_d2', { owner: 'red' }),
      makeCard('e_d3', { owner: 'red' }),
    ];
    GameState.enemyDiscard = [
      makeCard('e_g1', { owner: 'red' }),
      makeCard('e_g2', { owner: 'red' }),
    ];

    await resolveActiveSkillEffect(
      'blue',
      0,
      shufflerCard,
      'shuffle',
      undefined
    );

    assert(
      GameState.playerHand.length === 0 &&
        GameState.playerDeck.length === 3 &&
        GameState.playerDiscard.length === 4,
      '手札0枚の陣営は手札0・山札3・墓地4のまま維持されること'
    );
    assert(
      GameState.enemyHand.length === 2 &&
        GameState.enemyDeck.length === 3 &&
        GameState.enemyDiscard.length === 2,
      '相手のみ手札2枚が引き直され、相手の墓地2枚はそのまま維持されること'
    );
  }

  console.log('\n=== 5. スキルマスタ説明文の整合性 ===');
  {
    const desc = SKILLS.shuffle.desc();
    assert(
      SKILLS.shuffle.name === '攪乱',
      `SKILLS.shuffle.name が「攪乱」であること (actual: ${SKILLS.shuffle.name})`
    );
    assert(
      typeof desc === 'string' &&
        !desc.includes('墓地') &&
        desc.includes('お互いの手札を全てデッキに戻す') &&
        desc.includes('減った手札と同数のカードを引く'),
      `SKILLS.shuffle.desc() が墓地リセットなしの仕様を正しく説明していること (actual: ${desc})`
    );
  }
} finally {
  restore();
}

console.log(`\n結果: ${passedCount}件成功 / ${failedCount}件失敗`);
if (failedCount > 0) {
  process.exit(1);
}
