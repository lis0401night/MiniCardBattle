/**
 * Mini Card Battle - Skill Definitions
 */
import { CARD_MASTER } from './cards.js';
import { buildMaterialDescSegments } from '../materialUtils.js';

/**
 * スキル定義またはカードオブジェクトから対象カードID配列を解決する。
 *
 * @param {object|null|undefined} sk - 対象のスキルオブジェクト、またはカードオブジェクト
 * @param {string} [skillId] - 解決対象のスキルID
 * @returns {Array<string>|null} 対象カードID配列。未指定ならnull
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
 * 対象カードID配列からリンクセグメント配列（読点区切りのカードリンク）を生成する。
 *
 * @param {Array<string>|null|undefined} targetIds - 対象カードID配列
 * @returns {Array<{type: string, value: string, targetId?: string}>} リンクセグメント配列
 */
function createCardLinkSegments(targetIds) {
  if (!Array.isArray(targetIds) || targetIds.length === 0) return [];
  const links = [];
  targetIds.forEach((id, idx) => {
    if (idx > 0) links.push({ type: 'text', value: '、' });
    const card = CARD_MASTER?.find((c) => c.id === id);
    const name = card ? card.name : id;
    links.push({ type: 'link', value: `「${name}」`, targetId: id });
  });
  return links;
}

/**
 * スキル定義またはカードオブジェクトから対象スキルID配列を解決する。
 *
 * @param {object|null|undefined} sk - 対象のスキルオブジェクト、またはカードオブジェクト
 * @param {string} [skillId] - 解決対象のスキルID（例: 'summon'）
 * @returns {Array<string>} 重複を除去した対象スキルID配列
 */
function resolveTargetSkills(sk, skillId) {
  if (!sk) return [];
  const targetSource =
    sk.targetSkills !== undefined || sk.targetSkill !== undefined
      ? sk
      : skillId && Array.isArray(sk.skills)
        ? sk.skills.find((s) => s.id === skillId)
        : null;

  if (!targetSource) return [];

  let raw = [];
  if (Array.isArray(targetSource.targetSkills)) {
    raw = targetSource.targetSkills.filter(Boolean);
  } else if (
    typeof targetSource.targetSkills === 'string' &&
    targetSource.targetSkills.trim() !== ''
  ) {
    raw = [targetSource.targetSkills.trim()];
  } else if (targetSource.targetSkill) {
    raw = [targetSource.targetSkill];
  }
  return [...new Set(raw)];
}

export const SKILLS = {
  none: { name: '通常', icon: '', desc: () => '' },
  quick: {
    name: '速攻',
    icon: '🐆',
    desc: () => '召喚時、ただちに攻撃する。',
  },
  deadly: {
    name: '必殺',
    icon: '☠️',
    desc: () => '戦闘ダメージを与えた相手を破壊する。',
  },
  draw: {
    name: '入替',
    icon: '🃏',
    desc: (val) => `召喚時、手札を${val || 1}枚まで捨て、同数引く。`,
  },
  heal: {
    name: '回復',
    icon: '💚',
    desc: (val) => `召喚時、自分リーダーのHPを${val || 3}回復する。`,
  },
  snipe: {
    name: '狙撃',
    icon: '🎯',
    desc: (val) =>
      `召喚時、相手の場の最大パワーのカード1枚に${val || 4}ダメージ。（同値の場合は左優先）`,
  },
  spread: {
    name: '拡散',
    icon: '☄️',
    desc: (val) => `召喚時、正面とその隣のカードに${val || 2}ダメージ。`,
  },
  morph: {
    name: '変化',
    icon: '🌀',
    desc: (val) => [
      {
        type: 'text',
        value: `召喚時、相手の手札のカード${val}枚を捨て、同数`,
      },
      { type: 'link', value: `「虚空（パワー0）」`, targetId: 'token_void' },
      { type: 'text', value: 'を加える。（左優先）' },
    ],
  },
  double_strike: {
    name: '連撃',
    icon: '⚔️',
    desc: () => '戦闘時、敵カードに与えるダメージが2倍になる。',
  },
  support: {
    name: '援護',
    icon: '🚩',
    desc: (val) => `召喚時、隣のカードのパワーを+${val || 2}する。`,
  },
  defender: {
    name: '防御',
    icon: '🧱',
    desc: () => '攻撃せず、敵カードや敵リーダーにダメージを与えられない。',
  },
  clone: {
    name: '分身',
    icon: '👥',
    desc: (val) =>
      `召喚時、隣のレーンに、自身と同じパワーと能力のトークンを${val || 1}体まで配置する。`,
  },
  lone_wolf: {
    name: '単騎',
    icon: '🐺',
    desc: (val) =>
      `召喚時、自分の空いているレーンの数×${val || 3}だけパワーを上げる。`,
  },
  portent: {
    name: '凶兆',
    icon: '🔪',
    /**
     * 「凶兆」スキルの説明テキストを生成する。
     * 自分リーダーのHPと基準値(13)の差分だけパワーを増減する仕様を説明する。
     *
     * @returns {string} スキル説明文
     */
    desc: () =>
      '召喚時、自分リーダーのHPが13を下回っている場合はその差分だけパワーを上げ、上回っている場合はその差分だけパワーを下げる。',
  },
  soul_bind: {
    name: '魂縛',
    icon: '⛓️',
    desc: (val) => `戦闘で敵を破壊した時、パワーを+${val || 2}する。`,
  },
  sturdy: {
    name: '頑丈',
    icon: '⛰',
    desc: () => '戦闘時、受けるダメージを半減する（端数切り捨て）。',
  },
  berserk: {
    name: '狂乱',
    icon: '💢',
    desc: (val) => `召喚時、隣のカードに${val}ダメージ。`,
  },
  split: {
    name: '分裂',
    icon: '🐙',
    desc: (val, sk) => {
      const summonCard = sk?.summonId
        ? CARD_MASTER.find((c) => c.id === sk.summonId)
        : null;
      if (summonCard) {
        return [
          { type: 'text', value: '破壊時、同じレーンに' },
          {
            type: 'link',
            value: `「${summonCard.name}（パワー${val}）」`,
            targetId: sk.summonId,
          },
          { type: 'text', value: 'を出す。' },
        ];
      }
      return `破壊時、同じレーンにパワー${val}のトークンを出す。`;
    },
  },
  sacrifice: {
    name: '代償',
    icon: '🩸',
    desc: (val) => `召喚時、自分リーダーに${val || 3}ダメージ`,
  },
  bind: {
    name: '拘束',
    icon: '🕸️',
    desc: (val) =>
      `召喚時、正面のカードを${val}ターンの間「スタン」状態（攻撃せず、敵カードや敵リーダーにダメージを与えられない）にする。`,
  },
  growth: {
    name: '成長',
    icon: '🌱',
    desc: (val) => `自分のターン開始時、パワー${val >= 0 ? '+' : ''}${val}。`,
  },
  intercept: {
    name: '迎撃',
    icon: '👁',
    desc: (val) =>
      `自分のターン開始時、相手の場の最大パワーのカード1枚に${val || 2}ダメージ。（同値の場合は左優先）`,
  },
  hero: {
    name: '英雄',
    icon: '🏆',
    desc: (val) =>
      `召喚時、自分の他の埋まっているレーンにつきパワーを${val >= 0 ? '+' : ''}${val}する`,
  },
  charge: {
    name: '充填',
    icon: '🔋',
    desc: (val) => `召喚時、自分リーダーのSPを${val >= 0 ? '+' : ''}${val}する`,
  },
  spend: {
    name: '消費',
    icon: '🪫',
    desc: (val) => `召喚時、自分リーダーのSPを${val >= 0 ? '-' : ''}${val}する`,
  },
  stealth: {
    name: '潜伏',
    icon: '👣',
    desc: (val) =>
      `召喚時、自身を${val || 1}ターンの間「無敵」状態（戦闘ダメージを受けない）にする。`,
  },
  reflect: {
    name: '反射',
    icon: '↩️',
    desc: () =>
      '戦闘で受けるダメージをランダムなカードに肩代わりさせる。（自身が選ばれた場合は通常通り受ける）また、カードを装備できず、装備になれない。',
  },
  guardian: {
    name: '守護',
    icon: '🛡️',
    desc: () => '隣のレーンの味方が戦闘で受けるダメージを肩代わりする。',
  },
  legendary: {
    name: '伝説',
    icon: '👑',
    desc: () => '中央のレーンにしか召喚できない。',
  },
  left_wing: {
    name: '左翼',
    icon: '🪽',
    /**
     * 「左翼」スキルの説明テキストを生成する。
     * 左レーン（インデックス0）にのみ召喚できる配置制約能力。
     * @returns {string} スキル説明文
     */
    desc: () => '左のレーンにしか召喚できない。',
  },
  right_wing: {
    name: '右翼',
    icon: '🪽',
    /**
     * 「右翼」スキルの説明テキストを生成する。
     * 右レーン（インデックス2）にのみ召喚できる配置制約能力。
     * @returns {string} スキル説明文
     */
    desc: () => '右のレーンにしか召喚できない。',
  },
  takeover: {
    name: '生贄',
    icon: '🦖',
    desc: () => 'カードが配置されているレーンにしか召喚できない。',
  },
  pierce: {
    name: '貫通',
    icon: '🔱',
    desc: () =>
      '攻撃時、自身のパワーの差分だけ相手リーダーに戦闘ダメージを与える。',
  },
  explode: {
    name: '誘爆',
    icon: '💣',
    desc: (val) => `破壊時、隣のカードに${val || 3}ダメージ。`,
  },
  contract: {
    name: '契約',
    icon: '📜',
    desc: (val) => `自分のターン開始時、自分リーダーに${val || 3}ダメージ。`,
  },
  choice: {
    name: '選択',
    icon: '🌓',
    desc: (val) => `召喚時、以下のスキルから${val}つを選んで発動する。`,
  },
  force: {
    name: '命令',
    icon: '🌗',
    desc: (val) => `召喚時、以下のスキルから相手が${val}つを選んで発動する。`,
  },
  // TODO: 内部ID 'metamorph' は将来 'shapeshift' 等へリネーム予定（現在はセーブ・オンライン同期互換のため維持）
  metamorph: {
    name: '変幻',
    icon: '❓',
    desc: () =>
      '召喚時、全カードの中からランダムに1枚に変幻し、その能力を発動する。',
  },
  resurrect: {
    name: '復活',
    icon: '⚰️',
    desc: (val, sk) => {
      const targetIds = resolveTargetIds(sk, 'resurrect');
      const isExcludeBoard =
        sk?.excludeBoard ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'resurrect')?.excludeBoard
          : false);
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const links = createCardLinkSegments(targetIds);
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、自分の墓地から自分の場にいない'
              : '召喚時、自分の墓地から',
          },
          ...links,
          {
            type: 'text',
            value:
              targetIds.length > 1
                ? 'のいずれか1枚を選択して配置する。'
                : 'を1枚選択して配置する。',
          },
        ];
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'resurrect')?.targetKeyword
          : null);
      if (targetKeyword) {
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、自分の墓地から自分の場にいない'
              : '召喚時、自分の墓地から',
          },
          {
            type: 'link',
            value: `「${targetKeyword}」カード`,
            targetKeyword,
          },
          {
            type: 'text',
            value: 'を1枚選択して配置する。',
          },
        ];
      }
      if (isExcludeBoard) {
        return `召喚時、自分の墓地から自分の場にいないパワー${val}以下のカード1枚を選択して配置する。`;
      }
      return `召喚時、自分の墓地からパワー${val}以下のカード1枚を選択して配置する。`;
    },
  },
  summon: {
    name: '召喚',
    icon: '📢',
    desc: (val, sk) => {
      const targetIds = resolveTargetIds(sk, 'summon');
      const isExcludeBoard =
        sk?.excludeBoard ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'summon')?.excludeBoard
          : false);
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
        const powerText =
          val !== undefined && val !== null ? `パワー${val}以下の` : '';
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? `召喚時、手札から自分の場にいない${powerText}トークンカード1枚を召喚できる。そうした場合、手札に`
              : `召喚時、手札から${powerText}トークンカード1枚を召喚できる。そうした場合、手札に`,
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      const isSelf = Boolean(
        sk?.self ||
        sk?.targetSelf ||
        (Array.isArray(sk?.skills) &&
          sk.skills.some((s) => s.id === 'summon' && (s.self || s.targetSelf)))
      );
      if (isSelf) {
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、手札から自分の場にいない自身と同じカード1枚を召喚できる。そうした場合、手札に'
              : '召喚時、手札から自身と同じカード1枚を召喚できる。そうした場合、手札に',
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const links = createCardLinkSegments(targetIds);
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、手札から自分の場にいない'
              : '召喚時、手札から',
          },
          ...links,
          {
            type: 'text',
            value:
              targetIds.length > 1
                ? 'のいずれか1枚を召喚できる。そうした場合、手札に'
                : 'を1枚召喚できる。そうした場合、手札に',
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'summon')?.targetKeyword
          : null);
      if (targetKeyword) {
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、手札から自分の場にいない'
              : '召喚時、手札から',
          },
          {
            type: 'link',
            value: `「${targetKeyword}」カード`,
            targetKeyword,
          },
          {
            type: 'text',
            value: 'を1枚召喚できる。そうした場合、手札に',
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      const targetSkills = resolveTargetSkills(sk, 'summon');
      if (targetSkills.length > 0) {
        const links = [];
        targetSkills.forEach((sId, idx) => {
          if (idx > 0) links.push({ type: 'text', value: '、' });
          const skDef = SKILLS?.[sId];
          const name = skDef ? skDef.name : sId;
          links.push({
            type: 'link',
            value: `「${name}」`,
            targetSkillId: sId,
          });
        });
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? '召喚時、手札から自分の場にいない'
              : '召喚時、手札から',
          },
          ...links,
          {
            type: 'text',
            value:
              targetSkills.length > 1
                ? '能力のいずれかを持つカード1枚を召喚できる。そうした場合、手札に'
                : '能力を持つカード1枚を召喚できる。そうした場合、手札に',
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      if (val !== undefined && val !== null) {
        return [
          {
            type: 'text',
            value: isExcludeBoard
              ? `召喚時、手札から自分の場にいないパワー${val}以下のカード1枚を召喚できる。そうした場合、手札に`
              : `召喚時、手札からパワー${val}以下のカード1枚を召喚できる。そうした場合、手札に`,
          },
          {
            type: 'link',
            value: '「虚空（パワー0）」',
            targetId: 'token_void',
          },
          { type: 'text', value: 'を加える。' },
        ];
      }
      return [
        {
          type: 'text',
          value: isExcludeBoard
            ? '召喚時、手札から自分の場にいないカードを召喚できる。そうした場合、手札に'
            : '召喚時、手札からカードを召喚できる。そうした場合、手札に',
        },
        {
          type: 'link',
          value: '「虚空（パワー0）」',
          targetId: 'token_void',
        },
        { type: 'text', value: 'を加える。' },
      ];
    },
  },
  assemble: {
    name: '召集',
    icon: '📣',
    desc: (val, sk) => {
      const isSelf = Boolean(
        sk?.self ||
        sk?.targetSelf ||
        (Array.isArray(sk?.skills) &&
          sk.skills.some(
            (s) => s.id === 'assemble' && (s.self || s.targetSelf)
          ))
      );
      if (isSelf) {
        return '召喚時、デッキから自身と同じカード1枚を自分のレーンに召喚する。';
      }
      const targetIds = resolveTargetIds(sk, 'assemble');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const links = createCardLinkSegments(targetIds);
        return [
          { type: 'text', value: '召喚時、デッキから' },
          ...links,
          {
            type: 'text',
            value:
              targetIds.length > 1
                ? 'のいずれか1枚を自分のレーンに召喚する。'
                : 'を1枚自分のレーンに召喚する。',
          },
        ];
      }
      const targetKeyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'assemble')?.targetKeyword
          : null);
      if (targetKeyword) {
        return [
          { type: 'text', value: '召喚時、デッキから' },
          {
            type: 'link',
            value: `「${targetKeyword}」カード`,
            targetKeyword,
          },
          {
            type: 'text',
            value: '1枚を自分のレーンに召喚する。',
          },
        ];
      }
      if (val !== undefined && val !== null) {
        return [
          {
            type: 'text',
            value: `召喚時、デッキからパワー${val}以下のカード1枚を自分のレーンに召喚する。`,
          },
        ];
      }
      return [
        {
          type: 'text',
          value: '召喚時、デッキからカード1枚を自分のレーンに召喚する。',
        },
      ];
    },
  },
  standby: {
    name: '待機',
    icon: '⏳',
    desc: (val) =>
      `召喚時、自身を${val}ターンの間「スタン」状態（攻撃せず、敵カードや敵リーダーにダメージを与えられない）にする。`,
  },
  /*
  // 【未実装】劣化能力は現時点では実装を見送り
  deteriorate: {
    name: '劣化',
    icon: '🟤',
    desc: (val) =>
      `召喚時、自身を「腐食${val || 1}」状態（自分のターン開始時、パワー-${val || 1}）にする。`,
  },
  */
  artillery: {
    name: '砲撃',
    icon: '💥',
    desc: (val) => `召喚時、相手リーダーに${val}ダメージ`,
  },
  decree: {
    name: '宣告',
    icon: '🔔',
    desc: (val) =>
      `召喚時、相手リーダーに手札の「宣告」を持つカードの枚数×${val || 4}ダメージ`,
  },
  shuffle: {
    name: '攪乱',
    icon: '🃏',
    /**
     * 「攪乱」スキルの説明テキストを生成する。
     * お互いの手札のみを全てデッキに戻した後、トークンを含め減った手札と同数のカードを引き直す。
     * @returns {string} スキル説明文
     */
    desc: () =>
      '召喚時、お互いの手札を全てデッキに戻す。その後、お互いに減った手札と同数のカードを引く。',
  },
  servant: {
    name: '使役',
    icon: '✨',
    desc: (val, sk) => {
      const summonId =
        sk?.summonId ||
        sk?.tokenId ||
        sk?.skills?.find((s) => s.id === 'servant')?.summonId;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return [
          { type: 'text', value: '召喚時、自分のレーンに、' },
          {
            type: 'link',
            value: `「${summonCard.name}（パワー${val}）」`,
            targetId: summonId,
          },
          { type: 'text', value: 'を配置する。' },
        ];
      }
      return `召喚時、自分のレーンに、パワー${val}のトークンを配置する。`;
    },
  },
  ambush: {
    name: '奇襲',
    icon: '✨',
    desc: (val, sk) => {
      const summonId =
        sk?.summonId || sk?.skills?.find((s) => s.id === 'ambush')?.summonId;
      const summonCard = summonId
        ? CARD_MASTER.find((c) => c.id === summonId)
        : null;
      if (summonCard) {
        return [
          { type: 'text', value: '召喚時、自分のレーンに、' },
          {
            type: 'link',
            value: `「${summonCard.name}（パワー${val}）」`,
            targetId: summonId,
          },
          {
            type: 'text',
            value:
              'を配置する。その後、そのレーンのカードをただちに攻撃させる。',
          },
        ];
      }
      return `召喚時、自分のレーンに、パワー${val}のトークンを配置する。その後、そのレーンのカードをただちに攻撃させる。`;
    },
  },
  startup: {
    name: '起動',
    icon: '🏍',
    /**
     * 「起動」スキルの説明テキストを生成する。
     * 自身の上にカードを重ねた時、1回まで身代わりとして自身の「スタン」状態と「防御」をなくす。
     * @returns {string} スキル説明文
     */
    desc: () =>
      '1回まで自身の上にカードを配置するとき、代わりに自身の「スタン」状態と「防御」をなくす。(重ねたカードは墓地に送られる)',
  },
  immune: {
    name: '無効',
    icon: '🚫',
    desc: () => '能力による破壊やダメージを受けない。',
  },
  dodge: {
    name: '回避',
    icon: '🪶',
    desc: (val) =>
      `${val}以上のダメージを無効化する。（「スタン」状態の場合は無効）`,
  },
  fate: {
    name: '運命',
    icon: '🎲',
    desc: () => '召喚時、5/6で相手に1~3ダメージ、1/6で自分に6ダメージ。',
  },
  salvage: {
    name: '回収',
    icon: '🧲',
    desc: (val) =>
      `召喚時、手札を${val || 1}枚まで捨て、同数自分の墓地からカードを手札に加える。`,
  },
  reinforce: {
    name: '増援',
    icon: '🪖',
    desc: (val) =>
      `召喚時、手札を${val || 1}枚まで捨て、同数自身と同じパワーのトークンを手札に加える。`,
  },
  extort: {
    name: '簒奪',
    icon: '💰',
    desc: (val) => [
      {
        type: 'text',
        value: `相手リーダーに戦闘ダメージを与えた時、相手の手札のカード${val || 1}枚を捨て、同数`,
      },
      { type: 'link', value: `「虚空（パワー0）」`, targetId: 'token_void' },
      { type: 'text', value: 'を加える。（左優先）' },
    ],
  },
  toxic: {
    name: '有毒',
    icon: '🧪',
    desc: (val) =>
      `召喚時、正面のカードを「腐食${val || 1}」状態（自分のターン開始時、パワー-${val || 1}）にする。`,
  },
  convert: {
    name: '対価',
    icon: '⚖',
    desc: (val) => [
      { type: 'text', value: `召喚時、手札を${val || 1}枚捨て、同数` },
      { type: 'link', value: `「虚空（パワー0）」`, targetId: 'token_void' },
      { type: 'text', value: 'を加える。' },
    ],
  },
  madness: {
    name: '狂気',
    icon: '🦠',
    desc: () => '手札から捨てられた時、自分のレーンに召喚できる。',
  },
  reanimate: {
    name: '反魂',
    icon: '👻',
    /**
     * 「反魂」スキルの説明テキストを生成する。
     * @returns {string} スキル説明文
     */
    desc: () => 'デッキから墓地に送られた時、自分のレーンに召喚できる。',
  },
  dispel: {
    name: '解除',
    icon: '🔓',
    /**
     * 「解除」スキルの説明テキストを生成する。
     * @returns {string} スキル説明文
     */
    desc: () =>
      `召喚時、お互いの場の全ての「装備」を解除し、「装備」を持つカードを全て破壊する。（解除されたカードは、装備カードの元々のパワーと能力を失う）`,
  },
  invade: {
    name: '侵略',
    icon: '🛸',
    desc: () => '召喚時、自分の墓地のカードの種類1枚につきパワーを+1する。',
  },
  replicate: {
    name: '複製',
    icon: '👯',
    desc: () =>
      '召喚時、最もパワーが高い自分の他のカード1体のパワー分、自身のパワーを+する。',
  },
  equip: {
    name: '装備',
    icon: '🗡️',
    desc: () =>
      'カードが配置されているレーンに配置するとき、下のカードに自身と同じパワーと能力を付与する。',
  },
  phase: {
    name: '位相',
    icon: '🌫️',
    desc: () =>
      '「位相」か「防御」を持たないカードと戦闘を行わず、互いにリーダーを直接攻撃する。（「スタン」状態の場合は無効）',
  },
  petrify: {
    name: '石化',
    icon: '🗿',
    desc: () => [
      { type: 'text', value: '召喚時、正面のカードを' },
      {
        type: 'link',
        value: '「石像（パワー5、防御、頑丈）」',
        targetId: 'token_statue',
      },
      {
        type: 'text',
        value: 'に変身させる。（破壊時、元のカードが墓地に置かれる）',
      },
    ],
  },
  oblivion: {
    name: '沈黙',
    icon: '⚪',
    desc: () => '召喚時、お互いの場のカードの全ての能力をなくす。',
  },
  silence: {
    name: '忘却',
    icon: '🫧',
    /**
     * 「忘却」スキルの説明テキストを生成する。
     * 召喚時、正面のカードの全ての能力を無効化する。
     * @returns {string} スキル説明文
     */
    desc: () => '召喚時、正面のカードの全ての能力をなくす。',
  },
  trigger: {
    name: '誘発',
    icon: '⚡',
    /**
     * 「誘発」スキルの説明セグメントを生成する。
     * 相手がカードを召喚したとき手札から割り込んで召喚し、「虚空（パワー0）」を手札に加える。
     * @returns {Array<object>} テキストセグメント配列
     */
    desc: () => [
      {
        type: 'text',
        value:
          '相手がカードを召喚したとき、手札から召喚できる。そうした場合、手札に',
      },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      { type: 'text', value: 'を加える。' },
    ],
  },
  call: {
    name: '号令',
    icon: '📯',
    desc: (val, sk) => {
      const targetIds = resolveTargetIds(sk, 'call');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const links = createCardLinkSegments(targetIds);
        return [
          {
            type: 'text',
            value: '召喚時、自分のデッキの一番上のカードを公開し、',
          },
          ...links,
          {
            type: 'text',
            value:
              targetIds.length > 1
                ? 'のいずれかなら自分のレーンに召喚できる。'
                : 'なら自分のレーンに召喚できる。',
          },
        ];
      }
      const keyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'call')?.targetKeyword
          : null);
      if (keyword) {
        return [
          {
            type: 'text',
            value: '召喚時、自分のデッキの一番上のカードを公開し、',
          },
          {
            type: 'link',
            value: `「${keyword}」カード`,
            targetKeyword: keyword,
          },
          { type: 'text', value: 'なら自分のレーンに召喚できる。' },
        ];
      }
      if (val !== undefined && val !== null) {
        return `召喚時、自分のデッキの一番上のカードを公開し、パワーが${val}以下なら自分のレーンに召喚できる。`;
      }
      return '召喚時、自分のデッキの一番上のカードを公開し、自分のレーンに召喚できる。';
    },
  },
  bless: {
    name: '祝福',
    icon: '🕯️',
    desc: (val) => `召喚時、手札のカード1枚を選択してパワーを+${val}する。`,
  },
  challenge: {
    name: '挑戦',
    icon: '🥋',
    desc: () => '正面にカードが置かれているレーンにしか召喚できない。',
  },
  move: {
    name: '移動',
    icon: '🏃',
    desc: () =>
      '自分のターン開始時、隣のレーンに移動できる。（「スタン」状態の場合は無効）',
  },
  freeze: {
    name: '凍結',
    icon: '❄️',
    desc: (val) =>
      `召喚時、正面とその隣のカードを${val}ターンの間「スタン」状態（攻撃せず、敵カードや敵リーダーにダメージを与えられない）にする。`,
  },
  loss: {
    name: '喪失',
    icon: '🕳️',
    desc: (val) => `召喚時、自分のデッキの上から${val}枚墓地に送る。`,
  },
  teleport: {
    name: '神出',
    icon: '🎩',
    desc: () =>
      '自分のターン開始時、ランダムな自分の空きレーンに移動する。（「スタン」状態の場合は無効）',
  },
  brutal: {
    name: '暴虐',
    icon: '🌪️',
    desc: (val) => `攻撃時、隣のカードに${val}ダメージ。`,
  },
  absorb: {
    name: '吸収',
    icon: '💖',
    desc: () =>
      '戦闘ダメージを与えた時、自分リーダーのHPをその数値の半分回復する（端数切り捨て）。',
  },
  decay: {
    name: '減衰',
    icon: '⏬',
    desc: () => '召喚時、パワーが半分になる。（端数切り捨て）',
  },
  seal: {
    name: '結界',
    icon: '🛑',
    desc: (val) =>
      `召喚時、正面のレーンを${val}ターン封印（召喚・配置・移動不可）する。`,
  },
  apex: {
    name: '頂点',
    icon: '☀️',
    desc: () =>
      '「伝説」を持つカードが配置されているレーンにしか召喚できない。',
  },
  retaliate: {
    name: '報復',
    icon: '🔥',
    desc: (val) => `自分の場のカードが破壊された時、パワーを+${val || 2}する。`,
  },
  puppet: {
    name: '傀儡',
    icon: '🧵',
    desc: (val) =>
      `召喚時、相手の墓地からパワー${val}以下のカード1枚を選択して配置する。`,
  },
  union: {
    name: '合体',
    icon: '🔗',
    desc: (val, sk) => {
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
        return '配置時、「対応するカード」の上に重ねた場合に「特別なカード」になる。';
      }

      const summonStr = summonCard
        ? `「${summonCard.name}」`
        : '「特別なカード」';

      let targetSegments = [];
      if (targetCard) {
        targetSegments = [
          { type: 'link', value: `「${targetCard.name}」`, targetId: targetId },
        ];
      } else if (Array.isArray(targetIds) && targetIds.length > 0) {
        targetSegments = createCardLinkSegments(targetIds);
      } else if (typeof targetKeyword === 'string' && targetKeyword) {
        targetSegments = [
          {
            type: 'link',
            value: `「${targetKeyword}」カード`,
            targetKeyword,
          },
        ];
      } else {
        targetSegments = [{ type: 'text', value: '「対応するカード」' }];
      }

      return [
        { type: 'text', value: '配置時、' },
        ...targetSegments,
        { type: 'text', value: 'の上に重ねた場合に' },
        { type: 'link', value: summonStr, targetId: summonId || null },
        { type: 'text', value: 'になる。' },
      ];
    },
  },
  crush: {
    name: '粉砕',
    icon: '🔨',
    desc: () =>
      `召喚時、お互いの場の「防御」を持つカードと「スタン」状態のカードを全て破壊する。`,
  },
  treason: {
    name: '反逆',
    icon: '👑',
    desc: () => `召喚時、お互いの場の「伝説」を持つカードを全て破壊する。`,
  },
  substitute: {
    name: '身替',
    icon: '🪵',
    desc: () => '隣のレーンの味方に戦闘で受けるダメージを肩代わりさせる。',
  },
  adversity: {
    name: '逆境',
    icon: '🥀',
    desc: (val) =>
      `召喚時、相手の埋まっているレーンにつきパワーを${val >= 0 ? '+' : ''}${val}する`,
  },
  forge: {
    name: '鍛造',
    icon: '⚒️',
    desc: () => [
      {
        type: 'text',
        value:
          '召喚時、カードが配置されているレーンに手札から1枚「装備」を持つカードを召喚できる。または、「武装」を持つカードが配置されているレーンに手札から1枚カードを召喚できる。そうした場合、手札に',
      },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      { type: 'text', value: 'を加える。' },
    ],
  },
  hack: {
    name: '改竄',
    icon: '👾',
    desc: () => '召喚時、お互いのSPを合計し均等に振り分ける（端数切り捨て）',
  },
  double_power: {
    name: '倍化',
    icon: '⏫',
    desc: () => '召喚時、パワーが2倍になる。',
  },
  explore: {
    name: '探索',
    icon: '🗺️',
    desc: (val, sk) => {
      const targetIds = resolveTargetIds(sk, 'explore');
      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const links = createCardLinkSegments(targetIds);
        return [
          {
            type: 'text',
            value: '召喚時、デッキから',
          },
          ...links,
          {
            type: 'text',
            value:
              targetIds.length > 1
                ? 'のいずれか1枚まで選択して手札に加える。その後、手札を1枚捨ててデッキをシャッフルする。'
                : 'を1枚まで選択して手札に加える。その後、手札を1枚捨ててデッキをシャッフルする。',
          },
        ];
      }
      const keyword =
        sk?.targetKeyword ||
        (Array.isArray(sk?.skills)
          ? sk.skills.find((s) => s.id === 'explore')?.targetKeyword
          : null);
      if (keyword) {
        return [
          {
            type: 'text',
            value: '召喚時、デッキから',
          },
          {
            type: 'link',
            value: `「${keyword}」カード`,
            targetKeyword: keyword,
          },
          {
            type: 'text',
            value:
              'を1枚まで選択して手札に加える。その後、手札を1枚捨ててデッキをシャッフルする。',
          },
        ];
      }
      return '召喚時、デッキからカードを1枚まで選択して手札に加える。その後、手札を1枚捨ててデッキをシャッフルする。';
    },
  },
  possession: {
    name: '憑依',
    icon: '💞',
    desc: () =>
      '戦闘で受けるダメージをリーダーに肩代わりさせる。また、カードを装備できず、装備になれない。',
  },
  // TODO: 内部ID 'awake' は将来 'transform' 等へリネーム予定（現在はセーブ・オンライン同期互換のため維持）
  awake: {
    name: '変身',
    icon: '💎',
    desc: (val, sk) => {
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
        return [
          { type: 'text', value: '自分のターン開始時、同じレーンに' },
          {
            type: 'link',
            value: `「${summonCard.name}（パワー${val}）」`,
            targetId: summonId,
          },
          { type: 'text', value: 'を配置する。' },
        ];
      }
      return `自分のターン開始時、同じレーンにパワー${val}のトークンを配置する。`;
    },
  },
  // TODO: 内部ID 'awake_legendary' は将来 'transform_legendary' 等へリネーム予定（現在はセーブ・オンライン同期互換のため維持）
  awake_legendary: {
    name: '変身(伝説)',
    icon: '💎',
    desc: (val, sk) => {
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
        return [
          { type: 'text', value: '自分のターン開始時、同じレーンに' },
          {
            type: 'link',
            value: `「${summonCard.name}（パワー${val}/伝説）」`,
            targetId: summonId,
          },
          { type: 'text', value: 'を配置する。' },
        ];
      }
      return `自分のターン開始時、同じレーンにパワー${val}の伝説トークンを配置する。`;
    },
  },
  cleave: {
    name: '一掃',
    icon: '🧹',
    desc: () =>
      '攻撃時、肩代わりを無視して正面とその隣のレーンに分散して戦闘ダメージを与える。（左>中央>右優先）',
  },
  leap: {
    name: '跳躍',
    icon: '⏭️',
    desc: () =>
      '召喚時、追加のターンを1回行う。（ただし、追加ターン中はSPは溜まらず攻撃もできない）',
  },
  arm_self: {
    name: '武装',
    icon: '🦾',
    desc: () =>
      '1回まで自身の上にカードを配置するとき、自身にそのカードと同じパワーと能力を付与する。',
  },
  burial: {
    name: '埋葬',
    icon: '⚱️',
    desc: (val) => `召喚時、相手のデッキの上から${val}枚墓地に送る。`,
  },
  recurse: {
    name: '再帰',
    icon: '♻️',
    desc: (val) =>
      `召喚時、お互いの墓地のカードを${val}枚まで選択してデッキに戻し、お互いのデッキをシャッフルする。`,
  },
  grave_keeper: {
    name: '墓守',
    icon: '🗝️',
    desc: () => '場に居る限り、お互いに墓地のカードを選択できない。',
  },
  miasma: {
    name: '瘴気',
    icon: '☣️',
    desc: () =>
      '場に居る限り、お互いにHPを回復する代わりに同じ値のダメージを受ける。',
  },
  reverse: {
    name: '反転',
    icon: '↕️',
    desc: () =>
      '場に居る限り、お互いの場のカードのパワー上昇・減少の値が反転する。（ダメージ・装備・乗算は対象外）',
  },
  watch: {
    name: '監視',
    icon: '👁',
    /**
     * 「監視」スキルの説明テキストを生成する。
     * 場に居る限り、お互いにデッキ（特殊デッキを含む）からカードを召喚・配置できなくする盤面影響パッシブ。
     *
     * @returns {string} スキル説明文
     */
    desc: () => '場に居る限り、お互いにデッキからカードを召喚、配置できない。',
  },
  cull: {
    name: '選別',
    icon: '🫳',
    desc: (val) =>
      `召喚時、相手は自分のカードを${val || 1}枚選択して破壊する。`,
  },
  execute: {
    name: '処刑',
    icon: '🪓',
    desc: (val) => `召喚時、自分のカードを${val || 1}枚選択して破壊する。`,
  },
  dominate: {
    name: '支配',
    icon: '🧠',
    desc: (val) =>
      `召喚時、相手のパワー${val}以下のカード1枚を選択して正面のレーンに移動する。`,
  },
  buff_void: {
    name: '強化(虚)',
    icon: '🔼',
    desc: (val) => [
      { type: 'text', value: '召喚時、自分の手札の' },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: `1枚につきパワーを${val >= 0 ? '+' : ''}${val}する。`,
      },
    ],
  },
  snipe_void: {
    name: '狙撃(虚)',
    icon: '🎯',
    desc: (val) => [
      { type: 'text', value: '召喚時、自分の手札の' },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: `1枚につき相手の場の最大パワーのカード1枚に${val || 4}ダメージ。（同値の場合は左優先）`,
      },
    ],
  },
  heal_void: {
    name: '回復(虚)',
    icon: '💚',
    desc: (val) => [
      { type: 'text', value: '召喚時、自分の手札の' },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: `1枚につき自分リーダーのHPを${val || 3}回復する。`,
      },
    ],
  },
  support_void: {
    name: '援護(虚)',
    icon: '🚩',
    desc: (val) => [
      { type: 'text', value: '召喚時、自分の手札の' },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: `1枚につき隣のカードのパワーを+${val || 2}する。`,
      },
    ],
  },
  samsara: {
    name: '輪廻',
    icon: '🔄',
    desc: () =>
      'ターン開始時、お互いの手札を全て捨てる。その後、お互いにカードを3枚引く。',
  },
  grant: {
    name: '付与',
    icon: '🪬',
    /**
     * 「付与」スキルの説明テキストを生成する。
     * 対象能力（`targetSkill`）が指定されている場合は該当能力名を含む具体的な説明文を、
     * 未指定（スキル図鑑・フィルタ一覧など）の場合は汎用説明文を返す。
     *
     * @param {number|undefined} val - スキル値（未使用）
     * @param {object|null|undefined} sk - スキルオブジェクトまたはカードオブジェクト
     * @returns {string} スキル説明文
     */
    desc: (val, sk) => {
      const targetSkills = resolveTargetSkills(sk, 'grant');
      if (targetSkills.length > 0) {
        const targetNames = targetSkills
          .map((sId) => `「${SKILLS?.[sId]?.name || sId}」`)
          .join('、');
        return `召喚時、自分の場のカード1体を選択し、${targetNames}を付与する。`;
      }
      return '召喚時、自分の場のカード1体を選択し、指定された能力を付与する。';
    },
  },
  buff: {
    name: '強化',
    icon: '🔼',
    /**
     * 「強化」スキルの説明テキストを生成する。
     * 召喚時、自身のパワーを指定値上昇させる自己強化能力。
     * @param {number} [val=1] - 上昇するパワー値
     * @returns {string} スキル説明文
     */
    desc: (val) => `召喚時、自身のパワーを+${val || 1}する。`,
  },
  inspire: {
    name: '鼓舞',
    icon: '🎺',
    /**
     * 「鼓舞」スキルの説明テキストを生成する。
     * 召喚時、自分の場の自身以外の味方カード1体を選択してパワーを指定値上昇させるサポート能力。
     * @param {number} [val=1] - 上昇するパワー値
     * @returns {string} スキル説明文
     */
    desc: (val) =>
      `召喚時、自分の場の自身以外のカード1体を選択し、そのパワーを+${val || 1}する。`,
  },
  supremacy: {
    name: '覇道',
    icon: '🐉',
    /**
     * 「覇道」スキルの説明テキストを生成する。
     * 自分の場に自身以外の元々のパワー6以上のカードが存在する場合、
     * カード定義の supremacySkills に列挙された能力を発動する条件スキル。
     * @returns {string} スキル説明文
     */
    desc: () =>
      '召喚時、自分の場に自身以外の元々のパワーが6以上のカードが存在する場合に以下の能力を発動する。',
  },
  unleash: {
    name: '解放',
    icon: '⛓️‍💥',
    /**
     * 「解放」スキルの説明テキストを生成する。
     * 召喚時、自身の「スタン」状態と「防御」をなくす。
     * @returns {string} スキル説明文
     */
    desc: () => '召喚時、自身の「スタン」状態と「防御」をなくす。',
  },
  all_forms: {
    name: '万相',
    icon: '🎭',
    /**
     * 「万相」スキルの説明テキストを生成する。
     * バトル中、すべてのカード名と同じとして扱う常時パッシブ能力。
     * @returns {string} スキル説明文
     */
    desc: () => 'バトル中、すべてのカード名と同じとして扱う。',
  },
  protection: {
    name: '保護',
    icon: '🪽',
    /**
     * 「保護」スキルの説明テキストを生成する。
     * 召喚時、自分の場のカード1体を選択し、次の自分のターン開始時まで「加護」（全てのダメージを受けず、破壊されない）を付与する。
     * @returns {string} スキル説明文
     */
    desc: () =>
      '召喚時、自分の場のカード1体を選択し、次の自分のターン開始時まで「加護」状態（全てのダメージを受けず、破壊されない）にする。',
  },
  invoke: {
    name: '招来',
    icon: '🔯',
    /**
     * 「招来」スキルの説明セグメントを生成する。
     * 召喚時、自分の手札と場のカードを望む数捨て、その合計パワー以下の「降臨」を持つカード1枚を
     * 手札またはデッキから召喚し、減った手札と同数の「虚空（パワー0）」を手札に加える。
     * @returns {Array<object>} テキストセグメント配列
     */
    desc: () => [
      {
        type: 'text',
        value:
          '召喚時、自分の手札と場のカードを望む数捨て、その合計パワー以下の',
      },
      { type: 'link', value: '「降臨」', targetSkillId: 'advent' },
      {
        type: 'text',
        value:
          'を持つカード1枚を手札またはデッキから召喚できる。減った手札と同数の',
      },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: 'を手札に加える。',
      },
    ],
  },
  advent: {
    name: '降臨',
    icon: '🏛️',
    /**
     * 「降臨」スキルの説明テキストを生成する。
     * 手札からの通常召喚は行えず、カードやリーダーの能力によってのみ召喚できる制約能力。
     * @returns {string} スキル説明文
     */
    desc: () => 'カード・リーダーの能力以外で召喚できない。',
  },
  evolve: {
    name: '進化',
    icon: '🌟',
    /**
     * 「進化（evolve）」スキルの説明セグメントを生成する。
     * 召喚時、自分の手札と場のカードを望む数捨て、捨てたカードが「覚醒」に書かれたカード1枚を
     * 特殊デッキから召喚でき、減った手札と同数の「虚空（パワー0）」を手札に加える。
     * @returns {Array<object>} テキストセグメント配列
     */
    desc: () => [
      {
        type: 'text',
        value: '召喚時、自分の手札と場のカードを望む数捨て、捨てたカードが',
      },
      { type: 'link', value: '「覚醒」', targetSkillId: 'awakening' },
      {
        type: 'text',
        value:
          'に書かれたカード1枚を特殊デッキから召喚できる。減った手札と同数の',
      },
      { type: 'link', value: '「虚空（パワー0）」', targetId: 'token_void' },
      {
        type: 'text',
        value: 'を手札に加える。',
      },
    ],
  },
  awakening: {
    name: '覚醒',
    icon: '💎',
    /**
     * 「覚醒（awakening）」スキルの説明セグメントを生成する。
     * メインデッキではなく特殊デッキ（最大10枚）に編成する専用カードであることと、
     * 進化召喚時に要求される素材カード条件（カードID・キーワード・スキル・パワー・OR/AND複合）を
     * 改行・リンク付き説明文として整形する。
     *
     * @param {number|undefined} _val - 未使用（スキル数値）
     * @param {object|null|undefined} sk - 覚醒スキル定義オブジェクトまたはカードオブジェクト
     * @returns {string|Array<object>} スキル説明文またはセグメント配列
     */
    desc: (_val, sk) =>
      buildMaterialDescSegments(sk, {
        lang: 'ja',
        getSkillName: (sId) => SKILLS[sId]?.name || sId,
      }),
  },
};

// 召喚時に発動するスキル（配置時は発動しない）
export const ACTIVE_SKILLS = [
  'snipe',
  'spread',
  'heal',
  'draw',
  'support',
  'clone',
  'lone_wolf',
  'berserk',
  'sacrifice',
  'bind',
  'quick',
  'hero',
  'charge',
  'spend',
  'stealth',
  'morph',
  'choice',
  'force',
  'metamorph',
  'resurrect',
  'standby',
  'artillery',
  'decree',
  'shuffle',
  'servant',
  'summon',
  'assemble',
  'ambush',
  'fate',
  'salvage',
  'reinforce',
  'toxic',
  // 'deteriorate', // 【未実装】劣化能力は現時点では実装を見送り
  'convert',
  'invade',
  'petrify',
  'call',
  'portent',
  'bless',
  'dispel',
  'freeze',
  'loss',
  'seal',
  'replicate',
  'crush',
  'adversity',
  'double_power',
  'explore',
  'decay',
  'puppet',
  'leap',
  'burial',
  'recurse',
  'forge',
  'hack',
  'cull',
  'execute',
  'dominate',
  'buff_void',
  'snipe_void',
  'heal_void',
  'support_void',
  'treason',
  'oblivion',
  'silence',
  'grant',
  'buff',
  'inspire',
  'supremacy',
  'unleash',
  'protection',
  'invoke',
  'evolve',
];

// 戦闘中やターン開始時など、継続的に影響を与えるスキル
export const PASSIVE_SKILLS = [
  'deadly',
  'sturdy',
  'guardian',
  'soul_bind',
  'growth',
  'defender',
  'split',
  'reflect',
  'legendary',
  'left_wing',
  'right_wing',
  'takeover',
  'pierce',
  'explode',
  'contract',
  'double_strike',
  'immune',
  'dodge',
  'extort',
  'phase',
  'challenge',
  'move',
  'brutal',
  'absorb',
  'apex',
  'retaliate',
  'substitute',
  'possession',
  'cleave',
  'arm_self',
  'grave_keeper',
  'miasma',
  'reverse',
  'watch',
  'awake',
  'awake_legendary',
  'startup',
  'intercept',
  'teleport',
  'samsara',
  'madness',
  'trigger',
  'reanimate',
  'all_forms',
  'advent',
  'awakening',
];

/**
 * トリガースキルID一覧定数（相手召喚時や手札・山札から墓地に送られた時などの特殊タイミングで発動）
 */
export const TRIGGER_SKILL_IDS = ['trigger', 'madness', 'reanimate'];

/**
 * 盤面配置制約スキルID一覧定数（配置完了後は役割を終えるスキル）
 * ※「伝説 (legendary)」は盤面上の「反逆」や「頂点」の参照対象となるため除外（表示維持）します。
 */
export const CONSTRAINT_DISMISS_SKILL_IDS = [
  'left_wing',
  'right_wing',
  'takeover',
  'challenge',
  'apex',
  'advent',
  'awakening',
];

/**
 * 盤面配置時に最初からバッジを非表示にするスキルID一覧定数
 * 盤面着地後は効果を持たないトリガースキルおよび伝説を除く制約スキルを含みます。
 */
export const BOARD_NEVER_SHOW_SKILL_IDS = [
  ...TRIGGER_SKILL_IDS,
  ...CONSTRAINT_DISMISS_SKILL_IDS,
];

export const SKILL_CATEGORIES = [
  {
    id: 'active',
    name: 'アクティブスキル (召喚時に発動)',
    groups: [
      {
        name: 'ダメージ',
        skills: ['snipe', 'snipe_void', 'spread'],
      },
      {
        name: 'リーダーダメージ',
        skills: ['artillery', 'decree', 'fate'],
      },
      {
        name: '回復',
        skills: ['heal', 'heal_void'],
      },
      {
        name: 'SP',
        skills: ['charge', 'hack'],
      },
      {
        name: '召喚',
        skills: ['summon', 'assemble', 'call', 'forge', 'invoke', 'evolve'],
      },
      {
        name: '配置',
        skills: ['servant', 'ambush', 'clone', 'resurrect', 'puppet'],
      },
      {
        name: 'パワー上昇',
        skills: [
          'buff',
          'buff_void',
          'lone_wolf',
          'hero',
          'adversity',
          'double_power',
          'replicate',
          'portent',
          'invade',
          'support',
          'support_void',
          'inspire',
          'bless',
        ],
      },
      {
        name: '能力・状態付与：味方',
        skills: ['stealth', 'unleash', 'protection', 'grant'],
      },
      {
        name: '能力・状態付与：敵',
        skills: ['bind', 'freeze', 'toxic', 'seal', 'petrify', 'silence'],
      },
      {
        name: '能力・状態付与：全体',
        skills: ['oblivion'],
      },
      {
        name: '手札・山札操作',
        skills: [
          'draw',
          'salvage',
          'reinforce',
          'explore',
          'burial',
          'recurse',
          'shuffle',
          'morph',
        ],
      },
      {
        name: '行動変化・特殊',
        skills: ['quick', 'leap', 'dominate', 'metamorph'],
      },
      {
        name: '破壊',
        skills: ['cull', 'crush', 'treason', 'dispel'],
      },
      { name: '選択・命令・覇道', skills: ['choice', 'force', 'supremacy'] },
      {
        name: 'デメリット',
        skills: [
          'sacrifice',
          'berserk',
          'convert',
          'loss',
          'spend',
          'standby',
          // 'deteriorate', // 【未実装】劣化能力は現時点では実装を見送り
          'execute',
          'decay',
        ],
      },
    ],
  },
  {
    id: 'passive',
    name: 'パッシブスキル (継続・戦闘時効果)',
    groups: [
      {
        name: '戦闘補正',
        skills: ['sturdy', 'double_strike', 'deadly', 'pierce', 'cleave'],
      },
      {
        name: '戦闘時・撃破時',
        skills: ['soul_bind', 'absorb', 'extort'],
      },
      {
        name: '破壊時',
        skills: ['split', 'retaliate'],
      },
      {
        name: 'ターン開始時',
        skills: [
          'growth',
          'intercept',
          'awake',
          'awake_legendary',
          'samsara',
          'move',
          'teleport',
        ],
      },
      {
        name: '肩代わり',
        skills: ['guardian', 'substitute', 'possession', 'reflect'],
      },
      {
        name: '耐性',
        skills: ['immune', 'dodge'],
      },
      {
        name: '盤面影響',
        skills: ['phase', 'grave_keeper', 'miasma', 'reverse', 'watch'],
      },
      {
        name: 'その他',
        skills: ['equip', 'arm_self', 'startup', 'union', 'all_forms'],
      },
      {
        name: 'デメリット',
        skills: ['defender', 'explode', 'brutal', 'contract'],
      },
    ],
  },
  {
    id: 'trigger',
    name: 'トリガースキル (特殊タイミング)',
    groups: [
      {
        name: '召喚',
        skills: ['trigger', 'madness', 'reanimate'],
      },
    ],
  },
  {
    id: 'constraint',
    name: '制約スキル (召喚ルール制限)',
    groups: [
      {
        name: '配置制約',
        skills: [
          'legendary',
          'left_wing',
          'right_wing',
          'takeover',
          'challenge',
          'apex',
          'advent',
          'awakening',
        ],
      },
    ],
  },
];

/**
 * 相手リーダーに直接ダメージを与えるカードスキルID一覧定数
 * バトルボーナス「攻撃以外のダメージで勝利 (win_by_skill)」の判定等で使用されます。
 */
export const DAMAGE_PLAYER_SKILL_IDS = ['artillery', 'decree', 'fate'];

/**
 * 運命（fate）スキルのAI思考シミュレーション用最大見積もりダメージ定数（相手リーダーに3ダメージ）
 * 運命スキルは確率でダメージが変動する（5/6で1~3ダメージ、1/6で自傷6）が、
 * AIは思考シミュレーション時に常に最高の結果を想定して盤面・打点を評価する。
 */
export const FATE_ESTIMATED_DAMAGE = 3;

/**
 * 変幻（metamorph）スキルのAI思考シミュレーション用推定パワー定数
 * TODO: 内部ID 'metamorph' は将来 'shapeshift' 等へリネーム予定
 * 変幻スキルは全カードの中からランダムに選ばれるため、AIシミュレーションでは平均的な期待値パワー（5）として評価する。
 */
export const METAMORPH_ESTIMATED_POWER = 5;
