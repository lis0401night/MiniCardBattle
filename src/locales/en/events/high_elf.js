/**
 * Mini Card Battle - 英語版高難易度イベント（流浪の射手 リナ）辞書（遅延ロードエントリ）
 *
 * 英語モードで該当モード・イベントを開始する際のみ `src/i18n/eventDialoguesLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import dialogueData from './high_elf.json' with { type: 'json' };

export default dialogueData;
