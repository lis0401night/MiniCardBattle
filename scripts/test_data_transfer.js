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
const windowListeners = new Map();
const documentListeners = new Map();

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = createMockStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    location: { search: '', pathname: '/', reload: () => {} },
    addEventListener: (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      windowListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (type) => {
      for (const fn of windowListeners.get(type) || []) {
        fn();
      }
    },
  };
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => {
      if (!documentListeners.has(type)) documentListeners.set(type, new Set());
      documentListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      documentListeners.get(type)?.delete(fn);
    },
  };
}
Object.defineProperty(globalThis, 'navigator', {
  value: {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MiniCardBattleTest/1.0',
    webdriver: false,
  },
  configurable: true,
});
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
  claimTransferCode,
  clearAllLocalGameData,
  collectLocalSaveSnapshot,
  computeSnapshotSignature,
  formatTransferIdDisplay,
  generateClaimRequestId,
  getOrCreateDeviceToken,
  getStoredDeviceToken,
  handleDeviceTransferred,
  isValidTransferIdFormat,
  isValidTransferPasswordFormat,
  normalizeTransferIdInput,
  normalizeTransferPasswordInput,
  resetTransferHandlerGuardForTest,
  saveDeviceToken,
} = await import('../src/services/dataTransfer.js');

const {
  getSaveSyncSchedulerStateForTest,
  resetSaveSyncSchedulerForTest,
  scheduleSaveSync,
  sendHeartbeat,
  setupAutoSaveSyncListeners,
  syncSaveSnapshotToServer,
} = await import('../src/utils/apiUtils.js');

const { apiClient } = await import('../src/utils/fetch.js');
const {
  achievementData,
  incrementStat,
  isTrackableLeaderForStats,
  sanitizeLeaderUsageStats,
} = await import('../src/utils/constants/achievements.js');
const { cleanupObsoleteLegacyStorageKeys, getObsoleteLegacyStorageKeys } =
  await import('../src/services/deck.js');

const { DECKS_BACKUP_KEY, DECKS_KEY, DEVICE_TOKEN_KEY, LAST_HEARTBEAT_KEY } =
  await import('../src/utils/constants/config.js');

let passed = 0;

/**
 * テストケースを実行し、結果をログ出力します（同期・非同期の両方に対応）。
 *
 * @param {string} name - テストケース名
 * @param {() => void | Promise<void>} fn - 検証関数
 * @returns {Promise<void>}
 */
async function runTest(name, fn) {
  await fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== Data Transfer Unit & Configuration Tests ===');

await runTest('引継ぎID・パスワードの正規化と形式検証', () => {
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

await runTest(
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

await runTest('deviceToken の生成・保存・形式検証が正しく動作すること', () => {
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

await runTest(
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

await runTest(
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

await runTest(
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

await runTest(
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

await runTest(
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

    // PHP 7.4 互換性を壊す PHP 8 専用構文（引数型 mixed・str_starts_with・array_is_list）が混入していないことを確認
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
        /\barray_is_list\s*\(/.test(src),
        false,
        `${relPath} must avoid PHP 8.1-only array_is_list()`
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

    // transfer_helpers.php の重要セキュリティ・整合性不変条件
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
    // #12: .htaccess 保証が bool を返し、ディレクトリ取得失敗を検知できること
    assert.equal(
      transferHelpersPhp.includes(
        'function ensureDeniedHtaccess(string $dir): bool'
      ),
      true
    );
    // #7 & #11: 固定数バケットロックを採用し、.lock ファイルを絶対に unlink しないこと
    assert.equal(
      transferHelpersPhp.includes('function acquireTransferBucketLock('),
      true
    );
    assert.equal(
      transferHelpersPhp.includes("preg_replace('/\\.json$/', '.lock'"),
      false
    );
    // #8: atomicWriteJsonFile に既存ファイル切り詰め（ftruncate）フォールバックが存在しないこと
    assert.equal(transferHelpersPhp.includes('ftruncate('), false);
    // #9 & #16: 既知セーブキー内容検証および強制 UUID 込みの上限チェックを持つこと
    assert.equal(
      transferHelpersPhp.includes('function validateKnownSaveEntries('),
      true
    );
    assert.equal(
      transferHelpersPhp.includes(
        'function sanitizeSaveSnapshot($rawSaveData, ?string $enforcedUuid = null)'
      ),
      true
    );
    // #5 & #6: パスワード失敗時の試行回数永続化および永続失効（revoked）共通関数を持つこと
    assert.equal(
      transferHelpersPhp.includes('function recordTransferPasswordFailure('),
      true
    );
    assert.equal(transferHelpersPhp.includes("['revoked'] = true"), true);
    // #14: 排他新規作成（fopen 'xb'）による原子的 ID 予約関数を持つこと
    assert.equal(
      transferHelpersPhp.includes('function createExclusiveTransferCodeFile('),
      true
    );
    assert.equal(
      transferHelpersPhp.includes("fopen($transferPath, 'xb')"),
      true
    );
    // #17: GC が .gc_state.json で走査位置カーソルを引き継ぐこと
    assert.equal(transferHelpersPhp.includes('.gc_state.json'), true);

    // #2, #4, #15: heartbeat.php が icon 文字列検証・authVerified 必須・同一 saveLock 内コールバック更新を行うこと
    const heartbeatPhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/heartbeat.php'),
      'utf8'
    );
    assert.equal(
      heartbeatPhp.includes("isset($data['icon']) && is_string($data['icon'])"),
      true
    );
    assert.equal(
      heartbeatPhp.includes("empty($snapshotResult['authVerified'])"),
      true
    );

    // #1, #5, #6, #7: preview / claim が固定バケットロック・共通失敗記録・claimRequestId 冪等再取得を使うこと
    const previewPhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/preview_transfer_code.php'),
      'utf8'
    );
    assert.equal(previewPhp.includes('acquireTransferBucketLock('), true);
    assert.equal(previewPhp.includes('recordTransferPasswordFailure('), true);

    const claimPhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/claim_transfer_code.php'),
      'utf8'
    );
    assert.equal(claimPhp.includes('acquireTransferBucketLock('), true);
    assert.equal(claimPhp.includes('recordTransferPasswordFailure('), true);
    assert.equal(claimPhp.includes('sanitizeClaimRequestId('), true);
    assert.equal(claimPhp.includes("'lastClaimed'"), true);

    // #14 & #11: create_transfer_code.php が原子的予約と UUID 付き旧コード削除を使うこと
    const createPhp = fs.readFileSync(
      path.join(ROOT_DIR, 'api/create_transfer_code.php'),
      'utf8'
    );
    assert.equal(createPhp.includes('createExclusiveTransferCodeFile('), true);
    assert.equal(
      createPhp.includes(
        'deleteTransferCodeFile($previousTransferId, $transfersDir, $uuid)'
      ),
      true
    );

    // #18 & #1: DataTransferModal.jsx が起動元フォーカス復帰・Tab フォーカストラップ・claimRequestId 連携を持つこと
    const modalJsx = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/common/DataTransferModal.jsx'),
      'utf8'
    );
    assert.equal(modalJsx.includes('openerRef'), true);
    assert.equal(modalJsx.includes("e.key === 'Tab'"), true);
    assert.equal(modalJsx.includes('claimRequestIdRef'), true);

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

await runTest(
  'generateClaimRequestId が 64桁の小文字16進数を生成すること',
  () => {
    const reqId1 = generateClaimRequestId();
    const reqId2 = generateClaimRequestId();
    assert.match(reqId1, /^[a-f0-9]{64}$/);
    assert.match(reqId2, /^[a-f0-9]{64}$/);
    assert.notEqual(reqId1, reqId2);
  }
);

await runTest(
  '自動同期スケジューラが未完了件数カウント・送信中予約保持・失敗リトライ・オンライン復帰再送を正しく制御すること',
  async () => {
    const origPost = apiClient.post;
    resetSaveSyncSchedulerForTest();
    resetTransferHandlerGuardForTest();

    globalThis.localStorage.clear();
    globalThis.localStorage.setItem(
      'mini_card_battle_uuid',
      'test-uuid-1234567890'
    );
    globalThis.localStorage.setItem(
      'mini_card_battle_player_name',
      '同期テスター'
    );
    globalThis.localStorage.setItem(
      'mini_card_battle_inventory',
      '{"golem":2}'
    );

    const pendingResolvers = [];
    apiClient.post = () =>
      new Promise((resolve) => {
        pendingResolvers.push(resolve);
      });

    try {
      // 1. 通常同期 A 開始中に keepalive B を並行開始（#19）
      const promiseA = syncSaveSnapshotToServer({ force: true });
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 1);

      const promiseB = syncSaveSnapshotToServer({
        force: true,
        keepalive: true,
      });
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 2);

      // A が先に完了しても B が未完了のため count=1 が維持される
      pendingResolvers.shift()({ success: true, saveSynced: true });
      await promiseA;
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 1);

      // B の送信中にローカル変更して通常同期 C を呼ぶと、拒否しつつ保留フラグが立つ（#13, #19）
      globalThis.localStorage.setItem(
        'mini_card_battle_inventory',
        '{"golem":3}'
      );
      const resC = await syncSaveSnapshotToServer({ force: false });
      assert.equal(resC, false);
      assert.equal(getSaveSyncSchedulerStateForTest().hasPendingSaveSync, true);

      // B が完了すると count=0 になり、保留していた C が自動でデバウンス予約される
      pendingResolvers.shift()({ success: true, saveSynced: true });
      await promiseB;
      const afterBState = getSaveSyncSchedulerStateForTest();
      assert.equal(afterBState.inFlightSaveSyncCount, 0);
      assert.equal(afterBState.hasPendingSaveSync, false);
      assert.equal(afterBState.hasDebounceTimer, true);

      // 2. 一時的な通信障害後にバックオフ再試行が予約され、online 復帰で再予約されること（#20）
      resetSaveSyncSchedulerForTest();
      apiClient.post = async () => {
        throw new Error('Simulated offline');
      };
      const cleanup = setupAutoSaveSyncListeners();
      try {
        const failedRes = await syncSaveSnapshotToServer({ force: true });
        assert.equal(failedRes, false);
        const failState = getSaveSyncSchedulerStateForTest();
        assert.equal(failState.hasFailedSaveSync, true);
        assert.equal(failState.hasRetryTimer, true);
        assert.equal(failState.saveSyncRetryCount, 1);

        // online イベント発火で即座にデバウンス再予約へ切り替わること
        globalThis.window.dispatchEvent('online');
        const onlineState = getSaveSyncSchedulerStateForTest();
        assert.equal(onlineState.hasDebounceTimer, true);
        assert.equal(onlineState.saveSyncRetryCount, 0);
      } finally {
        cleanup();
      }

      // 3. transferred: true の応答ではリトライ予約を行わないこと（#20）
      resetSaveSyncSchedulerForTest();
      resetTransferHandlerGuardForTest();
      globalThis.localStorage.setItem(
        'mini_card_battle_uuid',
        'test-uuid-9876543210'
      );
      apiClient.post = async () => ({
        success: false,
        transferred: true,
        errorCode: 'TRANSFERRED',
      });
      const transferredRes = await syncSaveSnapshotToServer({ force: true });
      assert.equal(transferredRes, false);
      const transferredState = getSaveSyncSchedulerStateForTest();
      assert.equal(transferredState.hasFailedSaveSync, false);
      assert.equal(transferredState.hasRetryTimer, false);
      assert.equal(transferredState.saveSyncRetryCount, 0);

      // 4. 通常タイマー発火時に最短送信間隔（5秒）未満なら送信せず残り時間だけ再予約すること（#21）
      resetSaveSyncSchedulerForTest();
      let postCalls = 0;
      const origDateNow = Date.now;
      const origSetTimeout = globalThis.setTimeout;
      const origClearTimeout = globalThis.clearTimeout;
      let fakeNow = 10000;
      const scheduledTimers = [];
      let nextTimerId = 1;

      Date.now = () => fakeNow;
      globalThis.setTimeout = (fn, delay) => {
        const id = nextTimerId++;
        scheduledTimers.push({ id, fn, delay, cancelled: false });
        return id;
      };
      globalThis.clearTimeout = (id) => {
        const t = scheduledTimers.find((item) => item.id === id);
        if (t) t.cancelled = true;
      };

      try {
        globalThis.localStorage.setItem(
          'mini_card_battle_uuid',
          'test-uuid-5555555555'
        );
        apiClient.post = async () => {
          postCalls++;
          return { success: true, saveSynced: true };
        };

        // 時刻 10000ms で通常同期を予約（デバウンス 3000ms -> 13000ms 発火予定）
        scheduleSaveSync({ immediate: false, keepalive: false });
        const firstTimer = scheduledTimers[scheduledTimers.length - 1];
        assert.equal(firstTimer.delay, 3000);

        // 時刻 11000ms に別送信（ハートビート相当）が発生し lastSaveSyncTimestamp=11000 になる
        fakeNow = 11000;
        await syncSaveSnapshotToServer({ force: true });
        assert.equal(postCalls, 1);

        // ローカルデータを変更して、時刻 13000ms に最初のタイマーが発火（前回送信から2000msしか経過していない）
        globalThis.localStorage.setItem(
          'mini_card_battle_inventory',
          '{"golem":4}'
        );
        fakeNow = 13000;
        firstTimer.fn();
        // 5秒未満のため送信されず、残り 3000ms の再予約タイマーが登録されること
        assert.equal(postCalls, 1);
        const rescheduledTimer = scheduledTimers[scheduledTimers.length - 1];
        assert.notEqual(rescheduledTimer.id, firstTimer.id);
        assert.equal(rescheduledTimer.delay, 3000);

        // 時刻 16000ms（前回送信から5000ms経過）に発火すると送信されること
        fakeNow = 16000;
        rescheduledTimer.fn();
        assert.equal(postCalls, 2);
      } finally {
        Date.now = origDateNow;
        globalThis.setTimeout = origSetTimeout;
        globalThis.clearTimeout = origClearTimeout;
      }
    } finally {
      resetSaveSyncSchedulerForTest();
      resetTransferHandlerGuardForTest();
      apiClient.post = origPost;
    }
  }
);

await runTest(
  'leaderUsage の dungeon_* 使い捨てモブID掃除と新規記録抑止が正しく動作すること',
  () => {
    assert.equal(isTrackableLeaderForStats('android'), true);
    assert.equal(isTrackableLeaderForStats('daughter'), true);
    assert.equal(isTrackableLeaderForStats('satan'), false);
    assert.equal(isTrackableLeaderForStats('void'), false);
    assert.equal(
      isTrackableLeaderForStats(
        'dungeon_necromancer_1774139260985_0.8978878006527529'
      ),
      false
    );

    const cleaned = sanitizeLeaderUsageStats({
      android: 418,
      dragon: 493,
      'dungeon_necromancer_1774139260985_0.8978878006527529': 2,
      'dungeon_archdaemon_1795247658968_0.9406423394672143': 1,
      satan: 5,
    });
    assert.deepEqual(cleaned, { android: 418, dragon: 493 });

    // incrementStat('leaderUsage', ...) でも dungeon_* が追加されないこと
    const prevUsage = { ...achievementData.stats.leaderUsage };
    try {
      achievementData.stats.leaderUsage = { android: 10 };
      incrementStat('leaderUsage', 'dungeon_golem_1774154742110_0.123', 1);
      incrementStat('leaderUsage', 'android', 1);
      assert.deepEqual(achievementData.stats.leaderUsage, { android: 11 });
    } finally {
      achievementData.stats.leaderUsage = prevUsage;
    }
  }
);

await runTest(
  '完全廃止された旧ストレージキーのみ削除され、現役互換キーは保護されること',
  () => {
    const obsoleteList = getObsoleteLegacyStorageKeys();
    assert.equal(obsoleteList.includes('mini_card_battle_deck_android'), true);
    assert.equal(obsoleteList.includes('mini_card_battle_deck_witch'), true);
    assert.equal(
      obsoleteList.includes('mini_card_battle_playmat_android'),
      true
    );
    assert.equal(obsoleteList.includes('mini_card_battle_skins'), true);
    // 現役キーが誤って削除リストに含まれていないこと
    assert.equal(obsoleteList.includes('mini_card_battle_deck_defense'), false);
    assert.equal(
      obsoleteList.includes('mini_card_battle_playmat_defense'),
      false
    );
    assert.equal(
      obsoleteList.includes('mini_card_battle_deck_edit_grid_density'),
      false
    );
    assert.equal(obsoleteList.includes('mini_card_battle_player_skins'), false);
    assert.equal(obsoleteList.includes('mini_card_battle_version'), false);

    const storage = createMockStorage({
      mini_card_battle_deck_android: '[{"id":"golem","flavor":"old"}]',
      mini_card_battle_deck_witch: '[{"id":"gargoyle","flavor":"old"}]',
      mini_card_battle_playmat_android: 'pm_android_high',
      mini_card_battle_skins: '{"android":"summer"}',
      // 保護すべき現役・互換キー
      mini_card_battle_decks: '[{"id":"d1","cards":["golem"]}]',
      mini_card_battle_deck_defense: '["golem"]',
      mini_card_battle_playmat_defense: 'android',
      mini_card_battle_deck_edit_grid_density: '1',
      mini_card_battle_player_skins: '{"android":"summer"}',
      mini_card_battle_unlocked_skins: '["android_summer"]',
      mini_card_battle_version: '0.7.2',
    });

    const removed = cleanupObsoleteLegacyStorageKeys(storage);
    assert.deepEqual(removed.sort(), [
      'mini_card_battle_deck_android',
      'mini_card_battle_deck_witch',
      'mini_card_battle_playmat_android',
      'mini_card_battle_skins',
    ]);
    assert.equal(storage.getItem('mini_card_battle_deck_android'), null);
    assert.equal(storage.getItem('mini_card_battle_deck_witch'), null);
    assert.equal(storage.getItem('mini_card_battle_playmat_android'), null);
    assert.equal(storage.getItem('mini_card_battle_skins'), null);
    // 現役・互換キーがすべて無傷で残っていること
    assert.equal(
      storage.getItem('mini_card_battle_decks'),
      '[{"id":"d1","cards":["golem"]}]'
    );
    assert.equal(storage.getItem('mini_card_battle_deck_defense'), '["golem"]');
    assert.equal(
      storage.getItem('mini_card_battle_playmat_defense'),
      'android'
    );
    assert.equal(
      storage.getItem('mini_card_battle_deck_edit_grid_density'),
      '1'
    );
    assert.equal(
      storage.getItem('mini_card_battle_player_skins'),
      '{"android":"summer"}'
    );
    assert.equal(
      storage.getItem('mini_card_battle_unlocked_skins'),
      '["android_summer"]'
    );
    assert.equal(storage.getItem('mini_card_battle_version'), '0.7.2');
  }
);

await runTest(
  'handleDeviceTransferred が旧世代応答で別タブ復元済みの新セーブを誤削除しないこと（#6）',
  () => {
    resetTransferHandlerGuardForTest();
    const oldUuid = 'old-uuid-1111111111';
    const oldToken = 'a'.repeat(64);
    const newUuid = 'new-uuid-2222222222';
    const newToken = 'b'.repeat(64);
    const storage = createMockStorage({
      mini_card_battle_uuid: newUuid,
      mini_card_battle_player_name: '復元済み新データ',
      mini_card_battle_inventory: '{"golem":5}',
      [DEVICE_TOKEN_KEY]: newToken,
    });

    // 旧世代の資格情報で呼ばれた場合は削除せずスキップすること
    const skipped = handleDeviceTransferred({
      uuid: oldUuid,
      deviceToken: oldToken,
      storage,
    });
    assert.equal(skipped, false);
    assert.equal(storage.getItem('mini_card_battle_uuid'), newUuid);
    assert.equal(
      storage.getItem('mini_card_battle_player_name'),
      '復元済み新データ'
    );
    assert.equal(storage.getItem(DEVICE_TOKEN_KEY), newToken);

    // 新世代自身の資格情報と一致した場合のみ初期化が実行されること
    const executed = handleDeviceTransferred({
      uuid: newUuid,
      deviceToken: newToken,
      storage,
    });
    assert.equal(executed, true);
    assert.equal(storage.getItem('mini_card_battle_uuid'), null);
    assert.equal(storage.getItem('mini_card_battle_player_name'), null);
    resetTransferHandlerGuardForTest();
  }
);

await runTest(
  '古いハートビートの遅延成功で新しい失敗再試行を消さず、未完了送信中は旧署名一致で省略しないこと（#7, #8, #16）',
  async () => {
    const origPost = apiClient.post;
    resetSaveSyncSchedulerForTest();
    resetTransferHandlerGuardForTest();

    globalThis.localStorage.clear();
    globalThis.localStorage.setItem(
      'mini_card_battle_uuid',
      'test-uuid-7777777777'
    );
    globalThis.localStorage.setItem(
      'mini_card_battle_player_name',
      '競合テスター'
    );
    globalThis.localStorage.setItem(
      'mini_card_battle_inventory',
      '{"golem":1}'
    );

    try {
      // 1. #7: ハートビート A 送信中に新しい keepalive 同期 B が一時失敗し、その後 A が成功しても B の失敗状態が残ること
      const resolvers = [];
      apiClient.post = () =>
        new Promise((resolve, reject) => {
          resolvers.push({ resolve, reject });
        });

      const hbA = sendHeartbeat({ forceSaveSnapshot: true });
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 1);

      globalThis.localStorage.setItem(
        'mini_card_battle_inventory',
        '{"golem":2}'
      );
      const syncB = syncSaveSnapshotToServer({ force: true, keepalive: true });
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 2);

      // 新しい B が先に通信失敗する
      resolvers[1].reject(new Error('Temporary network error for B'));
      assert.equal(await syncB, false);
      assert.equal(getSaveSyncSchedulerStateForTest().hasFailedSaveSync, true);

      // その後、古い A の成功応答が遅延到着しても B の失敗フラグが消されないこと
      resolvers[0].resolve({ success: true, saveSynced: true });
      assert.equal(await hbA, true);
      assert.equal(getSaveSyncSchedulerStateForTest().hasFailedSaveSync, true);

      // 2. #8: A 同期済み -> B をハートビート送信中にローカルを A へ戻すと、旧署名一致で省略されず保留→再同期予約されること
      resetSaveSyncSchedulerForTest();
      globalThis.localStorage.setItem(
        'mini_card_battle_inventory',
        '{"golem":10}'
      );
      apiClient.post = async () => ({ success: true, saveSynced: true });
      assert.equal(await syncSaveSnapshotToServer({ force: true }), true);

      const hbResolvers = [];
      apiClient.post = () =>
        new Promise((resolve) => {
          hbResolvers.push(resolve);
        });
      // ローカルを B へ変更してハートビート送信開始
      globalThis.localStorage.setItem(
        'mini_card_battle_inventory',
        '{"golem":20}'
      );
      const hbB = sendHeartbeat({ forceSaveSnapshot: false });
      assert.equal(getSaveSyncSchedulerStateForTest().inFlightSaveSyncCount, 1);

      // 応答前にローカルを A へ戻して通常同期を呼ぶと、省略せず保留されること
      globalThis.localStorage.setItem(
        'mini_card_battle_inventory',
        '{"golem":10}'
      );
      const syncBackToA = await syncSaveSnapshotToServer({ force: false });
      assert.equal(syncBackToA, false);
      assert.equal(getSaveSyncSchedulerStateForTest().hasPendingSaveSync, true);

      // ハートビート B が完了すると保留分の再同期デバウンスタイマーが自動予約されること
      hbResolvers.shift()({ success: true, saveSynced: true });
      assert.equal(await hbB, true);
      assert.equal(getSaveSyncSchedulerStateForTest().hasDebounceTimer, true);

      // 3. #16: setupAutoSaveSyncListeners() 解除後に旧同期が一時失敗しても再試行タイマーを予約しないこと
      resetSaveSyncSchedulerForTest();
      const pendingFail = [];
      apiClient.post = () =>
        new Promise((_, reject) => {
          pendingFail.push(reject);
        });
      const cleanup = setupAutoSaveSyncListeners();
      const inFlight = syncSaveSnapshotToServer({ force: true });
      cleanup();
      pendingFail.shift()(new Error('Failed after unmount'));
      assert.equal(await inFlight, false);
      const afterCleanup = getSaveSyncSchedulerStateForTest();
      assert.equal(afterCleanup.hasRetryTimer, false);
      assert.equal(afterCleanup.hasDebounceTimer, false);
    } finally {
      resetSaveSyncSchedulerForTest();
      resetTransferHandlerGuardForTest();
      apiClient.post = origPost;
    }
  }
);

await runTest(
  'claimTransferCode の完了通知で例外が発生しても Promise が正常終了すること（#15）',
  async () => {
    const origPost = apiClient.post;
    const origSetTimeout = globalThis.setTimeout;
    const origWarn = console.warn;
    globalThis.localStorage.clear();
    globalThis.localStorage.setItem(
      'mini_card_battle_uuid',
      'orig-uuid-3333333333'
    );
    apiClient.post = async () => ({
      success: true,
      uuid: 'restored-uuid-4444444444',
      deviceToken: 'c'.repeat(64),
      saveData: {
        mini_card_battle_player_name: '復元テスト',
        mini_card_battle_inventory: '{"golem":3}',
      },
    });
    // テストを高速化するため setTimeout を即時キュー実行に差し替え
    globalThis.setTimeout = (fn) => {
      queueMicrotask(fn);
      return 1;
    };
    console.warn = () => {};
    try {
      const res = await claimTransferCode('A7K9M2XP', 'K7M2P9', (phase) => {
        if (phase === 'done') {
          throw new Error('Simulated UI callback failure');
        }
      });
      assert.equal(res.success, true);
      assert.equal(
        globalThis.localStorage.getItem('mini_card_battle_uuid'),
        'restored-uuid-4444444444'
      );
    } finally {
      apiClient.post = origPost;
      globalThis.setTimeout = origSetTimeout;
      console.warn = origWarn;
    }
  }
);

await runTest(
  'sanitizeLeaderUsageStats がプリミティブ変換不可な不正オブジェクトでも例外を投げないこと（#17）',
  () => {
    const hostileObj = Object.create(null);
    hostileObj.valueOf = null;
    hostileObj.toString = null;
    const cleaned = sanitizeLeaderUsageStats({
      android: hostileObj,
      dragon: '15',
      knight: 7,
      elf: true,
      witch: null,
    });
    assert.deepEqual(cleaned, { dragon: 15, knight: 7 });
  }
);

console.log(`All ${passed} tests passed!`);
