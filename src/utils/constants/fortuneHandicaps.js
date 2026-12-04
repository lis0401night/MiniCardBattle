import { isEnglish } from '../../i18n/index.js';
import { getSkillName } from '../../i18n/masterAccessors.js';
import { normalizeCardKeywordId } from './keywords.js';
import { SKILLS } from './skills.js';

// 特級目標のタイプ定義
export const HANDICAP_TYPES = {
  BAN_SKILL: 'ban_skill', // 特定スキルの使用禁止
  PLAYER_HP: 'player_hp', // プレイヤーの最大HP変動
  ENEMY_HP: 'enemy_hp', // 敵の最大HP変動
  PLAYER_SP: 'player_sp', // プレイヤーのSPコスト・上限変動
  ENEMY_SP: 'enemy_sp', // 敵のSPコスト・上限変動
  SPAWN_ENEMY: 'spawn_enemy', // 敵陣への初期カード配置
  ENEMY_LEADER_SKILL_CHANGE: 'enemy_leader_skill_change', // 敵のリーダースキル変更
};

// 特級目標のマスター定義
export const HANDICAP_MASTER = {
  ban_legend: {
    id: 'ban_legend',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['legendary'],
    name: '「伝説」使用禁止',
    cost: 2,
  },
  ban_snipe: {
    id: 'ban_snipe',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['snipe', 'snipe_void'],
    name: '「狙撃」「狙撃(虚)」使用禁止',
    cost: 2,
  },
  ban_heal: {
    id: 'ban_heal',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['heal', 'heal_void'],
    name: '「回復」「回復(虚)」使用禁止',
    cost: 2,
  },
  ban_sturdy: {
    id: 'ban_sturdy',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['sturdy', { id: 'grant', targetSkill: 'sturdy' }],
    name: '「頑丈」「付与(頑丈)」使用禁止',
    cost: 2,
  },
  ban_deadly: {
    id: 'ban_deadly',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['deadly', { id: 'grant', targetSkill: 'deadly' }],
    name: '「必殺」「付与(必殺)」使用禁止',
    cost: 2,
  },
  ban_quick: {
    id: 'ban_quick',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['quick'],
    name: '「速攻」使用禁止',
    cost: 2,
  },
  ban_bind_freeze: {
    id: 'ban_bind_freeze',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['bind', 'freeze'],
    name: '「拘束」「凍結」使用禁止',
    cost: 2,
  },
  ban_spread: {
    id: 'ban_spread',
    type: HANDICAP_TYPES.BAN_SKILL,
    skillIds: ['spread'],
    name: '「拡散」使用禁止',
    cost: 2,
  },
  hp_minus_3: {
    id: 'hp_minus_3',
    type: HANDICAP_TYPES.PLAYER_HP,
    value: -3,
    name: '自分の初期HP-3',
    cost: 1,
  },
  hp_minus_7: {
    id: 'hp_minus_7',
    type: HANDICAP_TYPES.PLAYER_HP,
    value: -7,
    name: '自分の初期HP-7',
    cost: 2,
  },
  enemy_hp_plus_10: {
    id: 'enemy_hp_plus_10',
    type: HANDICAP_TYPES.ENEMY_HP,
    value: 10,
    name: '相手の初期HP+10',
    cost: 1,
  },
  enemy_hp_plus_20: {
    id: 'enemy_hp_plus_20',
    type: HANDICAP_TYPES.ENEMY_HP,
    value: 20,
    name: '相手の初期HP+20',
    cost: 2,
  },
  sp_plus_1: {
    id: 'sp_plus_1',
    type: HANDICAP_TYPES.PLAYER_SP,
    value: 1,
    name: '自分のSP上限+1',
    cost: 2,
  },
  enemy_sp_minus_1: {
    id: 'enemy_sp_minus_1',
    type: HANDICAP_TYPES.ENEMY_SP,
    value: -1,
    name: '相手のSP上限-1',
    cost: 3,
  },
  enemy_left_cop: {
    id: 'enemy_left_cop',
    type: HANDICAP_TYPES.SPAWN_ENEMY,
    lane: 0,
    cardId: 'cop',
    name: '敵の左レーンに「ボーダーエンフォーサー(P:4, 初回攻撃不可)」配置',
    cost: 2,
  },
  enemy_right_cop: {
    id: 'enemy_right_cop',
    type: HANDICAP_TYPES.SPAWN_ENEMY,
    lane: 2,
    cardId: 'cop',
    name: '敵の右レーンに「ボーダーエンフォーサー(P:4, 初回攻撃不可)」配置',
    cost: 2,
  },
  enemy_center_fenrir: {
    id: 'enemy_center_fenrir',
    type: HANDICAP_TYPES.SPAWN_ENEMY,
    lane: 1,
    cardId: 'fenrir',
    name: '敵の中央レーンに「炎の魔狼(P:4, 初回攻撃不可)」配置',
    cost: 2,
  },
  enemy_lr_hand: {
    id: 'enemy_lr_hand',
    type: HANDICAP_TYPES.SPAWN_ENEMY,
    lanes: [0, 2],
    cardId: 'hand',
    name: '敵の左・右レーンに「悪魔の手(P:2, 初回攻撃不可)」配置',
    cost: 2,
  },
  enemy_leader_skill_change: {
    id: 'enemy_leader_skill_change',
    type: HANDICAP_TYPES.ENEMY_LEADER_SKILL_CHANGE,
    name: '相手のリーダースキル変更',
    cost: 3,
  },
};

// キャラクターごとの割り当て
export const CHAR_FORTUNE_HANDICAPS = {
  // マキナ
  automata: [
    HANDICAP_MASTER.ban_legend,
    HANDICAP_MASTER.ban_snipe,
    HANDICAP_MASTER.ban_heal,
    HANDICAP_MASTER.hp_minus_3,
    HANDICAP_MASTER.hp_minus_7,
    HANDICAP_MASTER.enemy_hp_plus_10,
    HANDICAP_MASTER.enemy_hp_plus_20,
    HANDICAP_MASTER.sp_plus_1,
    HANDICAP_MASTER.enemy_sp_minus_1,
    HANDICAP_MASTER.enemy_left_cop,
    HANDICAP_MASTER.enemy_right_cop,
    HANDICAP_MASTER.enemy_leader_skill_change,
  ],
  // アンジェ
  valkyria: [
    HANDICAP_MASTER.ban_legend,
    HANDICAP_MASTER.ban_sturdy,
    HANDICAP_MASTER.ban_deadly,
    HANDICAP_MASTER.ban_quick,
    HANDICAP_MASTER.hp_minus_3,
    HANDICAP_MASTER.hp_minus_7,
    HANDICAP_MASTER.enemy_hp_plus_10,
    HANDICAP_MASTER.enemy_hp_plus_20,
    HANDICAP_MASTER.sp_plus_1,
    HANDICAP_MASTER.enemy_sp_minus_1,
    HANDICAP_MASTER.enemy_center_fenrir,
    HANDICAP_MASTER.enemy_leader_skill_change,
  ],
  // ベルカ
  daughter: [
    HANDICAP_MASTER.ban_legend,
    HANDICAP_MASTER.ban_bind_freeze,
    HANDICAP_MASTER.ban_quick,
    HANDICAP_MASTER.ban_spread,
    HANDICAP_MASTER.hp_minus_3,
    HANDICAP_MASTER.hp_minus_7,
    HANDICAP_MASTER.enemy_hp_plus_10,
    HANDICAP_MASTER.enemy_hp_plus_20,
    HANDICAP_MASTER.sp_plus_1,
    HANDICAP_MASTER.enemy_sp_minus_1,
    HANDICAP_MASTER.enemy_lr_hand,
    HANDICAP_MASTER.enemy_leader_skill_change,
  ],
};

/**
 * 単一のスキル定義（カード上のスキル／選択肢／覇道サブスキル）が、
 * 特級目標の禁止条件（文字列ID、または `{ id, targetSkill, targetId, targetKeyword, summonId }` 形式のピンポイント条件）に一致するか判定する。
 *
 * 例:
 * - `'grant'` -> 付与先を問わずすべての「付与」スキルに一致
 * - `{ id: 'grant', targetSkill: 'absorb' }` -> 「付与(吸収)」のみにピンポイント一致
 * - `{ id: 'summon', targetKeyword: '傭兵' }` -> 「召喚(傭兵)」のみにピンポイント一致
 *
 * @param {string|object|null|undefined} skillEntry - カードが保持するスキル定義
 * @param {string|object|null|undefined} banCondition - 禁止ルール内の条件（スキルID文字列または条件オブジェクト）
 * @returns {boolean} 禁止条件に一致すれば true
 */
export function matchesFortuneSkillBanCondition(skillEntry, banCondition) {
  if (!skillEntry || !banCondition) return false;

  const sk = typeof skillEntry === 'string' ? { id: skillEntry } : skillEntry;
  if (!sk.id) return false;

  // 従来の文字列指定（例: 'deadly', 'grant'）はスキルID完全一致で判定
  if (typeof banCondition === 'string') {
    return sk.id === banCondition;
  }

  if (typeof banCondition !== 'object' || !banCondition.id) {
    return false;
  }

  // 条件オブジェクト指定: スキルID必須一致 + 指定された追加属性をすべてAND照合
  if (sk.id !== banCondition.id) return false;

  if (banCondition.targetSkill !== undefined) {
    const matchedTargetSkill =
      sk.targetSkill === banCondition.targetSkill ||
      sk.targetSkills === banCondition.targetSkill ||
      (Array.isArray(sk.targetSkills) &&
        sk.targetSkills.includes(banCondition.targetSkill));
    if (!matchedTargetSkill) return false;
  }

  if (banCondition.targetId !== undefined) {
    const matchedTargetId =
      sk.targetId === banCondition.targetId ||
      (Array.isArray(sk.targetIds) &&
        sk.targetIds.includes(banCondition.targetId));
    if (!matchedTargetId) return false;
  }

  if (
    banCondition.targetKeyword !== undefined &&
    normalizeCardKeywordId(sk.targetKeyword) !==
      normalizeCardKeywordId(banCondition.targetKeyword)
  ) {
    return false;
  }

  if (
    banCondition.summonId !== undefined &&
    sk.summonId !== banCondition.summonId
  ) {
    return false;
  }

  return true;
}

/**
 * カードが指定された単一の特級目標「スキル使用禁止（BAN_SKILL）」ルールに該当するか判定する。
 * 通常の `skills` に加え、`choices` / `choices2` / `supremacySkills` 内のスキルも対象に含める。
 *
 * @param {object|null|undefined} card - 判定対象のカード（テンプレートまたはバトル中インスタンス）
 * @param {object|null|undefined} rule - `HANDICAP_MASTER` の禁止ルール定義
 * @returns {boolean} ルールにより使用禁止となる場合は true
 */
export function isCardMatchedByFortuneBanRule(card, rule) {
  if (!card || !rule || rule.type !== HANDICAP_TYPES.BAN_SKILL) return false;

  const conditions = Array.isArray(rule.skillIds)
    ? rule.skillIds
    : rule.skillId
      ? [rule.skillId]
      : [];
  if (conditions.length === 0) return false;

  const skillEntries = [
    ...(Array.isArray(card.skills) ? card.skills : []),
    ...(Array.isArray(card.choices) ? card.choices : []),
    ...(Array.isArray(card.choices2) ? card.choices2 : []),
    ...(Array.isArray(card.supremacySkills) ? card.supremacySkills : []),
  ];

  return conditions.some((condition) =>
    skillEntries.some((entry) =>
      matchesFortuneSkillBanCondition(entry, condition)
    )
  );
}

/**
 * 運命の邂逅モードにおいて有効化されている特級目標（BAN_SKILL）の中から、
 * 指定カードに最初に該当する禁止ルールを検索して返す。
 *
 * @param {object|null|undefined} card - 判定対象のカード
 * @param {string|null|undefined} enemyCharId - 対戦相手のキャラクターID（例: 'automata', 'valkyria', 'daughter'）
 * @param {Record<string, boolean>|null|undefined} fortuneHandicaps - 有効化されている特級目標フラグマップ
 * @returns {object|null} 該当した禁止ルール定義（いずれにも該当しない場合は null）
 */
/**
 * 特級目標の使用禁止ルールから禁止対象スキル名の表示ラベルを生成する。
 * ルール名文字列からの日本語置換（`replace(/使用禁止/g, '')` 等）に依存せず、
 * 構造化された `skillIds` 配列とスキルマスタから対象ラベルを解決する。
 *
 * @param {object|null|undefined} rule - 特級目標の禁止ルール定義オブジェクト
 * @returns {string} 禁止対象スキルを示す表示用文字列
 */
export function getFortuneBanTargetLabel(rule) {
  if (!rule) return '';
  if (Array.isArray(rule.skillIds) && rule.skillIds.length > 0) {
    const useEn = isEnglish();
    const parts = rule.skillIds
      .map((cond) => {
        if (typeof cond === 'string') {
          const name = getSkillName(cond) || SKILLS[cond]?.name || cond;
          return useEn ? `"${name}"` : `「${name}」`;
        }
        if (cond && typeof cond === 'object' && cond.id) {
          const baseName =
            getSkillName(cond.id) || SKILLS[cond.id]?.name || cond.id;
          if (cond.targetSkill) {
            const subName =
              getSkillName(cond.targetSkill) ||
              SKILLS[cond.targetSkill]?.name ||
              cond.targetSkill;
            return useEn
              ? `"${baseName} (${subName})"`
              : `「${baseName}(${subName})」`;
          }
          return useEn ? `"${baseName}"` : `「${baseName}」`;
        }
        return '';
      })
      .filter(Boolean);
    return useEn ? parts.join(' / ') : parts.join('');
  }
  return typeof rule.name === 'string' ? rule.name : '';
}

export function findMatchingFortuneBanRule(
  card,
  enemyCharId,
  fortuneHandicaps
) {
  if (!card || !enemyCharId || !fortuneHandicaps) return null;

  const handicapsList = CHAR_FORTUNE_HANDICAPS[enemyCharId] || [];
  for (const rule of handicapsList) {
    if (
      rule.type === HANDICAP_TYPES.BAN_SKILL &&
      fortuneHandicaps[rule.id] &&
      isCardMatchedByFortuneBanRule(card, rule)
    ) {
      return rule;
    }
  }
  return null;
}
