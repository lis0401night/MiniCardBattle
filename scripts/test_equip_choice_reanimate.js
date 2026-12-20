/**
 * 「魂の道しるべ（lantern）」の反魂（reanimate）による装備割り込み時および通常装備時における、
 * 選択（choice）スキルの選択可能数・選択肢保護・装備スキル統合／解除（mergeCardSkills / unmergeCardSkills / applyEquipment）
 * およびカード詳細表示・エンジン側クローンの回帰テスト。
 *
 * 実行コマンド: node scripts/test_equip_choice_reanimate.js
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
globalThis.location = { href: 'http://localhost/', pathname: '/' };
const detailEl = { innerHTML: '', style: {} };
globalThis.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: (id) => (id === 'card-detail-area' ? detailEl : null),
  createElement: () => ({
    style: {},
    classList: { add: () => {}, remove: () => {} },
    appendChild: () => {},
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

const { applyEquipment, hasSkillDeep, mergeCardSkills, unmergeCardSkills } =
  await import('../src/utils/gameUtils.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { GameState } = await import('../src/state/gameState.js');
const { resolveOnPlaySkill } =
  await import('../src/game/battle/battleCombat.js');
const { cloneSimCard } = await import('../src/game/engine/core.js');
const { setUpdateBattleUIHook, setUpdateCardDetailHook, updateCardDetail } =
  await import('../src/services/uiBattle.js');
const { setShowConfirmModalHook } = await import('../src/services/uiModals.js');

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
 * マスタ定義からテスト用カードインスタンスを生成する。
 *
 * @param {string} cardId - CARD_MASTER のカードID
 * @param {string} [uidSuffix='1'] - インスタンス識別用サフィックス
 * @returns {object} 複製されたカードインスタンス
 */
function createCardFromMaster(cardId, uidSuffix = '1') {
  const master = CARD_MASTER.find((c) => c.id === cardId);
  if (!master) {
    throw new Error(`CARD_MASTER に ${cardId} が見つかりません`);
  }
  const cloned = JSON.parse(JSON.stringify(master));
  return {
    ...cloned,
    uid: `blue_${cardId}_${uidSuffix}`,
    owner: 'blue',
    baseId: cloned.id,
    basePower: cloned.power,
    currentPower: cloned.power,
    skillTriggered: false,
    isSkillResolving: false,
  };
}

/**
 * テスト用に GameState の盤面・山札・墓地・手札を初期化する。
 *
 * @returns {void}
 */
function resetBattleState() {
  GameState.gameMode = 'free';
  GameState.isBattleEnded = false;
  GameState.turnCount = 2;
  GameState.firstPlayer = 'blue';
  GameState.currentTurn = 'blue';
  GameState.playerBoard = [null, null, null];
  GameState.enemyBoard = [null, null, null];
  GameState.playerHand = [];
  GameState.enemyHand = [];
  GameState.playerDeck = [];
  GameState.enemyDeck = [];
  GameState.playerDiscard = [];
  GameState.enemyDiscard = [];
  GameState.playerSealedLanes = [0, 0, 0];
  GameState.enemySealedLanes = [0, 0, 0];
  GameState.playerHP = 20;
  GameState.enemyHP = 20;
  GameState.playerMaxHP = 20;
  GameState.enemyMaxHP = 20;
  GameState.playerSP = 0;
  GameState.enemySP = 0;
  GameState.isPlacementMode = false;
  GameState.placementSelectedLanes = [];
  GameState.aiDecision = null;
}

// ---------------------------------------------------------------------------
// テスト 1: applyEquipment / mergeCardSkills / unmergeCardSkills の単体検証
// ---------------------------------------------------------------------------
console.log(
  '\n=== Test 1: 追憶の魔槍使い + 魂の道しるべ 装備統合・解除・詳細表示 ==='
);
{
  const cuchulainn = createCardFromMaster('cuchulainn', 'host');
  const lantern = createCardFromMaster('lantern', 'eq1');

  const { equipSkills, mergedSkillRefs } = applyEquipment(cuchulainn, lantern);

  const ownChoice = cuchulainn.skills.find(
    (s) => s.id === 'choice' && !s._fromEquip
  );
  const equipChoices = cuchulainn.skills.filter(
    (s) => s.id === 'choice' && s._fromEquip
  );

  assert(
    ownChoice && ownChoice.value === 1,
    '追憶の魔槍使い自身の choice.value が 1 のまま合算されない'
  );
  assert(
    Array.isArray(cuchulainn.choices) && cuchulainn.choices.length === 2,
    '追憶の魔槍使い自身の choices が元の 2 件のまま汚染されない'
  );
  assert(
    equipChoices.length === 1 && equipChoices[0].value === 1,
    '魂の道しるべ由来の choice が value: 1 の独立エントリとして追加される'
  );
  assert(
    Array.isArray(equipChoices[0]._sourceChoices) &&
      equipChoices[0]._sourceChoices.length === 2 &&
      equipChoices[0]._sourceChoices[0].id === 'servant' &&
      equipChoices[0]._sourceChoices[1].id === 'recurse',
    '装備由来 choice エントリに魂の道しるべ固有の 2 選択肢が紐づく'
  );
  assert(
    mergedSkillRefs.length === equipSkills.length &&
      mergedSkillRefs.includes(equipChoices[0]),
    'mergedSkillRefs に装備由来 choice の参照が正確に返却される'
  );
  assert(
    hasSkillDeep(cuchulainn, 'servant') && hasSkillDeep(cuchulainn, 'recurse'),
    'hasSkillDeep が装備由来 choice の _sourceChoices 内スキルも検知できる'
  );

  // 詳細表示（uiBattle.js）で「選択2」にならず、それぞれの選択肢が独立したアコーディオンで描画されること
  let capturedDetailHtml = '';
  setUpdateCardDetailHook((html) => {
    capturedDetailHtml = html;
  });
  updateCardDetail(cuchulainn);
  setUpdateCardDetailHook(null);

  const accordionBlocks =
    capturedDetailHtml.match(
      /<details class="choice-accordion"[\s\S]*?<\/details>/g
    ) || [];
  assert(
    !capturedDetailHtml.includes('選択2'),
    'カード詳細表示に不正な合算表記「選択2」が出ない'
  );
  assert(
    accordionBlocks.length === 2,
    `カード詳細表示に「選択1」アコーディオンが独立して2つ描画される（実際: ${accordionBlocks.length}個）`
  );
  assert(
    accordionBlocks.length === 2 &&
      accordionBlocks[0].includes('選択1') &&
      accordionBlocks[0].includes('狙撃6') &&
      accordionBlocks[0].includes('強化3') &&
      !accordionBlocks[0].includes('再帰3') &&
      accordionBlocks[1].includes('選択1') &&
      accordionBlocks[1].includes('使役1') &&
      accordionBlocks[1].includes('再帰3') &&
      !accordionBlocks[1].includes('狙撃6'),
    '1つ目の選択アコーディオンが本体固有（狙撃6/強化3）、2つ目が装備品固有（使役1/再帰3）で分離表示される'
  );

  // cloneSimCard で _sourceChoices の独立コピーが維持されること
  const simClone = cloneSimCard(cuchulainn);
  const simEquipChoice = simClone.skills.find(
    (s) => s.id === 'choice' && s._fromEquip
  );
  assert(
    simEquipChoice &&
      Array.isArray(simEquipChoice._sourceChoices) &&
      simEquipChoice._sourceChoices !== equipChoices[0]._sourceChoices,
    'cloneSimCard が装備由来 _sourceChoices を独立コピーする'
  );

  // 装備解除（unmergeCardSkills）で装備由来スキルのみが外れ、本体スキルが無傷で残ること
  unmergeCardSkills(cuchulainn, equipSkills, lantern);
  const remainingChoices = cuchulainn.skills.filter((s) => s.id === 'choice');
  assert(
    remainingChoices.length === 1 &&
      !remainingChoices[0]._fromEquip &&
      remainingChoices[0].value === 1,
    '解除後、装備由来 choice のみが除去され本体の choice(1) が無傷で残る'
  );
  assert(
    !cuchulainn.skills.some((s) => s.id === 'reanimate'),
    '解除後、装備由来 reanimate が除去される'
  );
  assert(
    cuchulainn.choices.length === 2 && cuchulainn.choices[0].id === 'snipe',
    '解除後も本体 choices が元の 2 件のまま維持される'
  );
}

// ---------------------------------------------------------------------------
// テスト 2: 複数装備（2枚装着→全解除）・choiceGroup2・アクティブ/パッシブ分離
// ---------------------------------------------------------------------------
console.log(
  '\n=== Test 2: 2枚装備解除・2グループ選択・パッシブ合算維持・忘却保護 ==='
);
{
  // 2枚装備→2引数呼び出し互換でも正確に装備由来2件のみ除去されること
  const host = createCardFromMaster('cuchulainn', 'host2');
  const eq1 = createCardFromMaster('lantern', 'eqA');
  const eq2 = createCardFromMaster('lantern', 'eqB');
  const r1 = applyEquipment(host, eq1);
  const r2 = applyEquipment(host, eq2);
  assert(
    host.skills.filter((s) => s.id === 'choice').length === 3,
    '2枚装備時、本体1件 + 装備2件 = 計3件の独立 choice として保持される'
  );
  unmergeCardSkills(host, r1.equipSkills);
  unmergeCardSkills(host, r2.equipSkills);
  assert(
    host.skills.filter((s) => s.id === 'choice').length === 1 &&
      host.skills.find((s) => s.id === 'choice').value === 1,
    '2引数互換の unmergeCardSkills で2枚解除後も本体 choice(1) が1件残る'
  );

  // ミノタウロスの傭兵（choiceGroup: 2 あり）に魂の道しるべを装備→解除
  const minotaur = createCardFromMaster('minotaur', 'mino');
  const eqM = createCardFromMaster('lantern', 'eqM');
  const rM = applyEquipment(minotaur, eqM);
  assert(
    minotaur.skills.filter((s) => s.id === 'choice').length === 3 &&
      minotaur.skills.filter((s) => s.id === 'choice' && !s._fromEquip)
        .length === 2 &&
      minotaur.choices.length === 2 &&
      minotaur.choices2.length === 2,
    'choiceGroup:2 を持つカードへの装備でも既存2グループと choices/choices2 が無傷'
  );
  unmergeCardSkills(minotaur, rM.equipSkills, eqM);
  assert(
    minotaur.skills.filter((s) => s.id === 'choice').length === 2,
    'ミノタウロスの装備解除後も本体の2つの choice が無傷で残る'
  );

  // アクティブ数値スキル（snipe）は合算されず、パッシブ数値スキル（soul_bind）は従来通り合算・減算されること
  const snipeHost = {
    id: 'test_snipe_host',
    uid: 'blue_snipe_host',
    power: 3,
    basePower: 3,
    currentPower: 3,
    skills: [
      { id: 'snipe', value: 2 },
      { id: 'soul_bind', value: 2 },
    ],
  };
  const mjolnir = createCardFromMaster('mjolnir', 'eqMj');
  const vampServant = createCardFromMaster('servant', 'eqVs');
  const rMj = applyEquipment(snipeHost, mjolnir);
  const rVs = applyEquipment(snipeHost, vampServant);

  const ownSnipe = snipeHost.skills.find(
    (s) => s.id === 'snipe' && !s._fromEquip
  );
  const eqSnipe = snipeHost.skills.find(
    (s) => s.id === 'snipe' && s._fromEquip
  );
  const soulBind = snipeHost.skills.find((s) => s.id === 'soul_bind');

  assert(
    ownSnipe && ownSnipe.value === 2 && eqSnipe && eqSnipe.value === 3,
    'アクティブ数値スキル（snipe）は合算されず 2 と 3 の独立エントリとして保持される'
  );
  assert(
    soulBind && soulBind.value === 4,
    'パッシブ数値スキル（soul_bind）は従来通り 2 + 2 = 4 に合算される'
  );

  unmergeCardSkills(snipeHost, rMj.equipSkills, mjolnir);
  unmergeCardSkills(snipeHost, rVs.equipSkills, vampServant);
  assert(
    snipeHost.skills.filter((s) => s.id === 'snipe').length === 1 &&
      snipeHost.skills.find((s) => s.id === 'snipe').value === 2 &&
      !snipeHost.skills.some((s) => s.id === 'salvage'),
    'アクティブ装備解除で装備由来 snipe(3)/salvage(1) のみ除去され本体 snipe(2) が残る'
  );
  assert(
    snipeHost.skills.find((s) => s.id === 'soul_bind')?.value === 2,
    'パッシブ装備解除で soul_bind が 4 → 2 に正しく減算される'
  );

  // 忘却・沈黙等で空になったカードへの解除で choices が誤復活しないこと
  const silencedHost = createCardFromMaster('cuchulainn', 'silenced');
  silencedHost.skills = [];
  silencedHost.choices = [];
  mergeCardSkills(silencedHost, [{ id: 'pierce' }], { equipUid: 'eq_sil' });
  unmergeCardSkills(silencedHost, [{ id: 'pierce' }]);
  assert(
    Array.isArray(silencedHost.choices) && silencedHost.choices.length === 0,
    '忘却等で choices が空のカードに対して unmergeCardSkills が選択肢を誤復活させない'
  );
}

// ---------------------------------------------------------------------------
// テスト 3: 実戦E2E再現（追憶の魔槍使い loss(4) → 魂の道しるべ反魂装備 → 選択）
// ---------------------------------------------------------------------------
console.log(
  '\n=== Test 3: 実戦再現（追憶の魔槍使いの喪失→魂の道しるべ反魂装備1枚＆2枚） ==='
);
{
  // 確認ダイアログは即座に承諾するモックを登録
  setShowConfirmModalHook((_msg, onConfirm) => {
    if (onConfirm) onConfirm();
  });

  /**
   * 追憶の魔槍使いをレーン1に配置し、デッキトップ4枚に指定枚数の「魂の道しるべ」を仕込んで
   * resolveOnPlaySkill を実戦そのまま実行し、全選択モーダル呼び出し記録を返す。
   *
   * @param {number} lanternCount - デッキトップ4枚に含める「魂の道しるべ」枚数（1または2）
   * @returns {Promise<{ modalCalls: Array<object>, card: object }>}
   */
  async function runReanimateEquipScenario(lanternCount) {
    resetBattleState();

    const cuchulainn = createCardFromMaster(
      'cuchulainn',
      `e2e_${lanternCount}`
    );
    GameState.playerBoard[1] = cuchulainn;

    // 敵盤面にターゲットを用意（狙撃6解決時の演出用）
    GameState.enemyBoard[1] = createCardFromMaster(
      'golem',
      `enemy_${lanternCount}`
    );

    // 山札トップは配列末尾（pop で取り出される）
    const deckCards = [];
    for (let i = 0; i < 4 - lanternCount; i++) {
      deckCards.push(
        createCardFromMaster('golem', `filler_${lanternCount}_${i}`)
      );
    }
    for (let i = 0; i < lanternCount; i++) {
      deckCards.push(
        createCardFromMaster('lantern', `reanimate_${lanternCount}_${i}`)
      );
    }
    GameState.playerDeck = deckCards;

    // 反魂のレーン選択（waitPlayerLaneSelection）に入ったらレーン1（追憶の魔槍使い）へ自動装備選択する
    let placementHandled = false;
    setUpdateBattleUIHook(() => {
      if (
        GameState.isPlacementMode &&
        !placementHandled &&
        typeof window.handlePlacementLaneClick === 'function'
      ) {
        placementHandled = true;
        setTimeout(() => {
          window.handlePlacementLaneClick(1);
          placementHandled = false;
        }, 0);
      }
    });

    // 選択モーダル呼び出しをすべて記録し、先頭1件（魂の道しるべなら使役ではなく再帰など副作用が少ない選択肢）を選ぶ
    const modalCalls = [];
    window.showSkillChoiceModalReact = (
      choices,
      handleSelect,
      maxChoices,
      isForce,
      card
    ) => {
      modalCalls.push({
        maxChoices,
        isForce,
        cardId: card?.id,
        choiceIds: choices.map((ch) => ch.id),
        choicesCount: choices.length,
      });
      // 魂の道しるべの選択では「再帰(recurse)」ではなく副作用のない選択を返す（あるいは先頭1つを返す）
      // ※ 使役(servant)は再度レーン選択に入るため、テスト進行を明確にするため buff または 選択空配列/1件を適切に選ぶ
      const buffOpt = choices.find((ch) => ch.id === 'buff');
      if (buffOpt) {
        handleSelect([buffOpt]);
      } else {
        // 魂の道しるべ側（servant / recurse）は追加モーダルを避けるため空選択（またはスキップ不可でない任意検証）
        // ここでは waitSkillChoice の返却値として [] を返しても maxChoices / choices 検証には影響しない
        handleSelect([]);
      }
    };

    await resolveOnPlaySkill('blue', 1, cuchulainn);

    setUpdateBattleUIHook(null);
    window.showSkillChoiceModalReact = null;

    return { modalCalls, card: cuchulainn };
  }

  // 3-A: 魂の道しるべ 1枚反魂装備ケース
  const res1 = await runReanimateEquipScenario(1);
  assert(
    res1.modalCalls.length === 2,
    `[1枚反魂] 選択モーダルが計2回（魂の道しるべ1回→追憶の魔槍使い1回）呼ばれる（実際: ${res1.modalCalls.length}回）`
  );
  if (res1.modalCalls.length === 2) {
    const lanternCall = res1.modalCalls[0];
    const cuchulainnCall = res1.modalCalls[1];

    assert(
      lanternCall.maxChoices === 1 &&
        lanternCall.choicesCount === 2 &&
        lanternCall.choiceIds.join(',') === 'servant,recurse',
      `[1枚反魂] 1回目（魂の道しるべ）が maxChoices=1・選択肢[servant,recurse] で表示される`
    );
    assert(
      cuchulainnCall.maxChoices === 1 &&
        cuchulainnCall.choicesCount === 2 &&
        cuchulainnCall.choiceIds.join(',') === 'snipe,buff',
      `[1枚反魂] 2回目（追憶の魔槍使い）が maxChoices=1・選択肢[snipe,buff] のみで表示される（実際: max=${cuchulainnCall.maxChoices}, ids=${cuchulainnCall.choiceIds.join(',')}）`
    );
  }
  const ownChoiceAfter1 = res1.card.skills.find(
    (s) => s.id === 'choice' && !s._fromEquip
  );
  const eqChoiceAfter1 = res1.card.skills.find(
    (s) => s.id === 'choice' && s._fromEquip
  );
  assert(
    ownChoiceAfter1?.triggered === true && eqChoiceAfter1?.triggered === true,
    '[1枚反魂] 解決後、本体 choice と装備由来 choice の両方に triggered=true が立つ'
  );
  assert(
    ownChoiceAfter1?.value === 1 && res1.card.choices.length === 2,
    '[1枚反魂] 解決後も本体 choice.value=1・本体 choices は2件のまま維持される'
  );

  // 3-B: 魂の道しるべ 2枚連続反魂装備ケース
  const res2 = await runReanimateEquipScenario(2);
  assert(
    res2.modalCalls.length === 3,
    `[2枚反魂] 選択モーダルが計3回（魂の道しるべ2回→追憶の魔槍使い1回）呼ばれる（実際: ${res2.modalCalls.length}回）`
  );
  if (res2.modalCalls.length === 3) {
    const cuchulainnCall2 = res2.modalCalls[2];
    assert(
      cuchulainnCall2.maxChoices === 1 &&
        cuchulainnCall2.choicesCount === 2 &&
        cuchulainnCall2.choiceIds.join(',') === 'snipe,buff',
      `[2枚反魂] 3回目（追憶の魔槍使い）でも maxChoices=1・選択肢[snipe,buff] が維持される（実際: max=${cuchulainnCall2.maxChoices}, ids=${cuchulainnCall2.choiceIds.join(',')}）`
    );
  }
}

console.log(`\n結果: PASS=${passedCount}, FAIL=${failedCount}`);
if (failedCount > 0) {
  process.exit(1);
}
process.exit(0);
