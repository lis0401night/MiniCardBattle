<?php
/**
 * Mini Card Battle - Save News API
 *
 * 管理画面などから送信されたお知らせデータ（日英二言語フィールド対応）を
 * 排他ロックおよび一時ファイル経由のアトミック置換により安全に news.json へ保存します。
 *
 * @method POST
 * @param array $news 更新するニュースデータの配列
 * @return json 処理結果(success: true/false, message: string)
 */
header('Content-Type: application/json; charset=utf-8');

// POSTリクエストのみ受け付ける
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'message' => 'Invalid request method.']);
    exit;
}

// JSONデータを受け取る
$json = file_get_contents('php://input');
$data = json_decode($json, true);

if (!is_array($data) || !isset($data['news']) || !is_array($data['news'])) {
    echo json_encode(['success' => false, 'message' => 'Invalid data format.']);
    exit;
}

/**
 * ニュース1件の項目型を安全に正規化する（日英任意フィールドおよび既存属性の後方互換を維持）。
 *
 * @param mixed $item 入力ニュースエントリ
 * @return array|null 正規化済み配列、不正なエントリの場合は null
 */
function sanitizeNewsItem($item): ?array {
    if (!is_array($item) || !isset($item['id']) || !is_numeric($item['id'])) {
        return null;
    }

    $normalized = $item;
    $normalized['id'] = (int) $item['id'];
    if ($normalized['id'] <= 0) {
        return null;
    }

    $stringFields = [
        'title',
        'title_en',
        'date',
        'startDate',
        'endDate',
        'content',
        'content_en',
        'color1',
        'color2',
        'icon',
        'imageUrl',
        'shortcut',
    ];
    foreach ($stringFields as $field) {
        if (array_key_exists($field, $item)) {
            $normalized[$field] = is_string($item[$field]) ? $item[$field] : '';
        }
    }
    $normalized['isActive'] = isset($item['isActive']) ? (bool) $item['isActive'] : false;

    return $normalized;
}

$sanitizedNews = [];
foreach ($data['news'] as $entry) {
    $clean = sanitizeNewsItem($entry);
    if ($clean === null) {
        echo json_encode(['success' => false, 'message' => 'Invalid news item detected.']);
        exit;
    }
    $sanitizedNews[] = $clean;
}

$encoded = json_encode($sanitizedNews, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
if ($encoded === false) {
    echo json_encode(['success' => false, 'message' => 'Failed to encode news data.']);
    exit;
}

$file = __DIR__ . '/news.json';
$lockFile = __DIR__ . '/.news.lock';
$lockHandle = fopen($lockFile, 'c');

if ($lockHandle === false || !flock($lockHandle, LOCK_EX)) {
    if ($lockHandle !== false) {
        fclose($lockHandle);
    }
    echo json_encode(['success' => false, 'message' => 'Failed to acquire save lock.']);
    exit;
}

$saved = false;
$tmpFile = $file . '.tmp.' . bin2hex(random_bytes(6));

try {
    if (file_put_contents($tmpFile, $encoded, LOCK_EX) !== false) {
        if (rename($tmpFile, $file)) {
            $saved = true;
        }
    }
} finally {
    if (!$saved && file_exists($tmpFile)) {
        @unlink($tmpFile);
    }
    flock($lockHandle, LOCK_UN);
    fclose($lockHandle);
}

if ($saved) {
    echo json_encode(['success' => true, 'message' => 'News saved successfully.']);
} else {
    echo json_encode(['success' => false, 'message' => 'Failed to save news.']);
}
