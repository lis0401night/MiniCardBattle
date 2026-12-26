/**
 * Mini Card Battle - Awakening Material Condition Utilities
 *
 * 「覚醒（awakening）」能力および「進化（evolve）」能力で使用する
 * 素材条件の正規化・完全一致判定（二部マッチング）・日英表示ラベル・説明セグメント生成を一元管理します。
 * 循環インポートを防ぐため、外部ユーティリティ（matchesCardId / matchesCardKeyword / hasSkill / i18n解決関数等）は
 * 呼び出し元からヘルパーオブジェクト経由で注入できる純粋設計としています。
 */
import { CARD_MASTER } from './constants/cards.js';
import {
  isCanonicalCardKeywordId,
  normalizeCardKeywordId,
} from './constants/keywords.js';

/**
 * 1つの素材条件（文字列カードIDまたは条件オブジェクト）を正規化する。
 * 文字列は `{ id }` オブジェクトへ統一し、別名プロパティ（targetId / targetKeyword / targetSkill 等）も吸収する。
 *
 * @param {string|object|null|undefined} rawCond - 生の素材条件
 * @returns {object|null} 正規化された条件オブジェクト（無効な場合は null）
 */
export function normalizeMaterialCondition(rawCond) {
  if (rawCond === null || rawCond === undefined) return null;

  if (typeof rawCond === 'string') {
    const trimmed = rawCond.trim();
    return trimmed ? { id: trimmed } : null;
  }

  if (typeof rawCond !== 'object' || Array.isArray(rawCond)) {
    return null;
  }

  const normalized = {};

  // OR複合条件（anyOf / or）
  const rawAnyOf = Array.isArray(rawCond.anyOf)
    ? rawCond.anyOf
    : Array.isArray(rawCond.or)
      ? rawCond.or
      : null;
  if (rawAnyOf && rawAnyOf.length > 0) {
    const subConds = rawAnyOf
      .map((item) => normalizeMaterialCondition(item))
      .filter(Boolean);
    if (subConds.length > 0) {
      normalized.anyOf = subConds;
    }
  }

  // AND複合条件（allOf / and）
  const rawAllOf = Array.isArray(rawCond.allOf)
    ? rawCond.allOf
    : Array.isArray(rawCond.and)
      ? rawCond.and
      : null;
  if (rawAllOf && rawAllOf.length > 0) {
    const subConds = rawAllOf
      .map((item) => normalizeMaterialCondition(item))
      .filter(Boolean);
    if (subConds.length > 0) {
      normalized.allOf = subConds;
    }
  }

  // 単一カードID指定（id / targetId）
  const rawId =
    typeof rawCond.id === 'string' && rawCond.id.trim() !== ''
      ? rawCond.id.trim()
      : typeof rawCond.targetId === 'string' && rawCond.targetId.trim() !== ''
        ? rawCond.targetId.trim()
        : null;
  if (rawId) {
    normalized.id = rawId;
  }

  // 複数カードID（OR）指定（ids / targetIds）
  const rawIds = Array.isArray(rawCond.ids)
    ? rawCond.ids
    : Array.isArray(rawCond.targetIds)
      ? rawCond.targetIds
      : null;
  if (rawIds && rawIds.length > 0) {
    const validIds = [
      ...new Set(
        rawIds
          .filter((v) => typeof v === 'string' && v.trim() !== '')
          .map((v) => v.trim())
      ),
    ];
    if (validIds.length === 1 && !normalized.id) {
      normalized.id = validIds[0];
    } else if (validIds.length > 0) {
      normalized.ids = validIds;
    }
  }

  // キーワード指定（keyword / targetKeyword）
  const rawKeyword =
    typeof rawCond.keyword === 'string' && rawCond.keyword.trim() !== ''
      ? rawCond.keyword.trim()
      : typeof rawCond.targetKeyword === 'string' &&
          rawCond.targetKeyword.trim() !== ''
        ? rawCond.targetKeyword.trim()
        : null;
  if (rawKeyword) {
    normalized.keyword = normalizeCardKeywordId(rawKeyword) || rawKeyword;
  }

  // 単一スキル指定（skill / targetSkill）
  const rawSkill =
    typeof rawCond.skill === 'string' && rawCond.skill.trim() !== ''
      ? rawCond.skill.trim()
      : typeof rawCond.targetSkill === 'string' &&
          rawCond.targetSkill.trim() !== ''
        ? rawCond.targetSkill.trim()
        : null;
  if (rawSkill) {
    normalized.skill = rawSkill;
  }

  // 複数スキルOR指定（skills / targetSkills）
  const rawSkills = Array.isArray(rawCond.skills)
    ? rawCond.skills
    : Array.isArray(rawCond.targetSkills)
      ? rawCond.targetSkills
      : null;
  if (rawSkills && rawSkills.length > 0) {
    const validSkills = [
      ...new Set(
        rawSkills
          .filter((v) => typeof v === 'string' && v.trim() !== '')
          .map((v) => v.trim())
      ),
    ];
    if (validSkills.length === 1 && !normalized.skill) {
      normalized.skill = validSkills[0];
    } else if (validSkills.length > 0) {
      normalized.skills = validSkills;
    }
  }

  // 複数スキルAND指定（allSkills）
  if (Array.isArray(rawCond.allSkills) && rawCond.allSkills.length > 0) {
    const validAllSkills = [
      ...new Set(
        rawCond.allSkills
          .filter((v) => typeof v === 'string' && v.trim() !== '')
          .map((v) => v.trim())
      ),
    ];
    if (validAllSkills.length > 0) {
      normalized.allSkills = validAllSkills;
    }
  }

  // パワー条件（minPower / maxPower / power）
  if (
    typeof rawCond.minPower === 'number' &&
    Number.isFinite(rawCond.minPower)
  ) {
    normalized.minPower = rawCond.minPower;
  }
  if (
    typeof rawCond.maxPower === 'number' &&
    Number.isFinite(rawCond.maxPower)
  ) {
    normalized.maxPower = rawCond.maxPower;
  }
  if (typeof rawCond.power === 'number' && Number.isFinite(rawCond.power)) {
    normalized.power = rawCond.power;
  }

  // トークン条件（isToken）
  if (typeof rawCond.isToken === 'boolean') {
    normalized.isToken = rawCond.isToken;
  }

  // 任意のカード1枚（ワイルドカード）
  if (rawCond.any === true) {
    normalized.any = true;
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}

/**
 * 「覚醒（awakening）」スキル定義またはカードオブジェクトから、
 * 正規化済みの必要素材スロット配列（AND結合される各スロット条件）を抽出する。
 *
 * @param {object|Array|null|undefined} skOrCard - スキル定義オブジェクト、カードオブジェクト、またはスロット配列
 * @returns {Array<object>} 正規化された素材スロット条件配列（未設定時は空配列）
 */
export function normalizeMaterialSlots(skOrCard) {
  if (!skOrCard) return [];

  if (Array.isArray(skOrCard)) {
    return skOrCard.map(normalizeMaterialCondition).filter(Boolean);
  }

  if (typeof skOrCard !== 'object') return [];

  // カードオブジェクトが渡された場合は skills 配列から id === 'awakening' を解決する
  let materialSk = skOrCard;
  if (skOrCard.id !== 'awakening' && Array.isArray(skOrCard.skills)) {
    const found = skOrCard.skills.find(
      (s) => s && (s.id === 'awakening' || s === 'awakening')
    );
    if (!found || typeof found !== 'object') return [];
    materialSk = found;
  }

  // 正本プロパティ: materials 配列（例: ['golem', 'golem'] / [{ keyword: 'mercenary' }, { minPower: 5 }]）
  if (Array.isArray(materialSk.materials) && materialSk.materials.length > 0) {
    return materialSk.materials.map(normalizeMaterialCondition).filter(Boolean);
  }

  // 単一スロットのショートハンド定義（例: { id: 'awakening', targetId: 'golem' } 等）
  // ※ スキル識別用の id: 'awakening' 自体はカードIDと誤認されないよう除外する
  const shorthand = { ...materialSk };
  delete shorthand.id;
  delete shorthand.value;
  delete shorthand.triggered;
  const single = normalizeMaterialCondition(shorthand);
  return single ? [single] : [];
}

/**
 * カードオブジェクトから「覚醒（awakening）」スキルのスロット条件配列を取得する。
 * カードインスタンスに未定義の場合は CARD_MASTER の定義をフォールバック参照する。
 *
 * @param {object|null|undefined} card - 判定対象のカードオブジェクト
 * @returns {Array<object>|null} 素材スロット条件配列。覚醒スキルを持たない場合は null
 */
export function getMaterialSlotsFromCard(card) {
  if (!card || typeof card !== 'object') return null;

  if (Array.isArray(card.skills)) {
    const matSk = card.skills.find(
      (s) => s && (s.id === 'awakening' || s === 'awakening')
    );
    if (matSk) {
      const slots = normalizeMaterialSlots(matSk);
      return slots.length > 0 ? slots : null;
    }
    return null;
  }

  const lookupId = card.baseId || card.id;
  if (!lookupId) return null;
  const master = CARD_MASTER?.find((m) => m.id === lookupId);
  if (!master || !Array.isArray(master.skills)) return null;
  const masterMatSk = master.skills.find(
    (s) => s && (s.id === 'awakening' || s === 'awakening')
  );
  if (!masterMatSk) return null;
  const slots = normalizeMaterialSlots(masterMatSk);
  return slots.length > 0 ? slots : null;
}

/**
 * 既定のカード現在パワー取得ヘルパー。
 *
 * @param {object|null|undefined} card - カードオブジェクト
 * @returns {number} 現在パワー
 */
function defaultGetCardCurrentPower(card) {
  if (!card || typeof card !== 'object') return 0;
  if (
    typeof card.currentPower === 'number' &&
    !Number.isNaN(card.currentPower)
  ) {
    return card.currentPower;
  }
  if (typeof card.power === 'number' && !Number.isNaN(card.power)) {
    return card.power;
  }
  return 0;
}

/**
 * 既定のカードスキル保持判定ヘルパー。
 *
 * @param {object|null|undefined} card - カードオブジェクト
 * @param {string} skillId - スキルID
 * @returns {boolean} スキルを保持していれば true
 */
function defaultHasSkill(card, skillId) {
  if (!card || !skillId) return false;
  if (Array.isArray(card.skills)) {
    return card.skills.some((s) => s && (s === skillId || s.id === skillId));
  }
  return false;
}

/**
 * 既定のカードID一致判定ヘルパー（万相 all_forms を考慮）。
 *
 * @param {object|null|undefined} card - カードオブジェクト
 * @param {string} targetId - 対象カードID
 * @param {Function} hasSkillFn - スキル保持判定関数
 * @returns {boolean} 一致すれば true
 */
function defaultMatchesCardId(card, targetId, hasSkillFn) {
  if (!card || !targetId) return false;
  if (hasSkillFn(card, 'all_forms')) return true;
  return card.baseId === targetId || card.id === targetId;
}

/**
 * 既定のカードキーワード一致判定ヘルパー（万相 all_forms を考慮）。
 *
 * @param {object|null|undefined} card - カードオブジェクト
 * @param {string} targetKeyword - 対象キーワード
 * @param {Function} hasSkillFn - スキル保持判定関数
 * @returns {boolean} 一致すれば true
 */
function defaultMatchesCardKeyword(card, targetKeyword, hasSkillFn) {
  if (!card || typeof targetKeyword !== 'string' || !targetKeyword.trim()) {
    return false;
  }
  if (hasSkillFn(card, 'all_forms')) return true;
  const normalizedTarget = normalizeCardKeywordId(targetKeyword);
  if (Array.isArray(card.keywords)) {
    return card.keywords.some(
      (kw) => normalizeCardKeywordId(kw) === normalizedTarget
    );
  }
  const lookupId = card.baseId || card.id;
  const master = lookupId ? CARD_MASTER?.find((m) => m.id === lookupId) : null;
  if (isCanonicalCardKeywordId(normalizedTarget) && master) {
    return (
      Array.isArray(master.keywords) &&
      master.keywords.some(
        (kw) => normalizeCardKeywordId(kw) === normalizedTarget
      )
    );
  }
  if (master && Array.isArray(master.keywords)) {
    return master.keywords.some(
      (kw) => normalizeCardKeywordId(kw) === normalizedTarget
    );
  }
  return (
    typeof card.name === 'string' && card.name.includes(targetKeyword.trim())
  );
}

/**
 * 単一のカードが1つの素材スロット条件を満たしているか判定する。
 *
 * @param {object|null|undefined} card - 判定対象のカードオブジェクト
 * @param {string|object|null|undefined} rawCondition - 素材スロット条件
 * @param {object} [helpers={}] - 外部判定ヘルパー（hasSkill, matchesCardId, matchesCardKeyword, getCardCurrentPower）
 * @returns {boolean} 条件を満たす場合は true
 */
export function matchesSingleMaterialCondition(
  card,
  rawCondition,
  helpers = {}
) {
  if (!card || typeof card !== 'object') return false;
  const cond = normalizeMaterialCondition(rawCondition);
  if (!cond) return false;

  const hasSkillFn = helpers.hasSkill || defaultHasSkill;
  const matchesCardIdFn =
    helpers.matchesCardId ||
    ((c, id) => defaultMatchesCardId(c, id, hasSkillFn));
  const matchesCardKeywordFn =
    helpers.matchesCardKeyword ||
    ((c, kw) => defaultMatchesCardKeyword(c, kw, hasSkillFn));
  const getPowerFn = helpers.getCardCurrentPower || defaultGetCardCurrentPower;

  // OR複合条件（いずれか1つを満たすこと）
  if (Array.isArray(cond.anyOf) && cond.anyOf.length > 0) {
    const matchedAny = cond.anyOf.some((sub) =>
      matchesSingleMaterialCondition(card, sub, helpers)
    );
    if (!matchedAny) return false;
  }

  // AND複合条件（すべてを満たすこと）
  if (Array.isArray(cond.allOf) && cond.allOf.length > 0) {
    const matchedAll = cond.allOf.every((sub) =>
      matchesSingleMaterialCondition(card, sub, helpers)
    );
    if (!matchedAll) return false;
  }

  // カードID単一指定
  if (cond.id && !matchesCardIdFn(card, cond.id)) {
    return false;
  }

  // カードID配列（OR）指定
  if (
    Array.isArray(cond.ids) &&
    cond.ids.length > 0 &&
    !cond.ids.some((id) => matchesCardIdFn(card, id))
  ) {
    return false;
  }

  // キーワード指定
  if (cond.keyword && !matchesCardKeywordFn(card, cond.keyword)) {
    return false;
  }

  // 単一スキル指定
  if (cond.skill && !hasSkillFn(card, cond.skill)) {
    return false;
  }

  // 複数スキルOR指定
  if (
    Array.isArray(cond.skills) &&
    cond.skills.length > 0 &&
    !cond.skills.some((sId) => hasSkillFn(card, sId))
  ) {
    return false;
  }

  // 複数スキルAND指定
  if (
    Array.isArray(cond.allSkills) &&
    cond.allSkills.length > 0 &&
    !cond.allSkills.every((sId) => hasSkillFn(card, sId))
  ) {
    return false;
  }

  // パワー条件（現在パワー基準）
  const currentPower = getPowerFn(card);
  if (cond.minPower !== undefined && currentPower < cond.minPower) {
    return false;
  }
  if (cond.maxPower !== undefined && currentPower > cond.maxPower) {
    return false;
  }
  if (cond.power !== undefined && currentPower !== cond.power) {
    return false;
  }

  // トークン条件
  if (typeof cond.isToken === 'boolean') {
    const isCardToken = Boolean(
      card.isToken ||
      card.id?.startsWith('token_') ||
      card.baseId?.startsWith('token_')
    );
    if (isCardToken !== cond.isToken) {
      return false;
    }
  }

  return true;
}

/**
 * 捨てたカード一覧と素材スロット一覧の間に「1対1の完全一致（全単射）」が成立するか、
 * 増強路法による最大二部マッチングで厳密に判定する。
 *
 * 枚数不足・余剰カードがある場合は即座に false を返す。
 * 例: `[{ id: 'golem' }, { minPower: 3 }]` と `[golem(4), knight(2)]` のような重複適合ケースでも、
 * 割り当て順によらず正確な完全一致判定を保証する。
 *
 * @param {Array<object>} discardedCards - 捨てたカードオブジェクトの配列
 * @param {Array<object|string>} rawSlots - 素材スロット条件配列
 * @param {object} [helpers={}] - 外部判定ヘルパー
 * @returns {boolean} 1対1の完全一致が成立すれば true
 */
export function matchesMaterialSlots(discardedCards, rawSlots, helpers = {}) {
  if (!Array.isArray(discardedCards) || !Array.isArray(rawSlots)) return false;
  const slots = rawSlots.map(normalizeMaterialCondition).filter(Boolean);
  if (slots.length === 0) return false;
  if (discardedCards.length !== slots.length) return false;

  const n = slots.length;
  // 各捨てカード i が適合する素材スロット j の隣接リストを構築
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const card = discardedCards[i];
    if (!card) return false;
    for (let j = 0; j < n; j++) {
      if (matchesSingleMaterialCondition(card, slots[j], helpers)) {
        adj[i].push(j);
      }
    }
    if (adj[i].length === 0) return false;
  }

  // slotMatch[j] = スロット j に割り当てられているカードインデックス i（未割当は -1）
  const slotMatch = new Array(n).fill(-1);

  /**
   * 増強路探索（DFS）でカード cardIdx にスロットを割り当てる。
   *
   * @param {number} cardIdx - 割り当て対象のカードインデックス
   * @param {Array<boolean>} visited - 探索済みスロット記録配列
   * @returns {boolean} 割り当てに成功したら true
   */
  const tryAssign = (cardIdx, visited) => {
    for (const slotIdx of adj[cardIdx]) {
      if (visited[slotIdx]) continue;
      visited[slotIdx] = true;
      if (slotMatch[slotIdx] === -1 || tryAssign(slotMatch[slotIdx], visited)) {
        slotMatch[slotIdx] = cardIdx;
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < n; i++) {
    const visited = new Array(n).fill(false);
    if (!tryAssign(i, visited)) {
      return false;
    }
  }
  return true;
}

/**
 * 既定の日本語カード名取得ヘルパー。
 *
 * @param {string} id - カードID
 * @returns {string} 日本語カード名（未登録時はID文字列）
 */
function defaultResolveCardNameJa(id) {
  const card = CARD_MASTER?.find((c) => c.id === id);
  return card ? card.name : id;
}

/**
 * 既定の日本語キーワード表示名解決ヘルパー。
 *
 * @param {string} keyword - キーワードIDまたは文字列
 * @returns {string} 表示名
 */
function defaultResolveKeywordLabelJa(keyword) {
  const norm = normalizeCardKeywordId(keyword);
  if (norm === 'mercenary') return '傭兵';
  if (norm === 'elemental') return '精霊';
  if (norm === 'dragon') return 'ドラゴン';
  if (norm === 'golem') return 'ゴーレム';
  return keyword;
}

/**
 * パワー条件（minPower / maxPower / power）を表示用テキストへ整形する。
 *
 * @param {object} cond - 正規化済み素材条件オブジェクト
 * @param {'ja'|'en'} lang - 表示言語
 * @param {boolean} isBadge - バッジ用の短縮表記とするか
 * @returns {string} パワー条件表記（未指定時は空文字）
 */
function formatPowerConditionText(cond, lang, isBadge) {
  if (cond.power !== undefined) {
    return lang === 'en' ? `Power ${cond.power}` : `パワー${cond.power}`;
  }
  if (cond.minPower !== undefined && cond.maxPower !== undefined) {
    return lang === 'en'
      ? `Power ${cond.minPower}-${cond.maxPower}`
      : `パワー${cond.minPower}〜${cond.maxPower}`;
  }
  if (cond.minPower !== undefined) {
    if (lang === 'en') {
      return isBadge
        ? `Power ${cond.minPower}+`
        : `Power ${cond.minPower} or higher`;
    }
    return `パワー${cond.minPower}以上`;
  }
  if (cond.maxPower !== undefined) {
    if (lang === 'en') {
      return isBadge
        ? `Power ${cond.maxPower}-`
        : `Power ${cond.maxPower} or lower`;
    }
    return `パワー${cond.maxPower}以下`;
  }
  return '';
}

/**
 * 単一素材条件をバッジ（括弧内）用の短いラベル文字列へ変換する。
 *
 * @param {object} cond - 正規化済み素材条件
 * @param {object} options - ローカライズ解決オプション
 * @returns {string} バッジ表記文字列
 */
function formatSingleConditionBadge(cond, options) {
  const lang = options.lang === 'en' ? 'en' : 'ja';
  const getCardNameFn = options.getCardName || defaultResolveCardNameJa;
  const getKeywordLabelFn =
    options.getKeywordLabel || defaultResolveKeywordLabelJa;
  const getSkillNameFn = options.getSkillName || ((sId) => sId);

  if (!cond) return '';

  // OR複合条件
  if (Array.isArray(cond.anyOf) && cond.anyOf.length > 0) {
    const sep = '/';
    return cond.anyOf
      .map((sub) => formatSingleConditionBadge(sub, options))
      .filter(Boolean)
      .join(sep);
  }

  // AND複合条件
  if (Array.isArray(cond.allOf) && cond.allOf.length > 0) {
    const sep = lang === 'en' ? ' & ' : '・';
    return cond.allOf
      .map((sub) => formatSingleConditionBadge(sub, options))
      .filter(Boolean)
      .join(sep);
  }

  const parts = [];
  const powerText = formatPowerConditionText(cond, lang, true);
  if (powerText) parts.push(powerText);

  if (cond.id) {
    parts.push(getCardNameFn(cond.id));
  } else if (Array.isArray(cond.ids) && cond.ids.length > 0) {
    parts.push(cond.ids.map((id) => getCardNameFn(id)).join('/'));
  }

  if (cond.keyword) {
    parts.push(getKeywordLabelFn(cond.keyword));
  }

  if (cond.skill) {
    parts.push(getSkillNameFn(cond.skill));
  }
  if (Array.isArray(cond.skills) && cond.skills.length > 0) {
    parts.push(cond.skills.map((sId) => getSkillNameFn(sId)).join('/'));
  }
  if (Array.isArray(cond.allSkills) && cond.allSkills.length > 0) {
    parts.push(
      cond.allSkills
        .map((sId) => getSkillNameFn(sId))
        .join(lang === 'en' ? '&' : '・')
    );
  }

  if (cond.isToken === true) {
    parts.push(lang === 'en' ? 'Token' : 'トークン');
  } else if (cond.isToken === false) {
    parts.push(lang === 'en' ? 'Non-Token' : '非トークン');
  }

  if (parts.length === 0 && cond.any) {
    return lang === 'en' ? 'Any' : '任意';
  }

  if (lang === 'en') {
    return parts.join(' ');
  }
  return parts.join('の');
}

/**
 * 「覚醒（awakening）」スキルのバッジ括弧内テキストを生成する。
 * 例: `大理石のゴーレム`, `光の聖騎士+闇の聖騎士`, `ドラゴン+ドラゴン`
 *
 * @param {object|Array|null|undefined} materialSkill - 覚醒スキル定義またはカードオブジェクト
 * @param {object} [options={}] - 表示言語・名称解決コールバック
 * @param {'ja'|'en'} [options.lang='ja'] - 表示言語
 * @param {Function} [options.getCardName] - カードIDから表示名を取得する関数
 * @param {Function} [options.getKeywordLabel] - キーワードIDから表示名を取得する関数
 * @param {Function} [options.getSkillName] - スキルIDから表示名を取得する関数
 * @returns {string} 括弧内に表示する素材ラベル（未設定時は空文字）
 */
export function formatMaterialBadgeLabel(materialSkill, options = {}) {
  const slots = normalizeMaterialSlots(materialSkill);
  if (slots.length === 0) return '';
  return slots
    .map((slot) => formatSingleConditionBadge(slot, options))
    .filter(Boolean)
    .join('+');
}

/**
 * 単一素材条件からカード詳細説明用のクリック可能セグメント配列を生成する。
 *
 * @param {object} cond - 正規化済み素材条件
 * @param {object} options - 言語・名称解決オプション
 * @returns {Array<{type: string, value: string, targetId?: string, targetKeyword?: string, targetSkillId?: string}>} セグメント配列
 */
function buildSingleConditionDescSegments(cond, options) {
  const lang = options.lang === 'en' ? 'en' : 'ja';
  const getCardNameFn = options.getCardName || defaultResolveCardNameJa;
  const getKeywordLabelFn =
    options.getKeywordLabel || defaultResolveKeywordLabelJa;
  const getSkillNameFn = options.getSkillName || ((sId) => sId);

  if (!cond) return [];

  // OR複合条件
  if (Array.isArray(cond.anyOf) && cond.anyOf.length > 0) {
    const segs = [];
    cond.anyOf.forEach((sub, idx) => {
      if (idx > 0) {
        segs.push({
          type: 'text',
          value: lang === 'en' ? ' or ' : 'または',
        });
      }
      segs.push(...buildSingleConditionDescSegments(sub, options));
    });
    return segs;
  }

  // AND複合条件（allOf）
  if (Array.isArray(cond.allOf) && cond.allOf.length > 0) {
    const segs = [];
    cond.allOf.forEach((sub, idx) => {
      if (idx > 0) {
        segs.push({
          type: 'text',
          value: lang === 'en' ? ' and ' : 'かつ',
        });
      }
      segs.push(...buildSingleConditionDescSegments(sub, options));
    });
    return segs;
  }

  // 純粋な単一カードID指定（最も一般的なケース: 「〇〇」 / "Card Name"）
  const powerText = formatPowerConditionText(cond, lang, false);
  const hasSkillCond = Boolean(
    cond.skill ||
    (Array.isArray(cond.skills) && cond.skills.length > 0) ||
    (Array.isArray(cond.allSkills) && cond.allSkills.length > 0)
  );
  const hasOnlyId =
    Boolean(cond.id) &&
    !cond.ids &&
    !cond.keyword &&
    !hasSkillCond &&
    !powerText &&
    cond.isToken === undefined;

  if (hasOnlyId) {
    const name = getCardNameFn(cond.id);
    return [
      {
        type: 'link',
        value: lang === 'en' ? `"${name}"` : `「${name}」`,
        targetId: cond.id,
      },
    ];
  }

  // 純粋な複数カードID（OR）指定
  const hasOnlyIds =
    Array.isArray(cond.ids) &&
    cond.ids.length > 0 &&
    !cond.id &&
    !cond.keyword &&
    !hasSkillCond &&
    !powerText &&
    cond.isToken === undefined;

  if (hasOnlyIds) {
    const segs = [];
    cond.ids.forEach((id, idx) => {
      if (idx > 0) {
        segs.push({ type: 'text', value: lang === 'en' ? ' or ' : 'または' });
      }
      const name = getCardNameFn(id);
      segs.push({
        type: 'link',
        value: lang === 'en' ? `"${name}"` : `「${name}」`,
        targetId: id,
      });
    });
    return segs;
  }

  if (lang === 'en') {
    const segs = [];
    const clauses = [];

    if (cond.id) {
      clauses.push([
        {
          type: 'link',
          value: `"${getCardNameFn(cond.id)}"`,
          targetId: cond.id,
        },
      ]);
    } else if (Array.isArray(cond.ids) && cond.ids.length > 0) {
      const idSegs = [];
      cond.ids.forEach((id, idx) => {
        if (idx > 0) idSegs.push({ type: 'text', value: ' or ' });
        idSegs.push({
          type: 'link',
          value: `"${getCardNameFn(id)}"`,
          targetId: id,
        });
      });
      clauses.push(idSegs);
    }

    if (cond.keyword) {
      clauses.push([
        {
          type: 'link',
          value: `"${getKeywordLabelFn(cond.keyword)}"`,
          targetKeyword: cond.keyword,
        },
      ]);
    }

    const baseNoun =
      cond.isToken === true
        ? 'a Token card'
        : cond.isToken === false
          ? 'a non-Token card'
          : 'a card';

    if (
      clauses.length === 1 &&
      cond.keyword &&
      !hasSkillCond &&
      !powerText &&
      cond.isToken === undefined
    ) {
      return [
        {
          type: 'link',
          value: `"${getKeywordLabelFn(cond.keyword)}" card`,
          targetKeyword: cond.keyword,
        },
      ];
    }

    if (clauses.length > 0) {
      clauses.forEach((cl, idx) => {
        if (idx > 0) segs.push({ type: 'text', value: ' / ' });
        segs.push(...cl);
      });
      if (cond.isToken === true) segs.push({ type: 'text', value: ' Token' });
      else if (cond.isToken === false)
        segs.push({ type: 'text', value: ' non-Token' });
      segs.push({ type: 'text', value: ' card' });
    } else if (
      cond.any &&
      !hasSkillCond &&
      !powerText &&
      cond.isToken === undefined
    ) {
      return [{ type: 'text', value: 'any card' }];
    } else {
      segs.push({ type: 'text', value: baseNoun });
    }

    const suffixParts = [];
    if (cond.skill) {
      suffixParts.push([
        {
          type: 'link',
          value: `"${getSkillNameFn(cond.skill)}"`,
          targetSkillId: cond.skill,
        },
      ]);
    }
    if (Array.isArray(cond.skills) && cond.skills.length > 0) {
      const skSegs = [];
      cond.skills.forEach((sId, idx) => {
        if (idx > 0) skSegs.push({ type: 'text', value: ' or ' });
        skSegs.push({
          type: 'link',
          value: `"${getSkillNameFn(sId)}"`,
          targetSkillId: sId,
        });
      });
      suffixParts.push(skSegs);
    }
    if (Array.isArray(cond.allSkills) && cond.allSkills.length > 0) {
      const skSegs = [];
      cond.allSkills.forEach((sId, idx) => {
        if (idx > 0) skSegs.push({ type: 'text', value: ' and ' });
        skSegs.push({
          type: 'link',
          value: `"${getSkillNameFn(sId)}"`,
          targetSkillId: sId,
        });
      });
      suffixParts.push(skSegs);
    }
    if (powerText) {
      suffixParts.push([{ type: 'text', value: powerText }]);
    }

    if (suffixParts.length > 0) {
      segs.push({ type: 'text', value: ' with ' });
      suffixParts.forEach((sp, idx) => {
        if (idx > 0) segs.push({ type: 'text', value: ' and ' });
        segs.push(...sp);
      });
    }
    return segs;
  }

  // 日本語セグメント構築
  const segs = [];
  const modifiers = [];

  if (powerText) {
    modifiers.push([{ type: 'text', value: `${powerText}の` }]);
  }
  if (cond.skill) {
    modifiers.push([
      {
        type: 'link',
        value: `「${getSkillNameFn(cond.skill)}」`,
        targetSkillId: cond.skill,
      },
      { type: 'text', value: 'を持つ' },
    ]);
  }
  if (Array.isArray(cond.skills) && cond.skills.length > 0) {
    const skSegs = [];
    cond.skills.forEach((sId, idx) => {
      if (idx > 0) skSegs.push({ type: 'text', value: 'または' });
      skSegs.push({
        type: 'link',
        value: `「${getSkillNameFn(sId)}」`,
        targetSkillId: sId,
      });
    });
    skSegs.push({ type: 'text', value: 'を持つ' });
    modifiers.push(skSegs);
  }
  if (Array.isArray(cond.allSkills) && cond.allSkills.length > 0) {
    const skSegs = [];
    cond.allSkills.forEach((sId, idx) => {
      if (idx > 0) skSegs.push({ type: 'text', value: 'と' });
      skSegs.push({
        type: 'link',
        value: `「${getSkillNameFn(sId)}」`,
        targetSkillId: sId,
      });
    });
    skSegs.push({ type: 'text', value: 'を持つ' });
    modifiers.push(skSegs);
  }

  modifiers.forEach((modSegs) => {
    segs.push(...modSegs);
  });

  if (cond.id) {
    segs.push({
      type: 'link',
      value: `「${getCardNameFn(cond.id)}」`,
      targetId: cond.id,
    });
  } else if (Array.isArray(cond.ids) && cond.ids.length > 0) {
    cond.ids.forEach((id, idx) => {
      if (idx > 0) segs.push({ type: 'text', value: 'または' });
      segs.push({
        type: 'link',
        value: `「${getCardNameFn(id)}」`,
        targetId: id,
      });
    });
  } else if (cond.keyword) {
    segs.push({
      type: 'link',
      value: `「${getKeywordLabelFn(cond.keyword)}」カード`,
      targetKeyword: cond.keyword,
    });
  } else if (cond.isToken === true) {
    segs.push({ type: 'text', value: 'トークンカード' });
  } else if (cond.isToken === false) {
    segs.push({ type: 'text', value: 'トークン以外のカード' });
  } else if (cond.any && segs.length === 0) {
    segs.push({ type: 'text', value: '任意のカード' });
  } else {
    segs.push({ type: 'text', value: 'カード' });
  }

  return segs;
}

/**
 * 「覚醒（awakening）」スキルの説明文（改行・クリック可能リンクセグメント配列またはフォールバック文字列）を生成する。
 * 具体的な素材条件がある場合は「このカードは特殊デッキに入れる。」の後に改行セグメント（type: 'br'）を挟み、
 * 素材条件リストを並記する。
 *
 * @param {object|Array|null|undefined} materialSkill - 覚醒スキル定義またはカードオブジェクト
 * @param {object} [options={}] - 表示言語・名称解決コールバック
 * @returns {string|Array<object>} 説明テキストまたはリンク・改行セグメント配列
 */
export function buildMaterialDescSegments(materialSkill, options = {}) {
  const lang = options.lang === 'en' ? 'en' : 'ja';
  const slots = normalizeMaterialSlots(materialSkill);

  if (slots.length === 0) {
    return lang === 'en'
      ? 'This card is placed in the Special Deck. Requires the specified card(s) as material.'
      : 'このカードは特殊デッキに入れる。指定されたカードを素材とする。';
  }

  const segs = [
    {
      type: 'text',
      value:
        lang === 'en'
          ? 'This card is placed in the Special Deck.'
          : 'このカードは特殊デッキに入れる。',
    },
    { type: 'br', value: '\n' },
  ];

  slots.forEach((slot, idx) => {
    if (idx > 0) {
      segs.push({ type: 'text', value: lang === 'en' ? ' + ' : '+' });
    }
    segs.push(...buildSingleConditionDescSegments(slot, options));
  });

  return segs;
}
