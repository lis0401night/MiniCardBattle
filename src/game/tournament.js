import { isEnglish } from '../i18n/index.js';
import { ensureTournamentEnLoaded } from '../i18n/eventDialoguesLoader.js';
import { loadDeck } from '../services/deck.js';
import { setupDialogueScreen } from '../services/uiDialogue.js';
import { performFadeTransition } from '../services/uiMainCore.js';
import { GameState } from '../state/gameState.js';
import { CHARACTERS, toTournamentName } from '../utils/constants/characters.js';
import {
  AI_LEVEL,
  DIFFICULTY,
  TOURNAMENT_RANDOM_OPPONENT_EXCLUDED_IDS,
} from '../utils/constants/config.js';
import { TOURNAMENT_DECKS } from '../utils/constants/enemy_decks/event_tournament/index.js';
import {
  TOURNAMENT_INTRO_DIALOGUE,
  getTournamentPostMatchDialogue,
  getTournamentPreMatchDialogue,
  getTournamentVenueDialogue,
  getTournamentWinDialogue,
} from '../utils/constants/eventTournamentDialogues.js';
import { reportStorageFailure } from '../utils/errorReporter.js';
import { playSound, switchScreen } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/** トーナメント中断セーブデータの LocalStorage キー */
const TOURNAMENT_SAVE_KEY = 'mini_card_battle_tournament_save';

/** トーナメント専用デッキスナップショットの LocalStorage キー */
const TOURNAMENT_DECK_OBJ_KEY = 'mini_card_battle_tournament_deck_obj';

/**
 * 削除（removeItem）したにもかかわらずストレージ側に残存してしまったゴースト文字列。
 * iOS PWA 等で万一 removeItem が黙って反映されなかった場合でも、同一セッション内で
 * 再挑戦時に古い再開画面へ戻されるのを確実に防ぐために保持する。
 * 新たに saveTournamentProgress() が書き込み検証まで成功したタイミングでリセットされる。
 * @type {string | null}
 */
let clearedGhostTournamentSaveRaw = null;

/**
 * clearTournamentSave() 時の削除確認用 getItem() がストレージ例外で失敗し、
 * 削除成否を確認できなかったことを示すフラグ。
 * true の間は次回の readTournamentSaveData() で再削除・再確認を行い、
 * 旧セーブデータが誤って復活するのを防ぐ。
 * @type {boolean}
 */
let isTournamentSaveClearPendingVerification = false;

/** トーナメントに参加する実在NPCキャラクター数 */
const TOURNAMENT_REAL_CHARACTER_COUNT = 11;

/** トーナメントに参加するダミー（モブ）キャラクター数 */
const TOURNAMENT_DUMMY_CHARACTER_COUNT = 4;

/** トーナメント会話・遷移処理の多重起動防止フラグ */
let isTournamentActionPending = false;

/**
 * トーナメントモードの初期化処理
 * プレイヤーおよび参加NPC（実在キャラクター11体 + ダミー4体）のトーナメント表（ブラケット）を組み立て、オープニング画面へ遷移します。
 * 英語モード時はトーナメント会話・実況チャンクを遅延ロードしてから導入会話を構築します。
 *
 * @returns {Promise<void>}
 */
export async function initTournamentMode() {
  if (isTournamentActionPending) return;
  isTournamentActionPending = true;
  try {
    if (isEnglish()) {
      await ensureTournamentEnLoaded();
    }
    GameState.gameMode = 'tournament';

    // プレイヤー情報
    const playerChar = {
      id: 'player',
      isPlayer: true,
      charId: GameState.pendingCharId,
      skin: `${GameState.pendingCharId}_school`,
      name: toTournamentName(
        GameState.playerConfig.name || CHARACTERS[GameState.pendingCharId]?.name
      ),
    };

    // プレイヤー以外のキャラクターを選ぶ（ボスやトーナメント禁止キャラクターは除外）
    const allCharIds = Object.keys(CHARACTERS).filter(
      (id) =>
        !CHARACTERS[id].isDummy &&
        id !== GameState.pendingCharId &&
        !TOURNAMENT_RANDOM_OPPONENT_EXCLUDED_IDS.includes(id)
    );

    // シャッフル
    allCharIds.sort(() => Math.random() - 0.5);
    const selectedCharIds = allCharIds.slice(
      0,
      TOURNAMENT_REAL_CHARACTER_COUNT
    );

    const realChars = selectedCharIds.map((charId) => {
      const patterns = TOURNAMENT_DECKS[charId];
      // deckPatternIndex は TOURNAMENT_DECKS[charId] の0始まりの配列位置を示す。
      // 候補がないキャラクターは 0 を保存する。
      const deckPatternIndex =
        patterns && patterns.length > 0
          ? Math.floor(Math.random() * patterns.length)
          : 0;
      return {
        id: `npc_${charId}`,
        isPlayer: false,
        charId: charId,
        skin: `${charId}_school`,
        name: toTournamentName(CHARACTERS[charId].name),
        isDummy: false,
        deckPatternIndex,
      };
    });

    // ダミーを作成
    const dummies = Array.from({
      length: TOURNAMENT_DUMMY_CHARACTER_COUNT,
    }).map((_, i) => ({
      id: `dummy_${i}`,
      isPlayer: false,
      charId: 'android', // ダミーのステータスベース
      name: `参加者${i + 1}`, // ダミー感のある名前
      isDummy: true,
      deckPatternIndex: 0,
    }));

    // 対戦カード（1回戦の8試合）を組み立てる
    // 条件:
    // - プレイヤーは絶対にダミーと当たらない (Player vs Real)
    // - ダミー同士は当たらない (Real vs Dummy x 4)
    // - プレイヤー対実在キャラクター
    // - ダミー同士は対戦しない（実在キャラクター対ダミーを4試合）
    // - 残りの6人の実在キャラクターが対戦する（実在キャラクター対実在キャラクターを3試合）
    //
    // 実在キャラクターは全部で11人。
    // 第1試合: プレイヤー対実在キャラクター（1人消費、残り10人）
    // 第2〜5試合: 実在キャラクター（4人消費）対ダミーキャラクター（4人消費）
    // 第6〜8試合: 実在キャラクター（6人消費）対実在キャラクター
    // これにより、ダミーは全員1回戦で実在キャラクターに負けるため、2回戦以降には絶対進まない。

    // 実在キャラクターをシャッフル
    realChars.sort(() => Math.random() - 0.5);

    const bracket = []; // 1回戦の参加者16人（2人ずつペア）

    // 第1試合（プレイヤー対 realChars[0]）
    bracket.push(playerChar);
    bracket.push(realChars[0]);

    // 第2〜5試合（realChars[1〜4] 対 dummies[0〜3]）
    for (let i = 0; i < TOURNAMENT_DUMMY_CHARACTER_COUNT; i++) {
      const pair = [realChars[1 + i], dummies[i]];
      // 左右をランダムにする
      if (Math.random() > 0.5) pair.reverse();
      bracket.push(...pair);
    }

    // 第6〜8試合（残りの実在キャラクター同士の対戦）
    const remainingRealChars = realChars.slice(
      1 + TOURNAMENT_DUMMY_CHARACTER_COUNT
    );
    for (let i = 0; i < remainingRealChars.length; i += 2) {
      bracket.push(remainingRealChars[i], remainingRealChars[i + 1]);
    }

    // 試合の順番(8試合)を、プレイヤーの試合以外ランダムにシャッフルするのも良いが、
    // UIの描画上、プレイヤーがどこにいるか見つけやすいように、そのままにするかペア単位でシャッフルする。
    const pairs = [];
    for (let i = 0; i < 16; i += 2) {
      pairs.push([bracket[i], bracket[i + 1]]);
    }

    // プレイヤーのペア（pairs[0]）以外の7ペアをシャッフル
    const otherPairs = pairs.slice(1);
    otherPairs.sort(() => Math.random() - 0.5);

    // プレイヤーの位置もランダムにしたい場合は pairs 全体をシャッフル
    pairs.splice(1, 7, ...otherPairs);
    pairs.sort(() => Math.random() - 0.5);

    // 最終的な1回戦の並び
    const finalBracket = pairs.flat();

    GameState.tournament = {
      round: 1,
      participants: finalBracket, // 16要素
      winners: [], // 勝者のリストを保持していく
      bracketTree: [finalBracket], // [ [16人(1回戦)], [8人(2回戦)], [4人(3回戦)], [2人(決勝)], [1人(優勝)] ]
      playerLost: false,
      deckEditDone: true, // デッキ編成完了フラグ（再開時にデッキ編成画面をスキップするため）
    };

    // トーナメントモードでは全キャラクターが学園スキンを使用する
    // getDialogueが学園スキンの台詞を正しく参照できるようにGameState側にも反映する
    if (!GameState.playerSkins) GameState.playerSkins = {};
    // トーナメント開始前の本来のスキン設定を、対象キャラIDとセットで一時退避する
    if (GameState.pendingCharId) {
      GameState._prevPlayerSkinBeforeTournament = {
        charId: GameState.pendingCharId,
        skin: GameState.playerSkins[GameState.pendingCharId],
      };
      GameState.playerSkins[GameState.pendingCharId] = 'school';
    }
    // startGameMode で enemySkins は既にリセット済み

    // 会話シーンのセットアップ
    // プレイヤー名をトーナメント形式（学園世界観）に変換する
    GameState.playerConfig = { ...GameState.playerConfig };
    const playerTournamentName = toTournamentName(
      CHARACTERS[GameState.pendingCharId]?.name
    );
    GameState.playerConfig.name = playerTournamentName;
    GameState.playerConfig.displayName = playerTournamentName;
    GameState.playerConfig.characterName = playerTournamentName;
    GameState.playerConfig.subtitle = '';
    GameState.appState = 'pre_dialogue';
    GameState.enemyConfig = GameState.playerConfig;
    GameState.dialogueQueue = TOURNAMENT_INTRO_DIALOGUE(GameState.playerConfig);

    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isTournamentActionPending = false;
  }
}

// ラウンドのシミュレーション（NPC戦の勝敗決定）
export function simulateTournamentRound() {
  const currentParticipants =
    GameState.tournament.bracketTree[GameState.tournament.round - 1];
  const nextParticipants = [];

  for (let i = 0; i < currentParticipants.length; i += 2) {
    const p1 = currentParticipants[i];
    const p2 = currentParticipants[i + 1];

    if (p1.isPlayer || p2.isPlayer) {
      // プレイヤーの試合は実際のバトルの結果で既に勝者が決まっているので、
      // ここでは何もしないか、またはbattle.js側で勝者を `nextParticipants` に追加する処理を行うが、
      // 便宜上、この関数ではNPCの勝敗のみを決め、プレイヤーの勝敗は事前に処理されているものとする。
      // 実際には、この関数は「プレイヤーが勝った直後」に呼ばれるため、プレイヤーを進める。
      const winner = p1.isPlayer ? p1 : p2; // プレイヤーがここまで来てる＝勝った前提
      nextParticipants.push(winner);
      continue;
    }

    // NPC同士の試合
    let winner;
    if (p1.isDummy && !p2.isDummy) {
      winner = p2;
    } else if (!p1.isDummy && p2.isDummy) {
      winner = p1;
    } else {
      // 両方ダミー、または両方Realの場合はランダム
      winner = Math.random() > 0.5 ? p1 : p2;
    }
    nextParticipants.push(winner);
  }

  GameState.tournament.bracketTree.push(nextParticipants);
  GameState.tournament.round++;
}

/**
 * 現在のラウンドにおけるプレイヤーの対戦相手を解決し、試合前会話へ遷移する。
 * 英語モード時はトーナメント会話・実況チャンクを遅延ロードしてから司会者実況を構築する。
 *
 * @returns {Promise<void>}
 */
export async function startTournamentMatch() {
  if (isTournamentActionPending) return;
  isTournamentActionPending = true;
  try {
    playSound(SOUNDS.seClick);
    if (isEnglish()) {
      await ensureTournamentEnLoaded();
    }
    const currentParticipants =
      GameState.tournament.bracketTree[GameState.tournament.round - 1];

    // プレイヤーの次の対戦相手を探す
    let opponent = null;
    for (let i = 0; i < currentParticipants.length; i += 2) {
      const p1 = currentParticipants[i];
      const p2 = currentParticipants[i + 1];
      if (p1.isPlayer) {
        opponent = p2;
        break;
      } else if (p2.isPlayer) {
        opponent = p1;
        break;
      }
    }

    if (!opponent) {
      console.error('Opponent not found!');
      return;
    }

    // 敵のステータスをセットアップ
    GameState.enemyConfig = { ...CHARACTERS[opponent.charId] };
    GameState.enemyConfig.name = opponent.name;
    GameState.enemyConfig.displayName = opponent.name;
    GameState.enemyConfig.characterName = opponent.name;
    GameState.enemyConfig.subtitle = '';
    if (opponent.isDummy) {
      GameState.enemyConfig.isDummy = true;
    }

    // プレイヤー名もトーナメント形式に変換する（戦闘画面で表示される名前）
    GameState.playerConfig = { ...GameState.playerConfig };
    const playerTournamentName = toTournamentName(
      CHARACTERS[GameState.playerConfig.id]?.name
    );
    GameState.playerConfig.name = playerTournamentName;
    GameState.playerConfig.displayName = playerTournamentName;
    GameState.playerConfig.characterName = playerTournamentName;
    GameState.playerConfig.subtitle = '';

    // 敵の学園スキンを設定（getDialogueが学園スキンの台詞を参照するために必要）
    if (!GameState.enemySkins) GameState.enemySkins = {}; // 再開時のフォールバック
    GameState.enemySkins[opponent.charId] = 'school';

    GameState.selectedStageId = 'tournament'; // トーナメント用の背景（全国大会）
    GameState.aiLevel = AI_LEVEL.NORMAL; // 通常シミュレーションAI思考
    GameState.difficulty = DIFFICULTY.NORMAL;

    // バトル前の会話をセットアップ
    performFadeTransition(() => {
      GameState.battleCount = 1;
      GameState.appState = 'pre_battle_dialogue';
      GameState.dialogueQueue = getTournamentPreMatchDialogue(
        GameState.tournament.round,
        GameState.enemyConfig,
        GameState.playerConfig
      );
      setupDialogueScreen();
    });
  } finally {
    isTournamentActionPending = false;
  }
}

// トーナメント中断・再開機能

/**
 * 指定されたキーの値を LocalStorage から安全に取得し、読取成否と取得値を分けて返す。
 * 「キー未存在（ok: true, value: null）」と「読取例外（ok: false）」を厳密に区別するために使用する。
 *
 * @param {string} key - 読み取る LocalStorage キー
 * @returns {{ ok: boolean, value: string | null, error: unknown }} 読取成否・取得文字列・発生例外
 */
function readStorageItemWithStatus(key) {
  try {
    return { ok: true, value: localStorage.getItem(key), error: null };
  } catch (error) {
    console.error(`Failed to read ${key} from localStorage:`, error);
    return { ok: false, value: null, error };
  }
}

/**
 * 指定されたキーの値を LocalStorage から安全に取得する。
 *
 * @param {string} key - 読み取る LocalStorage キー
 * @returns {string | null} 取得した文字列、存在しないか例外発生時は null
 */
function safeReadStorageItem(key) {
  return readStorageItemWithStatus(key).value;
}

/**
 * 指定されたキーを LocalStorage から安全に削除し、実際に消去されたかを検証する。
 * 初回の removeItem 後に値が残っていた場合は、空文字上書きと再削除を試行する。
 * 確認用の読取自体が例外で失敗した場合は削除成功と誤認せず verificationFailed: true を返し、
 * 診断メタ情報をサーバーログへ報告する。
 *
 * @param {string} key - 削除対象の LocalStorage キー
 * @returns {{ removed: boolean, remainingRaw: string | null, verificationFailed: boolean }} 削除成否・残存生文字列・確認読取失敗フラグ
 */
function removeStorageKeyWithVerification(key) {
  let caughtError = null;
  try {
    localStorage.removeItem(key);
  } catch (error) {
    caughtError = error;
  }

  let readResult = readStorageItemWithStatus(key);
  if (!readResult.ok) {
    reportStorageFailure('remove', key, {
      error: readResult.error || caughtError,
      reason: 'verify_read_failed',
      expected: null,
    });
    return { removed: false, remainingRaw: null, verificationFailed: true };
  }

  if (readResult.value !== null) {
    // removeItem が反映されなかった環境向けのフォールバック（空文字上書き経由で再削除を試行）
    try {
      localStorage.setItem(key, '');
      localStorage.removeItem(key);
    } catch (retryError) {
      if (!caughtError) caughtError = retryError;
    }
    readResult = readStorageItemWithStatus(key);
    if (!readResult.ok) {
      reportStorageFailure('remove', key, {
        error: readResult.error || caughtError,
        reason: 'verify_read_failed',
        expected: null,
      });
      return { removed: false, remainingRaw: null, verificationFailed: true };
    }
  }

  if (readResult.value !== null) {
    reportStorageFailure('remove', key, {
      error: caughtError,
      reason: caughtError ? 'exception' : 'still_exists',
      expected: null,
      actual: `len:${readResult.value.length}`,
    });
    return {
      removed: false,
      remainingRaw: readResult.value,
      verificationFailed: false,
    };
  }

  if (caughtError) {
    reportStorageFailure('remove', key, {
      error: caughtError,
      reason: 'exception_recovered',
      expected: null,
      actual: null,
    });
  }

  return { removed: true, remainingRaw: null, verificationFailed: false };
}

/**
 * 保存済みのトーナメント中断セーブデータを安全に読み取って検証する。
 * 削除未確認状態の場合は再削除・再確認を優先して行い、消去済みゴースト文字列と一致する場合は null を返す。
 * 破損JSONまたは不正形式を検知した場合は自動でクリアする。
 *
 * @returns {Object | null} 有効なトーナメントセーブデータ、未保存または無効時は null
 */
export function readTournamentSaveData() {
  // 直前の削除時に確認読取が失敗していた場合は、ここで改めて削除と反映確認を試行し、旧セーブ復活を防ぐ
  if (isTournamentSaveClearPendingVerification) {
    const retryRemove = removeStorageKeyWithVerification(TOURNAMENT_SAVE_KEY);
    if (retryRemove.removed) {
      clearedGhostTournamentSaveRaw = null;
      isTournamentSaveClearPendingVerification = false;
    } else if (!retryRemove.verificationFailed) {
      clearedGhostTournamentSaveRaw = retryRemove.remainingRaw;
      isTournamentSaveClearPendingVerification = false;
    }
    return null;
  }

  const json = safeReadStorageItem(TOURNAMENT_SAVE_KEY);
  if (!json) return null;

  // 同一セッション内で削除済みのゴーストデータがストレージ上に残存していた場合は無視する
  if (
    clearedGhostTournamentSaveRaw !== null &&
    json === clearedGhostTournamentSaveRaw
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.tournament ||
      typeof parsed.tournament !== 'object'
    ) {
      console.warn(
        '[Tournament] 不正な形式の中断データを検知したためクリアします。'
      );
      clearTournamentSave();
      return null;
    }
    return parsed;
  } catch (e) {
    console.error('Failed to parse tournament save', e);
    clearTournamentSave();
    return null;
  }
}

/**
 * 有効なトーナメント中断セーブデータが存在するかどうかを判定する。
 *
 * @returns {boolean} 再開可能な中断データが存在すれば true
 */
export function hasActiveTournamentSave() {
  return readTournamentSaveData() !== null;
}

/**
 * 現在のトーナメント進行状況を LocalStorage に保存する。
 * 書き込みおよび反映確認に成功した場合にのみ、セッション内の消去済みゴースト記録と削除未確認フラグを解除する。
 *
 * @returns {boolean} 保存および反映確認に成功した場合は true
 */
export function saveTournamentProgress() {
  const pConf = GameState.playerConfig ? { ...GameState.playerConfig } : null;
  if (pConf && GameState.pendingCharId) {
    pConf.charId = GameState.pendingCharId;
    if (
      !pConf.leaderSkill &&
      CHARACTERS[GameState.pendingCharId]?.leaderSkill
    ) {
      pConf.leaderSkill = CHARACTERS[GameState.pendingCharId].leaderSkill;
    }
  }

  const saveData = {
    tournament: GameState.tournament,
    playerConfig: pConf,
    deckEditDone: GameState.tournament?.deckEditDone || false,
    playerHP: GameState.playerHP,
  };
  const serialized = JSON.stringify(saveData);

  try {
    localStorage.setItem(TOURNAMENT_SAVE_KEY, serialized);
    const verified = safeReadStorageItem(TOURNAMENT_SAVE_KEY);
    if (verified !== serialized) {
      localStorage.setItem(TOURNAMENT_SAVE_KEY, serialized);
      const retryVerified = safeReadStorageItem(TOURNAMENT_SAVE_KEY);
      if (retryVerified !== serialized) {
        reportStorageFailure('set', TOURNAMENT_SAVE_KEY, {
          reason: 'verify_mismatch',
          expected: `len:${serialized.length}`,
          actual: retryVerified === null ? null : `len:${retryVerified.length}`,
        });
        return false;
      }
    }
    // 新規保存と反映確認に成功した後にのみ、旧セーブに対するゴースト遮断・削除未確認状態を解除する
    clearedGhostTournamentSaveRaw = null;
    isTournamentSaveClearPendingVerification = false;
    return true;
  } catch (error) {
    console.error('Failed to save tournament progress:', error);
    reportStorageFailure('set', TOURNAMENT_SAVE_KEY, {
      error,
      reason: 'exception',
      expected: `len:${serialized.length}`,
    });
    return false;
  }
}

/**
 * 保存済みのトーナメント中断データから GameState を復元し、再開先の画面へ遷移する。
 *
 * @returns {boolean} 復元および遷移に成功した場合は true
 */
export function loadTournamentProgress() {
  const saveData = readTournamentSaveData();
  if (saveData) {
    try {
      GameState.tournament = saveData.tournament;

      if (saveData.playerConfig) {
        GameState.playerConfig = {
          ...saveData.playerConfig,
          icon: saveData.playerConfig.icon
            ? saveData.playerConfig.icon.replace(
                /\.(png|jpg|jpeg|gif)$/i,
                '.webp'
              )
            : saveData.playerConfig.icon,
          image: saveData.playerConfig.image
            ? saveData.playerConfig.image.replace(
                /\.(png|jpg|jpeg|gif)$/i,
                '.webp'
              )
            : saveData.playerConfig.image,
          imageLose: saveData.playerConfig.imageLose
            ? saveData.playerConfig.imageLose.replace(
                /\.(png|jpg|jpeg|gif)$/i,
                '.webp'
              )
            : saveData.playerConfig.imageLose,
          imageEnding: saveData.playerConfig.imageEnding
            ? saveData.playerConfig.imageEnding.replace(
                /\.(png|jpg|jpeg|gif)$/i,
                '.webp'
              )
            : saveData.playerConfig.imageEnding,
        };
      } else {
        GameState.playerConfig = null;
      }
      if (saveData.playerHP !== undefined) {
        GameState.playerHP = saveData.playerHP;
      }
      GameState.gameMode = 'tournament';
      if (isEnglish()) {
        ensureTournamentEnLoaded();
      }

      // トーナメント用デッキのスナップショットをロード
      loadDeck();

      // 状態に応じて適切な画面へ遷移
      if (!GameState.tournament.deckEditDone) {
        switchScreen('screen-deck-edit');
      } else {
        switchScreen('screen-tournament-bracket');
      }
      return true;
    } catch (e) {
      console.error('Failed to load tournament save', e);
      return false;
    }
  }
  return false;
}

/**
 * トーナメント中断データと専用デッキスナップショットを LocalStorage および GameState から消去する。
 * 削除後に実際に消えたかを検証し、万一ストレージ上に残存した場合はゴースト記録と診断ログ送信を行う。
 *
 * @returns {void}
 */
export function clearTournamentSave() {
  const saveRemoveResult =
    removeStorageKeyWithVerification(TOURNAMENT_SAVE_KEY);
  if (saveRemoveResult.removed) {
    // 削除完了を確認できた場合のみゴースト記録・削除未確認状態を解除
    clearedGhostTournamentSaveRaw = null;
    isTournamentSaveClearPendingVerification = false;
  } else if (saveRemoveResult.verificationFailed) {
    // 確認用の読取自体が例外で失敗した場合は削除成功と誤認せず、
    // 既存のゴースト記録を保持したまま削除未確認フラグを立てて次回読取時に再確認する
    isTournamentSaveClearPendingVerification = true;
  } else {
    clearedGhostTournamentSaveRaw = saveRemoveResult.remainingRaw;
    isTournamentSaveClearPendingVerification = false;
  }

  removeStorageKeyWithVerification(TOURNAMENT_DECK_OBJ_KEY);

  // メモリ上のトーナメント状態もクリア（goBackFromSelect等での誤参照を防止）
  GameState.tournament = null;

  // トーナメント中の学園スキン一時設定をクリーンアップし、通常デッキの本来のスキン状態を復元
  if (GameState._prevPlayerSkinBeforeTournament) {
    const { charId, skin } = GameState._prevPlayerSkinBeforeTournament;
    if (GameState.playerSkins && charId) {
      if (skin !== undefined) {
        GameState.playerSkins[charId] = skin;
      } else {
        delete GameState.playerSkins[charId];
      }
    }
    delete GameState._prevPlayerSkinBeforeTournament;
  }
  loadDeck();
}

/**
 * 大会会場到着時の会話シーンを再生する。
 * 英語モード時はトーナメント英語版チャンクを遅延ロードしてから会話を構築する。
 *
 * @returns {Promise<void>}
 */
export async function playTournamentVenueDialogue() {
  if (isTournamentActionPending) return;
  isTournamentActionPending = true;
  try {
    if (isEnglish()) {
      await ensureTournamentEnLoaded();
    }
    GameState.dialogueQueue = getTournamentVenueDialogue(
      GameState.playerConfig
    );
    GameState.appState = 'venue_dialogue';
    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isTournamentActionPending = false;
  }
}

/**
 * 試合勝利後のラウンド別掛け合い会話シーンを再生する。
 * 英語モード時はトーナメント英語版チャンクを遅延ロードしてから会話を構築する。
 *
 * @returns {Promise<void>}
 */
export async function playTournamentPostMatchDialogue() {
  if (isTournamentActionPending) return;
  isTournamentActionPending = true;
  try {
    if (isEnglish()) {
      await ensureTournamentEnLoaded();
    }
    // simulateTournamentRound() で round が既にインクリメント済みのため、
    // 「今終わったラウンド」の台詞を取得するには round - 1 を使う
    const finishedRound = GameState.tournament.round - 1;
    GameState.dialogueQueue = getTournamentPostMatchDialogue(
      finishedRound,
      GameState.playerConfig
    );
    GameState.appState = 'post_tournament_match';
    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isTournamentActionPending = false;
  }
}

/**
 * トーナメント優勝時のエンディング会話シーンを再生する。
 * 英語モード時はトーナメント英語版チャンクを遅延ロードしてから会話を構築する。
 *
 * @returns {Promise<void>}
 */
export async function playTournamentWinDialogue() {
  if (isTournamentActionPending) return;
  isTournamentActionPending = true;
  try {
    if (isEnglish()) {
      await ensureTournamentEnLoaded();
    }
    GameState.dialogueQueue = getTournamentWinDialogue(GameState.playerConfig);
    GameState.appState = 'tournament_win_dialogue';
    performFadeTransition(() => {
      setupDialogueScreen();
    });
  } finally {
    isTournamentActionPending = false;
  }
}
