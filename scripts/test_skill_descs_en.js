/**
 * 全362カード・全116スキル・全5状態異常・全32リーダースキルの日英説明文・スキルタグ・入手方法の網羅検証テスト。
 *
 * 検証項目:
 * 1. 日本語モード時、getSkillDesc / getStatusDesc / getLeaderSkillDesc が正本マスタと 100% 一致すること
 * 2. 英語モード時、全362カードの全スキル・選択肢・覇道スキル・入手方法・スキルタグで例外・空文字・日本語混入・未展開プレースホルダーが一切ないこと
 * 3. 全116スキルID単体および特殊分岐（summon / assemble / call / union / explore / resurrect / servant / ambush / grant 等）の英語生成が正常であること
 * 4. 「召喚 (Summon)」と「配置 (Place)」の用語区別が主要スキル・リーダースキルで厳密に保たれていること
 * 5. SKILL_CATEGORIES の全カテゴリ・全グループ名が英語化され日本語混入がないこと
 *
 * 実行コマンド: node scripts/test_skill_descs_en.js
 */
import assert from 'node:assert/strict';

// Node.js 実行用の最小ブラウザモック
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};
globalThis.window = globalThis;
globalThis.location = { href: 'http://localhost/', pathname: '/', search: '' };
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

const { changeLanguage } = await import('../src/i18n/index.js');
const {
  getLeaderSkillDesc,
  getSkillCategoryName,
  getSkillDesc,
  getSkillGroupName,
  getStatusDesc,
} = await import('../src/i18n/skillDescResolver.js');
const { CARD_MASTER } = await import('../src/utils/constants/cards.js');
const { LEADER_SKILLS } =
  await import('../src/utils/constants/leaderSkills.js');
const { getObtainMethodsText } =
  await import('../src/utils/constants/obtainMethods.js');
const { SKILLS, SKILL_CATEGORIES } =
  await import('../src/utils/constants/skills.js');
const { STATUSES } = await import('../src/utils/constants/statuses.js');
const {
  getSkillBadgeInfo,
  renderSkillTag,
  resolveCardChoices,
  resolveCardSupremacySkills,
} = await import('../src/utils/gameUtils.js');

const JA_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff]/;
const UNRESOLVED_PH_RE = /\{\{|\}\}/;

/**
 * 文字列またはリンクセグメント配列をプレーンテキストへ変換する。
 *
 * @param {string|Array<object>} desc - 説明文またはセグメント配列
 * @returns {string} 連結済みプレーンテキスト
 */
function flattenDesc(desc) {
  if (Array.isArray(desc)) {
    return desc.map((seg) => seg?.value ?? '').join('');
  }
  return String(desc ?? '');
}

/**
 * 英語出力に日本語文字・未展開プレースホルダーが含まれていないことを検証する。
 *
 * @param {string} text - 検証対象テキスト
 * @param {string} label - 失敗時のコンテキスト名
 * @param {boolean} [allowEmpty=false] - 空文字を許容する場合は true
 */
function assertCleanEnglish(text, label, allowEmpty = false) {
  if (!allowEmpty) {
    assert.ok(text.trim().length > 0, `英語テキストが空です: ${label}`);
  }
  assert.ok(
    !JA_CHAR_RE.test(text),
    `英語出力に日本語文字が混入しています (${label}): ${text}`
  );
  assert.ok(
    !UNRESOLVED_PH_RE.test(text),
    `未展開プレースホルダーが残っています (${label}): ${text}`
  );
}

// ============================================================
// 1. 日本語モード時の正本完全互換検証
// ============================================================
await changeLanguage('ja');

for (const card of CARD_MASTER) {
  for (const sk of card.skills || []) {
    if (!sk || !SKILLS[sk.id]) continue;
    const def = SKILLS[sk.id];
    const expected =
      typeof def.desc === 'function' ? def.desc(sk.value, sk) : def.desc || '';
    const actual = getSkillDesc(sk.id, sk.value, sk);
    assert.deepEqual(
      actual,
      expected,
      `日本語スキル説明が正本と不一致: ${card.id}/${sk.id}`
    );
  }
}

for (const [stId, def] of Object.entries(STATUSES)) {
  for (const val of [undefined, 1, 2]) {
    const expected =
      typeof def.desc === 'function' ? def.desc(val) : def.desc || '';
    const actual = getStatusDesc(stId, val);
    assert.equal(
      actual,
      expected,
      `日本語状態異常説明が不一致: ${stId}(${val})`
    );
  }
}

for (const [lsId, def] of Object.entries(LEADER_SKILLS)) {
  assert.equal(
    getLeaderSkillDesc(def),
    def.desc,
    `日本語リーダースキル説明が不一致: ${lsId}`
  );
}

// ============================================================
// 2. 英語モード時の全カード・全スキル・全選択肢・全タグ・全入手方法の総当たり検証
// ============================================================
await changeLanguage('en');

let checkedCardSkillCount = 0;

for (const card of CARD_MASTER) {
  // カード上のスキルタグ（renderSkillTag）
  const tagHtml = renderSkillTag(card, false);
  const tagText = tagHtml.replace(/<[^>]+>/g, '');
  assertCleanEnglish(tagText, `renderSkillTag(${card.id})`, true);

  // 入手方法テキスト
  const obtainText = getObtainMethodsText(card.obtain, card.isToken);
  assertCleanEnglish(obtainText, `getObtainMethodsText(${card.id})`);

  // 通常スキル
  for (const sk of card.skills || []) {
    if (!sk || !SKILLS[sk.id]) continue;
    const badgeInfo = getSkillBadgeInfo(sk);
    assertCleanEnglish(
      badgeInfo.fullName,
      `badgeInfo(${card.id}/${sk.id})`,
      sk.id === 'none'
    );
    const desc = getSkillDesc(sk.id, sk.value, sk);
    const flat = flattenDesc(desc);
    assertCleanEnglish(
      flat,
      `cardSkill(${card.id}/${sk.id})`,
      sk.id === 'none'
    );
    checkedCardSkillCount++;
  }

  // 選択 / 命令 / 覇道の内包選択肢スキル
  const { choices, choices2 } = resolveCardChoices(card);
  const supremacy = resolveCardSupremacySkills(card);
  for (const cho of [
    ...(Array.isArray(choices) ? choices : []),
    ...(Array.isArray(choices2) ? choices2 : []),
    ...(Array.isArray(supremacy) ? supremacy : []),
  ]) {
    if (!cho || !SKILLS[cho.id]) continue;
    const cBadge = getSkillBadgeInfo(cho);
    assertCleanEnglish(
      cBadge.fullName,
      `choiceBadge(${card.id}/${cho.id})`,
      cho.id === 'none'
    );
    const cDesc = getSkillDesc(cho.id, cho.value, cho);
    assertCleanEnglish(
      flattenDesc(cDesc),
      `choiceDesc(${card.id}/${cho.id})`,
      cho.id === 'none'
    );
    checkedCardSkillCount++;
  }
}

// 全116スキル単体（カードに未採用のスキルや既定パラメータも含め全網羅）
for (const skillId of Object.keys(SKILLS)) {
  const desc = getSkillDesc(skillId, 2, { id: skillId, value: 2 });
  assertCleanEnglish(
    flattenDesc(desc),
    `standaloneSkill(${skillId})`,
    skillId === 'none'
  );
}

// 全5状態異常（単数・複数・未指定）
for (const stId of Object.keys(STATUSES)) {
  for (const val of [undefined, 1, 2]) {
    const desc = getStatusDesc(stId, val);
    assertCleanEnglish(desc, `status(${stId}, ${val})`);
  }
}
// 英語単数・複数形の確認
assert.match(
  getStatusDesc('stun', 1),
  /\b1 turn\b/,
  `stun(1) が単数形ではありません: ${getStatusDesc('stun', 1)}`
);
assert.match(
  getStatusDesc('stun', 2),
  /\b2 turns\b/,
  `stun(2) が複数形ではありません: ${getStatusDesc('stun', 2)}`
);

// 全32リーダースキル
for (const [lsId, def] of Object.entries(LEADER_SKILLS)) {
  const desc = getLeaderSkillDesc(def);
  assertCleanEnglish(desc, `leaderSkill(${lsId})`);
}
// 動的SP補正（運命の邂逅ハンディキャップ）の (SP:X) 追従検証
const modifiedLsDesc = getLeaderSkillDesc({
  ...LEADER_SKILLS.annihilation,
  cost: 6,
});
assert.ok(
  modifiedLsDesc.startsWith('(SP:6)'),
  `動的SP補正が英語説明へ反映されていません: ${modifiedLsDesc}`
);
// 試練の宮殿モブ召喚リーダースキル（dungeon_summon_leader）の英語名・説明検証
const mobLs = {
  name: '大理石のゴーレムの召喚',
  desc: '(SP:4) 自分のレーンに「大理石のゴーレム(P:5)」を1体召喚する。',
  cost: 4,
  action: 'dungeon_summon_leader',
  leaderCardId: 'golem',
  leaderCardPower: 5,
};
const mobLsDesc = getLeaderSkillDesc(mobLs);
assertCleanEnglish(mobLsDesc, 'dungeon_summon_leader');
assert.match(mobLsDesc, /Summon 1 "Marble Golem \(P:5\)"/);

// ============================================================
// 3. 「召喚 (Summon)」と「配置 (Place)」の厳密区別検証
// ============================================================
const SUMMON_SKILL_IDS = [
  'summon',
  'assemble',
  'call',
  'forge',
  'madness',
  'reanimate',
  'invoke',
  'trigger',
];
for (const id of SUMMON_SKILL_IDS) {
  const text = flattenDesc(getSkillDesc(id, 1, { id, value: 1 }));
  assert.match(
    text,
    /summon/i,
    `召喚系スキル "${id}" に Summon が含まれていません: ${text}`
  );
  assert.doesNotMatch(
    text,
    /\bplace(s|d|ing)?\b/i,
    `召喚系スキル "${id}" に Place が混入しています: ${text}`
  );
}

const PLACE_SKILL_IDS = ['resurrect', 'puppet', 'clone', 'servant', 'ambush'];
for (const id of PLACE_SKILL_IDS) {
  const text = flattenDesc(getSkillDesc(id, 1, { id, value: 1 }));
  // 「On Summon:」（召喚時トリガー）を除いた効果本体に対して Place/Summon を検証する
  const effectBody = text.replace(/^On Summon:\s*/i, '');
  assert.match(
    effectBody,
    /\bplace(s|d|ing)?\b/i,
    `配置系スキル "${id}" に Place が含まれていません: ${text}`
  );
  assert.doesNotMatch(
    effectBody,
    /\bsummon(s|ed|ing)?\b/i,
    `配置系スキル "${id}" の効果本体に Summon が混入しています: ${text}`
  );
}

/**
 * リーダースキル英語説明から封印状態の括弧注釈（cannot Summon, Place, or Shift there）を除き、
 * 召喚・配置の動詞を検査するための効果本体テキストを抽出する。
 *
 * @param {string} desc - リーダースキル英語説明文
 * @returns {string} 封印注釈を除外した効果本体テキスト
 */
function extractLeaderSkillEffectBody(desc) {
  return String(desc || '').replace(
    /\(cannot Summon, Place, or Shift there\)/gi,
    ''
  );
}

const SUMMON_LS_IDS = ['daemon_call', 'demonic_call'];
for (const id of SUMMON_LS_IDS) {
  const text = getLeaderSkillDesc(id);
  const effectBody = extractLeaderSkillEffectBody(text);
  assert.match(
    effectBody,
    /\bsummon(s|ed|ing)?\b/i,
    `召喚系リーダースキル "${id}" の効果本体に Summon が含まれていません: ${text}`
  );
  assert.doesNotMatch(
    effectBody,
    /\bplace(s|d|ing)?\b/i,
    `召喚系リーダースキル "${id}" の効果本体に Place が混入しています: ${text}`
  );
}

const PLACE_LS_IDS = [
  'dragon_summon',
  'dragon_high_ritual',
  'satan_avatar',
  'holy_march',
  'evil_march',
  'death_target',
  'devilhunter_resurrect',
  'overdrive',
  'warlock_place_daemons',
  'iron_march',
  'last_battalion',
  'night_parade',
  'elf_polarbear_combo',
];
for (const id of PLACE_LS_IDS) {
  const text = getLeaderSkillDesc(id);
  const effectBody = extractLeaderSkillEffectBody(text);
  assert.match(
    effectBody,
    /\bplace(s|d|ing)?\b/i,
    `配置系リーダースキル "${id}" の効果本体に Place が含まれていません: ${text}`
  );
  assert.doesNotMatch(
    effectBody,
    /\bsummon(s|ed|ing)?\b/i,
    `配置系リーダースキル "${id}" の効果本体に Summon が混入しています: ${text}`
  );
}

// ============================================================
// 4. キーワードリンク（Mercenary / Elemental）のセグメント構造検証
// ============================================================
const mercSummon = getSkillDesc('summon', undefined, {
  id: 'summon',
  targetKeyword: '傭兵',
});
assert.ok(Array.isArray(mercSummon), '傭兵召喚はセグメント配列を返すこと');
const mercLink = mercSummon.find((s) => s.type === 'link' && s.targetKeyword);
assert.ok(mercLink, '傭兵リンクセグメントが存在すること');
assert.equal(mercLink.value, '"Mercenary" card');
assert.equal(mercLink.targetKeyword, '傭兵');

const elemCall = getSkillDesc('call', undefined, {
  id: 'call',
  targetKeyword: '精霊',
});
assert.ok(Array.isArray(elemCall), '精霊号令はセグメント配列を返すこと');
const elemLink = elemCall.find((s) => s.type === 'link' && s.targetKeyword);
assert.ok(elemLink, '精霊リンクセグメントが存在すること');
assert.equal(elemLink.value, '"Elemental" card');
assert.equal(elemLink.targetKeyword, '精霊');

// ============================================================
// 5. スキルフィルターのカテゴリ・グループ名英語化検証
// ============================================================
for (const cat of SKILL_CATEGORIES) {
  assertCleanEnglish(
    getSkillCategoryName(cat.id, cat.name),
    `skillCategory(${cat.id})`
  );
  for (const group of cat.groups) {
    assertCleanEnglish(
      getSkillGroupName(group.name),
      `skillGroup(${group.name})`
    );
  }
}

// 後始末（ja へ戻す）
await changeLanguage('ja');

console.log('ALL SKILL / STATUS / LEADER SKILL EN DESCRIPTION TESTS PASSED:', {
  cardsChecked: CARD_MASTER.length,
  cardSkillsChecked: checkedCardSkillCount,
  standaloneSkillsChecked: Object.keys(SKILLS).length,
  statusesChecked: Object.keys(STATUSES).length,
  leaderSkillsChecked: Object.keys(LEADER_SKILLS).length,
});
