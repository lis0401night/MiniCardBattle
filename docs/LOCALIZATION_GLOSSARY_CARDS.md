# Mini Card Battle (LANE DEFENDERS) カード名英訳正本（MTG 調命名）

本ドキュメントは、全 **362 枚** のカードおよびトークンの公式英訳を管理する正本です。  
基本用語・キャラクター名・能力名は [LOCALIZATION_GLOSSARY.md](./LOCALIZATION_GLOSSARY.md) を参照してください。

## 命名方針（原名忠実・Magic: The Gathering 調）

1. **余計な脚色をしない**: 日本語カード名の意味・シンプルさをそのまま忠実に英訳する（フレーバーから別の形容詞や種族名を勝手に付け足さない）。
2. **MTG らしい自然な英語語順・冠詞ルール**: `<修飾語> <名詞>` や `<名詞> of <概念>` を基本とし、固有存在（`The Beast`, `The Great Ruler` 等）を除いて先頭の `The` を省く。
3. **共通語彙・表現ルール**:
   - **「霊」** は基本的に **`Ghost`** を使用する（`Elemental` との混同防止・統一感維持）。
   - **`Demon`** は実際に悪魔・魔界・魔王系の存在のみに限定し、鬼（`Oni`）・呪具（`Cursed`）・冥界/魔物系等には安易に多用しない。
   - **性別一致**: 人型カードの性別（`voiceCategory`・フレーバー・イラスト）と英単語の性別（`Swordsman` / `Priest` / `Priestess` 等）を必ず一致させる（女性キャラに `-man` 等を付けない）。
4. **キーワード対象一致の厳守**:
   - **`Mercenary`** は日本語名に「傭兵」を含む **4 枚のみ** に使用し、非対象カードには使用しない。
   - **`Elemental`** は日本語名に「精霊」を含む **6 枚のみ** に使用し、非対象カードには使用しない。
5. **全 362 枚での英語名重複ゼロ** を維持する。

---

## Batch 2-1: トークン・キーワード対象・初期カード（計 54 枚）

- **ステータス**: **`FIX 済み（54 / 54）`**

### 1. トークン（全 24 枚）

| ID                      |  P  | 日本語名         | 公式英訳                    | 備考           | 状態 |
| :---------------------- | :-: | :--------------- | :-------------------------- | :------------- | :--: |
| `token_assassin`        |  2  | アサシン         | **Assassin**                | —              | FIX  |
| `token_knight`          |  2  | 騎士             | **Knight**                  | —              | FIX  |
| `token_dragon`          |  6  | ドラゴン         | **Dragon**                  | —              | FIX  |
| `token_ignis`           |  7  | イグニス         | **Ignis**                   | キャラ名と統一 | FIX  |
| `token_satan`           | 10  | 魔王の化身       | **Avatar of Satan**         | —              | FIX  |
| `token_clone`           |  1  | 分身             | **Clone**                   | —              | FIX  |
| `token_reinforce`       |  4  | 増援             | **Reinforcement**           | —              | FIX  |
| `token_legs`            |  2  | 蛸足             | **Tentacle**                | —              | FIX  |
| `token_void`            |  0  | 虚空             | **Void**                    | —              | FIX  |
| `token_ent`             |  5  | エント           | **Ent**                     | —              | FIX  |
| `token_statue`          |  5  | 石像             | **Stone Statue**            | —              | FIX  |
| `token_drone`           |  1  | ドローン         | **Drone**                   | —              | FIX  |
| `token_golem`           |  5  | ゴーレム         | **Golem**                   | —              | FIX  |
| `token_phoenix`         |  6  | フェニックス     | **Phoenix**                 | —              | FIX  |
| `token_soul`            |  1  | 人魂             | **Wisp**                    | —              | FIX  |
| `token_gearC`           | 10  | 機神プロメテウス | **Prometheus, Machine God** | —              | FIX  |
| `token_reinforceddrone` |  5  | 強化ドローン     | **Reinforced Drone**        | —              | FIX  |
| `token_polarbear`       |  4  | ヴォイテク       | **Wojtek**                  | スキン名と統一 | FIX  |
| `token_daemon`          |  7  | デーモン         | **Demon**                   | —              | FIX  |
| `token_angel`           |  7  | 天使             | **Angel**                   | —              | FIX  |
| `token_whitewolf`       |  3  | 白狼             | **White Wolf**              | —              | FIX  |
| `token_skeleton`        |  3  | スケルトン       | **Skeleton**                | —              | FIX  |
| `token_automata`        |  1  | オートマタ       | **Automaton**               | 英語単数形     | FIX  |
| `token_thebeast`        |  8  | ザ・ビースト     | **The Beast**               | —              | FIX  |

### 2. キーワード「傭兵（`Mercenary`）」対象カード（全 4 枚）

| ID                |  ★  |  P  | 日本語名           | 公式英訳               | 備考 | 状態 |
| :---------------- | :-: | :-: | :----------------- | :--------------------- | :--- | :--: |
| `mercenary`       |  1  |  6  | 傭兵               | **Mercenary**          | —    | FIX  |
| `minotaur`        |  2  |  6  | ミノタウロスの傭兵 | **Minotaur Mercenary** | —    | FIX  |
| `mercenaryleader` |  2  |  5  | 傭兵隊長           | **Mercenary Captain**  | —    | FIX  |
| `mercenarycamp`   |  3  |  0  | 傭兵キャンプ       | **Mercenary Camp**     | —    | FIX  |

### 3. キーワード「精霊（`Elemental`）」対象カード（全 6 枚）

| ID                  |  ★  |  P  | 日本語名     | 公式英訳                | 備考 | 状態 |
| :------------------ | :-: | :-: | :----------- | :---------------------- | :--- | :--: |
| `fireatronach`      |  1  |  3  | 炎の精霊     | **Fire Elemental**      | —    | FIX  |
| `iceatronach`       |  1  |  5  | 氷の精霊     | **Ice Elemental**       | —    | FIX  |
| `windatronach`      |  1  |  5  | 風の精霊     | **Wind Elemental**      | —    | FIX  |
| `lightningatronach` |  1  |  7  | 雷の精霊     | **Lightning Elemental** | —    | FIX  |
| `elementalburst`    |  2  |  0  | 精霊破       | **Elemental Burst**     | —    | FIX  |
| `elementalguide`    |  3  |  3  | 精霊の導き手 | **Elemental Guide**     | —    | FIX  |

### 4. 初期カード（全 20 枚）

| ID                |  ★  |  P  | 日本語名               | 公式英訳                  | 備考 | 状態 |
| :---------------- | :-: | :-: | :--------------------- | :------------------------ | :--- | :--: |
| `golem`           |  1  |  5  | 大理石のゴーレム       | **Marble Golem**          | —    | FIX  |
| `clone`           |  1  |  3  | 鏡の戦士               | **Mirror Warrior**        | —    | FIX  |
| `sniper`          |  1  |  2  | 森の射手               | **Forest Archer**         | —    | FIX  |
| `falcon`          |  1  |  3  | 急襲する隼             | **Swooping Falcon**       | —    | FIX  |
| `cleric`          |  1  |  3  | 見習い修道女           | **Novice Cleric**         | —    | FIX  |
| `diviner`         |  1  |  4  | 星詠みの占術士         | **Astral Diviner**        | —    | FIX  |
| `dinosaur`        |  1  |  8  | 古代の大蜥蜴           | **Ancient Greatlizard**   | —    | FIX  |
| `cheetah`         |  1  |  3  | 稲妻の猟豹             | **Lightning Cheetah**     | —    | FIX  |
| `scorpion`        |  1  |  3  | 黒サソリ               | **Black Scorpion**        | —    | FIX  |
| `wall`            |  1  | 10  | 城壁                   | **Castle Wall**           | —    | FIX  |
| `leech`           |  1  |  4  | 巨大ヒル               | **Giant Leech**           | —    | FIX  |
| `fighter`         |  1  |  4  | アリーナの新入り       | **Arena Rookie**          | —    | FIX  |
| `tortoise`        |  1  |  4  | 鉄亀                   | **Iron Tortoise**         | —    | FIX  |
| `spider`          |  1  |  4  | スパイダー             | **Spider**                | —    | FIX  |
| `airship`         |  1  |  4  | マキニアのサルベージ船 | **Machinia Salvage Ship** | —    | FIX  |
| `hedgehog`        |  1  |  3  | 威嚇する針鼠           | **Bristling Hedgehog**    | —    | FIX  |
| `bandit`          |  1  |  4  | 山賊                   | **Bandit**                | —    | FIX  |
| `snake`           |  1  |  3  | 猛毒コブラ             | **Venomous Cobra**        | —    | FIX  |
| `butcher`         |  1  |  8  | 大斧の処刑人           | **Greataxe Executioner**  | —    | FIX  |
| `crenellatedwall` |  1  |  8  | 民兵団の射手           | **Militia Archers**       | —    | FIX  |

---

## Batch 2-2: レアリティ ★4 Legend（全 58 枚）

- **ステータス**: **`FIX 済み（58 / 58）`**

| ID                |  P  | 日本語名               | 公式英訳                        | 備考                                           | 状態 |
| :---------------- | :-: | :--------------------- | :------------------------------ | :--------------------------------------------- | :--: |
| `whiterider`      |  5  | 征服の使徒             | **Apostle of Conquest**         | —                                              | FIX  |
| `redrider`        |  5  | 戦争の使徒             | **Apostle of War**              | —                                              | FIX  |
| `blackrider`      |  5  | 飢餓の使徒             | **Apostle of Famine**           | —                                              | FIX  |
| `palerider`       |  5  | 死の使徒               | **Apostle of Death**            | —                                              | FIX  |
| `gearA`           |  2  | ストライクギア         | **Strike Gear**                 | —                                              | FIX  |
| `gearB`           |  8  | グランドギア           | **Ground Gear**                 | —                                              | FIX  |
| `tank`            |  4  | 自律戦車               | **Autonomous Tank**             | —                                              | FIX  |
| `scientist`       |  5  | 世紀の天才科学者       | **Century's Genius Scientist**  | —                                              | FIX  |
| `avenger`         |  4  | 竜人族の復讐者         | **Dragonkin Avenger**           | —                                              | FIX  |
| `wurm`            |  7  | 文明喰らい             | **Civilization Eater**          | —                                              | FIX  |
| `rocktitan`       | 10  | ロックタイタン         | **Rock Titan**                  | —                                              | FIX  |
| `hellkite`        | 10  | ヘルカイトの君主       | **Hellkite Lord**               | —                                              | FIX  |
| `darkpaladin`     |  5  | 闇の聖騎士             | **Dark Paladin**                | —                                              | FIX  |
| `elite`           |  4  | ギルドの特級剣士       | **Elite Guild Fencer**          | 女性イラストのため性別中立表現へ修正           | FIX  |
| `guildmaster`     |  1  | ギルドの支配人         | **Guildmaster**                 | —                                              | FIX  |
| `duelist`         |  5  | 血濡れの決闘者         | **Bloodstained Duelist**        | —                                              | FIX  |
| `starfish`        |  5  | 旧世界からの使者       | **Emissary from the Old World** | —                                              | FIX  |
| `trapezohedron`   |  0  | トラペゾヘドロン       | **Trapezohedron**               | —                                              | FIX  |
| `shoggoth`        |  2  | 蠢く泥塊               | **Writhing Ooze**               | —                                              | FIX  |
| `cthulhu`         |  2  | 大いなる支配者         | **The Great Ruler**             | —                                              | FIX  |
| `piper`           |  3  | サテュロスの笛吹き     | **Satyr Piper**                 | —                                              | FIX  |
| `cuchulainn`      |  3  | 追憶の魔槍使い         | **Cursed Lancer of Memories**   | 非デーモン系のため `Demon` 不使用へ修正        | FIX  |
| `rampage`         |  0  | ランペイジ             | **Rampage**                     | —                                              | FIX  |
| `elfking`         |  4  | エルフの王             | **Elven King**                  | —                                              | FIX  |
| `father`          |  2  | 銀弾の神父             | **Silver-Bullet Priest**        | —                                              | FIX  |
| `punishment`      |  0  | 神罰                   | **Divine Punishment**           | —                                              | FIX  |
| `spirit`          |  5  | ブラザー・オブ・オース | **Brother of Oath**             | —                                              | FIX  |
| `goddess`         |  6  | 勝利の女神             | **Goddess of Victory**          | —                                              | FIX  |
| `dragonzombie`    |  8  | 継ぎ接ぎの擬竜         | **Stitched Pseudo-Dragon**      | —                                              | FIX  |
| `grimreaper`      |  6  | 死神                   | **Grim Reaper**                 | —                                              | FIX  |
| `puppeteer`       |  2  | 放浪傀儡師             | **Wandering Puppeteer**         | —                                              | FIX  |
| `doll`            |  2  | 人形館の主             | **Mistress of the Dollhouse**   | —                                              | FIX  |
| `student`         |  3  | 勤勉な留学生           | **Diligent Exchange Student**   | —                                              | FIX  |
| `archmage`        |  4  | 異端のアークメイジ     | **Heretic Archmage**            | —                                              | FIX  |
| `philosopher`     |  0  | 賢者の石               | **Philosopher's Stone**         | —                                              | FIX  |
| `gorgon`          |  6  | 魔眼の勇者             | **Hero of the Mystic Eye**      | —                                              | FIX  |
| `kunoichi`        |  3  | 双牙衆の刺客           | **Twin-Fang Assassin**          | —                                              | FIX  |
| `benkei`          |  4  | 刀狩りの豪傑           | **Sword-Hunting Champion**      | —                                              | FIX  |
| `orochi`          |  6  | 神々の宿敵             | **Nemesis of the Gods**         | —                                              | FIX  |
| `seimei`          |  5  | 天眼の陰陽師           | **Heaven-Eyed Onmyoji**         | —                                              | FIX  |
| `highwayman`      |  4  | 裏切りの相棒           | **Treacherous Partner**         | —                                              | FIX  |
| `sphinx`          |  4  | 難題の問い手           | **Riddlemaster**                | —                                              | FIX  |
| `uroboros`        |  5  | 白銀の円環             | **Silver Circle**               | —                                              | FIX  |
| `cleopatra`       |  4  | 最後の女王             | **Last Queen**                  | —                                              | FIX  |
| `fallenangel`     |  4  | 黒翼の戦天使           | **Black-Winged Battle Angel**   | —                                              | FIX  |
| `elementalmaster` |  4  | エレメンタル・マスター | **Master of Elements**          | 「精霊」キーワード対象外のため `Elements` 採用 | FIX  |
| `combination`     |  0  | コンビネーション       | **Combination**                 | —                                              | FIX  |
| `light`           |  5  | 無垢の光               | **Pure Light**                  | —                                              | FIX  |
| `baldanders`      |  0  | バルトアンデルス       | **Baldanders**                  | —                                              | FIX  |
| `shuffler`        |  5  | シャッフラー           | **Shuffler**                    | —                                              | FIX  |
| `crown`           |  5  | 道化師                 | **Clown**                       | —                                              | FIX  |
| `scarecrow`       |  1  | 呪いの案山子           | **Cursed Scarecrow**            | —                                              | FIX  |
| `invader`         |  0  | 彼方からの侵略者       | **Invader from Beyond**         | —                                              | FIX  |
| `dicejuggler`     |  5  | ダイスジャグラー       | **Dice Juggler**                | —                                              | FIX  |
| `jason`           |  0  | 不吉な殺人鬼           | **Ominous Killer**              | —                                              | FIX  |
| `homunculus`      |  0  | ホムンクルスの実験体   | **Homunculus Experiment**       | —                                              | FIX  |
| `bell`            |  0  | 葬送の鐘               | **Funeral Bell**                | —                                              | FIX  |
| `hangedman`       |  5  | トリックハンガー       | **Trick Hanger**                | —                                              | FIX  |

---

## Batch 2-3: レアリティ ★3 Gold（全 78 枚）

- **ステータス**: **`FIX 済み（78 / 78）`**

| ID               |  P  | 日本語名                     | 公式英訳                        | 備考                                              | 状態 |
| :--------------- | :-: | :--------------------------- | :------------------------------ | :------------------------------------------------ | :--: |
| `cyborgninja`    |  3  | 光刃の追跡者                 | **Lightblade Pursuer**          | —                                                 | FIX  |
| `booster`        |  1  | イーグルブースター           | **Eagle Booster**               | —                                                 | FIX  |
| `hacker`         |  5  | 未来都市のハッカー           | **Future City Hacker**          | —                                                 | FIX  |
| `cyberdragon`    |  5  | 試作型ドラグーン             | **Prototype Dragoon**           | —                                                 | FIX  |
| `catoblepas`     |  5  | 瘴気のカトブレパス           | **Miasma Catoblepas**           | —                                                 | FIX  |
| `dragoon`        |  3  | 覇道のドラグーン             | **Dragoon of Supremacy**        | —                                                 | FIX  |
| `phoenix`        |  6  | カラドのフェニックス         | **Phoenix of Calad**            | —                                                 | FIX  |
| `dragon`         |  6  | ファイア・ドラゴン           | **Fire Dragon**                 | —                                                 | FIX  |
| `admiral`        |  5  | 慈悲なき提督                 | **Merciless Admiral**           | —                                                 | FIX  |
| `assassin`       |  1  | ギルドの暗殺者               | **Guild Assassin**              | スキン名と統一                                    | FIX  |
| `kingslayer`     |  5  | キングスレイヤー             | **Kingslayer**                  | —                                                 | FIX  |
| `champion`       |  4  | アリーナのチャンピオン       | **Arena Champion**              | —                                                 | FIX  |
| `octopus`        |  4  | 深海の魔物                   | **Deep-Sea Monster**            | —                                                 | FIX  |
| `hound`          |  5  | 破片の猟犬                   | **Shard Hound**                 | —                                                 | FIX  |
| `horseshoecrab`  |  1  | 太古のカブトガニ             | **Ancient Horseshoe Crab**      | —                                                 | FIX  |
| `oldgod`         |  9  | 古の神                       | **Old God**                     | —                                                 | FIX  |
| `highelf`        |  1  | ロストレイルの精鋭パトロール | **Lostrail Elite Patrol**       | —                                                 | FIX  |
| `thief`          |  3  | ギルドの錠前破り             | **Guild Lockpicker**            | —                                                 | FIX  |
| `caller`         |  3  | 魔琴の奏者                   | **Mystic Harpist**              | —                                                 | FIX  |
| `wolf`           |  3  | 真夜中の狩人                 | **Midnight Hunter**             | —                                                 | FIX  |
| `fire`           |  6  | 浄化の炎                     | **Purifying Flame**             | —                                                 | FIX  |
| `punisher`       |  3  | パニッシャー                 | **Punisher**                    | —                                                 | FIX  |
| `carousel`       |  7  | カルーセル                   | **Carousel**                    | —                                                 | FIX  |
| `empress`        |  3  | 蒼穹の審判者                 | **Arbiter of the Azure**        | スキン名と統一                                    | FIX  |
| `vampire`        |  5  | 渇きの王                     | **King of Thirst**              | —                                                 | FIX  |
| `graverobber`    |  4  | 優雅な墓荒らし               | **Elegant Graverobber**         | —                                                 | FIX  |
| `beast`          |  7  | 廃教会の獣                   | **Beast of the Ruined Church**  | —                                                 | FIX  |
| `collector`      |  1  | ヘッドコレクター             | **Head Collector**              | —                                                 | FIX  |
| `book`           |  0  | 禁書目録                     | **Forbidden Index**             | —                                                 | FIX  |
| `witch`          |  3  | 闇の森の魔女                 | **Witch of the Dark Forest**    | —                                                 | FIX  |
| `basilisk`       |  5  | バジリスク                   | **Basilisk**                    | —                                                 | FIX  |
| `djinn`          |  1  | 願いの魔神                   | **Djinn of Wishes**             | —                                                 | FIX  |
| `fox`            |  4  | 魂喰いの狐                   | **Soul-Eating Fox**             | —                                                 | FIX  |
| `tomoe`          |  5  | 戦姫                         | **War Princess**                | —                                                 | FIX  |
| `kasha`          |  6  | 双輪の炎龍                   | **Twin-Wheel Flame Dragon**     | —                                                 | FIX  |
| `shogun`         |  9  | 暁の大将軍                   | **Grand Shogun of Dawn**        | —                                                 | FIX  |
| `stormpriest`    |  2  | 嵐の神官                     | **Storm Priest**                | —                                                 | FIX  |
| `goldship`       |  8  | 太陽の船                     | **Sun Ship**                    | —                                                 | FIX  |
| `jackalpriest`   |  5  | ジャッカルの神官             | **Jackal Priest**               | —                                                 | FIX  |
| `sunpriest`      |  5  | 太陽の神官                   | **Sun Priest**                  | —                                                 | FIX  |
| `pharaoh`        |  7  | 不朽のファラオ               | **Immortal Pharaoh**            | —                                                 | FIX  |
| `daemon`         |  7  | 魔界の尖兵                   | **Demon Realm Vanguard**        | —                                                 | FIX  |
| `juggernaut`     | 10  | ジャガーノート               | **Juggernaut**                  | —                                                 | FIX  |
| `great`          |  8  | 忘れられた英雄               | **Forgotten Hero**              | —                                                 | FIX  |
| `voidwalker`     |  5  | 虚空歩き                     | **Voidwalker**                  | —                                                 | FIX  |
| `succubus`       |  4  | 大鎌の夢魔                   | **Scythe Succubus**             | —                                                 | FIX  |
| `samael`         |  3  | 囁く蛇                       | **Whispering Serpent**          | —                                                 | FIX  |
| `spy`            |  5  | 悪魔の密偵                   | **Demon Spy**                   | —                                                 | FIX  |
| `dread`          |  5  | 戦慄の先導者                 | **Harbinger of Dread**          | —                                                 | FIX  |
| `bahamut`        |  8  | 終焉の双頭竜                 | **Doomsday Twin-Headed Dragon** | —                                                 | FIX  |
| `darkgeneral`    |  7  | 蒼炎の魔将軍                 | **Azure-Flame Dark General**    | 非デーモン系のため `Demon` 不使用へ修正           | FIX  |
| `motorcycle`     |  5  | ”ナイトランナー”             | **"Night Runner"**              | —                                                 | FIX  |
| `agent`          |  5  | 革命派のエージェント         | **Revolutionary Agent**         | —                                                 | FIX  |
| `valkyria`       |  3  | 焦熱の戦乙女                 | **Scorching Valkyrie**          | —                                                 | FIX  |
| `gungnir`        |  5  | ”巨人殺し”                   | **"Giantslayer"**               | —                                                 | FIX  |
| `eater`          |  8  | ワールド・イーター           | **World Eater**                 | —                                                 | FIX  |
| `archdaemon`     |  9  | 劫火のデーモン・ロード       | **Hellfire Demon Lord**         | —                                                 | FIX  |
| `gaston`         |  3  | 傲慢な銃士                   | **Arrogant Musketeer**          | —                                                 | FIX  |
| `rosenberg`      |  4  | ローゼンベルク               | **Rosenberg**                   | —                                                 | FIX  |
| `badwolf`        |  2  | 幻影の狼                     | **Phantom Wolf**                | —                                                 | FIX  |
| `redhood`        |  3  | レッドフード                 | **Red Hood**                    | —                                                 | FIX  |
| `queen`          |  4  | 嫉妬の女王                   | **Queen of Jealousy**           | —                                                 | FIX  |
| `snowwhite`      |  6  | スノウホワイト               | **Snow White**                  | —                                                 | FIX  |
| `threebears`     |  6  | 荒熊山賊団                   | **Wild Bear Bandits**           | —                                                 | FIX  |
| `goldilocks`     |  6  | ゴールデンロックス           | **Goldenlocks**                 | —                                                 | FIX  |
| `factory`        |  0  | ファクトリー                 | **Factory**                     | —                                                 | FIX  |
| `enlisteddragon` |  6  | 徴兵されたドラゴン           | **Enlisted Dragon**             | —                                                 | FIX  |
| `gammaray`       |  1  | 眼魔の霊                     | **Evil-Eye Ghost**              | 非デーモン系のため `Demon` 不使用＋「霊」=`Ghost` | FIX  |
| `deadleaves`     |  1  | 枯葉族のシャーマン           | **Deadleaf Shaman**             | —                                                 | FIX  |
| `angelpray`      |  0  | 白き翼の福音                 | **Gospel of White Wings**       | —                                                 | FIX  |
| `ghoul`          |  2  | 堕ちたる審問官               | **Fallen Inquisitor**           | —                                                 | FIX  |
| `omnipotent`     |  5  | 全知のウィザード             | **Omniscient Wizard**           | —                                                 | FIX  |
| `yasha`          |  4  | 黒夜叉                       | **Black Yasha**                 | —                                                 | FIX  |
| `falconpriest`   |  4  | 隼の神官                     | **Falcon Priest**               | —                                                 | FIX  |
| `prototype`      |  4  | 革命派の試作機               | **Revolutionary Prototype**     | —                                                 | FIX  |
| `thor`           |  5  | 雷神                         | **God of Thunder**              | —                                                 | FIX  |
| `archangel`      |  6  | 再誕のアークエンジェル       | **Reborn Archangel**            | —                                                 | FIX  |
| `catastrophe`    |  0  | 大災厄                       | **Great Cataclysm**             | —                                                 | FIX  |
| `hameln`         |  4  | 不気味な笛吹き               | **Eerie Piper**                 | —                                                 | FIX  |

---

## Batch 2-4: レアリティ ★2 Silver（全 110 枚）

- **ステータス**: **`FIX 済み（110 / 110）`**

| ID                 |  P  | 日本語名                     | 公式英訳                              | 備考                                | 状態 |
| :----------------- | :-: | :--------------------------- | :------------------------------------ | :---------------------------------- | :--: |
| `bigeye`           |  3  | サイクロプス Mk-II           | **Cyclops Mk-II**                     | —                                   | FIX  |
| `scavenger`        |  3  | スカベンジャー               | **Scavenger**                         | —                                   | FIX  |
| `dreadnought`      | 10  | ドラゴン・ドレッドノート     | **Dragon Dreadnought**                | —                                   | FIX  |
| `cop`              |  4  | ボーダー・エンフォーサー     | **Border Enforcer**                   | —                                   | FIX  |
| `armsuits`         |  3  | 強化外骨格                   | **Powered Exoskeleton**               | —                                   | FIX  |
| `gladiator`        |  7  | 違法リングの闘士             | **Underground Ring Fighter**          | —                                   | FIX  |
| `dragonewt`        |  4  | 竜人族の騎兵                 | **Dragonkin Cavalry**                 | —                                   | FIX  |
| `egg`              |  4  | ドラゴンの卵                 | **Dragon Egg**                        | —                                   | FIX  |
| `babydragon`       |  3  | ドラゴンの雛                 | **Dragon Hatchling**                  | —                                   | FIX  |
| `wyvern`           |  7  | 群れのワイヴァーン           | **Pack Wyvern**                       | —                                   | FIX  |
| `berserker`        |  7  | 狂戦士                       | **Berserker**                         | —                                   | FIX  |
| `drake`            |  5  | 熱砂地帯のドレイク           | **Burning Sands Drake**               | —                                   | FIX  |
| `horse`            |  4  | セレスタリアン・チャージャー | **Celestarian Charger**               | —                                   | FIX  |
| `crusher`          |  5  | 豪腕の破壊者                 | **Mighty-Armed Destroyer**            | —                                   | FIX  |
| `elephant`         |  6  | 攻城エレファント             | **Siege Elephant**                    | —                                   | FIX  |
| `sergeant`         |  4  | 鉄血の教官                   | **Iron-Blooded Instructor**           | —                                   | FIX  |
| `lion`             |  5  | 王家のライオン               | **Royal Lion**                        | —                                   | FIX  |
| `seaslug`          |  2  | ブルー・ドラゴン             | **Blue Dragon**                       | —                                   | FIX  |
| `prince`           |  2  | 星の王子                     | **Prince of the Stars**               | —                                   | FIX  |
| `shark`            |  6  | メガロドン                   | **Megalodon**                         | —                                   | FIX  |
| `sahagin`          |  6  | アビス・ガーディアン         | **Abyss Guardian**                    | —                                   | FIX  |
| `parasite`         |  1  | 招かれざる来訪者             | **Uninvited Visitor**                 | —                                   | FIX  |
| `ghostship`        |  6  | ファントムポートの幽霊船     | **Ghost Ship of Phantomport**         | 「霊」=`Ghost`                      | FIX  |
| `splite`           |  2  | スプライトの冒険者           | **Sprite Adventurer**                 | —                                   | FIX  |
| `bird`             |  1  | 新緑の導き鳥                 | **Verdant Guide Bird**                | —                                   | FIX  |
| `shaman`           |  5  | 樫族のシャーマン             | **Oak-Clan Shaman**                   | —                                   | FIX  |
| `centaur`          |  2  | ヴェルドールの狩猟者         | **Veldor Hunter**                     | —                                   | FIX  |
| `darkelf`          |  2  | ダンジョン・シーカー         | **Dungeon Seeker**                    | —                                   | FIX  |
| `ranger`           |  4  | ルーン辿りのレインジャー     | **Rune-Tracing Ranger**               | —                                   | FIX  |
| `demolisher`       |  3  | デモリッシャー               | **Demolisher**                        | —                                   | FIX  |
| `pegasus`          |  2  | 聖なるペガサス               | **Holy Pegasus**                      | —                                   | FIX  |
| `doom`             |  3  | 破滅                         | **Doom**                              | —                                   | FIX  |
| `acolyte`          |  2  | 天球のアコライト             | **Celestial Acolyte**                 | —                                   | FIX  |
| `angelstatue`      |  4  | 天使の像                     | **Angel Statue**                      | —                                   | FIX  |
| `monk`             |  5  | 夜明けの番人                 | **Guardian of Dawn**                  | —                                   | FIX  |
| `bat`              |  2  | 吸血コウモリ                 | **Vampire Bat**                       | —                                   | FIX  |
| `cook`             |  5  | 恐怖の調理長                 | **Dread Head Chef**                   | —                                   | FIX  |
| `specter`          |  7  | 魂の徴税人                   | **Soul Tax Collector**                | —                                   | FIX  |
| `plaguedoctor`     |  3  | 烏羽の医師                   | **Crow-Feather Doctor**               | —                                   | FIX  |
| `servant`          |  3  | 吸血鬼の従者                 | **Vampire Servant**                   | —                                   | FIX  |
| `undeadking`       |  2  | 亡国のデス・ロード           | **Ruined Kingdom's Death Lord**       | —                                   | FIX  |
| `cat`              |  2  | 食糧庫のコソ泥               | **Pantry Sneak Thief**                | —                                   | FIX  |
| `iceblast`         |  0  | アイスブラスト               | **Ice Blast**                         | —                                   | FIX  |
| `ring`             |  1  | 願いの指輪                   | **Ring of Wishes**                    | —                                   | FIX  |
| `battlemage`       |  4  | ギルドの戦闘魔導士           | **Guild Battlemage**                  | —                                   | FIX  |
| `gargoyle`         |  6  | ガーゴイル                   | **Gargoyle**                          | —                                   | FIX  |
| `wizard`           |  2  | アカデミーの大魔導士         | **Academy Grand Wizard**              | —                                   | FIX  |
| `gashadokuro`      | 10  | 餓者髑髏                     | **Gashadokuro**                       | —                                   | FIX  |
| `samurai`          |  7  | 山道の人斬り                 | **Mountain Pass Manslayer**           | —                                   | FIX  |
| `yukionna`         |  3  | 薄氷の乙女                   | **Maiden of Thin Ice**                | —                                   | FIX  |
| `muramasa`         |  4  | 無銘の妖刀                   | **Nameless Cursed Blade**             | —                                   | FIX  |
| `biwa`             |  3  | 盲目の怪僧                   | **Blind Eerie Monk**                  | —                                   | FIX  |
| `nurikabe`         | 13  | 見下ろす巨顔                 | **Looming Giant Face**                | —                                   | FIX  |
| `camel`            |  3  | 駄載ラクダ                   | **Pack Camel**                        | —                                   | FIX  |
| `manticore`        |  4  | 鋼のマンティコア             | **Steel Manticore**                   | —                                   | FIX  |
| `kitepriest`       |  4  | 鳶の神官                     | **Kite Priestess**                    | 女性キャラのため `Priestess` へ修正 | FIX  |
| `griffin`          |  7  | グリフィン                   | **Griffin**                           | —                                   | FIX  |
| `snakepriest`      |  4  | 蛇の神官                     | **Snake Priestess**                   | 女性キャラのため `Priestess` へ修正 | FIX  |
| `sentinel`         |  5  | 黄金の歩哨                   | **Golden Sentinel**                   | —                                   | FIX  |
| `daemonarmor`      |  5  | 悪魔の鎧                     | **Demon Armor**                       | —                                   | FIX  |
| `killermachine`    |  6  | 殺戮歩行機械                 | **Slaughter Walker**                  | —                                   | FIX  |
| `bountyhunter`     |  7  | 賞金稼ぎ                     | **Bounty Hunter**                     | —                                   | FIX  |
| `blackknight`      |  4  | 黒騎士                       | **Black Knight**                      | —                                   | FIX  |
| `voiddog`          |  2  | 虚無の捕食者                 | **Predator of the Void**              | —                                   | FIX  |
| `traveler`         |  6  | 追放された旅人               | **Exiled Traveler**                   | —                                   | FIX  |
| `goat`             |  3  | スケープゴート               | **Scapegoat**                         | —                                   | FIX  |
| `alraune`          |  2  | 茨の妖精                     | **Thorn Fairy**                       | —                                   | FIX  |
| `shatter`          |  0  | マインドシャッター           | **Mind Shatter**                      | —                                   | FIX  |
| `incubus`          |  6  | 夜の貴公子                   | **Nobleman of the Night**             | —                                   | FIX  |
| `skeletondefender` |  6  | スケルトン・ウォリアー       | **Skeleton Warrior**                  | —                                   | FIX  |
| `minion`           |  2  | 魔王のしもべ                 | **Servant of the Demon Lord**         | —                                   | FIX  |
| `priestess`        |  4  | 聖餐の司祭                   | **Priestess of the Sacrament**        | 女性キャラのため `Priestess` へ修正 | FIX  |
| `skeletonlord`     |  5  | スケルトン・ロード           | **Skeleton Lord**                     | —                                   | FIX  |
| `dealer`           |  5  | デビル・ディーラー           | **Devil Dealer**                      | —                                   | FIX  |
| `cavalry`          |  5  | 煉獄侯爵の先陣               | **Vanguard of the Purgatory Marquis** | —                                   | FIX  |
| `warlock`          |  4  | 煉獄の拷問官                 | **Torturer of Purgatory**             | —                                   | FIX  |
| `wendigo`          |  7  | 吹雪の悪霊                   | **Evil Ghost of the Blizzard**        | 「霊」=`Ghost`                      | FIX  |
| `employee`         |  2  | 真面目な使用人               | **Diligent Servant**                  | —                                   | FIX  |
| `detective`        |  6  | 復讐に燃える捜査官           | **Vengeful Investigator**             | —                                   | FIX  |
| `berserkir`        |  1  | アグニカの信奉者             | **Devotee of Agnica**                 | —                                   | FIX  |
| `mjolnir`          |  2  | 雷神の鎚                     | **Hammer of the Thunder God**         | —                                   | FIX  |
| `monument`         |  7  | 封魔の楔                     | **Evil-Sealing Wedge**                | `Demon` 不使用へ修正                | FIX  |
| `colossus`         |  7  | 英雄の巨像                   | **Colossus of the Hero**              | —                                   | FIX  |
| `laser`            |  0  | 航空支援                     | **Air Support**                       | —                                   | FIX  |
| `gunship`          |  6  | アサルト・ガンシップ         | **Assault Gunship**                   | —                                   | FIX  |
| `royalguard`       |  4  | 帝国近衛兵                   | **Imperial Royal Guard**              | —                                   | FIX  |
| `lightning`        |  0  | 雷撃                         | **Lightning Strike**                  | —                                   | FIX  |
| `shielder`         |  4  | アラモスの盾持ち             | **Alamos Shieldbearer**               | —                                   | FIX  |
| `ameba`            |  2  | ルミナス・アメーバ           | **Luminous Amoeba**                   | —                                   | FIX  |
| `marimo`           |  7  | 光る毬藻                     | **Glowing Marimo**                    | —                                   | FIX  |
| `gorilla`          |  4  | ゴリラの族長                 | **Gorilla Chieftain**                 | —                                   | FIX  |
| `rage`             |  0  | レイジ                       | **Rage**                              | —                                   | FIX  |
| `warriormonk`      |  3  | 残光の守護者                 | **Guardian of Afterglow**             | —                                   | FIX  |
| `goblet`           |  0  | 聖なるゴブレット             | **Holy Goblet**                       | —                                   | FIX  |
| `ghost`            |  3  | 狩人の霊                     | **Hunter's Ghost**                    | 「霊」=`Ghost`                      | FIX  |
| `lantern`          |  1  | 魂の道しるべ                 | **Soul Guidepost**                    | —                                   | FIX  |
| `oblivious`        |  4  | 忘却術師                     | **Oblivion Mage**                     | —                                   | FIX  |
| `countermagic`     |  0  | カウンターマジック           | **Countermagic**                      | —                                   | FIX  |
| `kappa`            |  2  | 水面の潜入者                 | **Surface Infiltrator**               | —                                   | FIX  |
| `tomb`             |  7  | 怨念の首塚                   | **Head Mound of Grudges**             | —                                   | FIX  |
| `jackal`           |  3  | 吠えるジャッカル             | **Howling Jackal**                    | —                                   | FIX  |
| `predator`         |  5  | クロコダイル                 | **Crocodile**                         | —                                   | FIX  |
| `raid`             |  0  | 保安局の襲撃                 | **Security Bureau Raid**              | —                                   | FIX  |
| `sisters`          |  0  | シスターズ                   | **Sisters**                           | —                                   | FIX  |
| `maiden`           |  3  | 聖火の女祭司                 | **Priestess of the Sacred Flame**     | —                                   | FIX  |
| `gleipnir`         |  2  | マグマの鎖                   | **Magma Chains**                      | —                                   | FIX  |
| `tombrobber`       |  1  | 不運な盗掘者                 | **Unlucky Tomb Raider**               | —                                   | FIX  |
| `orthrus`          |  4  | 焦土の開拓者                 | **Scorched-Earth Pioneer**            | —                                   | FIX  |
| `firstlight`       |  0  | ファースト・ライト           | **First Light**                       | —                                   | FIX  |
| `mimic`            |  4  | ミミック                     | **Mimic**                             | —                                   | FIX  |

---

## Batch 2-5（最終バッチ）: レアリティ ★1 Bronze（残り全 62 枚）

- **ステータス**: **`FIX 済み（62 / 62）`** — 🎉 **全 362 / 362 枚 FIX 完了**

| ID               |  P  | 日本語名               | 公式英訳                    | 備考                              | 状態 |
| :--------------- | :-: | :--------------------- | :-------------------------- | :-------------------------------- | :--: |
| `mantis`         |  4  | 旧式マンティス         | **Old-Model Mantis**        | —                                 | FIX  |
| `titan`          |  8  | 旧式タイタン           | **Old-Model Titan**         | —                                 | FIX  |
| `cyberman`       |  7  | ライオット・キーパー   | **Riot Keeper**             | —                                 | FIX  |
| `mechanic`       |  4  | ダクト街の技師         | **Duct-Town Mechanic**      | 女性・中立表現                    | FIX  |
| `lizardman`      |  4  | 竜人族の斥候           | **Dragonkin Scout**         | —                                 | FIX  |
| `goblin`         |  6  | ゴブリンの司令官       | **Goblin Commander**        | —                                 | FIX  |
| `twister`        |  7  | 竜巻                   | **Tornado**                 | —                                 | FIX  |
| `dancer`         |  2  | 魅惑の踊り子           | **Alluring Dancer**         | 女性・中立表現                    | FIX  |
| `commander`      |  3  | 前線の司令官           | **Frontline Commander**     | —                                 | FIX  |
| `nobleknight`    |  3  | 従者持ちの騎士         | **Knight with Squire**      | —                                 | FIX  |
| `lightpaladin`   |  5  | 光の聖騎士             | **Light Paladin**           | —                                 | FIX  |
| `hero`           |  4  | 若き勇士               | **Young Hero**              | 女性・中立表現                    | FIX  |
| `jellyfish`      |  4  | 発光するクラゲ         | **Glowing Jellyfish**       | —                                 | FIX  |
| `fish`           |  6  | 魚群の壁               | **Wall of Fish**            | —                                 | FIX  |
| `eye`            |  4  | 虚無の目覚め           | **Awakening of the Void**   | —                                 | FIX  |
| `slime`          |  5  | 這い寄るスライム       | **Creeping Slime**          | —                                 | FIX  |
| `bard`           |  2  | 陽気な歌うたい         | **Cheerful Singer**         | —                                 | FIX  |
| `charger`        |  2  | 虹ハチドリ             | **Rainbow Hummingbird**     | —                                 | FIX  |
| `pray`           |  0  | 森の祈り               | **Prayer of the Forest**    | —                                 | FIX  |
| `bear`           |  3  | 森の恐怖               | **Terror of the Forest**    | —                                 | FIX  |
| `incinerator`    |  4  | インシネレーター       | **Incinerator**             | —                                 | FIX  |
| `instructor`     |  4  | 熱心な教導師           | **Zealous Instructor**      | —                                 | FIX  |
| `flak`           |  7  | ミスリルの高射砲       | **Mithril Flak Cannon**     | —                                 | FIX  |
| `charity`        |  3  | 慈愛                   | **Charity**                 | —                                 | FIX  |
| `shade`          |  4  | 墓の亡霊               | **Grave Ghost**             | 「霊」=`Ghost`                    | FIX  |
| `prisoner`       |  6  | 鉄面の監獄破り         | **Iron-Masked Jailbreaker** | —                                 | FIX  |
| `franken`        |  8  | オールドヘイヴンの怪物 | **Monster of Oldhaven**     | —                                 | FIX  |
| `necromancer`    |  1  | ヴィス・ガルドの背教者 | **Apostate of Vis Gard**    | —                                 | FIX  |
| `beginnermagic`  |  0  | 初級魔術               | **Novice Magic**            | —                                 | FIX  |
| `shapeshifter`   |  4  | 変身魔導士             | **Shapeshifting Mage**      | —                                 | FIX  |
| `dragonfire`     |  0  | ドラゴンファイア       | **Dragonfire**              | —                                 | FIX  |
| `mage`           |  1  | 未熟な拡散魔導士       | **Novice Spread Mage**      | —                                 | FIX  |
| `ninja`          |  4  | 忍者                   | **Ninja**                   | —                                 | FIX  |
| `ogre`           |  7  | 鬼                     | **Oni**                     | —                                 | FIX  |
| `tengu`          |  4  | 武芸の師範             | **Martial Arts Master**     | —                                 | FIX  |
| `omyouji`        |  4  | 漆黒の除霊師           | **Jet-Black Exorcist**      | 女性・中立表現                    | FIX  |
| `vulture`        |  4  | 屍肉漁り               | **Carrion Scavenger**       | —                                 | FIX  |
| `drifter`        |  4  | アッシュランドの放浪者 | **Ashland Drifter**         | —                                 | FIX  |
| `treasurehunter` |  5  | アッシュランドの冒険家 | **Ashland Adventurer**      | —                                 | FIX  |
| `mummy`          |  4  | 王墓の番人             | **Royal Tomb Warden**       | —                                 | FIX  |
| `voidbraver`     |  2  | ホロウ・ブレイバー     | **Hollow Braver**           | —                                 | FIX  |
| `voidcleric`     |  3  | ホロウ・クレリック     | **Hollow Cleric**           | —                                 | FIX  |
| `voidsniper`     |  2  | ホロウ・スナイパー     | **Hollow Sniper**           | —                                 | FIX  |
| `voidcommander`  |  3  | ホロウ・コマンダー     | **Hollow Commander**        | —                                 | FIX  |
| `harpy`          |  4  | 荒ぶるハーピー         | **Raging Harpy**            | —                                 | FIX  |
| `curtain`        | 10  | ブラッド・カーテン     | **Blood Curtain**           | —                                 | FIX  |
| `siren`          |  2  | 幻惑の歌姫             | **Bewitching Songstress**   | 女性表現                          | FIX  |
| `baphomet`       |  7  | 集会の主               | **Lord of the Sabbath**     | —                                 | FIX  |
| `skeleton`       |  3  | スケルトン・ソルジャー | **Skeleton Soldier**        | —                                 | FIX  |
| `enchanter`      |  3  | ダーク・エンチャンター | **Dark Enchanter**          | —                                 | FIX  |
| `cultist`        |  4  | 紫煙のカルティスト     | **Purple-Smoke Cultist**    | —                                 | FIX  |
| `metalworker`    |  4  | 教団の職工             | **Cult Artisan**            | —                                 | FIX  |
| `largemouth`     |  6  | 肉裂き大口             | **Flesh-Tearing Maw**       | —                                 | FIX  |
| `fly`            |  1  | 死蠅の大群             | **Swarm of Corpse Flies**   | —                                 | FIX  |
| `hand`           |  2  | 悪魔の手               | **Demon Hand**              | 悪魔系のため `Demon` 使用         | FIX  |
| `devil`          |  2  | 地獄の放火魔           | **Hellish Arsonist**        | —                                 | FIX  |
| `liberator`      |  4  | 革命派の解放者         | **Revolutionary Liberator** | —                                 | FIX  |
| `scrapper`       |  8  | 暴走する解体者         | **Rampaging Scrapper**      | —                                 | FIX  |
| `dwarf`          |  4  | 熟練の鍛冶師           | **Master Blacksmith**       | —                                 | FIX  |
| `fenrir`         |  4  | 炎の魔狼               | **Flame Direwolf**          | 非デーモン系のため `Demon` 不使用 | FIX  |
| `follower`       |  3  | 教団の残党             | **Cult Remnant**            | —                                 | FIX  |
| `adventchampion` |  7  | 奈落のチャンピオン     | **Champion of the Abyss**   | —                                 | FIX  |
