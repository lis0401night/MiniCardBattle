/**
 * Mini Card Battle - 英語版運命の邂逅（紅蓮の翼 アンジェ）辞書（遅延ロードエントリ）
 *
 * 英語モードで該当モード・イベントを開始する際のみ `src/i18n/eventDialoguesLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import dialogueData from './fortune_valkyria.json' with { type: 'json' };

export default dialogueData;
