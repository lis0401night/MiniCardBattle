<?php
/**
 * Mini Card Battle - Claim Transfer Code API
 *
 * ワンタイム引継ぎID・パスワードを検証し、以下のトランザクションを実行します：
 * 1. セーブスナップショットの世代番号（transferGeneration）を +1 し、新規 deviceToken を発行・保存
 * 2. これにより移行元（旧端末）のトークンを無効化（次回アクセス時に旧端末の初期化を誘導）
 * 3. ワンタイム引継ぎコードファイルを即時削除（再利用不可）
 * 4. 復元用の全 saveData・uuid・新規 deviceToken を移行先端末へ返却
 *
 * @method POST
 * @param string transferId 引継ぎID（ハイフン有無・大小文字不問）
 * @param string password 引継ぎパスワード
 * @return json 復元データ（uuid, deviceToken, transferGeneration, saveData, summary, updatedAt）
 */

header('Content-Type: application/json');
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/transfer_helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'errorCode' => 'INVALID_METHOD', 'error' => 'Invalid request method']);
    exit;
}

if (isTransferBotRequest()) {
    echo json_encode(['success' => false, 'errorCode' => 'FORBIDDEN', 'error' => 'Automated access detected']);
    exit;
}

$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!is_array($data) || !isset($data['transferId']) || !isset($data['password'])) {
    echo json_encode(['success' => false, 'errorCode' => 'MISSING_DATA', 'error' => 'Missing required data']);
    exit;
}

$transferId = normalizeTransferId($data['transferId']);
$password = normalizeTransferPassword($data['password']);

if ($transferId === '' || $password === '') {
    echo json_encode([
        'success' => false,
        'errorCode' => 'INVALID_CREDENTIALS',
        'error' => 'Invalid transfer ID or password',
    ]);
    exit;
}

$transfersDir = getTransfersDirectory();
$savesDir = getSavesDirectory();

// デッドロック防止のため、ロック順序は常に transferLock -> saveLock に固定
$transferLock = acquireTransferResourceLock($transfersDir, $transferId);
if (!$transferLock) {
    echo json_encode(['success' => false, 'errorCode' => 'LOCK_FAILED', 'error' => 'Server busy, please retry']);
    exit;
}

$responsePayload = null;
$shouldCleanupTransferLock = false;

try {
    $transferPath = "{$transfersDir}/{$transferId}.json";
    $transferLoaded = loadJsonFileForUpdate($transferPath);

    if ($transferLoaded['status'] !== 'loaded' || !is_array($transferLoaded['data'])) {
        $responsePayload = [
            'success' => false,
            'errorCode' => 'INVALID_CREDENTIALS',
            'error' => 'Transfer code not found or already used',
        ];
    } else {
        $transferRecord = $transferLoaded['data'];
        $now = time();
        $expiresAt = intval($transferRecord['expiresAt'] ?? 0);
        $failedAttempts = intval($transferRecord['failedAttempts'] ?? 0);
        $maxAttempts = max(1, intval($transferRecord['maxAttempts'] ?? TRANSFER_MAX_FAILED_ATTEMPTS));
        $passwordHash = is_string($transferRecord['passwordHash'] ?? null) ? $transferRecord['passwordHash'] : '';

        if ($expiresAt <= $now) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => 'EXPIRED',
                'error' => 'Transfer code has expired',
            ];
        } elseif ($failedAttempts >= $maxAttempts) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => 'ATTEMPTS_EXCEEDED',
                'error' => 'Transfer code has been revoked due to too many failed attempts',
            ];
        } elseif ($passwordHash === '' || !password_verify($password, $passwordHash)) {
            $failedAttempts++;
            if ($failedAttempts >= $maxAttempts) {
                @unlink($transferPath);
                $responsePayload = [
                    'success' => false,
                    'errorCode' => 'ATTEMPTS_EXCEEDED',
                    'error' => 'Transfer code has been revoked due to too many failed attempts',
                ];
            } else {
                $transferRecord['failedAttempts'] = $failedAttempts;
                atomicWriteJsonFile($transferPath, $transferRecord);
                $responsePayload = [
                    'success' => false,
                    'errorCode' => 'INVALID_CREDENTIALS',
                    'remainingAttempts' => $maxAttempts - $failedAttempts,
                    'error' => 'Invalid transfer ID or password',
                ];
            }
        } else {
            $uuid = sanitizeTransferUuid($transferRecord['uuid'] ?? '');
            if ($uuid === '') {
                @unlink($transferPath);
                $responsePayload = [
                    'success' => false,
                    'errorCode' => 'SAVE_NOT_FOUND',
                    'error' => 'Linked save data was not found',
                ];
            } else {
                $saveLock = acquireTransferResourceLock($savesDir, $uuid);
                if (!$saveLock) {
                    $responsePayload = [
                        'success' => false,
                        'errorCode' => 'LOCK_FAILED',
                        'error' => 'Server busy, please retry',
                    ];
                } else {
                    try {
                        $savePath = "{$savesDir}/{$uuid}.json";
                        $prevPath = "{$savesDir}/{$uuid}.prev.json";
                        $saveLoaded = loadJsonFileForUpdate($savePath);

                        if ($saveLoaded['status'] !== 'loaded' || !is_array($saveLoaded['data'])) {
                            $responsePayload = [
                                'success' => false,
                                'errorCode' => 'SAVE_NOT_FOUND',
                                'error' => 'Linked save data was not found',
                            ];
                        } else {
                            $saveRecord = $saveLoaded['data'];
                            $codeGen = intval($transferRecord['transferGeneration'] ?? 0);
                            $saveGen = intval($saveRecord['transferGeneration'] ?? 0);
                            $activeId = $saveRecord['activeTransferId'] ?? null;

                            if ($codeGen !== $saveGen || $activeId !== $transferId) {
                                @unlink($transferPath);
                                $responsePayload = [
                                    'success' => false,
                                    'errorCode' => 'INVALID_CREDENTIALS',
                                    'error' => 'Transfer code is no longer valid',
                                ];
                            } else {
                                $rawRestoreData = is_array($saveRecord['saveData'] ?? null) ? $saveRecord['saveData'] : [];
                                $sanitizedRestore = sanitizeSaveSnapshot($rawRestoreData);
                                if (!$sanitizedRestore['valid']) {
                                    $responsePayload = [
                                        'success' => false,
                                        'errorCode' => 'CORRUPTED_SAVE',
                                        'error' => 'Stored save data is invalid',
                                    ];
                                } else {
                                    $restoreSaveData = $sanitizedRestore['data'];
                                    $restoreSaveData['mini_card_battle_uuid'] = $uuid;

                                    $nextGeneration = max(1, $saveGen) + 1;
                                    $nextDeviceToken = generateDeviceToken();
                                    $summary = is_array($saveRecord['summary'] ?? null)
                                        ? $saveRecord['summary']
                                        : buildSaveSummary($restoreSaveData);

                                    $updatedSaveRecord = $saveRecord;
                                    $updatedSaveRecord['transferGeneration'] = $nextGeneration;
                                    $updatedSaveRecord['deviceToken'] = $nextDeviceToken;
                                    $updatedSaveRecord['activeTransferId'] = null;
                                    $updatedSaveRecord['lastTransferredAt'] = $now;
                                    $updatedSaveRecord['saveData'] = $restoreSaveData;
                                    $updatedSaveRecord['summary'] = $summary;

                                    if (file_exists($savePath)) {
                                        @copy($savePath, $prevPath);
                                    }

                                    if (!atomicWriteJsonFile($savePath, $updatedSaveRecord)) {
                                        $responsePayload = [
                                            'success' => false,
                                            'errorCode' => 'SAVE_UPDATE_FAILED',
                                            'error' => 'Failed to finalize transfer state',
                                        ];
                                    } else {
                                        // ワンタイム引継ぎコードを即座に削除して再利用を防止
                                        @unlink($transferPath);
                                        $shouldCleanupTransferLock = true;

                                        $responsePayload = [
                                            'success' => true,
                                            'uuid' => $uuid,
                                            'deviceToken' => $nextDeviceToken,
                                            'transferGeneration' => $nextGeneration,
                                            'saveData' => $restoreSaveData,
                                            'summary' => $summary,
                                            'updatedAt' => intval($saveRecord['updatedAt'] ?? $now),
                                        ];
                                    }
                                }
                            }
                        }
                    } finally {
                        releaseTransferResourceLock($saveLock);
                    }
                }
            }
        }
    }
} finally {
    releaseTransferResourceLock($transferLock);
}

if ($shouldCleanupTransferLock) {
    cleanupExpiredTransferFiles($transfersDir);
}

echo json_encode($responsePayload);
