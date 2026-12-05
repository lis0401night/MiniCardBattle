<?php
/**
 * Mini Card Battle - Data Transfer & Cloud Save Snapshot Helper Functions
 *
 * 引継ぎ専用の完全セーブスナップショット（api/saves/{uuid}.json）および
 * ワンタイム引継ぎコード（api/transfers/{transferId}.json）の永続化・検証・排他制御を一元管理します。
 *
 * 【設計原則】
 * - 公開領域の api/decks/players/{uuid}.json とは保存ディレクトリを完全に分離し、
 *   loadAllPlayers() の性能劣化および秘密情報（deviceToken 等）の露出を防止します。
 * - すべてのファイル更新は排他ロック（LOCK_EX）＋一時ファイル＆rename アトミック置換で行い、
 *   status === 'corrupted' 検知時の初期値上書きを厳格に禁止します。
 * - ロック順序は常に transferLock -> saveLock に統一し、デッドロックを構造的に排除します。
 */

require_once __DIR__ . '/helpers.php';

/** セーブスナップショットのスキーマバージョン */
const TRANSFER_SCHEMA_VERSION = 1;

/** 引継ぎID・パスワードに使用する視認性重視の32文字アルファベット（0/O, 1/I/L を除外） */
const TRANSFER_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** 自動生成する引継ぎIDの桁数 */
const TRANSFER_ID_LENGTH = 8;

/** 自動生成するパスワードの桁数 */
const TRANSFER_PASSWORD_LENGTH = 6;

/** 引継ぎコードの有効期限（秒）: 7日間 */
const TRANSFER_CODE_TTL_SECONDS = 604800;

/** 同一コードに対するパスワード試行失敗の上限回数（超過で即失効） */
const TRANSFER_MAX_FAILED_ATTEMPTS = 5;

/** セーブスナップショットに含められる最大キー数 */
const SAVE_SNAPSHOT_MAX_KEYS = 200;

/** セーブスナップショットの最大ペイロードバイト数（1MB） */
const SAVE_SNAPSHOT_MAX_BYTES = 1048576;

/** LocalStorage セーブキーの必須プレフィックス */
const SAVE_SNAPSHOT_KEY_PREFIX = 'mini_card_battle_';

/** 期限切れ引継ぎコードの自動掃除（GC）実行間隔（秒）: 10分 */
const TRANSFER_GC_INTERVAL_SECONDS = 600;

/** スナップショットから除外する一時・認証系メタキー */
const TRANSFER_EXCLUDED_SAVE_KEYS = [
    'mini_card_battle_device_token',
    'mini_card_battle_last_heartbeat',
    'mini_card_battle_last_write_t',
    'mini_card_battle_decks_backup',
    'mini_card_battle_active_online_session',
];

/**
 * 指定ディレクトリに HTTP 直接アクセスを 403 遮断する .htaccess が存在することを保証します。
 *
 * @param string $dir 対象ディレクトリパス
 * @return void
 */
function ensureDeniedHtaccess(string $dir): void {
    $htaccessPath = "{$dir}/.htaccess";
    if (file_exists($htaccessPath)) {
        return;
    }
    $content = "# 直接 HTTP アクセスを無条件 403 遮断\n"
        . "Options -Indexes\n"
        . "<IfModule mod_authz_core.c>\n"
        . "  Require all denied\n"
        . "</IfModule>\n"
        . "<IfModule !mod_authz_core.c>\n"
        . "  Order allow,deny\n"
        . "  Deny from all\n"
        . "</IfModule>\n";
    @file_put_contents($htaccessPath, $content, LOCK_EX);
}

/**
 * 引継ぎ用セーブスナップショット保存ディレクトリ（api/saves）を取得し、未存在時は作成します。
 *
 * @param string|null $overrideDir テスト等で使用する差し替えディレクトリ
 * @return string ディレクトリ絶対パス
 */
function getSavesDirectory(?string $overrideDir = null): string {
    $dir = $overrideDir ?? (__DIR__ . '/saves');
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    ensureDeniedHtaccess($dir);
    return $dir;
}

/**
 * ワンタイム引継ぎコード保存ディレクトリ（api/transfers）を取得し、未存在時は作成します。
 *
 * @param string|null $overrideDir テスト等で使用する差し替えディレクトリ
 * @return string ディレクトリ絶対パス
 */
function getTransfersDirectory(?string $overrideDir = null): string {
    $dir = $overrideDir ?? (__DIR__ . '/transfers');
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    ensureDeniedHtaccess($dir);
    return $dir;
}

/**
 * クローラー・bot または空の User-Agent からのアクセスかどうかを判定します。
 *
 * @return bool bot・自動アクセスと判定された場合は true
 */
function isTransferBotRequest(): bool {
    $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? '';
    return empty($userAgent)
        || preg_match('/bot|crawl|spider|slurp|googlebot|bingbot|yandex|baidu|headless|lighthouse|ptst/i', $userAgent) === 1;
}

/**
 * プレイヤー UUID をサニタイズし、最低文字数と許可文字種を検証します。
 *
 * @param mixed $rawUuid 入力された UUID
 * @return string 正規化済み UUID（不正な場合は空文字）
 */
function sanitizeTransferUuid($rawUuid): string {
    if (!is_string($rawUuid)) {
        return '';
    }
    $clean = preg_replace('/[^a-z0-9-]/', '', strtolower(trim($rawUuid)));
    if (strlen($clean) < 10 || strlen($clean) > 64) {
        return '';
    }
    return $clean;
}

/**
 * 引継ぎID入力値からハイフン・空白を除去し大文字正規化します。
 * 許可アルファベットおよび桁数に一致しない場合は空文字を返します。
 *
 * @param mixed $rawId ユーザー入力の引継ぎID
 * @return string 正規化済み8桁引継ぎID（不正時は空文字）
 */
function normalizeTransferId($rawId): string {
    if (!is_string($rawId) && !is_numeric($rawId)) {
        return '';
    }
    $cleaned = strtoupper(preg_replace('/[\s\-]+/', '', (string) $rawId));
    $pattern = '/^[' . TRANSFER_CODE_ALPHABET . ']{' . TRANSFER_ID_LENGTH . '}$/';
    if (preg_match($pattern, $cleaned) !== 1) {
        return '';
    }
    return $cleaned;
}

/**
 * 引継ぎパスワード入力値をトリム・大文字正規化して許可文字種を検証します。
 *
 * @param mixed $rawPassword ユーザー入力のパスワード
 * @return string 正規化済みパスワード（不正時は空文字）
 */
function normalizeTransferPassword($rawPassword): string {
    if (!is_string($rawPassword) && !is_numeric($rawPassword)) {
        return '';
    }
    $cleaned = strtoupper(preg_replace('/\s+/', '', (string) $rawPassword));
    $pattern = '/^[' . TRANSFER_CODE_ALPHABET . ']{' . TRANSFER_PASSWORD_LENGTH . '}$/';
    if (preg_match($pattern, $cleaned) !== 1) {
        return '';
    }
    return $cleaned;
}

/**
 * 8桁の引継ぎIDを画面表示用の XXXX-XXXX 形式へ整形します。
 *
 * @param string $transferId 正規化済み8桁引継ぎID
 * @return string ハイフン区切りの表示文字列
 */
function formatTransferIdForDisplay(string $transferId): string {
    if (strlen($transferId) === 8) {
        return substr($transferId, 0, 4) . '-' . substr($transferId, 4, 4);
    }
    return $transferId;
}

/**
 * 暗号論的安全な乱数を用いて、視認性重視のアルファベットから指定桁数の文字列を生成します。
 *
 * @param int $length 生成する文字数
 * @return string ランダム文字列
 */
function generateRandomTransferString(int $length): string {
    $alphabet = TRANSFER_CODE_ALPHABET;
    $maxIdx = strlen($alphabet) - 1;
    $result = '';
    for ($i = 0; $i < $length; $i++) {
        $result .= $alphabet[random_int(0, $maxIdx)];
    }
    return $result;
}

/**
 * 暗号論的安全な 64桁16進数の端末世代トークン（deviceToken）を生成します。
 *
 * @return string 64文字の16進数トークン
 */
function generateDeviceToken(): string {
    return bin2hex(random_bytes(32));
}

/**
 * 端末世代トークン（device_token）の形式を検証し、小文字正規化します。
 * 32〜128文字の16進数文字列のみを許可し、それ以外は空文字を返します。
 *
 * @param mixed $rawToken 入力された端末世代トークン
 * @return string 正規化済みトークン（不正・空時は空文字）
 */
function sanitizeDeviceToken($rawToken): string {
    if (!is_string($rawToken)) {
        return '';
    }
    $trimmed = strtolower(trim($rawToken));
    if (preg_match('/^[a-f0-9]{32,128}$/', $trimmed) !== 1) {
        return '';
    }
    return $trimmed;
}

/**
 * 指定リソース用の排他ロックファイル（LOCK_EX | LOCK_NB + 最大2秒リトライ）を取得します。
 *
 * @param string $dir ロックファイルを配置するディレクトリ
 * @param string $resourceKey サニタイズ済みリソース識別子
 * @return resource|null ロック済みファイルハンドル（取得失敗時は null）
 */
function acquireTransferResourceLock(string $dir, string $resourceKey) {
    $safeKey = preg_replace('/[^a-zA-Z0-9_\-]/', '', $resourceKey);
    if ($safeKey === '') {
        return null;
    }
    $lockPath = "{$dir}/{$safeKey}.lock";
    $fp = @fopen($lockPath, 'c');
    if (!$fp) {
        return null;
    }
    $deadline = microtime(true) + 2.0;
    while (!flock($fp, LOCK_EX | LOCK_NB)) {
        if (microtime(true) >= $deadline) {
            @fclose($fp);
            return null;
        }
        usleep(50000);
    }
    return $fp;
}

/**
 * acquireTransferResourceLock() で取得した排他ロックを解放します。
 *
 * @param resource|null $fp ロックハンドル
 * @return void
 */
function releaseTransferResourceLock($fp): void {
    if ($fp && is_resource($fp)) {
        @flock($fp, LOCK_UN);
        @fclose($fp);
    }
}

/**
 * 更新用に JSON ファイルを読み込み、存在・正常・破損の3状態を厳密に返します。
 *
 * @param string $filePath 読み込み対象ファイルパス
 * @return array{status: string, data: array|null} status は 'loaded' | 'new' | 'corrupted'
 */
function loadJsonFileForUpdate(string $filePath): array {
    clearstatcache(true, $filePath);
    if (!file_exists($filePath)) {
        return ['status' => 'new', 'data' => null];
    }
    $content = @file_get_contents($filePath);
    if ($content === false || $content === '') {
        return ['status' => 'corrupted', 'data' => null];
    }
    $decoded = json_decode($content, true);
    if (!is_array($decoded)) {
        return ['status' => 'corrupted', 'data' => null];
    }
    return ['status' => 'loaded', 'data' => $decoded];
}

/**
 * 連想配列を JSON 文字列として一時ファイルへ完全書き込み後、rename でアトミック置換します。
 * Windows 環境等で rename が失敗した場合はロック下での直接書き込み＋退避ロールバックにフォールバックします。
 *
 * @param string $filePath 保存先ファイルパス
 * @param array $payload 保存データ配列
 * @return bool 保存に成功した場合は true
 */
function atomicWriteJsonFile(string $filePath, array $payload): bool {
    $jsonString = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($jsonString === false) {
        return false;
    }

    $tmpPath = $filePath . '.tmp.' . uniqid('', true);
    $written = @file_put_contents($tmpPath, $jsonString, LOCK_EX);
    if ($written === false || $written !== strlen($jsonString)) {
        @unlink($tmpPath);
        return false;
    }

    if (@rename($tmpPath, $filePath)) {
        return true;
    }

    // rename 失敗時のフォールバック（既存内容を退避し、部分書き込み時はロールバック）
    @unlink($tmpPath);
    $fp = @fopen($filePath, 'c+');
    if (!$fp) {
        return false;
    }

    $saved = false;
    if (flock($fp, LOCK_EX)) {
        rewind($fp);
        $backup = stream_get_contents($fp);
        rewind($fp);
        ftruncate($fp, 0);

        $offset = 0;
        $totalLen = strlen($jsonString);
        while ($offset < $totalLen) {
            $chunk = fwrite($fp, substr($jsonString, $offset));
            if ($chunk === false || $chunk === 0) {
                break;
            }
            $offset += $chunk;
        }
        $flushed = fflush($fp);
        $saved = ($offset === $totalLen) && $flushed;

        if (!$saved && $backup !== false && $backup !== '') {
            ftruncate($fp, 0);
            rewind($fp);
            $bOffset = 0;
            $bLen = strlen($backup);
            while ($bOffset < $bLen) {
                $chunk = fwrite($fp, substr($backup, $bOffset));
                if ($chunk === false || $chunk === 0) {
                    break;
                }
                $bOffset += $chunk;
            }
            fflush($fp);
        }
        flock($fp, LOCK_UN);
    }
    fclose($fp);

    return $saved;
}

/**
 * クライアントから送信された LocalStorage スナップショット（save_data）を厳格に検証・サニタイズします。
 *
 * @param mixed $rawSaveData 入力された連想配列（key => string）
 * @return array{valid: bool, data: array, error: string|null} 検証結果
 */
function sanitizeSaveSnapshot($rawSaveData): array {
    if (!is_array($rawSaveData)) {
        return ['valid' => false, 'data' => [], 'error' => 'Invalid save data format'];
    }

    $sanitized = [];
    $totalBytes = 0;
    $count = 0;
    $prefixLen = strlen(SAVE_SNAPSHOT_KEY_PREFIX);

    foreach ($rawSaveData as $key => $value) {
        if (!is_string($key)) {
            continue;
        }
        // 必須プレフィックスおよび安全なキー文字種のみ許可
        if (
            strncmp($key, SAVE_SNAPSHOT_KEY_PREFIX, $prefixLen) !== 0
            || preg_match('/^[a-zA-Z0-9_\-]{1,128}$/', $key) !== 1
        ) {
            return ['valid' => false, 'data' => [], 'error' => 'Invalid save data key'];
        }
        // 一時・認証系メタキーは保存対象外
        if (in_array($key, TRANSFER_EXCLUDED_SAVE_KEYS, true)) {
            continue;
        }
        if ($value === null) {
            continue;
        }
        if (!is_string($value) && !is_numeric($value) && !is_bool($value)) {
            return ['valid' => false, 'data' => [], 'error' => 'Invalid save data value type'];
        }

        $strVal = is_bool($value) ? ($value ? 'true' : 'false') : (string) $value;
        $count++;
        if ($count > SAVE_SNAPSHOT_MAX_KEYS) {
            return ['valid' => false, 'data' => [], 'error' => 'Too many save data entries'];
        }
        $totalBytes += strlen($key) + strlen($strVal);
        if ($totalBytes > SAVE_SNAPSHOT_MAX_BYTES) {
            return ['valid' => false, 'data' => [], 'error' => 'Save data exceeds maximum allowed size'];
        }
        $sanitized[$key] = $strVal;
    }

    if (empty($sanitized)) {
        return ['valid' => false, 'data' => [], 'error' => 'Empty save data'];
    }

    return ['valid' => true, 'data' => $sanitized, 'error' => null];
}

/**
 * セーブスナップショットからプレビュー表示用の要約情報（プレイヤー名・所持カード数・デッキ数）を抽出します。
 *
 * @param array $saveData サニタイズ済みセーブデータ連想配列
 * @param string $fallbackName 名前未設定時のフォールバック名
 * @return array{playerName: string, cardSpeciesCount: int, totalCardCount: int, deckCount: int} サマリー情報
 */
function buildSaveSummary(array $saveData, string $fallbackName = 'プレイヤー'): array {
    $rawName = $saveData['mini_card_battle_player_name'] ?? $fallbackName;
    $playerName = sanitizePlayerDisplayName($rawName, $fallbackName);

    $cardSpeciesCount = 0;
    $totalCardCount = 0;
    if (isset($saveData['mini_card_battle_inventory'])) {
        $invDecoded = json_decode($saveData['mini_card_battle_inventory'], true);
        if (is_array($invDecoded)) {
            foreach ($invDecoded as $cnt) {
                $n = intval($cnt);
                if ($n > 0) {
                    $cardSpeciesCount++;
                    $totalCardCount += $n;
                }
            }
        }
    }

    $deckCount = 0;
    if (isset($saveData['mini_card_battle_decks'])) {
        $decksDecoded = json_decode($saveData['mini_card_battle_decks'], true);
        if (is_array($decksDecoded)) {
            $deckCount = count($decksDecoded);
        }
    }

    return [
        'playerName' => $playerName,
        'cardSpeciesCount' => $cardSpeciesCount,
        'totalCardCount' => $totalCardCount,
        'deckCount' => $deckCount,
    ];
}

/**
 * スナップショットが実質的なゲームデータ（所持カードまたはデッキ）を保持しているかを判定します。
 * ブラウザ側破損・空状態による既存セーブデータの誤上書きを防止するガードに使用します。
 *
 * @param array $saveData サニタイズ済みセーブデータ
 * @return bool 有効なコアデータを含む場合は true
 */
function hasSubstantialSaveContent(array $saveData): bool {
    $summary = buildSaveSummary($saveData);
    return $summary['totalCardCount'] > 0 || $summary['deckCount'] > 0;
}

/**
 * 既存セーブレコードに対してクライアントの端末世代トークン（deviceToken）を厳格に照合します。
 *
 * 【セキュリティ原則】
 * - 公開 UUID のみを用いたなりすまし・アカウント乗っ取りを防ぐため、
 *   既存レコードに対する空トークンや不一致トークンは世代に関わらず例外なく拒否します。
 * - 引継ぎ成立済みアカウント（transferGeneration >= 2）での不一致は 'transferred' を返し、
 *   移行元旧端末のローカル初期化を誘導します。
 * - 未引継ぎアカウント（transferGeneration <= 1）での不一致は 'auth_failed' を返し、
 *   第三者の不正リクエストによる誤初期化やデータ上書きを防止します。
 *
 * @param array $existingRecord サーバー側の既存セーブレコード
 * @param string|null $clientToken クライアントから送信された device_token
 * @return string 'ok' | 'transferred' | 'auth_failed'
 */
function evaluateDeviceTokenAuth(array $existingRecord, ?string $clientToken): string {
    $generation = max(1, intval($existingRecord['transferGeneration'] ?? 1));
    $storedToken = sanitizeDeviceToken($existingRecord['deviceToken'] ?? '');
    $provided = sanitizeDeviceToken($clientToken);

    if ($storedToken !== '' && $provided !== '' && hash_equals($storedToken, $provided)) {
        return 'ok';
    }

    if ($generation >= 2) {
        return 'transferred';
    }

    return 'auth_failed';
}

/**
 * ハートビートおよび自動同期リクエストに対して、世代トークン検証とセーブスナップショット保存を一元実行します。
 * クライアントが先行生成して保持する device_token を初回登録時にバインドし、
 * 登録済みレコードに対しては完全一致のみを許可します（deviceToken はレスポンスへ返却しません）。
 *
 * @param string $uuid プレイヤー UUID
 * @param string|null $clientToken クライアント保持の device_token
 * @param mixed $rawSaveData クライアント送信の save_data（null の場合は検証のみ実施）
 * @param string $fallbackName プレイヤー名フォールバック
 * @param string|null $savesDir 保存ディレクトリ（省略時は api/saves）
 * @return array{
 *   status: string,
 *   transferGeneration?: int,
 *   updatedAt?: int,
 *   summary?: array,
 *   saveSkipped?: bool,
 *   error?: string
 * }
 */
function syncPlayerSaveSnapshot(
    string $uuid,
    ?string $clientToken,
    $rawSaveData,
    string $fallbackName = 'プレイヤー',
    ?string $savesDir = null
): array {
    $cleanUuid = sanitizeTransferUuid($uuid);
    if ($cleanUuid === '') {
        return ['status' => 'error', 'error' => 'Invalid UUID'];
    }

    $providedToken = sanitizeDeviceToken($clientToken);

    $dir = getSavesDirectory($savesDir);
    $lock = acquireTransferResourceLock($dir, $cleanUuid);
    if (!$lock) {
        return ['status' => 'error', 'error' => 'Failed to acquire save lock'];
    }

    try {
        $savePath = "{$dir}/{$cleanUuid}.json";
        $prevPath = "{$dir}/{$cleanUuid}.prev.json";
        $loaded = loadJsonFileForUpdate($savePath);

        // 既存ファイル破損時は絶対に初期値で上書きしない
        if ($loaded['status'] === 'corrupted') {
            return ['status' => 'corrupted', 'error' => 'Save snapshot file is corrupted'];
        }

        $existing = $loaded['data'];

        // 既存レコードが存在する場合は、save_data の有無に関わらず厳格にトークン完全一致を検証する
        if ($existing !== null) {
            $authStatus = evaluateDeviceTokenAuth($existing, $providedToken);
            if ($authStatus === 'transferred') {
                return [
                    'status' => 'transferred',
                    'error' => 'Account has been transferred to another device',
                ];
            }
            if ($authStatus !== 'ok') {
                return [
                    'status' => 'auth_failed',
                    'error' => 'Invalid device token',
                ];
            }
        }

        // save_data が送信されていない場合（旧クライアント互換・差分なしハートビート）
        if ($rawSaveData === null) {
            if ($existing !== null) {
                return [
                    'status' => 'ok',
                    'transferGeneration' => intval($existing['transferGeneration'] ?? 1),
                    'updatedAt' => intval($existing['updatedAt'] ?? time()),
                    'summary' => is_array($existing['summary'] ?? null) ? $existing['summary'] : null,
                    'saveSkipped' => true,
                ];
            }
            return [
                'status' => 'ok',
                'saveSkipped' => true,
            ];
        }

        // 新規登録時も含め、有効なクライアント生成 device_token の提示を必須とする
        if ($existing === null && $providedToken === '') {
            return [
                'status' => 'auth_failed',
                'error' => 'Missing or invalid device token',
            ];
        }

        // save_data の厳格サニタイズ
        $sanitizedResult = sanitizeSaveSnapshot($rawSaveData);
        if (!$sanitizedResult['valid']) {
            return ['status' => 'error', 'error' => $sanitizedResult['error'] ?? 'Invalid save data'];
        }
        $cleanSaveData = $sanitizedResult['data'];
        $cleanSaveData['mini_card_battle_uuid'] = $cleanUuid;

        // 空データによる既存健全スナップショットの誤上書き防止ガード
        if (
            $existing !== null
            && is_array($existing['saveData'] ?? null)
            && hasSubstantialSaveContent($existing['saveData'])
            && !hasSubstantialSaveContent($cleanSaveData)
        ) {
            return [
                'status' => 'ok',
                'transferGeneration' => intval($existing['transferGeneration'] ?? 1),
                'updatedAt' => intval($existing['updatedAt'] ?? time()),
                'summary' => is_array($existing['summary'] ?? null) ? $existing['summary'] : null,
                'saveSkipped' => true,
            ];
        }

        $now = time();
        $deviceToken = $existing !== null
            ? sanitizeDeviceToken($existing['deviceToken'] ?? '')
            : $providedToken;
        $generation = $existing !== null ? max(1, intval($existing['transferGeneration'] ?? 1)) : 1;
        $activeTransferId = $existing !== null ? ($existing['activeTransferId'] ?? null) : null;
        $summary = buildSaveSummary($cleanSaveData, $fallbackName);

        $nextRecord = [
            'schemaVersion' => TRANSFER_SCHEMA_VERSION,
            'uuid' => $cleanUuid,
            'deviceToken' => $deviceToken,
            'transferGeneration' => $generation,
            'activeTransferId' => $activeTransferId,
            'updatedAt' => $now,
            'summary' => $summary,
            'saveData' => $cleanSaveData,
        ];

        // 既存正常ファイルが存在する場合は直前1世代バックアップ（.prev.json）を退避
        if ($existing !== null && file_exists($savePath)) {
            @copy($savePath, $prevPath);
        }

        if (!atomicWriteJsonFile($savePath, $nextRecord)) {
            return ['status' => 'error', 'error' => 'Failed to save snapshot'];
        }

        return [
            'status' => 'ok',
            'transferGeneration' => $generation,
            'updatedAt' => $now,
            'summary' => $summary,
            'saveSkipped' => false,
        ];
    } finally {
        releaseTransferResourceLock($lock);
    }
}

/**
 * 指定された引継ぎコードファイルおよびロックファイルを安全に削除します。
 *
 * @param string $transferId 正規化済み引継ぎID
 * @param string|null $transfersDir 保存ディレクトリ（省略時は api/transfers）
 * @return void
 */
function deleteTransferCodeFile(string $transferId, ?string $transfersDir = null): void {
    $cleanId = normalizeTransferId($transferId);
    if ($cleanId === '') {
        return;
    }
    $dir = getTransfersDirectory($transfersDir);
    $jsonPath = "{$dir}/{$cleanId}.json";
    if (file_exists($jsonPath)) {
        @unlink($jsonPath);
    }
}

/**
 * 期限切れの引継ぎコードファイルをスロットル付きで自動掃除（GC）します。
 * リクエスト毎のファイル走査コストを抑えるため、最短 TRANSFER_GC_INTERVAL_SECONDS 間隔でのみ実行します。
 *
 * @param string|null $transfersDir 保存ディレクトリ（省略時は api/transfers）
 * @param int $maxScan 1回の掃除で走査する最大ファイル数
 * @return void
 */
function cleanupExpiredTransferFiles(?string $transfersDir = null, int $maxScan = 100): void {
    $dir = getTransfersDirectory($transfersDir);
    $markerPath = "{$dir}/.gc_last";
    $now = time();

    if (file_exists($markerPath)) {
        $lastRun = intval(@file_get_contents($markerPath));
        if ($lastRun > 0 && ($now - $lastRun) < TRANSFER_GC_INTERVAL_SECONDS) {
            return;
        }
    }
    @file_put_contents($markerPath, (string) $now, LOCK_EX);

    $files = @glob("{$dir}/*.json");
    if (!is_array($files)) {
        return;
    }

    $scanned = 0;
    foreach ($files as $file) {
        if ($scanned >= $maxScan) {
            break;
        }
        $scanned++;
        $content = @file_get_contents($file);
        if ($content === false || $content === '') {
            continue;
        }
        $decoded = json_decode($content, true);
        if (!is_array($decoded)) {
            continue;
        }
        $expiresAt = intval($decoded['expiresAt'] ?? 0);
        if ($expiresAt > 0 && $expiresAt <= $now) {
            @unlink($file);
            $lockPath = preg_replace('/\.json$/', '.lock', $file);
            if ($lockPath && file_exists($lockPath)) {
                @unlink($lockPath);
            }
        }
    }
}
