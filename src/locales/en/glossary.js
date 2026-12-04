/**
 * Mini Card Battle - 英語版用語集辞書（遅延ロードエントリ）
 *
 * 英語モードで用語集画面を開く際のみ `src/i18n/glossaryLoader.js` から
 * 動的 `import()` で遅延ロードされる独立チャンクです。
 */
import glossaryEn from './glossary.json' with { type: 'json' };

export default glossaryEn;
