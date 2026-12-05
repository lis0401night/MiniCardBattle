<?php
/**
 * Mini Card Battle - Preview Transfer Code API
 *
 * 入力された引継ぎIDとパスワードを検証し、コードを消費せずに復元対象データの要約情報
 * （プレイヤー名・所持カード種類数・合計枚数・デッキ数・最終保存日時）のみを返却します。
 * 連続でパスワード照合に5回失敗したコードはセキュリティ保護のため即時失効します。
 *
 * @method POST
 * @param string transferId 引継ぎID（ハイフン有無・大小文字不問）
 * @param string password 引継ぎパスワード
 * @return json プレビュー情報（summary, updatedAt, expiresAt）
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

        if (!empty($transferRecord['claimed'])) {
            // 確定済みコードはプレビュー不可（期限切れ時のみ清掃し、猶予期間中は同一移行先の再試行のため残す）
            if ($expiresAt <= $now) {
                @unlink($transferPath);
            }
            $responsePayload = [
                'success' => false,
                'errorCode' => 'INVALID_CREDENTIALS',
                'error' => 'Transfer code not found or already used',
            ];
        } elseif ($expiresAt <= $now) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => 'EXPIRED',
                'error' => 'Transfer code has expired',
            ];
        } elseif (!empty($transferRecord['revoked']) || $failedAttempts >= $maxAttempts) {
            @unlink($transferPath);
            $responsePayload = [
                'success' => false,
                'errorCode' => 'ATTEMPTS_EXCEEDED',
                'error' => 'Transfer code has been revoked due to too many failed attempts',
            ];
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
                        // セーブロック取得後の現在時刻で有効期限を再確認（ロック待機中の期限超過を防止）
                        $nowAfterLock = time();
                        if ($expiresAt <= $nowAfterLock) {
                            @unlink($transferPath);
                            $responsePayload = [
                                'success' => false,
                                'errorCode' => 'EXPIRED',
                                'error' => 'Transfer code has expired',
                            ];
                        } else {
                            $savePath = "{$savesDir}/{$uuid}.json";
                            $saveLoaded = loadJsonFileForUpdate($savePath);

                            if ($saveLoaded['status'] === 'new') {
                                $responsePayload = [
                                    'success' => false,
                                    'errorCode' => 'SAVE_NOT_FOUND',
                                    'error' => 'Linked save data was not found',
                                ];
                            } elseif ($saveLoaded['status'] === 'corrupted') {
                                $responsePayload = [
                                    'success' => false,
                                    'errorCode' => 'CORRUPTED_SAVE',
                                    'error' => 'Stored save data is corrupted',
                                ];
                            } elseif ($saveLoaded['status'] !== 'loaded' || !is_array($saveLoaded['data'])) {
                                $responsePayload = [
                                    'success' => false,
                                    'errorCode' => 'SAVE_LOAD_FAILED',
                                    'error' => 'Failed to load linked save data',
                                ];
                            } else {
                                $saveRecord = $saveLoaded['data'];
                                $codeGen = intval($transferRecord['transferGeneration'] ?? 0);
                                $saveGen = intval($saveRecord['transferGeneration'] ?? 0);
                                $activeId = $saveRecord['activeTransferId'] ?? null;

                                // 既に別コードへ再発行済み・または引継ぎ成立済みのコードは無効化
                                if ($codeGen !== $saveGen || $activeId !== $transferId) {
                                    @unlink($transferPath);
                                    $responsePayload = [
                                        'success' => false,
                                        'errorCode' => 'INVALID_CREDENTIALS',
                                        'error' => 'Transfer code is no longer valid',
                                    ];
                                } else {
                                    $saveData = is_array($saveRecord['saveData'] ?? null) ? $saveRecord['saveData'] : [];
                                    $summary = is_array($saveRecord['summary'] ?? null)
                                        ? $saveRecord['summary']
                                        : buildSaveSummary($saveData);

                                    $responsePayload = [
                                        'success' => true,
                                        'transferId' => formatTransferIdForDisplay($transferId),
                                        'summary' => $summary,
                                        'updatedAt' => intval($saveRecord['updatedAt'] ?? $nowAfterLock),
                                        'expiresAt' => $expiresAt,
                                    ];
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

echo json_encode($responsePayload);
