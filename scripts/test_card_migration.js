/**
 * カードIDマイグレーション（ritual -> cultist 等）・PHP同期・バルタザール各難易度デッキ整合性のユニットテスト
 * 実行コマンド: node scripts/test_card_migration.js
 */
import fs from 'node:fs';
import path from 'node:path';

// Node.js 環境用モックの定義（モジュール読み込み前）
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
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

const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { DECKS_KEY } = await import('../src/utils/constants/config.js');
const { CARD_ID_MIGRATION_MAP, migrateCardId, migrateAllSaveData } =
  await import('../src/services/deck.js');
const { default: warlockDecks } =
  await import('../src/utils/constants/enemy_decks/warlock.js');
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

const cardMasterMap = new Map(CARD_MASTER.map((c) => [c.id, c]));

console.log('=== 1. CARD_ID_MIGRATION_MAP / migrateCardId 基本検証 ===');
{
  assert(
    CARD_ID_MIGRATION_MAP.ritual === 'cultist',
    'CARD_ID_MIGRATION_MAP に ritual -> cultist が登録されていること'
  );
  assert(
    !cardMasterMap.has('ritual') && cardMasterMap.has('cultist'),
    'CARD_MASTER から ritual が廃止され、cultist が存在すること'
  );
  for (const [oldId, newId] of Object.entries(CARD_ID_MIGRATION_MAP)) {
    assert(
      cardMasterMap.has(newId),
      `移行先ID ${oldId} -> ${newId} が CARD_MASTER に実在すること`
    );
  }

  assert(
    migrateCardId('ritual') === 'cultist',
    'migrateCardId: 文字列 ritual が cultist に変換されること'
  );
  const objMigrated = migrateCardId({
    id: 'ritual',
    isPremium: true,
    isShine: true,
  });
  assert(
    objMigrated.id === 'cultist' &&
      objMigrated.isPremium === true &&
      objMigrated.isShine === true,
    'migrateCardId: オブジェクト形式の個体属性（isPremium/isShine）を保持して id のみ変換されること'
  );
  assert(
    migrateCardId('golem') === 'golem',
    'migrateCardId: 非対象IDはそのまま返ること'
  );
}

console.log('\n=== 2. migrateAllSaveData 全セーブデータ保護検証 ===');
{
  storage.clear();
  const origDungeonCards = GameState.dungeonCards;
  const origPremiumCards = GameState.premiumCards;
  const origUnlockedPremium = GameState.unlockedPremiumCards;
  const origShineCards = GameState.shineCards;
  const origUnlockedShine = GameState.unlockedShineCards;

  try {
    // 1. インベントリ（旧IDと新ID混在の合算確認）
    localStorage.setItem(
      'mini_card_battle_inventory',
      JSON.stringify({ ritual: 3, cultist: 1, golem: 4 })
    );

    // 2. 通常デッキ一覧（文字列・オブジェクト混在＋premiumCards＋shineCards）
    localStorage.setItem(
      DECKS_KEY,
      JSON.stringify([
        {
          name: 'テストデッキ',
          cards: [
            'ritual',
            { id: 'ritual', isPremium: true, isShine: true },
            'cultist',
          ],
          premiumCards: ['ritual', 'cultist', 'golem'],
          shineCards: ['ritual', 'cultist'],
        },
      ])
    );

    // 3. 防衛・宮殿・トーナメント・ストーリー各デッキオブジェクト
    const deckObjKeys = [
      'mini_card_battle_defense_deck_obj',
      'mini_card_battle_dungeon_deck_obj',
      'mini_card_battle_tournament_deck_obj',
      'mini_card_battle_story_deck_obj',
    ];
    for (const k of deckObjKeys) {
      localStorage.setItem(
        k,
        JSON.stringify({
          cards: ['ritual', { id: 'ritual', isShine: true }],
          premiumCards: ['ritual'],
          shineCards: ['ritual', 'cultist'],
        })
      );
    }

    // 4. 旧防衛デッキ配列
    localStorage.setItem(
      'mini_card_battle_deck_defense',
      JSON.stringify(['ritual', 'golem'])
    );

    // 5. 試練の宮殿中断データ
    localStorage.setItem(
      'mini_card_battle_dungeon_save',
      JSON.stringify({
        deck: ['ritual'],
        cards: [{ id: 'ritual', isPremium: true }],
        dungeonCards: ['ritual', 'enchanter'],
      })
    );

    // 6. プレミアム・シャイン全プレーン配列
    const plainArrayKeys = [
      'mini_card_battle_premium_cards',
      'mini_card_battle_unlocked_premium',
      'mini_card_battle_unlocked_premium_cards',
      'mini_card_battle_shine_cards',
      'mini_card_battle_unlocked_shine_cards',
    ];
    for (const k of plainArrayKeys) {
      localStorage.setItem(k, JSON.stringify(['ritual', 'cultist', 'golem']));
    }

    // 7. インメモリ GameState
    GameState.dungeonCards = ['ritual'];
    GameState.premiumCards = ['ritual', 'cultist'];
    GameState.unlockedPremiumCards = ['ritual'];
    GameState.shineCards = ['ritual', 'cultist'];
    GameState.unlockedShineCards = ['ritual'];

    migrateAllSaveData();

    const invAfter = JSON.parse(
      localStorage.getItem('mini_card_battle_inventory')
    );
    assert(
      invAfter.cultist === 4 &&
        invAfter.ritual === undefined &&
        invAfter.golem === 4,
      `インベントリ: ritual(3)+cultist(1) が cultist(4) に合算され ritual が削除されること (actual: ${JSON.stringify(invAfter)})`
    );

    const decksAfter = JSON.parse(localStorage.getItem(DECKS_KEY));
    assert(
      decksAfter[0].cards[0] === 'cultist' &&
        decksAfter[0].cards[1].id === 'cultist' &&
        decksAfter[0].cards[1].isPremium === true &&
        decksAfter[0].cards[1].isShine === true &&
        decksAfter[0].cards.length === 3,
      '通常デッキ cards: 文字列・オブジェクト両方が属性保持のまま移行し枚数が維持されること'
    );
    assert(
      JSON.stringify(decksAfter[0].premiumCards) ===
        JSON.stringify(['cultist', 'golem']) &&
        JSON.stringify(decksAfter[0].shineCards) ===
          JSON.stringify(['cultist']),
      '通常デッキ premiumCards / shineCards: 移行かつ重複排除されること'
    );

    for (const k of deckObjKeys) {
      const obj = JSON.parse(localStorage.getItem(k));
      assert(
        obj.cards[0] === 'cultist' &&
          obj.cards[1].id === 'cultist' &&
          obj.cards[1].isShine === true &&
          JSON.stringify(obj.premiumCards) === JSON.stringify(['cultist']) &&
          JSON.stringify(obj.shineCards) === JSON.stringify(['cultist']),
        `${k}: cards / premiumCards / shineCards が正しく移行されること`
      );
    }

    const oldDefAfter = JSON.parse(
      localStorage.getItem('mini_card_battle_deck_defense')
    );
    assert(
      JSON.stringify(oldDefAfter) === JSON.stringify(['cultist', 'golem']),
      '旧防衛デッキ配列が正しく移行されること'
    );

    const dSaveAfter = JSON.parse(
      localStorage.getItem('mini_card_battle_dungeon_save')
    );
    assert(
      dSaveAfter.deck[0] === 'cultist' &&
        dSaveAfter.cards[0].id === 'cultist' &&
        dSaveAfter.cards[0].isPremium === true &&
        dSaveAfter.dungeonCards[0] === 'cultist',
      '試練の宮殿中断データが正しく移行されること'
    );

    for (const k of plainArrayKeys) {
      const arr = JSON.parse(localStorage.getItem(k));
      assert(
        JSON.stringify(arr) === JSON.stringify(['cultist', 'golem']),
        `${k}: ritual -> cultist 移行および重複排除されること`
      );
    }

    assert(
      JSON.stringify(GameState.dungeonCards) === JSON.stringify(['cultist']) &&
        JSON.stringify(GameState.premiumCards) ===
          JSON.stringify(['cultist']) &&
        JSON.stringify(GameState.unlockedPremiumCards) ===
          JSON.stringify(['cultist']) &&
        JSON.stringify(GameState.shineCards) === JSON.stringify(['cultist']) &&
        JSON.stringify(GameState.unlockedShineCards) ===
          JSON.stringify(['cultist']),
      'GameState インメモリ配列（shine含む）が正しく移行・重複排除されること'
    );

    // 破損JSON非破壊確認（初期値上書き禁止）
    localStorage.setItem('mini_card_battle_inventory', '{corrupted_json');
    migrateAllSaveData();
    assert(
      localStorage.getItem('mini_card_battle_inventory') === '{corrupted_json',
      '破損JSONを検知しても初期値で上書き消去しないこと'
    );
  } finally {
    storage.clear();
    GameState.dungeonCards = origDungeonCards;
    GameState.premiumCards = origPremiumCards;
    GameState.unlockedPremiumCards = origUnlockedPremium;
    GameState.shineCards = origShineCards;
    GameState.unlockedShineCards = origUnlockedShine;
  }
}

console.log('\n=== 3. PHP側 api/helpers.php とのマイグレーション同期検証 ===');
{
  const phpPath = path.resolve(process.cwd(), 'api/helpers.php');
  const phpSource = fs.readFileSync(phpPath, 'utf8');
  const mapMatch = phpSource.match(
    /const\s+CARD_ID_MIGRATION_MAP\s*=\s*\[([\s\S]*?)\];/
  );
  assert(
    Boolean(mapMatch),
    'api/helpers.php に CARD_ID_MIGRATION_MAP 定数が定義されていること'
  );
  if (mapMatch) {
    const phpMap = {};
    const entryRegex = /'([a-zA-Z0-9_]+)'\s*=>\s*'([a-zA-Z0-9_]+)'/g;
    let m;
    while ((m = entryRegex.exec(mapMatch[1])) !== null) {
      phpMap[m[1]] = m[2];
    }
    const jsKeys = Object.keys(CARD_ID_MIGRATION_MAP).sort();
    const phpKeys = Object.keys(phpMap).sort();
    const allMatch =
      JSON.stringify(jsKeys) === JSON.stringify(phpKeys) &&
      jsKeys.every((k) => CARD_ID_MIGRATION_MAP[k] === phpMap[k]);
    assert(
      allMatch,
      `api/helpers.php の CARD_ID_MIGRATION_MAP (${phpKeys.length}件) が deck.js と完全一致すること`
    );
  }
  const migrateCalls = (phpSource.match(/migrateCardIdPhp\(/g) || []).length;
  assert(
    migrateCalls >= 5,
    `api/helpers.php のサニタイズ関数群で migrateCardIdPhp が呼び出されていること (${migrateCalls}箇所)`
  );
}

console.log('\n=== 4. バルタザール（warlock.js）各難易度デッキ整合性検証 ===');
{
  for (const diff of ['easy', 'normal', 'hard']) {
    const deck = warlockDecks[diff];
    const obtainKey = `warlock_${diff}`;
    assert(
      Array.isArray(deck) && deck.length === 20,
      `warlock.${diff}: デッキ枚数がちょうど20枚であること (actual: ${deck?.length})`
    );
    assert(
      !deck.includes('ritual'),
      `warlock.${diff}: 廃止された ritual を含まないこと`
    );
    assert(
      deck.every((id) => cardMasterMap.has(id)),
      `warlock.${diff}: 全カードIDが CARD_MASTER に実在すること`
    );

    const counts = {};
    for (const id of deck) {
      counts[id] = (counts[id] || 0) + 1;
    }
    const maxPerCard = Math.max(...Object.values(counts));
    assert(
      maxPerCard <= 4,
      `warlock.${diff}: 同一カード枚数が4枚以内であること (max: ${maxPerCard})`
    );

    // cards.js で warlock_${diff} を obtain に持つ全カードがデッキに含まれていること
    const expectedObtainIds = CARD_MASTER.filter(
      (c) => Array.isArray(c.obtain) && c.obtain.includes(obtainKey)
    ).map((c) => c.id);
    const missingIds = expectedObtainIds.filter((id) => !deck.includes(id));
    assert(
      missingIds.length === 0,
      `warlock.${diff}: ${obtainKey} 入手対象カードがすべてデッキに含まれること (missing: ${JSON.stringify(missingIds)})`
    );

    // デッキ内の全カードが ${obtainKey} 入手対象であること（easy の golem のみ初期カード枠として許容）
    const unexpectedIds = Object.keys(counts).filter(
      (id) =>
        !expectedObtainIds.includes(id) && !(diff === 'easy' && id === 'golem')
    );
    assert(
      unexpectedIds.length === 0,
      `warlock.${diff}: 他難易度専用カードが混入していないこと (unexpected: ${JSON.stringify(unexpectedIds)})`
    );
  }
}

console.log(`\n結果: ${passedCount}件成功 / ${failedCount}件失敗`);
if (failedCount > 0) {
  process.exit(1);
}
