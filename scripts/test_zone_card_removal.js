/**
 * ゾーン間カード検索・削除統一（findCardIndexInZone / 回収 / 再帰 / 探索 / エンジン対称性）の回帰テスト
 * 実行コマンド: node scripts/test_zone_card_removal.js
 */

import fs from 'fs';
import path from 'path';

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

const { findCardIndexInZone } = await import('../src/utils/gameUtils.js');
const { GameState } = await import('../src/state/gameState.js');
const { resolveActiveSkillEffect } = await import('../src/game/skillLogic.js');
const {
  encodeDualDiscardSelectionTokens,
  encodeSingleDiscardSelectionTokens,
  waitPlayerDiscardSelection,
  waitPlayerDualDiscardSelection,
} = await import('../src/game/battle/battleSelection.js');
const { resolveRemoteChoiceWait } =
  await import('../src/game/battle/onlineChoiceSync.js');
const { applyActiveSkillLogic } =
  await import('../src/game/engine/activeSkills.js');
const { applyLeaderSkillLogic } =
  await import('../src/game/engine/leaderSkills.js');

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
 * @param {string} baseId - マスタカードID
 * @param {object} [overrides={}] - 上書きプロパティ
 * @returns {object} テスト用カードオブジェクト
 */
function makeCard(baseId, overrides = {}) {
  const power = overrides.power ?? 3;
  return {
    id: overrides.id ?? baseId,
    baseId,
    uid:
      'uid' in overrides
        ? overrides.uid
        : `test_${baseId}_${Math.random().toString(36).slice(2, 8)}`,
    name: overrides.name || baseId,
    owner: overrides.owner || 'blue',
    power,
    basePower: power,
    currentPower: power,
    skills: [],
    isPremium: overrides.isPremium ?? false,
    isShine: overrides.isShine ?? false,
    ...overrides,
  };
}

/**
 * GameState をテスト用の初期状態へリセットする。
 *
 * @returns {void}
 */
function resetGameState() {
  GameState.gameMode = 'practice';
  GameState.playerHand = [];
  GameState.enemyHand = [];
  GameState.playerDeck = [];
  GameState.enemyDeck = [];
  GameState.playerDiscard = [];
  GameState.enemyDiscard = [];
  GameState.playerBoard = [null, null, null];
  GameState.enemyBoard = [null, null, null];
  GameState.playerSealedLanes = [0, 0, 0];
  GameState.enemySealedLanes = [0, 0, 0];
  GameState.discardSelectedIndices = [];
  GameState.isDiscardingMode = false;
  GameState.aiDecision = null;
  window.showDiscardSelectionModalReact = null;
  window.closeDiscardSelectionModalReact = null;
  window.finishHandSelection = null;
}

/**
 * waitPlayerHandSelection が準備されるのを待ってから指定インデックスで確定させる。
 *
 * @param {number[]} indices - 選択する手札インデックス配列
 * @returns {Promise<void>}
 */
function scheduleHandSelection(indices) {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (typeof window.finishHandSelection === 'function') {
        clearInterval(timer);
        GameState.discardSelectedIndices = [...indices];
        window.finishHandSelection();
        resolve();
      }
    }, 5);
  });
}

console.log('=== ゾーン間カード検索・削除統一 回帰テスト ===\n');

// ---------------------------------------------------------------------------
// 1. findCardIndexInZone ユニット検証
// ---------------------------------------------------------------------------
console.log('--- 1. findCardIndexInZone ユニット検証 ---');
{
  const c0 = makeCard('golem', { uid: 'u_0', isShine: false });
  const c1 = makeCard('golem', { uid: 'u_1', isShine: true });
  const zone = [c0, c1];

  assert(
    findCardIndexInZone(zone, c1) === 1,
    '同一参照のカードを最優先で特定できること'
  );
  assert(
    findCardIndexInZone(zone, { ...c1, fromTab: 'blue' }) === 1,
    '浅いコピーオブジェクトでも uid 一致で正確な個体を特定できること'
  );
  assert(
    findCardIndexInZone(zone, makeCard('golem', { uid: 'u_missing' })) === -1,
    '全要素に uid がある配列で存在しない uid を渡した場合、同名別個体に誤フォールバックせず -1 を返すこと'
  );

  // uid 未設定時のシャイン / プレミアム個体区別
  const noUidNormal = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    isShine: false,
    isPremium: false,
  });
  const noUidShine = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    isShine: true,
    isPremium: false,
  });
  const noUidZone = [noUidNormal, noUidShine];
  assert(
    findCardIndexInZone(noUidZone, { ...noUidShine }) === 1,
    'uid 未設定の同名カード混在時、isShine が一致する個体を優先特定できること'
  );

  // uid 未設定で一意な id と共通 baseId が混在する場合、id 一致を baseId より優先
  const instA = makeCard('golem', {
    uid: undefined,
    id: 'blue_init_1_0',
    isShine: true,
  });
  const instB = makeCard('golem', {
    uid: undefined,
    id: 'blue_init_1_5',
    isShine: true,
  });
  assert(
    findCardIndexInZone([instA, instB], { ...instB }) === 1,
    'uid 未設定でも一意 id 一致が共通 baseId 一致より優先されること'
  );
}

// ---------------------------------------------------------------------------
// 2. 回収（salvage）複数選択＆捨てたばかりのカード実動作テスト
// ---------------------------------------------------------------------------
console.log(
  '\n--- 2. 回収（salvage）複数選択・捨てたばかりのカード実動作テスト ---'
);
{
  resetGameState();
  const handCardA = makeCard('golem', { uid: 'blue_h_1', isShine: false });
  const handCardB = makeCard('golem', { uid: 'blue_h_2', isShine: true });
  const oldGraveA = makeCard('knight', { uid: 'blue_g_1' });
  const oldGraveB = makeCard('knight', { uid: 'blue_g_2' });
  GameState.playerHand = [handCardA, handCardB];
  GameState.playerDiscard = [oldGraveA, oldGraveB];

  // モーダルが「捨てたばかりのカード2枚」の浅いコピー（旧不具合再現条件）を返しても墓地から確実に削除されることを検証
  window.showDiscardSelectionModalReact = (validCards, _maxPow, onSelect) => {
    const justDropped = validCards.filter(
      (c) => c.uid === 'blue_h_1' || c.uid === 'blue_h_2'
    );
    // あえてスプレッドコピーを返すことで参照不一致でも安全に削除されることを検証
    onSelect(justDropped.map((c) => ({ ...c, fromTab: 'blue' })));
  };

  const handPromise = scheduleHandSelection([0, 1]);
  const skillPromise = resolveActiveSkillEffect(
    'blue',
    0,
    makeCard('salvager'),
    'salvage',
    2,
    null,
    null,
    { id: 'salvage', value: 2 }
  );
  await Promise.all([handPromise, skillPromise]);

  assert(
    GameState.playerHand.length === 2,
    '回収2で2枚捨てて2枚回収すると手札枚数が2枚になること'
  );
  assert(
    GameState.playerDiscard.length === 2,
    '捨てたばかりの2枚を回収した際、墓地にも残らず元の2枚だけが残ること'
  );
  assert(
    !GameState.playerDiscard.some(
      (c) => c.uid === 'blue_h_1' || c.uid === 'blue_h_2'
    ),
    '回収した2枚のカードが墓地配列から確実に削除されていること'
  );
  assert(
    GameState.playerHand.some((c) => c.isShine === true) &&
      GameState.playerHand.some((c) => c.isShine === false),
    '回収した2枚のシャイン属性がそれぞれ正しく手札へ引き継がれていること'
  );
}

// ---------------------------------------------------------------------------
// 3. 再帰（recurse）オンライン受信・AI・fromTab欠落テスト
// ---------------------------------------------------------------------------
console.log(
  '\n--- 3. 再帰（recurse）オンライン受信・AI・fromTab欠落テスト ---'
);
{
  // 3-A. オンライン対戦で相手（red）が青墓地1枚＋赤墓地1枚を選んだケース
  resetGameState();
  GameState.gameMode = 'online';
  const blueGraveCard = makeCard('golem', {
    uid: 'blue_init_1_0',
    owner: 'blue',
  });
  const redGraveCard = makeCard('knight', {
    uid: 'red_init_1_0',
    owner: 'red',
  });
  GameState.playerDiscard = [blueGraveCard];
  GameState.enemyDiscard = [redGraveCard];

  const recursePromise = resolveActiveSkillEffect(
    'red',
    0,
    makeCard('recurser', { owner: 'red' }),
    'recurse',
    2,
    null,
    null,
    { id: 'recurse', value: 2 }
  );
  // 非同期待機登録直後にリモート選択（相手端末から届いた両墓地のUID文字列）を解決
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait('blue_init_1_0,red_init_1_0');
  await recursePromise;

  assert(
    GameState.playerDiscard.length === 0 && GameState.playerDeck.length === 1,
    'オンライン再帰で相手が青墓地のカードを選んだ場合、青墓地から消えて青山札へ戻ること'
  );
  assert(
    GameState.enemyDiscard.length === 0 && GameState.enemyDeck.length === 1,
    'オンライン再帰で相手が赤墓地のカードを選んだ場合、赤墓地から消えて赤山札へ戻ること'
  );

  // 3-B. オフライン AI（owner === 'red'）の waitPlayerDualDiscardSelection で fromTab: 'red' が付与されること
  resetGameState();
  const aiGraveCard = makeCard('golem', { uid: 'red_ai_1', owner: 'red' });
  const aiSelected = await waitPlayerDualDiscardSelection(
    [makeCard('knight', { uid: 'blue_1', owner: 'blue' })],
    [aiGraveCard],
    2,
    'red',
    'title',
    'desc'
  );
  assert(
    aiSelected.length === 1 && aiSelected[0].fromTab === 'red',
    'AIのデュアル墓地選択結果に fromTab: "red" が一貫付与されること'
  );

  // 3-C. 万一 fromTab 未設定のカードが返った場合でも recurse が正しい墓地から削除できること
  resetGameState();
  const bCard = makeCard('golem', { uid: 'blue_no_tab', owner: 'blue' });
  const rCard = makeCard('knight', { uid: 'red_no_tab', owner: 'red' });
  GameState.playerDiscard = [bCard];
  GameState.enemyDiscard = [rCard];
  window.showDiscardSelectionModalReact = (
    _blueCards,
    _maxPow,
    onSelect,
    opts
  ) => {
    // fromTab を持たないオブジェクトを返却してフォールバック動作を検証
    onSelect([{ ...bCard }, { ...opts.redCards[0] }]);
  };
  await resolveActiveSkillEffect(
    'blue',
    0,
    makeCard('recurser'),
    'recurse',
    2,
    null,
    null,
    { id: 'recurse', value: 2 }
  );
  assert(
    GameState.playerDiscard.length === 0 &&
      GameState.enemyDiscard.length === 0 &&
      GameState.playerDeck.length === 1 &&
      GameState.enemyDeck.length === 1,
    'fromTab 欠落カードでも recurse が両墓地から正確に削除・山札戻しできること'
  );
}

// ---------------------------------------------------------------------------
// 4. 探索（explore）同名別個体（通常版＋シャイン版）の誤削除防止テスト
// ---------------------------------------------------------------------------
console.log('\n--- 4. 探索（explore）同名別個体の誤削除防止テスト ---');
{
  resetGameState();
  const normalGolem = makeCard('golem', {
    uid: 'deck_golem_normal',
    isShine: false,
  });
  const shineGolem = makeCard('golem', {
    uid: 'deck_golem_shine',
    isShine: true,
  });
  // 先頭に通常版、後ろにシャイン版を配置
  GameState.playerDeck = [normalGolem, shineGolem];
  GameState.playerHand = [];

  window.showDiscardSelectionModalReact = (validCards, _maxPow, onSelect) => {
    const picked = validCards.find((c) => c.uid === 'deck_golem_shine');
    onSelect({ ...picked });
  };

  // 探索後の手札1枚破棄プロンプトをキャンセル（空選択で確定）
  const handDiscardPromise = scheduleHandSelection([]);
  const explorePromise = resolveActiveSkillEffect(
    'blue',
    0,
    makeCard('explorer'),
    'explore',
    1,
    null,
    null,
    { id: 'explore', value: 1 }
  );
  await Promise.all([handDiscardPromise, explorePromise]);

  assert(
    GameState.playerDeck.length === 1 &&
      GameState.playerDeck[0].uid === 'deck_golem_normal',
    '探索で後ろのシャイン個体を選んだ際、先頭の通常版ではなく本命のシャイン個体が山札から削除されること'
  );
  assert(
    GameState.playerHand.length === 1 &&
      GameState.playerHand[0].isShine === true,
    '探索で手札に加わったカードがシャイン属性を保持していること'
  );
}

// ---------------------------------------------------------------------------
// 5. エンジン側（activeSkills / leaderSkills）の墓地削除検証
// ---------------------------------------------------------------------------
console.log('\n--- 5. エンジン側（activeSkills / leaderSkills）検証 ---');
{
  // engine/activeSkills.js の salvage
  const g1 = makeCard('golem', { uid: 'eng_g1', power: 5 });
  const g2 = makeCard('knight', { uid: 'eng_g2', power: 2 });
  const simState = {
    playerHand: [makeCard('knight', { uid: 'eng_h1', power: 1 })],
    enemyHand: [],
    playerDiscard: [g1, g2],
    enemyDiscard: [],
    playerBoard: [makeCard('salvager'), null, null],
    enemyBoard: [null, null, null],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
    playerDeck: [],
    enemyDeck: [],
    playerHP: 20,
    enemyHP: 20,
    playerSP: 5,
    enemySP: 5,
  };
  applyActiveSkillLogic(simState, 'blue', 0, 'salvage', 1);
  assert(
    simState.playerDiscard.length === 1 &&
      simState.playerDiscard[0].uid === 'eng_g2',
    'engine/activeSkills.js の salvage が対象カードを1枚だけ墓地から削除すること'
  );

  // engine/leaderSkills.js の overdrive（自墓地・相手墓地の同名異パワーから各1枚のみ正確に削除）
  const odMyLow = makeCard('golem', {
    uid: 'od_my_low',
    id: 'golem',
    power: 2,
  });
  const odMyHigh = makeCard('golem', {
    uid: 'od_my_high',
    id: 'golem',
    power: 7,
  });
  const odOppLow = makeCard('knight', {
    uid: 'od_opp_low',
    id: 'knight',
    owner: 'red',
    power: 1,
  });
  const odOppHigh = makeCard('knight', {
    uid: 'od_opp_high',
    id: 'knight',
    owner: 'red',
    power: 6,
  });
  const odState = {
    playerHand: [],
    enemyHand: [],
    playerDiscard: [odMyLow, odMyHigh],
    enemyDiscard: [odOppLow, odOppHigh],
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
    playerDeck: [],
    enemyDeck: [],
    playerHP: 20,
    enemyHP: 20,
    playerSP: 5,
    enemySP: 5,
  };
  applyLeaderSkillLogic(odState, 'blue', 'overdrive', [0, 1]);
  assert(
    odState.playerDiscard.length === 1 &&
      odState.playerDiscard[0].uid === 'od_my_low' &&
      odState.enemyDiscard.length === 1 &&
      odState.enemyDiscard[0].uid === 'od_opp_low',
    'engine/leaderSkills.js の overdrive が自墓地・相手墓地それぞれで同名異パワーのうち選択個体のみを削除すること'
  );

  // engine/leaderSkills.js の devilhunter_resurrect（同名カード2枚のうち高パワー側1枚だけ削除）
  const dhLow = makeCard('golem', { uid: 'dh_low', id: 'golem', power: 2 });
  const dhHigh = makeCard('golem', { uid: 'dh_high', id: 'golem', power: 6 });
  const dhState = {
    playerHand: [],
    enemyHand: [],
    playerDiscard: [dhLow, dhHigh],
    enemyDiscard: [],
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
    playerDeck: [],
    enemyDeck: [],
    playerHP: 20,
    enemyHP: 20,
    playerSP: 5,
    enemySP: 5,
  };
  applyLeaderSkillLogic(dhState, 'blue', 'devilhunter_resurrect', [0]);
  assert(
    dhState.playerDiscard.length === 1 &&
      dhState.playerDiscard[0].uid === 'dh_low',
    'engine/leaderSkills.js の devilhunter_resurrect が同名異パワーのうち選択した個体だけを墓地から削除すること'
  );
}

// ---------------------------------------------------------------------------
// 6. オンライン同期：UIDなし同名カードの個体単位往復テスト
// ---------------------------------------------------------------------------
console.log(
  '\n--- 6. オンライン同期：UIDなし同名カードの個体単位往復テスト ---'
);
{
  // 6-A. 両墓地に UID なし・同一 ID ('golem') があり、maxChoices=2 で送信側が自墓地側だけを選んだ往復同期
  const senderBlueGolem = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'blue',
    isShine: false,
  });
  const senderRedGolem = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'red',
    isShine: true,
  });
  const sentTokensSelfOnly = encodeDualDiscardSelectionTokens(
    [{ ...senderBlueGolem, fromTab: 'blue', fromIndex: 0 }],
    [senderBlueGolem],
    [senderRedGolem],
    'blue'
  );
  assert(
    sentTokensSelfOnly.length === 1 &&
      sentTokensSelfOnly[0] === '__dual__:self:0:golem',
    'UIDなしカードで自墓地側を選んだ際、出所・位置付きトークン __dual__:self:0:golem を生成すること'
  );

  // 受信側（相手視点：送信者の自墓地＝受信者の enemyDiscard、送信者の相手墓地＝受信者の playerDiscard）
  resetGameState();
  GameState.gameMode = 'online';
  const recvBlueGolem = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'blue',
    isShine: true,
  });
  const recvRedGolem = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'red',
    isShine: false,
  });
  GameState.playerDiscard = [recvBlueGolem];
  GameState.enemyDiscard = [recvRedGolem];

  const selfOnlyPromise = resolveActiveSkillEffect(
    'red',
    0,
    makeCard('recurser', { owner: 'red' }),
    'recurse',
    2,
    null,
    null,
    { id: 'recurse', value: 2 }
  );
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait(sentTokensSelfOnly.join(','));
  await selfOnlyPromise;

  assert(
    GameState.enemyDiscard.length === 0 &&
      GameState.enemyDeck.length === 1 &&
      GameState.playerDiscard.length === 1 &&
      GameState.playerDeck.length === 0,
    '両墓地に UID なし golem があり送信側が自墓地側1枚だけを選んだ場合、受信側でも赤墓地1枚のみが赤山札へ戻り青墓地は未変更であること'
  );

  // 6-B. 送信側が相手墓地（red）側1枚だけを選んだ場合の往復同期
  const sentTokensOppOnly = encodeDualDiscardSelectionTokens(
    [{ ...senderRedGolem, fromTab: 'red', fromIndex: 0 }],
    [senderBlueGolem],
    [senderRedGolem],
    'blue'
  );
  assert(
    sentTokensOppOnly.length === 1 &&
      sentTokensOppOnly[0] === '__dual__:opp:0:golem',
    'UIDなしカードで相手墓地側を選んだ際、出所・位置付きトークン __dual__:opp:0:golem を生成すること'
  );

  resetGameState();
  GameState.gameMode = 'online';
  GameState.playerDiscard = [
    makeCard('golem', { uid: undefined, id: 'golem', owner: 'blue' }),
  ];
  GameState.enemyDiscard = [
    makeCard('golem', { uid: undefined, id: 'golem', owner: 'red' }),
  ];

  const oppOnlyPromise = resolveActiveSkillEffect(
    'red',
    0,
    makeCard('recurser', { owner: 'red' }),
    'recurse',
    2,
    null,
    null,
    { id: 'recurse', value: 2 }
  );
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait(sentTokensOppOnly.join(','));
  await oppOnlyPromise;

  assert(
    GameState.playerDiscard.length === 0 &&
      GameState.playerDeck.length === 1 &&
      GameState.enemyDiscard.length === 1 &&
      GameState.enemyDeck.length === 0,
    '両墓地に UID なし golem があり送信側が相手墓地側1枚だけを選んだ場合、受信側でも青墓地1枚のみが青山札へ戻り赤墓地は未変更であること'
  );

  // 6-C. 同一墓地に UID なし同名2個体（通常[0]・シャイン[1]）があり2枚目だけを選んだ往復同期
  const sameGraveNormal = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'blue',
    isShine: false,
  });
  const sameGraveShine = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'blue',
    isShine: true,
  });
  const sentSecondOnly = encodeDualDiscardSelectionTokens(
    [{ ...sameGraveShine, fromTab: 'blue', fromIndex: 1 }],
    [sameGraveNormal, sameGraveShine],
    [],
    'blue'
  );
  resetGameState();
  GameState.gameMode = 'online';
  const recvEnemyNormal = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'red',
    isShine: false,
  });
  const recvEnemyShine = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    owner: 'red',
    isShine: true,
  });
  const dualSecondPromise = waitPlayerDualDiscardSelection(
    [],
    [recvEnemyNormal, recvEnemyShine],
    2,
    'red',
    'title',
    'desc'
  );
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait(sentSecondOnly.join(','));
  const dualSecondResult = await dualSecondPromise;
  assert(
    dualSecondResult.length === 1 &&
      dualSecondResult[0].isShine === true &&
      dualSecondResult[0].fromTab === 'red' &&
      dualSecondResult[0].fromIndex === 1,
    '同一墓地に UID なし同名2個体がある状態で2枚目だけを選んだ場合、受信側でも2枚目の1個体だけが復元されること'
  );

  // 6-D. 旧形式の裸ID文字列（'golem'）を1件受信した場合でも未選択の2枚目を巻き込まないこと
  resetGameState();
  GameState.gameMode = 'online';
  const legacyDualPromise = waitPlayerDualDiscardSelection(
    [makeCard('golem', { uid: undefined, id: 'golem', owner: 'blue' })],
    [makeCard('golem', { uid: undefined, id: 'golem', owner: 'red' })],
    2,
    'red',
    'title',
    'desc'
  );
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait('golem');
  const legacyDualResult = await legacyDualPromise;
  assert(
    legacyDualResult.length === 1,
    '旧形式の裸ID文字列 "golem" を1件受信した場合でも、1個体のみを復元し未選択の2枚目を巻き込まないこと'
  );

  // 6-E. 一意 UID ありカードは既存形式と完全互換の文字列トークンを維持すること
  const uidBlue = makeCard('golem', { uid: 'blue_init_1_0', owner: 'blue' });
  const uidRed = makeCard('knight', { uid: 'red_init_1_0', owner: 'red' });
  const uidTokens = encodeDualDiscardSelectionTokens(
    [
      { ...uidBlue, fromTab: 'blue', fromIndex: 0 },
      { ...uidRed, fromTab: 'red', fromIndex: 0 },
    ],
    [uidBlue],
    [uidRed],
    'blue'
  );
  assert(
    uidTokens.join(',') === 'blue_init_1_0,red_init_1_0',
    '一意 UID を持つカードは既存形式（接頭辞なしの UID カンマ区切り）と完全互換であること'
  );

  // 6-F. 単一墓地選択（waitPlayerDiscardSelection）でも UID なし同名2枚から2枚目1枚のみを往復復元できること
  const singleGolem0 = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    isShine: false,
  });
  const singleGolem1 = makeCard('golem', {
    uid: undefined,
    id: 'golem',
    isShine: true,
  });
  const singleTokens = encodeSingleDiscardSelectionTokens(
    [singleGolem1],
    [singleGolem0, singleGolem1]
  );
  resetGameState();
  GameState.gameMode = 'online';
  const singleRecvPromise = waitPlayerDiscardSelection(
    [singleGolem0, singleGolem1],
    999,
    'red',
    'title',
    'desc',
    false,
    2
  );
  await new Promise((r) => setTimeout(r, 20));
  resolveRemoteChoiceWait(singleTokens.join(','));
  const singleRecvResult = await singleRecvPromise;
  assert(
    singleRecvResult.length === 1 && singleRecvResult[0] === singleGolem1,
    '単一墓地の複数選択でも UID なし同名2枚のうち2枚目1個体のみを正確に往復復元できること'
  );
}

// ---------------------------------------------------------------------------
// 7. ソースコード静的整合性検証
// ---------------------------------------------------------------------------
console.log('\n--- 7. ソースコード静的整合性検証 ---');
{
  const readSrc = (rel) =>
    fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

  const modalsSrc = readSrc('src/components/GlobalModals.jsx');
  const skillSrc = readSrc('src/game/skillLogic.js');
  const leaderSrc = readSrc('src/game/leaderSkills.js');

  assert(
    modalsSrc.includes('discardSelectionData.isDual ||') &&
      modalsSrc.includes('fromTab: item.tab') &&
      modalsSrc.includes('fromIndex: item.idx') &&
      modalsSrc.includes(': item.card'),
    'GlobalModals.jsx で isDual の複数選択・fromIndex 付与と単一墓地選択時の参照維持が実装されていること'
  );
  assert(
    !skillSrc.includes('discard.indexOf(selectedCard)') &&
      !skillSrc.includes('oppDiscard.indexOf(selectedCard)'),
    'skillLogic.js に墓地削除の直接 indexOf が残っていないこと'
  );
  assert(
    !leaderSrc.includes('discard.indexOf(selectedCard)'),
    'leaderSkills.js に墓地削除の直接 indexOf が残っていないこと'
  );
}

console.log(`\n結果: ${passedCount}件成功 / ${failedCount}件失敗`);
if (failedCount > 0) {
  process.exit(1);
}
