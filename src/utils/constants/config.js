/**
 * Mini Card Battle - Game Configuration
 */
import { CARD_MASTER } from './cards.js';
import { SKIN_MASTER, buildPlaymatId, buildSkinId } from './skins.js';

export const GAME_VERSION = '0.8.0';
export const GAME_KEY_PREFIX = 'mini_card_battle_';
export const DEFAULT_PLAYER_NAME = 'プレイヤー';
export const DEFAULT_PLAYER_ICON = 'player';

// TODO: appStateの全状態名（title, select_deck, battle, pre_dialogue 等）を
// 一括定数化し、文字列リテラルの直接比較を排除する
/** appState: 練習モードの敵デッキ選択状態 */
export const APP_STATE_SELECT_ENEMY_DECK = 'select_enemy_deck';
export const VERSION_CHECK_TIMEOUT_MS = 3000; // バージョン自動チェック時のAbortタイムアウト時間 (ms)
export const MAX_HP = 20;
export const DECK_SIZE = 20;
/** 特殊デッキの最大編成枚数（0〜10枚まで任意で編成可能） */
export const SPECIAL_DECK_MAX_SIZE = 10;

/** 大ダメージ（重傷リアクション）と判定する最小ダメージ値 */
export const HEAVY_DAMAGE_THRESHOLD = 5;

/** 被ダメージリアクションの重症度種別（台詞定義キー） */
export const DAMAGE_TYPE = {
  SMALL: 'small', // 小〜中ダメージ (1 〜 4)
  BIG: 'big', // 大ダメージ (5 以上)
};

export const MAX_CARD_COPIES = 4; // 同一カードの最大編成枚数
export const MAX_DECK_SLOTS = 50; // デッキ登録の最大上限数
/** ボスキャラクターのIDリスト */
export const BOSS_CHARACTER_IDS = ['void', 'succubus', 'warlock', 'satan'];

export const STORY_BANNED_LEADER_IDS = ['automata', 'valkyria', 'daughter']; // ストーリーモードで使用できないリーダーキャラクターID
export const TOURNAMENT_BANNED_LEADER_IDS = []; // 夢幻の闘技祭で使用できないリーダーキャラクターID

/** ストーリーモードのランダム対戦相手選出から除外されるキャラクターIDリスト */
export const STORY_RANDOM_OPPONENT_EXCLUDED_IDS = [
  ...STORY_BANNED_LEADER_IDS,
  ...BOSS_CHARACTER_IDS,
];

/** トーナメントモードのランダム対戦相手選出から除外されるキャラクターIDリスト */
export const TOURNAMENT_RANDOM_OPPONENT_EXCLUDED_IDS = [
  ...TOURNAMENT_BANNED_LEADER_IDS,
  ...BOSS_CHARACTER_IDS,
];
/**
 * AIの思考ルーチン・知能レベル定義
 * AIの思考アルゴリズムは初級（ランダム・空き枠優先）と通常（シミュレーション思考）の2段階。
 * 1 = easy (初級)
 * 2 = normal, hard (通常・中級および上級・高難易度共通)
 */
export const AI_LEVEL = {
  EASY: 1, // 初級AI（ランダム選択、空き枠優先）
  NORMAL: 2, // 通常AI（中級・上級・高難易度共通の客観的シミュレーション思考）
  HARD: 2, // 上級のAI思考レベルはNORMAL（レベル2）と同一
};

/**
 * ゲーム・対戦難易度定義（デッキ選択、報酬、実績等）
 */
export const DIFFICULTY = {
  EASY: 1, // 初級
  NORMAL: 2, // 中級
  HARD: 3, // 上級・超級・特級
  BEGINNER: 1, // 初級（UI表示用エイリアス）
  INTERMEDIATE: 2, // 中級（UI表示用エイリアス）
  ADVANCED: 3, // 上級（UI表示用エイリアス）
};

export const AI_THINKING_DURATION = 800; // 敵AIが対象を選択する際の思考ウェイト時間 (ms)
export const PLACE_ANIMATION_DURATION = 300; // カード登場・配置演出時のウェイト時間 (ms)
export const PLACEMENT_CONFIRM_DELAY_MS = 300; // カード配置完了時の自動確定遅延時間 (ms)
export const MAX_DISCARD_PREVIEW_COUNT = 999; // 墓地確認モーダルで全カードを表示するための最大値
/** ドロー処理を行える手札枚数の上限（ターン中の一時的な上限） */
export const MAX_HAND_SIZE_DURING_TURN = 4;
/** ターン終了時に保持できる手札枚数の上限 */
export const MAX_HAND_SIZE_END_TURN = 3;
/** 手札枠の最大保持可能枚数（スキル・効果による手札追加時の物理的上限） */
export const MAX_HAND_CAPACITY = 5;
/** ゲーム開始時の初期ドロー枚数 */
export const INITIAL_DRAW_COUNT = 3;
export const RELOAD_CACHE_CLEAR_TIMEOUT_MS = 5000; // キャッシュクリア強制リロード時のタイムアウト時間 (ms)
export const PROFILE_NAME_KEY = 'mini_card_battle_player_name';
export const PROFILE_ICON_KEY = 'mini_card_battle_player_icon';
export const FAVORITE_CARD_KEY = 'mini_card_battle_favorite_card';
export const DECKS_KEY = 'mini_card_battle_decks';
export const DECKS_BACKUP_KEY = 'mini_card_battle_decks_backup';
export const INVENTORY_KEY = 'mini_card_battle_inventory';
export const UNLOCKED_SKINS_KEY = 'mini_card_battle_unlocked_skins';
export const UNLOCKED_ICONS_KEY = 'mini_card_battle_unlocked_icons';
export const OWNED_PLAYMATS_KEY = 'mini_card_battle_owned_playmats';
export const UNLOCKED_PREMIUM_KEY = 'mini_card_battle_unlocked_premium';
export const UNLOCKED_PREMIUM_CARDS_KEY =
  'mini_card_battle_unlocked_premium_cards';
export const SHINE_CARDS_KEY = 'mini_card_battle_shine_cards';
export const UNLOCKED_SHINE_CARDS_KEY = 'mini_card_battle_unlocked_shine_cards';
export const SHINE_TICKETS_KEY = 'mini_card_battle_shine_tickets';
/** シャインチケット1枚あたりの共通ポイント交換コスト */
export const SHINE_TICKET_COST = 10;
export const BGM_VOLUME_KEY = 'mini_card_battle_bgm_volume';
export const SE_VOLUME_KEY = 'mini_card_battle_se_volume';
export const BGM_MUTED_KEY = 'mini_card_battle_bgm_muted';
export const SE_MUTED_KEY = 'mini_card_battle_se_muted';
export const LEGACY_VOLUME_KEY = 'mini_card_battle_volume';
export const DEFAULT_SOUND_VOLUME = 0.5;

export const CHALLENGE_POINTS_KEY = 'mini_card_battle_challenge_points';
export const CHALLENGE_TOTAL_POINTS_KEY =
  'mini_card_battle_challenge_total_points';
export const TOURNAMENT_POINTS_KEY = 'mini_card_battle_tournament_points';
export const TOURNAMENT_TOTAL_POINTS_KEY =
  'mini_card_battle_tournament_total_points';
export const DEFENSE_POINTS_KEY = 'mini_card_battle_defense_points';
export const DEFENSE_TOTAL_POINTS_KEY = 'mini_card_battle_defense_total_points';
export const DEFENSE_WINS_KEY = 'mini_card_battle_defense_wins';
export const DEFENSE_HISTORY_KEY = 'mini_card_battle_defense_history';
export const DEFENSE_TARGETS_KEY = 'mini_card_battle_defense_targets';
/** 試練の宮殿（ダンジョン）の中断セーブデータのLocalStorageキー */
export const DUNGEON_SAVE_KEY = 'mini_card_battle_dungeon_save';

/** prepareBattle の二重呼び出しロック強制解除タイムアウト（ミリ秒） */
export const PREPARE_BATTLE_LOCK_TIMEOUT_MS = 30000;
/** バトルアセット読み込みの強制完了タイムアウト（ミリ秒） */
export const BATTLE_ASSET_LOAD_TIMEOUT_MS = 30000;
/** マッチング画面の強制完了タイムアウト（ミリ秒） */
export const MATCHING_SCREEN_TIMEOUT_MS = 7000;
/** BattleScreen のマウント完了待ちタイムアウト（ミリ秒） */
export const BATTLE_SCREEN_READY_TIMEOUT_MS = 4000;
/** オンライン対戦待機ルームのハートビート送信間隔（ミリ秒） */
export const ROOM_HEARTBEAT_INTERVAL_MS = 10000;
/** マウント完了から先攻決定演出を開始するまでの待機時間（ミリ秒） */
export const TURN_ORDER_START_DELAY_MS = 1000;
/** オンライン対戦の両者準備完了からバトルを開始するまでのディレイ時間（ミリ秒） */
export const ONLINE_BATTLE_START_DELAY_MS = 1000;
export const FORTUNE_POINTS_KEY = 'mini_card_battle_fortune_points';
export const FORTUNE_TOTAL_POINTS_KEY = 'mini_card_battle_fortune_total_points';
export const HIGH_DIFFICULTY_POINTS_KEY =
  'mini_card_battle_high_difficulty_points';
export const HIGH_DIFFICULTY_TOTAL_POINTS_KEY =
  'mini_card_battle_high_difficulty_total_points';
export const HIGH_DIFFICULTY_CLEARED_KEY =
  'mini_card_battle_high_difficulty_cleared';
export const COMMON_POINTS_KEY = 'mini_card_battle_common_points';
export const COMMON_TOTAL_POINTS_KEY = 'mini_card_battle_common_total_points';
export const DEFENSE_CONVERTED_POINTS_KEY =
  'mini_card_battle_defense_converted_points';
export const CHALLENGE_CONVERTED_POINTS_KEY =
  'mini_card_battle_challenge_converted_points';
export const TOURNAMENT_CONVERTED_POINTS_KEY =
  'mini_card_battle_tournament_converted_points';
export const HIGH_DIFFICULTY_CONVERTED_POINTS_KEY =
  'mini_card_battle_high_difficulty_converted_points';

/**
 * 共通ポイントへの変換が許可されたイベントモード設定一覧
 * ※ 運命ポイント（fortune）は除外されます。
 */
export const POINT_CONVERSION_MODES = Object.freeze([
  Object.freeze({
    id: 'high_difficulty',
    label: '高難易度ポイント',
    shortLabel: '高難易度',
    color: '#a855f7',
    pointsKey: HIGH_DIFFICULTY_POINTS_KEY,
    totalPointsKey: HIGH_DIFFICULTY_TOTAL_POINTS_KEY,
    convertedKey: HIGH_DIFFICULTY_CONVERTED_POINTS_KEY,
    serverConvertedKey: 'high_difficulty_converted_points',
    apiEndpoint: 'update_high_difficulty_points.php',
  }),
  Object.freeze({
    id: 'defense',
    label: '防衛ポイント',
    shortLabel: '防衛',
    color: '#3b82f6',
    pointsKey: DEFENSE_POINTS_KEY,
    totalPointsKey: DEFENSE_TOTAL_POINTS_KEY,
    convertedKey: DEFENSE_CONVERTED_POINTS_KEY,
    serverConvertedKey: 'defense_converted_points',
    apiEndpoint: 'update_defense_points.php',
  }),
  Object.freeze({
    id: 'tournament',
    label: '大会ポイント',
    shortLabel: '大会',
    color: '#eab308',
    pointsKey: TOURNAMENT_POINTS_KEY,
    totalPointsKey: TOURNAMENT_TOTAL_POINTS_KEY,
    convertedKey: TOURNAMENT_CONVERTED_POINTS_KEY,
    serverConvertedKey: 'tournament_converted_points',
    apiEndpoint: 'update_tournament_points.php',
  }),
  Object.freeze({
    id: 'challenge',
    label: '試練ポイント',
    shortLabel: '試練',
    color: '#ef4444',
    pointsKey: CHALLENGE_POINTS_KEY,
    totalPointsKey: CHALLENGE_TOTAL_POINTS_KEY,
    convertedKey: CHALLENGE_CONVERTED_POINTS_KEY,
    serverConvertedKey: 'challenge_converted_points',
    apiEndpoint: 'update_challenge_points.php',
  }),
]);

export const PACK_EXCHANGE_COST = 3;
export const DEBUG_COMMON_POINTS_GRANT = 30;

/** 高難易度イベント（超級）の獲得ポイント配点 */
export const HIGH_DIFFICULTY_REWARD_POINTS = Object.freeze({
  /** 初回クリアボーナス */
  FIRST_CLEAR: 10,
  /** 2回目以降の周回クリア */
  REPEAT_CLEAR: 2,
});
export const DUNGEON_MAX_STREAK_KEY = 'mini_card_battle_dungeon_max_streak';
export const LAST_HEARTBEAT_KEY = 'mini_card_battle_last_heartbeat'; // ハートビート最終送信日時記録キー
/** サーバー側セーブスナップショットと端末世代を紐付ける認証トークン保存キー */
export const DEVICE_TOKEN_KEY = 'mini_card_battle_device_token';
/** 引継ぎスナップショット収集から除外する一時・認証系メタキー一覧 */
export const TRANSFER_EXCLUDED_KEYS = Object.freeze([
  DEVICE_TOKEN_KEY,
  LAST_HEARTBEAT_KEY,
  'mini_card_battle_last_write_t',
  DECKS_BACKUP_KEY,
  'mini_card_battle_active_online_session',
]);
export const DECK_EDIT_GRID_DENSITY_KEY =
  'mini_card_battle_deck_edit_grid_density';
export const GALLERY_GRID_DENSITY_KEY = 'mini_card_battle_gallery_grid_density';
export const UNLOCKED_CHARACTERS_KEY = 'mini_card_battle_unlocked_characters';

/** 戦乙女の加護のポップアップ表示色 */
export const VALKYRIA_GUARD_POPUP_COLOR = '#ffd700';

// カード表示密度：3列表示を最大サイズ(0)とし、段階的に列数を増やして縮小する
export const GRID_DENSITY_COLS = [3, 4, 5];
export const GRID_DENSITY_GAPS = [15, 10, 7];

// 交換コストの定義（カテゴリ・レアリティ別）
export const GOLD_PREMIUM_EXCHANGE_COST = 20; // ゴールド・プレミアムカード
export const SILVER_PREMIUM_EXCHANGE_COST = 10; // シルバー・プレミアムカード
export const GOLD_CARD_EXCHANGE_COST = 5; // ゴールド・非プレミアム（通常）カード

export const SKIN_EXCHANGE_COST = 20; // キャラクタースキン一律
export const PLAYMAT_EXCHANGE_COST = 10; // プレイマット一律
export const ICON_EXCHANGE_COST = 5; // アバターアイコン一律

/**
 * 交換所ラインナップ配列およびその各要素オブジェクトを不変にする共通ヘルパー関数
 *
 * 注意: 凍結は配列と各要素の第1階層のみです（浅い凍結）。
 * 要素内にネストしたオブジェクトや配列を追加する場合は、別途凍結処理が必要です。
 *
 * @param {Array<Object>} lineup - 交換所アイテム配列
 * @returns {ReadonlyArray<Readonly<Object>>} 凍結された交換所アイテム配列
 */
export function freezeLineup(lineup) {
  if (!Array.isArray(lineup)) return lineup;
  return Object.freeze(
    lineup.map((item) =>
      item && typeof item === 'object' ? Object.freeze({ ...item }) : item
    )
  );
}

// 防衛戦 交換所ラインナップ
export const DEFENSE_EXCHANGE_LINEUP = freezeLineup([
  { id: 'cyberdragon', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'cyborgninja', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'dragon', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'dragoon', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'champion', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'assassin', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'empress', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'punisher', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'oldgod', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'hound', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'wolf', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'caller', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'collector', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'vampire', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'djinn', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'witch', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'shogun', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'fox', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'pharaoh', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'stormpriest', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'voidwalker', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'samael', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'dread', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'darkgeneral', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'motorcycle', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'gungnir', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'archdaemon', type: 'premium', cost: GOLD_PREMIUM_EXCHANGE_COST },
  { id: 'dreadnought', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'armsuits', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'babydragon', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'berserker', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'horse', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'crusher', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'shark', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'parasite', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'shaman', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'darkelf', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'doom', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'acolyte', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'plaguedoctor', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'servant', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'ring', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'battlemage', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'yukionna', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'muramasa', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'kitepriest', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'snakepriest', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'bountyhunter', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'alraune', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'priestess', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'cavalry', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'employee', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'mjolnir', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'monument', type: 'premium', cost: SILVER_PREMIUM_EXCHANGE_COST },
  { id: 'badwolf', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
  { id: 'redhood', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
]);

/**
 * 既存コードとの後方互換用エイリアス
 */
export const EXCHANGE_LINEUP = DEFENSE_EXCHANGE_LINEUP;

// ---------------------------------------------------------------------------
// 交換所ラインナップ生成ヘルパー
// ---------------------------------------------------------------------------

/**
 * スキンマスタから特定のスキンタイプの交換所アイテムを自動生成する。
 * スキン・プレイマット・アイコンの3種を一括生成する。
 * @param {string} skinType - スキンタイプ ('summer' | 'school')
 * @param {Object} costs - コスト情報 { skin: number, playmat: number, icon: number }
 * @returns {Array<Object>} 交換所アイテム配列
 */
function generateSkinExchangeItems(skinType, costs) {
  const skins = SKIN_MASTER[skinType];
  if (!skins) {
    // スキンタイプ名の誤りを検知できるよう警告を出力する
    console.warn(
      `[config] 未知のスキンタイプです: ${skinType}。交換所商品を生成しません。`
    );
    return [];
  }

  /** @type {Array<Object>} */
  const items = [];

  // 商品種別の定義。並び順はこの配列の順序に従う（スキン→プレイマット→アイコン）。
  // 意図的な設計: アイコンのIDはスキンのIDと重複する仕様です。
  // 所持判定や保存先配列（unlockedSkins / unlockedIcons）が独立しているため競合しません。
  // ※既存ユーザーのセーブデータ破損を防ぐため、IDの変更・接頭辞の付与は行わないこと。
  const ITEM_KINDS = [
    { type: 'skin', buildId: buildSkinId, cost: costs.skin },
    { type: 'playmat', buildId: buildPlaymatId, cost: costs.playmat },
    { type: 'icon', buildId: buildSkinId, cost: costs.icon },
  ];

  for (const { type, buildId, cost } of ITEM_KINDS) {
    for (const [charId, skinData] of Object.entries(skins)) {
      items.push({
        id: buildId(charId, skinType),
        type,
        charId,
        name: skinData.name,
        description: skinData.description || '',
        cost,
      });
    }
  }

  return items;
}

// 試練の宮殿 交換所ラインナップ（水着スキン + カード）
export const CHALLENGE_EXCHANGE_LINEUP = freezeLineup([
  ...generateSkinExchangeItems('summer', {
    skin: SKIN_EXCHANGE_COST,
    playmat: PLAYMAT_EXCHANGE_COST,
    icon: ICON_EXCHANGE_COST,
  }),
  { id: 'queen', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
  { id: 'snowwhite', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
]);

// トーナメント 交換所ラインナップ（学園スキン + カード）
export const TOURNAMENT_EXCHANGE_LINEUP = freezeLineup([
  ...generateSkinExchangeItems('school', {
    skin: SKIN_EXCHANGE_COST,
    playmat: PLAYMAT_EXCHANGE_COST,
    icon: ICON_EXCHANGE_COST,
  }),
  { id: 'threebears', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
  { id: 'goldilocks', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
]);

/**
 * アセットURLにバージョンクエリパラメータを付与してキャッシュを強制破棄します。
 * さらに現在のアクセス階層（tool/ サブフォルダ等）に応じて相対パス（../assets/...）への全自動補正を行います。
 * @param {string} url - アセットURL
 * @returns {string} クエリパラメータが付与されたURL
 */
export function appendVersionQuery(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('assets/')) {
    return url;
  }
  let targetUrl = url;
  // tool/ ディレクトリ等のサブフォルダからアクセスされた場合の階層自動補正
  if (
    typeof window !== 'undefined' &&
    window.location &&
    window.location.pathname.includes('/tool/') &&
    !targetUrl.startsWith('http://') &&
    !targetUrl.startsWith('https://') &&
    !targetUrl.startsWith('data:') &&
    !targetUrl.startsWith('../')
  ) {
    if (targetUrl.startsWith('/assets/')) {
      targetUrl = '..' + targetUrl;
    } else if (targetUrl.startsWith('assets/')) {
      targetUrl = '../' + targetUrl;
    }
  }
  if (/[?&]v=/.test(targetUrl)) return targetUrl;
  const separator = targetUrl.includes('?') ? '&' : '?';
  return `${targetUrl}${separator}v=${GAME_VERSION}`;
}

// 防衛戦の選出ターゲット定数
export const DEFENSE_TARGET_COUNT = 5;
export const HIGH_TIER_PICK_COUNT = 1;
export const MID_TIER_PICK_COUNT = 2;
export const LOW_TIER_PICK_COUNT = 2;
/** 防衛成功1回あたりに防衛側へ付与される防衛ポイント */
export const DEFENSE_SUCCESS_POINTS = 3;

/**
 * バージョン付きの背景スタイルオブジェクトを生成します。
 *
 * @param {string} backgroundImage - 背景画像名（例: 'background_select.webp'）または url(...) 指定
 * @param {number} [op1=0.7] - グラデーション開始時の不透明度
 * @param {number} [op2=0.9] - グラデーション終了時の不透明度
 * @returns {object} CSSスタイルオブジェクト
 */
export function getVersionedBackgroundStyle(
  backgroundImage,
  op1 = 0.7,
  op2 = 0.9
) {
  if (!backgroundImage) return {};
  const isUrl = backgroundImage.includes('url');
  if (isUrl) {
    return {
      backgroundImage: backgroundImage.replace(
        /url\(['"]?([^'")\s]+)['"]?\)/g,
        (match, urlPath) => `url('${appendVersionQuery(urlPath)}')`
      ),
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }

  const finalPath = backgroundImage.includes('assets/')
    ? backgroundImage
    : `assets/backgrounds/${backgroundImage}`;

  return {
    backgroundImage: `linear-gradient(rgba(15, 23, 42, ${op1}), rgba(15, 23, 42, ${op2})), url('${appendVersionQuery(finalPath)}')`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

/**
 * 共通の背景スタイルオブジェクトを生成します。
 * @param {string} imagePath - 背景画像のアセットパス
 * @returns {object} CSSスタイルオブジェクト
 */
export function getScreenBackgroundStyle(imagePath) {
  return getVersionedBackgroundStyle(imagePath, 0.7, 0.9);
}

export const DEFAULT_DUNGEON_AI_LEVEL = AI_LEVEL.NORMAL;
export const DEFAULT_DUNGEON_DIFFICULTY = DIFFICULTY.HARD;

// 運命の邂逅 交換所ラインナップ
export const FORTUNE_EXCHANGE_LINEUP = freezeLineup([
  // マキナのカード
  { id: 'agent', type: 'card', cost: 5 },
  { id: 'motorcycle', type: 'card', cost: 5 },
  { id: 'employee', type: 'card', cost: 3 },
  { id: 'detective', type: 'card', cost: 3 },
  { id: 'scrapper', type: 'card', cost: 1 },
  { id: 'liberator', type: 'card', cost: 1 },
  // アンジェのカード
  { id: 'gungnir', type: 'card', cost: 5 },
  { id: 'valkyria', type: 'card', cost: 5 },
  { id: 'mjolnir', type: 'card', cost: 3 },
  { id: 'berserkir', type: 'card', cost: 3 },
  { id: 'fenrir', type: 'card', cost: 1 },
  { id: 'dwarf', type: 'card', cost: 1 },
  // ベルカのカード
  { id: 'archdaemon', type: 'card', cost: 5 },
  { id: 'eater', type: 'card', cost: 5 },
  { id: 'colossus', type: 'card', cost: 3 },
  { id: 'monument', type: 'card', cost: 3 },
  { id: 'adventchampion', type: 'card', cost: 1 },
  { id: 'follower', type: 'card', cost: 1 },
]);

/**
 * 高難易度イベント交換所の装飾品（プレイマット・アイコン）対象カードID一覧
 */
export const HIGH_DIFFICULTY_COSMETIC_CARD_IDS = Object.freeze([
  'scientist',
  'hellkite',
  'duelist',
  'cthulhu',
  'elfking',
  'goddess',
  'doll',
  'gorgon',
  'seimei',
  'cleopatra',
]);

/**
 * 高難易度イベントの装飾品（プレイマット・アイコン）交換所アイテムを生成する
 * @returns {Array<Object>} 交換所装飾品アイテム配列
 */
function generateHighDifficultyCosmeticExchangeItems() {
  const cardMap = new Map(CARD_MASTER.map((c) => [c.id, c]));
  const items = [];

  // 1. プレイマット（PLAYMAT_EXCHANGE_COST）
  for (const cardId of HIGH_DIFFICULTY_COSMETIC_CARD_IDS) {
    const card = cardMap.get(cardId);
    items.push({
      id: `pm_card_${cardId}`,
      type: 'playmat',
      name: card?.name || cardId,
      description: card?.flavor || '',
      cost: PLAYMAT_EXCHANGE_COST,
    });
  }

  // 2. アイコン（ICON_EXCHANGE_COST）
  for (const cardId of HIGH_DIFFICULTY_COSMETIC_CARD_IDS) {
    const card = cardMap.get(cardId);
    items.push({
      id: `card_${cardId}`,
      type: 'icon',
      name: card?.name || cardId,
      description: card?.flavor || '',
      cost: ICON_EXCHANGE_COST,
    });
  }

  return items;
}

/**
 * 高難易度イベント 交換所ラインナップ
 * 各カードに対応した限定プレイマット（10点）、限定アイコン（5点）および限定カード（5点）
 * @type {ReadonlyArray<Readonly<{id: string, type: 'playmat'|'icon'|'card'|'skin', name?: string, cost: number}>>}
 */
export const HIGH_DIFFICULTY_EXCHANGE_LINEUP = freezeLineup([
  ...generateHighDifficultyCosmeticExchangeItems(),
  // カード
  { id: 'gaston', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
  { id: 'rosenberg', type: 'card', cost: GOLD_CARD_EXCHANGE_COST },
]);

/**
 * モードキー別の交換所ラインナップ一覧マップ
 * @type {Record<string, ReadonlyArray<Readonly<Object>>>}
 */
export const EXCHANGE_LINEUPS_BY_MODE = Object.freeze({
  fortune: FORTUNE_EXCHANGE_LINEUP,
  challenge: CHALLENGE_EXCHANGE_LINEUP,
  tournament: TOURNAMENT_EXCHANGE_LINEUP,
  high_difficulty: HIGH_DIFFICULTY_EXCHANGE_LINEUP,
  defense: DEFENSE_EXCHANGE_LINEUP,
});
