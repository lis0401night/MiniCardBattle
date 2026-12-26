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

/** 引継ぎコード排他制御用の固定バケットロック数（存在しないIDへの永続ファイル増殖を防止） */
const TRANSFER_LOCK_BUCKET_COUNT = 64;

/** 引継ぎ確定後の応答ロスト時に同一移行先からの再取得を許可する猶予時間（秒）: 10分 */
const TRANSFER_CLAIM_RETRY_TTL_SECONDS = 600;

/** セーブスナップショットに含められる最大キー数（全キャラ・全モード実績キーを余裕をもって収容） */
const SAVE_SNAPSHOT_MAX_KEYS = 500;

/** セーブスナップショットの最大ペイロードバイト数（1MB） */
const SAVE_SNAPSHOT_MAX_BYTES = 1048576;

/** インベントリ内の1カードあたり許可最大所持枚数 */
const SAVE_INVENTORY_MAX_CARD_COUNT = 99999;

/** セーブスナップショット内のポイント・カウント系数値の許可上限 */
const SAVE_MAX_NUMERIC_VALUE = 100000000;

/** セーブスナップショット内のデッキ件数安全上限（旧データ混在も許容しつつ極端な異常値を遮断） */
const SAVE_MAX_DECK_COUNT = 200;

/** セーブスナップショット内の1デッキあたりカード要素数の安全上限 */
const SAVE_MAX_CARDS_PER_DECK = 100;

/** LocalStorage セーブキーの必須プレフィックス */
const SAVE_SNAPSHOT_KEY_PREFIX = 'mini_card_battle_';

/** 期限切れ引継ぎコードの自動掃除（GC）実行間隔（秒）: 10分 */
const TRANSFER_GC_INTERVAL_SECONDS = 600;

/** GC 1回あたりのディレクトリ列挙上限件数（応答時間とCPU負荷を有界化） */
const TRANSFER_GC_MAX_ENUM_ENTRIES = 5000;

/** スナップショットから除外する一時・認証系メタキー */
const TRANSFER_EXCLUDED_SAVE_KEYS = [
    'mini_card_battle_device_token',
    'mini_card_battle_last_heartbeat',
    'mini_card_battle_last_write_t',
    'mini_card_battle_decks_backup',
    'mini_card_battle_active_online_session',
];

/**
 * 指定ディレクトリに HTTP 直接アクセスを 403 遮断する .htaccess が確実に配置されていることを検証・保証します。
 * コメント行を除外した実効ディレクティブ（Apache 2.4 / 2.2 双方）が揃っている場合のみ保護済みと判定し、
 * 不備がある場合は一時ファイル経由でアトミックに正規設定を書き出します。
 * 作成または検証に失敗した場合は false を返し、保護されない状態でのデータ保存・引継ぎを防止します。
 *
 * @param string $dir 対象ディレクトリパス
 * @return bool 保護用 .htaccess が有効に配置されていれば true
 */
function ensureDeniedHtaccess(string $dir): bool {
    if (!is_dir($dir)) {
        return false;
    }

    $htaccessPath = "{$dir}/.htaccess";
    if (is_file($htaccessPath) && is_readable($htaccessPath)) {
        $existingContent = @file_get_contents($htaccessPath);
        if (is_string($existingContent)) {
            $lines = preg_split('/\R/', $existingContent);
            if (is_array($lines)) {
                $hasRequireDenied = false;
                $hasDenyFromAll = false;
                foreach ($lines as $line) {
                    $trimmedLine = trim($line);
                    if ($trimmedLine === '' || $trimmedLine[0] === '#') {
                        continue;
                    }
                    if (preg_match('/^Require\s+all\s+denied$/i', $trimmedLine) === 1) {
                        $hasRequireDenied = true;
                    } elseif (preg_match('/^Deny\s+from\s+all$/i', $trimmedLine) === 1) {
                        $hasDenyFromAll = true;
                    }
                }
                if ($hasRequireDenied && $hasDenyFromAll) {
                    return true;
                }
            }
        }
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

    $tmpPath = $htaccessPath . '.tmp.' . uniqid('', true);
    $written = @file_put_contents($tmpPath, $content, LOCK_EX);
    if ($written === false || $written !== strlen($content)) {
        @unlink($tmpPath);
        return false;
    }
    if (@rename($tmpPath, $htaccessPath)) {
        return true;
    }
    @unlink($tmpPath);
    return false;
}

/**
 * 引継ぎ用セーブスナップショット保存ディレクトリ（api/saves）を取得し、
 * ディレクトリ作成および .htaccess によるアクセス遮断の配置を保証します。
 *
 * @param string|null $overrideDir テスト等で使用する差し替えディレクトリ
 * @return string|null ディレクトリ絶対パス（保護構成の保証に失敗した場合は null）
 */
function getSavesDirectory(?string $overrideDir = null): ?string {
    $dir = $overrideDir ?? (__DIR__ . '/saves');
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        return null;
    }
    if (!ensureDeniedHtaccess($dir)) {
        return null;
    }
    return $dir;
}

/**
 * ワンタイム引継ぎコード保存ディレクトリ（api/transfers）を取得し、
 * ディレクトリ作成および .htaccess によるアクセス遮断の配置を保証します。
 *
 * @param string|null $overrideDir テスト等で使用する差し替えディレクトリ
 * @return string|null ディレクトリ絶対パス（保護構成の保証に失敗した場合は null）
 */
function getTransfersDirectory(?string $overrideDir = null): ?string {
    $dir = $overrideDir ?? (__DIR__ . '/transfers');
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        return null;
    }
    if (!ensureDeniedHtaccess($dir)) {
        return null;
    }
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
 * 引継ぎ確定時の再試行識別子（claimRequestId）の形式を検証し、小文字正規化します。
 * 32〜128文字の16進数文字列のみを許可し、それ以外は空文字を返します。
 *
 * @param mixed $rawId 入力された再試行識別子
 * @return string 正規化済み再試行識別子（不正・空時は空文字）
 */
function sanitizeClaimRequestId($rawId): string {
    return sanitizeDeviceToken($rawId);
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
 * 引継ぎIDを固定数のロックバケット（bucket_00.lock 〜 bucket_63.lock）へ割り当てて排他ロックを取得します。
 * 存在しない引継ぎIDが大量に送信されてもロックファイル数が増殖しないようにし、
 * ロックファイルを削除しない安全な直列化を実現します。
 *
 * @param string $transfersDir 引継ぎコード保存ディレクトリ
 * @param string $transferId 正規化済みまたは生の引継ぎID
 * @return resource|null ロック済みファイルハンドル（取得失敗・ID不正時は null）
 */
function acquireTransferBucketLock(string $transfersDir, string $transferId) {
    $cleanId = normalizeTransferId($transferId);
    if ($cleanId === '') {
        return null;
    }
    $hashPrefix = substr(hash('sha256', $cleanId), 0, 4);
    $bucketIndex = hexdec($hashPrefix) % TRANSFER_LOCK_BUCKET_COUNT;
    $bucketKey = sprintf('bucket_%02d', $bucketIndex);
    return acquireTransferResourceLock($transfersDir, $bucketKey);
}

/**
 * acquireTransferResourceLock() / acquireTransferBucketLock() で取得した排他ロックを解放します。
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
 * rename が失敗した場合は既存ファイルへ一切手を触れず（ftruncate による切り詰めを行わず）、
 * 一時ファイルを削除して false を返すことで既存セーブデータの破損を構造的に防止します。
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

    @unlink($tmpPath);
    return false;
}

/**
 * 既存ファイルを一時ファイルへ完全書き出しした後、rename でアトミック置換してバックアップを作成します。
 * 書き込み途中で障害が発生しても既存のバックアップ先ファイル（.prev.json 等）を破壊・欠損させません。
 *
 * @param string $srcPath コピー元ファイルパス
 * @param string $dstPath コピー先（バックアップ先）ファイルパス
 * @return bool 完全に書き出し・置換できた場合は true
 */
function atomicCopyFile(string $srcPath, string $dstPath): bool {
    if (!is_file($srcPath) || !is_readable($srcPath)) {
        return false;
    }
    $bytes = @file_get_contents($srcPath);
    if ($bytes === false) {
        return false;
    }

    $tmpPath = $dstPath . '.tmp.' . uniqid('', true);
    $written = @file_put_contents($tmpPath, $bytes, LOCK_EX);
    if ($written === false || $written !== strlen($bytes)) {
        @unlink($tmpPath);
        return false;
    }

    if (@rename($tmpPath, $dstPath)) {
        return true;
    }

    @unlink($tmpPath);
    return false;
}

/**
 * 未衝突の新規引継ぎIDを排他新規作成モード（fopen 'xb': O_CREAT | O_EXCL）で原子的に予約し、
 * 引継ぎコード JSON ファイルを書き込みます。
 * 異なる UUID の同時発行が同一候補IDを生成しても、OSレベルで1プロセスのみが予約に成功し上書きを防止します。
 * また saveLock 保持中に transferLock を取得しないため、ロック順序違反（デッドロック）も発生しません。
 *
 * @param string $transfersDir 引継ぎコード保存ディレクトリ
 * @param array $recordTemplate transferId を除く引継ぎレコード配列
 * @param int $maxAttempts ID 候補生成のリトライ上限回数
 * @return array{success: bool, transferId?: string, path?: string, errorCode?: string, error?: string} 予約・保存結果
 */
function createExclusiveTransferCodeFile(string $transfersDir, array $recordTemplate, int $maxAttempts = 10): array {
    for ($attempt = 0; $attempt < $maxAttempts; $attempt++) {
        $candidate = generateRandomTransferString(TRANSFER_ID_LENGTH);
        $transferPath = "{$transfersDir}/{$candidate}.json";

        // 排他新規作成モード（'xb'）により、存在確認と予約を単一の原子的操作として実行する
        $fp = @fopen($transferPath, 'xb');
        if (!$fp) {
            continue;
        }

        $record = $recordTemplate;
        $record['transferId'] = $candidate;
        $jsonString = json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($jsonString === false) {
            @fclose($fp);
            @unlink($transferPath);
            return [
                'success' => false,
                'errorCode' => 'TRANSFER_WRITE_FAILED',
                'error' => 'Failed to encode transfer code record',
            ];
        }

        $offset = 0;
        $totalLen = strlen($jsonString);
        while ($offset < $totalLen) {
            $chunk = @fwrite($fp, substr($jsonString, $offset));
            if ($chunk === false || $chunk === 0) {
                break;
            }
            $offset += $chunk;
        }
        $flushed = @fflush($fp);
        @fclose($fp);

        if ($offset !== $totalLen || !$flushed) {
            @unlink($transferPath);
            return [
                'success' => false,
                'errorCode' => 'TRANSFER_WRITE_FAILED',
                'error' => 'Failed to store transfer code',
            ];
        }

        return [
            'success' => true,
            'transferId' => $candidate,
            'path' => $transferPath,
        ];
    }

    return [
        'success' => false,
        'errorCode' => 'CODE_GENERATION_FAILED',
        'error' => 'Failed to allocate unique transfer ID',
    ];
}

/**
 * パスワード照合失敗時の試行回数カウントアップおよび上限到達時の永続失効を一元処理します。
 * 必ずロック下で最新状態をファイルへ永続保存してから応答を決定し、保存失敗時は
 * 残り回数や失効済みを確定値として返さず一時サーバーエラーを返却します。
 * 上限到達時は revoked: true を先に永続化してからファイル削除を清掃として試行するため、
 * unlink に失敗しても次回アクセスで確実に拒否されます。
 *
 * @param string $transferPath 引継ぎコード JSON ファイルパス
 * @param array $transferRecord 現在の引継ぎコードレコード
 * @param int $maxAttempts 最大許容試行回数
 * @return array API レスポンス用エラー配列
 */
function recordTransferPasswordFailure(string $transferPath, array $transferRecord, int $maxAttempts): array {
    $safeMaxAttempts = max(1, $maxAttempts);
    $nextFailedAttempts = intval($transferRecord['failedAttempts'] ?? 0) + 1;
    $isExceeded = ($nextFailedAttempts >= $safeMaxAttempts);

    $updatedRecord = $transferRecord;
    $updatedRecord['failedAttempts'] = $isExceeded ? $safeMaxAttempts : $nextFailedAttempts;
    if ($isExceeded) {
        $updatedRecord['revoked'] = true;
        $updatedRecord['revokedAt'] = time();
    }

    // 上限到達・未到達を問わず、まず状態更新を永続保存する（失敗時は誤った残り回数・失効通知を返さない）
    if (!atomicWriteJsonFile($transferPath, $updatedRecord)) {
        return [
            'success' => false,
            'errorCode' => 'SERVER_ERROR',
            'error' => 'Failed to persist transfer attempt state',
        ];
    }

    if ($isExceeded) {
        // 失効状態は既に永続化済みのため、ファイル削除は後処理の清掃として試行する
        @unlink($transferPath);
        return [
            'success' => false,
            'errorCode' => 'ATTEMPTS_EXCEEDED',
            'error' => 'Transfer code has been revoked due to too many failed attempts',
        ];
    }

    return [
        'success' => false,
        'errorCode' => 'INVALID_CREDENTIALS',
        'remainingAttempts' => $safeMaxAttempts - $nextFailedAttempts,
        'error' => 'Invalid transfer ID or password',
    ];
}

/**
 * PHP 配列が JSON 配列相当の 0 始まり連続整数キー（リスト）であるかを判定します（PHP 7.4 互換）。
 *
 * @param array $arr 判定対象配列
 * @return bool リスト形式であれば true
 */
function isSequentialJsonList(array $arr): bool {
    $expected = 0;
    foreach ($arr as $key => $_) {
        if ($key !== $expected) {
            return false;
        }
        $expected++;
    }
    return true;
}

/**
 * セーブデータ内のカードID（旧カードIDや過去バージョンで廃止されたカードIDを含む）が
 * 安全な識別子文字列形式であるかを検証します。
 * 既存プレイヤーの端末に残存する過去バージョンの廃止カードIDによって
 * セーブ全体の保存が拒否される事故を防ぐため、現行マスタ外のIDも安全な文字列形式であれば許容します。
 *
 * @param mixed $rawCardId 検証対象のカードID
 * @return bool 安全なカードID形式であれば true
 */
function isValidSaveCardIdFormat($rawCardId): bool {
    return is_string($rawCardId) && preg_match('/^[a-zA-Z0-9_\-]{1,64}$/', $rawCardId) === 1;
}

/**
 * 既知のセーブデータキー（インベントリ・デッキ・解放要素・ポイント等）の構造と整合性を検証します。
 * 壊れた JSON 文字列や配列／オブジェクトの構造破損など、正常なサーバーセーブを破壊する恐れがあるデータのみを確実に拒否し、
 * 過去バージョン由来の廃止カードID・旧デッキ形式（文字列とオブジェクト混在）・空文字／null 等の既存互換データは
 * 誤拒否せず安全に保護・保存します。
 *
 * @param array<string, string> $saveData 基本検証済みのセーブデータ連想配列
 * @return array{valid: bool, error: string|null} 検証結果
 */
function validateKnownSaveEntries(array $saveData): array {
    // 1. 所持カード（インベントリ）の検証: 正常な JSON オブジェクトであり、各枚数が妥当な数値であること
    //    空文字・"null" は既存端末の未設定値として許容し、スナップショット全体の誤拒否を防止する
    if (isset($saveData['mini_card_battle_inventory'])) {
        $rawInv = trim($saveData['mini_card_battle_inventory']);
        if ($rawInv !== '' && $rawInv !== 'null') {
            if (strlen($rawInv) < 2 || $rawInv[0] !== '{' || $rawInv[strlen($rawInv) - 1] !== '}') {
                return ['valid' => false, 'error' => 'Invalid inventory JSON object'];
            }
            $decodedInv = json_decode($rawInv, true);
            if (json_last_error() !== JSON_ERROR_NONE || !is_array($decodedInv)) {
                return ['valid' => false, 'error' => 'Corrupted inventory JSON'];
            }
            foreach ($decodedInv as $cardId => $count) {
                if (!is_string($cardId) && !is_int($cardId)) {
                    return ['valid' => false, 'error' => 'Invalid card ID type in inventory'];
                }
                if (!isValidSaveCardIdFormat((string) $cardId)) {
                    return ['valid' => false, 'error' => 'Invalid card ID format in inventory'];
                }
                if ($count === null) {
                    continue;
                }
                if (is_bool($count) || is_array($count)) {
                    return ['valid' => false, 'error' => 'Invalid card count type in inventory'];
                }
                if (!is_numeric($count)) {
                    return ['valid' => false, 'error' => 'Invalid card count value in inventory'];
                }
                $numCount = (float) $count;
                if (!is_finite($numCount) || $numCount < 0 || $numCount > SAVE_INVENTORY_MAX_CARD_COUNT) {
                    return ['valid' => false, 'error' => 'Inventory card count out of range'];
                }
            }
        }
    }

    // 2. 登録デッキ配列（文字列IDと {id, isPremium, isShine} 混在形式対応）の検証
    //    オブジェクト保持モードでデコードし、cards: {}（空オブジェクト）と cards: []（空配列）を厳密に区別する
    if (isset($saveData['mini_card_battle_decks'])) {
        $rawDecks = trim($saveData['mini_card_battle_decks']);
        if ($rawDecks !== '' && $rawDecks !== 'null') {
            if (strlen($rawDecks) < 2 || $rawDecks[0] !== '[' || $rawDecks[strlen($rawDecks) - 1] !== ']') {
                return ['valid' => false, 'error' => 'Invalid decks JSON array'];
            }
            $decodedDecks = json_decode($rawDecks, false);
            if (json_last_error() !== JSON_ERROR_NONE || !is_array($decodedDecks)) {
                return ['valid' => false, 'error' => 'Corrupted decks JSON'];
            }
            if (count($decodedDecks) > SAVE_MAX_DECK_COUNT) {
                return ['valid' => false, 'error' => 'Too many decks in save data'];
            }
            foreach ($decodedDecks as $deck) {
                if (!($deck instanceof \stdClass)) {
                    return ['valid' => false, 'error' => 'Invalid deck entry structure'];
                }
                if (
                    !property_exists($deck, 'cards')
                    || !is_array($deck->cards)
                    || count($deck->cards) > SAVE_MAX_CARDS_PER_DECK
                ) {
                    return ['valid' => false, 'error' => 'Invalid deck cards list'];
                }
                foreach ($deck->cards as $cardItem) {
                    if (is_string($cardItem)) {
                        if (!isValidSaveCardIdFormat($cardItem)) {
                            return ['valid' => false, 'error' => 'Invalid card ID format in deck'];
                        }
                    } elseif ($cardItem instanceof \stdClass) {
                        if (!property_exists($cardItem, 'id') || !isValidSaveCardIdFormat($cardItem->id)) {
                            return ['valid' => false, 'error' => 'Invalid card object in deck'];
                        }
                    } else {
                        return ['valid' => false, 'error' => 'Invalid card entry type in deck'];
                    }
                }
                if (property_exists($deck, 'leaderId') && $deck->leaderId !== null && !is_string($deck->leaderId)) {
                    return ['valid' => false, 'error' => 'Invalid leaderId type in deck'];
                }
                if (property_exists($deck, 'name') && $deck->name !== null && !is_string($deck->name) && !is_numeric($deck->name)) {
                    return ['valid' => false, 'error' => 'Invalid deck name type'];
                }
                foreach (['premiumCards', 'shineCards'] as $cardListField) {
                    if (!property_exists($deck, $cardListField) || $deck->$cardListField === null) {
                        continue;
                    }
                    if (!is_array($deck->$cardListField)) {
                        return ['valid' => false, 'error' => "Invalid {$cardListField} list in deck"];
                    }
                }
                // 特殊デッキ配列（0〜10枚、旧セーブデータでは未定義・null のため存在時のみ緩やかに構造検証）
                if (property_exists($deck, 'specialCards') && $deck->specialCards !== null) {
                    if (
                        !is_array($deck->specialCards)
                        || count($deck->specialCards) > SAVE_MAX_CARDS_PER_DECK
                    ) {
                        return ['valid' => false, 'error' => 'Invalid specialCards list in deck'];
                    }
                    foreach ($deck->specialCards as $specialCardItem) {
                        if (is_string($specialCardItem)) {
                            if (!isValidSaveCardIdFormat($specialCardItem)) {
                                return ['valid' => false, 'error' => 'Invalid card ID format in specialCards'];
                            }
                        } elseif ($specialCardItem instanceof \stdClass) {
                            if (!property_exists($specialCardItem, 'id') || !isValidSaveCardIdFormat($specialCardItem->id)) {
                                return ['valid' => false, 'error' => 'Invalid card object in specialCards'];
                            }
                        } else {
                            return ['valid' => false, 'error' => 'Invalid card entry type in specialCards'];
                        }
                    }
                }
            }
        }
    }

    // 3. プレミアム・シャイン・解放要素ID配列の JSON 配列構造検証（空文字・"null" は未設定扱いとして許容）
    $arrayListKeys = [
        'mini_card_battle_unlocked_premium',
        'mini_card_battle_unlocked_premium_cards',
        'mini_card_battle_premium_cards',
        'mini_card_battle_shine_cards',
        'mini_card_battle_unlocked_shine_cards',
        'mini_card_battle_unlocked_skins',
        'mini_card_battle_unlocked_icons',
        'mini_card_battle_owned_playmats',
        'mini_card_battle_unlocked_characters',
        'mini_card_battle_unlocked_stages',
        'mini_card_battle_unlocked_battle_passes',
    ];
    foreach ($arrayListKeys as $key) {
        if (!isset($saveData[$key])) {
            continue;
        }
        // 旧データにゼロ幅スペースが混入しているケース（stages.js 既存対策）にも対応して構文検証する
        $cleanedList = preg_replace('/[\x{200B}-\x{200D}\x{FEFF}]/u', '', $saveData[$key]);
        $rawList = trim(is_string($cleanedList) ? $cleanedList : $saveData[$key]);
        if ($rawList === '' || $rawList === 'null') {
            continue;
        }
        if (strlen($rawList) < 2 || $rawList[0] !== '[' || $rawList[strlen($rawList) - 1] !== ']') {
            return ['valid' => false, 'error' => "Invalid JSON array for {$key}"];
        }
        $decoded = json_decode($rawList, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded) || !isSequentialJsonList($decoded)) {
            return ['valid' => false, 'error' => "Corrupted JSON array for {$key}"];
        }
        foreach ($decoded as $item) {
            if ($item !== null && !is_scalar($item)) {
                return ['valid' => false, 'error' => "Invalid entry type in {$key}"];
            }
        }
    }

    // 4. 既知の数値ポイント・カウント系キーの形式・範囲検証
    $numericKeys = [
        'mini_card_battle_challenge_points',
        'mini_card_battle_challenge_total_points',
        'mini_card_battle_tournament_points',
        'mini_card_battle_tournament_total_points',
        'mini_card_battle_defense_points',
        'mini_card_battle_defense_total_points',
        'mini_card_battle_defense_wins',
        'mini_card_battle_fortune_points',
        'mini_card_battle_fortune_total_points',
        'mini_card_battle_high_difficulty_points',
        'mini_card_battle_high_difficulty_total_points',
        'mini_card_battle_common_points',
        'mini_card_battle_common_total_points',
        'mini_card_battle_defense_converted_points',
        'mini_card_battle_challenge_converted_points',
        'mini_card_battle_tournament_converted_points',
        'mini_card_battle_high_difficulty_converted_points',
        'mini_card_battle_shine_tickets',
        'mini_card_battle_dungeon_max_streak',
        'mini_card_battle_quick_rating',
    ];
    $bpPointsPrefix = 'mini_card_battle_battle_pass_points_';
    $bpPointsPrefixLen = strlen($bpPointsPrefix);

    foreach ($saveData as $key => $val) {
        if (in_array($key, $numericKeys, true) || strncmp($key, $bpPointsPrefix, $bpPointsPrefixLen) === 0) {
            $trimmed = trim($val);
            if ($trimmed === '' || $trimmed === 'null') {
                continue;
            }
            if (!is_numeric($trimmed)) {
                return ['valid' => false, 'error' => "Invalid numeric value for {$key}"];
            }
            $numVal = (float) $trimmed;
            if (!is_finite($numVal) || $numVal < 0 || $numVal > SAVE_MAX_NUMERIC_VALUE) {
                return ['valid' => false, 'error' => "Numeric value out of range for {$key}"];
            }
        }
    }

    // 5. その他既知のJSON構造キーの構文検証（空文字・"null" は未設定扱いとして許容）
    $jsonStructKeys = [
        'mini_card_battle_high_difficulty_cleared',
        'mini_card_battle_dungeon_save',
        'mini_card_battle_story_save',
        'mini_card_battle_tournament_save',
        'mini_card_battle_daily_missions',
        'mini_card_battle_tutorial_progress',
    ];
    foreach ($jsonStructKeys as $key) {
        if (!isset($saveData[$key])) {
            continue;
        }
        $trimmed = trim($saveData[$key]);
        if ($trimmed === '' || $trimmed === 'null') {
            continue;
        }
        $decoded = json_decode($trimmed, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
            return ['valid' => false, 'error' => "Corrupted JSON structure for {$key}"];
        }
    }

    return ['valid' => true, 'error' => null];
}

/**
 * クライアントから送信された LocalStorage スナップショット（save_data）を厳格に検証・サニタイズします。
 * $enforcedUuid が指定された場合はサーバー側で設定する mini_card_battle_uuid を含めた最終スナップショットに対して
 * キー数上限・バイト上限および既知キーの内容検証を適用し、発行時と復元時の判定不一致を防ぎます。
 *
 * @param mixed $rawSaveData 入力された連想配列（key => string）
 * @param string|null $enforcedUuid サーバー側で強制設定する正規化対象 UUID（省略時は入力のまま検証）
 * @return array{valid: bool, data: array, error: string|null} 検証結果
 */
function sanitizeSaveSnapshot($rawSaveData, ?string $enforcedUuid = null): array {
    if (!is_array($rawSaveData)) {
        return ['valid' => false, 'data' => [], 'error' => 'Invalid save data format'];
    }

    $cleanEnforcedUuid = '';
    if ($enforcedUuid !== null) {
        $cleanEnforcedUuid = sanitizeTransferUuid($enforcedUuid);
        if ($cleanEnforcedUuid === '') {
            return ['valid' => false, 'data' => [], 'error' => 'Invalid UUID'];
        }
    }

    // 過剰な配列長によるメモリ・CPU浪費を早期遮断する（除外キー分を考慮した余裕幅）
    if (count($rawSaveData) > SAVE_SNAPSHOT_MAX_KEYS + count(TRANSFER_EXCLUDED_SAVE_KEYS) + 16) {
        return ['valid' => false, 'data' => [], 'error' => 'Too many save data entries'];
    }

    $sanitized = [];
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

        $sanitized[$key] = is_bool($value) ? ($value ? 'true' : 'false') : (string) $value;
    }

    if (empty($sanitized)) {
        return ['valid' => false, 'data' => [], 'error' => 'Empty save data'];
    }

    // サーバー側の正規 UUID を反映した最終スナップショットに対して件数・バイト上限を一貫適用する
    if ($cleanEnforcedUuid !== '') {
        $sanitized['mini_card_battle_uuid'] = $cleanEnforcedUuid;
    }

    if (count($sanitized) > SAVE_SNAPSHOT_MAX_KEYS) {
        return ['valid' => false, 'data' => [], 'error' => 'Too many save data entries'];
    }

    $totalBytes = 0;
    foreach ($sanitized as $finalKey => $finalVal) {
        $totalBytes += strlen($finalKey) + strlen($finalVal);
        if ($totalBytes > SAVE_SNAPSHOT_MAX_BYTES) {
            return ['valid' => false, 'data' => [], 'error' => 'Save data exceeds maximum allowed size'];
        }
    }

    $contentCheck = validateKnownSaveEntries($sanitized);
    if (!$contentCheck['valid']) {
        return [
            'valid' => false,
            'data' => [],
            'error' => $contentCheck['error'] ?? 'Invalid save data content',
        ];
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
 * $onAuthorized が指定された場合は、本人確認が完了した同一の saveLock 排他区間内で実行するため、
 * 旧端末による公開プロフィール（api/decks/players/{uuid}.json）への後追い書き戻しを構造的に防止します。
 * また戻り値に明示的な authVerified フラグを含め、本人確認未完了（破損・ロック失敗等）と
 * 本人確認後のスナップショット書き込み失敗を明確に区別します。
 *
 * @param string $uuid プレイヤー UUID
 * @param string|null $clientToken クライアント保持の device_token
 * @param mixed $rawSaveData クライアント送信の save_data（null の場合は検証のみ実施）
 * @param string $fallbackName プレイヤー名フォールバック
 * @param string|null $savesDir 保存ディレクトリ（省略時は api/saves）
 * @param callable|null $onAuthorized 本人確認完了後に同一 saveLock 区間内で実行するコールバック
 * @return array{
 *   status: string,
 *   authVerified: bool,
 *   transferGeneration?: int,
 *   updatedAt?: int,
 *   summary?: array|null,
 *   saveSkipped?: bool,
 *   callbackResult?: mixed,
 *   errorCode?: string,
 *   error?: string
 * }
 */
function syncPlayerSaveSnapshot(
    string $uuid,
    ?string $clientToken,
    $rawSaveData,
    string $fallbackName = 'プレイヤー',
    ?string $savesDir = null,
    ?callable $onAuthorized = null
): array {
    $cleanUuid = sanitizeTransferUuid($uuid);
    if ($cleanUuid === '') {
        return [
            'status' => 'error',
            'authVerified' => false,
            'errorCode' => 'INVALID_UUID',
            'error' => 'Invalid UUID',
        ];
    }

    $providedToken = sanitizeDeviceToken($clientToken);

    $dir = getSavesDirectory($savesDir);
    if ($dir === null) {
        return [
            'status' => 'error',
            'authVerified' => false,
            'errorCode' => 'STORAGE_PROTECTION_FAILED',
            'error' => 'Failed to initialize protected save directory',
        ];
    }

    $lock = acquireTransferResourceLock($dir, $cleanUuid);
    if (!$lock) {
        return [
            'status' => 'error',
            'authVerified' => false,
            'errorCode' => 'LOCK_FAILED',
            'error' => 'Failed to acquire save lock',
        ];
    }

    try {
        $savePath = "{$dir}/{$cleanUuid}.json";
        $prevPath = "{$dir}/{$cleanUuid}.prev.json";
        $loaded = loadJsonFileForUpdate($savePath);

        // 既存ファイル破損時は本人確認不能とみなし、絶対に初期値上書きや後続更新を行わない
        if ($loaded['status'] === 'corrupted') {
            return [
                'status' => 'corrupted',
                'authVerified' => false,
                'errorCode' => 'CORRUPTED_SAVE',
                'error' => 'Save snapshot file is corrupted',
            ];
        }

        $existing = $loaded['data'];

        // 既存レコードが存在する場合は、save_data の有無に関わらず厳格にトークン完全一致を検証する
        if ($existing !== null) {
            $authStatus = evaluateDeviceTokenAuth($existing, $providedToken);
            if ($authStatus === 'transferred') {
                return [
                    'status' => 'transferred',
                    'authVerified' => false,
                    'errorCode' => 'TRANSFERRED',
                    'error' => 'Account has been transferred to another device',
                ];
            }
            if ($authStatus !== 'ok') {
                return [
                    'status' => 'auth_failed',
                    'authVerified' => false,
                    'errorCode' => 'AUTH_FAILED',
                    'error' => 'Invalid device token',
                ];
            }
        } elseif ($rawSaveData !== null && $providedToken === '') {
            // 新規スナップショット登録時は有効なクライアント生成 device_token の提示を必須とする
            return [
                'status' => 'auth_failed',
                'authVerified' => false,
                'errorCode' => 'AUTH_FAILED',
                'error' => 'Missing or invalid device token',
            ];
        }

        // ここまで通過した時点で本人確認は完了（authVerified = true）
        $result = null;

        if ($rawSaveData === null) {
            // save_data が送信されていない場合（旧クライアント互換・差分なしハートビート）
            if ($existing !== null) {
                $result = [
                    'status' => 'ok',
                    'authVerified' => true,
                    'transferGeneration' => intval($existing['transferGeneration'] ?? 1),
                    'updatedAt' => intval($existing['updatedAt'] ?? time()),
                    'summary' => is_array($existing['summary'] ?? null) ? $existing['summary'] : null,
                    'saveSkipped' => true,
                ];
            } else {
                $result = [
                    'status' => 'ok',
                    'authVerified' => true,
                    'saveSkipped' => true,
                ];
            }
        } else {
            // サーバー設定 UUID を含めた最終スナップショットに対する厳格サニタイズと内容検証
            $sanitizedResult = sanitizeSaveSnapshot($rawSaveData, $cleanUuid);
            if (!$sanitizedResult['valid']) {
                $result = [
                    'status' => 'error',
                    'authVerified' => true,
                    'saveSkipped' => true,
                    'errorCode' => 'INVALID_SAVE_DATA',
                    'error' => $sanitizedResult['error'] ?? 'Invalid save data',
                ];
            } else {
                $cleanSaveData = $sanitizedResult['data'];

                // 空データによる既存健全スナップショットの誤上書き防止ガード
                if (
                    $existing !== null
                    && is_array($existing['saveData'] ?? null)
                    && hasSubstantialSaveContent($existing['saveData'])
                    && !hasSubstantialSaveContent($cleanSaveData)
                ) {
                    $result = [
                        'status' => 'ok',
                        'authVerified' => true,
                        'transferGeneration' => intval($existing['transferGeneration'] ?? 1),
                        'updatedAt' => intval($existing['updatedAt'] ?? time()),
                        'summary' => is_array($existing['summary'] ?? null) ? $existing['summary'] : null,
                        'saveSkipped' => true,
                    ];
                } else {
                    $now = time();
                    $deviceToken = $existing !== null
                        ? sanitizeDeviceToken($existing['deviceToken'] ?? '')
                        : $providedToken;
                    $generation = $existing !== null ? max(1, intval($existing['transferGeneration'] ?? 1)) : 1;
                    $activeTransferId = $existing !== null ? ($existing['activeTransferId'] ?? null) : null;
                    $summary = buildSaveSummary($cleanSaveData, $fallbackName);

                    // 新端末から通常セーブ同期が届いた時点で引継ぎ確定の応答は到達済みのため lastClaimed は保持しない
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

                    // 既存正常ファイルが存在する場合は直前1世代バックアップ（.prev.json）をアトミック退避
                    if ($existing !== null && file_exists($savePath)) {
                        atomicCopyFile($savePath, $prevPath);
                    }

                    if (!atomicWriteJsonFile($savePath, $nextRecord)) {
                        $result = [
                            'status' => 'error',
                            'authVerified' => true,
                            'saveSkipped' => true,
                            'errorCode' => 'SAVE_WRITE_FAILED',
                            'error' => 'Failed to save snapshot',
                        ];
                    } else {
                        $result = [
                            'status' => 'ok',
                            'authVerified' => true,
                            'transferGeneration' => $generation,
                            'updatedAt' => $now,
                            'summary' => $summary,
                            'saveSkipped' => false,
                        ];
                    }
                }
            }
        }

        // 本人確認完了後、同一の saveLock 排他区間内で後続コールバック（公開プロフィール更新等）を実行する
        // ロック順序は常に transferLock -> saveLock -> playerLock となりデッドロックしない
        if ($onAuthorized !== null) {
            $result['callbackResult'] = $onAuthorized($result);
        }

        return $result;
    } finally {
        releaseTransferResourceLock($lock);
    }
}

/**
 * 指定された引継ぎコード JSON ファイルを、固定バケットロックで直列化した上で安全に削除します。
 * 削除前にレコードを再読込し、期待 UUID が指定されている場合は一致を確認した上で JSON のみを削除します。
 * ロックファイル（bucket_XX.lock）は共有リソースのため絶対に削除しません。
 *
 * @param string $transferId 正規化済み引継ぎID
 * @param string|null $transfersDir 保存ディレクトリ（省略時は api/transfers）
 * @param string|null $expectedUuid 削除対象の所有者 UUID（指定時は一致するレコードのみ削除）
 * @return void
 */
function deleteTransferCodeFile(string $transferId, ?string $transfersDir = null, ?string $expectedUuid = null): void {
    $cleanId = normalizeTransferId($transferId);
    if ($cleanId === '') {
        return;
    }
    $dir = getTransfersDirectory($transfersDir);
    if ($dir === null) {
        return;
    }

    $cleanExpectedUuid = $expectedUuid !== null ? sanitizeTransferUuid($expectedUuid) : '';
    $lock = acquireTransferBucketLock($dir, $cleanId);
    if (!$lock) {
        return;
    }

    try {
        $jsonPath = "{$dir}/{$cleanId}.json";
        $loaded = loadJsonFileForUpdate($jsonPath);
        if ($loaded['status'] === 'new') {
            return;
        }
        if (
            $cleanExpectedUuid !== ''
            && $loaded['status'] === 'loaded'
            && is_array($loaded['data'])
            && sanitizeTransferUuid($loaded['data']['uuid'] ?? '') !== $cleanExpectedUuid
        ) {
            // 別アカウントのレコードが配置されていた場合は誤削除しない
            return;
        }
        if (file_exists($jsonPath)) {
            @unlink($jsonPath);
        }
    } finally {
        releaseTransferResourceLock($lock);
    }
}

/**
 * 期限切れの引継ぎコードファイルをスロットル付き・走査位置カーソル引き継ぎ方式で自動掃除（GC）します。
 * - .gc_state.json に前回実行時刻と走査カーソル（最後に検査したファイル名）を保存し、
 *   先頭件数が有効なまま残っていても後続ファイルへ確実に到達・周回します。
 * - 削除候補は固定バケットロックを取得してからレコードを再読込し、期限切れを再確認した上で
 *   JSON ファイルのみを削除します（ロックファイルは絶対に削除しません）。
 *
 * @param string|null $transfersDir 保存ディレクトリ（省略時は api/transfers）
 * @param int $maxScan 1回の掃除で走査する最大ファイル数
 * @return void
 */
function cleanupExpiredTransferFiles(?string $transfersDir = null, int $maxScan = 100): void {
    $dir = getTransfersDirectory($transfersDir);
    if ($dir === null) {
        return;
    }

    $safeMaxScan = max(1, $maxScan);
    $now = time();
    $statePath = "{$dir}/.gc_state.json";
    $gcLock = acquireTransferResourceLock($dir, '_gc_meta');
    if (!$gcLock) {
        return;
    }

    $batchFiles = [];
    try {
        $lastRun = 0;
        $cursor = '';
        $stateLoaded = loadJsonFileForUpdate($statePath);
        if ($stateLoaded['status'] === 'loaded' && is_array($stateLoaded['data'])) {
            $lastRun = intval($stateLoaded['data']['lastRun'] ?? 0);
            $cursor = is_string($stateLoaded['data']['cursor'] ?? null) ? $stateLoaded['data']['cursor'] : '';
        }

        if ($lastRun > 0 && ($now - $lastRun) < TRANSFER_GC_INTERVAL_SECONDS) {
            return;
        }

        $dh = @opendir($dir);
        if (!$dh) {
            return;
        }

        $idPattern = '/^[' . TRANSFER_CODE_ALPHABET . ']{' . TRANSFER_ID_LENGTH . '}\.json$/';
        // メモリ消費を最大 $safeMaxScan 件に制限する固定サイズ最大ヒープで辞書順先頭候補のみ保持し、
        // さらに総列挙件数にも上限を設けて応答遅延を防止する
        $afterHeap = new \SplMaxHeap();
        $fromStartHeap = new \SplMaxHeap();
        $hasMoreAfter = false;
        $hasMoreFromStart = false;
        $enumeratedCount = 0;

        while (($entry = readdir($dh)) !== false) {
            $enumeratedCount++;
            if ($enumeratedCount > TRANSFER_GC_MAX_ENUM_ENTRIES) {
                $hasMoreAfter = true;
                $hasMoreFromStart = true;
                break;
            }
            if (preg_match($idPattern, $entry) !== 1) {
                continue;
            }
            if ($cursor !== '' && strcmp($entry, $cursor) > 0) {
                if ($afterHeap->count() < $safeMaxScan) {
                    $afterHeap->insert($entry);
                } else {
                    $hasMoreAfter = true;
                    if (strcmp($entry, $afterHeap->top()) < 0) {
                        $afterHeap->extract();
                        $afterHeap->insert($entry);
                    }
                }
            } else {
                if ($fromStartHeap->count() < $safeMaxScan) {
                    $fromStartHeap->insert($entry);
                } else {
                    $hasMoreFromStart = true;
                    if (strcmp($entry, $fromStartHeap->top()) < 0) {
                        $fromStartHeap->extract();
                        $fromStartHeap->insert($entry);
                    }
                }
            }
        }
        closedir($dh);

        $nextCursor = '';
        if ($afterHeap->count() > 0) {
            $desc = [];
            while (!$afterHeap->isEmpty()) {
                $desc[] = $afterHeap->extract();
            }
            $batchFiles = array_reverse($desc);
            // 後続にまだ未走査ファイルが残っていれば最後のファイル名をカーソル保存、末尾到達なら先頭へ周回
            $nextCursor = $hasMoreAfter
                ? $batchFiles[count($batchFiles) - 1]
                : '';
        } elseif ($fromStartHeap->count() > 0) {
            $desc = [];
            while (!$fromStartHeap->isEmpty()) {
                $desc[] = $fromStartHeap->extract();
            }
            $batchFiles = array_reverse($desc);
            $nextCursor = $hasMoreFromStart
                ? $batchFiles[count($batchFiles) - 1]
                : '';
        }

        atomicWriteJsonFile($statePath, [
            'lastRun' => $now,
            'cursor' => $nextCursor,
        ]);
    } finally {
        releaseTransferResourceLock($gcLock);
    }

    // 各候補を検査し、期限切れ候補のみバケットロック取得後に再確認して JSON のみを削除する
    foreach ($batchFiles as $entry) {
        $filePath = "{$dir}/{$entry}";
        $content = @file_get_contents($filePath);
        if ($content === false || $content === '') {
            continue;
        }
        $decoded = json_decode($content, true);
        if (!is_array($decoded)) {
            continue;
        }
        $expiresAt = intval($decoded['expiresAt'] ?? 0);
        if ($expiresAt <= 0 || $expiresAt > $now) {
            continue;
        }

        $transferId = substr($entry, 0, TRANSFER_ID_LENGTH);
        $bucketLock = acquireTransferBucketLock($dir, $transferId);
        if (!$bucketLock) {
            continue;
        }
        try {
            $reloaded = loadJsonFileForUpdate($filePath);
            if ($reloaded['status'] !== 'loaded' || !is_array($reloaded['data'])) {
                continue;
            }
            $reloadedExpiresAt = intval($reloaded['data']['expiresAt'] ?? 0);
            if ($reloadedExpiresAt > 0 && $reloadedExpiresAt <= time()) {
                @unlink($filePath);
            }
        } finally {
            releaseTransferResourceLock($bucketLock);
        }
    }
}
