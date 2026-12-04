import { isEnglish, t } from '../i18n/index.js';
import {
  getCharacterName,
  getLocalizedLeaderDisplayNameInfo,
  resolveBattleLeaderDisplayName,
} from '../i18n/masterAccessors.js';
import {
  initFortuneEventMode,
  initHighDifficultyEventMode,
  loadPlayerDeck,
} from '../game/events.js';
import {
  hasActiveTournamentSave,
  initTournamentMode,
} from '../game/tournament.js';
import {
  CHARACTERS,
  getSkinImage,
  applySkinToConfig,
} from '../utils/constants/characters.js';
import {
  GAME_KEY_PREFIX,
  RELOAD_CACHE_CLEAR_TIMEOUT_MS,
  APP_STATE_SELECT_ENEMY_DECK,
  BGM_VOLUME_KEY,
  SE_VOLUME_KEY,
  BGM_MUTED_KEY,
  SE_MUTED_KEY,
  LEGACY_VOLUME_KEY,
  DEFAULT_SOUND_VOLUME,
  AI_LEVEL,
  DIFFICULTY,
} from '../utils/constants/config.js';
import { ENEMY_DECKS } from '../utils/constants/enemy_decks.js';
import { resolveLeaderSkill } from '../utils/leaderSkillUtils.js';
import { STAGES } from '../utils/constants/stages.js';
import {
  clearCachesAndServiceWorkers,
  getDialogue,
  getEventEnemyCharId,
  getFortuneHandicapsStorageKey,
  playSound,
  resolvePlayerName,
  sleep,
  switchScreen,
} from '../utils/gameUtils.js';
import { AUDIO_INSTANCES, SOUNDS } from '../utils/sounds.js';
import {
  DEFENSE_DECK_ID,
  DEFENSE_DECK_NAME,
  createNewDeck,
  loadDeck,
  renderDeckEdit,
  saveSafeNormalDecks,
  startBattleFlow,
} from './deck.js';

import { prepareBattle } from '../game/battle/index.js';
import { clearStoryProgress, initStoryMode } from '../game/story.js';
import { GameState } from '../state/gameState.js';

/**
 * デッキ一覧画面へ安全にロード・更新して遷移する共通ヘルパー関数
 * @param {string} [appState='select_deck']
 */
export function navigateToDeckList(appState = 'select_deck') {
  if (appState) GameState.appState = appState;
  loadDeck();
  if (window.forceUpdateDeckList) window.forceUpdateDeckList();
  switchScreen('screen-deck-list');
}

import { sendHeartbeat } from '../utils/apiUtils.js';
import { setPlayerReadyOnly } from './multiplayer.js';
import { setupDialogueScreen } from './uiDialogue.js';
import {
  showAlertModal,
  showConfirmModal,
  showProfileModal,
} from './uiModals.js';

const DEBUG_CLICK_THRESHOLD =
  typeof import.meta !== 'undefined' && import.meta.env?.DEV ? 10 : Infinity;

/**
 * Mini Card Battle - UI Core (uiMainCore.js)
 */

// 初期ロード時に音量およびミュート状態（BGM / SE）を復元
(function () {
  const savedLegacyVol = localStorage.getItem(LEGACY_VOLUME_KEY);
  const legacyDefault =
    savedLegacyVol !== null && !isNaN(parseFloat(savedLegacyVol))
      ? parseFloat(savedLegacyVol)
      : DEFAULT_SOUND_VOLUME;

  const savedBgm = localStorage.getItem(BGM_VOLUME_KEY);
  GameState.bgmVolume =
    savedBgm !== null && !isNaN(parseFloat(savedBgm))
      ? parseFloat(savedBgm)
      : legacyDefault;

  const savedSe = localStorage.getItem(SE_VOLUME_KEY);
  GameState.seVolume =
    savedSe !== null && !isNaN(parseFloat(savedSe))
      ? parseFloat(savedSe)
      : legacyDefault;

  GameState.isBgmMuted = localStorage.getItem(BGM_MUTED_KEY) === '1';
  GameState.isSeMuted = localStorage.getItem(SE_MUTED_KEY) === '1';

  GameState.gameVolume = (GameState.bgmVolume + GameState.seVolume) / 2;

  // Storageから復帰した音量・ミュート設定を、既に生成済みの全音声インスタンスに即時適用させる
  setTimeout(() => {
    if (typeof updateBgmVolume === 'function') {
      updateBgmVolume(GameState.bgmVolume);
    }
    if (typeof updateSeVolume === 'function') {
      updateSeVolume(GameState.seVolume);
    }
  }, 100);
})();

/**
 * タイトル画面からモード選択画面へ遷移します。
 * ゲームプレイ開始の契機として、サーバーへハートビート（プレイヤー同期）をバックグラウンド送信します。
 *
 * @returns {void}
 */
export function goToModeSelect() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmTitle);
  switchScreen('screen-mode-select');

  // ゲーム開始時にサーバーへハートビートを送信（fire-and-forget、botガード付き）
  sendHeartbeat();
}

export function showTutorialSelect() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-tutorial-select');
}

export function showRules() {
  playSound(SOUNDS.seClick);
  rulesClickCount = 0; // 画面を開くたびにリセット
  switchScreen('screen-rules');
}

export function showOptions() {
  playSound(SOUNDS.seClick);
  // スライダーの値同期待ちは OptionsScreen.jsx の React 側に一任する
  switchScreen('screen-options');
  window.dispatchEvent(new Event('optionsOpened'));
}

export function showProfileSettings() {
  playSound(SOUNDS.seClick);
  showProfileModal();
}

/**
 * BGMの音量を更新し、再生中BGMおよびLocalStorageへ反映します。
 * @param {number|string} val - 設定する音量（0.0〜1.0）
 */
export function updateBgmVolume(val) {
  const numericVal = Math.min(1.0, Math.max(0.0, parseFloat(val) || 0));
  GameState.bgmVolume = numericVal;

  const effectiveVol = GameState.isBgmMuted ? 0 : numericVal;

  // BGM用 HTML5 Audio インスタンスの音量を更新
  Object.keys(AUDIO_INSTANCES).forEach((key) => {
    if (key.startsWith('bgm')) {
      const audio = AUDIO_INSTANCES[key];
      if (audio && typeof audio.volume !== 'undefined') {
        try {
          audio.volume = effectiveVol;
        } catch {
          // ignore
        }
      }
    }
  });

  // Web Audio Gain Node の更新 (iOSなどのWeb Audio再生中BGM用)
  if (typeof window.updateBgmGainNodes === 'function') {
    window.updateBgmGainNodes(effectiveVol);
  }

  localStorage.setItem(BGM_VOLUME_KEY, numericVal);
}

/**
 * BGMのミュート（消音）状態を切り替え、LocalStorageへ保存します。
 * @param {boolean} isMuted - ミュートにするかどうか
 */
export function updateBgmMute(isMuted) {
  GameState.isBgmMuted = !!isMuted;
  localStorage.setItem(BGM_MUTED_KEY, GameState.isBgmMuted ? '1' : '0');

  const effectiveVol = GameState.isBgmMuted ? 0 : GameState.bgmVolume;

  // BGM用 HTML5 Audio インスタンスの音量を更新
  Object.keys(AUDIO_INSTANCES).forEach((key) => {
    if (key.startsWith('bgm')) {
      const audio = AUDIO_INSTANCES[key];
      if (audio && typeof audio.volume !== 'undefined') {
        try {
          audio.volume = effectiveVol;
        } catch {
          // ignore
        }
      }
    }
  });

  // Web Audio Gain Node の更新
  if (typeof window.updateBgmGainNodes === 'function') {
    window.updateBgmGainNodes(effectiveVol);
  }
}

/**
 * SE（効果音・ボイス）の音量を更新し、各音声インスタンスおよびLocalStorageへ反映します。
 * @param {number|string} val - 設定する音量（0.0〜1.0）
 */
export function updateSeVolume(val) {
  const numericVal = Math.min(1.0, Math.max(0.0, parseFloat(val) || 0));
  GameState.seVolume = numericVal;

  const effectiveVol = GameState.isSeMuted ? 0 : numericVal;

  // SE用 HTML5 Audio インスタンスの音量を更新
  Object.keys(AUDIO_INSTANCES).forEach((key) => {
    if (!key.startsWith('bgm')) {
      const audio = AUDIO_INSTANCES[key];
      if (audio && typeof audio.volume !== 'undefined') {
        try {
          audio.volume = effectiveVol;
        } catch {
          // ignore
        }
      }
    }
  });

  // Web Audio SE/ボイス用ゲインノードの更新
  if (typeof window.updateSeGainNodes === 'function') {
    window.updateSeGainNodes(effectiveVol);
  }

  localStorage.setItem(SE_VOLUME_KEY, numericVal);
}

/**
 * SE（効果音・ボイス）のミュート（消音）状態を切り替え、LocalStorageへ保存します。
 * @param {boolean} isMuted - ミュートにするかどうか
 */
export function updateSeMute(isMuted) {
  GameState.isSeMuted = !!isMuted;
  localStorage.setItem(SE_MUTED_KEY, GameState.isSeMuted ? '1' : '0');

  const effectiveVol = GameState.isSeMuted ? 0 : GameState.seVolume;

  // SE用 HTML5 Audio インスタンスの音量を更新
  Object.keys(AUDIO_INSTANCES).forEach((key) => {
    if (!key.startsWith('bgm')) {
      const audio = AUDIO_INSTANCES[key];
      if (audio && typeof audio.volume !== 'undefined') {
        try {
          audio.volume = effectiveVol;
        } catch {
          // ignore
        }
      }
    }
  });

  // Web Audio SE/ボイス用ゲインノードの更新
  if (typeof window.updateSeGainNodes === 'function') {
    window.updateSeGainNodes(effectiveVol);
  }
}

/**
 * 全体音量を更新します（後方互換性用ヘルパー）。
 * BGM音量とSE音量の両方に同一の音量を適用します。
 * @param {number|string} val - 設定する音量（0.0〜1.0）
 */
export function updateVolume(val) {
  const numericVal = Math.min(1.0, Math.max(0.0, parseFloat(val) || 0));
  GameState.gameVolume = numericVal;
  updateBgmVolume(numericVal);
  updateSeVolume(numericVal);
  localStorage.setItem(LEGACY_VOLUME_KEY, numericVal);
}

/**
 * セーブデータ（LocalStorage内の全ゲームデータ）の完全削除処理
 * 誤操作によるデータ消失を防ぐため、1段階目の通常確認と2段階目の最終警告ダイアログを経て削除を実行する。
 * @returns {void}
 */
export function resetGameData() {
  playSound(SOUNDS.seClick);
  showConfirmModal(t('modes:services.data.resetConfirm1'), () => {
    // 1個目のOK押下直後の誤タップ（連打）を防ぐため微小ウェイトを挟んで2個目の最終警告ダイアログを表示する
    setTimeout(() => {
      showConfirmModal(
        t('modes:services.data.resetConfirm2'),
        () => {
          const keys = Object.keys(localStorage);
          keys.forEach((key) => {
            if (key.startsWith(GAME_KEY_PREFIX)) {
              localStorage.removeItem(key);
            }
          });
          // 新規作成された実績データも初期化対象に含まれる
          playSound(SOUNDS.seDestroy);
          showAlertModal(t('modes:services.data.resetDone'), () => {
            location.reload();
          });
        },
        null,
        false,
        {
          title: t('modes:services.data.resetFinalTitle'),
          confirmLabel: t('modes:services.data.resetConfirmButton'),
          isDanger: true,
        }
      );
    }, 60);
  });
}

export function showSyncDataModal() {
  playSound(SOUNDS.seClick);
  if (window.showSyncDataModalState) {
    window.showSyncDataModalState();
  } else {
    const modal = document.getElementById('screen-sync-data');
    if (modal) modal.style.display = 'flex';
  }
}

export function closeSyncDataModal() {
  playSound(SOUNDS.seClick);
  if (window.closeSyncDataModalState) {
    window.closeSyncDataModalState();
  } else {
    const modal = document.getElementById('screen-sync-data');
    if (modal) modal.style.display = 'none';
  }
}

export function backupDataToXML() {
  playSound(SOUNDS.seClick);
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<GameData>\n';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(GAME_KEY_PREFIX)) {
      const val = localStorage.getItem(key);
      const escapedVal = (val || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
      xml += `  <Entry key="${key}">${escapedVal}</Entry>\n`;
    }
  }
  xml += '</GameData>';

  const blob = new Blob([xml], { type: 'application/xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mini_card_battle_backup_${new Date().toISOString().split('T')[0]}.xml`;
  document.body.appendChild(a);
  a.click();
  if (a.parentNode) a.parentNode.removeChild(a);
  URL.revokeObjectURL(url);
}

export function importDataFromXML() {
  playSound(SOUNDS.seClick);
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.xml';
  input.style.display = 'none';
  document.body.appendChild(input);

  // サーバーへ詳細なデバッグログを送信するインライン関数
  const sendDebugLog = (type, message, details) => {
    try {
      fetch('api/log_error.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: type,
          message: message,
          stack: JSON.stringify(details || {}),
          uuid: localStorage.getItem('mini_card_battle_uuid') || '',
          screen: 'import-debug',
          userAgent: navigator.userAgent || '',
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  };

  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) {
      if (input.parentNode) input.parentNode.removeChild(input);
      return;
    }

    sendDebugLog('import_start', 'User selected a file for import.', {
      name: file.name,
      size: file.size,
      type: file.type,
    });

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target.result || '';

        sendDebugLog(
          'import_file_loaded',
          'File loaded successfully, parsing...',
          {
            length: content.length,
            snippet: content.substring(0, 150),
          }
        );

        // HTMLエンティティの手動デコード
        const unescapeHtml = (text) => {
          return text
            .replace(/&quot;/g, '"')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .replace(/&apos;/g, "'");
        };

        const importedData = [];
        const entryRegex =
          /<[Ee]ntry\s+key=["']([^"']+)["']\s*>([\s\S]*?)<\/[Ee]ntry>/g;
        let match;

        while ((match = entryRegex.exec(content)) !== null) {
          const key = match[1];
          const rawVal = match[2];

          if (!key || !key.startsWith(GAME_KEY_PREFIX)) {
            throw new Error(
              t('modes:services.data.invalidBackupEntry', { key })
            );
          }
          importedData.push([key, unescapeHtml(rawVal)]);
        }

        sendDebugLog('import_parsed', 'XML parsed successfully.', {
          entriesCount: importedData.length,
          keys: importedData.map(([k]) => k),
        });

        if (importedData.length === 0) {
          sendDebugLog(
            'import_error_no_entries',
            'No valid entries found in XML.',
            {}
          );
          showAlertModal(t('modes:services.data.noValidBackup'));
          return;
        }

        showConfirmModal(t('modes:services.data.importConfirm'), () => {
          try {
            sendDebugLog(
              'import_confirm_ok',
              'User confirmed overwrite. Staging previous data...',
              {}
            );

            // 全エントリを先に検証・ステージングし、適用失敗時は旧データを復元する
            const previousData = Object.keys(localStorage)
              .filter((key) => key.startsWith(GAME_KEY_PREFIX))
              .map((key) => [key, localStorage.getItem(key)]);

            sendDebugLog(
              'import_staging',
              'Staged previous data, starting write...',
              {
                previousCount: previousData.length,
                previousKeys: previousData.map(([k]) => k),
              }
            );

            try {
              // 古いデータを削除
              previousData.forEach(([key]) => {
                localStorage.removeItem(key);
              });

              // 新しいデータを書き込み
              importedData.forEach(([key, val]) => {
                localStorage.setItem(key, val);
              });

              // iOS / Safari PWA のSQLiteデータベースへ強制コミット・フラッシュを促すためのダミーI/O
              localStorage.setItem(
                'mini_card_battle_last_write_t',
                String(Date.now())
              );
              localStorage.getItem('mini_card_battle_last_write_t');
              localStorage.removeItem('mini_card_battle_last_write_t');

              sendDebugLog(
                'import_write_success',
                'All imported entries written to localStorage successfully.',
                {
                  writtenCount: importedData.length,
                  verification: importedData.map(([k]) => {
                    const saved = localStorage.getItem(k);
                    return {
                      key: k,
                      savedLength: saved ? saved.length : 0,
                      savedSnippet: saved ? saved.substring(0, 50) : null,
                    };
                  }),
                }
              );
            } catch (err) {
              sendDebugLog(
                'import_write_error',
                'Failed writing to localStorage. Rolling back...',
                {
                  error: err.toString(),
                  stack: err.stack,
                }
              );

              // ロールバック
              Object.keys(localStorage)
                .filter((key) => key.startsWith(GAME_KEY_PREFIX))
                .forEach((key) => localStorage.removeItem(key));
              previousData.forEach(([key, val]) =>
                localStorage.setItem(key, val)
              );
              throw err;
            }

            sendDebugLog(
              'import_success_noreload',
              'State reloaded without page refresh.',
              {}
            );

            // ユーザーに書き込み中であることを伝え、待機中のタスクキルを防止する
            if (typeof showAlertModal === 'function') {
              showAlertModal(t('modes:services.data.importWriting'));
            }

            // iOS / Safari PWA のI/Oスレッドにディスクへの書き出し（フラッシュ）を物理的に完了させるため、
            // 1200ms（1.2秒）の十分な非同期ウェイトを挟んでからアプリを再起動する。
            setTimeout(() => {
              if (typeof showAlertModal === 'function') {
                showAlertModal(t('modes:services.data.importDone'));
              }
              setTimeout(() => {
                location.reload();
              }, 800);
            }, 1200);
          } catch (err) {
            console.error('Import error:', err);
            sendDebugLog(
              'import_callback_error',
              'Error in confirm callback.',
              {
                error: err.toString(),
                stack: err.stack,
              }
            );
            showAlertModal(
              t('modes:services.data.importFailed', {
                message: err.message || err,
              })
            );
          }
        });
      } catch (err) {
        console.error('Import error:', err);
        sendDebugLog(
          'import_outer_catch',
          'Outer catch error in file load/parse.',
          {
            error: err.toString(),
            stack: err.stack,
          }
        );
        showAlertModal(
          t('modes:services.data.parseFailed', {
            message: err.message || err,
          })
        );
      } finally {
        if (document.body.contains(input)) document.body.removeChild(input);
      }
    };
    reader.onerror = () => {
      showAlertModal(t('modes:services.data.fileReadFailed'));
      if (document.body.contains(input)) document.body.removeChild(input);
    };
    reader.readAsText(file);
  };

  input.click();
}

export function reloadGame() {
  if (typeof playSound === 'function' && SOUNDS?.seClick) {
    playSound(SOUNDS.seClick);
  }

  // セーブデータ(LocalStorage)を保持したまま、キャッシュとサービスワーカーを完全にクリアして強制更新する
  const timeoutPromise = new Promise((resolve) =>
    setTimeout(resolve, RELOAD_CACHE_CLEAR_TIMEOUT_MS)
  );
  Promise.race([clearCachesAndServiceWorkers(), timeoutPromise])
    .catch((err) => {
      console.error('Failed to clear cache and reload:', err);
    })
    .finally(() => {
      location.reload();
    });
}

let rulesClickCount = 0;
export function incrementRulesClickCount() {
  return ++rulesClickCount;
}
export function resetRulesClickCount() {
  rulesClickCount = 0;
}
export let optionsTitleClickCount = 0;

export function handleOptionsTitleClick() {
  optionsTitleClickCount++;
  if (optionsTitleClickCount >= DEBUG_CLICK_THRESHOLD) {
    optionsTitleClickCount = 0;
    // 意図的にエラーを発生させる
    const error = new Error(
      'Debug: Intentional error triggered by clicking options title 10 times.'
    );
    if (typeof window.onerror === 'function') {
      window.onerror(error.message, window.location.href, 0, 0, error);
    } else {
      throw error;
    }
  }
}

export function goBackFromSelect() {
  playSound(SOUNDS.seClick);
  if (GameState.gameMode === 'defense_register') {
    switchScreen('screen-defense-menu');
  } else if (GameState.gameMode === 'defense_attack') {
    switchScreen('screen-defense-battle-list');
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_high')
  ) {
    if (GameState.appState === 'select_deck') {
      GameState.appState = 'select_difficulty';
      switchScreen('screen-difficulty');
    } else {
      switchScreen('screen-high-difficulty');
    }
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_fortune')
  ) {
    if (GameState.appState === 'select_deck') {
      GameState.appState = 'select_difficulty';
      switchScreen('screen-difficulty');
    } else {
      switchScreen('screen-fortune');
    }
  } else if (GameState.appState === 'create_deck_select_char') {
    // 新規作成のキャラ選択画面からキャンセルして戻る場合、
    // gameModeを元のモードに復帰させてからデッキ一覧に戻す
    if (GameState.prevGameModeForCreate) {
      GameState.gameMode = GameState.prevGameModeForCreate;
    }
    if (GameState.prevAppStateForCreate) {
      GameState.appState = GameState.prevAppStateForCreate;
    }
    if (window.forceUpdateDeckList) window.forceUpdateDeckList();
    switchScreen('screen-deck-list');
  } else if (GameState.gameMode === 'story') {
    if (GameState.appState === 'story_resume') {
      switchScreen('screen-solo-menu');
    } else {
      const savedStoryStr = localStorage.getItem('mini_card_battle_story_save');
      if (savedStoryStr) {
        GameState.appState = 'story_resume';
        switchScreen('screen-story-resume');
      } else {
        switchScreen('screen-solo-menu');
      }
    }
  } else if (
    GameState.gameMode === 'free' &&
    GameState.appState === 'select_enemy'
  ) {
    switchScreen('screen-solo-menu');
  } else if (
    GameState.gameMode === 'free' &&
    GameState.appState === 'select_deck'
  ) {
    GameState.appState = 'select_difficulty';
    switchScreen('screen-difficulty');
  } else if (
    GameState.appState === 'select_enemy' ||
    GameState.appState === APP_STATE_SELECT_ENEMY_DECK
  ) {
    navigateToDeckList('select_deck');
  } else if (GameState.gameMode === 'online_deck_edit') {
    showOnlineLobby();
  } else if (GameState.gameMode === 'tournament') {
    playSound(AUDIO_INSTANCES.bgmTournament1);
    // トーナメントが進行中（bracketTreeにデータがある）場合はブラケット画面へ
    if (
      GameState.tournament &&
      GameState.tournament.bracketTree &&
      GameState.tournament.bracketTree.length > 0 &&
      GameState.tournament.deckEditDone
    ) {
      switchScreen('screen-tournament-bracket');
    } else {
      // 新規挑戦前やリタイア後はメニューに戻る
      switchScreen('screen-tournament-menu');
    }
  } else {
    // デッキ選択のフローから抜ける際にページネーションをリセット
    GameState.deckListPage = 0;

    playSound(AUDIO_INSTANCES.bgmTitle);
    if (
      GameState.gameMode === 'story' ||
      GameState.gameMode === 'free' ||
      GameState.gameMode === 'practice'
    ) {
      switchScreen('screen-solo-menu');
    } else {
      switchScreen('screen-mode-select');
    }
  }
}

/**
 * デッキ一覧画面（DeckListScreen）の「戻る」ボタン押下時の画面遷移を実行します。
 * 各ゲームモードのフローに応じて適切な直前画面へ遷移します。
 *
 * @return {void}
 */
export function goBackFromDeckList() {
  playSound(SOUNDS.seClick);
  // デッキ選択のフローから抜ける際にページネーションをリセット
  GameState.deckListPage = 0;

  if (GameState.gameMode === 'defense_register') {
    // 防衛デッキ登録：防衛メニューへ戻る
    switchScreen('screen-defense-menu');
  } else if (GameState.gameMode === 'online_deck_edit') {
    // オンライン対戦設定：オンラインロビーへ戻る
    showOnlineLobby();
  } else if (GameState.gameMode === 'online_quick') {
    // クイックマッチ：クイックマッチメニューへ戻る
    showOnlineQuickMatch();
  } else if (GameState.gameMode === 'defense_attack') {
    // 防衛戦（攻撃側）：対戦相手リストへ戻る
    switchScreen('screen-defense-battle-list');
  } else if (
    GameState.gameMode === 'event_satan' ||
    (GameState.gameMode?.startsWith('event_') &&
      (GameState.gameMode?.endsWith('_high') ||
        GameState.gameMode?.endsWith('_fortune')))
  ) {
    // 高難易度イベント（サタン戦含む）／運命の邂逅：難易度選択へ戻る
    GameState.appState = 'select_difficulty';
    switchScreen('screen-difficulty');
  } else if (GameState.gameMode === 'free') {
    // フリー対戦：難易度選択画面へ戻る
    GameState.appState = 'select_difficulty';
    switchScreen('screen-difficulty');
  } else if (GameState.gameMode === 'practice') {
    // 練習モード
    if (GameState.appState === APP_STATE_SELECT_ENEMY_DECK) {
      // 敵デッキ選択中の場合はプレイヤーデッキ選択（通常のデッキ一覧）に戻る
      navigateToDeckList('select_deck');
    } else {
      // プレイヤーデッキ選択中の場合はソロメニューへ戻る
      switchScreen('screen-solo-menu');
    }
  } else if (GameState.gameMode === 'tournament') {
    playSound(AUDIO_INSTANCES.bgmTournament1);
    if (
      GameState.tournament &&
      GameState.tournament.bracketTree &&
      GameState.tournament.bracketTree.length > 0 &&
      GameState.tournament.deckEditDone
    ) {
      switchScreen('screen-tournament-bracket');
    } else {
      switchScreen('screen-tournament-menu');
    }
  } else if (GameState.gameMode === 'story') {
    // ストーリーモード：ソロメニューへ戻る
    switchScreen('screen-solo-menu');
  } else if (GameState.gameMode === 'free_deck_edit') {
    // マイデッキ編集：モード選択（トップメニュー）へ戻る
    playSound(AUDIO_INSTANCES.bgmTitle);
    switchScreen('screen-mode-select');
  } else {
    // デフォルトフォールバック：モード選択へ戻る
    playSound(AUDIO_INSTANCES.bgmTitle);
    switchScreen('screen-mode-select');
  }
}

export function goBackFromDifficulty() {
  playSound(SOUNDS.seClick);
  if (GameState.gameMode === 'defense_register') {
    switchScreen('screen-defense-menu');
  } else if (GameState.gameMode === 'story') {
    GameState.appState = 'select_player';
    initSelectScreen(false);
    switchScreen('screen-select');
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_high')
  ) {
    // 高難易度イベント：高難易度キャラ選択画面に戻る
    switchScreen('screen-high-difficulty');
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_fortune')
  ) {
    // 運命の邂逅：キャラ選択画面に戻る
    switchScreen('screen-fortune');
  } else if (GameState.gameMode === 'free') {
    GameState.appState = 'select_enemy';
    initSelectScreen(false);
    switchScreen('screen-select');
  } else {
    GameState.appState = 'select_enemy';
    initSelectScreen(false);
    switchScreen('screen-select');
  }
}

export function goBackFromStage() {
  playSound(SOUNDS.seClick);
  if (
    GameState.gameMode === 'defense_register' ||
    GameState.gameMode === 'online_deck_edit' ||
    GameState.gameMode === 'online_quick' ||
    GameState.gameMode === 'free'
  ) {
    // 防衛・オンライン・クイックマッチ・フリー対戦のステージ選択画面からは、直前のデッキ編集画面へと戻る
    switchScreen('screen-deck-edit');
  } else if (GameState.gameMode === 'practice') {
    navigateToDeckList(APP_STATE_SELECT_ENEMY_DECK);
  } else {
    GameState.appState = 'select_difficulty';
    switchScreen('screen-difficulty');
  }
}

/**
 * デッキ編集画面（DeckEditorScreen）の「戻る」ボタン押下時の画面遷移を実行する。
 * 各ゲームモードのフローに応じて適切な直前画面（デッキ一覧、ダンジョン画面、キャラクター選択など）へ遷移する。
 *
 * @param {boolean} [isCancel=false] - キャンセル操作による戻りかどうかのフラグ
 * @returns {void}
 */
export function goBackFromDeckEdit(isCancel = false) {
  playSound(SOUNDS.seClick);
  if (
    GameState.gameMode === 'defense_register' ||
    GameState.gameMode === 'online_deck_edit' ||
    GameState.gameMode === 'online_quick'
  ) {
    // 防衛登録 / オンラインデッキ編集 / クイックマッチ：デッキ一覧に戻る
    navigateToDeckList('select_deck');
  } else if (GameState.gameMode === 'defense_attack') {
    // 攻撃側：キャラクター選択に戻る（攻撃開始フローでは対戦相手選択は固定されているため）
    navigateToDeckList('select_deck');
  } else if (GameState.appState === 'tournament_init_deck_edit') {
    if (isCancel) {
      navigateToDeckList('select_deck');
    } else {
      GameState.pendingCharId =
        GameState.decks[GameState.currentDeckIndex].leaderId;
      GameState.playerConfig = CHARACTERS[GameState.pendingCharId]
        ? { ...CHARACTERS[GameState.pendingCharId] }
        : null;
      initTournamentMode();
    }
  } else if (GameState.gameMode === 'create_deck') {
    if (isCancel) {
      // 新規作成中にキャンセルして戻る場合、仮で作成されたデッキを破棄する
      const index = GameState.currentDeckIndex;
      if (
        index !== undefined &&
        index >= 0 &&
        GameState.decks &&
        GameState.decks.length > index
      ) {
        GameState.decks.splice(index, 1);
        saveSafeNormalDecks(GameState.decks);
      }
      GameState.appState = 'create_deck_select_char';
      initSelectScreen(false);
      switchScreen('screen-select');
    } else {
      // 完了の場合、gameModeを元のモードに復帰してからデッキ一覧に戻る
      if (GameState.prevGameModeForCreate) {
        GameState.gameMode = GameState.prevGameModeForCreate;
      } else {
        GameState.gameMode = 'free_deck_edit';
      }
      navigateToDeckList(GameState.prevAppStateForCreate || 'select_deck');
    }
  } else if (GameState.gameMode === 'story') {
    // デッキ編集画面からは常にデッキ選択一覧画面に戻る
    navigateToDeckList('select_deck');
  } else if (
    GameState.gameMode === 'event_satan' ||
    (GameState.gameMode?.startsWith('event_') &&
      GameState.gameMode?.endsWith('_high')) ||
    (GameState.gameMode?.startsWith('event_') &&
      GameState.gameMode?.endsWith('_fortune'))
  ) {
    // 高難易度/運命の邂逅/サタン戦：デッキ一覧画面に戻る
    navigateToDeckList('select_deck');
  } else if (GameState.gameMode === 'battle_dungeon') {
    GameState.dungeonState = 'select_opponent';
    switchScreen('screen-battle-dungeon');
    if (window.renderBattleDungeonReact) window.renderBattleDungeonReact();
  } else if (GameState.gameMode === 'free_deck_edit') {
    // マイデッキ編集：デッキ一覧に戻る
    navigateToDeckList('free_deck_edit');
  } else {
    // フリー対戦など：デッキ選択（一覧）画面に戻る
    navigateToDeckList('select_deck');
  }
}

/**
 * 共通交換所画面（直接「共通」タブ）を表示する
 * @returns {void}
 */
export function showCommonExchange() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmShop);
  switchScreen('screen-common-exchange');
}

/**
 * ショップメニュー画面を表示する（後方互換用: 共通交換所へ遷移）
 * @returns {void}
 */
export function showShopMenu() {
  showCommonExchange();
}

export function showSoloMenu() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-solo-menu');
}

export function showDeckEditMenu() {
  playSound(SOUNDS.seClick);
  GameState.gameMode = 'free_deck_edit';
  GameState.deckListPage = 0; // メニューから入る際はページリセット
  // 確実に現在の本来の通常デッキをロードし直す
  navigateToDeckList('free_deck_edit');
}

export function startGameMode(mode) {
  playSound(SOUNDS.seClick);
  GameState.lastBattleResult = null;
  GameState.gameMode = mode;

  // 前モードの敵スキン設定をクリアし、新モードへの漏洩を防ぐ
  GameState.enemySkins = {};

  if (mode === 'battle_dungeon') {
    showDungeonMenu();
    return;
  }

  if (mode === 'story') {
    const savedStoryStr = localStorage.getItem('mini_card_battle_story_save');
    if (savedStoryStr) {
      try {
        JSON.parse(savedStoryStr);
        GameState.appState = 'story_resume';
        switchScreen('screen-story-resume');
        return;
      } catch (e) {
        console.error('Save data parse error', e);
        clearStoryProgress();
      }
    }
    GameState.appState = 'select_player';
    initSelectScreen(true);
    switchScreen('screen-select');
    return;
  }

  if (mode === 'tournament') {
    if (hasActiveTournamentSave()) {
      GameState.appState = 'tournament_resume';
      switchScreen('screen-tournament-resume');
      return;
    }
  }

  if (mode === 'free') {
    GameState.appState = 'select_enemy';
    initSelectScreen(false);
    switchScreen('screen-select');
    return;
  }

  // 以下はストーリー/トーナメント（再開なし）/ダンジョン以外の処理
  // デッキ選択画面遷移前に最新状態のデッキをリロードし、強制再描画を要求する
  navigateToDeckList('select_deck');
}

export async function performFadeTransition(action) {
  if (GameState.isProcessing) return;
  GameState.isProcessing = true;

  const getFadeLayer = () =>
    document.getElementById('app-fade-layer') ||
    document.getElementById('fade-overlay');
  let fade = getFadeLayer();

  try {
    if (fade) {
      fade.style.display = 'block';
      fade.offsetHeight; // Force reflow
      fade.classList.add('active');
      await sleep(650);
    }

    if (action) {
      await action();
    }

    // Reactの再描画などを確実に待機
    await new Promise((resolve) =>
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => {
            resolve();
          }, 100);
        });
      })
    );

    // アクション（switchScreenなど）によってDOMが再構築された可能性を考慮し、フェード要素を再取得
    fade = getFadeLayer();
    if (fade) {
      fade.classList.remove('active');
      await sleep(650);
      fade.style.display = 'none';
      console.log('performFadeTransition: Fading out DONE (display: none set)');
    }
  } catch (err) {
    console.error('Fade Transition Error:', err);
  } finally {
    GameState.isProcessing = false;
    if (typeof window.debugLog === 'function') window.debugLog('Fade End.');
    console.log('performFadeTransition: FINALLY block executed.');
  }
}

export function initSelectScreen() {
  if (window.initSelectScreenReact) window.initSelectScreenReact();
}

export function showCharDetail(charId) {
  GameState.pendingCharId = charId;
  const char = CHARACTERS[charId];
  if (window.showCharDetailModal) {
    window.showCharDetailModal(char);
  }
}

export function closeCharDetail() {
  if (window.closeCharDetailModal) {
    window.closeCharDetailModal();
  }
}

export function showEventMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmTitle);
  switchScreen('screen-event-menu');
}

export function showFortuneMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmFortune1);
  switchScreen('screen-fortune-menu');
}

export function showFortune() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-fortune');
}

export function showFortuneExchange() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-fortune-exchange');
}

export function showFortuneRules() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-fortune-rules');
}

/**
 * 運命の邂逅：キャラ選択後に難易度選択画面へ遷移する
 */
export function selectFortuneTarget(enemyCharId) {
  GameState.lastBattleResult = null;
  GameState.gameMode = `event_${enemyCharId}_fortune`;
  GameState.enemySkins = {};

  // 対戦相手専用の特級目標設定をロードして適用
  try {
    const storageKey = getFortuneHandicapsStorageKey(enemyCharId);
    const saved = localStorage.getItem(storageKey);
    GameState.fortuneHandicaps = saved ? JSON.parse(saved) : {};
  } catch {
    GameState.fortuneHandicaps = {};
  }

  GameState.appState = 'select_difficulty';
  switchScreen('screen-difficulty');
}

export function startHighDifficulty() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmHighDifficulty);
  switchScreen('screen-high-difficulty-menu');
}

export function showHighDifficultyRules() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-high-difficulty-rules');
}

/**
 * 高難易度イベントのランキング画面を表示する
 * @returns {void}
 */
export function showHighDifficultyRanking() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-high-difficulty-ranking');
}

/**
 * 高難易度イベントの交換所画面を表示する
 * @returns {void}
 */
export function showHighDifficultyExchange() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-high-difficulty-exchange');
}

export function handleSatanBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_satan_high');
}

/**
 * 高難易度イベント：キャラ選択後に難易度選択画面へ遷移する
 * HighDifficultyScreen.jsxのボタンクリックから呼ばれる
 */
export function selectHighDifficultyTarget(enemyCharId) {
  GameState.lastBattleResult = null;
  GameState.gameMode = `event_${enemyCharId}_high`;
  // 前モードの敵スキン設定をクリアし、新モードへの漏洩を防ぐ
  GameState.enemySkins = {};
  GameState.appState = 'select_difficulty';
  switchScreen('screen-difficulty');
}

export function handleAndroidHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_android_high');
}

export function handleDragonHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_dragon_high');
}

export function handleKnightHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_knight_high');
}

export function handleCthulhuHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_cthulhu_high');
}
export function handleElfHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_elf_high');
}
export function handleClericHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_cleric_high');
}
window.startEventClericHighHook = () => {
  startGameMode('event_cleric_high');
};

export function handleDevilhunterHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_devilhunter_high');
}

export function handleWitchHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_witch_high');
}

export function handleOniHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_oni_high');
}

window.startHighOniEvent = () => {
  playSound(SOUNDS.seSelect);
  startGameMode('event_oni_high');
};

export function handlePriestHighBattle() {
  playSound(SOUNDS.seClick);
  startGameMode('event_priest_high');
}

export async function showDefenseMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmDefense);
  switchScreen('screen-defense-menu');
}

export function showDungeonMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmChallenge);
  switchScreen('screen-dungeon-menu');
}

export function showDungeonRules() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-dungeon-rules');
}

export function showDefenseBattleList() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-defense-battle-list');
}

export function showDefenseBattleHistory() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-defense-battle-history');
}

export function showDefenseRanking() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-defense-ranking');
}

export async function startAttackBattle(enemyPlayerData) {
  playSound(SOUNDS.seClick);

  try {
    // デッキデータをロード（ENEMY_DECKS['player_defense']に登録される）
    await loadPlayerDeck(enemyPlayerData.uuid);

    GameState.gameMode = 'defense_attack';
    GameState.aiLevel = AI_LEVEL.NORMAL; // 防衛戦のAI思考は通常シミュレーション（レベル2）
    GameState.difficulty = DIFFICULTY.HARD;

    // 敵の設定を保存
    GameState.enemyConfig = {
      ...(CHARACTERS[enemyPlayerData.character] || CHARACTERS.android),
    };
    GameState.enemyConfig.playerName = enemyPlayerData.name;
    GameState.enemyConfig.uuid = enemyPlayerData.uuid;
    GameState.enemyConfig.points = enemyPlayerData.points || 0;
    GameState.enemyConfig.total_points =
      enemyPlayerData.total_points || enemyPlayerData.points || 0;
    GameState.enemyConfig.calculatedWinPoints =
      enemyPlayerData.calculatedWinPoints; // リスト表示時の計算結果
    GameState.enemyConfig.stageId = enemyPlayerData.stage;
    GameState.enemyConfig.playmat = enemyPlayerData.playmat; // 追加

    // --- 敵のスキン情報の反映 ---
    const skinIdToUse = enemyPlayerData.skin || 'default';
    if (typeof getSkinImage === 'function') {
      GameState.enemyConfig.image = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'image'
      );
      GameState.enemyConfig.imageLose = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'imageLose'
      );
      GameState.enemyConfig.icon = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'icon'
      );
      GameState.enemyConfig.iconDamage = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'iconDamage'
      );
    }

    // 前モードの敵スキン設定をクリアし、漏洩を防ぐ
    GameState.enemySkins = {};
    GameState.enemySkins[GameState.enemyConfig.id] = skinIdToUse;
    // トークン画像等の正しい表示のため、敵のスキン設定全体をマージする
    if (enemyPlayerData.skins && typeof enemyPlayerData.skins === 'object') {
      Object.assign(GameState.enemySkins, enemyPlayerData.skins);
    }

    GameState.selectedStageId = enemyPlayerData.stage || 'plain'; // バトル背景として設定

    // 自分の使用するデッキを選択するためデッキ一覧画面から開始
    navigateToDeckList('select_deck');
  } catch (err) {
    console.error('Failed to start attack battle:', err);
    showAlertModal(t('modes:services.uiMain.battleLoadFailed'));
  }
}

export function showDefenseRules() {
  playSound(SOUNDS.seClick);
  switchScreen('screen-defense-rules');
}

export function startDefenseRegistration() {
  playSound(SOUNDS.seClick);
  GameState.gameMode = 'defense_register';
  GameState.playerName = resolvePlayerName();
  navigateToDeckList('select_deck');
}

export function closePlayerNameModal() {
  playSound(SOUNDS.seClick);
  if (window.closePlayerNameModalState) {
    window.closePlayerNameModalState();
  }
}

export function startDefenseBattle() {
  showDefenseMenu();
}

/**
 * 指定リーダーとスキンから GameState.playerConfig を構築して反映する。
 * 対戦画面・デッキ編成画面が要求する image / imageLose / icon / iconDamage のフォールバック付き代入を行う。
 *
 * @param {string} leaderId - リーダーのキャラクターID
 * @param {string} [skinId='default'] - 適用するスキンID
 * @returns {void}
 */
export function applyPlayerConfigWithSkin(leaderId, skinId = 'default') {
  const templateChar = CHARACTERS[leaderId];
  if (!templateChar) return;

  GameState.playerConfig = { ...templateChar };
  applySkinToConfig(GameState.playerConfig, skinId);
  GameState.playerConfig.leaderSkill = resolveLeaderSkill({
    charId: leaderId,
    skinId: skinId,
    isEnemy: false,
    gameMode: GameState.gameMode,
    fortuneHandicaps: GameState.fortuneHandicaps,
  });
}

/**
 * 指定した通常デッキを確定し、リーダー、スキン、プレイマットをGameStateへ反映する。
 * 現在のゲームモードに応じて、デッキ編成、対戦準備、またはステージ選択へ遷移する。
 *
 * @param {number} index - 確定するデッキのインデックス（0〜9）
 * @returns {void}
 */
export function confirmDeckSelect(index) {
  if (!GameState.decks || index < 0 || index >= GameState.decks.length) {
    return;
  }

  playSound(SOUNDS.seClick);

  // 練習モードで相手デッキを選択中の場合
  if (GameState.appState === APP_STATE_SELECT_ENEMY_DECK) {
    GameState.pendingCharId = GameState.decks[index].leaderId;
    GameState.practiceEnemyDeckIndex = index;
    confirmCharSelect();
    return;
  }

  GameState.currentDeckIndex = index;
  loadDeck();

  const selectedDeck =
    GameState.decks?.[GameState.currentDeckIndex] ??
    GameState.decks?.[index] ??
    GameState.decks?.[0];
  if (!selectedDeck) {
    console.error('confirmDeckSelect: No valid deck found for index', index);
    return;
  }
  const selectedLeaderId = selectedDeck.leaderId || 'android';
  GameState.pendingCharId = selectedLeaderId;

  // 選択デッキのスキン設定を反映
  const chosenSkin = selectedDeck.playerSkins?.[selectedLeaderId] || 'default';
  if (!GameState.playerSkins) GameState.playerSkins = {};
  GameState.playerSkins[selectedLeaderId] = chosenSkin;

  // playerConfig にリーダー情報とスキンを先行反映
  applyPlayerConfigWithSkin(selectedLeaderId, chosenSkin);

  // プレイマット情報の反映（未設定デッキを選択した場合は確実に null でリセット）
  GameState.selectedPlaymatId = selectedDeck.playmatId || null;

  if (
    GameState.gameMode === 'defense_register' ||
    GameState.gameMode === 'online_deck_edit' ||
    GameState.gameMode === 'online_quick' ||
    GameState.gameMode === 'free' ||
    GameState.gameMode === 'event_satan' ||
    (GameState.gameMode?.startsWith('event_') &&
      (GameState.gameMode?.endsWith('_high') ||
        GameState.gameMode?.endsWith('_fortune')))
  ) {
    // 防衛登録 / オンライン対戦設定 / クイックマッチ / フリー対戦 / 高難易度イベント / 運命の邂逅：
    // デッキ一覧で選んだ通常デッキをベースにデッキ編成画面へ移行
    startBattleFlow();
    setTimeout(() => {
      if (typeof renderDeckEdit === 'function') renderDeckEdit();
    }, 50);
  } else if (GameState.gameMode === 'story') {
    // ストーリーモード：即座にバトルまたは会話フローへ
    startBattleFlow();
  } else if (GameState.gameMode === 'practice') {
    // 練習モード：プレイヤーデッキ確定後、相手デッキ選択画面へ
    GameState.practicePlayerDeckIndex = index;
    GameState.appState = APP_STATE_SELECT_ENEMY_DECK;
    if (window.forceUpdateDeckList) window.forceUpdateDeckList();
  } else if (GameState.gameMode === 'tournament') {
    if (!GameState.tournament) {
      GameState.appState = 'tournament_init_deck_edit';
      switchScreen('screen-deck-edit');
    } else {
      initTournamentMode();
    }
  } else if (GameState.gameMode === 'free_deck_edit') {
    // マイデッキ編集：デッキ編成画面へ移行
    switchScreen('screen-deck-edit');
  } else if (GameState.gameMode === 'defense_attack') {
    // 防衛戦（攻撃側）：デッキ選択確定後、バトルへ
    startBattleFlow();
  } else {
    // デフォルトフォールバック：ステージ選択画面へ移行
    GameState.appState = 'select_stage';
    initStageSelectScreen();
    switchScreen('screen-stage-select');
  }
}

/**
 * キャラクター選択画面でキャラクター・スキンを決定した際の確定処理を実行します。
 * ゲームモード（ストーリー、トーナメント、新規デッキ作成等）に応じた画面遷移や初期化を行います。
 *
 * @return {void}
 */
export function confirmCharSelect() {
  playSound(SOUNDS.seClick);

  // デッキ選択状態からの呼び出しの場合は新設の confirmDeckSelect へ委譲
  if (GameState.appState === 'select_deck') {
    confirmDeckSelect(GameState.currentDeckIndex || 0);
    return;
  }

  if (GameState.appState === 'create_deck_select_char') {
    const charId = GameState.pendingCharId;
    const chosenSkin = GameState.playerSkins[charId];
    const deckIndex = createNewDeck(charId);
    if (deckIndex !== false) {
      GameState.currentDeckIndex = deckIndex;
      if (chosenSkin) {
        if (!GameState.decks[deckIndex].playerSkins)
          GameState.decks[deckIndex].playerSkins = {};
        GameState.decks[deckIndex].playerSkins[charId] = chosenSkin;
        saveSafeNormalDecks(GameState.decks);
      }
      loadDeck();
      switchScreen('screen-deck-edit');
    } else {
      showAlertModal(t('modes:services.uiMain.deckLimitReached'));
    }
    return;
  }

  if (GameState.appState === 'select_player') {
    if (GameState.gameMode === 'practice') {
      GameState.playerConfig = CHARACTERS[GameState.pendingCharId]
        ? { ...CHARACTERS[GameState.pendingCharId] }
        : null;
      GameState.appState = APP_STATE_SELECT_ENEMY_DECK;
      if (window.forceUpdateDeckList) window.forceUpdateDeckList();
      return;
    } else if (GameState.gameMode === 'story') {
      const savedStoryStr = localStorage.getItem('mini_card_battle_story_save');
      if (savedStoryStr) {
        try {
          const savedData = JSON.parse(savedStoryStr);
          if (
            savedData &&
            (savedData.pendingCharId || savedData.charId) ===
              GameState.pendingCharId
          ) {
            GameState.appState = 'story_resume';
            switchScreen('screen-story-resume');
            return;
          }
        } catch (e) {
          console.error('Save data parse error', e);
        }
      }
      GameState.appState = 'select_difficulty';
      switchScreen('screen-difficulty');
      return;
    } else if (GameState.gameMode === 'event_satan') {
      // 高難易度サタン戦（旧互換パス：通常はevent_satan_highで来る）
      initHighDifficultyEventMode(GameState.pendingCharId, 'satan');
    } else if (
      GameState.gameMode.startsWith('event_') &&
      GameState.gameMode.endsWith('_high')
    ) {
      const enemyCharId = getEventEnemyCharId(GameState.gameMode);
      initHighDifficultyEventMode(GameState.pendingCharId, enemyCharId);
    } else if (
      GameState.gameMode.startsWith('event_') &&
      GameState.gameMode.endsWith('_fortune')
    ) {
      const enemyCharId = getEventEnemyCharId(GameState.gameMode);
      initFortuneEventMode(GameState.pendingCharId, enemyCharId);
    } else if (GameState.gameMode === 'tournament') {
      GameState.playerConfig = CHARACTERS[GameState.pendingCharId]
        ? { ...CHARACTERS[GameState.pendingCharId] }
        : null;
      initTournamentMode();
    } else if (GameState.gameMode === 'free_deck_edit') {
      // マイデッキ編集時はそのままデッキ編成画面へ移行
      switchScreen('screen-deck-edit');
    } else if (
      GameState.gameMode === 'defense_register' ||
      GameState.gameMode === 'online_deck_edit'
    ) {
      // 防衛登録 / オンライン：ステージ選択を省略してすぐデッキ編集へ移行
      const selectedLeaderId = GameState.pendingCharId;
      const chosenSkin = GameState.playerSkins?.[selectedLeaderId] || 'default';

      if (!GameState.playerSkins) GameState.playerSkins = {};
      GameState.playerSkins[selectedLeaderId] = chosenSkin;

      // 選択されたリーダーおよびスキン画像を playerConfig に先行反映
      applyPlayerConfigWithSkin(selectedLeaderId, chosenSkin);

      if (GameState.gameMode === 'defense_register') {
        let defenseDeck = null;
        const defenseSaved = localStorage.getItem(
          'mini_card_battle_defense_deck_obj'
        );
        if (defenseSaved) {
          try {
            defenseDeck = JSON.parse(defenseSaved);
          } catch (e) {
            console.error('Failed to parse defense deck object:', e);
            defenseDeck = null;
          }
        }
        if (!defenseDeck) {
          // 旧データ形式からの移行チェック
          const oldDef = localStorage.getItem('mini_card_battle_deck_defense');
          let cardsArr = [];
          if (oldDef) {
            try {
              cardsArr = JSON.parse(oldDef);
            } catch {
              cardsArr = [];
            }
          }
          defenseDeck = {
            id: DEFENSE_DECK_ID,
            name: DEFENSE_DECK_NAME,
            leaderId: selectedLeaderId,
            playmatId:
              localStorage.getItem('mini_card_battle_playmat_defense') || null,
            playerSkins: {},
            premiumCards: [...(GameState.premiumCards || [])],
            cards:
              Array.isArray(cardsArr) && cardsArr.length > 0 ? cardsArr : [],
          };
        }

        // リーダーIDとスキン情報を防衛デッキに確実に設定
        defenseDeck.leaderId = selectedLeaderId;
        if (!defenseDeck.playerSkins) defenseDeck.playerSkins = {};
        defenseDeck.playerSkins[selectedLeaderId] = chosenSkin;

        // メモリ上のデッキ配列とローカルストレージへ即時永続化
        GameState.decks = [defenseDeck];
        GameState.currentDeckIndex = 0;
        localStorage.setItem(
          'mini_card_battle_defense_deck_obj',
          JSON.stringify(defenseDeck)
        );
        if (Array.isArray(defenseDeck.cards)) {
          localStorage.setItem(
            'mini_card_battle_deck_defense',
            JSON.stringify(defenseDeck.cards)
          );
        }
      } else if (GameState.gameMode === 'online_deck_edit') {
        if (
          GameState.decks &&
          GameState.currentDeckIndex >= 0 &&
          GameState.decks.length > GameState.currentDeckIndex
        ) {
          const targetDeck = GameState.decks[GameState.currentDeckIndex];
          targetDeck.leaderId = selectedLeaderId;
          if (!targetDeck.playerSkins) targetDeck.playerSkins = {};
          targetDeck.playerSkins[selectedLeaderId] = chosenSkin;
          saveSafeNormalDecks(GameState.decks);
        }
      }

      // ストレージおよびメモリ上のデータ同期が完了した状態でデッキ編成画面へ移行
      startBattleFlow();
      setTimeout(() => {
        if (typeof renderDeckEdit === 'function') renderDeckEdit();
      }, 50);
    } else if (GameState.gameMode === 'defense_attack') {
      // 攻撃側：キャラクター選択後は対戦相手選択をスキップして即デッキ編成へ
      GameState.playerConfig = { ...CHARACTERS[GameState.pendingCharId] };
      applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
      startBattleFlow();
    } else if (GameState.gameMode === 'free') {
      GameState.playerConfig = { ...CHARACTERS[GameState.pendingCharId] };
      applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
      GameState.appState = 'select_stage';
      initStageSelectScreen();
      switchScreen('screen-stage-select');
    } else {
      GameState.playerConfig = { ...CHARACTERS[GameState.pendingCharId] };
      applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
      GameState.appState = 'select_enemy';
      initSelectScreen(false);
      switchScreen('screen-select');
    }
  } else if (GameState.appState === APP_STATE_SELECT_ENEMY_DECK) {
    GameState.enemyConfig = { ...CHARACTERS[GameState.pendingCharId] };
    const enemyDeckData = GameState.decks[GameState.practiceEnemyDeckIndex];
    const skinIdToUse =
      enemyDeckData.playerSkins?.[GameState.pendingCharId] || 'default';
    // startGameMode で enemySkins は既にリセット済み
    if (!GameState.enemySkins) GameState.enemySkins = {}; // フォールバック
    GameState.enemySkins[GameState.pendingCharId] = skinIdToUse;

    if (typeof getSkinImage === 'function') {
      GameState.enemyConfig.image = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'image'
      );
      GameState.enemyConfig.imageLose = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'imageLose'
      );
      GameState.enemyConfig.icon = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'icon'
      );
      GameState.enemyConfig.iconDamage = getSkinImage(
        GameState.enemyConfig,
        skinIdToUse,
        'iconDamage'
      );
    }

    GameState.aiLevel = AI_LEVEL.NORMAL;
    GameState.difficulty = DIFFICULTY.HARD;
    confirmStageSelect('practice');
  } else if (GameState.appState === 'select_enemy') {
    GameState.enemyConfig = CHARACTERS[GameState.pendingCharId]
      ? { ...CHARACTERS[GameState.pendingCharId] }
      : null;
    GameState.appState = 'select_difficulty';
    switchScreen('screen-difficulty');
  }
}

export function confirmDifficulty(level) {
  playSound(SOUNDS.seClick);
  GameState.difficulty = level;
  GameState.storyDifficulty = level;
  GameState.aiLevel =
    level === DIFFICULTY.EASY ? AI_LEVEL.EASY : AI_LEVEL.NORMAL;
  if (GameState.gameMode === 'story') {
    initStoryMode(GameState.pendingCharId);
  } else if (GameState.gameMode === 'free') {
    // フリーバトル：難易度選択確定後、デッキ一覧へ
    navigateToDeckList('select_deck');
  } else if (GameState.gameMode === 'defense_attack') {
    // 攻撃側：難易度選択の後はステージを敵の設定からロード（またはランダム）
    GameState.selectedStageId = GameState.enemyConfig.stageId || 'plain';
    startBattleFlow();
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_high')
  ) {
    // 高難易度イベント：難易度確定後、デッキ一覧へ
    navigateToDeckList('select_deck');
  } else if (
    GameState.gameMode?.startsWith('event_') &&
    GameState.gameMode?.endsWith('_fortune')
  ) {
    // 運命の邂逅イベント：デッキ選択画面へ（高難易度と同じフロー）
    navigateToDeckList('select_deck');
  } else {
    GameState.appState = 'select_stage';
    initStageSelectScreen();
    switchScreen('screen-stage-select');
  }
}

export function initStageSelectScreen() {
  // StageSelectScreen.jsx handles the rendering natively.
}

export function confirmStageSelect(stageId) {
  playSound(SOUNDS.seClick);
  if (stageId === 'random') {
    const bgIds = Object.keys(STAGES);
    GameState.selectedStageId = bgIds[Math.floor(Math.random() * bgIds.length)];
  } else {
    GameState.selectedStageId = stageId;
  }

  if (GameState.gameMode === 'defense_register') {
    // 防衛登録：プロフィール設定で保存されたプレイヤー名を使って登録
    const profileName = resolvePlayerName(GameState.playerName);
    if (window.submitDefenseDeckWrapper) {
      window.submitDefenseDeckWrapper(profileName);
    } else if (typeof window.submitDefenseDeck === 'function') {
      window.submitDefenseDeck(profileName);
    }
  } else if (GameState.gameMode === 'online_deck_edit') {
    // ステージ選択が完了したので最新状態をオンライン設定として保存
    const settings = {
      leaderId: GameState.playerConfig?.id || 'android',
      stage: GameState.selectedStageId || 'plain',
      deckId:
        GameState.decks && GameState.decks[GameState.currentDeckIndex]
          ? GameState.decks[GameState.currentDeckIndex].id
          : null,
    };
    localStorage.setItem(
      'mini_card_battle_online_last_settings',
      JSON.stringify(settings)
    );

    GameState.appState = 'online';
    if (typeof window.showOnlineLobby === 'function') {
      window.showOnlineLobby();
    } else {
      switchScreen('screen-online-lobby');
    }
  } else if (GameState.gameMode === 'online_quick') {
    // クイックマッチ：ステージ選択完了後、最新設定を保存してマッチング待機画面へ遷移
    const settings = {
      leaderId: GameState.playerConfig?.id || 'android',
      stage: GameState.selectedStageId || 'plain',
      deckId:
        GameState.decks && GameState.decks[GameState.currentDeckIndex]
          ? GameState.decks[GameState.currentDeckIndex].id
          : null,
    };
    try {
      localStorage.setItem(
        'mini_card_battle_online_last_settings',
        JSON.stringify(settings)
      );
    } catch (e) {
      console.warn('オンライン設定の保存に失敗しました:', e);
    }
    showOnlineQuickMatching();
  } else if (GameState.gameMode === 'practice') {
    performFadeTransition(() => {
      GameState.battleCount = 1;
      GameState.appState = 'battle';
      GameState.currentDeckIndex = GameState.practicePlayerDeckIndex;
      loadDeck();
      prepareBattle();
    });
  } else {
    performFadeTransition(() => {
      GameState.battleCount = 1;
      GameState.appState = 'pre_dialogue';
      applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
      applySkinToConfig(GameState.enemyConfig, GameState.enemySkins, {
        allowPlayerStorageFallback: false,
      });
      const silenceText = isEnglish() ? '...' : '・・・・';
      GameState.dialogueQueue = [
        {
          speaker: 'enemy',
          text:
            getDialogue(
              GameState.enemyConfig,
              GameState.playerConfig,
              'intro',
              'enemy'
            ) || silenceText,
        },
        {
          speaker: 'player',
          text:
            getDialogue(
              GameState.playerConfig,
              GameState.enemyConfig,
              'intro',
              'player'
            ) || silenceText,
        },
      ];
      setupDialogueScreen();
    });
  }
}

// --- 交換所関連ロジック ---

export let exchangeDebugClickCount = 0;

export function showExchangeScreen() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmShop);
  switchScreen('screen-exchange');
}

/**
 * 指定された難易度またはイベント種別に応じて、敵のデッキプレビューモーダルを表示する。
 *
 * @param {number|string} level - 難易度番号（1: 初級, 2: 中級, 3: 上級）またはイベント種別（'high' | 'fortune'）
 * @returns {void}
 */
export function openEnemyDeckPreview(level) {
  if (
    GameState.gameMode === 'battle_dungeon' &&
    GameState.enemyConfig &&
    GameState.enemyConfig.dungeonDeck
  ) {
    const enemyName = resolveBattleLeaderDisplayName(GameState.enemyConfig);
    const titleText = `${enemyName} [${t('modes:services.uiMain.diffHard')}]`;
    if (window.showEnemyDeckModal) {
      window.showEnemyDeckModal(
        GameState.enemyConfig.dungeonDeck,
        titleText,
        GameState.enemyConfig.leaderSkill
      );
    }
    return;
  }

  // 高難易度イベントのデッキ確認
  if (level === 'high') {
    const enemyCharId = getEventEnemyCharId(GameState.gameMode);
    const highDeckKey = `${enemyCharId}_high`;
    const deckIds = ENEMY_DECKS[highDeckKey];
    if (!deckIds || deckIds.length === 0) {
      if (window.showAlertModalHook)
        window.showAlertModalHook(t('modes:services.uiMain.enemyDeckNotFound'));
      return;
    }
    const charConfig = CHARACTERS[enemyCharId];
    const eventName = isEnglish()
      ? enemyCharId === 'satan'
        ? t('modes:highDifficulty.satanHighName')
        : getLocalizedLeaderDisplayNameInfo(charConfig, 'high').fullName ||
          charConfig?.event_high?.name ||
          enemyCharId
      : charConfig?.event_high?.name || enemyCharId;
    const titleText = `${eventName} [${t('modes:services.uiMain.diffHigh')}]`;
    // 高難易度専用リーダースキルをモーダルに渡す
    const leaderSkill = resolveLeaderSkill({
      charId: enemyCharId,
      skinId: `${enemyCharId}_high`,
      isEnemy: true,
      gameMode: GameState.gameMode,
    });
    if (window.showEnemyDeckModal) {
      window.showEnemyDeckModal(deckIds, titleText, leaderSkill);
    }
    return;
  }

  // 運命の邂逅イベントのデッキ確認
  if (level === 'fortune') {
    const enemyCharId = getEventEnemyCharId(GameState.gameMode);
    const fortuneDeckKey = `${enemyCharId}_fortune`;
    const deckIds = ENEMY_DECKS[fortuneDeckKey];
    if (!deckIds || deckIds.length === 0) {
      if (window.showAlertModalHook)
        window.showAlertModalHook(t('modes:services.uiMain.enemyDeckNotFound'));
      return;
    }
    const charConfig = CHARACTERS[enemyCharId];
    const eventName = isEnglish()
      ? getCharacterName(enemyCharId) || enemyCharId
      : charConfig?.event_fortune?.name || enemyCharId;
    const titleText = `${eventName} [${t('modes:services.uiMain.diffFortune')}]`;

    // 運命の邂逅のリーダースキル（スキル変更およびSP補正適用済み）をモーダルに渡す
    const leaderSkill = resolveLeaderSkill({
      charId: enemyCharId,
      isEnemy: true,
      gameMode: GameState.gameMode,
      fortuneHandicaps: GameState.fortuneHandicaps,
    });

    if (window.showEnemyDeckModal) {
      window.showEnemyDeckModal(deckIds, titleText, leaderSkill);
    }
    return;
  }

  if (!GameState.enemyConfig || !ENEMY_DECKS[GameState.enemyConfig.id]) {
    if (window.showAlertModalHook)
      window.showAlertModalHook(t('modes:services.uiMain.enemyDeckNotFound'));
    return;
  }

  const levelKeys = { 1: 'easy', 2: 'normal', 3: 'hard' };
  const key = levelKeys[level];
  const deckIds = ENEMY_DECKS[GameState.enemyConfig.id][key];

  if (!deckIds || deckIds.length === 0) {
    if (window.showAlertModalHook)
      window.showAlertModalHook(t('modes:services.uiMain.enemyDeckEmpty'));
    return;
  }

  const enemyName = resolveBattleLeaderDisplayName(GameState.enemyConfig);
  const diffLabel =
    level === 1
      ? t('modes:services.uiMain.diffEasy')
      : level === 2
        ? t('modes:services.uiMain.diffNormal')
        : t('modes:services.uiMain.diffHard');
  const titleText = `${enemyName} [${diffLabel}]`;
  if (window.showEnemyDeckModal) {
    window.showEnemyDeckModal(
      deckIds,
      titleText,
      GameState.enemyConfig?.leaderSkill
    );
  }
}

export let closeEnemyDeckModalHook = null;
export function setCloseEnemyDeckModalHook(h) {
  closeEnemyDeckModalHook = h;
}
export function closeEnemyDeckModal() {
  if (closeEnemyDeckModalHook) return closeEnemyDeckModalHook();
  if (window.closeEnemyDeckPreviewHook) {
    window.closeEnemyDeckPreviewHook();
    return;
  }
  const modal = document.getElementById('modal-enemy-deck');
  if (modal) {
    modal.style.display = 'none';
    playSound(SOUNDS.seClick);
  }
}

// --- Online Routing ---
/**
 * オンライン対戦メニュー画面（クイックマッチ・ルームマッチ選択）を表示し、BGMを再生します。
 */
export function showOnlineMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-menu');
}

/**
 * クイックマッチ画面（ルール・ランキング・挑戦選択）を表示し、BGMを再生します。
 */
export function showOnlineQuickMatch() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-quick-match');
}

/**
 * クイックマッチ挑戦フローを開始します。
 * ゲームモードを online_quick に設定し、デッキ一覧画面へ遷移します。
 */
export function startQuickMatchChallenge() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  GameState.gameMode = 'online_quick';
  navigateToDeckList('select_deck');
}

/**
 * クイックマッチ待機画面（「対戦相手を探しています」ロード画面）を表示します。
 */
export function showOnlineQuickMatching() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-quick-matching');
}

/**
 * ルームマッチ画面（ルーム作成・ルーム検索・ルール選択）を表示し、BGMを再生します。
 */
export function showOnlineRoomMatch() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-room-match');
}
/**
 * クイックマッチのルール説明画面を表示し、BGMを再生します。
 */
export function showOnlineQuickRules() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-quick-rules');
}

/**
 * ルームマッチのルール説明画面を表示し、BGMを再生します。
 */
export function showOnlineRules() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-rules');
}
export function showOnlineSearch() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-search');
}
export function showOnlineLobby() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  GameState.appState = 'lobby'; // バトル後のステータス残存による誤動作を防止
  setPlayerReadyOnly(false); // バトル終了後などにルームへ戻った際は準備完了状態を解除
  switchScreen('screen-online-lobby');
}

/**
 * クイックマッチのレートランキング画面を表示し、BGMを再生します。
 */
export function showOnlineQuickRanking() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-quick-ranking');
}

/**
 * クイックマッチの時間帯傾向画面を表示し、BGMを再生します。
 */
export function showOnlineQuickTimeSlot() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-online-quick-timeslot');
}

/**
 * 解放済みバトルパス一覧メニュー画面を表示し、BGMを再生します。
 */
export function showBattlePassMenu() {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  switchScreen('screen-battle-pass-menu');
}

/**
 * 指定したバトルパスの達成状況画面を表示し、BGMを再生します。
 * @param {string} [passId='battle_pass_vol1'] - 表示対象のバトルパスID
 */
export function showBattlePassProgress(passId = 'battle_pass_vol1') {
  playSound(SOUNDS.seClick);
  playSound(AUDIO_INSTANCES.bgmOnline);
  GameState.activeBattlePassId = passId;
  switchScreen('screen-battle-pass-progress');
}
