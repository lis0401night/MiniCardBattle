<?php
/**
 * Mini Card Battle - Heartbeat API
 *
 * プレイヤーの存在登録・最終アクセス日時更新・コレクション同期に加え、
 * 引継ぎ用セーブスナップショット（api/saves/{uuid}.json）の常時自動保存および
 * 世代トークンによる移行済み旧端末の検知・ブロックを行います。
 */

header('Content-Type: application/json');
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/transfer_helpers.php';

// POSTリクエストのみ許可
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
    exit;
}

// User-Agent によるクローラー・bot判定（botアクセス時はデータ保存を行わず即時終了）
if (isTransferBotRequest()) {
    echo json_encode([
        'success' => false,
        'bot' => true,
        'error' => 'Automated access detected or empty User-Agent'
    ]);
    exit;
}

// JSONデータを取得
$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!$data || !isset($data['uuid'])) {
    echo json_encode(['success' => false, 'error' => 'Missing required data']);
    exit;
}

// パラメータのバリデーション・サニタイズ
$uuid = sanitizeTransferUuid($data['uuid']);
$name = isset($data['name']) ? sanitizePlayerDisplayName($data['name']) : 'プレイヤー';
$hasValidIconInput = isset($data['icon']) && is_string($data['icon']);
$icon = 'player';
if ($hasValidIconInput) {
    $sanitizedIcon = preg_replace('/[^a-z0-9_]/', '', $data['icon']);
    if ($sanitizedIcon !== '') {
        $icon = $sanitizedIcon;
    }
}
$clientDeviceToken = isset($data['device_token']) && is_string($data['device_token'])
    ? trim($data['device_token'])
    : null;
$rawSaveData = array_key_exists('save_data', $data) ? $data['save_data'] : null;

if ($uuid === '') {
    echo json_encode(['success' => false, 'error' => 'Invalid data format']);
    exit;
}

$timestamp = time();

// 1. 端末トークン照合・セーブスナップショット保存・公開プロフィール更新を同一の saveLock 排他区間内で実行
//    - 本人確認完了（authVerified === true）を確認できた場合のみ、ロック順序 saveLock -> playerLock を保って
//      api/decks/players/{uuid}.json を更新する（旧端末の後追い書き戻しおよび未認証・破損時の公開更新を完全阻止）
$snapshotResult = syncPlayerSaveSnapshot(
    $uuid,
    $clientDeviceToken,
    $rawSaveData,
    $name,
    null,
    function () use ($uuid, $name, $icon, $hasValidIconInput, $timestamp, $data) {
        return modifyPlayerDataWithLock($uuid, function (array &$player_data, array $playerResult) use ($name, $icon, $hasValidIconInput, $timestamp, $data) {
            $player_data['lastAccessAt'] = $timestamp;

            if ($playerResult['status'] === 'new') {
                $player_data['icon'] = $icon;
            } else {
                if (isset($data['name'])) {
                    $player_data['name'] = $name;
                }
                if ($hasValidIconInput) {
                    $player_data['icon'] = $icon;
                }
            }

            // インベントリ・プレミアム解放・登録デッキの更新を一元適用
            applyPlayerCollectionUpdates($player_data, $data);
        }, $name);
    }
);

$snapshotStatus = $snapshotResult['status'] ?? '';
if ($snapshotStatus === 'transferred') {
    echo json_encode([
        'success' => false,
        'transferred' => true,
        'errorCode' => 'TRANSFERRED',
        'error' => 'Account has been transferred to another device',
    ]);
    exit;
}
if ($snapshotStatus === 'auth_failed') {
    echo json_encode([
        'success' => false,
        'errorCode' => 'AUTH_FAILED',
        'error' => 'Invalid device token',
    ]);
    exit;
}

// 非公開セーブ破損やロック取得失敗等で本人確認を完了できなかった場合は公開プロフィールを更新せずエラー終了
if (empty($snapshotResult['authVerified'])) {
    echo json_encode([
        'success' => false,
        'errorCode' => $snapshotResult['errorCode'] ?? 'AUTH_UNVERIFIED',
        'error' => $snapshotResult['error'] ?? 'Failed to verify device authorization',
    ]);
    exit;
}

$updateResult = is_array($snapshotResult['callbackResult'] ?? null)
    ? $snapshotResult['callbackResult']
    : ['success' => false, 'error' => 'Failed to update player profile'];

if (!empty($updateResult['success'])) {
    $isNewPlayer = (($updateResult['status'] ?? '') === 'new');
    $response = [
        'success' => true,
        'isNewPlayer' => $isNewPlayer,
        'saveSynced' => ($snapshotStatus === 'ok' && empty($snapshotResult['saveSkipped'])),
    ];
    if (!empty($snapshotResult['transferGeneration'])) {
        $response['transferGeneration'] = $snapshotResult['transferGeneration'];
    }
    echo json_encode($response);
} else {
    echo json_encode(['success' => false, 'error' => $updateResult['error'] ?? 'Failed to update player profile']);
}
