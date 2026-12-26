/**
 * Mini Card Battle - Card Keyword Master Definitions
 * カード検索・スキル対象判定で使用する言語非依存キーワード定義
 */

/**
 * 言語非依存のカードキーワード内部ID定数
 * @type {Readonly<{MERCENARY: string, ELEMENTAL: string, DRAGON: string, GOLEM: string}>}
 */
export const CARD_KEYWORD_IDS = Object.freeze({
  MERCENARY: 'mercenary',
  ELEMENTAL: 'elemental',
  DRAGON: 'dragon',
  GOLEM: 'golem',
});

/**
 * 日本語・英語・内部IDの各表記を正本キーワードIDへ正規化するための対応表
 * @type {Readonly<Record<string, string>>}
 */
const KEYWORD_ALIAS_MAP = Object.freeze({
  mercenary: CARD_KEYWORD_IDS.MERCENARY,
  傭兵: CARD_KEYWORD_IDS.MERCENARY,
  elemental: CARD_KEYWORD_IDS.ELEMENTAL,
  精霊: CARD_KEYWORD_IDS.ELEMENTAL,
  dragon: CARD_KEYWORD_IDS.DRAGON,
  ドラゴン: CARD_KEYWORD_IDS.DRAGON,
  golem: CARD_KEYWORD_IDS.GOLEM,
  ゴーレム: CARD_KEYWORD_IDS.GOLEM,
});

/**
 * 正規化済み正本キーワードIDの集合
 * @type {ReadonlySet<string>}
 */
const CANONICAL_KEYWORD_SET = new Set(Object.values(CARD_KEYWORD_IDS));

/**
 * 任意のキーワード表記（日本語・英語・内部ID）を言語非依存の内部キーワードIDへ正規化する。
 * 未知のキーワードの場合は前後の空白を取り除いた元の文字列をそのまま返す。
 *
 * @param {string|null|undefined} rawKeyword - 正規化対象のキーワード文字列
 * @returns {string} 正規化後のキーワードID（空・非文字列の場合は空文字）
 */
export function normalizeCardKeywordId(rawKeyword) {
  if (typeof rawKeyword !== 'string') return '';
  const trimmed = rawKeyword.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  return KEYWORD_ALIAS_MAP[trimmed] || KEYWORD_ALIAS_MAP[lower] || trimmed;
}

/**
 * 指定されたキーワードIDが正本マスタに登録済みの言語非依存キーワードかどうかを判定する。
 *
 * @param {string|null|undefined} keywordId - 判定対象のキーワードID
 * @returns {boolean} 登録済みの正本キーワードIDであれば true
 */
export function isCanonicalCardKeywordId(keywordId) {
  if (typeof keywordId !== 'string') return false;
  return CANONICAL_KEYWORD_SET.has(keywordId);
}
