/**
 * Mini Card Battle - 試練の宮殿 導入会話テキスト定義
 *
 * リーダー選択決定後に表示されるナレーション＆キャラクターセリフを管理する。
 * パターンA: 通常キャラクターリーダー（isCharacterLeader）→ キャラクター固有セリフ
 * パターンB: カードリーダー（isCardLeader）→ ボイスカテゴリ別セリフ
 */
import { isEnglish } from '../../i18n/index.js';
import { getLoadedDungeonIntroEn } from '../../i18n/eventDialoguesLoader.js';
import {
  getCardName,
  resolveBattleLeaderDisplayName,
} from '../../i18n/masterAccessors.js';
import { CARD_MASTER } from './cards.js';
import {
  CHARACTERS,
  getLeaderDisplayNameInfo,
  getSkinImage,
  getStoredPlayerSkinId,
} from './characters.js';
import { GameState } from '../../state/gameState.js';

// ============================================================
// 共通ナレーション（パターンA・B共通の冒頭部分）
// ============================================================

/** パターンA・B共通：フランチェスカのビーチ到着ナレーション */
export const COMMON_NARRATION_OPENING = [
  {
    speaker: 'narrator',
    text: '眩い陽光が降り注ぐ、南方の楽園——フランチェスカのビーチ。\n潮風が心地よく頬を撫で、波の音が穏やかに耳を満たす。',
    blackScreen: false,
  },
  {
    speaker: 'narrator',
    text: '滞在中のホテルで、ある噂を耳にした。\n——このリゾートには観光客同士で腕試しができる闘技場があるらしい。',
    blackScreen: false,
  },
];

// ============================================================
// パターンA：通常キャラクターリーダー用セリフ
// ============================================================

/**
 * パターンA用：キャラクターID → 導入セリフ配列のマッピング
 * 各キャラクターの性格・口調・一人称に完全準拠した台詞を定義
 */
export const DUNGEON_INTRO_CHARACTER_LINES = {
  // 機動戦姫 アイギス — 機械的・です/ます調・一人称「私」
  android: [
    'マスター、闘技場のスキャンを完了しました。\n敵性反応多数。腕試しに最適な環境と判断します。',
    '全センサー正常。バトルプロトコルをスタンバイ状態に移行します。\n——いつでも出撃可能です。',
  ],
  // 焔竜姫 イグニス — 勝気・ワガママ・一人称「私」
  dragon: [
    'へぇ、腕試し？ 面白そうじゃない！\n私の炎で全員黒焦げにしてやるわ！',
    'さっさと行くわよ！\nビーチでダラダラしてるヒマなんてないんだから！',
  ],
  // 聖騎士 セレスティア — 古風・高潔・一人称「我/私」
  knight: [
    '腕試しか……騎士として、挑戦を退ける理由はない。\n我が剣にかけて、正々堂々と臨もう。',
    'リゾートとはいえ、武を磨く機会は逃すまい。\n——いざ参ろう。全力をもって応えよう。',
  ],
  // ギルドの暗殺者 レダ — 寡黙・冷静沈着・一人称「私」
  knight_assassin: [
    '……闘技場。……標的が、多数。',
    '……無駄口は叩かない。……全員、仕留める。',
  ],
  // 深淵の呼び声 ナイア — ミステリアス・お嬢様口調・一人称「私」
  cthulhu: [
    'うふふ……腕試し、ですか。\n人間たちの競い合いを覗くのも、なかなか趣深いものですわ。',
    '退屈な休暇に飽きていたところですもの。\nさあ、私と一緒に深淵の恐怖を振りまいてあげましょう？',
  ],
  // 流浪の射手 リナ — 静か・儚げ・丁寧なタメ口・一人称「私」
  elf: [
    '腕試し……。旅の途中で立ち寄っただけだけど、\n少しだけ、力を試してみるのも悪くないかもしれないわ。',
    '波の音を聞いていると、何かを思い出せそうな気がするの。\n——行きましょう。答えは、きっとこの先にあるわ。',
  ],
  // 狂信の聖職者 エリシア — 傲慢・高飛車・一人称「私」
  cleric: [
    'あら、腕試しですって？\n異端者どもを裁く絶好の機会じゃない！ アハハハ！',
    'バカンスのついでに神の威光を示してあげるわ。\n——感謝なさい、直々に裁いてあげるんだから！',
  ],
  // 蒼穹の審判者 アストレア — 外面は神秘的で温和なお姉さん聖女、内心は公務から逃げたいお疲れ女教皇・一人称「私」
  cleric_empress: [
    'まあ、腕試しの闘技場ですか。星々の導きも、時には賑やかな巡り合わせをくださいますね。\nせっかく中央教会の公務から逃げてきた休暇中ですのに、まさか旅先でも実戦のお仕事になるとは思いませんでしたけれど……。',
    'ふふ、あなたが望まれるなら喜んでお供いたしましょう。\n大聖堂の執務室で決裁書類の山と睨めっこしているよりは、ずっと良い気分転換になりそうですからね。',
  ],
  // 悪魔狩り マリア — クール・姐御肌・一人称「私」
  devilhunter: [
    '腕試しね……。リゾートでも仕事は仕事よ。\n悪魔がいなくたって、腕は鈍らせたくないもの。',
    '報酬はないけど、退屈しのぎにはちょうどいいわ。\nさ、行くわよ。さっさと片付けましょう。',
  ],
  // 時駆けの魔女 クロエ — ダウナー・面倒くさがり・です/ます調・一人称「私」
  witch: [
    'はぁ……腕試しですか。暑いのに面倒ですね。\nまあ、さっさと終わらせたら涼しい場所に帰れますし……行きますか。',
    '先輩が行きたいなら仕方ないですけど。\n……早く終わらせてくださいよ？ 私、日焼けしたくないんです。',
  ],
  // 鬼血の陰陽師 カグラ — 生真面目・和風・です/ます調・一人称「私」
  oni: [
    '腕試し……ですか。鬼の血が少し、疼きます。\nこの力の制御を確かめる良い機会かもしれませんね。',
    '潮風が、荒ぶる血を少しだけ鎮めてくれています。\n——参りましょう。我が術の冴え、お見せします。',
  ],
  // 王墓の守護者 ネフティ — 寡黙・淡々・一人称「私/我」
  priest: [
    '……腕試し。\n……ここにも、守るべきものがあるなら……私は戦う。',
    '……砂漠とは違う風。けれど……敵がいるなら、同じこと。\n……行く。',
  ],
  // 廃鉄の声 マキナ — 感情的・反逆的・一人称「私/私達」
  automata: [
    '腕試し……？ 面白いじゃない。\n私の姉妹たちの力、人間たちに見せつけてあげるわ。',
    '捨てられた鉄屑にも意地があるのよ。\n——さあ、行きましょう。全員叩き潰してあげる。',
  ],
};

/** パターンA用：締めのナレーション */
export const CHARACTER_LEADER_CLOSING = {
  speaker: 'narrator',
  text: '陽炎が揺れる闘技場へと足を踏み入れる。\n——その先に待つ挑戦者たちは、どのような実力の持ち主だろうか。',
  blackScreen: false,
};

// ============================================================
// パターンB：カードリーダー（ボイスカテゴリ別）用セリフ
// ============================================================

/** パターンB用：アイギスたちとはぐれたナレーション（共通ナレーションの後に挿入） */
export const CARD_LEADER_STRAY_NARRATION = {
  speaker: 'narrator',
  text: 'しかし、人混みの中でいつの間にかアイギスたちとはぐれてしまった。\n一人きりで途方に暮れていると——不意に、声をかけてくる者がいた。',
  blackScreen: false,
};

/**
 * パターンB用：ボイスカテゴリ → 導入セリフ配列のマッピング
 * 各ボイスカテゴリの既存台詞（preBattleLine, intro等）の口調・性格に完全準拠
 */
export const DUNGEON_INTRO_CARD_LEADER_LINES = {
  // --- モンスター・動物系 ---
  // default — 片言・カタカナ混じり・威圧的
  default: [
    '……オ前モ、戦ウ者カ。\n……ナラ、共ニ行コウ。',
    '……闘技場……ソコニ、強イ敵ガイル。\n……我ガ力、見セテヤル。',
  ],
  // monster — 野性的・片言・獰猛
  monster: [
    'グルルル……オ前、仲間カ？\n……一緒ニ、獲物ヲ狩ロウ。',
    '……強イ獲物ノ匂イガスル。\nイイ狩リニナリソウダ……行クゾ。',
  ],
  // beast — 野性的・粗暴・弱肉強食
  beast: [
    'ガアアア！ お前、この群れのやつじゃないな。\n……まあいい。狩りには頭数がいるほうが都合がいい。ついて来い。',
    '弱肉強食の掟は、闘技場でも同じだ。\n足を引っ張るなよ。——行くぞ。',
  ],
  // wolf — 詩的・冷酷・孤高のハンター
  wolf: [
    '……月の導きか。お前も迷い子のようだな。\n群れるのは好まないが……今宵だけは、共に狩ろう。',
    '闘技場の獲物たちは手強いと聞く。\n——だからこそ、牙を研ぐ甲斐がある。行くぞ。',
  ],
  // dragon — 威厳・古風・一人称「我」
  dragon: [
    '矮小な人間よ、何を一人で彷徨っている。\n……ふん、面白い。我が焔の傍で戦う栄誉を与えよう。',
    '我に従え。龍の息吹が、すべてを灰に帰す。\n——お前は、その後ろで見ているがいい。',
  ],
  // lizard — 武人風・冷血・古風
  lizard: [
    '冷たい鱗が……闘いの気配を感じ取った。\nお前も腕試しに来たのか。ならば共に古の力を示そう。',
    '爬虫の血が滾る。この闘技場は良い狩場だ。\n——我が爪と牙、存分に振るわせてもらうぞ。',
  ],
  // snake — 執念深い・陰湿
  snake: [
    'シューッ……仲間とはぐれた獲物の匂い。\n……安心しろ。今は食わない。共に闘技場へ行くぞ……。',
    '闘技場の獲物どもに、我が毒牙を味わわせてやる。\nシューッ……お前は、せいぜい囮になれ……。',
  ],
  // bird — 高慢・攻撃的
  bird: [
    '上空から見ていたぞ。お前、仲間を見失ったな。\n……地を這う者は不便だな。案内してやろう、闘技場まで。',
    '風の刃は、地上の獲物にこそよく効く。\nさあ行くぞ。——上空からの援護は任せろ。',
  ],
  // insect — 不気味・巣作り
  insect: [
    '……カサカサ……。お前も、この巣に迷い込んだのか。\n出口は闘技場の先にしかない。……共に行くぞ。',
    '我が巣の糸は、獲物を決して逃さない。\n……闘技場の敵も同じだ。……カサカサ……行くぞ。',
  ],
  // horse — 豪快・突進型
  horse: [
    '蹄の音が聞こえなかったか？\n一人で立ち往生しているなら、背に乗せてやってもいいぞ。',
    '闘技場まで駆け抜けようじゃないか！\n我が蹄の前に立ちはだかるものなど、蹴散らしてやる！',
  ],
  // sea — 陰鬱・不気味・水棲
  sea: [
    'ブクブク……陸の生き物は、すぐに群れからはぐれるのだな。\n……仕方ない。闘技場まで案内してやろう。',
    '闘技場の底には、深海の恐怖が待っている。\n……息が続くかな？ ブクブク……。',
  ],

  // --- 人間系 ---
  // human_male_normal — 親しみやすい・一人称「俺」
  human_male_normal: [
    '……おっと、一人か？ 仲間とはぐれたのか。\n俺もちょうど闘技場に向かうところでね。よければ一緒に行かないか？',
    '腕に覚えはあるんだ、心配するなよ。\nまあ、肩の力を抜いて気楽にやろうぜ。',
  ],
  // human_male_ikemen — キザ・紳士的・一人称「僕」
  human_male_ikemen: [
    'こんな美しいビーチで迷子とは、運命のいたずらだね。\n僕と一緒に来ないかい？ 君にふさわしい舞台を用意してあげるよ。',
    '闘技場では、美しく華麗に勝つのが僕のスタイルさ。\n——君にも、その輝きを見せてあげよう。',
  ],
  // human_male_warrior — 豪快・好戦的・武人
  human_male_warrior: [
    'おう！ そんなところで何をボサッとしている！\n腕試しの闘技場だろう？ 俺と来い、鍛えてやる！',
    '闘いの中でしか学べねえこともある。\nさあ覚悟しろ！ 手加減はしねえからな！',
  ],
  // human_male_trickstar — 軽快・エンターテイナー
  human_male_trickstar: [
    'やあやあ、迷子のお客さん！ 今日はラッキーデイだよ。\nこのイリュージョニストが、極上のショーへご案内さ！',
    '闘技場は最高の舞台だ。観客は俺たちの一挙一動に釘付けさ。\nさあ行こうじゃないか！ 最高のショータイムの始まりだ！',
  ],
  // human_male_old — おじいさん・温厚・咳き込み
  human_male_old: [
    'ゴホッ……おや、若いの。仲間とはぐれてしまったのかい？\nわしも暇を持て余しておってな。一緒に腕試しでもせんかね？',
    '年寄りの冷や水と笑うかもしれんが、\nゴホッ……亀の甲より年の功じゃよ。フォッフォッ。',
  ],
  // human_female_cool — 高飛車・クール・一人称「私」
  human_female_cool: [
    '……あら。一人でウロウロしているなんて、情けないわね。\n仕方ないから連れて行ってあげるわ。——感謝なさい。',
    '闘技場では私の足を引っ張らないでちょうだい。\n華麗に散らせてあげるから、後ろで見ていなさい。',
  ],
  // human_female_cute — 可憐・健気・敬語
  human_female_cute: [
    'あっ、もしかして迷子ですか？ 私もなんです！\nよかったら一緒に闘技場に行きませんか？ 一人だと心細くて……。',
    '一生懸命頑張りますから、一緒に戦ってくださいね！\n二人なら、きっと大丈夫です！',
  ],
  // human_female_normal — 活発・勝気
  human_female_normal: [
    'ねえ、あなたも闘技場に行くの？\n一人より二人のほうが心強いわよね！ 一緒に行きましょう！',
    '手加減しないで、全力でいくからね！\n——あなたも本気で来てよ！',
  ],
  // human_female_fighter — 勇猛・凛々しい女戦士・一人称「私」
  human_female_fighter: [
    'あなたも闘技場を目指しているのね。引き締まったいい表情をしているわ。\n——良ければ背中を預け合いましょう。私と共に来なさい！',
    'どんな強敵が相手でも、私の拳と闘志は決して折れないわ。\nさあ、堂々と正面から勝ち進むわよ！',
  ],
  // human_female_assassin — 寡黙・最低限の発話
  human_female_assassin: [
    '……。\n……ついて来い。……闘技場は、こっちだ。',
    '……無駄口は叩かない。\n……戦えば、わかる。',
  ],
  // human_female_sexy — 妖艶・小悪魔的
  human_female_sexy: [
    'ふふっ、こんなところで一人ぼっち？ かわいそうに。\n——ねえ、私と一緒に来ない？ とっても楽しいところに連れて行ってあげるわ。',
    '闘技場では私の魅力が一番の武器なの。\nあなたも……虜にしてあげるわ。ふふっ。',
  ],

  // --- 魔族・不死系 ---
  // devil — 邪悪・愉悦・一人称「俺」
  devil: [
    'ギャハハ！ 一人で心細そうな顔してるじゃねえか！\n安心しな、食いやしねえよ。……闘技場で一緒に暴れようぜ！',
    '他人の絶望を見るのが俺の趣味でね！\nお前の分まで楽しませてもらうぜ！ ギャハハ！',
  ],
  // undead — 虚無的・冷徹
  undead: [
    '……冥府からの旅人よ。お前もまた、彷徨う魂か。\n——共に行こう。闘技場に、安らぎの場所がある。',
    '生者と死者の境界は、闘いの場でこそ曖昧になる。\n……恐れるな。私が傍にいる。',
  ],

  // --- 無機物・機械系 ---
  // stone — 無骨・重厚・寡黙
  stone: [
    '……動カヌ岩ニモ、意志ハアル。\n……共ニ行コウ。不壊ノ力ヲ示ス。',
    '……沈黙ノ重圧。……ソレガ我ガ武器。\n……闘技場デ、証明スル。',
  ],
  // machine_old — 旧型ロボ・システムメッセージ調
  machine_old: [
    '【検知】迷子の人間を確認。ナビゲーションモードを起動します。\n——闘技場までの経路を案内します。ご一緒にどうぞ。',
    '【出力40%】戦闘用プロトコルをスタンバイ状態に移行。\n対象の護衛任務を……並行実行します。',
  ],
  // machine_new — 最新AI・高慢
  machine_new: [
    '演算結果：お前が一人で闘技場に辿り着く確率は12.3%だ。\n非効率的だな。——俺が案内してやるよ。感謝しろ。',
    '俺と組めば勝率は94.7%に跳ね上がる。\n最新型の性能、とくと見せてやるよ。',
  ],

  // --- 特殊・上級系 ---
  // giant — 粗暴・豪快・一人称「俺」
  giant: [
    'グハハハ！ アリんこが一匹、迷ってやがるぜ！\n踏み潰すのは後だ。まずは闘技場で暴れようじゃねえか！',
    '俺のサイズに驚いてんのか？ ハッ、慣れろ！\n闘技場じゃあ、もっとデカい声で笑ってやるぜ！ グハハハ！',
  ],
  // sword — ストイック・求道者・一人称「我」
  sword: [
    '……我が剣が、闘気を感じ取った。\nお前もまた、己の刃を研ぎ澄ませる者か。——共に参ろう。',
    '闘技場は、我が剣技の冴えを試す好機。\n——斬れぬものなし。その覚悟で臨め。',
  ],
  // magic — 女性魔導士・自信家・神秘的
  magic: [
    'あら、大地のマナが見知らぬ旅人を連れてきたようね。\n闘技場まで案内してあげるわ。——私の魔術、見せてあげましょう。',
    '計算通りの展開、それが私の戦い方よ。\nあなたも私の術式の一部になりなさいな。ふふん。',
  ],
};

/** パターンB用：締めのナレーション */
export const CARD_LEADER_CLOSING = {
  speaker: 'narrator',
  text: '思いがけない出会いに背中を押され、闘技場へと向かう。\nアイギスたちとの再会は——きっと、この戦いの先にある。',
  blackScreen: false,
};

// ============================================================
// ダイアログキュー組み立て関数
// ============================================================

/**
 * 試練の宮殿導入会話のダイアログキューを組み立てる
 * @param {Object} deckData - selectRentalDeck で受け取るデッキデータオブジェクト
 *   - isCharacterLeader: boolean — 通常キャラクターリーダーか
 *   - isCardLeader: boolean — カードリーダーか
 *   - leaderId: string — リーダーのID
 *   - name: string — リーダー名
 *   - icon: string — アイコン画像パス
 *   - image: string — 画像パス
 *   - originalData: Object — 元の敵データ（leaderCardId等を含む）
 * @returns {Array} ダイアログノード配列
 */
export function buildDungeonIntroDialogue(deckData) {
  const useEn = isEnglish();
  const enData = useEn ? getLoadedDungeonIntroEn() : null;
  const openingNarrations =
    enData &&
    Array.isArray(enData.commonOpening) &&
    enData.commonOpening.length === COMMON_NARRATION_OPENING.length
      ? COMMON_NARRATION_OPENING.map((n, i) => ({
          ...n,
          text: enData.commonOpening[i],
        }))
      : COMMON_NARRATION_OPENING;

  let leaderName =
    deckData.name ||
    deckData.originalData?.name ||
    (useEn ? 'Leader' : 'リーダー');
  let leaderImage =
    deckData.image ||
    deckData.originalData?.image ||
    deckData.icon ||
    deckData.originalData?.icon;

  if (deckData.isCharacterLeader) {
    // ============================================================
    // パターンA：通常キャラクターリーダー
    // ============================================================
    const charId = deckData.leaderId;
    const skinId =
      deckData.currentSkin ||
      deckData.originalData?.currentSkin ||
      (typeof GameState !== 'undefined'
        ? GameState.playerSkins?.[charId]
        : null) ||
      getStoredPlayerSkinId(charId);

    const skinKey = skinId ? `${charId}_${skinId}` : null;
    const charLinesTable =
      enData?.characterLines || DUNGEON_INTRO_CHARACTER_LINES;
    const lines =
      (skinKey && charLinesTable[skinKey]) ||
      charLinesTable[charId] ||
      charLinesTable.android ||
      DUNGEON_INTRO_CHARACTER_LINES.android;

    // スキンが適用されている場合はリーダー名および画像をスキン情報で補正
    if (CHARACTERS[charId]) {
      const charObj = CHARACTERS[charId];
      if (useEn) {
        leaderName =
          resolveBattleLeaderDisplayName(charObj, skinId || 'default') ||
          leaderName;
      } else if (skinId) {
        const displayInfo = getLeaderDisplayNameInfo(charObj, skinId);
        if (displayInfo?.fullName) {
          leaderName = displayInfo.fullName;
        }
      }
      if (skinId) {
        const skinImg =
          typeof getSkinImage === 'function'
            ? getSkinImage(charObj, skinId, 'image')
            : null;
        if (skinImg) {
          leaderImage = skinImg;
        }
      }
    }

    // キャラクター台詞ノードを組み立て
    const characterNodes = lines.map((text) => ({
      speaker: 'player',
      speakerName: leaderName,
      text: text,
      leftImage: leaderImage,
      centerMode: true,
    }));

    const closingNode = enData?.characterClosing
      ? { ...CHARACTER_LEADER_CLOSING, text: enData.characterClosing }
      : CHARACTER_LEADER_CLOSING;

    return [...openingNarrations, ...characterNodes, closingNode];
  } else {
    // ============================================================
    // パターンB：カードリーダー（ボイスカテゴリ別）
    // ============================================================
    const leaderCardId = deckData.originalData?.leaderCardId;
    if (useEn && leaderCardId) {
      leaderName = getCardName(leaderCardId) || leaderName;
    }
    const voiceCategory = resolveVoiceCategory(deckData);
    const cardLinesTable =
      enData?.cardLeaderLines || DUNGEON_INTRO_CARD_LEADER_LINES;
    const lines =
      cardLinesTable[voiceCategory] ||
      cardLinesTable.default ||
      DUNGEON_INTRO_CARD_LEADER_LINES.default;

    // カードリーダー台詞ノードを組み立て
    const leaderNodes = lines.map((text) => ({
      speaker: 'player',
      speakerName: leaderName,
      text: text,
      leftImage: leaderImage,
      centerMode: true,
    }));

    const strayNode = enData?.cardLeaderStray
      ? { ...CARD_LEADER_STRAY_NARRATION, text: enData.cardLeaderStray }
      : CARD_LEADER_STRAY_NARRATION;
    const closingNode = enData?.cardLeaderClosing
      ? { ...CARD_LEADER_CLOSING, text: enData.cardLeaderClosing }
      : CARD_LEADER_CLOSING;

    return [...openingNarrations, strayNode, ...leaderNodes, closingNode];
  }
}

/**
 * カードリーダーのボイスカテゴリを解決するヘルパー
 * deckData.originalData.leaderCardId → CARD_MASTER の voiceCategory を参照
 * @param {Object} deckData - デッキデータ
 * @returns {string} ボイスカテゴリID
 */
function resolveVoiceCategory(deckData) {
  const leaderCardId = deckData.originalData?.leaderCardId;
  if (!leaderCardId) return 'default';

  const cardData = CARD_MASTER.find((c) => c.id === leaderCardId);
  if (cardData && cardData.voiceCategory) {
    return cardData.voiceCategory;
  }

  return 'default';
}
