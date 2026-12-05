<?php
/**
 * Mini Card Battle - Lightweight Save Snapshot Sync API
 *
 * プレイ中の自動セーブスナップショット保存専用エンドポイント。
 * 公開データ（api/decks/players/{uuid}.json）への2重書き込みを完全に避け、
 * 非公開の引継ぎ用スナップショット（api/saves/{uuid}.json）のみを排他ロック＋アトミック保存します。
 * あわせて端末世代トークンを照合し、別端末へ移行済みの旧端末であれば保存を拒否して通知します。
 *
 * @method POST
 * @param string uuid プレイヤーのUUID
 * @param string|null name プレイヤー表示名（サマリー用フォールバック）
 * @param string|null device_token 端末世代トークン
 * @param array save_data LocalStorage の mini_card_battle_* 全エントリ
 * @return json 同期結果（success, saveSynced, transferGeneration, updatedAt, transferred 等）
 */

header('Content-Type: application/json');
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/transfer_helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'errorCode' => 'INVALID_METHOD', 'error' => 'Invalid request method']);
    exit;
}

if (isTransferBotRequest()) {
    echo json_encode([
        'success' => false,
        'bot' => true,
        'errorCode' => 'FORBIDDEN',
        'error' => 'Automated access detected or empty User-Agent',
    ]);
    exit;
}

$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!is_array($data) || !isset($data['uuid']) || !array_key_exists('save_data', $data)) {
    echo json_encode(['success' => false, 'errorCode' => 'MISSING_DATA', 'error' => 'Missing required data']);
    exit;
}

$uuid = sanitizeTransferUuid($data['uuid']);
if ($uuid === '') {
    echo json_encode(['success' => false, 'errorCode' => 'INVALID_UUID', 'error' => 'Invalid UUID format']);
    exit;
}

$name = isset($data['name']) ? sanitizePlayerDisplayName($data['name']) : 'プレイヤー';
$clientDeviceToken = isset($data['device_token']) && is_string($data['device_token'])
    ? trim($data['device_token'])
    : null;
$rawSaveData = $data['save_data'];

$snapshotResult = syncPlayerSaveSnapshot($uuid, $clientDeviceToken, $rawSaveData, $name);
$status = $snapshotResult['status'] ?? 'error';

if ($status === 'transferred') {
    echo json_encode([
        'success' => false,
        'transferred' => true,
        'errorCode' => 'TRANSFERRED',
        'error' => 'Account has been transferred to another device',
    ]);
    exit;
}

if ($status === 'auth_failed') {
    echo json_encode([
        'success' => false,
        'errorCode' => 'AUTH_FAILED',
        'error' => 'Invalid device token',
    ]);
    exit;
}

if ($status === 'corrupted') {
    echo json_encode([
        'success' => false,
        'errorCode' => 'CORRUPTED_SAVE',
        'error' => $snapshotResult['error'] ?? 'Save snapshot file is corrupted',
    ]);
    exit;
}

if ($status !== 'ok') {
    echo json_encode([
        'success' => false,
        'errorCode' => $snapshotResult['errorCode'] ?? 'SAVE_SYNC_FAILED',
        'error' => $snapshotResult['error'] ?? 'Failed to sync save snapshot',
    ]);
    exit;
}

$response = [
    'success' => true,
    'saveSynced' => empty($snapshotResult['saveSkipped']),
];
if (!empty($snapshotResult['transferGeneration'])) {
    $response['transferGeneration'] = $snapshotResult['transferGeneration'];
}
if (!empty($snapshotResult['updatedAt'])) {
    $response['updatedAt'] = $snapshotResult['updatedAt'];
}

echo json_encode($response);
