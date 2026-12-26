/**
 * i18n コア基盤（src/i18n/index.js）およびマスタアクセサ（src/i18n/masterAccessors.js）のユニットテスト。
 * 実行コマンド: node scripts/test_i18n_core.js
 */
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/', search: '' };
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'ja-JP', languages: ['ja-JP'] },
  configurable: true,
});
globalThis.document = {
  documentElement: { lang: 'ja' },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  createElement: () => ({
    style: {},
    classList: { add: () => {}, remove: () => {} },
  }),
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.Audio = class {
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
  cloneNode() {
    return this;
  }
  addEventListener() {}
};

const {
  LANGUAGE_STORAGE_KEY,
  changeLanguage,
  getCurrentLanguage,
  isEnglish,
  normalizeLanguageCode,
  resolveInitialLanguage,
  subscribeLanguageChange,
  t,
  tSegments,
} = await import('../src/i18n/index.js');

const {
  formatDeckDisplayName,
  formatPlayerDisplayName,
  getAchievementDesc,
  getAchievementTitle,
  getAvatarIconDesc,
  getAvatarIconName,
  getBattleMissionName,
  getBattlePassDesc,
  getBattlePassName,
  getCardFlavor,
  getCardName,
  getCharacterDesc,
  getCharacterName,
  getKeywordLabel,
  getLeaderSkillName,
  getLocalizedDefaultLeaderDeckName,
  getLocalizedDefaultPlayerName,
  getLocalizedLeaderDisplayNameInfo,
  getLocalizedSpecialDeckName,
  getPackDesc,
  getPackName,
  getPlaymatDesc,
  getPlaymatName,
  getRarityLabel,
  getSkillBadgeName,
  getSkillName,
  getSkinDesc,
  getSkinName,
  getSkinTypeLabel,
  getSkinUnlockCondition,
  getStageName,
  getStatusBadgeName,
  getStatusName,
  isDefaultPlayerName,
  isMeaningfulNewsHtml,
  resolveBattleLeaderDisplayName,
  resolveLocalizedNewsContent,
  resolveLocalizedNewsTitle,
  resolveSerialRewardName,
  resolveSkillPopupLabel,
} = await import('../src/i18n/masterAccessors.js');
const {
  ensureCharacterDialoguesEnLoaded,
  getLocalizedMirrorIntro,
  getLocalizedPreBattleLine,
} = await import('../src/i18n/characterDialoguesLoader.js');
const {
  ensureGlossaryEnLoaded,
  getLoadedGlossaryEn,
  getLocalizedGlossaryData,
} = await import('../src/i18n/glossaryLoader.js');
const {
  STORY_CHAR_IDS,
  ensureStoryBundleEnLoaded,
  ensureStoryCharEnLoaded,
  getLoadedStoryCharEn,
  getLoadedStoryNarrationsEn,
  getLocalizedFallbackStoryDialogue,
  getLocalizedPlayerTalks,
  getLocalizedStoryDialogueEntry,
  getLocalizedStoryEnding,
  getLocalizedStoryIntro,
  getLocalizedStoryNarrations,
  getLocalizedStoryRomanticTalk,
} = await import('../src/i18n/storyLoader.js');
const {
  ALL_FORTUNE_EVENT_KEYS,
  ALL_HIGH_EVENT_KEYS,
  ensureDungeonIntroEnLoaded,
  ensureDungeonMobEnLoaded,
  ensureDungeonTalkEnLoaded,
  ensureEventDialogueEnLoaded,
  ensureTournamentEnLoaded,
  getLoadedDungeonIntroEn,
  getLoadedDungeonMobEn,
  getLoadedDungeonTalkEn,
  getLoadedEventDialogueEn,
  getLoadedTournamentEn,
  overlayEventDialogueNodes,
} = await import('../src/i18n/eventDialoguesLoader.js');
const { buildDungeonIntroDialogue } =
  await import('../src/utils/constants/dungeonIntroDialogues.js');
const { DUNGEON_CHARACTER_DIALOGUE, getDungeonCharacterDialogue } =
  await import('../src/utils/constants/battleDungeonCharacter.js');
const { buildDungeonLeaderTalkDialogue } =
  await import('../src/utils/constants/dungeonTalkDialogues.js');
const {
  TOURNAMENT_INTRO_DIALOGUE,
  getTournamentPostBattleAnnounce,
  getTournamentPostMatchDialogue,
  getTournamentPreMatchDialogue,
  getTournamentVenueDialogue,
  getTournamentWinDialogue,
} = await import('../src/utils/constants/eventTournamentDialogues.js');
const { EVENT_FORTUNE_DIALOGUES } =
  await import('../src/utils/constants/eventFortuneDialogues.js');
const { EVENT_DIALOGUES } =
  await import('../src/utils/constants/eventDialogues.js');
const { GLOSSARY_DATA } = await import('../src/utils/constants/glossary.js');
const {
  PLAYER_TALKS,
  STILL_EFFECT_SATAN_CASTLE,
  STORY_DIALOGUES,
  STORY_ENDINGS,
  STORY_INTROS,
  STORY_NARRATIONS,
  STORY_ROMANTIC_TALKS,
} = await import('../src/utils/constants/storyDialogues.js');
const { getDialogue, matchesCardKeyword, resolvePlayerName } =
  await import('../src/utils/gameUtils.js');
const { GameState, isProfileDefault } =
  await import('../src/state/gameState.js');
const { ACHIEVEMENT_MASTER } =
  await import('../src/utils/constants/achievements.js');
const { AVAILABLE_ICONS, EXTRA_ICONS } =
  await import('../src/utils/constants/avatars.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { CHARACTERS } = await import('../src/utils/constants/characters.js');
const { PACK_MASTER } = await import('../src/utils/constants/packs.js');
const { PLAYMAT_MASTER } = await import('../src/utils/constants/playmats.js');
const { SKIN_MASTER } = await import('../src/utils/constants/skins.js');
const { STAGES } = await import('../src/utils/constants/stages.js');
const { CHALLENGE_MISSIONS } =
  await import('../src/utils/constants/missions.js');
const { HANDICAP_MASTER, getFortuneBanTargetLabel } =
  await import('../src/utils/constants/fortuneHandicaps.js');
const battleEnJson = (
  await import('../src/locales/en/battle.json', { with: { type: 'json' } })
).default;
const tutorialEnJson = (
  await import('../src/locales/en/tutorial.json', { with: { type: 'json' } })
).default;
const exchangeEnJson = (
  await import('../src/locales/en/exchange.json', { with: { type: 'json' } })
).default;
const modesEnJson = (
  await import('../src/locales/en/modes.json', { with: { type: 'json' } })
).default;
const rulesEnJson = (
  await import('../src/locales/en/rules.json', { with: { type: 'json' } })
).default;
const cardFlavorsEnJson = (
  await import('../src/locales/en/cardFlavors.json', { with: { type: 'json' } })
).default;
const serialsJson = (
  await import('../api/serials.json', { with: { type: 'json' } })
).default;

// 1. 言語コード正規化
assert.equal(normalizeLanguageCode('ja-JP'), 'ja');
assert.equal(normalizeLanguageCode('en-US'), 'en');
assert.equal(normalizeLanguageCode('fr-FR'), null);

// 2. 初期言語（デフォルト ja）での表示検証
assert.equal(getCurrentLanguage(), 'ja');
assert.equal(isEnglish(), false);
assert.equal(getCardName('golem'), '大理石のゴーレム');
assert.equal(getCardName('spider'), 'スパイダー');
assert.equal(getSkillName('quick'), '速攻');
assert.equal(getSkillBadgeName('double_strike'), '連撃');
assert.equal(getLeaderSkillName('seal_lanes'), '急急如律令');
assert.equal(getCharacterName('witch'), '時駆けの魔女 クロエ');
assert.equal(getStatusName('stun'), 'スタン');
assert.equal(getKeywordLabel('傭兵'), '傭兵');
assert.equal(getKeywordLabel('elemental'), '精霊');
assert.equal(getKeywordLabel('dragon'), 'ドラゴン');
assert.equal(getKeywordLabel('golem'), 'ゴーレム');
assert.equal(getRarityLabel(1), 'ブロンズ');
assert.equal(t('turnOrder.first'), '先攻');

// 3. 英語へ切替時の表示・永続化・DOM属性・リスナー検証
let notifiedLang = null;
const unsub = subscribeLanguageChange((lang) => {
  notifiedLang = lang;
});

await changeLanguage('en');
assert.equal(getCurrentLanguage(), 'en');
assert.equal(isEnglish(), true);
assert.equal(notifiedLang, 'en');
assert.equal(storage.get(LANGUAGE_STORAGE_KEY), 'en');
assert.equal(globalThis.document.documentElement.lang, 'en');

// 確定済みネーミングの検証
assert.equal(getCardName('golem'), 'Marble Golem');
assert.equal(getCardName('spider'), 'Spider');
assert.equal(getCardName('fireatronach'), 'Fire Elemental');
assert.equal(getCardName('elementalmaster'), 'Master of Elements');
assert.equal(getCardName('elite'), 'Elite Guild Fencer');
assert.equal(getCardName('gammaray'), 'Evil-Eye Ghost');
assert.equal(getSkillName('quick'), 'Haste');
assert.equal(getSkillName('deadly'), 'Deadly');
assert.equal(getSkillName('double_strike'), 'Double Strike');
assert.equal(getSkillBadgeName('double_strike'), '2x Hit');
assert.equal(getSkillBadgeName('guardian'), 'Guard');
assert.equal(getSkillBadgeName('support_void'), 'V.Supp');
assert.equal(getStatusName('invincible'), 'Invincible');
assert.equal(getStatusBadgeName('invincible'), 'Invinc');
assert.equal(getStatusBadgeName('corrosion'), 'Corros');
assert.equal(getStatusBadgeName('cant_attack'), 'No Atk');
assert.equal(getLeaderSkillName('seal_lanes'), 'Kyukyu Nyoritsuryo');
assert.equal(getLeaderSkillName('night_parade'), 'Hyakki Yagyo');
assert.equal(getCharacterName('witch'), 'Chloe, Chronowitch');
assert.equal(getCharacterName('witch', true), 'Chloe');
assert.equal(getCharacterName('dragon'), 'Ignis, Blazing Dragon Princess');
assert.equal(getSkinName('school', 'oni'), 'Oni Prefect');
assert.equal(getSkinTypeLabel('summer'), 'Summer');
assert.equal(getSkinTypeLabel('school'), 'School');
assert.equal(getStatusName('valkyria_guard'), 'Grace');
assert.equal(getKeywordLabel('傭兵'), 'Mercenary');
assert.equal(getKeywordLabel('精霊'), 'Elemental');
assert.equal(getKeywordLabel('ドラゴン'), 'Dragon');
assert.equal(getKeywordLabel('ゴーレム'), 'Golem');
assert.equal(getRarityLabel(1), 'Bronze');
assert.equal(getRarityLabel(4), 'Legend');
assert.equal(t('turnOrder.first'), '1st');
assert.equal(t('turnOrder.second'), '2nd');

// 3-2. ローカライズ済みリーダー表示名（通常・水着・別名義・トーナメント・モブ）と全ステージ名の検証
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.android, 'default').fullName,
  'Aegis, Tactical Maiden'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.android, 'summer').fullName,
  'Aegis, Amphibious Gear'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.knight, 'assassin').fullName,
  'Leda, Guild Assassin'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.cleric, 'empress').fullName,
  'Astrea, Azure Arbiter'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.elf, 'high').fullName,
  'Lina & Wojtek'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo({ id: 'android', name: 'アイギス？' })
    .fullName,
  'Aegis?'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo({ id: 'golem', leaderCardId: 'golem' })
    .fullName,
  'Marble Golem'
);
assert.equal(getStageName('random'), 'Random');
for (const stageId of Object.keys(STAGES)) {
  const enStage = getStageName(stageId);
  assert.ok(enStage.length > 0, `ステージ名が空です: ${stageId}`);
  assert.ok(
    !/[\u3040-\u30ff\u3400-\u9fff]/.test(enStage),
    `ステージ名に日本語が残っています (${stageId}): ${enStage}`
  );
}
assert.equal(t('screens:menu.soloMode'), 'Solo');
assert.equal(t('screens:menu.palaceOfTrials'), 'Palace of Trials');
// プレフィックス付きスキンID・解放条件・デイリーミッションリセット文言の検証
assert.equal(getSkinName('android_high', 'android'), 'Full Armor Unit');
assert.equal(
  getSkinUnlockCondition('試練交換所で入手'),
  'Available in Palace Exchange'
);
assert.equal(
  getSkinUnlockCondition('大会交換所で入手'),
  'Available in Tournament Exchange'
);
assert.equal(
  getSkinUnlockCondition('実績達成で入手'),
  'Unlock via Achievements'
);
assert.equal(
  getSkinUnlockCondition('バトルパス S1 で入手'),
  'Available in Battle Pass S1'
);
const resetSegs = tSegments('screens:dailyMissions.resetNotice', {
  time: { type: 'time', value: '00:00 (JST)' },
});
assert.equal(
  resetSegs.map((s) => s.value).join(''),
  'Resets daily at 00:00 (JST)'
);

// 4. tSegments のカードリンク埋め込み検証
const segs = tSegments(
  'title.nowLoading',
  {
    progress: { type: 'link', value: '50', targetId: 'golem' },
  },
  {}
);
assert.equal(segs.length, 3);
assert.deepEqual(segs[0], { type: 'text', value: 'Now Loading... ' });
assert.deepEqual(segs[1], { type: 'link', value: '50', targetId: 'golem' });
assert.deepEqual(segs[2], { type: 'text', value: '%' });

// 5. URL クエリ・localStorage・ブラウザ言語自動判定の優先順位検証
globalThis.location.search = '?lang=ja';
assert.equal(resolveInitialLanguage(), 'ja');
globalThis.location.search = '?lang=en';
assert.equal(resolveInitialLanguage(), 'en');
globalThis.location.search = '';
assert.equal(resolveInitialLanguage(), 'en'); // localStorage の 'en' を参照

// localStorage 未保存時はブラウザ言語自動判定（日本語 -> ja、海外 -> en、空 -> ja）
const savedLangBackup = localStorage.getItem(LANGUAGE_STORAGE_KEY);
localStorage.removeItem(LANGUAGE_STORAGE_KEY);
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'en-US', languages: ['en-US'] },
  configurable: true,
});
assert.equal(resolveInitialLanguage(), 'en');
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'fr-FR', languages: ['fr-FR'] },
  configurable: true,
});
assert.equal(resolveInitialLanguage(), 'en');
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'ja-JP', languages: ['ja-JP'] },
  configurable: true,
});
assert.equal(resolveInitialLanguage(), 'ja');
Object.defineProperty(globalThis, 'navigator', {
  value: { language: '', languages: [] },
  configurable: true,
});
assert.equal(resolveInitialLanguage(), 'ja');
Object.defineProperty(globalThis, 'navigator', {
  value: { language: 'ja-JP', languages: ['ja-JP'] },
  configurable: true,
});
if (savedLangBackup !== null) {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, savedLangBackup);
}

// 6. Phase 2-B-2 バトル・チュートリアル関連アクセサおよび辞書の網羅検証（現在 lang === 'en'）
const JP_CHAR_RE = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;

/**
 * 値が空白のみでない文字列であり、日本語文字を含まない英語テキストであることを検証する。
 *
 * @param {unknown} value - 検査対象の値
 * @param {string} label - エラー表示用ラベル
 * @returns {void}
 */
function assertNonEmptyEnglish(value, label) {
  assert.equal(
    typeof value,
    'string',
    `${label} should be a string (got ${typeof value})`
  );
  assert.ok(
    value.trim().length > 0,
    `${label} should not be empty or whitespace`
  );
  assert.equal(
    JP_CHAR_RE.test(value),
    false,
    `${label} should not contain Japanese: ${value}`
  );
}

/**
 * ストーリー配列の正本と英語オーバーレイ結果を位置対応で検証する。
 * 正本にテキストが存在するノード位置では英語側も非空の英語文字列であることを要求し、
 * 演出専用ノード（正本に text がない要素）にはテキストを要求しない。
 *
 * @param {Array<string|object>} jaList - 日本語正本ノード配列
 * @param {Array<string|object>} enList - 英語オーバーレイ後ノード配列
 * @param {string} label - エラー表示用ラベル
 * @returns {void}
 */
function assertLocalizedStoryList(jaList, enList, label) {
  assert.equal(
    enList.length,
    jaList.length,
    `${label} length should match master`
  );
  for (let i = 0; i < jaList.length; i++) {
    const jaItem = jaList[i];
    const enItem = enList[i];
    const jaText = typeof jaItem === 'string' ? jaItem : jaItem?.text;
    const enText = typeof enItem === 'string' ? enItem : enItem?.text;
    if (typeof jaText === 'string' && jaText.trim().length > 0) {
      assertNonEmptyEnglish(enText, `${label}[${i}]`);
    }
  }
}

// 6-1. バトルボーナス全 9 件の英語化検証
for (const mission of CHALLENGE_MISSIONS) {
  const enMissionName = getBattleMissionName(mission);
  assertNonEmptyEnglish(enMissionName, `Mission ${mission.id} EN name`);
}
assert.equal(getBattleMissionName('play_golem'), 'Summon "Marble Golem"');

// 6-2. スキル・状態異常ポップアップラベルの英語解決検証
assert.equal(resolveSkillPopupLabel('valkyria_guard', '加護'), 'Grace');
assert.equal(resolveSkillPopupLabel('double_strike', '連撃'), '2x Strike');
assert.equal(resolveSkillPopupLabel('absorb', '吸収'), 'Drain');
assert.equal(
  resolveSkillPopupLabel('awake_legendary', '変身(伝説)'),
  'Transform(L)'
);
assert.equal(resolveSkillPopupLabel('buff_void', '強化(虚)'), 'Void Boost');
assert.equal(resolveSkillPopupLabel(null, '守護'), 'Guardian');
assert.equal(resolveSkillPopupLabel(null, '身替'), 'Scapegoat');
assert.equal(resolveSkillPopupLabel(null, '憑依'), 'Possess');
assert.equal(resolveSkillPopupLabel(null, '迎撃'), 'Intercept');
assert.equal(resolveSkillPopupLabel(null, '契約'), 'Pact');
assert.equal(resolveSkillPopupLabel(null, '簒奪'), 'Extort');

// 6-3. バトルHUDリーダー名解決（通常・別名義・第2引数省略時currentSkin参照・トーナメント・カスタムプレイヤー名保護）
assert.equal(
  resolveBattleLeaderDisplayName({ ...CHARACTERS.android }, 'default'),
  'Aegis, Tactical Maiden'
);
assert.equal(
  resolveBattleLeaderDisplayName({ ...CHARACTERS.knight }, 'assassin'),
  'Leda, Guild Assassin'
);
assert.equal(
  resolveBattleLeaderDisplayName({
    ...CHARACTERS.knight,
    currentSkin: 'assassin',
  }),
  'Leda, Guild Assassin'
);
assert.equal(
  resolveBattleLeaderDisplayName(
    {
      ...CHARACTERS.knight,
      currentSkin: 'assassin',
    },
    'default'
  ),
  'Celestia, Holy Knight'
);
assert.equal(
  resolveBattleLeaderDisplayName({
    id: 'android',
    charId: 'android',
    displayName: 'アイギス？',
    name: 'アイギス？',
  }),
  'Aegis?'
);
assert.equal(
  resolveBattleLeaderDisplayName({
    id: 'android',
    displayName: '参加者3',
    name: '参加者3',
  }),
  'Challenger 3'
);
assert.equal(
  resolveBattleLeaderDisplayName({
    ...CHARACTERS.android,
    displayName: 'OnlinePlayer99',
  }),
  'OnlinePlayer99'
);
// 末尾「？」を含むカスタムプレイヤー名が大会名と誤認されず保持されること
assert.equal(
  resolveBattleLeaderDisplayName({
    ...CHARACTERS.android,
    displayName: 'テスト？',
  }),
  'テスト？'
);
assert.equal(
  getLocalizedLeaderDisplayNameInfo(
    {
      ...CHARACTERS.android,
      displayName: 'テスト？',
    },
    'default'
  ).fullName,
  'Aegis, Tactical Maiden'
);

// 6-4. 特級目標の禁止スキル対象ラベル英語化検証
assert.equal(
  getFortuneBanTargetLabel(HANDICAP_MASTER.ban_legend),
  '"Legendary"'
);
assert.equal(
  getFortuneBanTargetLabel(HANDICAP_MASTER.ban_snipe),
  '"Snipe" / "Void Snipe"'
);

// 6-5. battle / tutorial 英語辞書の全リーフに日本語文字・空文字が混入していないこと
function assertNoJapaneseInObject(obj, nsPrefix) {
  for (const [k, v] of Object.entries(obj)) {
    const fullPath = `${nsPrefix}.${k}`;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      assertNoJapaneseInObject(v, fullPath);
    } else {
      assert.equal(typeof v, 'string', `${fullPath} should be a string`);
      assert.ok(v.length > 0, `${fullPath} should not be empty`);
      assert.equal(
        JP_CHAR_RE.test(v),
        false,
        `${fullPath} should not contain Japanese: ${v}`
      );
    }
  }
}
assertNoJapaneseInObject(battleEnJson, 'battle');
assertNoJapaneseInObject(tutorialEnJson, 'tutorial');

// 6-6. 召喚/配置ボタン表記の厳密区別検証（日本語・英語）
assert.equal(t('battle:hud.confirmSummon'), 'Confirm Summon');
assert.equal(t('battle:hud.confirmPlace'), 'Confirm Place');

// 7. Phase 2-B-3 フレーバー・コスメティック・交換所・オンライン・各種モード回帰検証（現在 lang === 'en'）
// 7-1. 全 362 枚の英語フレーバーテキスト網羅検証
assert.equal(CARD_MASTER.length, 362);
for (const card of CARD_MASTER) {
  const enFlavor = getCardFlavor(card);
  assert.ok(
    typeof enFlavor === 'string' && enFlavor.length > 0,
    `Card ${card.id} EN flavor should not be empty`
  );
  assert.equal(
    JP_CHAR_RE.test(enFlavor),
    false,
    `Card ${card.id} EN flavor should not contain Japanese: ${enFlavor}`
  );
}

// 7-2. 全プレイマット・全アイコン・全パック・バトルパス・スキン逆引きアクセサの検証
for (const pm of PLAYMAT_MASTER) {
  const enName = getPlaymatName(pm);
  assert.ok(enName.length > 0, `Playmat ${pm.id} EN name should not be empty`);
  assert.equal(
    JP_CHAR_RE.test(enName),
    false,
    `Playmat ${pm.id} EN name should not contain Japanese: ${enName}`
  );
  if (pm.id.startsWith('pm_card_')) {
    const enDesc = getPlaymatDesc(pm);
    assert.ok(
      enDesc.length > 0 && !JP_CHAR_RE.test(enDesc),
      `Playmat ${pm.id} EN desc should be localized: ${enDesc}`
    );
  }
}

for (const icon of [...AVAILABLE_ICONS, ...EXTRA_ICONS]) {
  const enName = getAvatarIconName(icon);
  assert.ok(enName.length > 0, `Icon ${icon.id} EN name should not be empty`);
  assert.equal(
    JP_CHAR_RE.test(enName),
    false,
    `Icon ${icon.id} EN name should not contain Japanese: ${enName}`
  );
  if (icon.id.startsWith('card_')) {
    const enDesc = getAvatarIconDesc(icon);
    assert.ok(
      enDesc.length > 0 && !JP_CHAR_RE.test(enDesc),
      `Icon ${icon.id} EN desc should be localized: ${enDesc}`
    );
  }
}

for (const pack of PACK_MASTER) {
  const enName = getPackName(pack);
  const enDesc = getPackDesc(pack);
  assert.ok(
    enName.length > 0 && !JP_CHAR_RE.test(enName),
    `Pack ${pack.id} EN name should be localized: ${enName}`
  );
  assert.ok(
    enDesc.length > 0 && !JP_CHAR_RE.test(enDesc),
    `Pack ${pack.id} EN desc should be localized: ${enDesc}`
  );
}

assert.equal(getBattlePassName('battle_pass_vol1'), 'Battle Pass S1');
assertNonEmptyEnglish(
  getBattlePassDesc('battle_pass_vol1'),
  'BattlePass vol1 EN desc'
);
assert.equal(getSkinName('knight_assassin'), 'Guild Assassin');
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.automata).name,
  'Machina'
);

// 7-3. 運命の邂逅 特級目標全IDの翻訳網羅検証
for (const handicapId of Object.keys(HANDICAP_MASTER)) {
  const enHandicap = t(`modes:fortune.handicaps.${handicapId}`);
  assert.ok(
    enHandicap && enHandicap !== `fortune.handicaps.${handicapId}`,
    `Handicap ${handicapId} EN translation missing`
  );
  assert.equal(
    JP_CHAR_RE.test(enHandicap),
    false,
    `Handicap ${handicapId} EN translation should not contain Japanese: ${enHandicap}`
  );
}

// 7-4. exchange / modes / cardFlavors 英語辞書の全リーフに日本語文字・空文字が混入していないこと
assertNoJapaneseInObject(exchangeEnJson, 'exchange');
assertNoJapaneseInObject(modesEnJson, 'modes');
assertNoJapaneseInObject(cardFlavorsEnJson, 'cardFlavors');

// 7-5. 主要キーの英語解決検証
assert.equal(t('exchange:title'), 'Exchange');
assert.equal(t('exchange:tabs.challenge'), 'Palace of Trials');
assert.equal(t('modes:online.quickMatch.title'), 'Quick Match');
assert.equal(t('modes:defense.title'), 'Defense');
assert.equal(t('modes:dungeon.title'), 'Palace of Trials');
assert.equal(t('modes:tournament.title'), 'Grand Tournament');
assert.equal(t('modes:highDifficulty.title'), 'High Difficulty');
assert.equal(t('modes:fortune.title'), 'Fateful Encounter');
assert.equal(t('modes:battlePass.title'), 'Battle Pass');
assert.equal(t('modes:achievements.title'), 'Achievements');
assert.equal(t('modes:services.uiMain.diffHigh'), 'Extreme');

// 8. Phase 3 ルール画面・お知らせ二言語・シリアルコードID解決・既定名検証（現在 lang === 'en'）
// 8-1. rules 英語辞書の全リーフ検証および tSegments 強調セグメント検証
assertNoJapaneseInObject(rulesEnJson, 'rules');
assert.equal(t('rules:common.title'), 'Rules');
assert.equal(
  t('rules:highDifficulty.item2', { first: 10, repeat: 2 }),
  'Win to earn High Difficulty Points (First Clear: 10 Pt, Repeat Clears: 2 Pt).'
);
const soloAttackSegsEn = tSegments('rules:solo.attackLine', {
  turnStart: { type: 'bold', value: t('rules:solo.attackTurnStart') },
  attack: { type: 'bold', value: t('rules:solo.attackWord') },
});
assert.equal(
  soloAttackSegsEn.map((s) => s.value).join(''),
  'At the start of your turn, all cards on your board attack straight ahead at once.'
);

// 8-2. お知らせ二言語解決ヘルパー（英語優先・未入力/空HTMLフォールバック）
assert.equal(isMeaningfulNewsHtml('<p><br></p>'), false);
assert.equal(isMeaningfulNewsHtml('  <p>&nbsp;</p>  '), false);
assert.equal(isMeaningfulNewsHtml('<p>Update</p>'), true);
assert.equal(isMeaningfulNewsHtml('<img src="a.webp" />'), true);
const sampleBilingualNews = {
  title: '日本語タイトル',
  title_en: 'English Title',
  content: '<p>日本語本文</p>',
  content_en: '<p>English Body</p>',
};
const sampleJaOnlyNews = {
  title: '日本語のみ',
  title_en: '   ',
  content: '<p>日本語本文のみ</p>',
  content_en: '<p><br></p>',
};
assert.equal(resolveLocalizedNewsTitle(sampleBilingualNews), 'English Title');
assert.equal(
  resolveLocalizedNewsContent(sampleBilingualNews),
  '<p>English Body</p>'
);
assert.equal(resolveLocalizedNewsTitle(sampleJaOnlyNews), '日本語のみ');
assert.equal(
  resolveLocalizedNewsContent(sampleJaOnlyNews),
  '<p>日本語本文のみ</p>'
);

// 8-3. シリアルコード報酬クライアント ID 解決（api/serials.json 全件網羅）
for (const [code, entry] of Object.entries(serialsJson)) {
  const enReward = resolveSerialRewardName(
    entry.rewardType,
    entry.rewardValue,
    entry.rewardName
  );
  assert.ok(
    enReward.length > 0,
    `Serial ${code} EN reward should not be empty`
  );
  assert.equal(
    JP_CHAR_RE.test(enReward),
    false,
    `Serial ${code} EN reward should not contain Japanese: ${enReward}`
  );
}
assert.equal(
  resolveSerialRewardName('skin', 'knight_assassin'),
  'Guild Assassin'
);
assert.equal(resolveSerialRewardName('icon', 'android'), 'Aegis');
assert.equal(resolveSerialRewardName('card', 'golem'), 'Marble Golem');

// 8-4. デフォルトプレイヤー名フォールバック（カスタム名保護・既定名多言語化）
assert.equal(getLocalizedDefaultPlayerName(), 'Player');
assert.equal(isDefaultPlayerName(''), true);
assert.equal(isDefaultPlayerName('プレイヤー'), true);
assert.equal(isDefaultPlayerName('Player'), true);
assert.equal(isDefaultPlayerName('Alice'), false);
assert.equal(formatPlayerDisplayName('プレイヤー'), 'Player');
assert.equal(formatPlayerDisplayName('Player'), 'Player');
assert.equal(formatPlayerDisplayName(''), 'Player');
assert.equal(formatPlayerDisplayName('防衛プレイヤー'), 'Defense Player');
assert.equal(formatPlayerDisplayName('Defense Player'), 'Defense Player');
assert.equal(formatPlayerDisplayName('さくら'), 'さくら');
assert.equal(formatPlayerDisplayName('Taro'), 'Taro');
GameState.userProfile = { name: 'Player', icon: 'player', favoriteCard: null };
assert.equal(isProfileDefault(), true);
assert.equal(resolvePlayerName(), 'Player');
assert.equal(resolvePlayerName('CustomHero'), 'CustomHero');

// 8-5. 初期デッキ名・新規デッキ名・専用デッキ名の英語解決＆カスタム名保護検証
assert.equal(getLocalizedDefaultLeaderDeckName('android'), 'Aegis Deck');
assert.equal(getLocalizedDefaultLeaderDeckName('knight'), 'Celestia Deck');
assert.equal(getLocalizedDefaultLeaderDeckName('priest'), 'Nephty Deck');
assert.equal(getLocalizedSpecialDeckName('dungeon'), 'Trials Deck');
assert.equal(getLocalizedSpecialDeckName('defense'), 'Defense Deck');
assert.equal(getLocalizedSpecialDeckName('tournament'), 'Tournament Deck');
assert.equal(
  formatDeckDisplayName({ name: 'アイギスデッキ' }, 0),
  'Aegis Deck'
);
assert.equal(
  formatDeckDisplayName({ name: 'セレスティアデッキ' }, 2),
  'Celestia Deck'
);
assert.equal(
  formatDeckDisplayName({ name: 'ネフティデッキ' }, 9),
  'Nephty Deck'
);
assert.equal(formatDeckDisplayName({ name: 'Aegis Deck' }, 0), 'Aegis Deck');
assert.equal(formatDeckDisplayName({ name: 'デッキ3' }, 2), 'Deck 3');
assert.equal(formatDeckDisplayName({ name: 'Deck 5' }, 4), 'Deck 5');
assert.equal(formatDeckDisplayName({ name: 'デッキ' }, 0), 'Deck');
assert.equal(formatDeckDisplayName({ name: 'Deck' }, 0), 'Deck');
assert.equal(formatDeckDisplayName({ name: '' }, 1), 'Deck 2');
assert.equal(
  formatDeckDisplayName({ name: '試練の宮殿デッキ' }, 0),
  'Trials Deck'
);
assert.equal(formatDeckDisplayName({ name: '防衛デッキ' }, 0), 'Defense Deck');
assert.equal(
  formatDeckDisplayName({ name: 'トーナメントデッキ' }, 0),
  'Tournament Deck'
);
assert.equal(formatDeckDisplayName({ name: 'My Aggro' }, 0), 'My Aggro');
assert.equal(formatDeckDisplayName({ name: '最強デッキ' }, 0), '最強デッキ');

// 9. Phase 4-1 実績97件・キャラ/スキン紹介45件・全17キャラ掛け合い遅延ロード検証（現在 lang === 'en'）
// 9-1. 実績全97件の英語タイトル・説明
assert.equal(ACHIEVEMENT_MASTER.length, 97);
for (const ach of ACHIEVEMENT_MASTER) {
  const enTitle = getAchievementTitle(ach);
  const enDesc = getAchievementDesc(ach);
  assert.ok(
    enTitle.length > 0 && !JP_CHAR_RE.test(enTitle),
    `Achievement ${ach.id} EN title should be localized: ${enTitle}`
  );
  assert.ok(
    enDesc.length > 0 && !JP_CHAR_RE.test(enDesc),
    `Achievement ${ach.id} EN desc should be localized: ${enDesc}`
  );
}

// 9-2. キャラクター紹介17件・スキン紹介28件
for (const [charId, ch] of Object.entries(CHARACTERS)) {
  const enDesc = getCharacterDesc(ch);
  assert.ok(
    enDesc.length > 0 && !JP_CHAR_RE.test(enDesc),
    `Character ${charId} EN desc should be localized: ${enDesc}`
  );
}
let checkedSkinDescCount = 0;
for (const [skinType, byChar] of Object.entries(SKIN_MASTER)) {
  for (const [charId, skinInfo] of Object.entries(byChar)) {
    if (!skinInfo?.description) continue;
    checkedSkinDescCount++;
    const enSkinDesc = getSkinDesc(skinType, charId, skinInfo.description);
    assert.ok(
      enSkinDesc.length > 0 && !JP_CHAR_RE.test(enSkinDesc),
      `Skin ${charId}_${skinType} EN desc should be localized: ${enSkinDesc}`
    );
    const enSkinDescByFullId = getSkinDesc(`${charId}_${skinType}`);
    assert.equal(
      enSkinDescByFullId,
      enSkinDesc,
      `Skin ${charId}_${skinType} full-id lookup should match`
    );
  }
}
assert.equal(checkedSkinDescCount, 28);

// 9-3. バトル掛け合い遅延ロード＆getDialogue / preBattleLine / mirrorIntro 解決
const loadedDialogues = await ensureCharacterDialoguesEnLoaded();
assert.ok(loadedDialogues, 'EN character dialogues bundle should be loaded');
assert.equal(Object.keys(loadedDialogues).length, 17);

const androidVsDragonIntro = getDialogue(
  CHARACTERS.android,
  CHARACTERS.dragon,
  'intro'
);
assert.equal(
  androidVsDragonIntro,
  loadedDialogues.android.dialogue.intro.dragon
);
const elfMirrorIntro = getDialogue(CHARACTERS.elf, CHARACTERS.elf, 'intro');
assert.equal(elfMirrorIntro, loadedDialogues.elf.mirrorIntro);

const knightSummerSkill = getDialogue(
  { ...CHARACTERS.knight, currentSkin: 'summer' },
  CHARACTERS.dragon,
  'skill'
);
assert.equal(
  knightSummerSkill,
  loadedDialogues.knight.skins.summer.dialogue.skill
);
const assassinIntro = getDialogue(
  { ...CHARACTERS.knight, currentSkin: 'assassin' },
  CHARACTERS.satan,
  'intro'
);
assert.equal(
  assassinIntro,
  loadedDialogues.knight.skins.assassin.dialogue.intro.satan
);
const empressIntro = getDialogue(
  { ...CHARACTERS.cleric, currentSkin: 'empress' },
  CHARACTERS.cleric,
  'intro'
);
assert.equal(
  empressIntro,
  loadedDialogues.cleric.skins.empress.dialogue.intro.cleric
);
const empressMirrorViaGetDialogue = getDialogue(
  { ...CHARACTERS.cleric, currentSkin: 'empress' },
  { ...CHARACTERS.cleric, currentSkin: 'empress' },
  'intro'
);
assert.equal(
  empressMirrorViaGetDialogue,
  loadedDialogues.cleric.skins.empress.mirrorIntro
);
const androidVsAssassinIntro = getDialogue(
  CHARACTERS.android,
  { ...CHARACTERS.knight, currentSkin: 'assassin' },
  'intro'
);
assert.equal(
  androidVsAssassinIntro,
  loadedDialogues.android.dialogue.intro.knight_assassin
);
const voidIntro = getDialogue(CHARACTERS.void, CHARACTERS.android, 'intro');
assert.equal(voidIntro, '...');
const androidSmallDmg = getDialogue(
  CHARACTERS.android,
  CHARACTERS.dragon,
  'damage',
  null,
  1
);
assert.ok(
  loadedDialogues.android.dialogue.damage.small.includes(androidSmallDmg),
  `android small damage EN: ${androidSmallDmg}`
);
const androidBigDmg = getDialogue(
  CHARACTERS.android,
  CHARACTERS.dragon,
  'damage',
  null,
  10
);
assert.ok(
  loadedDialogues.android.dialogue.damage.big.includes(androidBigDmg),
  `android big damage EN: ${androidBigDmg}`
);
const assassinPreBattle = getLocalizedPreBattleLine(
  CHARACTERS.knight,
  'assassin',
  true,
  CHARACTERS.knight.skins.assassin.preBattleLine
);
assert.equal(
  assassinPreBattle,
  loadedDialogues.knight.skins.assassin.preBattleLine
);
const empressMirror = getLocalizedMirrorIntro(
  CHARACTERS.cleric,
  'empress',
  true,
  CHARACTERS.cleric.skins.empress.mirrorIntro
);
assert.equal(empressMirror, loadedDialogues.cleric.skins.empress.mirrorIntro);

// 10. Phase 4-2 用語集遅延ロード（3カテゴリ・52用語）検証（現在 lang === 'en'）
assert.equal(getLoadedGlossaryEn(), null, 'EN glossary should be lazy-loaded');
assert.equal(
  getLocalizedGlossaryData(true),
  GLOSSARY_DATA,
  'Before loading, fallback to canonical GLOSSARY_DATA'
);
const loadedGlossary = await ensureGlossaryEnLoaded();
assert.ok(Array.isArray(loadedGlossary), 'EN glossary should load as array');
assert.equal(loadedGlossary.length, GLOSSARY_DATA.length);
assert.equal(getLocalizedGlossaryData(true), loadedGlossary);
assert.equal(getLocalizedGlossaryData(false), GLOSSARY_DATA);
let verifiedGlossaryTermCount = 0;
for (let i = 0; i < GLOSSARY_DATA.length; i++) {
  const jaCat = GLOSSARY_DATA[i];
  const enCat = loadedGlossary[i];
  assert.ok(enCat.category.length > 0 && !JP_CHAR_RE.test(enCat.category));
  assert.equal(enCat.terms.length, jaCat.terms.length);
  for (let j = 0; j < jaCat.terms.length; j++) {
    verifiedGlossaryTermCount++;
    const enTerm = enCat.terms[j];
    assert.ok(
      enTerm.term.length > 0 && !JP_CHAR_RE.test(enTerm.term),
      `Glossary [${i}][${j}] EN term: ${enTerm.term}`
    );
    assert.ok(
      enTerm.description.length > 0 && !JP_CHAR_RE.test(enTerm.description),
      `Glossary [${i}][${j}] EN description should not contain Japanese`
    );
  }
}
assert.equal(verifiedGlossaryTermCount, 52);

// 11. Phase 4-3 メインストーリー（キャラ単位遅延ロード・演出メタデータ保持・フォールバック）検証
// 英語オーバーレイ実行前に日本語正本を独立したスナップショットとして退避（正本非汚染検証用）
const jaStorySnapshots = {
  androidIntro0: String(STORY_INTROS.android[0].text),
  narration1Pre0: String(STORY_NARRATIONS[1].pre[0]),
  androidRomantic0: String(STORY_ROMANTIC_TALKS.android[0].text),
};

assert.equal(
  getLoadedStoryNarrationsEn(),
  null,
  'EN story narrations should be lazy-loaded'
);
assert.equal(
  getLoadedStoryCharEn('android'),
  null,
  'EN story char should be lazy-loaded'
);
await ensureStoryBundleEnLoaded('android');
assert.ok(getLoadedStoryNarrationsEn(), 'EN story narrations should be loaded');
assert.ok(
  getLoadedStoryCharEn('android'),
  'EN story for android should be loaded'
);
assert.equal(
  getLoadedStoryCharEn('dragon'),
  null,
  'Other story characters must remain unloaded until requested'
);

// 11-1. 魔王城スチル演出メタデータ（stillEffect / stillStep / isStillScroll）の非破壊オーバーレイ検証
const castlePostEn = getLocalizedStoryNarrations(6, 'post', true);
assertLocalizedStoryList(
  STORY_NARRATIONS[6].post,
  castlePostEn,
  'STORY_NARRATIONS[6].post EN'
);
assert.equal(castlePostEn[2].stillEffect, STILL_EFFECT_SATAN_CASTLE);
assert.equal(castlePostEn[2].stillStep, 0);
assertNonEmptyEnglish(castlePostEn[2].text, 'castlePostEn[2].text');
assert.equal(castlePostEn[3].isStillScroll, true);
assert.equal(castlePostEn[3].stillEffect, STILL_EFFECT_SATAN_CASTLE);
assert.equal(castlePostEn[4].stillStep, 1);
assertNonEmptyEnglish(castlePostEn[4].text, 'castlePostEn[4].text');

// 11-2. blackScreen / charData: { id: 'shadow' } メタデータ保持検証
const androidIntroEn = getLocalizedStoryIntro('android', true);
assertLocalizedStoryList(
  STORY_INTROS.android,
  androidIntroEn,
  'STORY_INTROS.android EN'
);
assert.equal(androidIntroEn[0].blackScreen, true);
assertNonEmptyEnglish(androidIntroEn[0].text, 'androidIntroEn[0].text');
const androidShadowPostEn = getLocalizedStoryDialogueEntry(
  'android',
  'shadow',
  false,
  'post',
  true
);
assert.ok(
  androidShadowPostEn.some((line) => line.charData?.id === 'shadow'),
  'Shadow charData metadata must be preserved after EN overlay'
);
assertLocalizedStoryList(
  STORY_DIALOGUES.android.shadow.early.post,
  androidShadowPostEn,
  'STORY_DIALOGUES.android.shadow.early.post EN'
);
const androidTalk1Ja = Array.isArray(PLAYER_TALKS.android[1])
  ? PLAYER_TALKS.android[1]
  : [PLAYER_TALKS.android[1]];
const androidTalk1En = getLocalizedPlayerTalks('android', 1, true);
assertLocalizedStoryList(
  androidTalk1Ja,
  androidTalk1En,
  'PLAYER_TALKS.android[1] EN'
);
const androidEndingEn = getLocalizedStoryEnding('android', true);
assertLocalizedStoryList(
  STORY_ENDINGS.android,
  androidEndingEn,
  'STORY_ENDINGS.android EN'
);
const androidRomanticEn = getLocalizedStoryRomanticTalk('android', true);
assertLocalizedStoryList(
  STORY_ROMANTIC_TALKS.android,
  androidRomanticEn,
  'STORY_ROMANTIC_TALKS.android EN'
);

// 11-3. 汎用フォールバック会話（英語・日本語）検証
const fallbackEnPre = getLocalizedFallbackStoryDialogue(
  'android',
  'satan',
  true,
  true,
  true
);
assert.equal(fallbackEnPre.length, 4);
fallbackEnPre.forEach((l, idx) =>
  assertNonEmptyEnglish(l.text, `fallbackEnPre[${idx}]`)
);
const fallbackEnPost = getLocalizedFallbackStoryDialogue(
  'android',
  'satan',
  false,
  true,
  true
);
assert.equal(fallbackEnPost.length, 2);
fallbackEnPost.forEach((l, idx) =>
  assertNonEmptyEnglish(l.text, `fallbackEnPost[${idx}]`)
);

// 11-4. 全10キャラ分の遅延ロード＆非空英語テキスト検証
for (const storyCharId of STORY_CHAR_IDS) {
  const loaded = await ensureStoryCharEnLoaded(storyCharId);
  assert.ok(loaded, `EN story for ${storyCharId} should load`);
  const introEn = getLocalizedStoryIntro(storyCharId, true);
  assertLocalizedStoryList(
    STORY_INTROS[storyCharId],
    introEn,
    `STORY_INTROS.${storyCharId} EN`
  );
  const romanticEn = getLocalizedStoryRomanticTalk(storyCharId, true);
  assertLocalizedStoryList(
    STORY_ROMANTIC_TALKS[storyCharId],
    romanticEn,
    `STORY_ROMANTIC_TALKS.${storyCharId} EN`
  );
}

// 11-5. 日本語指定時は英語オーバーレイ前の正本スナップショットと一致すること（正本非汚染検証）
assert.equal(STORY_INTROS.android[0].text, jaStorySnapshots.androidIntro0);
assert.equal(
  getLocalizedStoryIntro('android', false)[0].text,
  jaStorySnapshots.androidIntro0
);
assert.equal(STORY_NARRATIONS[1].pre[0], jaStorySnapshots.narration1Pre0);
assert.equal(
  getLocalizedStoryNarrations(1, 'pre', false)[0],
  jaStorySnapshots.narration1Pre0
);
assert.equal(
  STORY_ROMANTIC_TALKS.android[0].text,
  jaStorySnapshots.androidRomantic0
);
assert.equal(
  getLocalizedStoryRomanticTalk('android', false)[0].text,
  jaStorySnapshots.androidRomantic0
);

// 12. Phase 4-4 イベント・ダンジョン・トーナメント遅延ロード＆日英クロスプレイ整合性検証（現在 lang === 'en'）
assert.equal(
  getLoadedDungeonIntroEn(),
  null,
  'EN dungeonIntro should be lazy-loaded'
);
assert.equal(
  getLoadedDungeonMobEn(),
  null,
  'EN dungeonMob should be lazy-loaded'
);
assert.equal(
  getLoadedDungeonTalkEn(),
  null,
  'EN dungeonTalk should be lazy-loaded'
);
assert.equal(
  getLoadedTournamentEn(),
  null,
  'EN tournament should be lazy-loaded'
);
assert.equal(
  getLoadedEventDialogueEn('event_satan_high'),
  null,
  'EN event_satan_high should be lazy-loaded'
);

// 12-1. 試練の宮殿（導入・モブ敵・リーダー会話）
await ensureDungeonIntroEnLoaded();
await ensureDungeonMobEnLoaded();
await ensureDungeonTalkEnLoaded();

const dungeonIntroCharEn = buildDungeonIntroDialogue({
  isCharacterLeader: true,
  leaderId: 'android',
  name: CHARACTERS.android.name,
  image: CHARACTERS.android.image,
  originalData: CHARACTERS.android,
});
assert.equal(dungeonIntroCharEn.length, 5);
assert.ok(
  dungeonIntroCharEn.every((n) => n.text && !JP_CHAR_RE.test(n.text)),
  'EN dungeon intro (character leader) must not contain Japanese'
);
assert.equal(dungeonIntroCharEn[2].speakerName, 'Aegis, Tactical Maiden');

const dungeonIntroCardEn = buildDungeonIntroDialogue({
  isCardLeader: true,
  leaderId: 'golem',
  name: '大理石のゴーレム',
  originalData: { leaderCardId: 'golem' },
});
assert.equal(dungeonIntroCardEn.length, 6);
assert.ok(
  dungeonIntroCardEn.every((n) => n.text && !JP_CHAR_RE.test(n.text)),
  'EN dungeon intro (card leader) must not contain Japanese'
);
assert.equal(dungeonIntroCardEn[3].speakerName, 'Marble Golem');

const mobDragonEn = getDungeonCharacterDialogue('dungeon_golem_1', {
  isDungeonEnemy: true,
  leaderCardId: 'golem',
});
assert.ok(
  mobDragonEn.preBattleLine && !JP_CHAR_RE.test(mobDragonEn.preBattleLine),
  'EN dungeon mob preBattleLine must be localized'
);
assert.equal(
  mobDragonEn.dialogue.damage.small.length,
  DUNGEON_CHARACTER_DIALOGUE.stone.dialogue.damage.small.length
);
const mobViaGetDialogueEn = getDialogue(
  {
    id: 'dungeon_golem_1',
    leaderCardId: 'golem',
    isDungeonEnemy: true,
    dialogue: DUNGEON_CHARACTER_DIALOGUE.stone.dialogue,
  },
  CHARACTERS.android,
  'skill',
  'enemy'
);
assert.ok(
  mobViaGetDialogueEn && !JP_CHAR_RE.test(mobViaGetDialogueEn),
  `EN mob skill line via getDialogue must be localized: ${mobViaGetDialogueEn}`
);

const dungeonTalkCharEn = buildDungeonLeaderTalkDialogue(
  { floor: 12, hp: 20, deckSize: 24 },
  CHARACTERS.priest
);
assert.ok(
  dungeonTalkCharEn.length > 0 &&
    dungeonTalkCharEn.every((n) => n.text && !JP_CHAR_RE.test(n.text)),
  'EN dungeon talk (character) must not contain Japanese'
);
assert.equal(dungeonTalkCharEn[0].speakerName, 'Nephty, Royal Tomb Guardian');
const dungeonTalkCardEn = buildDungeonLeaderTalkDialogue(
  { floor: 10, hp: 20, deckSize: 22 },
  { id: 'dungeon_golem_1', leaderCardId: 'golem', name: '大理石のゴーレム' }
);
assert.ok(
  dungeonTalkCardEn.length > 0 &&
    dungeonTalkCardEn.every((n) => n.text && !JP_CHAR_RE.test(n.text)),
  'EN dungeon talk (card leader) must not contain Japanese'
);
assert.equal(dungeonTalkCardEn[0].speakerName, 'Marble Golem');

// 12-2. 夢幻の闘技祭（導入・会場・試合前後実況・優勝）
await ensureTournamentEnLoaded();
const tourIntroEn = TOURNAMENT_INTRO_DIALOGUE(CHARACTERS.android);
const tourVenueEn = getTournamentVenueDialogue(CHARACTERS.android);
const tourPreEn = getTournamentPreMatchDialogue(
  1,
  CHARACTERS.dragon,
  CHARACTERS.android
);
const tourPostAnnounceEn = getTournamentPostBattleAnnounce(
  1,
  true,
  CHARACTERS.android,
  CHARACTERS.dragon
);
const tourPostMatchEn = getTournamentPostMatchDialogue(1, CHARACTERS.android);
const tourWinEn = getTournamentWinDialogue(CHARACTERS.android);
for (const [label, nodes] of [
  ['intro', tourIntroEn],
  ['venue', tourVenueEn],
  ['preMatch', tourPreEn],
  ['postBattleAnnounce', tourPostAnnounceEn],
  ['postMatch', tourPostMatchEn],
  ['win', tourWinEn],
]) {
  assert.ok(nodes.length > 0, `Tournament EN ${label} must not be empty`);
  assert.ok(
    nodes.every(
      (n) =>
        n.text &&
        !JP_CHAR_RE.test(n.text) &&
        !n.text.includes('{{') &&
        (!n.speakerName || !JP_CHAR_RE.test(n.speakerName))
    ),
    `Tournament EN ${label} must have resolved English text & placeholders`
  );
}

// 12-3. 運命の邂逅（3イベント）＆高難易度イベント（11イベント）全14チャンク遅延ロード＆非破壊オーバーレイ
for (const modeKey of ALL_FORTUNE_EVENT_KEYS) {
  const enObj = await ensureEventDialogueEnLoaded(modeKey);
  assert.ok(enObj, `EN fortune chunk ${modeKey} should load`);
  const jaNodes = EVENT_FORTUNE_DIALOGUES[modeKey].android;
  const overlaid = overlayEventDialogueNodes(jaNodes, enObj.android);
  assert.equal(overlaid.length, jaNodes.length);
  assert.equal(overlaid[0].speaker, jaNodes[0].speaker);
  assert.ok(overlaid.every((n) => n.text && !JP_CHAR_RE.test(n.text)));
}
for (const modeKey of ALL_HIGH_EVENT_KEYS) {
  const enObj = await ensureEventDialogueEnLoaded(modeKey);
  assert.ok(enObj, `EN high event chunk ${modeKey} should load`);
  const jaNodes = EVENT_DIALOGUES[modeKey].android;
  const overlaid = overlayEventDialogueNodes(jaNodes, enObj.android);
  assert.equal(overlaid.length, jaNodes.length);
  assert.equal(overlaid[0].speaker, jaNodes[0].speaker);
  assert.ok(overlaid.every((n) => n.text && !JP_CHAR_RE.test(n.text)));
}

// 12-4. 日英クロスプレイ整合性検証（英語モード中のキーワード一致カードIDが正本と完全一致）
// ※ 万相（all_forms: mimic）1枚が全キーワードに一致するため、傭兵4+1=5枚・精霊6+1=7枚
const enMercenaryIds = CARD_MASTER.filter((c) =>
  matchesCardKeyword(c, 'mercenary')
).map((c) => c.id);
const enMercenaryViaJaIds = CARD_MASTER.filter((c) =>
  matchesCardKeyword(c, '傭兵')
).map((c) => c.id);
const enElementalIds = CARD_MASTER.filter((c) =>
  matchesCardKeyword(c, 'elemental')
).map((c) => c.id);
const enElementalViaJaIds = CARD_MASTER.filter((c) =>
  matchesCardKeyword(c, '精霊')
).map((c) => c.id);
assert.equal(enMercenaryIds.length, 5);
assert.ok(enMercenaryIds.includes('mimic'));
assert.deepEqual(enMercenaryIds, enMercenaryViaJaIds);
assert.equal(enElementalIds.length, 7);
assert.ok(enElementalIds.includes('mimic'));
assert.deepEqual(enElementalIds, enElementalViaJaIds);

// 後始末（ja に戻して日本語時の既存表記互換も検証）
unsub();
await changeLanguage('ja');
assert.equal(getCurrentLanguage(), 'ja');
assert.equal(globalThis.document.documentElement.lang, 'ja');
assert.equal(resolveSkillPopupLabel('valkyria_guard', '加護'), '加護');
assert.equal(resolveSkillPopupLabel('double_strike', '連撃'), '連撃');
assert.equal(resolveSkillPopupLabel(null, '身替'), '身替');
assert.equal(t('battle:hud.confirmSummon'), '召喚完了');
assert.equal(t('battle:hud.confirmPlace'), '配置完了');
assert.equal(getFortuneBanTargetLabel(HANDICAP_MASTER.ban_legend), '「伝説」');
assert.equal(getSkinName('knight_assassin'), 'ギルドの暗殺者');
assert.equal(
  getLocalizedLeaderDisplayNameInfo(CHARACTERS.automata).name,
  'マキナ'
);
assert.equal(t('rules:common.title'), 'ルール');
assert.equal(resolveLocalizedNewsTitle(sampleBilingualNews), '日本語タイトル');
assert.equal(
  resolveLocalizedNewsContent(sampleBilingualNews),
  '<p>日本語本文</p>'
);
for (const [code, entry] of Object.entries(serialsJson)) {
  assert.equal(
    resolveSerialRewardName(
      entry.rewardType,
      entry.rewardValue,
      entry.rewardName
    ),
    entry.rewardName,
    `Serial ${code} JA reward should match serials.json rewardName`
  );
}
assert.equal(getLocalizedDefaultPlayerName(), 'プレイヤー');
assert.equal(formatPlayerDisplayName('Player'), 'プレイヤー');
assert.equal(formatPlayerDisplayName('プレイヤー'), 'プレイヤー');
assert.equal(formatPlayerDisplayName('Defense Player'), '防衛プレイヤー');
assert.equal(formatPlayerDisplayName('Taro'), 'Taro');
assert.equal(resolvePlayerName(), 'プレイヤー');
// 初期デッキ名・専用デッキ名の日本語復帰＆カスタム名保護
assert.equal(getLocalizedDefaultLeaderDeckName('android'), 'アイギスデッキ');
assert.equal(getLocalizedDefaultLeaderDeckName('knight'), 'セレスティアデッキ');
assert.equal(
  formatDeckDisplayName({ name: 'Aegis Deck' }, 0),
  'アイギスデッキ'
);
assert.equal(
  formatDeckDisplayName({ name: 'Celestia Deck' }, 2),
  'セレスティアデッキ'
);
assert.equal(
  formatDeckDisplayName({ name: 'Nephty Deck' }, 9),
  'ネフティデッキ'
);
assert.equal(formatDeckDisplayName({ name: 'Deck 4' }, 3), 'デッキ4');
assert.equal(formatDeckDisplayName({ name: 'Deck' }, 0), 'デッキ');
assert.equal(formatDeckDisplayName({ name: '' }, 1), 'デッキ2');
assert.equal(
  formatDeckDisplayName({ name: 'Trials Deck' }, 0),
  '試練の宮殿デッキ'
);
assert.equal(formatDeckDisplayName({ name: 'Defense Deck' }, 0), '防衛デッキ');
assert.equal(
  formatDeckDisplayName({ name: 'Tournament Deck' }, 0),
  'トーナメントデッキ'
);
assert.equal(formatDeckDisplayName({ name: 'My Aggro' }, 0), 'My Aggro');
assert.equal(formatDeckDisplayName({ name: '最強デッキ' }, 0), '最強デッキ');
for (const card of CARD_MASTER) {
  assert.equal(
    getCardFlavor(card),
    card.flavor || '',
    `Card ${card.id} JA flavor must match canonical CARD_MASTER`
  );
}
for (const ach of ACHIEVEMENT_MASTER) {
  assert.equal(getAchievementTitle(ach), ach.title);
  assert.equal(getAchievementDesc(ach), ach.description);
}
for (const ch of Object.values(CHARACTERS)) {
  assert.equal(getCharacterDesc(ch), ch.desc || '');
}
assert.equal(
  getDialogue(CHARACTERS.android, CHARACTERS.dragon, 'intro'),
  CHARACTERS.android.dialogue.intro.dragon
);
assert.equal(
  getLocalizedPreBattleLine(
    CHARACTERS.knight,
    'assassin',
    false,
    CHARACTERS.knight.skins.assassin.preBattleLine
  ),
  CHARACTERS.knight.skins.assassin.preBattleLine
);
// Phase 4-4 日本語復帰・非汚染確認
assert.equal(
  buildDungeonIntroDialogue({
    isCharacterLeader: true,
    leaderId: 'android',
    name: CHARACTERS.android.name,
    image: CHARACTERS.android.image,
    originalData: CHARACTERS.android,
  })[0].text.includes('フランチェスカ'),
  true
);
assert.equal(
  getDungeonCharacterDialogue('dungeon_golem_1', {
    isDungeonEnemy: true,
    leaderCardId: 'golem',
  }).preBattleLine,
  DUNGEON_CHARACTER_DIALOGUE.stone.preBattleLine
);
assert.equal(
  TOURNAMENT_INTRO_DIALOGUE(CHARACTERS.android)[0].text.includes(
    '見慣れない景色'
  ),
  true
);
// 日本語モードでのキーワード一致カードIDが英語モードと完全一致（クロスプレイ同期保証）
assert.deepEqual(
  CARD_MASTER.filter((c) => matchesCardKeyword(c, 'mercenary')).map(
    (c) => c.id
  ),
  enMercenaryIds
);
assert.deepEqual(
  CARD_MASTER.filter((c) => matchesCardKeyword(c, 'elemental')).map(
    (c) => c.id
  ),
  enElementalIds
);

// グローバル言語が ja の状態で useEn=true を明示指定してもキャラクター名が英語で解決されること
assert.equal(getCurrentLanguage(), 'ja');
assert.equal(
  getCharacterName('android', false, 'en'),
  'Aegis, Tactical Maiden'
);
assert.equal(getCharacterName('android', true, 'en'), 'Aegis');
assert.equal(getCharacterName('android', false, 'ja'), '機動戦姫 アイギス');
const fallbackEnWhileJa = getLocalizedFallbackStoryDialogue(
  'android',
  'dragon',
  true,
  false,
  true
);
assert.equal(fallbackEnWhileJa.length, 4);
fallbackEnWhileJa.forEach((l, idx) =>
  assertNonEmptyEnglish(l.text, `fallbackEnWhileJa[${idx}]`)
);
assert.ok(
  fallbackEnWhileJa.some((l) => l.text.includes('Aegis, Tactical Maiden')),
  'EN fallback dialogue under JA global lang must include EN player name'
);
assert.ok(
  fallbackEnWhileJa.some((l) =>
    l.text.includes('Ignis, Blazing Dragon Princess')
  ),
  'EN fallback dialogue under JA global lang must include EN enemy name'
);

// 連続・競合する言語切替要求で古い切替が最新指定を上書きしないこと
const raceNotified = [];
const unsubRace = subscribeLanguageChange((lang) => raceNotified.push(lang));
await Promise.all([changeLanguage('en'), changeLanguage('ja')]);
unsubRace();
assert.equal(getCurrentLanguage(), 'ja');
assert.equal(globalThis.document.documentElement.lang, 'ja');
assert.equal(localStorage.getItem(LANGUAGE_STORAGE_KEY), 'ja');
assert.equal(raceNotified[raceNotified.length - 1], 'ja');

console.log('ALL I18N CORE & ACCESSOR TESTS PASSED');
