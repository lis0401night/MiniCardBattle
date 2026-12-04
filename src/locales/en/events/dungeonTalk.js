/**
 * Mini Card Battle - 英語版試練の宮殿（リーダー会話）辞書（遅延ロードエントリ）
 *
 * 英語モードで該当モード・イベントを開始する際のみ `src/i18n/eventDialoguesLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import dialogueData from './dungeonTalk.json' with { type: 'json' };

export default dialogueData;
