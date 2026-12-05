<?php
/**
 * Mini Card Battle - Claim Transfer Code API
 *
 * ワンタイム引継ぎID・パスワードを検証し、以下のトランザクションを実行します：
 * 1. セーブスナップショットの世代番号（transferGeneration）を +1 し、新規 deviceToken を発行・保存
 * 2. これにより移行元（旧端末）のトークンを無効化（次回アクセス時に旧端末の初期化を誘導）
 * 3. claimRequestId 付き要求では応答ロスト時の同一移行先からの再試行に限り短期間（10分）のみ
 *    世代を再加算せず確定済み結果を再返却できるよう確定済みマーカーを短期保持し、他端末からの再利用を拒否
 * 4. 復元用の全 saveData・uuid・新規 deviceToken を移行先端末へ返却
 *
 * @method POST
 * @param string transferId 引継ぎID（ハイフン有無・大小文字不問）
 * @param string password 引継ぎパスワード
 * @param string|null claimRequestId 移行先が生成する再試行識別子（32〜128桁の16進数文字列）
 * @return json 復元データ（uuid, deviceToken, transferGeneration, saveData, summary, updatedAt）
 */

header('Content-Type: application/json');
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/transfer_helpers.php';

/**
 * セーブファイル読み込み失敗時の状態（不存在・破損・読込障害）に応じたエラー応答を生成します。
 *
 * @param array{status: string, data: array|null} $saveLoaded loadJsonFileForUpdate() の戻り値
 * @return array{success: bool, errorCode: string, error: string} エラー応答配列
 */
function buildSaveLoadFailurePayload(array $saveLoaded): array {
    $status = $saveLoaded['status'] ?? '';
    if ($status === 'new') {
        return [
            'success' => false,
            'errorCode' => 'SAVE_NOT_FOUND',
            'error' => 'Linked save data was not found',
        ];
    }
    if ($status === 'corrupted') {
        return [
            'success' => false,
            'errorCode' => 'CORRUPTED_SAVE',
            'error' => 'Stored save data is corrupted',
        ];
    }
    return [
        'success' => false,
        'errorCode' => 'SAVE_LOAD_FAILED',
        'error' => 'Failed to load linked save data',
    ];
}

/**
 * セーブレコード側の lastClaimed を根拠に、同一移行先からの冪等再取得可否を検証し応答を生成します。
 * 資格情報・世代・再取得期限のいずれかが一致しない場合は null を返します。
 *
 * @param array $saveRecord 読み込み済みのセーブレコード
 * @param string $uuid 正規化済み UUID
 * @param string $transferId 正規化済み引継ぎID
 * @param string $claimRequestId 正規化済み再試行識別子
 * @param int $expectedGeneration この引継ぎ確定で期待される世代番号
 * @param int $nowAfterLock セーブロック取得後に再取得した現在UNIX時刻
 * @return array|null 再取得許可時の応答配列（正常または CORRUPTED_SAVE）、不一致時は null
 */
function buildIdempotentClaimResponse(
    array $saveRecord,
    string $uuid,
    string $transferId,
    string $claimRequestId,
    int $expectedGeneration,
    int $nowAfterLock
): ?array {
    if ($claimRequestId === '' || $expectedGeneration <= 0) {
        return null;
    }

    $lastClaimed = is_array($saveRecord['lastClaimed'] ?? null) ? $saveRecord['lastClaimed'] : null;
    $saveClaimReqId = sanitizeClaimRequestId($lastClaimed['requestId'] ?? '');
    $saveClaimExpiresAt = intval($lastClaimed['expiresAt'] ?? 0);
    $saveGen = intval($saveRecord['transferGeneration'] ?? 0);
    $storedDeviceToken = sanitizeDeviceToken($saveRecord['deviceToken'] ?? '');

    if (
        $lastClaimed === null
        || $saveClaimReqId === ''
        || !hash_equals($saveClaimReqId, $claimRequestId)
        || ($lastClaimed['transferId'] ?? '') !== $transferId
        || $saveClaimExpiresAt <= $nowAfterLock
        || $saveGen !== $expectedGeneration
        || $storedDeviceToken === ''
    ) {
        return null;
    }

    $rawRestoreData = is_array($saveRecord['saveData'] ?? null) ? $saveRecord['saveData'] : [];
    $sanitizedRestore = sanitizeSaveSnapshot($rawRestoreData, $uuid);
    if (!$sanitizedRestore['valid']) {
        return [
            'success' => false,
            'errorCode' => 'CORRUPTED_SAVE',
            'error' => 'Stored save data is invalid',
        ];
    }

    $restoreSaveData = $sanitizedRestore['data'];
    $summary = is_array($saveRecord['summary'] ?? null)
        ? $saveRecord['summary']
        : buildSaveSummary($restoreSaveData);

    // 世代番号を再加算せず、確定済みのトークンとセーブデータをそのまま再返却する
    return [
        'success' => true,
        'uuid' => $uuid,
        'deviceToken' => $storedDeviceToken,
        'transferGeneration' => $saveGen,
        'saveData' => $restoreSaveData,
        'summary' => $summary,
        'updatedAt' => intval($saveRecord['updatedAt'] ?? $nowAfterLock),
    ];
}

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
$claimRequestId = sanitizeClaimRequestId($data['claimRequestId'] ?? null);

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
if ($transfersDir === null || $savesDir === null) {
    echo json_encode([
        'success' => false,
        'errorCode' => 'STORAGE_PROTECTION_FAILED',
        'error' => 'Protected storage directory could not be initialized',
    ]);
    exit;
}

// デッドロック防止のため、ロック順序は常に transferLock（固定バケット） -> saveLock に固定
$transferLock = acquireTransferBucketLock($transfersDir, $transferId);
if (!$transferLock) {
    echo json_encode(['success' => false, 'errorCode' => 'LOCK_FAILED', 'error' => 'Server busy, please retry']);
    exit;
}

$responsePayload = null;
$shouldRunGc = false;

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
        $isAlreadyClaimed = !empty($transferRecord['claimed']);

        if ($expiresAt <= $now) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => $isAlreadyClaimed ? 'INVALID_CREDENTIALS' : 'EXPIRED',
                'error' => $isAlreadyClaimed
                    ? 'Transfer code not found or already used'
                    : 'Transfer code has expired',
            ];
        } elseif (!empty($transferRecord['revoked']) || $failedAttempts >= $maxAttempts) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => 'ATTEMPTS_EXCEEDED',
                'error' => 'Transfer code has been revoked due to too many failed attempts',
            ];
        } elseif ($isAlreadyClaimed) {
            // 確定済みコードでは先に claimRequestId の一致を要求し、別リクエストの認証失敗で再取得を失効させない
            $storedClaimReqId = sanitizeClaimRequestId($transferRecord['claimRequestId'] ?? '');
            $uuid = sanitizeTransferUuid($transferRecord['uuid'] ?? '');

            if (
                $claimRequestId === ''
                || $storedClaimReqId === ''
                || !hash_equals($storedClaimReqId, $claimRequestId)
                || $uuid === ''
            ) {
                $responsePayload = [
                    'success' => false,
                    'errorCode' => 'INVALID_CREDENTIALS',
                    'error' => 'Transfer code not found or already used',
                ];
            } elseif ($passwordHash === '' || !password_verify($password, $passwordHash)) {
                $responsePayload = recordTransferPasswordFailure($transferPath, $transferRecord, $maxAttempts);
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
                        // セーブロック取得後の現在時刻で有効期限を再確認（ロック待機中の期限超過を防止）
                        $nowAfterLock = time();
                        if ($expiresAt <= $nowAfterLock) {
                            @unlink($transferPath);
                            $responsePayload = [
                                'success' => false,
                                'errorCode' => 'INVALID_CREDENTIALS',
                                'error' => 'Transfer code not found or already used',
                            ];
                        } else {
                            $savePath = "{$savesDir}/{$uuid}.json";
                            $saveLoaded = loadJsonFileForUpdate($savePath);

                            if ($saveLoaded['status'] !== 'loaded' || !is_array($saveLoaded['data'])) {
                                $responsePayload = buildSaveLoadFailurePayload($saveLoaded);
                            } else {
                                $claimedGen = intval($transferRecord['claimedGeneration'] ?? 0);
                                $idempotentResponse = buildIdempotentClaimResponse(
                                    $saveLoaded['data'],
                                    $uuid,
                                    $transferId,
                                    $claimRequestId,
                                    $claimedGen,
                                    $nowAfterLock
                                );
                                if ($idempotentResponse === null) {
                                    @unlink($transferPath);
                                    $responsePayload = [
                                        'success' => false,
                                        'errorCode' => 'INVALID_CREDENTIALS',
                                        'error' => 'Transfer code is no longer valid',
                                    ];
                                } else {
                                    $responsePayload = $idempotentResponse;
                                }
                            }
                        }
                    } finally {
                        releaseTransferResourceLock($saveLock);
                    }
                }
            }
        } elseif ($passwordHash === '' || !password_verify($password, $passwordHash)) {
            $responsePayload = recordTransferPasswordFailure($transferPath, $transferRecord, $maxAttempts);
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
                        // セーブロック取得後の現在時刻を再取得して期限・確定時刻を正確に評価する
                        $nowAfterLock = time();
                        $savePath = "{$savesDir}/{$uuid}.json";
                        $prevPath = "{$savesDir}/{$uuid}.prev.json";
                        $saveLoaded = loadJsonFileForUpdate($savePath);

                        if ($saveLoaded['status'] !== 'loaded' || !is_array($saveLoaded['data'])) {
                            $responsePayload = buildSaveLoadFailurePayload($saveLoaded);
                        } else {
                            $saveRecord = $saveLoaded['data'];
                            $codeGen = intval($transferRecord['transferGeneration'] ?? 0);
                            $saveGen = intval($saveRecord['transferGeneration'] ?? 0);
                            $activeId = $saveRecord['activeTransferId'] ?? null;

                            if ($codeGen !== $saveGen || $activeId !== $transferId) {
                                // セーブ確定直後にコード側マーカー保存が失敗していた場合でも、
                                // セーブ側 lastClaimed を確定の根拠として同一移行先の再試行を安全に救済する
                                $expectedClaimedGen = max(1, $codeGen) + 1;
                                $idempotentResponse = buildIdempotentClaimResponse(
                                    $saveRecord,
                                    $uuid,
                                    $transferId,
                                    $claimRequestId,
                                    $expectedClaimedGen,
                                    $nowAfterLock
                                );
                                if ($idempotentResponse !== null) {
                                    // 可能であればコード側の確定済みマーカーも修復しておく（失敗しても削除しない）
                                    if (!empty($idempotentResponse['success'])) {
                                        $lastClaimed = is_array($saveRecord['lastClaimed'] ?? null) ? $saveRecord['lastClaimed'] : [];
                                        $repairedTransferRecord = $transferRecord;
                                        $repairedTransferRecord['claimed'] = true;
                                        $repairedTransferRecord['claimRequestId'] = $claimRequestId;
                                        $repairedTransferRecord['claimedAt'] = intval($lastClaimed['claimedAt'] ?? $nowAfterLock);
                                        $repairedTransferRecord['claimedGeneration'] = $saveGen;
                                        $repairedTransferRecord['expiresAt'] = intval($lastClaimed['expiresAt'] ?? ($nowAfterLock + TRANSFER_CLAIM_RETRY_TTL_SECONDS));
                                        atomicWriteJsonFile($transferPath, $repairedTransferRecord);
                                    }
                                    $responsePayload = $idempotentResponse;
                                } else {
                                    @unlink($transferPath);
                                    $responsePayload = [
                                        'success' => false,
                                        'errorCode' => 'INVALID_CREDENTIALS',
                                        'error' => 'Transfer code is no longer valid',
                                    ];
                                }
                            } elseif ($expiresAt <= $nowAfterLock) {
                                // セーブロック待機中にコード有効期限が切れていた場合は確定せず拒否する
                                @unlink($transferPath);
                                $responsePayload = [
                                    'success' => false,
                                    'errorCode' => 'EXPIRED',
                                    'error' => 'Transfer code has expired',
                                ];
                            } else {
                                $rawRestoreData = is_array($saveRecord['saveData'] ?? null) ? $saveRecord['saveData'] : [];
                                $sanitizedRestore = sanitizeSaveSnapshot($rawRestoreData, $uuid);
                                if (!$sanitizedRestore['valid']) {
                                    $responsePayload = [
                                        'success' => false,
                                        'errorCode' => 'CORRUPTED_SAVE',
                                        'error' => 'Stored save data is invalid',
                                    ];
                                } else {
                                    $restoreSaveData = $sanitizedRestore['data'];

                                    $nextGeneration = max(1, $saveGen) + 1;
                                    $nextDeviceToken = generateDeviceToken();
                                    $summary = is_array($saveRecord['summary'] ?? null)
                                        ? $saveRecord['summary']
                                        : buildSaveSummary($restoreSaveData);

                                    $updatedSaveRecord = $saveRecord;
                                    $updatedSaveRecord['transferGeneration'] = $nextGeneration;
                                    $updatedSaveRecord['deviceToken'] = $nextDeviceToken;
                                    $updatedSaveRecord['activeTransferId'] = null;
                                    $updatedSaveRecord['lastTransferredAt'] = $nowAfterLock;
                                    $updatedSaveRecord['saveData'] = $restoreSaveData;
                                    $updatedSaveRecord['summary'] = $summary;

                                    $claimRetryExpiresAt = $nowAfterLock + TRANSFER_CLAIM_RETRY_TTL_SECONDS;
                                    if ($claimRequestId !== '') {
                                        $updatedSaveRecord['lastClaimed'] = [
                                            'requestId' => $claimRequestId,
                                            'transferId' => $transferId,
                                            'claimedAt' => $nowAfterLock,
                                            'expiresAt' => $claimRetryExpiresAt,
                                        ];
                                    } else {
                                        unset($updatedSaveRecord['lastClaimed']);
                                    }

                                    if (file_exists($savePath)) {
                                        atomicCopyFile($savePath, $prevPath);
                                    }

                                    if (!atomicWriteJsonFile($savePath, $updatedSaveRecord)) {
                                        $responsePayload = [
                                            'success' => false,
                                            'errorCode' => 'SAVE_UPDATE_FAILED',
                                            'error' => 'Failed to finalize transfer state',
                                        ];
                                    } else {
                                        if ($claimRequestId !== '') {
                                            // 応答ロスト時に同一移行先のみ短期間再開できるよう確定済みマーカーを保持する。
                                            // コード側マーカー保存に失敗した場合も旧コードを削除せず残すことで、
                                            // セーブ側 lastClaimed を根拠とした同一移行先の再取得経路を維持する。
                                            $claimedTransferRecord = $transferRecord;
                                            $claimedTransferRecord['claimed'] = true;
                                            $claimedTransferRecord['claimRequestId'] = $claimRequestId;
                                            $claimedTransferRecord['claimedAt'] = $nowAfterLock;
                                            $claimedTransferRecord['claimedGeneration'] = $nextGeneration;
                                            $claimedTransferRecord['expiresAt'] = $claimRetryExpiresAt;
                                            atomicWriteJsonFile($transferPath, $claimedTransferRecord);
                                        } else {
                                            @unlink($transferPath);
                                        }
                                        $shouldRunGc = true;

                                        $responsePayload = [
                                            'success' => true,
                                            'uuid' => $uuid,
                                            'deviceToken' => $nextDeviceToken,
                                            'transferGeneration' => $nextGeneration,
                                            'saveData' => $restoreSaveData,
                                            'summary' => $summary,
                                            'updatedAt' => intval($saveRecord['updatedAt'] ?? $nowAfterLock),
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

if ($shouldRunGc) {
    cleanupExpiredTransferFiles($transfersDir);
}

echo json_encode($responsePayload);
