/**
 * 言語非依存カードキーワード判定（matchesCardKeyword / normalizeCardKeywordId）
 * および Phase 0-B の日本語依存排除ロジックの回帰テストスクリプト。
 */
import assert from 'node:assert/strict';

globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/' };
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
  constructor() {}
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

const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { CARD_KEYWORD_IDS, normalizeCardKeywordId } =
  await import('../src/utils/constants/keywords.js');
const { matchesCardKeyword, matchesEvolveTarget, getSkillTargetKind } =
  await import('../src/utils/gameUtils.js');
const { formatMaterialBadgeLabel, buildMaterialDescSegments } =
  await import('../src/utils/materialUtils.js');
const { changeLanguage } = await import('../src/i18n/index.js');
const { getKeywordLabel } = await import('../src/i18n/masterAccessors.js');
const { getSkillDesc } = await import('../src/i18n/skillDescResolver.js');
const {
  HANDICAP_MASTER,
  getFortuneBanTargetLabel,
  matchesFortuneSkillBanCondition,
} = await import('../src/utils/constants/fortuneHandicaps.js');
const { shouldPlaceAssassinToken } =
  await import('../src/game/engine/leaderSkills.js');

// 1. キーワード正規化テスト
assert.equal(normalizeCardKeywordId('傭兵'), CARD_KEYWORD_IDS.MERCENARY);
assert.equal(normalizeCardKeywordId('mercenary'), CARD_KEYWORD_IDS.MERCENARY);
assert.equal(normalizeCardKeywordId('Mercenary'), CARD_KEYWORD_IDS.MERCENARY);
assert.equal(normalizeCardKeywordId('精霊'), CARD_KEYWORD_IDS.ELEMENTAL);
assert.equal(normalizeCardKeywordId('elemental'), CARD_KEYWORD_IDS.ELEMENTAL);
assert.equal(normalizeCardKeywordId('Elemental'), CARD_KEYWORD_IDS.ELEMENTAL);
assert.equal(normalizeCardKeywordId('ドラゴン'), CARD_KEYWORD_IDS.DRAGON);
assert.equal(normalizeCardKeywordId('dragon'), CARD_KEYWORD_IDS.DRAGON);
assert.equal(normalizeCardKeywordId('Dragon'), CARD_KEYWORD_IDS.DRAGON);
assert.equal(normalizeCardKeywordId('ゴーレム'), CARD_KEYWORD_IDS.GOLEM);
assert.equal(normalizeCardKeywordId('golem'), CARD_KEYWORD_IDS.GOLEM);
assert.equal(normalizeCardKeywordId('Golem'), CARD_KEYWORD_IDS.GOLEM);

// 2. 傭兵（mercenary）: 日本語・英語・ID のどのクエリでも完全に同じ4枚のみ一致（万相除く）
const expectedMercIds = [
  'mercenary',
  'minotaur',
  'mercenaryleader',
  'mercenarycamp',
].sort();
for (const kw of ['傭兵', 'mercenary', 'Mercenary']) {
  const matched = CARD_MASTER.filter(
    (c) =>
      !c.skills?.some((s) => s.id === 'all_forms') && matchesCardKeyword(c, kw)
  )
    .map((c) => c.id)
    .sort();
  assert.deepEqual(matched, expectedMercIds, `Mercenary mismatch for "${kw}"`);
}

// 3. 精霊（elemental）: 日本語・英語・ID のどのクエリでも完全に同じ6枚のみ一致（万相除く）
const expectedElemIds = [
  'fireatronach',
  'iceatronach',
  'windatronach',
  'lightningatronach',
  'elementalburst',
  'elementalguide',
].sort();
for (const kw of ['精霊', 'elemental', 'Elemental']) {
  const matched = CARD_MASTER.filter(
    (c) =>
      !c.skills?.some((s) => s.id === 'all_forms') && matchesCardKeyword(c, kw)
  )
    .map((c) => c.id)
    .sort();
  assert.deepEqual(matched, expectedElemIds, `Elemental mismatch for "${kw}"`);
}

// 3-B. ドラゴン（dragon）: 日本語・英語・ID のどのクエリでも完全に同じ9枚のみ一致（万相除く）
const expectedDragonIds = [
  'dragonfire',
  'dreadnought',
  'egg',
  'babydragon',
  'seaslug',
  'dragon',
  'enlisteddragon',
  'token_dragon',
  'dragonmother',
].sort();
for (const kw of ['ドラゴン', 'dragon', 'Dragon']) {
  const matched = CARD_MASTER.filter(
    (c) =>
      !c.skills?.some((s) => s.id === 'all_forms') && matchesCardKeyword(c, kw)
  )
    .map((c) => c.id)
    .sort();
  assert.deepEqual(matched, expectedDragonIds, `Dragon mismatch for "${kw}"`);
}

// 3-C. ゴーレム（golem）: 日本語・英語・ID のどのクエリでも完全に同じ3枚のみ一致（万相除く）
const expectedGolemIds = ['golem', 'token_golem', 'powergolem'].sort();
for (const kw of ['ゴーレム', 'golem', 'Golem']) {
  const matched = CARD_MASTER.filter(
    (c) =>
      !c.skills?.some((s) => s.id === 'all_forms') && matchesCardKeyword(c, kw)
  )
    .map((c) => c.id)
    .sort();
  assert.deepEqual(matched, expectedGolemIds, `Golem mismatch for "${kw}"`);
}

// 3-D. パワーゴーレム（powergolem）の素材判定・日本語ラベル/説明セグメント検証
const powerGolem = CARD_MASTER.find((c) => c.id === 'powergolem');
assert.ok(powerGolem, 'powergolem が CARD_MASTER に存在すること');
assert.equal(
  matchesEvolveTarget(powerGolem, [CARD_MASTER.find((c) => c.id === 'golem')]),
  true,
  '大理石のゴーレムがパワーゴーレムの素材に一致すること'
);
assert.equal(
  matchesEvolveTarget(powerGolem, [
    CARD_MASTER.find((c) => c.id === 'token_golem'),
  ]),
  true,
  'ゴーレム（トークン）がパワーゴーレムの素材に一致すること'
);
assert.equal(
  matchesEvolveTarget(powerGolem, [powerGolem]),
  true,
  'パワーゴーレム自身がゴーレム素材に一致すること'
);
assert.equal(
  matchesEvolveTarget(powerGolem, [CARD_MASTER.find((c) => c.id === 'mimic')]),
  true,
  '万相（mimic）がパワーゴーレムのゴーレム素材として代用一致すること'
);
assert.equal(
  matchesEvolveTarget(powerGolem, [CARD_MASTER.find((c) => c.id === 'clone')]),
  false,
  '非ゴーレムカードがパワーゴーレムの素材に一致しないこと'
);
assert.equal(
  formatMaterialBadgeLabel(powerGolem, { lang: 'ja' }),
  'ゴーレム',
  'パワーゴーレムの日本語素材バッジラベルが「ゴーレム」になること'
);
const powerGolemDescJa = buildMaterialDescSegments(powerGolem, { lang: 'ja' });
assert.ok(
  Array.isArray(powerGolemDescJa) &&
    powerGolemDescJa.some(
      (seg) =>
        seg.type === 'link' &&
        seg.targetKeyword === 'golem' &&
        seg.value === '「ゴーレム」カード'
    ),
  'パワーゴーレムの日本語素材説明に「ゴーレム」カードリンクが生成されること'
);
assert.equal(getKeywordLabel('golem'), 'ゴーレム');
assert.equal(getKeywordLabel('ゴーレム'), 'ゴーレム');
await changeLanguage('en');
assert.equal(getKeywordLabel('golem'), 'Golem');
assert.equal(getKeywordLabel('ゴーレム'), 'Golem');
const powerGolemDescEn = getSkillDesc('material', undefined, powerGolem);
assert.ok(
  Array.isArray(powerGolemDescEn) &&
    powerGolemDescEn.some(
      (seg) =>
        seg.type === 'link' &&
        seg.targetKeyword === 'golem' &&
        seg.value === '"Golem" card'
    ),
  'パワーゴーレムの英語素材説明に "Golem" card リンクが生成されること'
);
await changeLanguage('ja');

// 4. カード名が英語表記（あるいは別名）に差し替わっても判定が変わらないことを検証
const renamedFire = {
  id: 'fireatronach',
  baseId: 'fireatronach',
  name: 'Fire Elemental',
};
assert.equal(matchesCardKeyword(renamedFire, '精霊'), true);
assert.equal(matchesCardKeyword(renamedFire, 'elemental'), true);

// 対象外カード（エレメンタル・マスター）は仮に英語名に Elemental が入っても対象外であること
const elemMaster = {
  id: 'elementalmaster',
  baseId: 'elementalmaster',
  name: 'Elemental Master',
};
assert.equal(matchesCardKeyword(elemMaster, '精霊'), false);
assert.equal(matchesCardKeyword(elemMaster, 'elemental'), false);

// 万相（all_forms）所持カードは常に一致すること
const mimic = CARD_MASTER.find((c) => c.id === 'mimic');
assert.equal(matchesCardKeyword(mimic, '傭兵'), true);
assert.equal(matchesCardKeyword(mimic, 'elemental'), true);

// 5. 特級目標のキーワード正規化とラベル生成
assert.equal(
  matchesFortuneSkillBanCondition(
    { id: 'summon', targetKeyword: '傭兵' },
    { id: 'summon', targetKeyword: 'mercenary' }
  ),
  true
);
assert.equal(getFortuneBanTargetLabel(HANDICAP_MASTER.ban_legend), '「伝説」');
assert.equal(
  getFortuneBanTargetLabel(HANDICAP_MASTER.ban_sturdy),
  '「頑丈」「付与(頑丈)」'
);

// 6. getSkillTargetKind 構造判定テスト
assert.equal(getSkillTargetKind({ id: 'assemble', self: true }), 'self');
assert.equal(getSkillTargetKind({ id: 'summon', targetToken: true }), 'token');
assert.equal(
  getSkillTargetKind({ id: 'explore', targetIds: ['golem', 'clone'] }),
  'multi'
);
assert.equal(
  getSkillTargetKind({ id: 'explore', targetKeyword: '傭兵' }),
  'single'
);
assert.equal(getSkillTargetKind({ id: 'explore' }), 'none');

// 7. shouldPlaceAssassinToken の英語名互換テスト
assert.equal(
  shouldPlaceAssassinToken(
    'holy_march',
    { leaderSkill: { action: 'death_target', name: 'Mark of Death' } },
    {}
  ),
  true
);

console.log('ALL KEYWORD & PHASE 0-B TESTS PASSED');
