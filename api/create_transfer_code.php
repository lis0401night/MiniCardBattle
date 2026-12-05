<?php
/**
 * Mini Card Battle - Create Transfer Code API
 *
 * 最新のセーブスナップショットを api/saves/{uuid}.json へ確定保存した上で、
 * ワンタイム引継ぎコード（8桁ID＋6桁自動生成パスワード・有効期限7日間）を発行します。
 * 同一アカウントで再発行した場合は、既存の未消費コードを自動で失効させます。
 *
 * @method POST
 * @param string uuid プレイヤーのUUID
 * @param string|null device_token 端末世代トークン
 * @param array save_data LocalStorage の mini_card_battle_* 全エントリ
 * @return json 発行結果（transferId, password, expiresAt, deviceToken, summary 等）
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

if (!is_array($data) || !isset($data['uuid']) || !isset($data['save_data'])) {
    echo json_encode(['success' => false, 'errorCode' => 'MISSING_DATA', 'error' => 'Missing required data']);
    exit;
}

$uuid = sanitizeTransferUuid($data['uuid']);
if ($uuid === '') {
    echo json_encode(['success' => false, 'errorCode' => 'INVALID_UUID', 'error' => 'Invalid UUID format']);
    exit;
}

$clientToken = sanitizeDeviceToken($data['device_token'] ?? null);
if ($clientToken === '') {
    echo json_encode([
        'success' => false,
        'errorCode' => 'AUTH_FAILED',
        'error' => 'Missing or invalid device token',
    ]);
    exit;
}
$fallbackName = isset($data['name']) ? sanitizePlayerDisplayName($data['name']) : 'プレイヤー';

$sanitized = sanitizeSaveSnapshot($data['save_data']);
if (!$sanitized['valid']) {
    echo json_encode([
        'success' => false,
        'errorCode' => 'INVALID_SAVE_DATA',
        'error' => $sanitized['error'] ?? 'Invalid save data',
    ]);
    exit;
}
$cleanSaveData = $sanitized['data'];
$cleanSaveData['mini_card_battle_uuid'] = $uuid;

$savesDir = getSavesDirectory();
$transfersDir = getTransfersDirectory();
$saveLock = acquireTransferResourceLock($savesDir, $uuid);
if (!$saveLock) {
    echo json_encode(['success' => false, 'errorCode' => 'LOCK_FAILED', 'error' => 'Server busy, please retry']);
    exit;
}

$previousTransferId = null;
$responsePayload = null;

try {
    $savePath = "{$savesDir}/{$uuid}.json";
    $prevPath = "{$savesDir}/{$uuid}.prev.json";
    $loaded = loadJsonFileForUpdate($savePath);

    // 既存セーブファイル破損時は上書き禁止
    if ($loaded['status'] === 'corrupted') {
        $responsePayload = [
            'success' => false,
            'errorCode' => 'CORRUPTED_SAVE',
            'error' => 'Existing save data is corrupted',
        ];
    } else {
        $existing = $loaded['data'];
        $authStatus = $existing !== null
            ? evaluateDeviceTokenAuth($existing, $clientToken)
            : 'ok';

        // 既存レコードがある場合は必ず世代トークン完全一致を検証（移行済み旧端末や公開UUIDなりすましを阻止）
        if ($authStatus === 'transferred') {
            $responsePayload = [
                'success' => false,
                'transferred' => true,
                'errorCode' => 'TRANSFERRED',
                'error' => 'Account has been transferred to another device',
            ];
        } elseif ($authStatus !== 'ok') {
            $responsePayload = [
                'success' => false,
                'errorCode' => 'AUTH_FAILED',
                'error' => 'Invalid device token',
            ];
        } elseif (
            $existing !== null
            && is_array($existing['saveData'] ?? null)
            && hasSubstantialSaveContent($existing['saveData'])
            && !hasSubstantialSaveContent($cleanSaveData)
        ) {
            $responsePayload = [
                'success' => false,
                'errorCode' => 'EMPTY_SAVE_DATA',
                'error' => 'Save data appears empty compared to existing record',
            ];
        } else {
            $now = time();
            $expiresAt = $now + TRANSFER_CODE_TTL_SECONDS;
            $deviceToken = $existing !== null
                ? sanitizeDeviceToken($existing['deviceToken'] ?? '')
                : $clientToken;
            $generation = $existing !== null ? max(1, intval($existing['transferGeneration'] ?? 1)) : 1;
            $previousTransferId = ($existing !== null && is_string($existing['activeTransferId'] ?? null))
                ? $existing['activeTransferId']
                : null;

            // 既存の未使用コードと衝突しない新規8桁引継ぎIDを生成
            $transferId = '';
            for ($attempt = 0; $attempt < 10; $attempt++) {
                $candidate = generateRandomTransferString(TRANSFER_ID_LENGTH);
                if (!file_exists("{$transfersDir}/{$candidate}.json")) {
                    $transferId = $candidate;
                    break;
                }
            }

            if ($transferId === '') {
                $responsePayload = [
                    'success' => false,
                    'errorCode' => 'CODE_GENERATION_FAILED',
                    'error' => 'Failed to allocate unique transfer ID',
                ];
            } else {
                $plainPassword = generateRandomTransferString(TRANSFER_PASSWORD_LENGTH);
                $passwordHash = password_hash($plainPassword, PASSWORD_DEFAULT);
                $summary = buildSaveSummary($cleanSaveData, $fallbackName);

                $transferRecord = [
                    'transferId' => $transferId,
                    'uuid' => $uuid,
                    'transferGeneration' => $generation,
                    'passwordHash' => $passwordHash,
                    'createdAt' => $now,
                    'expiresAt' => $expiresAt,
                    'failedAttempts' => 0,
                    'maxAttempts' => TRANSFER_MAX_FAILED_ATTEMPTS,
                ];

                $transferPath = "{$transfersDir}/{$transferId}.json";
                if (!atomicWriteJsonFile($transferPath, $transferRecord)) {
                    $responsePayload = [
                        'success' => false,
                        'errorCode' => 'TRANSFER_WRITE_FAILED',
                        'error' => 'Failed to store transfer code',
                    ];
                } else {
                    $nextSaveRecord = [
                        'schemaVersion' => TRANSFER_SCHEMA_VERSION,
                        'uuid' => $uuid,
                        'deviceToken' => $deviceToken,
                        'transferGeneration' => $generation,
                        'activeTransferId' => $transferId,
                        'updatedAt' => $now,
                        'summary' => $summary,
                        'saveData' => $cleanSaveData,
                    ];

                    if ($existing !== null && file_exists($savePath)) {
                        @copy($savePath, $prevPath);
                    }

                    if (!atomicWriteJsonFile($savePath, $nextSaveRecord)) {
                        // セーブ側保存失敗時は作成したコードファイルをクリーンアップ
                        @unlink($transferPath);
                        $responsePayload = [
                            'success' => false,
                            'errorCode' => 'SAVE_WRITE_FAILED',
                            'error' => 'Failed to store save snapshot',
                        ];
                    } else {
                        $responsePayload = [
                            'success' => true,
                            'transferId' => formatTransferIdForDisplay($transferId),
                            'rawTransferId' => $transferId,
                            'password' => $plainPassword,
                            'expiresAt' => $expiresAt,
                            'transferGeneration' => $generation,
                            'summary' => $summary,
                        ];
                    }
                }
            }
        }
    }
} finally {
    releaseTransferResourceLock($saveLock);
}

// デッドロック防止のため、旧コードの物理削除と期限切れGCは saveLock 解放後に実行
if (!empty($responsePayload['success'])) {
    if ($previousTransferId !== null && $previousTransferId !== '' && $previousTransferId !== ($responsePayload['rawTransferId'] ?? '')) {
        deleteTransferCodeFile($previousTransferId, $transfersDir);
    }
    cleanupExpiredTransferFiles($transfersDir);
}

echo json_encode($responsePayload);
