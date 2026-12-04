import assert from 'assert';
import {
  CHARACTERS,
  getLeaderDisplayNameInfo,
  getLeaderNameStyle,
  toTournamentName,
  applySkinToConfig,
} from '../src/utils/constants/characters.js';
import {
  hydrateDungeonOpponent,
  hydratePlayerConfig,
  generateCharacterBossEnemy,
} from '../src/utils/constants/battleDungeon.js';

console.log('=== 表示名およびダンジョンボス復元テスト ===\n');

let passCount = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passCount++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exit(1);
  }
}

// 1. generateCharacterBossEnemy での水着ボス生成
test('generateCharacterBossEnemy: 通常ボスの水着スキンで name と displayName が「<二つ名> <名前>」であること', () => {
  // Math.random を 0 にして最初のボス（通常 android）を選出
  const origRandom = Math.random;
  try {
    Math.random = () => 0;
    const boss = generateCharacterBossEnemy(10);
    assert.strictEqual(boss.currentSkin, 'summer');
    const displayInfo = getLeaderDisplayNameInfo(CHARACTERS.android, 'summer');
    assert.strictEqual(boss.name, displayInfo.fullName);
    assert.strictEqual(boss.displayName, displayInfo.fullName);
    assert.strictEqual(boss.name, '水陸両用装備 アイギス');
  } finally {
    Math.random = origRandom;
  }
});

// 2. hydrateDungeonOpponent での復元（name プロパティが欠落したセーブデータからの復元）
test('hydrateDungeonOpponent: セーブデータから復元された水着マキナの name が「ウェイブライダー マキナ」であること', () => {
  const lightweightSavedOpp = {
    id: 'dungeon_boss_automata_1234567890',
    charId: 'automata',
    currentSkin: 'summer',
    isDungeonEnemy: true,
    hp: 20,
  };
  const hydrated = hydrateDungeonOpponent(lightweightSavedOpp);
  assert.strictEqual(hydrated.name, 'ウェイブライダー マキナ');
  assert.strictEqual(hydrated.displayName, 'ウェイブライダー マキナ');
});

// 3. hydrateDungeonOpponent での復元（過去のバグで opp.name が「ウェイブライダー」単体に汚染されていた場合）
test('hydrateDungeonOpponent: opp.name が二つ名単体で汚染されていても「ウェイブライダー マキナ」に自己修復されること', () => {
  const contaminatedSavedOpp = {
    id: 'dungeon_boss_automata_1234567890',
    charId: 'automata',
    name: 'ウェイブライダー',
    currentSkin: 'summer',
    isDungeonEnemy: true,
    hp: 20,
  };
  const hydrated = hydrateDungeonOpponent(contaminatedSavedOpp);
  assert.strictEqual(hydrated.name, 'ウェイブライダー マキナ');
  assert.strictEqual(hydrated.displayName, 'ウェイブライダー マキナ');
});

// 4. getLeaderDisplayNameInfo: 動的IDを持つ敵オブジェクトの解決
test('getLeaderDisplayNameInfo: 動的IDの敵オブジェクトから subtitle:「ウェイブライダー」, name:「マキナ」が分離解決されること', () => {
  const dungeonEnemy = {
    id: 'dungeon_boss_automata_1234567890',
    charId: 'automata',
    name: 'ウェイブライダー マキナ',
    currentSkin: 'summer',
    skins: CHARACTERS.automata.skins,
  };
  const info = getLeaderDisplayNameInfo(dungeonEnemy, 'summer');
  assert.strictEqual(info.subtitle, 'ウェイブライダー');
  assert.strictEqual(info.name, 'マキナ');
  assert.strictEqual(info.fullName, 'ウェイブライダー マキナ');
});

// 5. getLeaderDisplayNameInfo: 名前にスペースがない汚染オブジェクトが来てもマスタからマキナが救済されること
test('getLeaderDisplayNameInfo: 不完全な単語のみのオブジェクトでもマスタの正式名から名前「マキナ」を復元すること', () => {
  const brokenEnemy = {
    id: 'dungeon_boss_automata_1234567890',
    charId: 'automata',
    name: 'ウェイブライダー',
    currentSkin: 'summer',
  };
  const info = getLeaderDisplayNameInfo(brokenEnemy, 'summer');
  assert.strictEqual(info.subtitle, 'ウェイブライダー');
  assert.strictEqual(info.name, 'マキナ');
  assert.strictEqual(info.fullName, 'ウェイブライダー マキナ');
});

// 6. getLeaderNameStyle: 文字サイズ自動調整テスト
test('getLeaderNameStyle: 通常のキャラ名および二つ名（ウェイブライダー マキナ等）は基本サイズ（style空オブジェクト）を維持すること', () => {
  assert.deepStrictEqual(getLeaderNameStyle('アイギス'), {});
  assert.deepStrictEqual(getLeaderNameStyle('聖騎士 セレスティア'), {});
  assert.deepStrictEqual(getLeaderNameStyle('ウェイブライダー マキナ'), {});
  assert.deepStrictEqual(getLeaderNameStyle('水陸両用装備 アイギス'), {});
  assert.deepStrictEqual(getLeaderNameStyle(''), {});
});

test('getLeaderNameStyle: 14文字以上の非常に長いプレイヤー名のみマイルドに微調整され、下限0.80emが守られること', () => {
  const longPlayerStyle = getLeaderNameStyle('あいうえおかきくけこさしすせそ'); // 15文字
  assert.ok(longPlayerStyle.fontSize);
  const longNum = parseFloat(longPlayerStyle.fontSize);
  // 15文字: 1 - (15 - 13.5)*0.03 = 0.955 -> 約 0.96em（過度に小さくならない）
  assert.ok(longNum >= 0.8 && longNum <= 0.98);

  const veryLongStyle = getLeaderNameStyle(
    'あいうえおかきくけこさしすせそたちつてとなにぬねの'
  ); // 25文字
  assert.ok(veryLongStyle.fontSize);
  const veryLongNum = parseFloat(veryLongStyle.fontSize);
  assert.strictEqual(veryLongNum, 0.8); // 下限 0.80em 保証
});

// 7. 夢幻の闘技祭（トーナメント）名前解決および保護テスト
test('toTournamentName: 正式名称から二つ名を除去して末尾に「？」を付与すること', () => {
  assert.strictEqual(toTournamentName('機動戦姫 アイギス'), 'アイギス？');
  assert.strictEqual(toTournamentName('廃鉄の声 マキナ'), 'マキナ？');
  assert.strictEqual(toTournamentName('アイギス？'), 'アイギス？');
  assert.strictEqual(toTournamentName(''), 'プレイヤー？');
});

test('getLeaderDisplayNameInfo: トーナメント名オブジェクトから二つ名が除去され「アイギス？」単体が返ること', () => {
  const tourPlayer = {
    id: 'android',
    name: 'アイギス？',
    displayName: 'アイギス？',
  };
  const info = getLeaderDisplayNameInfo(tourPlayer, 'school');
  assert.strictEqual(info.subtitle, '');
  assert.strictEqual(info.name, 'アイギス？');
  assert.strictEqual(info.fullName, 'アイギス？');
});

test('applySkinToConfig: 学園スキン適用時にトーナメント名（「アイギス？」「マキナ？」）が「女子生徒 アイギス」等で上書きされず保護されること', () => {
  const enemyConfig = {
    ...CHARACTERS.automata,
    name: 'マキナ？',
    displayName: 'マキナ？',
  };
  applySkinToConfig(enemyConfig, { automata: 'school' });
  assert.strictEqual(enemyConfig.currentSkin, 'school');
  assert.strictEqual(enemyConfig.name, 'マキナ？');
  assert.strictEqual(enemyConfig.displayName, 'マキナ？');
  assert.strictEqual(enemyConfig.subtitle, '');
});

test('getLeaderDisplayNameInfo / applySkinToConfig: 末尾「？」のみのカスタム名を大会名と誤認しないこと', () => {
  const customNamedPlayer = {
    ...CHARACTERS.android,
    displayName: 'テスト？',
  };
  const info = getLeaderDisplayNameInfo(customNamedPlayer, 'summer');
  assert.strictEqual(info.subtitle, '水陸両用装備');
  assert.strictEqual(info.name, 'アイギス');
  assert.strictEqual(info.fullName, '水陸両用装備 アイギス');

  applySkinToConfig(customNamedPlayer, { android: 'summer' });
  assert.strictEqual(customNamedPlayer.displayName, '水陸両用装備 アイギス');
  assert.strictEqual(customNamedPlayer.subtitle, '水陸両用装備');
});

// 8. マスタ定数 CHARACTERS の非汚染・敵側へのプレイヤー保存スキン漏洩防止テスト
test('applySkinToConfig: 別スキン適用後もマスタ CHARACTERS.knight の台詞・スキン状態が汚染されないこと', () => {
  const originalDialogue = CHARACTERS.knight.dialogue;
  const originalSkin = CHARACTERS.knight.currentSkin;

  const playerConfig = { ...CHARACTERS.knight };
  applySkinToConfig(playerConfig, { knight: 'assassin' });
  assert.strictEqual(playerConfig.currentSkin, 'assassin');
  assert.strictEqual(CHARACTERS.knight.dialogue, originalDialogue);
  assert.strictEqual(CHARACTERS.knight.currentSkin, originalSkin);

  // デフォルトスキンの敵キャラへ適用した際にデフォルト台詞が維持されること
  const enemyConfig = { ...CHARACTERS.knight };
  applySkinToConfig(
    enemyConfig,
    { knight: 'default' },
    { allowPlayerStorageFallback: false }
  );
  assert.strictEqual(enemyConfig.currentSkin, 'default');
  assert.strictEqual(enemyConfig.dialogue, originalDialogue);
});

test('applySkinToConfig: マスタ本体 CHARACTERS.knight が直接渡されても破壊的書き込みをブロックすること', () => {
  const originalDialogue = CHARACTERS.knight.dialogue;
  const originalSkin = CHARACTERS.knight.currentSkin;

  applySkinToConfig(CHARACTERS.knight, { knight: 'assassin' });
  assert.strictEqual(CHARACTERS.knight.dialogue, originalDialogue);
  assert.strictEqual(CHARACTERS.knight.currentSkin, originalSkin);
});

test('applySkinToConfig: allowPlayerStorageFallback:false 時はLocalStorageのプレイヤー保存スキンが敵へ漏洩しないこと', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) =>
      key === 'mini_card_battle_player_skins'
        ? JSON.stringify({ knight: 'assassin' })
        : null,
  };
  try {
    const enemyConfig = { ...CHARACTERS.knight };
    applySkinToConfig(enemyConfig, {}, { allowPlayerStorageFallback: false });
    assert.strictEqual(enemyConfig.currentSkin, 'default');
    assert.strictEqual(enemyConfig.dialogue, CHARACTERS.knight.dialogue);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('hydratePlayerConfig: フォールバック時もマスタ CHARACTERS.android の直接参照を返さないこと', () => {
  const hydrated = hydratePlayerConfig('non_existent_char_id', null, {});
  assert.strictEqual(hydrated.id, 'android');
  assert.notStrictEqual(hydrated, CHARACTERS.android);
});

// 9. GameState 初期値の playerConfig / enemyConfig がマスタ定数と別参照で、起動時 applySkinToConfig で警告が出ないこと
{
  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  const prevDocument = globalThis.document;
  const prevLocation = globalThis.location;
  const prevAudio = globalThis.Audio;
  const prevAddEvt = globalThis.addEventListener;
  const prevRemEvt = globalThis.removeEventListener;
  try {
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };
    globalThis.window = globalThis;
    globalThis.location = {
      href: 'http://localhost/',
      pathname: '/',
      search: '',
    };
    globalThis.document = {
      documentElement: { lang: 'ja' },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.Audio = class {
      play() {
        return Promise.resolve();
      }
      pause() {}
      load() {}
      cloneNode() {
        return this;
      }
      addEventListener() {}
    };

    const { GameState } = await import('../src/state/gameState.js');

    test('GameState 初期値: playerConfig / enemyConfig がマスタ参照ではなくコピーであり applySkinToConfig で警告が出ないこと', () => {
      assert.notStrictEqual(GameState.playerConfig, CHARACTERS.android);
      assert.notStrictEqual(GameState.enemyConfig, CHARACTERS.dragon);

      const warnings = [];
      const origWarn = console.warn;
      console.warn = (...args) => warnings.push(args.join(' '));
      try {
        applySkinToConfig(GameState.playerConfig, { android: 'default' });
        applySkinToConfig(
          GameState.enemyConfig,
          { dragon: 'default' },
          { allowPlayerStorageFallback: false }
        );
      } finally {
        console.warn = origWarn;
      }
      assert.strictEqual(warnings.length, 0);
    });
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevStorage;
    globalThis.document = prevDocument;
    globalThis.location = prevLocation;
    globalThis.Audio = prevAudio;
    globalThis.addEventListener = prevAddEvt;
    globalThis.removeEventListener = prevRemEvt;
  }
}

console.log(`\n全テスト実行完了: ${passCount} / ${passCount} PASS (ALL OK)`);
