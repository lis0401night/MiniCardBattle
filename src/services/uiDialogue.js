import { isEnglish, t } from '../i18n/index.js';
import { getLocalizedMirrorIntro } from '../i18n/characterDialoguesLoader.js';
import {
  ensureStoryBundleEnLoaded,
  ensureStoryCharEnLoaded,
  ensureStoryNarrationsEnLoaded,
  getLoadedStoryCharEn,
  getLoadedStoryNarrationsEn,
  getLocalizedFallbackStoryDialogue,
  getLocalizedStoryDialogueEntry,
  getLocalizedStoryEnding,
  getLocalizedStoryNarrations,
} from '../i18n/storyLoader.js';
import {
  getCharacterName,
  resolveBattleLeaderDisplayName,
} from '../i18n/masterAccessors.js';
import {
  CHARACTERS,
  getSkinImage,
  getLeaderDisplayNameInfo,
  getStoredPlayerSkinId,
  applySkinToConfig,
} from '../utils/constants/characters.js';
import { incrementStat } from '../utils/constants/achievements.js';
import {
  getDialogue,
  playSound,
  stopSound,
  stopAllBGM,
  switchScreen,
  getCardImgUrl,
  currentBgmAudio,
  checkIsFortuneMode,
  checkIsHighDiffMode,
} from '../utils/gameUtils.js';
import { SOUNDS, AUDIO_INSTANCES } from '../utils/sounds.js';
import { GameState } from '../state/gameState.js';
import { AI_LEVEL, DIFFICULTY } from '../utils/constants/config.js';
import { saveStoryProgress } from '../game/story.js';
import { handleProgressionNextStep } from '../game/progression.js';
import { performFadeTransition } from './uiMainCore.js';
import {
  STORY_TOTAL_BATTLES,
  STORY_BGM_CHANGE_BATTLE,
  STORY_LATE_DIALOGUE_BATTLE,
  STORY_SATAN_CASTLE_BATTLE,
  STILL_EFFECT_SATAN_CASTLE,
} from '../utils/constants/storyDialogues.js';

// ==========================================
// UI Dialogue Logic (Dialogue & Sequences)
// ==========================================

// スチルスクロール演出の待機時間（ミリ秒）
const STILL_SCROLL_DURATION = 8000;

/**
 * 現在の会話で「次ステップ進行（handleProgressionNextStep）」を発火済みかどうか。
 * 会話の最後まで到達した後、画面が切り替わるまでの間に会話ボックスが連打されると
 * 進行処理が何度も実行され、二重退室・誤った画面遷移・loadDeck の二重実行等を招くため、
 * 1つの会話につき進行は1回だけに制限する。
 *
 * 新しい会話の開始はすべて showNextDialogue(true)（setupDialogueScreen / startEndingSequence 等）
 * を経由するため、force=true の呼び出し時にこのフラグを解除する。
 * ユーザーのタップ（DialogueScreen）は force=false で呼ばれるためフラグは解除されない。
 * @type {boolean}
 */
let hasDialogueProgressed = false;

/** 次戦会話シーケンス（startNextBattleSequence）の非同期競合を防ぐ単調増加要求ID */
let nextBattleSequenceRequestId = 0;

/** エンディングシーケンス（startEndingSequence）の多重起動防止フラグ */
let isEndingSequencePending = false;

/** 魔王城スチルテスト（startSatanCastleStillTest）の多重起動防止フラグ */
let isStillTestPending = false;

export function handleDialogueChoice(choiceIndex) {
  playSound(SOUNDS.seClick);
  const cur = GameState.dialogueQueue[GameState.currentDialogueIndex];
  if (!cur || !cur.choices) return;
  const choice = cur.choices[choiceIndex];

  // 現在の選択肢ノードを削除し、選択結果のノードを挿入する
  GameState.dialogueQueue.splice(
    GameState.currentDialogueIndex,
    1,
    ...(choice.next || [])
  );

  // ui側の選択肢状態をクリアし、挿入した新しい先頭の会話を表示する
  window.currentDialogueData = window.currentDialogueData || {};
  window.currentDialogueData.choices = null;
  showNextDialogue(true);
}

// Reactから呼び出せるようにグローバルにも登録
window.handleDialogueChoice = handleDialogueChoice;

/**
 * ストーリーモードの敵リーダー情報を構築して GameState.enemyConfig に適用する
 * @param {string} enemyId - 敵ID ('shadow' または キャラクターID)
 */
export function applyStoryEnemyConfig(enemyId) {
  if (enemyId === 'shadow') {
    GameState.enemyConfig = { ...GameState.playerConfig };
    GameState.enemyConfig.isShadow = true;
    GameState.enemyConfig.name = t('modes:dialogue.shadowPrefix', {
      name:
        getCharacterName(GameState.playerConfig.id) ||
        GameState.playerConfig.name,
    });
  } else {
    const charId = enemyId || 'android';
    GameState.enemyConfig = { ...CHARACTERS[charId] };
    GameState.enemyConfig.isShadow = false;
  }
}

/**
 * ストーリーモードの次戦シーケンスを開始し、戦闘前ナレーション・掛け合いキューを構築する。
 * 英語ストーリー読込待機中にスキップ操作や別画面遷移が発生した場合は、会話を上書きせず中断する。
 *
 * @returns {Promise<void>}
 */
export async function startNextBattleSequence() {
  if (GameState.gameMode !== 'story') return;
  const requestId = ++nextBattleSequenceRequestId;
  GameState.isSimplifiedDialogue = false;
  saveStoryProgress();
  if (GameState.battleCount > STORY_TOTAL_BATTLES) {
    startEndingSequence();
    return;
  }
  const expectedBattleCount = GameState.battleCount;
  const nextEnemyId = GameState.storyQueue[expectedBattleCount - 1];
  applyStoryEnemyConfig(nextEnemyId);

  if (GameState.gameMode === 'story') {
    GameState.difficulty = GameState.storyDifficulty;
    GameState.aiLevel =
      GameState.storyDifficulty === DIFFICULTY.EASY
        ? AI_LEVEL.EASY
        : AI_LEVEL.NORMAL;
    console.log(
      `Story Mode Battle: ${GameState.battleCount}, GameState.aiLevel set to: ${GameState.aiLevel}, difficulty: ${GameState.difficulty}`
    );
  }
  GameState.appState = 'pre_dialogue';

  const playerId = GameState.playerConfig.id;
  const useEn = isEnglish();
  if (
    useEn &&
    (!getLoadedStoryNarrationsEn() || !getLoadedStoryCharEn(playerId))
  ) {
    await ensureStoryBundleEnLoaded(playerId);
    // 読込待機中にスキップ操作・後続遷移・別モード離脱が発生した場合は会話を再設定しない
    if (
      requestId !== nextBattleSequenceRequestId ||
      GameState.gameMode !== 'story' ||
      GameState.appState !== 'pre_dialogue' ||
      GameState.isSimplifiedDialogue ||
      GameState.battleCount !== expectedBattleCount
    ) {
      return;
    }
  }

  const isShadow = GameState.enemyConfig.isShadow;
  const enemyId = isShadow ? 'shadow' : GameState.enemyConfig.id;
  const battleCount = GameState.battleCount;

  // 開始ナレーションの取得（配列または文字列に対応）
  const preNarrations = getLocalizedStoryNarrations(
    battleCount,
    'pre',
    useEn
  ) || [t('modes:dialogue.defaultStoryPreNarration')];

  // 戦闘前会話（両者2回ずつの掛け合い、計4行）の取得
  const isLate = battleCount >= STORY_LATE_DIALOGUE_BATTLE;
  let dialogLines =
    getLocalizedStoryDialogueEntry(playerId, enemyId, isLate, 'pre', useEn) ||
    getLocalizedFallbackStoryDialogue(
      playerId,
      isShadow ? playerId : enemyId,
      true,
      isLate,
      useEn
    );

  // 影（自分自身）の場合は、敵（影）の台詞を「・・・・」（英語時は「...」）に差し替え
  if (isShadow) {
    dialogLines = dialogLines.map((line) => {
      if (line.speaker === 'enemy') {
        return { speaker: 'enemy', text: useEn ? '...' : '・・・・' };
      }
      return line;
    });
  }

  // dialogueQueue に一挙に連結セット
  GameState.dialogueQueue = [
    ...preNarrations.map((text) => ({ speaker: 'narrator', text })),
    ...dialogLines,
  ];

  setupDialogueScreen();
}

/**
 * ストーリーモード全戦クリア後のエンディング会話シーケンスを開始する。
 * 英語エンディング読込前の多重起動を防止し、クリア回数（storyClears）の二重計上を防ぐ。
 *
 * @returns {Promise<void>}
 */
export async function startEndingSequence() {
  if (isEndingSequencePending || GameState.appState === 'ending_dialogue') {
    return;
  }
  isEndingSequencePending = true;
  const previousAppState = GameState.appState;
  GameState.appState = 'ending_dialogue';
  try {
    const playerId = GameState.playerConfig?.id;
    const useEn = isEnglish();
    if (useEn && playerId && !getLoadedStoryCharEn(playerId)) {
      try {
        await ensureStoryCharEnLoaded(playerId);
      } catch (error) {
        GameState.appState = previousAppState;
        console.error('エンディングデータの読込に失敗しました', error);
        return;
      }
    }

    stopSound(AUDIO_INSTANCES.bgmTitle);
    stopSound(AUDIO_INSTANCES.bgmBattle);
    stopSound(AUDIO_INSTANCES.bgmLastBattle);
    stopSound(AUDIO_INSTANCES.bgmStageAndroid);
    playSound(AUDIO_INSTANCES.bgmEnding);
    GameState.dialogueQueue = getLocalizedStoryEnding(playerId, useEn) || [];
    GameState.currentDialogueIndex = 0;

    // 実績: ストーリークリア (完遂時にプレイヤーキャラクターのIDで記録)
    if (
      typeof incrementStat === 'function' &&
      GameState.playerConfig &&
      GameState.playerConfig.id
    ) {
      incrementStat('storyClears', GameState.playerConfig.id);
    }

    window.currentDialogueData = window.currentDialogueData || {};
    window.currentDialogueData.centerMode = true;
    window.currentDialogueData.leftImage = getSkinImage(
      GameState.playerConfig,
      GameState.playerSkins[GameState.playerConfig.id],
      'image'
    );
    window.currentDialogueData.rightDisplay = 'none';

    switchScreen('screen-dialogue');
    showNextDialogue(true);
  } finally {
    isEndingSequencePending = false;
  }
}

/**
 * [next] マーカーが含まれるダイアログテキストを、同一話者の複数ダイアログへ展開する
 * @param {Array} queue - ダイアログキュー
 * @returns {Array} 展開後のダイアログキュー
 */
function expandDialogueQueue(queue) {
  if (!Array.isArray(queue)) return queue;
  const newQueue = [];
  queue.forEach((item) => {
    if (item.text && item.text.includes('[next]')) {
      const parts = item.text.split('[next]');
      parts.forEach((partText) => {
        // [next] で分割した結果の前後の余分な改行コード等を取り除く
        const trimmedText = partText.replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, '');
        if (trimmedText) {
          newQueue.push({
            ...item,
            text: trimmedText,
          });
        }
      });
    } else {
      newQueue.push(item);
    }
  });
  return newQueue;
}

export function setupDialogueScreen() {
  GameState.isProcessing = false;
  GameState.currentDialogueIndex = 0;

  if (GameState.dialogueQueue) {
    GameState.dialogueQueue = expandDialogueQueue(GameState.dialogueQueue);
  }

  // ストーリーモード専用BGMの再生と切り替え
  if (
    GameState.gameMode === 'story' &&
    GameState.appState !== 'ending_dialogue'
  ) {
    const targetBgm =
      GameState.battleCount >= STORY_BGM_CHANGE_BATTLE
        ? AUDIO_INSTANCES.bgmStory02
        : AUDIO_INSTANCES.bgmStory01;

    if (currentBgmAudio !== targetBgm) {
      stopAllBGM();
      if (targetBgm) {
        playSound(targetBgm);
      }
    }
  }

  const isDungeonDialogue =
    GameState.appState === 'dungeon_intro_dialogue' ||
    GameState.appState === 'dungeon_talk_dialogue';
  const enemyConfig = GameState.enemyConfig;

  let playerSkinId =
    GameState.playerSkins?.[GameState.playerConfig?.id] ||
    GameState.playerConfig?.currentSkin ||
    getStoredPlayerSkinId(GameState.playerConfig?.id) ||
    'default';
  let enemySkinId =
    GameState.enemySkins && enemyConfig
      ? GameState.enemySkins[enemyConfig.id]
      : 'default';

  if (GameState.gameMode === 'tournament') {
    playerSkinId = 'school';
    enemySkinId = 'school';
  }

  if (GameState.playerConfig) {
    if (!GameState.playerSkins) GameState.playerSkins = {};
    GameState.playerSkins[GameState.playerConfig.id] = playerSkinId;
    applySkinToConfig(GameState.playerConfig, GameState.playerSkins);
  }

  let pLeftImg =
    getSkinImage(GameState.playerConfig, playerSkinId, 'image') ||
    GameState.playerConfig?.image ||
    getCardImgUrl(GameState.playerConfig);

  let pRightImg = null;
  if (!isDungeonDialogue && enemyConfig) {
    pRightImg =
      getSkinImage(enemyConfig, enemySkinId, 'image') ||
      enemyConfig.image ||
      getCardImgUrl(enemyConfig);
  }

  const firstNode = GameState.dialogueQueue?.[0];
  const isCenter =
    GameState.appState === 'story_intro' ||
    GameState.appState === 'inter_battle_story' ||
    !!firstNode?.centerMode ||
    (GameState.gameMode === 'tournament' &&
      (GameState.appState === 'pre_dialogue' ||
        GameState.appState === 'venue_dialogue' ||
        GameState.appState === 'tournament_win_dialogue' ||
        GameState.appState === 'post_tournament_match'));

  if (GameState.appState === 'post_dialogue') {
    if (GameState.lastBattleResult === 'win') {
      pRightImg =
        getSkinImage(GameState.enemyConfig, enemySkinId, 'imageLose') ||
        GameState.enemyConfig.imageLose ||
        pRightImg;
    } else if (GameState.lastBattleResult === 'lose') {
      let loseSkinId = GameState.playerSkins[GameState.playerConfig.id];
      if (GameState.gameMode === 'tournament') loseSkinId = 'school';
      const loseImg = getSkinImage(
        GameState.playerConfig,
        loseSkinId,
        'imageLose'
      );
      pLeftImg = loseImg || pLeftImg;
    }
  }

  // 試練の宮殿の導入会話・リーダー会話専用の初期制御
  if (
    GameState.appState === 'dungeon_intro_dialogue' ||
    GameState.appState === 'dungeon_talk_dialogue'
  ) {
    pRightImg = null;
    if (firstNode?.leftImage) {
      pLeftImg = firstNode.leftImage;
    } else {
      pLeftImg = null;
    }
  } else if (firstNode?.leftImage) {
    pLeftImg = firstNode.leftImage;
  }

  window.currentDialogueData = window.currentDialogueData || {};
  window.currentDialogueData.centerMode = isCenter;
  window.currentDialogueData.leftImage = pLeftImg;
  window.currentDialogueData.rightImage = pRightImg;
  window.currentDialogueData.rightFilter = GameState.enemyConfig?.isShadow
    ? 'grayscale(1) brightness(0.6) contrast(1.2)'
    : 'none';
  window.currentDialogueData.rightDisplay =
    GameState.appState === 'dungeon_intro_dialogue' ||
    GameState.appState === 'dungeon_talk_dialogue' ||
    !pRightImg
      ? 'none'
      : 'block';

  switchScreen('screen-dialogue');
  showNextDialogue(true);
}

/**
 * 会話キューの次の台詞を表示する。会話の最後まで到達している場合は次ステップ進行を実行する。
 *
 * @param {boolean} [force=false] - true の場合は処理中ロックを無視して実行する（プログラムからの会話開始・継続用）。
 *   ユーザーのタップは false で呼ばれる。
 * @returns {Promise<void>}
 */
export async function showNextDialogue(force = false) {
  // プログラムからの会話開始・継続（force=true）は新しい会話の開始とみなし、進行済みフラグを解除する
  if (force) hasDialogueProgressed = false;
  if (GameState.isProcessing && !force) return;
  if (GameState.currentDialogueIndex >= GameState.dialogueQueue.length) {
    // 同一会話からの2回目以降の進行要求（画面切替前の連打）は無視する
    if (hasDialogueProgressed) return;
    hasDialogueProgressed = true;
    // 次の画面への遷移（performFadeTransition等）が isProcessing 判定を要求するため、false に戻す
    GameState.isProcessing = false;
    handleProgressionNextStep();
    return;
  }
  playSound(SOUNDS.seClick);

  const cur = GameState.dialogueQueue[GameState.currentDialogueIndex];
  window.currentDialogueData = window.currentDialogueData || {};
  if (cur.centerMode !== undefined) {
    window.currentDialogueData.centerMode = cur.centerMode;
  }

  if (cur.leftImage) {
    window.currentDialogueData.leftImage = cur.leftImage;
  }

  if (cur.rightImage) {
    window.currentDialogueData.rightImage = cur.rightImage;
    window.currentDialogueData.rightDisplay = 'block';
  } else if (
    GameState.appState === 'dungeon_intro_dialogue' ||
    GameState.appState === 'dungeon_talk_dialogue'
  ) {
    window.currentDialogueData.rightImage = null;
    window.currentDialogueData.rightDisplay = 'none';
  }
  window.currentDialogueData.blackScreen = !!cur.blackScreen;
  window.currentDialogueData.stillEffect = cur.stillEffect || null;
  window.currentDialogueData.stillStep =
    cur.stillStep !== undefined ? cur.stillStep : null;

  if (cur.choices) {
    window.currentDialogueData.choices = cur.choices;
    window.currentDialogueData.speakerName = '';
    window.currentDialogueData.dialogueText =
      cur.text || (isEnglish() ? '...' : '……');
    window.currentDialogueData.leftActive = false;
    window.currentDialogueData.rightActive = false;
    if (window._reactUpdateDialogueUI)
      window._reactUpdateDialogueUI(window.currentDialogueData);
    return;
  } else {
    window.currentDialogueData.choices = null;
  }

  // 魔王城自動スクロール演出
  if (cur.isStillScroll) {
    GameState.isProcessing = true; // 連打防止

    // ダイアログボックスを非表示にしてスクロールを開始させる
    window.currentDialogueData = window.currentDialogueData || {};
    window.currentDialogueData.hideBox = true;
    window.currentDialogueData.stillStep = 1; // スクロール完了位置へ移動
    window.currentDialogueData.dialogueText = '';
    window.currentDialogueData.speakerName = '';

    if (window._reactUpdateDialogueUI) {
      window._reactUpdateDialogueUI(window.currentDialogueData);
    }

    // スクロールアニメーションの時間（8000ms）待機
    await new Promise((r) => setTimeout(r, STILL_SCROLL_DURATION));

    // 待機後、ダイアログボックスを再表示可能な状態にする
    window.currentDialogueData.hideBox = false;

    GameState.isProcessing = false;
    GameState.currentDialogueIndex++; // 演出ノードを消化

    // 自動で次のセリフを表示
    showNextDialogue(true);
    return;
  }

  // ストーリー戦闘後のフェードアウト＆中央配置切り替え演出
  if (cur.isTransition) {
    GameState.isProcessing = true; // 連打防止

    // フェードアウト開始：暗転させ、台詞やスピーカー名、アクティブ状態を消去する
    window.currentDialogueData.isFading = true;
    window.currentDialogueData.dialogueText = '';
    window.currentDialogueData.speakerName = '';
    window.currentDialogueData.leftActive = false;
    window.currentDialogueData.rightActive = false;
    if (window._reactUpdateDialogueUI) {
      window._reactUpdateDialogueUI(window.currentDialogueData);
    }

    // フェードアウト完了まで待つ
    await new Promise((r) => setTimeout(r, 450));

    // 暗転中に中央表示（centerMode = true）に切り替え、相手キャラ画像を非表示にする
    window.currentDialogueData.centerMode = true;
    window.currentDialogueData.rightDisplay = 'none';

    // 左画像（プレイヤー）が正しく中央に表示されるようにセット
    let playerSkinId = GameState.playerSkins[GameState.playerConfig.id];
    if (GameState.gameMode === 'tournament') {
      playerSkinId = 'school';
    }
    window.currentDialogueData.leftImage =
      getSkinImage(GameState.playerConfig, playerSkinId, 'image') ||
      GameState.playerConfig.image ||
      getCardImgUrl(GameState.playerConfig);

    if (window._reactUpdateDialogueUI) {
      window._reactUpdateDialogueUI(window.currentDialogueData);
    }

    // フェードイン復帰
    window.currentDialogueData.isFading = false;
    if (window._reactUpdateDialogueUI) {
      window._reactUpdateDialogueUI(window.currentDialogueData);
    }

    // フェードイン完了まで待つ
    await new Promise((r) => setTimeout(r, 450));

    GameState.isProcessing = false;
    GameState.currentDialogueIndex++; // トランジションノードを消化

    // 自動で次の本来の台詞（同行者への語り掛けの最初のセリフ）を表示する
    showNextDialogue(true);
    return;
  }

  let didFade = false;
  if (
    window.currentDialogueData.centerMode &&
    cur.speaker !== 'player' &&
    GameState.appState !== 'ending_dialogue' &&
    GameState.gameMode !== 'tournament'
  ) {
    // centerMode のまま敵のターンが来たら、2人画面へ移行するべく暗転する
    if (cur.speaker === 'enemy') {
      GameState.isProcessing = true; // クリック連打を防止
      didFade = true;

      // React側に暗転を指示
      window.currentDialogueData.isFading = true;
      if (window._reactUpdateDialogueUI)
        window._reactUpdateDialogueUI(window.currentDialogueData);

      // 暗転（フェードアウト）が完了するまで待機
      await new Promise((r) => setTimeout(r, 450));

      // 暗転中にキャラ位置を二人画面（centerMode = false）に切り替える
      window.currentDialogueData.centerMode = false;
    }
  }

  if (cur.speaker === 'player') {
    let playerSkinId =
      GameState.playerSkins?.[GameState.playerConfig?.id] ||
      GameState.playerConfig?.currentSkin ||
      getStoredPlayerSkinId(GameState.playerConfig?.id) ||
      'default';
    if (GameState.gameMode === 'tournament') {
      playerSkinId = 'school';
    }
    const playerDisplayInfo = getLeaderDisplayNameInfo(
      GameState.playerConfig,
      playerSkinId
    );
    const resolvedPlayerName = isEnglish()
      ? resolveBattleLeaderDisplayName(GameState.playerConfig, playerSkinId)
      : GameState.playerConfig?.displayName ||
        playerDisplayInfo.fullName ||
        GameState.playerConfig?.name;

    window.currentDialogueData.speakerName =
      cur.speakerName || resolvedPlayerName;
    window.currentDialogueData.nameColor = GameState.playerConfig.color;
    window.currentDialogueData.leftActive = true;
    if (GameState.appState !== 'ending_dialogue')
      window.currentDialogueData.rightActive = false;
    window.currentDialogueData.boxBorderColor = GameState.playerConfig.color;

    if (window.currentDialogueData.centerMode && !cur.leftImage) {
      window.currentDialogueData.leftImage =
        getSkinImage(GameState.playerConfig, playerSkinId, 'image') ||
        GameState.playerConfig.image ||
        getCardImgUrl(GameState.playerConfig);
    }
  } else if (cur.speaker === 'narrator') {
    window.currentDialogueData.speakerName =
      cur.speakerName || t('modes:dialogue.narrator');
    window.currentDialogueData.nameColor = '#94a3b8';
    window.currentDialogueData.leftActive = false;
    window.currentDialogueData.rightActive = false;
    window.currentDialogueData.boxBorderColor = '#475569';
  } else {
    let charConfig =
      cur.charData ||
      (cur.charId
        ? CHARACTERS[cur.charId] || GameState.enemyConfig
        : GameState.enemyConfig);

    // shadow の不完全な charData ({ id: 'shadow' }) が渡された場合、
    // 実データを持つ GameState.enemyConfig からコピーをマージして名前や画像パスなどを復元する
    if (charConfig.id === 'shadow' && !charConfig.name && !charConfig.image) {
      charConfig = {
        ...GameState.enemyConfig,
        ...charConfig,
      };
    }

    let enemySkinId = GameState.enemySkins
      ? GameState.enemySkins[charConfig.id]
      : 'default';
    if (GameState.gameMode === 'tournament') {
      enemySkinId = 'school';
    }
    const enemyDisplayInfo = getLeaderDisplayNameInfo(charConfig, enemySkinId);
    const resolvedEnemyName = charConfig?.isShadow
      ? charConfig.name || ''
      : isEnglish()
        ? resolveBattleLeaderDisplayName(charConfig, enemySkinId)
        : charConfig?.displayName ||
          enemyDisplayInfo.fullName ||
          charConfig?.name ||
          '';

    window.currentDialogueData.speakerName =
      cur.speakerName || resolvedEnemyName;
    window.currentDialogueData.nameColor = charConfig.color;
    window.currentDialogueData.boxBorderColor = charConfig.color;

    if (window.currentDialogueData.centerMode) {
      window.currentDialogueData.leftActive = true;
      window.currentDialogueData.rightActive = false;
    } else {
      window.currentDialogueData.rightActive = true;
      window.currentDialogueData.leftActive = false;
    }

    // 話者が変わる場合は画像も更新
    if (cur.charData || cur.charId || cur.speaker === 'enemy') {
      let enemySkinId = GameState.enemySkins
        ? GameState.enemySkins[charConfig.id]
        : 'default';
      if (GameState.gameMode === 'tournament') {
        enemySkinId = 'school';
      }
      const imgType =
        GameState.appState === 'post_dialogue' &&
        GameState.lastBattleResult === 'win'
          ? 'imageLose'
          : 'image';
      const newImg =
        getSkinImage(charConfig, enemySkinId, imgType) ||
        charConfig[imgType] ||
        charConfig.image ||
        getCardImgUrl(charConfig);

      if (window.currentDialogueData.centerMode) {
        window.currentDialogueData.leftImage = newImg;
      } else {
        window.currentDialogueData.rightImage = newImg;
      }
    }
  }

  window.currentDialogueData.dialogueText = cur.text || cur.dialogueText || '';

  if (window._reactUpdateDialogueUI) {
    window._reactUpdateDialogueUI(window.currentDialogueData);
  }

  GameState.currentDialogueIndex++;

  // 暗転していた場合はフェードインして復帰
  if (didFade) {
    window.currentDialogueData.isFading = false;
    if (window._reactUpdateDialogueUI) {
      window._reactUpdateDialogueUI(window.currentDialogueData);
    }
    setTimeout(() => {
      GameState.isProcessing = false; // クリック連打防止解除
    }, 500);
  }
}

export let continueTimer = null;
export let continueCount = 9;

export function showContinueScreen() {
  stopSound(AUDIO_INSTANCES.bgmTitle);
  switchScreen('screen-continue');
}

/**
 * コンティニューを実行し、戦闘前会話画面をセットアップする。
 * ストーリー・イベント（高難易度・運命の邂逅）を問わず、再戦時は敵・味方各1行の簡易会話形式で迅速にバトルへ復帰させる。
 *
 * @function executeContinue
 * @returns {void}
 */
export function executeContinue() {
  playSound(SOUNDS.seContinue);
  setTimeout(() => {
    GameState.appState = 'pre_dialogue';
    GameState.dialogueQueue = buildSimplifiedIntroQueue();
    setupDialogueScreen();
  }, 2000);
}

export function executeGameOver() {
  GameState.appState = 'title';
  stopAllBGM();
  switchScreen('screen-mode-select');
  playSound(AUDIO_INSTANCES.bgmTitle);
}

/**
 * 魔王城スチル演出の動作確認用テストを開始する
 * @param {string} [charId] - 表示するプレイヤーキャラクターID
 * @returns {Promise<void>}
 */
export async function startSatanCastleStillTest(charId) {
  if (isStillTestPending) return;
  isStillTestPending = true;
  try {
    playSound(SOUNDS.seClick);
    const useEn = isEnglish();
    if (useEn && !getLoadedStoryNarrationsEn()) {
      await ensureStoryNarrationsEnLoaded();
    }

    // テスト用の一時的なゲーム状態をセット（マスタ汚染防止のためコピー代入）
    if (charId && CHARACTERS[charId]) {
      GameState.playerConfig = { ...CHARACTERS[charId] };
    }

    GameState.gameMode = 'still_test';
    GameState.appState = 'story_intro';
    const castlePostNodes = (
      getLocalizedStoryNarrations(STORY_SATAN_CASTLE_BATTLE, 'post', useEn) ||
      []
    ).filter((item) => item && typeof item === 'object');
    GameState.dialogueQueue =
      castlePostNodes.length > 0
        ? castlePostNodes
        : [
            {
              speaker: 'narrator',
              text: 'そしてついに——禍々しい瘴気に包まれた「魔王城」の門前に到着した。',
              stillEffect: STILL_EFFECT_SATAN_CASTLE,
              stillStep: 0,
            },
            {
              isStillScroll: true,
              stillEffect: STILL_EFFECT_SATAN_CASTLE,
            },
            {
              speaker: 'narrator',
              text: '見上げるほどの巨城が、天を衝くようにそびえ立っている。',
              stillEffect: STILL_EFFECT_SATAN_CASTLE,
              stillStep: 1,
            },
            {
              speaker: 'narrator',
              text: '門の奥からは、かつてない強大な魔力の波動が、波のように押し寄せてくる。',
              stillEffect: STILL_EFFECT_SATAN_CASTLE,
              stillStep: 1,
            },
            {
              speaker: 'narrator',
              text: '世界の運命を決める突入が、今果たされる。',
              stillEffect: STILL_EFFECT_SATAN_CASTLE,
              stillStep: 1,
            },
          ];

    GameState.currentDialogueIndex = 0;

    window.currentDialogueData = window.currentDialogueData || {};
    window.currentDialogueData.centerMode = true;
    window.currentDialogueData.leftImage = null;
    window.currentDialogueData.rightImage = null;
    window.currentDialogueData.rightDisplay = 'none';
    window.currentDialogueData.leftActive = false;
    window.currentDialogueData.rightActive = false;

    switchScreen('screen-dialogue');
    showNextDialogue(true);
  } finally {
    isStillTestPending = false;
  }
}

/**
 * 簡易戦闘前会話（敵・プレイヤー各1行の掛け合い）キューを構築する共通ヘルパー
 * ミラーマッチ（影）時の専用台詞判定やサタン戦専用前口上の付与を一元化する。
 *
 * @returns {Array<{ speaker: string, text: string }>} 簡易会話キュー配列
 */
function buildSimplifiedIntroQueue() {
  const enemy = GameState.enemyConfig;
  const player = GameState.playerConfig;

  // 影（ミラーマッチ）の場合は台詞を伏せ、専用の驚愕台詞を使用
  if (enemy?.isShadow) {
    const playerSkinId =
      player?.currentSkin || GameState.playerSkins?.[player?.id] || 'default';
    return [
      { speaker: 'enemy', text: isEnglish() ? '...' : '・・・・' },
      {
        speaker: 'player',
        text: getLocalizedMirrorIntro(
          player,
          playerSkinId,
          isEnglish(),
          player?.mirrorIntro || t('modes:dialogue.defaultMirrorIntro')
        ),
      },
    ];
  }

  const silenceText = isEnglish() ? '...' : '・・・・';
  const enemyIntro =
    getDialogue(enemy, player, 'intro', 'enemy') || silenceText;
  // サタン戦のみ、到達を称える専用の前口上を付与
  const introText =
    enemy?.id === 'satan'
      ? t('modes:dialogue.satanArrivalPrefix', { intro: enemyIntro })
      : enemyIntro;

  const playerIntroText =
    getDialogue(player, enemy, 'intro', 'player') || silenceText;

  return [
    { speaker: 'enemy', text: introText },
    { speaker: 'player', text: playerIntroText },
  ];
}

/**
 * 会話（ストーリー・高難易度イベント・運命の邂逅イベント）をスキップし、次のバトル前会話（簡易会話形式）またはメニュー画面に進む
 * @returns {void}
 */
export function skipStoryDialogue() {
  const isStory = GameState.gameMode === 'story';
  const isHighDiff = checkIsHighDiffMode(GameState.gameMode);
  const isFortune = checkIsFortuneMode(GameState.gameMode);

  if (!isStory && !isHighDiff && !isFortune) return;

  // クリックSEを再生
  playSound(SOUNDS.seClick);

  // ダイアログ処理中フラグをリセット
  GameState.isProcessing = false;

  // --- 高難易度イベント / 運命の邂逅イベントの場合 ---
  if (isHighDiff || isFortune) {
    if (
      GameState.appState === 'story_intro' ||
      (GameState.appState === 'pre_dialogue' && !GameState.isSimplifiedDialogue)
    ) {
      // 戦闘前会話スキップ：ストーリーモードと同様に簡易戦闘前会話（敵・味方各1行の掛け合い）を構築
      GameState.appState = 'pre_dialogue';
      GameState.isSimplifiedDialogue = true;

      // dialogueQueueに簡易会話をセット（敵台詞 -> プレイヤー台詞）
      GameState.dialogueQueue = buildSimplifiedIntroQueue();

      // 画面のフェード遷移と会話画面のセットアップ
      performFadeTransition(() => {
        setupDialogueScreen();
      });
    }
    return;
  }

  // --- ストーリーモードの場合 ---
  let targetBattleCount = GameState.battleCount;

  if (GameState.appState === 'story_intro') {
    // ストーリーイントロからのスキップは、1戦目の簡易戦闘前会話へ
    targetBattleCount = 1;
  } else if (GameState.appState === 'pre_dialogue') {
    // 通常の戦闘前会話からのスキップは、現在の戦闘の簡易戦闘前会話へ
    targetBattleCount = GameState.battleCount;
  } else if (
    GameState.appState === 'post_dialogue' &&
    GameState.lastBattleResult === 'win'
  ) {
    // 6戦目の勝利後会話で、スチル演出が含まれている場合
    if (GameState.battleCount === STORY_SATAN_CASTLE_BATTLE) {
      const stillIndex = GameState.dialogueQueue.findIndex(
        (node) => node.stillEffect === STILL_EFFECT_SATAN_CASTLE
      );
      if (stillIndex !== -1 && stillIndex >= GameState.currentDialogueIndex) {
        // スチル演出のノードまでスキップする
        GameState.currentDialogueIndex = stillIndex;
        // 表示を更新
        showNextDialogue(true);
        return;
      }
    }
    // 勝利後会話からのスキップは、次の戦闘の簡易戦闘前会話へ
    targetBattleCount = GameState.battleCount + 1;
  } else {
    return;
  }

  // 10戦（サタン撃破）を超えていたらエンディングへ
  if (targetBattleCount > STORY_TOTAL_BATTLES) {
    startEndingSequence();
    return;
  }

  // battleCount を更新
  GameState.battleCount = targetBattleCount;

  // 対戦相手の設定
  const nextEnemyId = GameState.storyQueue[targetBattleCount - 1];
  applyStoryEnemyConfig(nextEnemyId);

  GameState.difficulty = GameState.storyDifficulty;
  GameState.aiLevel =
    GameState.storyDifficulty === DIFFICULTY.EASY
      ? AI_LEVEL.EASY
      : AI_LEVEL.NORMAL;
  GameState.appState = 'pre_dialogue';
  GameState.isSimplifiedDialogue = true;

  // セーブデータの保存
  saveStoryProgress();

  // 簡易戦闘前会話（フリーバトル形式）の構築
  GameState.dialogueQueue = buildSimplifiedIntroQueue();

  // 画面のフェード遷移と会話画面のセットアップ
  performFadeTransition(() => {
    setupDialogueScreen();
  });
}
