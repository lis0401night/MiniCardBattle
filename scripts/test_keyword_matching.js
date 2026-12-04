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
const { matchesCardKeyword, getSkillTargetKind } =
  await import('../src/utils/gameUtils.js');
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
