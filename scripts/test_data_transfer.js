/**
 * @file test_data_transfer.js
 * ワンタイム引継ぎコード方式（dataTransfer.js）の正規化・スナップショット収集・
 * ロールバック付き復元・旧端末初期化および PHP API / .htaccess 構成の整合性を検証するテストスクリプト。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * テスト用のインメモリ Storage モックを生成します。
 * failOnKey を指定すると、そのキーへの setItem 時に容量超過エラーを擬似発生させます。
 *
 * @param {Record<string, string>} [initial={}] - 初期キー・値マップ
 * @param {{ failOnKey?: string }} [options={}] - 擬似障害オプション
 * @returns {Storage} モック Storage オブジェクト
 */
function createMockStorage(initial = {}, options = {}) {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      if (options.failOnKey && key === options.failOnKey) {
        throw new Error('QuotaExceededError: simulated storage failure');
      }
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

// gameState.js 等のモジュール初期化時にブラウザグローバルを参照するため先行モックする
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMockStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    location: { search: '', pathname: '/', reload: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (typeof globalThis.Audio === 'undefined') {
  globalThis.Audio = class MockAudio {
    constructor(src) {
      this.src = src;
      this.volume = 1;
      this.loop = false;
      this.preload = '';
    }
    load() {}
    play() {
      return Promise.resolve();
    }
    pause() {}
    addEventListener() {}
    removeEventListener() {}
  };
}

const {
  applyRestoredSaveData,
  clearAllLocalGameData,
  collectLocalSaveSnapshot,
  computeSnapshotSignature,
  formatTransferIdDisplay,
  getOrCreateDeviceToken,
  getStoredDeviceToken,
  isValidTransferIdFormat,
  isValidTransferPasswordFormat,
  normalizeTransferIdInput,
  normalizeTransferPasswordInput,
  saveDeviceToken,
} = await import('../src/services/dataTransfer.js');

const { DECKS_BACKUP_KEY, DECKS_KEY, DEVICE_TOKEN_KEY, LAST_HEARTBEAT_KEY } =
  await import('../src/utils/constants/config.js');

let passed = 0;

/**
 * テストケースを実行し、結果をログ出力します。
 *
 * @param {string} name - テストケース名
 * @param {() => void} fn - 検証関数
 * @returns {void}
 */
function runTest(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== Data Transfer Unit & Configuration Tests ===');

runTest('引継ぎID・パスワードの正規化と形式検証', () => {
  assert.equal(normalizeTransferIdInput('a7k9-m2xp'), 'A7K9M2XP');
  assert.equal(normalizeTransferIdInput(' a7k9 m2xp '), 'A7K9M2XP');
  assert.equal(formatTransferIdDisplay('a7k9m2xp'), 'A7K9-M2XP');
  assert.equal(normalizeTransferPasswordInput(' k7m2p9 '), 'K7M2P9');

  assert.equal(isValidTransferIdFormat('A7K9-M2XP'), true);
  assert.equal(isValidTransferIdFormat('a7k9m2xp'), true);
  // 紛らわしい除外文字（0, O, 1, I, L）は拒否
  assert.equal(isValidTransferIdFormat('A7K9-02XP'), false);
  assert.equal(isValidTransferIdFormat('A7K9-O2XP'), false);
  assert.equal(isValidTransferIdFormat('A7K9-12XP'), false);
  assert.equal(isValidTransferIdFormat('A7K9-I2XP'), false);
  assert.equal(isValidTransferIdFormat('A7K9-L2XP'), false);
  assert.equal(isValidTransferIdFormat('A7K9M2X'), false);

  assert.equal(isValidTransferPasswordFormat('K7M2P9'), true);
  assert.equal(isValidTransferPasswordFormat('k7m2p9'), true);
  assert.equal(isValidTransferPasswordFormat('K7M2P0'), false);
  assert.equal(isValidTransferPasswordFormat('K7M2P'), false);
});

runTest(
  'セーブスナップショット収集で除外キーと非ゲームキーが省かれること',
  () => {
    const storage = createMockStorage({
      mini_card_battle_player_name: 'テスター',
      mini_card_battle_inventory: '{"golem":3}',
      mini_card_battle_decks: '[{"id":"d1","cards":["golem"]}]',
      [DEVICE_TOKEN_KEY]: 'a'.repeat(64),
      [LAST_HEARTBEAT_KEY]: '1700000000000',
      [DECKS_BACKUP_KEY]: '[{"id":"d1","cards":["golem"]}]',
      mini_card_battle_last_write_t: '1700000000000',
      mini_card_battle_active_online_session: '{"roomId":"r1"}',
      unrelated_app_key: 'keep-me',
    });

    const snapshot = collectLocalSaveSnapshot(storage);
    assert.deepEqual(Object.keys(snapshot), [
      'mini_card_battle_decks',
      'mini_card_battle_inventory',
      'mini_card_battle_player_name',
    ]);
    assert.equal(snapshot.mini_card_battle_player_name, 'テスター');
    assert.equal(snapshot[DEVICE_TOKEN_KEY], undefined);
    assert.equal(snapshot[DECKS_BACKUP_KEY], undefined);
    assert.equal(snapshot.mini_card_battle_active_online_session, undefined);
    assert.equal(snapshot.unrelated_app_key, undefined);
    assert.equal(
      computeSnapshotSignature(snapshot),
      computeSnapshotSignature(collectLocalSaveSnapshot(storage))
    );
  }
);

runTest('deviceToken の生成・保存・形式検証が正しく動作すること', () => {
  const storage = createMockStorage();
  const validHex64 = 'a1b2c3d4'.repeat(8);
  assert.equal(getStoredDeviceToken(storage), '');
  // 不正形式は拒否されること
  assert.equal(saveDeviceToken('token-abc-123', storage), false);
  assert.equal(saveDeviceToken('', storage), false);
  // getOrCreateDeviceToken が 64桁16進数トークンを自動生成・永続化し2回目以降同一値を返すこと
  const generated = getOrCreateDeviceToken(storage);
  assert.match(generated, /^[a-f0-9]{64}$/);
  assert.equal(getOrCreateDeviceToken(storage), generated);
  assert.equal(getStoredDeviceToken(storage), generated);
  // 明示的な有効トークン保存（大文字も小文字正規化されること）
  assert.equal(
    saveDeviceToken(`  ${validHex64.toUpperCase()}  `, storage),
    true
  );
  assert.equal(getStoredDeviceToken(storage), validHex64);
});

runTest(
  'applyRestoredSaveData が既存データを置換し新トークン・デッキバックアップを同時復元すること',
  () => {
    const oldToken = '1'.repeat(64);
    const freshToken = 'f0e1d2c3'.repeat(8);
    const storage = createMockStorage({
      mini_card_battle_uuid: 'old-uuid-0000000000',
      mini_card_battle_player_name: '旧プレイヤー',
      mini_card_battle_old_only_key: 'should-be-removed',
      [DEVICE_TOKEN_KEY]: oldToken,
      other_site_key: 'must-remain',
    });

    const restoredDecksJson =
      '[{"id":"d1","name":"新デッキ","cards":["golem"]}]';
    const count = applyRestoredSaveData(
      {
        mini_card_battle_player_name: '移行後プレイヤー',
        mini_card_battle_inventory: '{"golem":4,"clone":2}',
        [DECKS_KEY]: restoredDecksJson,
        // 除外対象キーが混ざっていても上書きされずサーバー発行トークンが採用されること
        [DEVICE_TOKEN_KEY]: '0'.repeat(64),
      },
      'new-uuid-1234567890',
      freshToken,
      storage
    );

    assert.equal(count, 3);
    assert.equal(
      storage.getItem('mini_card_battle_uuid'),
      'new-uuid-1234567890'
    );
    assert.equal(
      storage.getItem('mini_card_battle_player_name'),
      '移行後プレイヤー'
    );
    assert.equal(storage.getItem('mini_card_battle_old_only_key'), null);
    assert.equal(storage.getItem(DEVICE_TOKEN_KEY), freshToken);
    assert.equal(storage.getItem(DECKS_BACKUP_KEY), restoredDecksJson);
    assert.equal(storage.getItem('other_site_key'), 'must-remain');
  }
);

runTest(
  'applyRestoredSaveData の書き込み途中エラー時に旧データが完全ロールバックされること',
  () => {
    const origToken = '2'.repeat(64);
    const nextToken = '3'.repeat(64);
    const storage = createMockStorage(
      {
        mini_card_battle_uuid: 'orig-uuid-1111111111',
        mini_card_battle_player_name: '既存データ',
        mini_card_battle_inventory: '{"golem":2}',
        [DEVICE_TOKEN_KEY]: origToken,
      },
      { failOnKey: 'mini_card_battle_decks' }
    );

    assert.throws(() => {
      applyRestoredSaveData(
        {
          mini_card_battle_player_name: '新規データ',
          mini_card_battle_decks: '[{"id":"d1"}]',
        },
        'new-uuid-2222222222',
        nextToken,
        storage
      );
    }, /QuotaExceededError/);

    // 退避されていた旧データが完全に復元されていること
    assert.equal(
      storage.getItem('mini_card_battle_uuid'),
      'orig-uuid-1111111111'
    );
    assert.equal(storage.getItem('mini_card_battle_player_name'), '既存データ');
    assert.equal(storage.getItem('mini_card_battle_inventory'), '{"golem":2}');
    assert.equal(storage.getItem(DEVICE_TOKEN_KEY), origToken);
    assert.equal(storage.getItem('mini_card_battle_decks'), null);
  }
);

runTest(
  'applyRestoredSaveData が不正プレフィックスのキーや不正トークンを拒否すること',
  () => {
    const validToken = '4'.repeat(64);
    const storage = createMockStorage({
      mini_card_battle_player_name: '既存',
    });

    assert.throws(() => {
      applyRestoredSaveData(
        {
          evil_key: '123',
        },
        'new-uuid-2222222222',
        validToken,
        storage
      );
    }, /Invalid save entry key/);

    assert.throws(() => {
      applyRestoredSaveData(
        {
          mini_card_battle_player_name: '新規',
        },
        'new-uuid-2222222222',
        'short-invalid-token',
        storage
      );
    }, /Invalid restored device token/);

    assert.equal(storage.getItem('mini_card_battle_player_name'), '既存');
  }
);

runTest(
  'clearAllLocalGameData がゲームデータのみ全削除し外部キーを保持すること',
  () => {
    const storage = createMockStorage({
      mini_card_battle_uuid: 'uuid-1234567890',
      mini_card_battle_inventory: '{"golem":1}',
      [DEVICE_TOKEN_KEY]: 'tok',
      external_key: 'keep',
    });

    clearAllLocalGameData(storage);
    assert.equal(storage.getItem('mini_card_battle_uuid'), null);
    assert.equal(storage.getItem('mini_card_battle_inventory'), null);
    assert.equal(storage.getItem(DEVICE_TOKEN_KEY), null);
    assert.equal(storage.getItem('external_key'), 'keep');
  }
);

runTest(
  'PHP API・アクセス保護（.htaccess）構成と既存XML完全廃止の静的検証',
  () => {
    const requiredFiles = [
      'api/transfer_helpers.php',
      'api/heartbeat.php',
      'api/sync_save.php',
      'api/create_transfer_code.php',
      'api/preview_transfer_code.php',
      'api/claim_transfer_code.php',
      'api/saves/.htaccess',
      'api/transfers/.htaccess',
      'public/.htaccess',
      'public/api/.htaccess',
    ];

    for (const relPath of requiredFiles) {
      const absPath = path.join(ROOT_DIR, relPath);
      assert.equal(
        fs.existsSync(absPath),
        true,
        `Missing required file: ${relPath}`
      );
    }

    const rootHtaccess = fs.readFileSync(
      path.join(ROOT_DIR, 'public/.htaccess'),
      'utf8'
    );
    assert.match(rootHtaccess, /RewriteRule \^api\/\(saves\|transfers\)/);
    assert.match(rootHtaccess, /transfer_helpers\\\.php/);

    const apiHtaccess = fs.readFileSync(
      path.join(ROOT_DIR, 'public/api/.htaccess'),
      'utf8'
    );
    assert.match(apiHtaccess, /transfer_helpers\\\.php/);

    // PHP 7.4 互換性を壊す PHP 8 専用構文（引数型 mixed や str_starts_with）が混入していないことを確認
    const phpFiles = [
      'api/transfer_helpers.php',
      'api/heartbeat.php',
      'api/sync_save.php',
      'api/create_transfer_code.php',
      'api/preview_transfer_code.php',
      'api/claim_transfer_code.php',
    ];
    for (const relPath of phpFiles) {
      const src = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
      assert.equal(
        /\bstr_starts_with\s*\(/.test(src),
        false,
        `${relPath} must avoid PHP 8-only str_starts_with()`
      );
      assert.equal(
        /function\s+\w+\s*\([^)]*\bmixed\s+\$/.test(src),
        false,
        `${relPath} must avoid PHP 8-only mixed parameter type`
      );
    }

    // api/sync_save.php は公開領域（players/）を触らず saves/ のみ更新する責務分離が守られていること
    const syncSavePhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/sync_save.php'),
      'utf8'
    );
    assert.equal(syncSavePhp.includes('modifyPlayerDataWithLock'), false);
    assert.equal(syncSavePhp.includes('syncPlayerSaveSnapshot'), true);

    // レスポンスから deviceToken が漏洩しないこと（claim_transfer_code.php 以外では返却禁止）
    const nonClaimPhpFiles = [
      'api/heartbeat.php',
      'api/sync_save.php',
      'api/create_transfer_code.php',
    ];
    for (const relPath of nonClaimPhpFiles) {
      const src = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
      assert.equal(
        src.includes("$response['deviceToken']") ||
          /\$responsePayload\s*=\s*\[[^\]]*'deviceToken'/.test(src),
        false,
        `${relPath} must never return deviceToken in API response`
      );
    }

    // transfer_helpers.php が厳格トークン照合（evaluateDeviceTokenAuth）を用い、空トークン素通しを持たないこと
    const transferHelpersPhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/transfer_helpers.php'),
      'utf8'
    );
    assert.equal(
      transferHelpersPhp.includes('function evaluateDeviceTokenAuth'),
      true
    );
    assert.equal(
      transferHelpersPhp.includes('verifyDeviceTokenAgainstRecord'),
      false
    );

    // uiModals.js のデバッグスナップショット送信から DEVICE_TOKEN_KEY が除外されていること
    const uiModalsJs = fs.readFileSync(
      path.join(ROOT_DIR, 'src/services/uiModals.js'),
      'utf8'
    );
    assert.equal(uiModalsJs.includes('k !== DEVICE_TOKEN_KEY'), true);

    // 旧 XML 関数が uiMainCore.js / GlobalModals.jsx から完全に除去されていること
    const uiMainCore = fs.readFileSync(
      path.join(ROOT_DIR, 'src/services/uiMainCore.js'),
      'utf8'
    );
    assert.equal(uiMainCore.includes('backupDataToXML'), false);
    assert.equal(uiMainCore.includes('importDataFromXML'), false);

    const globalModals = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/GlobalModals.jsx'),
      'utf8'
    );
    assert.equal(globalModals.includes('backupDataToXML'), false);
    assert.equal(globalModals.includes('importDataFromXML'), false);
  }
);

console.log(`All ${passed} tests passed!`);
