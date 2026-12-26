/**
 * 「進化（evolve）」「覚醒（awakening）」能力および「特殊デッキ（最大10枚）」システムの網羅検証テスト
 *
 * 検証項目:
 * 1. スキルマスタ・英語ローカライズ・アイコン・バッジ・改行付き説明文表示（日英）および本番カード定義
 * 2. 素材完全一致判定（単一・複合AND・同一複数・不足/余剰拒否・キーワード・OR・スキル・パワー・複合条件・トークン・任意・二部マッチング・万相）
 * 3. 「覚醒（awakening）」特殊カード判定（通常・覚醒・トークン・忘却後マスタフォールバック・変幻後）
 * 4. デッキ管理・後方互換・generateSpecialDeck（0〜10枚上限・分離フィルタ・非シャッフル・旧セーブ互換・旧ID移行）
 * 5. バトル中のゾーン移動ルール（破壊時は墓地移動、山札切れリフレッシュ・攪乱・再帰・世界の再構築・万魔の招来・エンジン輪廻ドロー時は特殊デッキへ戻る）
 * 6. 「進化」実戦スキル処理（0枚スキップ・手札破棄→虚空補充・進化元自身の素材化・オンプレイ能力発動・配置制約・レーンキャンセル時の元位置復元）
 * 7. AI思考シミュレーション（evaluateAdhocEvolveMove・getBestSimulatedMove・ai_easy・上書きレーン最適選択・不利時パス）
 * 8. オンライン同期スナップショット（generateSyncState / applySyncState の特殊デッキ反転復元）
 *
 * ※ 本番 CARD_MASTER へカードを追加せず、テスト内モックカードのみを使用して実行後に完全復元する。
 * 実行コマンド: node scripts/test_evolve_and_special_deck.js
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

const { SPECIAL_DECK_MAX_SIZE, AI_LEVEL } =
  await import('../src/utils/constants/config.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { SKILLS, ACTIVE_SKILLS, PASSIVE_SKILLS } =
  await import('../src/utils/constants/skills.js');
const { SKILL_POINTS } = await import('../src/utils/constants/skill_points.js');
const {
  isSpecialCard,
  getCardMaterialSlots,
  matchesEvolveTarget,
  getSkillBadgeInfo,
} = await import('../src/utils/gameUtils.js');
const { buildMaterialDescSegments } =
  await import('../src/utils/materialUtils.js');
const { changeLanguage } = await import('../src/i18n/index.js');
const { getSkillName, resolveSkillPopupLabel } =
  await import('../src/i18n/masterAccessors.js');
const { getSkillDesc } = await import('../src/i18n/skillDescResolver.js');
const { GameState } = await import('../src/state/gameState.js');
const { generateSpecialDeck, migrateAllSaveData, loadDeck } =
  await import('../src/services/deck.js');
const { drawCard, discardCard, getValidSummonLanes } =
  await import('../src/game/battle/battleCombat.js');
const { generateSyncState, applySyncState } =
  await import('../src/game/battle/battleQueue.js');
const { resolveActiveSkillEffect } = await import('../src/game/skillLogic.js');
const { applyLeaderSkillLogic } =
  await import('../src/game/engine/leaderSkills.js');
const { simulateDrawForSamsara } =
  await import('../src/game/engine/passiveSkills.js');
const { evaluateAdhocEvolveMove, getBestSimulatedMove } =
  await import('../src/game/ai_normal.js');
const { canResolveStandaloneSkill } = await import('../src/game/ai_easy.js');

let passedCount = 0;
let failedCount = 0;

/**
 * テストアサーションを実行し、合否をログ出力してカウントする。
 *
 * @param {boolean} condition - 期待条件が満たされているか
 * @param {string} message - 検証内容の説明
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
 * テスト用のカードインスタンスを生成する。
 *
 * @param {string} id - カードID
 * @param {object} [overrides={}] - 上書きプロパティ
 * @returns {object} カードインスタンス
 */
function makeCard(id, overrides = {}) {
  const master = CARD_MASTER.find((m) => m.id === id);
  const base = master
    ? JSON.parse(JSON.stringify(master))
    : {
        id,
        name: overrides.name || id,
        power: overrides.power ?? 3,
        skills: [],
        keywords: [],
      };
  const power = overrides.power ?? base.power ?? 3;
  return {
    ...base,
    id,
    baseId: id,
    uid: `test_${id}_${Math.random().toString(36).slice(2, 8)}`,
    owner: overrides.owner || 'blue',
    power,
    basePower: power,
    currentPower: overrides.currentPower ?? power,
    skills: overrides.skills
      ? JSON.parse(JSON.stringify(overrides.skills))
      : JSON.parse(JSON.stringify(base.skills || [])),
    ...overrides,
  };
}

/**
 * 指定条件を満たすまで短時間待機する非同期ヘルパー。
 *
 * @param {() => boolean} predicate - 完了判定関数
 * @param {number} [timeoutMs=2000] - タイムアウト時間（ミリ秒）
 * @returns {Promise<void>}
 */
async function waitUntil(predicate, timeoutMs = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitUntil timeout');
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

// =========================================================================
// テスト専用モックカード定義（テスト終了時に CARD_MASTER から必ず削除）
// =========================================================================
const MOCK_CARDS = [
  {
    id: '__test_evolve_catalyst',
    name: 'テスト進化触媒',
    power: 2,
    rarity: 2,
    skills: [{ id: 'evolve' }],
    keywords: [],
  },
  {
    id: '__test_evolve_self_mat',
    name: 'テスト自己進化体',
    power: 3,
    rarity: 2,
    skills: [{ id: 'evolve' }],
    keywords: ['mercenary'],
  },
  {
    id: '__test_sp_golem_evo',
    name: 'テスト進化ゴーレム',
    power: 8,
    rarity: 3,
    skills: [
      { id: 'awakening', materials: ['golem'] },
      { id: 'heal', value: 4 },
    ],
    keywords: ['golem'],
  },
  {
    id: '__test_sp_dual_evo',
    name: 'テスト双璧進化体',
    power: 10,
    rarity: 3,
    skills: [
      { id: 'awakening', materials: ['golem', '__test_evolve_self_mat'] },
      { id: 'buff', value: 2 },
    ],
    keywords: [],
  },
  {
    id: '__test_sp_legend_evo',
    name: 'テスト伝説進化体',
    power: 11,
    rarity: 3,
    skills: [{ id: 'legendary' }, { id: 'awakening', materials: ['golem'] }],
    keywords: [],
  },
  {
    id: '__test_sp_weak_evo',
    name: 'テスト弱体進化体',
    power: 1,
    rarity: 1,
    skills: [{ id: 'awakening', materials: ['golem'] }],
    keywords: [],
  },
];

const originalCardMasterLength = CARD_MASTER.length;
const backupKeys = [
  'gameMode',
  'aiLevel',
  'isBattleEnded',
  'turnCount',
  'firstPlayer',
  'currentTurn',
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
  'playerSpecialDeck',
  'enemySpecialDeck',
  'playerSpecialDeckSelection',
  'enemySpecialDeckSelection',
  'playerSealedLanes',
  'enemySealedLanes',
  'playerConfig',
  'enemyConfig',
  'decks',
  'selectedDeckIndex',
  'isEvolveSelectMode',
  'isPlacementMode',
  'valkyriaGuardBlue',
  'valkyriaGuardRed',
  'aiDecision',
  'extraTurnCount',
  'attackSkipCount',
  'battleSeed',
];
const gameStateBackup = {};
for (const k of backupKeys) {
  gameStateBackup[k] = GameState[k];
}

try {
  // モックカードを一時追加
  MOCK_CARDS.forEach((c) => CARD_MASTER.push(c));

  // =========================================================================
  // 1. スキルマスタ・英語ローカライズ・バッジ・説明文検証
  // =========================================================================
  console.log('\n=== 1. スキルマスタ・英語ローカライズ・バッジ表示 ===');
  assert(
    SPECIAL_DECK_MAX_SIZE === 10,
    'SPECIAL_DECK_MAX_SIZE が 10 であること'
  );
  assert(
    SKILLS.evolve?.name === '進化' && ACTIVE_SKILLS.includes('evolve'),
    'SKILLS.evolve がアクティブスキル「進化」として定義されていること'
  );
  assert(
    SKILLS.awake?.name === '変身' &&
      SKILLS.awake_legendary?.name === '変身(伝説)' &&
      SKILLS.metamorph?.name === '変幻',
    'SKILLS の改名（awake=変身 / awake_legendary=変身(伝説) / metamorph=変幻）が反映されていること'
  );
  assert(
    SKILLS.awakening?.name === '覚醒' &&
      PASSIVE_SKILLS.includes('awakening') &&
      SKILLS.special === undefined &&
      SKILLS.material === undefined,
    'SKILLS.awakening がパッシブスキル「覚醒」として統合定義され、旧 special / material が削除されていること'
  );
  assert(
    SKILL_POINTS.evolve !== undefined &&
      SKILL_POINTS.awakening !== undefined &&
      SKILL_POINTS.special === undefined &&
      SKILL_POINTS.material === undefined,
    'SKILL_POINTS に evolve / awakening が登録され、旧 special / material が削除されていること'
  );

  // 本番カード定義の確認（進化の灯 + 覚醒カード5枚）
  const evolveCardMaster = CARD_MASTER.find((c) => c.id === 'evolve');
  assert(
    evolveCardMaster?.name === '進化の灯' &&
      evolveCardMaster?.skills?.some((s) => s.id === 'evolve'),
    `evolve カードが「進化の灯」として定義されていること (actual: ${evolveCardMaster?.name})`
  );
  for (const spId of [
    'dragonmother',
    'chaospaladin',
    'jedi',
    'voidultimate',
    'powergolem',
  ]) {
    const spMaster = CARD_MASTER.find((c) => c.id === spId);
    assert(
      Boolean(
        spMaster &&
        isSpecialCard(spMaster) &&
        spMaster.skills.some((s) => s.id === 'awakening') &&
        !spMaster.skills.some((s) => s.id === 'special' || s.id === 'material')
      ),
      `本番カード ${spId} が統合後の覚醒（awakening）を持ち特殊カード判定されること`
    );
  }

  // 日本語バッジ・説明文
  await changeLanguage('ja');
  const badgeSingleJa = getSkillBadgeInfo({
    id: 'awakening',
    materials: ['golem'],
  });
  const badgePairJa = getSkillBadgeInfo({
    id: 'awakening',
    materials: ['golem', 'golem'],
  });
  const badgeExtJa = getSkillBadgeInfo({
    id: 'awakening',
    materials: [
      { keyword: 'mercenary', minPower: 4 },
      { anyOf: ['golem', { skill: 'quick' }] },
    ],
  });
  assert(
    badgeSingleJa.fullName.includes('覚醒(') &&
      badgeSingleJa.fullName.includes('ゴーレム'),
    `日本語バッジ単一覚醒表記が正しいこと (actual: ${badgeSingleJa.fullName})`
  );
  assert(
    badgePairJa.fullName.includes('+'),
    `日本語バッジ同一複数素材が + 結合されること (actual: ${badgePairJa.fullName})`
  );
  assert(
    badgeExtJa.fullName.includes('パワー4以上') &&
      badgeExtJa.fullName.includes('速攻') &&
      badgeExtJa.fullName.includes('/'),
    `日本語バッジ拡張条件（複合AND/OR/パワー/スキル名）が整形されること (actual: ${badgeExtJa.fullName})`
  );
  const descSegsJa = buildMaterialDescSegments(['golem'], { lang: 'ja' });
  assert(
    Array.isArray(descSegsJa) &&
      descSegsJa.some((seg) => seg.type === 'br') &&
      descSegsJa.some((seg) => seg.type === 'link' && seg.targetId === 'golem'),
    '日本語覚醒説明セグメントに改行(br)とカードリンク(golem)が生成されること'
  );
  const dragonMotherMaster = CARD_MASTER.find((c) => c.id === 'dragonmother');
  const dragonMotherAwakeningSk = dragonMotherMaster?.skills.find(
    (s) => s.id === 'awakening'
  );
  const dmDescJa = getSkillDesc('awakening', 0, dragonMotherAwakeningSk);
  const dmDescTextJa = Array.isArray(dmDescJa)
    ? dmDescJa.map((seg) => seg.value || '').join('')
    : String(dmDescJa || '');
  assert(
    dmDescTextJa ===
      'このカードは特殊デッキに入れる。\n「ドラゴン」カード+「ドラゴン」カード',
    `ドラゴンの母の日本語覚醒説明文が仕様通りであること (actual: ${JSON.stringify(dmDescTextJa)})`
  );

  // 英語ローカライズ検証（日本語混入禁止）
  await changeLanguage('en');
  const hasJapanese = (str) => /[\u3040-\u30ff\u3400-\u9fff]/.test(str);
  const flattenDesc = (res) =>
    Array.isArray(res)
      ? res.map((seg) => seg.value || '').join('')
      : String(res || '');
  const enEvolveDesc = flattenDesc(getSkillDesc('evolve', 0, { id: 'evolve' }));
  const enAwakeningGenericDesc = flattenDesc(
    getSkillDesc('awakening', 0, { id: 'awakening' })
  );
  const enAwakeningDesc = flattenDesc(
    getSkillDesc('awakening', 0, {
      id: 'awakening',
      materials: ['golem', { keyword: 'mercenary', minPower: 4 }],
    })
  );
  const enAwakeningBadge = getSkillBadgeInfo({
    id: 'awakening',
    materials: ['golem', { anyOf: [{ skill: 'quick' }, { maxPower: 2 }] }],
  }).fullName;
  assert(
    enEvolveDesc.length > 10 &&
      enEvolveDesc.includes('Special Deck') &&
      enEvolveDesc.includes('"Awaken"') &&
      !hasJapanese(enEvolveDesc),
    `英語 evolve 説明に日本語混入がなく "Awaken" への参照を含むこと (actual: ${enEvolveDesc})`
  );
  assert(
    enAwakeningGenericDesc.length > 10 &&
      enAwakeningGenericDesc.includes('Special Deck') &&
      !hasJapanese(enAwakeningGenericDesc),
    `英語 awakening 汎用説明に日本語混入がないこと (actual: ${enAwakeningGenericDesc})`
  );
  assert(
    enAwakeningDesc.includes('This card is placed in the Special Deck.\n') &&
      enAwakeningDesc.includes('Marble Golem') &&
      !hasJapanese(enAwakeningDesc),
    `英語 awakening 説明に改行と英語カード名・条件が展開されること (actual: ${JSON.stringify(enAwakeningDesc)})`
  );
  assert(
    enAwakeningBadge.startsWith('Awaken(') &&
      enAwakeningBadge.includes('Marble Golem') &&
      enAwakeningBadge.includes('Haste') &&
      !hasJapanese(enAwakeningBadge),
    `英語 awakening バッジに日本語混入がなく英語名称で展開されること (actual: ${enAwakeningBadge})`
  );
  const enMetamorphDesc = flattenDesc(
    getSkillDesc('metamorph', 0, { id: 'metamorph' })
  );
  assert(
    getSkillName('evolve') === 'Evolve' &&
      getSkillName('awakening') === 'Awaken' &&
      getSkillName('awake') === 'Transform' &&
      getSkillName('awake_legendary') === 'Transform (Legendary)' &&
      getSkillName('metamorph') === 'Shapeshift',
    '英語スキル名が Evolve / Awaken / Transform / Transform (Legendary) / Shapeshift に統一されていること'
  );
  assert(
    resolveSkillPopupLabel('awake_legendary', '変身(伝説)') ===
      'Transform(L)' &&
      resolveSkillPopupLabel('metamorph', '変幻') === 'Shapeshift' &&
      resolveSkillPopupLabel('evolve', '進化') === 'Evolve' &&
      enMetamorphDesc.includes('Shapeshift') &&
      !hasJapanese(enMetamorphDesc),
    `英語ポップアップラベルおよび metamorph 説明文が新名称に統一されていること (actual: ${enMetamorphDesc})`
  );
  await changeLanguage('ja');

  // =========================================================================
  // 2. 素材完全一致判定（全条件種別・二部マッチング・万相）
  // =========================================================================
  console.log('\n=== 2. 素材完全一致判定（全単射・拡張条件・万相） ===');
  const golem1 = makeCard('golem', { power: 4, currentPower: 4 });
  const golem2 = makeCard('golem', { power: 4, currentPower: 4 });
  const mercPow5 = makeCard('__test_evolve_self_mat', {
    power: 3,
    currentPower: 5,
    keywords: ['mercenary'],
    skills: [{ id: 'quick' }, { id: 'deadly' }],
  });
  const quickCard = makeCard('__test_quick', {
    power: 2,
    currentPower: 2,
    skills: [{ id: 'quick' }],
  });
  const voidToken = makeCard('token_void', {
    power: 0,
    currentPower: 0,
    isToken: true,
    skills: [],
  });
  const mimicCard = makeCard('mimic', { power: 2, currentPower: 2 });

  const makeMatTarget = (materials) => ({
    id: '__mat_target',
    name: 'target',
    power: 7,
    skills: [{ id: 'awakening', materials }],
  });

  // 単一ID・余剰/不足拒否
  assert(
    matchesEvolveTarget(makeMatTarget(['golem']), [golem1]) === true,
    '単一ID: [golem] が素材(golem)に完全一致すること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget(['golem']), []) === false,
    '単一ID: 0枚は不一致であること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget(['golem']), [golem1, quickCard]) ===
      false,
    '単一ID: 余剰カードを含む場合は不一致であること'
  );

  // 同一素材複数枚
  assert(
    matchesEvolveTarget(makeMatTarget(['golem', 'golem']), [golem1]) === false,
    '同一複数: 1枚不足は不一致であること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget(['golem', 'golem']), [golem1, golem2]) ===
      true,
    '同一複数: ゴーレム2枚で完全一致すること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget(['golem', 'golem']), [
      golem1,
      golem2,
      quickCard,
    ]) === false,
    '同一複数: 3枚（余剰）は不一致であること'
  );

  // 順不同一致
  assert(
    matchesEvolveTarget(makeMatTarget(['golem', '__test_evolve_self_mat']), [
      mercPow5,
      golem1,
    ]) === true,
    '複合素材(A+B): 投入順序が逆([B, A])でも完全一致すること'
  );

  // 拡張条件：キーワード / OR / スキル / パワー(現在値) / 複合AND / トークン / 任意
  assert(
    matchesEvolveTarget(makeMatTarget([{ keyword: 'mercenary' }]), [
      mercPow5,
    ]) === true,
    'キーワード指定({ keyword: mercenary })が一致すること'
  );
  assert(
    matchesEvolveTarget(
      makeMatTarget([{ anyOf: ['nonexistent_card', 'golem'] }]),
      [golem1]
    ) === true,
    'OR指定({ anyOf })がいずれか一致で通ること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ ids: ['foo', 'golem'] }]), [
      golem1,
    ]) === true,
    '複数ID OR指定({ ids })が一致すること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ skill: 'quick' }]), [quickCard]) ===
      true,
    '単一スキル指定({ skill: quick })が一致すること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ allSkills: ['quick', 'deadly'] }]), [
      mercPow5,
    ]) === true &&
      matchesEvolveTarget(makeMatTarget([{ allSkills: ['quick', 'deadly'] }]), [
        quickCard,
      ]) === false,
    '全スキル必須指定({ allSkills })が正しくAND判定されること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ minPower: 5 }]), [mercPow5]) ===
      true &&
      matchesEvolveTarget(makeMatTarget([{ minPower: 6 }]), [mercPow5]) ===
        false,
    'パワーX以上({ minPower })が現在パワー(バフ反映)で判定されること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ maxPower: 2 }]), [quickCard]) ===
      true &&
      matchesEvolveTarget(makeMatTarget([{ power: 4 }]), [golem1]) === true,
    'パワーX以下({ maxPower })およびパワー一致({ power })が判定されること'
  );
  assert(
    matchesEvolveTarget(
      makeMatTarget([{ keyword: 'mercenary', minPower: 5 }]),
      [mercPow5]
    ) === true &&
      matchesEvolveTarget(
        makeMatTarget([{ keyword: 'mercenary', minPower: 6 }]),
        [mercPow5]
      ) === false,
    '複合AND条件({ keyword, minPower })が正しく判定されること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ isToken: true }, { any: true }]), [
      voidToken,
      golem1,
    ]) === true &&
      matchesEvolveTarget(makeMatTarget([{ isToken: false }]), [voidToken]) ===
        false,
    'トークン指定({ isToken })および任意カード({ any: true })が判定されること'
  );

  // 二部マッチング（貪欲法だと失敗する組み合わせ）
  const trickyTarget = makeMatTarget([
    { anyOf: ['golem', '__test_quick'] },
    'golem',
  ]);
  assert(
    matchesEvolveTarget(trickyTarget, [golem1, quickCard]) === true,
    '二部マッチング: スロット0が(golem|quick)、スロット1がgolemに [golem, quick] を割り当てられること'
  );

  // 万相（all_forms）代用
  assert(
    matchesEvolveTarget(makeMatTarget(['golem']), [mimicCard]) === true,
    '万相(mimic)がカードID指定(golem)の素材として代用一致すること'
  );
  assert(
    matchesEvolveTarget(makeMatTarget([{ keyword: 'mercenary' }]), [
      mimicCard,
    ]) === true,
    '万相(mimic)がキーワード指定(mercenary)の素材として代用一致すること'
  );
  assert(
    getCardMaterialSlots(makeCard('__test_sp_dual_evo')).length === 2,
    'getCardMaterialSlots がカードから素材スロット配列を取得できること'
  );

  // =========================================================================
  // 3. 「覚醒（awakening）」特殊カード判定
  // =========================================================================
  console.log('\n=== 3. 覚醒(awakening)特殊カード判定 ===');
  const spCardNormal = makeCard('__test_sp_golem_evo');
  const spCardSilenced = makeCard('__test_sp_golem_evo', { skills: [] });
  const spCardMorphed = {
    ...makeCard('golem'),
    originalCardId: '__test_sp_golem_evo',
  };
  assert(
    isSpecialCard(golem1) === false,
    '通常カードは isSpecialCard === false'
  );
  assert(
    isSpecialCard(voidToken) === false,
    'トークンは isSpecialCard === false'
  );
  assert(
    isSpecialCard(spCardNormal) === true,
    '特殊スキル持ちカードは isSpecialCard === true'
  );
  assert(
    isSpecialCard(spCardSilenced) === true,
    '忘却等で skills が空になってもマスタ定義から isSpecialCard === true であること'
  );
  assert(
    isSpecialCard(spCardMorphed) === true,
    '変身後の originalCardId が特殊カードなら isSpecialCard === true であること'
  );

  // =========================================================================
  // 4. デッキ管理・後方互換・generateSpecialDeck
  // =========================================================================
  console.log('\n=== 4. デッキ管理・後方互換・generateSpecialDeck ===');
  GameState.gameMode = 'free';
  GameState.playerSpecialDeckSelection = [
    'golem', // 非特殊カードは除外されるべき
    '__test_sp_golem_evo',
    '__test_sp_dual_evo',
    '__test_sp_legend_evo',
    '__test_sp_golem_evo',
    '__test_sp_golem_evo',
    '__test_sp_golem_evo',
    '__test_sp_dual_evo',
    '__test_sp_dual_evo',
    '__test_sp_dual_evo',
    '__test_sp_legend_evo',
    '__test_sp_weak_evo', // 11枚目の特殊カードは10枚上限で切り詰められるべき
  ];
  const genSp = generateSpecialDeck('blue', null, 12345);
  const genSp2 = generateSpecialDeck('blue', null, 99999);
  assert(
    genSp.length === SPECIAL_DECK_MAX_SIZE,
    `generateSpecialDeck が特殊カードのみ抽出し最大10枚に制限すること (actual: ${genSp.length})`
  );
  assert(
    genSp.every((c) => isSpecialCard(c)),
    'generateSpecialDeck の結果に通常カード(golem)が混入していないこと'
  );
  assert(
    genSp.map((c) => c.baseId).join(',') ===
      genSp2.map((c) => c.baseId).join(',') &&
      genSp[0].baseId === '__test_sp_golem_evo' &&
      genSp[4].baseId === '__test_sp_dual_evo' &&
      genSp[8].baseId === '__test_sp_legend_evo',
    'generateSpecialDeck がシャッフルせずマスタ定義順で決定論的に整列されること'
  );

  GameState.playerSpecialDeckSelection = [];
  assert(
    generateSpecialDeck('blue', null, 12345).length === 0,
    '特殊デッキ0枚でも空配列で正常生成されること'
  );

  // 旧セーブデータ（specialCards 未定義）互換テスト
  storage.clear();
  localStorage.setItem(
    'mini_card_battle_decks',
    JSON.stringify([
      {
        id: 'legacy_deck_1',
        name: '旧形式デッキ',
        cards: Array(20).fill('golem'),
        // specialCards 未定義（旧セーブ形式）
      },
      {
        id: 'legacy_deck_2',
        name: '移行対象特殊デッキ',
        cards: Array(20).fill('golem'),
        specialCards: ['ritual', '__test_sp_golem_evo'],
      },
    ])
  );
  migrateAllSaveData();
  loadDeck();
  const migratedDecks = JSON.parse(
    localStorage.getItem('mini_card_battle_decks') || '[]'
  );
  assert(
    Array.isArray(migratedDecks) &&
      migratedDecks.length === 2 &&
      migratedDecks[0].cards.length === 20,
    '旧セーブ形式(specialCards未定義)が破損せずロード・維持されること'
  );
  assert(
    Array.isArray(migratedDecks[1].specialCards) &&
      migratedDecks[1].specialCards[0] === 'cultist' &&
      migratedDecks[1].specialCards[1] === '__test_sp_golem_evo',
    `specialCards 内の旧カードID(ritual→cultist)が migrateAllSaveData で正しく移行されること (actual: ${JSON.stringify(migratedDecks[1].specialCards)})`
  );

  // =========================================================================
  // 5. バトル中の特殊カードゾーン移動ルール
  // =========================================================================
  console.log('\n=== 5. バトル中の特殊カードゾーン移動ルール ===');
  const resetBattleState = () => {
    GameState.gameMode = 'free';
    GameState.isBattleEnded = false;
    GameState.turnCount = 2;
    GameState.firstPlayer = 'blue';
    GameState.currentTurn = 'player';
    GameState.playerHP = 20;
    GameState.enemyHP = 20;
    GameState.playerMaxHP = 20;
    GameState.enemyMaxHP = 20;
    GameState.playerSP = 5;
    GameState.enemySP = 5;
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
    GameState.battleSeed = 42;
  };

  // 5-1. 場から破壊・破棄された場合は墓地にのみ移動する
  resetBattleState();
  const fieldSp = makeCard('__test_sp_golem_evo', { owner: 'blue' });
  GameState.playerBoard[0] = fieldSp;
  if (!(await discardCard('blue', fieldSp, 0, false, false))) {
    GameState.playerBoard[0] = null;
  }
  assert(
    GameState.playerBoard[0] === null &&
      GameState.playerDiscard.length === 1 &&
      GameState.playerDiscard[0].baseId === '__test_sp_golem_evo' &&
      GameState.playerSpecialDeck.length === 0,
    '場から破棄・破壊された特殊カードは特殊デッキではなく墓地にのみ移動すること'
  );

  // 5-2. 山札切れリフレッシュ（drawCard）で特殊カードのみ特殊デッキへ戻る（忘却状態でも有効）
  resetBattleState();
  GameState.playerDeck = [];
  GameState.playerDiscard = [
    makeCard('golem', { owner: 'blue' }),
    makeCard('__test_sp_golem_evo', { owner: 'blue', skills: [] }), // 忘却で skills 空
  ];
  GameState.playerSpecialDeck = [];
  drawCard('blue');
  assert(
    GameState.playerHand.length === 1 &&
      GameState.playerHand[0].baseId === 'golem' &&
      GameState.playerDeck.length === 0 &&
      GameState.playerSpecialDeck.length === 1 &&
      GameState.playerSpecialDeck[0].baseId === '__test_sp_golem_evo' &&
      GameState.playerDiscard.length === 0,
    'drawCard の山札切れ補充で通常カードのみ山札→ドローされ、忘却済み特殊カードは特殊デッキへ戻ること'
  );

  // 5-3. 攪乱（shuffle）で手札の特殊カードが特殊デッキへ戻る
  resetBattleState();
  GameState.playerHand = [
    makeCard('golem', { owner: 'blue' }),
    makeCard('__test_sp_dual_evo', { owner: 'blue' }),
  ];
  GameState.playerDeck = [
    makeCard('golem', { owner: 'blue' }),
    makeCard('golem', { owner: 'blue' }),
  ];
  GameState.enemyHand = [];
  GameState.enemyDeck = [makeCard('golem', { owner: 'red' })];
  const shuffleCaster = makeCard('golem', {
    owner: 'blue',
    skills: [{ id: 'shuffle' }],
  });
  GameState.playerBoard[0] = shuffleCaster;
  await resolveActiveSkillEffect('blue', 0, shuffleCaster, 'shuffle', 0);
  assert(
    GameState.playerSpecialDeck.length === 1 &&
      GameState.playerSpecialDeck[0].baseId === '__test_sp_dual_evo' &&
      GameState.playerHand.every((c) => !isSpecialCard(c)) &&
      GameState.playerDeck.every((c) => !isSpecialCard(c)),
    '攪乱(shuffle)で手札にあった特殊カードがメインデッキではなく特殊デッキへ戻ること'
  );

  // 5-4. 再帰（recurse）で墓地の特殊カードが特殊デッキへ戻る（AI経由で検証）
  resetBattleState();
  const recurseCaster = makeCard('golem', {
    owner: 'red',
    skills: [{ id: 'recurse', value: 1 }],
  });
  GameState.enemyBoard[0] = recurseCaster;
  GameState.enemyDiscard = [makeCard('__test_sp_golem_evo', { owner: 'red' })];
  GameState.playerDiscard = [];
  await resolveActiveSkillEffect('red', 0, recurseCaster, 'recurse', 1);
  assert(
    GameState.enemyDiscard.length === 0 &&
      GameState.enemyDeck.length === 0 &&
      GameState.enemySpecialDeck.length === 1 &&
      GameState.enemySpecialDeck[0].baseId === '__test_sp_golem_evo',
    '再帰(recurse)で墓地の特殊カードを戻す際、メインデッキではなく特殊デッキへ戻ること'
  );

  // 5-5. 汎用エンジン（world_reconstruct / demonic_call / simulateDrawForSamsara）の特殊デッキ振り分け
  const simWorldState = {
    playerHP: 20,
    enemyHP: 20,
    playerMaxHP: 20,
    enemyMaxHP: 20,
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerHand: [makeCard('__test_sp_golem_evo', { owner: 'blue' })],
    enemyHand: [makeCard('golem', { owner: 'red' })],
    playerDeck: [makeCard('golem', { owner: 'blue' })],
    enemyDeck: [makeCard('golem', { owner: 'red' })],
    playerDiscard: [makeCard('__test_sp_dual_evo', { owner: 'blue' })],
    enemyDiscard: [makeCard('__test_sp_legend_evo', { owner: 'red' })],
    playerSpecialDeck: [],
    enemySpecialDeck: [],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
  };
  applyLeaderSkillLogic(simWorldState, 'blue', 'world_reconstruct', null);
  assert(
    simWorldState.playerSpecialDeck.length === 2 &&
      simWorldState.enemySpecialDeck.length === 1 &&
      simWorldState.playerDeck.every((c) => !isSpecialCard(c)) &&
      simWorldState.enemyDeck.every((c) => !isSpecialCard(c)),
    '汎用エンジン world_reconstruct で両陣営の特殊カードがすべて特殊デッキへ振り分けられること'
  );

  const simDemonicState = {
    playerHP: 20,
    enemyHP: 20,
    playerMaxHP: 20,
    enemyMaxHP: 20,
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerHand: [],
    enemyHand: [],
    playerDeck: [makeCard('golem', { owner: 'blue' })],
    enemyDeck: [],
    playerDiscard: [
      makeCard('golem', { owner: 'blue' }),
      makeCard('__test_sp_golem_evo', { owner: 'blue' }),
    ],
    enemyDiscard: [],
    playerSpecialDeck: [],
    enemySpecialDeck: [],
    playerSealedLanes: [0, 0, 0],
    enemySealedLanes: [0, 0, 0],
  };
  applyLeaderSkillLogic(simDemonicState, 'blue', 'demonic_call', null);
  assert(
    simDemonicState.playerSpecialDeck.length === 1 &&
      simDemonicState.playerSpecialDeck[0].baseId === '__test_sp_golem_evo' &&
      simDemonicState.playerDeck.every((c) => !isSpecialCard(c)),
    '汎用エンジン demonic_call で墓地の特殊カードがメインデッキではなく特殊デッキへ戻ること'
  );

  const simSamsaraState = {
    playerHP: 20,
    enemyHP: 20,
    playerBoard: [null, null, null],
    enemyBoard: [null, null, null],
    playerHand: [],
    enemyHand: [],
    playerDeck: [],
    enemyDeck: [],
    playerDiscard: [
      makeCard('golem', { owner: 'blue' }),
      makeCard('__test_sp_golem_evo', { owner: 'blue' }),
    ],
    enemyDiscard: [],
    playerSpecialDeck: [],
    enemySpecialDeck: [],
  };
  simulateDrawForSamsara(simSamsaraState, 'blue');
  assert(
    simSamsaraState.playerSpecialDeck.length === 1 &&
      simSamsaraState.playerSpecialDeck[0].baseId === '__test_sp_golem_evo' &&
      simSamsaraState.playerHand.length === 1 &&
      simSamsaraState.playerHand[0].baseId === 'golem',
    '汎用エンジン simulateDrawForSamsara で特殊カードが特殊デッキへ振り分けられること'
  );

  // =========================================================================
  // 6. 「進化（evolve）」実戦スキル処理（プレイヤー操作パス）
  // =========================================================================
  console.log('\n=== 6. 進化(evolve) 実戦スキル処理（プレイヤー操作パス） ===');

  // 6-1. 0枚スキップ
  resetBattleState();
  const catCard0 = makeCard('__test_evolve_catalyst', { owner: 'blue' });
  GameState.playerBoard[0] = catCard0;
  GameState.playerHand = [makeCard('golem', { owner: 'blue' })];
  GameState.playerSpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'blue' }),
  ];
  const pSkip = resolveActiveSkillEffect('blue', 0, catCard0, 'evolve', 0);
  await waitUntil(() => typeof window.finishEvolveSelection === 'function');
  await window.finishEvolveSelection(); // 何も選ばず決定
  await pSkip;
  assert(
    GameState.playerHand.length === 1 &&
      GameState.playerHand[0].baseId === 'golem' &&
      GameState.playerSpecialDeck.length === 1 &&
      GameState.playerBoard[0]?.baseId === '__test_evolve_catalyst',
    '進化の0枚捨てスキップで手札・盤面・特殊デッキが一切変化せず正常終了すること'
  );

  // 6-2. 手札＋進化元自身を素材に破棄 → 虚空補充 → 進化召喚＋オンプレイ(buff)発動
  resetBattleState();
  GameState.playerHP = 12;
  const selfEvoCard = makeCard('__test_evolve_self_mat', { owner: 'blue' });
  GameState.playerBoard[0] = selfEvoCard;
  GameState.playerHand = [makeCard('golem', { owner: 'blue' })];
  GameState.playerSpecialDeck = [
    makeCard('__test_sp_dual_evo', { owner: 'blue' }),
  ];
  window.showDiscardSelectionModalReact = (cards, _maxPower, onSelect) => {
    setTimeout(() => onSelect(cards[0]), 0);
  };
  window.closeDiscardSelectionModalReact = () => {};
  const pEvo = resolveActiveSkillEffect('blue', 0, selfEvoCard, 'evolve', 0);
  await waitUntil(
    () =>
      typeof window.handleEvolveHandClick === 'function' &&
      typeof window.handleEvolveBoardClick === 'function'
  );
  window.handleEvolveHandClick(0); // 手札のゴーレムを選択
  window.handleEvolveBoardClick(0); // 進化元自身（盤面レーン0）を素材として選択
  await window.finishEvolveSelection();
  await waitUntil(
    () =>
      typeof window.handlePlacementLaneClick === 'function' &&
      typeof window.finishPlacement === 'function'
  );
  window.handlePlacementLaneClick(1); // レーン1へ召喚
  await window.finishPlacement();
  await pEvo;
  assert(
    GameState.playerBoard[0] === null &&
      GameState.playerBoard[1]?.baseId === '__test_sp_dual_evo',
    '進化元自身と手札を素材に破棄し、特殊デッキから進化先が召喚されること'
  );
  assert(
    GameState.playerBoard[1]?.currentPower === 12,
    `進化先が「召喚」扱いでオンプレイ能力(buff +2: 10→12)を発動すること (actual: ${GameState.playerBoard[1]?.currentPower})`
  );
  assert(
    GameState.playerHand.length === 1 &&
      GameState.playerHand[0].baseId === 'token_void',
    '手札から捨てた1枚と同数の「虚空」トークンが手札へ補充されること'
  );
  assert(
    GameState.playerSpecialDeck.length === 0 &&
      GameState.playerDiscard.length === 2,
    '特殊デッキから消費され、捨てた素材2枚が墓地へ送られること'
  );

  // 6-3. 配置制約（legendary は中央レーン1のみ）＆レーン選択キャンセル時の特殊デッキ元位置復元
  resetBattleState();
  const catCardLegend = makeCard('__test_evolve_catalyst', { owner: 'blue' });
  GameState.playerBoard[0] = catCardLegend;
  GameState.playerHand = [makeCard('golem', { owner: 'blue' })];
  const spFirst = makeCard('__test_sp_weak_evo', { owner: 'blue' });
  const spSecond = makeCard('__test_sp_legend_evo', { owner: 'blue' });
  GameState.playerSpecialDeck = [spFirst, spSecond];

  // legendary の合法召喚レーン検証（先攻1Tでなくても中央1のみ）
  const legendLanes = getValidSummonLanes('blue', spSecond);
  assert(
    legendLanes.length === 1 && legendLanes[0] === 1,
    `伝説持ち進化先の合法召喚レーンが中央[1]のみに制限されること (actual: ${JSON.stringify(legendLanes)})`
  );

  // レーン選択をキャンセル（何も選ばず finishPlacement）したとき、特殊デッキの元インデックス1へ復元されること
  window.showDiscardSelectionModalReact = (cards, _maxPower, onSelect) => {
    const target = cards.find((c) => c.baseId === '__test_sp_legend_evo');
    setTimeout(() => onSelect(target || cards[0]), 0);
  };
  const pCancel = resolveActiveSkillEffect(
    'blue',
    0,
    catCardLegend,
    'evolve',
    0
  );
  await waitUntil(() => typeof window.handleEvolveHandClick === 'function');
  window.handleEvolveHandClick(0);
  await window.finishEvolveSelection();
  await waitUntil(() => typeof window.finishPlacement === 'function');
  // レーン未選択のまま確定＝キャンセル
  await window.finishPlacement();
  await pCancel;
  assert(
    GameState.playerSpecialDeck.length === 2 &&
      GameState.playerSpecialDeck[0].uid === spFirst.uid &&
      GameState.playerSpecialDeck[1].uid === spSecond.uid,
    'レーン選択キャンセル時、抜いた特殊デッキカードが元の位置（インデックス1）へ完全復元されること'
  );
  window.showDiscardSelectionModalReact = null;
  window.closeDiscardSelectionModalReact = null;

  // =========================================================================
  // 7. AI思考シミュレーション（ai_normal / ai_easy）
  // =========================================================================
  console.log('\n=== 7. AI思考シミュレーション（ai_normal / ai_easy） ===');

  // 7-1. evaluateAdhocEvolveMove: 有利な進化プランと最適レーン（上書き含む）を客観評価で選択
  resetBattleState();
  GameState.playerHP = 10;
  GameState.enemyHP = 20;
  GameState.enemyBoard = [
    makeCard('__test_evolve_catalyst', {
      owner: 'red',
      isSkillResolving: true,
    }),
    null,
    null,
  ];
  GameState.playerBoard = [
    null,
    makeCard('golem', { owner: 'blue', power: 15, currentPower: 15 }),
    null,
  ];
  GameState.enemyHand = [makeCard('golem', { owner: 'red' })];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'red' }),
  ];
  const aiPlanGood = evaluateAdhocEvolveMove('red');
  assert(
    aiPlanGood.targetIdx === 0 &&
      aiPlanGood.handIndices.length === 1 &&
      aiPlanGood.handIndices[0] === 0 &&
      aiPlanGood.summonLane !== -1 &&
      aiPlanGood.summonLane !== 1,
    `AI(evaluateAdhocEvolveMove)が手札ゴーレムを破棄し高打点進化先を有利レーン(0または2)へ召喚すること (plan: ${JSON.stringify(aiPlanGood)})`
  );

  // 7-2. 空きレーンがある状況でも、上書き配置でリーサルが取れるなら上書きレーンを選ぶ（空きレーン優先禁止の検証）
  resetBattleState();
  GameState.playerHP = 8;
  GameState.enemyHP = 20;
  GameState.enemyBoard = [
    makeCard('__test_evolve_catalyst', {
      owner: 'red',
      power: 2,
      currentPower: 2,
      isSkillResolving: true,
    }),
    null,
    null,
  ];
  // レーン1・2に相手の壁(パワー20)が立ち、レーン0の正面のみ空いている → レーン0の上書きが即リーサル(8ダメ)！
  GameState.playerBoard = [
    null,
    makeCard('golem', { owner: 'blue', power: 20, currentPower: 20 }),
    makeCard('golem', { owner: 'blue', power: 20, currentPower: 20 }),
  ];
  GameState.enemyHand = [makeCard('golem', { owner: 'red' })];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'red' }),
  ];
  const aiPlanOverwrite = evaluateAdhocEvolveMove('red');
  assert(
    aiPlanOverwrite.summonLane === 0,
    `空きレーン(1,2)があってもリーサルとなる上書きレーン(0)を客観評価で選択すること (actual lane: ${aiPlanOverwrite.summonLane})`
  );

  // 7-3. 進化すると弱体化（不利）になるケースではパスを選択する
  resetBattleState();
  GameState.playerHP = 20;
  GameState.enemyHP = 20;
  GameState.enemyBoard = [
    makeCard('__test_evolve_catalyst', {
      owner: 'red',
      isSkillResolving: true,
    }),
    makeCard('golem', { owner: 'red', power: 10, currentPower: 10 }),
    null,
  ];
  GameState.playerBoard = [null, null, null];
  GameState.enemyHand = [];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_weak_evo', { owner: 'red' }),
  ];
  const aiPlanPass = evaluateAdhocEvolveMove('red');
  assert(
    aiPlanPass.summonLane === -1 && aiPlanPass.targetIdx === -1,
    `進化で盤面が弱体化する場合はパス(summonLane=-1)を選択すること (plan: ${JSON.stringify(aiPlanPass)})`
  );

  // 7-4. getBestSimulatedMove: 手札から進化カードをプレイ＋進化召喚まで先読み決定できること
  resetBattleState();
  GameState.playerHP = 10;
  GameState.enemyHP = 20;
  GameState.enemyBoard = [null, null, null];
  GameState.playerBoard = [null, null, null];
  GameState.enemyHand = [
    makeCard('__test_evolve_catalyst', { owner: 'red' }),
    makeCard('golem', { owner: 'red', power: 3, currentPower: 3 }),
  ];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'red' }),
  ];
  const bestDecision = getBestSimulatedMove();
  const evolveQueueAct = bestDecision?.actionQueue?.find(
    (act) => act?.type === 'evolve'
  );
  assert(
    bestDecision &&
      bestDecision.index === 0 &&
      bestDecision.lane !== -1 &&
      Boolean(evolveQueueAct),
    `getBestSimulatedMove が進化コンボ（触媒プレイ→ゴーレム進化召喚）を先読みして最善手(index=0)に選ぶこと (decision: ${JSON.stringify({ index: bestDecision?.index, lane: bestDecision?.lane, hasEvolveAct: Boolean(evolveQueueAct) })})`
  );

  // 7-5. ai_easy.js の単独有効スキル判定
  resetBattleState();
  GameState.enemyHand = [makeCard('golem', { owner: 'red' })];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'red' }),
  ];
  assert(
    canResolveStandaloneSkill(
      makeCard('__test_evolve_catalyst', { owner: 'red' }),
      'evolve',
      GameState,
      'red'
    ) === true,
    'ai_easy: 素材と特殊デッキがある場合に evolve が単独解決可能(true)と判定されること'
  );
  GameState.enemySpecialDeck = [];
  assert(
    canResolveStandaloneSkill(
      makeCard('__test_evolve_catalyst', { owner: 'red' }),
      'evolve',
      GameState,
      'red'
    ) === false,
    'ai_easy: 特殊デッキが空の場合は evolve が単独解決不可(false)と判定されること'
  );

  // 7-6. オフラインAI実戦（resolveActiveSkillEffect('red', ..., 'evolve')）の一気通貫実行
  resetBattleState();
  GameState.playerHP = 10;
  GameState.enemyHP = 15;
  const aiEvoCaster = makeCard('__test_evolve_catalyst', {
    owner: 'red',
    isSkillResolving: true,
  });
  GameState.enemyBoard = [aiEvoCaster, null, null];
  GameState.playerBoard = [null, null, null];
  GameState.enemyHand = [makeCard('golem', { owner: 'red' })];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'red' }),
  ];
  await resolveActiveSkillEffect('red', 0, aiEvoCaster, 'evolve', 0);
  const summonedSpOnEnemyBoard = GameState.enemyBoard.find(
    (c) => c && c.baseId === '__test_sp_golem_evo'
  );
  assert(
    Boolean(summonedSpOnEnemyBoard) &&
      GameState.enemySpecialDeck.length === 0 &&
      GameState.enemyHand.some((c) => c.baseId === 'token_void') &&
      GameState.enemyHP === 19,
    `オフラインAI実戦 evolve で素材破棄→虚空補充→特殊デッキから召喚→オンプレイ回復(+4: 15→19)が一気通貫で完了すること (enemyHP: ${GameState.enemyHP})`
  );

  // =========================================================================
  // 8. オンライン同期スナップショット（generateSyncState / applySyncState）
  // =========================================================================
  console.log('\n=== 8. オンライン同期スナップショット特殊デッキ反転復元 ===');
  resetBattleState();
  GameState.playerSpecialDeck = [
    makeCard('__test_sp_golem_evo', { owner: 'blue' }),
  ];
  GameState.enemySpecialDeck = [
    makeCard('__test_sp_dual_evo', { owner: 'red' }),
    makeCard('__test_sp_legend_evo', { owner: 'red' }),
  ];
  const syncSnap = generateSyncState();
  assert(
    syncSnap.playerSpecialDeck.length === 1 &&
      syncSnap.enemySpecialDeck.length === 2,
    'generateSyncState に playerSpecialDeck / enemySpecialDeck が含まれること'
  );
  // クライアント側反転適用（forceInvert = true）
  applySyncState(syncSnap, true);
  assert(
    GameState.playerSpecialDeck.length === 2 &&
      GameState.playerSpecialDeck[0].baseId === '__test_sp_dual_evo' &&
      GameState.playerSpecialDeck[0].owner === 'blue' &&
      GameState.enemySpecialDeck.length === 1 &&
      GameState.enemySpecialDeck[0].baseId === '__test_sp_golem_evo' &&
      GameState.enemySpecialDeck[0].owner === 'red',
    'applySyncState(forceInvert=true) で特殊デッキ配列とカードownerが正しく反転復元されること'
  );
} finally {
  // モックカードと GameState を完全復元
  CARD_MASTER.length = originalCardMasterLength;
  for (const k of backupKeys) {
    GameState[k] = gameStateBackup[k];
  }
  await changeLanguage('ja');
}

console.log(`\n========================================`);
console.log(`結果: ${passedCount}件成功 / ${failedCount}件失敗`);
console.log(`========================================`);
if (failedCount > 0) {
  process.exit(1);
}
