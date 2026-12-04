/**
 * Mini Card Battle - 英語版夢幻の闘技祭（大会会話・司会者実況）辞書（遅延ロードエントリ）
 *
 * 英語モードで該当モード・イベントを開始する際のみ `src/i18n/eventDialoguesLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import dialogueData from './tournament.json' with { type: 'json' };

export default dialogueData;
