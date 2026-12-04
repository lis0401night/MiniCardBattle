/**
 * Mini Card Battle - 入手方法の表示定数と変換ヘルパー
 */
import { isEnglish, t } from '../../i18n/index.js';
import { getCharacterName } from '../../i18n/masterAccessors.js';
import { CHARACTERS } from './characters.js';
import { getPackById } from './packs.js';

export const OBTAIN_METHOD_MAP = {
  initial: '初期カード',
  exchange_defense: '交換所（防衛戦）',
  exchange_challenge: '交換所（試練の宮殿）',
  exchange_tournament: '交換所（夢幻の闘技祭）',
  exchange_fortune: '交換所（運命の邂逅）',
  exchange_high: '交換所（高難易度）',
  achievement: '実績',
  token: 'トークン（特殊効果による配置）',
  gacha: 'ガチャなど',
};

const DIFFICULTY_MAP = {
  easy: '初級',
  normal: '中級',
  hard: '上級',
  high: '超級',
};

/**
 * 入手方法のID配列を現在言語の表示用テキストに変換します。
 * @param {string[]} obtainIds - 入手方法ID配列
 * @param {boolean} [isToken=false] - トークンカードかどうか
 * @returns {string} スラッシュで結合した表示用テキスト
 */
export function getObtainMethodsText(obtainIds, isToken = false) {
  const useEn = isEnglish();
  if (isToken) {
    return useEn ? t('ui:obtain.token') : OBTAIN_METHOD_MAP.token;
  }
  if (!Array.isArray(obtainIds) || obtainIds.length === 0) {
    return useEn ? t('ui:obtain.gacha') : OBTAIN_METHOD_MAP.gacha;
  }

  const texts = obtainIds.map((id) => {
    if (OBTAIN_METHOD_MAP[id]) {
      return useEn ? t(`ui:obtain.${id}`) : OBTAIN_METHOD_MAP[id];
    }

    // チュートリアルの場合 (例: android_tutorial)
    const tutorialMatch = id.match(/^([a-zA-Z0-9_]+)_tutorial$/);
    if (tutorialMatch) {
      const charId = tutorialMatch[1];
      const charName = useEn
        ? getCharacterName(charId, true)
        : (CHARACTERS[charId]?.name || charId).split(/[\s\u3000]+/).pop();
      return useEn
        ? t('ui:obtain.tutorialFormat', { charName })
        : `${charName}（チュートリアル）`;
    }

    // 敵デッキIDの場合 (例: android_easy, cthulhu_high)
    const match = id.match(/^([a-zA-Z0-9_]+)_(easy|normal|hard|high)$/);
    if (match) {
      const charId = match[1];
      const diffKey = match[2];
      const charName = useEn
        ? getCharacterName(charId, true)
        : (CHARACTERS[charId]?.name || charId).split(/[\s\u3000]+/).pop();
      const diffName = useEn
        ? t(`ui:obtain.difficulty.${diffKey}`)
        : DIFFICULTY_MAP[diffKey] || diffKey;
      return useEn
        ? t('ui:obtain.difficultyFormat', { charName, difficulty: diffName })
        : `${charName}（${diffName}）`;
    }

    // パックIDの場合 (例: pack_1, pack_2)
    const packMatch = id.match(/^pack_(\d+)$/);
    if (packMatch) {
      const packId = parseInt(packMatch[1], 10);
      const pack = getPackById(packId);
      const packName = useEn
        ? t(`ui:obtain.packs.${packId}`, { defaultValue: pack?.name || id })
        : pack?.name || id;
      return useEn
        ? t('ui:obtain.packFormat', { packName })
        : `パック（${packName}）`;
    }

    return id;
  });

  return texts.join(' / ');
}
