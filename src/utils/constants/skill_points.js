/**
 * Mini Card Battle - Skill Points Configuration
 */
export const SKILL_POINTS = {
  quick: {
    base: 2,
    multiplier: 0,
  },
  deadly: {
    base: 2,
    multiplier: 0,
  },
  draw: {
    base: 0,
    multiplier: 0.5,
  },
  heal: {
    base: 0,
    multiplier: 2 / 3,
  },
  snipe: {
    base: 0,
    multiplier: 0.5,
  },
  spread: {
    base: 0,
    multiplier: 2,
  },
  support: {
    base: 0,
    multiplier: 1,
  },
  split: {
    base: -1,
    multiplier: 1,
  },
  sacrifice: {
    base: 0,
    multiplier: -1,
  },
  bind: {
    base: 0,
    multiplier: 0.5,
  },
  growth: {
    base: 0,
    multiplier: 1,
  },
  hero: {
    base: 0,
    multiplier: 1,
  },
  charge: {
    base: 0,
    multiplier: 2,
  },
  spend: {
    base: 0,
    multiplier: -2,
  },
  stealth: {
    base: 0,
    multiplier: 1,
  },
  invincible: {
    base: 0,
    multiplier: 0,
  },
  guardian: {
    base: 0,
    multiplier: 0,
  },
  defender: {
    base: 0,
    multiplier: 0,
  },
  clone: {
    base: -1,
    multiplier: 3,
  },
  lone_wolf: {
    base: 0,
    multiplier: 1,
  },
  soul_bind: {
    base: 0,
    multiplier: 0.5,
  },
  // sturdy: 特殊計算（パワー4につき1点、端数切り上げ）のためポイント定義不要
  berserk: {
    base: 0,
    multiplier: -0.5,
  },
  legendary: {
    base: -2,
    multiplier: 0,
  },
  left_wing: {
    base: -2,
    multiplier: 0,
  },
  right_wing: {
    base: -2,
    multiplier: 0,
  },
  takeover: {
    base: -3,
    multiplier: 0,
  },
  pierce: {
    base: 0.5,
    multiplier: 0,
  },
  morph: {
    base: 0,
    multiplier: 1,
  },
  double_strike: {
    base: 1,
    multiplier: 0,
  },
  explode: {
    base: 0,
    multiplier: -1,
  },
  contract: {
    base: 0,
    multiplier: -1,
  },
  choice: {
    base: 1,
    multiplier: 0,
  },
  metamorph: {
    base: 5,
    multiplier: 0,
  },
  resurrect: {
    base: 0,
    multiplier: 1,
  },
  standby: {
    base: 1,
    multiplier: -2,
  },
  artillery: {
    base: -1,
    multiplier: 2,
  },
  shuffle: {
    base: 0,
    multiplier: 0,
  },
  servant: {
    base: 0,
    multiplier: 1,
  },
  summon: {
    base: 1,
    multiplier: 1,
  },
  assemble: {
    base: 1,
    multiplier: 1,
  },
  immune: {
    base: 1,
    multiplier: 0,
  },
  fate: {
    base: 0,
    multiplier: 0,
  },
  salvage: {
    base: 0,
    multiplier: 1,
  },
  reinforce: {
    base: 0,
    multiplier: 0.5,
  },
  extort: {
    base: 0,
    multiplier: 0.5,
  },
  toxic: {
    base: 0,
    multiplier: 2 / 3,
  },
  /*
  // 【未実装】劣化能力は現時点では実装を見送り
  deteriorate: {
    base: 0,
    multiplier: -2 / 3,
  },
  */
  convert: {
    base: 0,
    multiplier: -1,
  },
  madness: {
    base: 2,
    multiplier: 0,
  },
  reanimate: {
    base: 2,
    multiplier: 0,
  },
  invade: {
    base: 5,
    multiplier: 0,
  },
  equip: {
    base: 0.5,
    multiplier: 0,
  },
  phase: {
    base: 0,
    multiplier: 0,
  },
  petrify: {
    base: 0,
    multiplier: 0,
  },
  oblivion: {
    base: 0,
    multiplier: 0,
  },
  silence: {
    base: 1,
    multiplier: 0,
  },
  trigger: {
    base: 4,
    multiplier: 0,
  },
  call: {
    base: 0,
    multiplier: 1,
  },
  dispel: {
    base: 0,
    multiplier: 0,
  },
  replicate: {
    base: 5,
    multiplier: 0,
  },
  bless: {
    base: 0,
    multiplier: 2,
  },
  challenge: {
    base: -2,
    multiplier: 0,
  },
  move: {
    base: 1,
    multiplier: 0,
  },
  freeze: {
    base: 0,
    multiplier: 2,
  },
  loss: {
    base: 0,
    multiplier: -0.5,
  },
  brutal: {
    base: 0,
    multiplier: -1,
  },
  // absorb: 特殊計算（パワー4につき1点、端数切り上げ）のためポイント定義不要
  seal: {
    base: 1,
    multiplier: 0,
  },
  union: {
    base: 1,
    multiplier: 0,
  },
  apex: {
    base: -10,
    multiplier: 0,
  },
  retaliate: {
    base: 0,
    multiplier: 0.5,
  },
  reflect: {
    base: 4,
    multiplier: 0,
  },
  force: {
    base: -1,
    multiplier: 0,
  },
  // decay: 特殊計算（パワー÷2 + 1）のためポイント定義不要
  puppet: {
    base: -1,
    multiplier: 1,
  },
  crush: {
    base: 0,
    multiplier: 0,
  },
  substitute: {
    base: 0,
    multiplier: 0,
  },
  adversity: {
    base: 0,
    multiplier: 1,
  },
  // double_power: 特殊計算（パワー×2 + 1）のためポイント定義不要
  explore: {
    base: 2,
    multiplier: 0,
  },
  possession: {
    base: 0,
    multiplier: 0,
  },
  awake: {
    base: -5,
    multiplier: 1,
  },
  awake_legendary: {
    base: -5,
    multiplier: 1,
  },
  cleave: {
    base: 0,
    multiplier: 0,
  },
  leap: {
    base: 6,
    multiplier: 0,
  },
  arm_self: {
    base: 1,
    multiplier: 0,
  },
  burial: {
    base: 0,
    multiplier: 0.3333333333333333,
  },
  recurse: {
    base: 0,
    multiplier: 0.25,
  },
  grave_keeper: {
    base: 0,
    multiplier: 0,
  },
  miasma: {
    base: 0,
    multiplier: 0,
  },
  reverse: {
    base: 0,
    multiplier: 0,
  },
  watch: {
    base: 0,
    multiplier: 0,
  },
  intercept: {
    base: 0,
    multiplier: 1,
  },
  decree: {
    base: 5,
    multiplier: 0,
  },
  // dodge: 特殊計算（5を基準に5未満なら1+(5-val)点、5以上なら1点）のためポイント定義不要
  forge: {
    base: 1,
    multiplier: 0,
  },
  hack: {
    base: 0,
    multiplier: 0,
  },
  cull: {
    base: 0,
    multiplier: 3,
  },
  execute: {
    base: 0,
    multiplier: -3,
  },
  dominate: {
    base: 0,
    multiplier: 1,
  },
  buff_void: {
    base: 0,
    multiplier: 1,
  },
  snipe_void: {
    base: 0,
    multiplier: 0.5,
  },
  heal_void: {
    base: 0,
    multiplier: 2 / 3,
  },
  support_void: {
    base: 0,
    multiplier: 1,
  },
  teleport: {
    base: 0,
    multiplier: 0,
  },
  portent: {
    base: 5,
    multiplier: 0,
  },
  ambush: {
    base: 0,
    multiplier: 1,
  },
  startup: {
    base: 1,
    multiplier: 0,
  },
  treason: {
    base: 0,
    multiplier: 0,
  },
  samsara: {
    base: 0,
    multiplier: 0,
  },
  // grant: 特殊計算（付与対象能力のスコアと同点、grant自体は0）
  grant: {
    base: 0,
    multiplier: 0,
  },
  buff: {
    base: 0,
    multiplier: 1,
  },
  inspire: {
    base: 0,
    multiplier: 1 / 3,
  },
  supremacy: {
    base: -1,
    multiplier: 0,
  },
  unleash: {
    base: 1,
    multiplier: 0,
  },
  all_forms: {
    base: 1,
    multiplier: 0,
  },
  protection: {
    base: 1,
    multiplier: 0,
  },
  invoke: {
    base: 1,
    multiplier: 0,
  },
  advent: {
    base: 5,
    multiplier: -1,
  },
  evolve: {
    base: 1,
    multiplier: 0,
  },
  awakening: {
    base: 0,
    multiplier: 0,
  },
};
