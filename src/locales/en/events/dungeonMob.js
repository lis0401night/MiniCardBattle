/**
 * Mini Card Battle - 英語版試練の宮殿（モブ敵台詞）辞書（遅延ロードエントリ）
 *
 * 英語モードで該当モード・イベントを開始する際のみ `src/i18n/eventDialoguesLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import dialogueData from './dungeonMob.json' with { type: 'json' };

export default dialogueData;
