/**
 * Mini Card Battle - Skill / Status / Leader Skill Description Resolver
 *
 * 日本語表示時は既存の正本マスタ（SKILLS / STATUSES / LEADER_SKILLS）をそのまま利用し、
 * 英語表示時は src/locales/en/*Descs.json と tSegments() を用いて、
 * 自然な英語語順・複数形・クリック可能カードリンク付きの説明文を動的に生成します。
 */
import i18n, { isEnglish, t, tSegments } from './index.js';
import {
  getCardName,
  getKeywordLabel,
  getSkillName,
} from './masterAccessors.js';
import { CARD_MASTER } from '../utils/constants/cards.js';
import { LEADER_SKILLS } from '../utils/constants/leaderSkills.js';
import { SKILLS } from '../utils/constants/skills.js';
import { STATUSES } from '../utils/constants/statuses.js';
import { buildMaterialDescSegments } from '../utils/materialUtils.js';

/**
 * 数値に正負符号を付けた文字列を生成する（例: 2 -> '+2', -1 -> '-1'）。
 *
 * @param {number} val - 対象数値
 * @returns {string} 符号付き数値文字列
 */
function formatSigned(val) {
  const num = Number(val) || 0;
  return `${num >= 0 ? '+' : ''}${num}`;
}

/**
 * スキル定義またはカードオブジェクトから対象カードID配列を解決する。
 *
 * @param {object|null|undefined} sk - スキルまたはカードオブジェクト
 * @param {string} skillId - スキルID
 * @returns {Array<string>|null} 対象カードID配列。未指定なら null
 */
function resolveTargetIds(sk, skillId) {
  if (!sk) return null;
  const direct = sk.targetIds || (sk.targetId ? [sk.targetId] : null);
  if (direct) return direct;
  if (skillId && Array.isArray(sk.skills)) {
    const nested = sk.skills.find((s) => s.id === skillId);
    if (nested) {
      return nested.targetIds || (nested.targetId ? [nested.targetId] : null);
    }
  }
  return null;
}

/**
 * スキル定義またはカードオブジェクトから対象スキルID配列を解決する。
 *
 * @param {object|null|undefined} sk - スキルまたはカードオブジェクト
 * @param {string} skillId - スキルID
 * @returns {Array<string>} 重複除去済み対象スキルID配列
 */
function resolveTargetSkills(sk, skillId) {
  if (!sk) return [];
  const src =
    sk.targetSkills !== undefined || sk.targetSkill !== undefined
      ? sk
      : skillId && Array.isArray(sk.skills)
        ? sk.skills.find((s) => s.id === skillId)
        : null;
  if (!src) return [];
  let raw = [];
  if (Array.isArray(src.targetSkills)) {
    raw = src.targetSkills.filter(Boolean);
  } else if (
    typeof src.targetSkills === 'string' &&
    src.targetSkills.trim() !== ''
  ) {
    raw = [src.targetSkills.trim()];
  } else if (src.targetSkill) {
    raw = [src.targetSkill];
  }
  return [...new Set(raw)];
}

/**
 * 対象カードID配列から英語リンクセグメント配列（カンマ区切り）を生成する。
 *
 * @param {Array<string>} targetIds - 対象カードID配列
 * @returns {Array<{type: string, value: string, targetId?: string}>} リンクセグメント配列
 */
function buildEnCardLinks(targetIds) {
  if (!Array.isArray(targetIds) || targetIds.length === 0) return [];
  const links = [];
  targetIds.forEach((id, idx) => {
    if (idx > 0) links.push({ type: 'text', value: ', ' });
    links.push({
      type: 'link',
      value: `"${getCardName(id, 'en')}"`,
      targetId: id,
    });
  });
  return links;
}

/**
 * 英語の「虚空（パワー0）」クリック可能リンクセグメントを生成する。
 *
 * @returns {{type: 'link', value: string, targetId: string}} 虚空リンクセグメント
 */
function createEnVoidLink() {
  return {
    type: 'link',
    value: `"${getCardName('token_void', 'en')} (Power 0)"`,
    targetId: 'token_void',
  };
}

/**
 * 英語スキル説明テキストまたはクリック可能セグメント配列を構築する内部関数。
 *
 * @param {string} skillId - スキル内部ID
 * @param {number|undefined} val - スキル値
 * @param {object|null|undefined} sk - スキルオブジェクトまたはカードオブジェクト
 * @returns {string|Array<object>} 英語説明文またはセグメント配列
 */
function buildEnglishSkillDesc(skillId, val, sk) {
  const tr = (key, opts = {}) =>
    i18n.t(`skillDescs:${key}`, { lng: 'en', ...opts });
  const trSeg = (key, segs, opts = {}) =>
    tSegments(`skillDescs:${key}`, segs, { lng: 'en', ...opts });

  switch (skillId) {
    case 'none':
      return '';
    case 'draw':
      return tr('draw', { count: val || 1 });
    case 'heal':
      return tr('heal', { val: val || 3 });
    case 'snipe':
      return tr('snipe', { val: val || 4 });
    case 'spread':
      return tr('spread', { val: val || 2 });
    case 'morph':
      return trSeg(
        'morph',
        { voidLink: createEnVoidLink() },
        { count: val || 1 }
      );
    case 'support':
      return tr('support', { val: val || 2 });
    case 'clone':
      return tr('clone', { count: val || 1 });
    case 'lone_wolf':
      return tr('lone_wolf', { val: val || 3 });
    case 'soul_bind':
      return tr('soul_bind', { val: val || 2 });
    case 'berserk':
      return tr('berserk', { val: val || 1 });
    case 'split': {
      const summonId = sk?.summonId;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return trSeg('split_named', {
          summonLink: {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')} (Power ${val})"`,
            targetId: summonId,
          },
        });
      }
      return tr('split_generic', { val });
    }
    case 'sacrifice':
      return tr('sacrifice', { val: val || 3 });
    case 'bind':
      return tr('bind', { count: val || 1 });
    case 'growth':
      return tr('growth', { signedVal: formatSigned(val) });
    case 'intercept':
      return tr('intercept', { val: val || 2 });
    case 'hero':
      return tr('hero', { signedVal: formatSigned(val) });
    case 'charge':
      return tr('charge', { signedVal: formatSigned(val) });
    case 'spend':
      return tr('spend', { val: Math.abs(Number(val) || 0) });
    case 'stealth':
      return tr('stealth', { count: val || 1 });
    case 'explode':
      return tr('explode', { val: val || 3 });
    case 'contract':
      return tr('contract', { val: val || 3 });
    case 'choice':
      return tr('choice', { count: val || 1 });
    case 'force':
      return tr('force', { count: val || 1 });
    case 'resurrect': {
      const targetIds = resolveTargetIds(sk, 'resurrect');
      const isUnique = Boolean(
        sk?.excludeBoard ||
        (Array.isArray(sk?.skills) &&
          sk.skills.find((s) => s.id === 'resurrect')?.excludeBoard)
      );
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const key =
          targetIds.length > 1
            ? isUnique
              ? 'resurrect_ids_multi_unique'
              : 'resurrect_ids_multi'
            : isUnique
              ? 'resurrect_ids_single_unique'
              : 'resurrect_ids_single';
        return trSeg(key, { links: buildEnCardLinks(targetIds) });
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'resurrect')?.targetKeyword
          : null);
      if (targetKeyword) {
        return trSeg(
          isUnique ? 'resurrect_keyword_unique' : 'resurrect_keyword',
          {
            keywordLink: {
              type: 'link',
              value: `"${getKeywordLabel(targetKeyword)}" card`,
              targetKeyword,
            },
          }
        );
      }
      return tr(isUnique ? 'resurrect_power_unique' : 'resurrect_power', {
        val,
      });
    }
    case 'summon': {
      const voidLink = createEnVoidLink();
      const targetIds = resolveTargetIds(sk, 'summon');
      const isUnique = Boolean(
        sk?.excludeBoard ||
        (Array.isArray(sk?.skills) &&
          sk.skills.find((s) => s.id === 'summon')?.excludeBoard)
      );
      const isTargetToken = Boolean(
        sk?.targetToken ||
        sk?.targetType === 'token' ||
        (Array.isArray(sk?.skills) &&
          sk.skills.some(
            (s) =>
              s.id === 'summon' && (s.targetToken || s.targetType === 'token')
          ))
      );
      if (isTargetToken) {
        if (val !== undefined && val !== null) {
          return trSeg(
            isUnique ? 'summon_token_power_unique' : 'summon_token_power',
            { voidLink },
            { val }
          );
        }
        return trSeg(isUnique ? 'summon_token_unique' : 'summon_token', {
          voidLink,
        });
      }
      const isSelf = Boolean(
        sk?.self ||
        sk?.targetSelf ||
        (Array.isArray(sk?.skills) &&
          sk.skills.some((s) => s.id === 'summon' && (s.self || s.targetSelf)))
      );
      if (isSelf) {
        return trSeg(isUnique ? 'summon_self_unique' : 'summon_self', {
          voidLink,
        });
      }
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const key =
          targetIds.length > 1
            ? isUnique
              ? 'summon_ids_multi_unique'
              : 'summon_ids_multi'
            : isUnique
              ? 'summon_ids_single_unique'
              : 'summon_ids_single';
        return trSeg(key, { links: buildEnCardLinks(targetIds), voidLink });
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'summon')?.targetKeyword
          : null);
      if (targetKeyword) {
        return trSeg(isUnique ? 'summon_keyword_unique' : 'summon_keyword', {
          keywordLink: {
            type: 'link',
            value: `"${getKeywordLabel(targetKeyword)}" card`,
            targetKeyword,
          },
          voidLink,
        });
      }
      const targetSkills = resolveTargetSkills(sk, 'summon');
      if (targetSkills.length > 0) {
        const skillLinks = [];
        targetSkills.forEach((sId, idx) => {
          if (idx > 0) skillLinks.push({ type: 'text', value: ', ' });
          skillLinks.push({
            type: 'link',
            value: `"${getSkillName(sId)}"`,
            targetSkillId: sId,
          });
        });
        const key =
          targetSkills.length > 1
            ? isUnique
              ? 'summon_skills_multi_unique'
              : 'summon_skills_multi'
            : isUnique
              ? 'summon_skills_single_unique'
              : 'summon_skills_single';
        return trSeg(key, { skillLinks, voidLink });
      }
      if (val !== undefined && val !== null) {
        return trSeg(
          isUnique ? 'summon_power_unique' : 'summon_power',
          { voidLink },
          { val }
        );
      }
      return trSeg(isUnique ? 'summon_any_unique' : 'summon_any', { voidLink });
    }
    case 'assemble': {
      const isSelf = Boolean(
        sk?.self ||
        sk?.targetSelf ||
        (Array.isArray(sk?.skills) &&
          sk.skills.some(
            (s) => s.id === 'assemble' && (s.self || s.targetSelf)
          ))
      );
      if (isSelf) return tr('assemble_self');
      const targetIds = resolveTargetIds(sk, 'assemble');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        return trSeg(
          targetIds.length > 1 ? 'assemble_ids_multi' : 'assemble_ids_single',
          { links: buildEnCardLinks(targetIds) }
        );
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'assemble')?.targetKeyword
          : null);
      if (targetKeyword) {
        return trSeg('assemble_keyword', {
          keywordLink: {
            type: 'link',
            value: `"${getKeywordLabel(targetKeyword)}" card`,
            targetKeyword,
          },
        });
      }
      if (val !== undefined && val !== null) {
        return tr('assemble_power', { val });
      }
      return tr('assemble_any');
    }
    case 'standby':
      return tr('standby', { count: val || 1 });
    case 'artillery':
      return tr('artillery', { val });
    case 'decree':
      return tr('decree', { val: val || 4 });
    case 'servant': {
      const summonId =
        sk?.summonId ||
        sk?.tokenId ||
        sk?.skills?.find((s) => s.id === 'servant')?.summonId;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return trSeg('servant_named', {
          summonLink: {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')} (Power ${val})"`,
            targetId: summonId,
          },
        });
      }
      return tr('servant_generic', { val });
    }
    case 'ambush': {
      const summonId =
        sk?.summonId || sk?.skills?.find((s) => s.id === 'ambush')?.summonId;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return trSeg('ambush_named', {
          summonLink: {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')} (Power ${val})"`,
            targetId: summonId,
          },
        });
      }
      return tr('ambush_generic', { val });
    }
    case 'dodge':
      return tr('dodge', { val });
    case 'salvage':
      return tr('salvage', { count: val || 1 });
    case 'reinforce':
      return tr('reinforce', { count: val || 1 });
    case 'extort':
      return trSeg(
        'extort',
        { voidLink: createEnVoidLink() },
        { count: val || 1 }
      );
    case 'toxic':
      return tr('toxic', { val: val || 1 });
    case 'convert':
      return trSeg(
        'convert',
        { voidLink: createEnVoidLink() },
        { count: val || 1 }
      );
    case 'petrify':
      return trSeg('petrify', {
        statueLink: {
          type: 'link',
          value: `"${getCardName('token_statue', 'en')} (Power 5, Defender, Sturdy)"`,
          targetId: 'token_statue',
        },
      });
    case 'trigger':
      return trSeg('trigger', { voidLink: createEnVoidLink() });
    case 'call': {
      const targetIds = resolveTargetIds(sk, 'call');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        return trSeg(
          targetIds.length > 1 ? 'call_ids_multi' : 'call_ids_single',
          { links: buildEnCardLinks(targetIds) }
        );
      }
      const keyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'call')?.targetKeyword
          : null);
      if (keyword) {
        return trSeg('call_keyword', {
          keywordLink: {
            type: 'link',
            value: `"${getKeywordLabel(keyword)}" card`,
            targetKeyword: keyword,
          },
        });
      }
      if (val !== undefined && val !== null) {
        return tr('call_power', { val });
      }
      return tr('call_any');
    }
    case 'bless':
      return tr('bless', { val });
    case 'freeze':
      return tr('freeze', { count: val || 1 });
    case 'loss':
      return tr('loss', { count: val || 1 });
    case 'brutal':
      return tr('brutal', { val });
    case 'seal':
      return tr('seal', { count: val || 1 });
    case 'retaliate':
      return tr('retaliate', { val: val || 2 });
    case 'puppet':
      return tr('puppet', { val });
    case 'union': {
      const unionSk =
        sk && sk.id === 'union'
          ? sk
          : Array.isArray(sk?.skills)
            ? sk.skills.find((s) => s.id === 'union')
            : sk;
      const targetId = unionSk?.targetId;
      const targetIds = unionSk?.targetIds;
      const targetKeyword = unionSk?.targetKeyword;
      const summonId = unionSk?.summonId;

      const targetCard = targetId
        ? CARD_MASTER.find((c) => c.id === targetId)
        : null;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;

      if (
        !targetCard &&
        !targetKeyword &&
        (!Array.isArray(targetIds) || targetIds.length === 0) &&
        !summonCard
      ) {
        return tr('union_generic');
      }

      let targetLinks = [];
      if (targetCard) {
        targetLinks = [
          {
            type: 'link',
            value: `"${getCardName(targetCard, 'en')}"`,
            targetId,
          },
        ];
      } else if (Array.isArray(targetIds) && targetIds.length > 0) {
        targetLinks = buildEnCardLinks(targetIds);
      } else if (typeof targetKeyword === 'string' && targetKeyword) {
        targetLinks = [
          {
            type: 'link',
            value: `"${getKeywordLabel(targetKeyword)}" card`,
            targetKeyword,
          },
        ];
      } else {
        targetLinks = [{ type: 'text', value: 'a matching card' }];
      }

      const summonLink = summonCard
        ? {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')}"`,
            targetId: summonId,
          }
        : { type: 'text', value: 'a special card' };

      return trSeg('union_named', { targetLinks, summonLink });
    }
    case 'adversity':
      return tr('adversity', { signedVal: formatSigned(val) });
    case 'forge':
      return trSeg('forge', { voidLink: createEnVoidLink() });
    case 'explore': {
      const targetIds = resolveTargetIds(sk, 'explore');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        return trSeg(
          targetIds.length > 1 ? 'explore_ids_multi' : 'explore_ids_single',
          { links: buildEnCardLinks(targetIds) }
        );
      }
      const keyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'explore')?.targetKeyword
          : null);
      if (keyword) {
        return trSeg('explore_keyword', {
          keywordLink: {
            type: 'link',
            value: `"${getKeywordLabel(keyword)}" card`,
            targetKeyword: keyword,
          },
        });
      }
      return tr('explore_any');
    }
    case 'awake': {
      const summonId =
        sk?.summonId ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find(
              (s) => s.id === 'awake' || s.id === 'awake_legendary'
            )?.summonId
          : null);
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return trSeg('awake_named', {
          summonLink: {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')} (Power ${val})"`,
            targetId: summonId,
          },
        });
      }
      return tr('awake_generic', { val });
    }
    case 'awake_legendary': {
      const summonId =
        sk?.summonId ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find(
              (s) => s.id === 'awake' || s.id === 'awake_legendary'
            )?.summonId
          : null) ||
        'token_thebeast';
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return trSeg('awake_legendary_named', {
          summonLink: {
            type: 'link',
            value: `"${getCardName(summonCard, 'en')} (Power ${val} / Legendary)"`,
            targetId: summonId,
          },
        });
      }
      return tr('awake_legendary_generic', { val });
    }
    case 'burial':
      return tr('burial', { count: val || 1 });
    case 'recurse':
      return tr('recurse', { count: val || 1 });
    case 'cull':
      return tr('cull', { count: val || 1 });
    case 'execute':
      return tr('execute', { count: val || 1 });
    case 'dominate':
      return tr('dominate', { val });
    case 'buff_void':
      return trSeg(
        'buff_void',
        { voidLink: createEnVoidLink() },
        { signedVal: formatSigned(val) }
      );
    case 'snipe_void':
      return trSeg(
        'snipe_void',
        { voidLink: createEnVoidLink() },
        { val: val || 4 }
      );
    case 'heal_void':
      return trSeg(
        'heal_void',
        { voidLink: createEnVoidLink() },
        { val: val || 3 }
      );
    case 'support_void':
      return trSeg(
        'support_void',
        { voidLink: createEnVoidLink() },
        { val: val || 2 }
      );
    case 'grant': {
      const targetSkills = resolveTargetSkills(sk, 'grant');
      if (targetSkills.length > 0) {
        const skillNames = targetSkills
          .map((sId) => `"${getSkillName(sId)}"`)
          .join(', ');
        return tr('grant_named', { skillNames });
      }
      return tr('grant_generic');
    }
    case 'buff':
      return tr('buff', { val: val || 1 });
    case 'inspire':
      return tr('inspire', { val: val || 1 });
    case 'invoke':
      return trSeg('invoke', {
        adventLink: {
          type: 'link',
          value: `"${getSkillName('advent')}"`,
          targetSkillId: 'advent',
        },
        voidLink: createEnVoidLink(),
      });
    case 'evolve':
      return trSeg('evolve', {
        awakeningLink: {
          type: 'link',
          value: `"${getSkillName('awakening')}"`,
          targetSkillId: 'awakening',
        },
        voidLink: createEnVoidLink(),
      });
    case 'awakening':
      return buildMaterialDescSegments(sk, {
        lang: 'en',
        getCardName: (cardId) => getCardName(cardId, 'en'),
        getKeywordLabel: (kw) => getKeywordLabel(kw, 'en'),
        getSkillName: (sId) => getSkillName(sId, 'en'),
      });
    default: {
      const opts =
        typeof val === 'number'
          ? { lng: 'en', val, count: val }
          : { lng: 'en', val };
      if (i18n.exists(`skillDescs:${skillId}`, opts)) {
        return tr(skillId, opts);
      }
      const def = SKILLS[skillId];
      if (!def) return '';
      return typeof def.desc === 'function'
        ? def.desc(val, sk)
        : def.desc || '';
    }
  }
}

/**
 * 指定スキルの現在言語における説明文（文字列またはクリック可能セグメント配列）を取得する。
 *
 * @param {string} skillId - スキル内部ID
 * @param {number|undefined} [val] - スキル数値パラメータ
 * @param {object|null|undefined} [sk] - スキル定義オブジェクトまたはカードオブジェクト
 * @returns {string|Array<object>} スキル説明文またはセグメント配列
 */
export function getSkillDesc(skillId, val, sk) {
  const def = SKILLS[skillId];
  if (!def) return '';
  if (!isEnglish()) {
    return typeof def.desc === 'function' ? def.desc(val, sk) : def.desc || '';
  }
  return buildEnglishSkillDesc(skillId, val, sk);
}

/**
 * 指定状態異常の現在言語における説明文を取得する。
 *
 * @param {string} statusId - 状態異常ID（'valkyria_guard' | 'invincible' | 'stun' | 'cant_attack' | 'corrosion'）
 * @param {number|undefined} [val] - ターン数または数値パラメータ
 * @returns {string} 状態異常の説明文
 */
export function getStatusDesc(statusId, val) {
  const def = STATUSES[statusId];
  if (!def) return '';
  if (!isEnglish()) {
    return typeof def.desc === 'function' ? def.desc(val) : def.desc || '';
  }

  if (statusId === 'valkyria_guard') {
    if (!val) {
      return i18n.t('statusDescs:valkyria_guard_no_turns', { lng: 'en' });
    }
    return i18n.t('statusDescs:valkyria_guard', { lng: 'en', count: val });
  }
  if (statusId === 'corrosion') {
    const absVal = val !== undefined && val !== null ? Math.abs(val) : 1;
    return i18n.t('statusDescs:corrosion', { lng: 'en', val: absVal });
  }
  const count = val || 1;
  if (i18n.exists(`statusDescs:${statusId}`, { lng: 'en', count })) {
    return i18n.t(`statusDescs:${statusId}`, { lng: 'en', count });
  }
  return typeof def.desc === 'function' ? def.desc(val) : def.desc || '';
}

/**
 * リーダースキルの現在言語における説明文を取得する。
 *
 * @param {string|object|null|undefined} leaderSkillOrId - リーダースキルID（action）またはオブジェクト
 * @returns {string} リーダースキル説明文
 */
export function getLeaderSkillDesc(leaderSkillOrId) {
  if (!leaderSkillOrId) return '';
  const isObj = typeof leaderSkillOrId === 'object';
  const id = isObj
    ? leaderSkillOrId.action || leaderSkillOrId.id
    : String(leaderSkillOrId);
  const fallback =
    (isObj && leaderSkillOrId.desc) || LEADER_SKILLS[id]?.desc || '';

  if (!isEnglish() || !id) return fallback;

  // 試練の宮殿の動的モブリーダースキル（dungeon_summon_leader）の英語説明生成
  if (id === 'dungeon_summon_leader' && isObj) {
    const card =
      (leaderSkillOrId.leaderCardId &&
        CARD_MASTER.find((c) => c.id === leaderSkillOrId.leaderCardId)) ||
      (typeof leaderSkillOrId.name === 'string' &&
      leaderSkillOrId.name.endsWith('の召喚')
        ? CARD_MASTER.find(
            (c) => c.name === leaderSkillOrId.name.slice(0, -'の召喚'.length)
          )
        : null);
    const cost = leaderSkillOrId.cost ?? 4;
    if (card) {
      const power = leaderSkillOrId.leaderCardPower ?? card.power;
      return `(SP:${cost}) Summon 1 "${getCardName(card.id, 'en')} (P:${power})" onto one of your lanes.`;
    }
    return `(SP:${cost}) Summon 1 leader card onto one of your lanes.`;
  }

  const key = `leaderSkillDescs:${id}`;
  if (!i18n.exists(key, { lng: 'en' })) return fallback;
  let enDesc = i18n.t(key, { lng: 'en' });
  // 運命の邂逅などで動的補正された SP コストがある場合は (SP:X) 表記も同期する
  if (isObj && typeof leaderSkillOrId.cost === 'number') {
    enDesc = enDesc.replace(/\(SP:\d+\)/, `(SP:${leaderSkillOrId.cost})`);
  }
  return enDesc;
}

/**
 * スキルフィルターのカテゴリ名を現在言語で取得する。
 *
 * @param {string} categoryId - カテゴリID（'active' | 'passive' | 'trigger' | 'constraint'）
 * @param {string} [fallbackName=''] - 未登録時のフォールバック名
 * @returns {string} カテゴリ表示名
 */
export function getSkillCategoryName(categoryId, fallbackName = '') {
  const key = `ui:skillCategories.${categoryId}`;
  return i18n.exists(key) ? t(key) : fallbackName || categoryId;
}

/**
 * スキルフィルターのグループ名を現在言語で取得する。
 *
 * @param {string} groupName - 日本語グループ名キー
 * @returns {string} グループ表示名
 */
export function getSkillGroupName(groupName) {
  const key = `ui:skillGroups.${groupName}`;
  return i18n.exists(key) ? t(key) : groupName;
}
