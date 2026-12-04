import { useEffect, useState } from 'react';

import BackButton from '../components/BackButton.jsx';
import { useI18n } from '../i18n/index.js';
import { getLocalizedLeaderDisplayNameInfo } from '../i18n/masterAccessors.js';
import { GameState } from '../state/gameState.js';
import { goBackFromSelect, showCharDetail } from '../services/uiMainCore.js';
import { achievementData } from '../utils/constants/achievements.js';
import {
  CHARACTERS,
  getSkinImage,
  BOSS_CHARACTER_IDS,
  canShowUnlockableCharacter,
} from '../utils/constants/characters.js';
import {
  appendVersionQuery,
  STORY_BANNED_LEADER_IDS,
  TOURNAMENT_BANNED_LEADER_IDS,
} from '../utils/constants/config.js';
import { checkIsFortuneMode, checkIsHighDiffMode } from '../utils/gameUtils.js';

// キャラクターフィルタリングの共通処理 (DRY原則を保ちます)
const getFilteredCharacters = () => {
  const charsObj = CHARACTERS || {};

  // 【サタン・ゼノン・ヴィオラ解放条件】フリーバトルの対戦相手選択画面でのみ、
  // それぞれストーリーモードで撃破（サタンはクリア）していれば対戦相手として表示する。
  // プレイヤーキャラクター選択ではこれらボスキャラクターは常に非表示。
  const isEnemySelect = GameState.appState === 'select_enemy';
  const hasStoryClear = Object.values(
    achievementData.stats?.storyClears || {}
  ).some((v) => v >= 1);
  const isVoidUnlocked = (achievementData.stats?.voidDefeated || 0) >= 1;
  const isSuccubusUnlocked =
    (achievementData.stats?.succubusDefeated || 0) >= 1;
  const isWarlockUnlocked = (achievementData.stats?.warlockDefeated || 0) >= 1;

  const mode =
    GameState.gameMode === 'create_deck'
      ? GameState.prevGameModeForCreate || 'free'
      : GameState.gameMode;

  return Object.values(charsObj).filter((c) => {
    if (mode === 'story' && STORY_BANNED_LEADER_IDS.includes(c.id))
      return false;
    if (mode === 'tournament' && TOURNAMENT_BANNED_LEADER_IDS.includes(c.id))
      return false;
    if (!canShowUnlockableCharacter(c.id, isEnemySelect)) return false;
    if (BOSS_CHARACTER_IDS.includes(c.id)) {
      if (!isEnemySelect) return false;
      if (c.id === 'satan') return hasStoryClear;
      if (c.id === 'void') return isVoidUnlocked;
      if (c.id === 'succubus') return isSuccubusUnlocked;
      if (c.id === 'warlock') return isWarlockUnlocked;
    }
    return true;
  });
};

/**
 * キャラクター選択画面（プレイヤー / 対戦相手 / 防衛キャラ）コンポーネント。
 *
 * @returns {import('react').ReactElement} キャラクター選択画面
 */
export default function CharacterSelectScreen() {
  const { t } = useI18n();
  const [characters, setCharacters] = useState(getFilteredCharacters);
  const [renderVersion, setRenderVersion] = useState(0);

  /**
   * 現在の画面状態（appState / gameMode）に応じたタイトル翻訳キーを解決する。
   *
   * @returns {string} タイトル文字列
   */
  const resolveTitle = () => {
    if (GameState.appState === 'select_enemy') {
      return t('screens:characterSelect.enemyTitle');
    } else if (GameState.gameMode === 'defense_register') {
      return t('screens:characterSelect.defenseRegisterTitle');
    } else if (
      GameState.appState === 'select_player' &&
      GameState.gameMode === 'defense_attack'
    ) {
      return t('screens:characterSelect.defenseAttackTitle');
    }
    return t('screens:characterSelect.defaultTitle');
  };

  useEffect(() => {
    // 画面切り替え時に再評価させるためのフックを追加
    const originalInit = window.initSelectScreenReact;
    const originalForceUpdate = window.forceUpdateSelectScreen;

    window.initSelectScreenReact = () => {
      // 画面切り替え時にサタン・ゼノン・ヴィオラの表示状態を再評価する
      setCharacters(getFilteredCharacters());
      setRenderVersion((v) => v + 1);
    };
    window.forceUpdateSelectScreen = () => {
      // 【CodeRabbit指摘反映】ボス解放直後などの強制更新時にも、表示キャラクター一覧とタイトルを最新に再評価する
      setCharacters(getFilteredCharacters());
      setRenderVersion((v) => v + 1);
    };

    return () => {
      window.initSelectScreenReact = originalInit;
      window.forceUpdateSelectScreen = originalForceUpdate;
    };
  }, []);

  const title = resolveTitle();

  const handleSelect = (char) => {
    if (showCharDetail) {
      showCharDetail(char.id);
    }
  };
  const getBackgroundImage = () => {
    // 新規デッキ作成中はgameModeが'create_deck'になるため、元のモードを参照する
    const mode =
      GameState.gameMode === 'create_deck'
        ? GameState.prevGameModeForCreate || 'free_deck_edit'
        : GameState.gameMode;

    if (mode === 'tournament') {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_tournament01.webp')}')`;
    } else if (checkIsHighDiffMode(mode)) {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_highdifficulty.webp')}')`;
    } else if (checkIsFortuneMode(mode)) {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_fortune01.webp')}')`;
    } else if (mode === 'defense_register' || mode === 'defense_attack') {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_defense.webp')}')`;
    } else if (mode === 'battle_dungeon') {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_challenge.webp')}')`;
    } else if (mode === 'online_deck_edit') {
      return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_online.webp')}')`;
    }
    return `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_select.webp')}')`;
  };

  return (
    <div
      id="screen-select"
      className="screen active"
      style={{
        backgroundImage: getBackgroundImage(),
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <h2 id="select-title">{title}</h2>

      <div className="select-scroll-area">
        <div className="char-grid" id="char-grid">
          {characters.map((char) => {
            const isEnemySelection = GameState.appState === 'select_enemy';
            const skinIdToUse = isEnemySelection
              ? 'default'
              : GameState.playerSkins?.[char.id] || 'default';
            const bgImage = getSkinImage
              ? getSkinImage(char, skinIdToUse, 'image', true)
              : char.image;
            const displayTitle = getLocalizedLeaderDisplayNameInfo(
              char,
              skinIdToUse
            ).fullName;
            return (
              <div
                key={char.id + '_' + renderVersion}
                className="char-card"
                style={{ backgroundImage: `url('${bgImage}')` }}
                onClick={() => handleSelect(char)}
              >
                <div className="char-name" style={{ color: char.color }}>
                  {displayTitle}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <BackButton
        onClick={() => goBackFromSelect?.()}
        style={{ marginTop: '20px' }}
      />
    </div>
  );
}
