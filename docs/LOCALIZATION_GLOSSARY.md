# Mini Card Battle (LANE DEFENDERS) ローカライズ用語集・ネーミング正本

本ドキュメントは、英語版展開における**基本ゲーム用語・キャラクター名・スキン名・リーダースキル名・能力（スキル／状態異常）名・カード名**の公式英訳を管理する唯一の信頼源（SSOT）です。

- **ステータス**: **`Batch 1・Batch 2（全 362 枚）FIX 済み`**（カード名正本は [LOCALIZATION_GLOSSARY_CARDS.md](./LOCALIZATION_GLOSSARY_CARDS.md)）
- **方針**: 直訳ではなく、TCG としての**世界観・響きの良さ・分かりやすさ・カード上での収まり**を重視して統一しています。

---

## 1. ゲーム基本用語（Core Game Terms）

バトルルール・UI・スキル説明文全体で一字一句統一する中核用語です。

| カテゴリ       | 日本語                                           | 公式英訳                                                                           | 備考・厳守ルール                                                                                                                                        | 状態 |
| :------------- | :----------------------------------------------- | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :--: |
| **最重要区別** | **召喚**（制約あり・召喚時発動）                 | **Summon**                                                                         | 手札プレイ・召喚系スキル共通                                                                                                                            | FIX  |
| **最重要区別** | **配置**（制約無視・召喚時なし）                 | **Place**                                                                          | 復活・使役・トークン配置等                                                                                                                              | FIX  |
| 盤面           | レーン（左 / 中央 / 右）                         | **Lane** (Left / Center / Right)                                                   | タイトル `LANE DEFENDERS` と統一                                                                                                                        | FIX  |
| 盤面           | 場 / 盤面                                        | **Board**                                                                          | —                                                                                                                                                       | FIX  |
| ゾーン         | 手札 / デッキ / 墓地                             | **Hand** / **Deck** / **Graveyard**                                                | —                                                                                                                                                       | FIX  |
| 数値           | パワー / HP / SP                                 | **Power** / **HP** / **SP**                                                        | 略記: `PWR` または `P`                                                                                                                                  | FIX  |
| カード種別     | トークン                                         | **Token**                                                                          | —                                                                                                                                                       | FIX  |
| 進行           | 先攻 / 後攻                                      | **1st** / **2nd**                                                                  | 先攻/後攻演出カード・UI基本表記                                                                                                                         | FIX  |
| 進行           | ターン開始時 / 召喚時 / 破壊時 / 攻撃時 / 戦闘時 | **Start of Turn** / **On Summon** / **On Destroy** / **On Attack** / **In Combat** | スキル説明の統一フォーマット                                                                                                                            | FIX  |
| 特殊状態       | 封印（レーン）                                   | **Sealed**                                                                         | 召喚・配置・移動不可                                                                                                                                    | FIX  |
| 特殊状態       | 装備中                                           | **Equipped**                                                                       | カード左上の装備バッジ                                                                                                                                  | FIX  |
| 必殺技         | リーダースキル                                   | **Leader Skill**                                                                   | —                                                                                                                                                       | FIX  |
| レアリティ     | ★1 / ★2 / ★3 / ★4                                | **Bronze** / **Silver** / **Gold** / **Legend**                                    | パック排出・フィルター表記と統一                                                                                                                        | FIX  |
| カード仕様     | プレミアム / シャイン                            | **Premium** / **Shine**                                                            | —                                                                                                                                                       | FIX  |
| **キーワード** | **「傭兵」**（対象 4 枚）                        | **Mercenary**                                                                      | **対象厳守**: 内部タグ/ID 判定へ移行し、対象 4 枚のみに `Mercenary` を付与                                                                              | FIX  |
| **キーワード** | **「精霊」**（対象 6 枚）                        | **Elemental**                                                                      | **対象厳守**: 日本語版と対象が絶対に変わらないよう内部タグ/ID 判定へ移行し、対象 6 枚のみに `Elemental` を使用（非対象カードに `Elemental` を混ぜない） | FIX  |

---

## 2. キャラクター名（全 17 名 ＋ 別名義スキン 2 名）

| ID            | 日本語名                | 公式英訳（フルネーム）             | 名前のみ  | 備考                        | 状態 |
| :------------ | :---------------------- | :--------------------------------- | :-------- | :-------------------------- | :--: |
| `android`     | 機動戦姫 アイギス       | **Aegis, Tactical Maiden**         | Aegis     | —                           | FIX  |
| `dragon`      | 焔竜姫 イグニス         | **Ignis, Blazing Dragon Princess** | Ignis     | —                           | FIX  |
| `knight`      | 聖騎士 セレスティア     | **Celestia, Holy Knight**          | Celestia  | —                           | FIX  |
| `cthulhu`     | 深淵の呼び声 ナイア     | **Nyar, Call of the Abyss**        | Nyar      | —                           | FIX  |
| `elf`         | 流浪の射手 リナ         | **Lina, Wandering Archer**         | Lina      | —                           | FIX  |
| `cleric`      | 狂信の聖職者 エリシア   | **Elysia, Fanatic Cleric**         | Elysia    | —                           | FIX  |
| `devilhunter` | 悪魔狩り マリア         | **Maria, Devil Hunter**            | Maria     | —                           | FIX  |
| `witch`       | 時駆けの魔女 クロエ     | **Chloe, Chronowitch**             | Chloe     | —                           | FIX  |
| `oni`         | 鬼血の陰陽師 カグラ     | **Kagura, Oni-Blood Onmyoji**      | Kagura    | —                           | FIX  |
| `priest`      | 王墓の守護者 ネフティ   | **Nephty, Royal Tomb Guardian**    | Nephty    | —                           | FIX  |
| `automata`    | 廃鉄の声 マキナ         | **Machina, Voice of Scrap**        | Machina   | —                           | FIX  |
| `valkyria`    | 紅蓮の翼 アンジェ       | **Ange, Crimson Wings**            | Ange      | —                           | FIX  |
| `daughter`    | 魔皇女 ベルカ           | **Belka, Demon Princess**          | Belka     | —                           | FIX  |
| `void`        | 虚空の騎士 ゼノン       | **Xenon, Knight of the Void**      | Xenon     | —                           | FIX  |
| `succubus`    | 隷属の女王 ヴィオラ     | **Viola, Queen of Servitude**      | Viola     | —                           | FIX  |
| `warlock`     | 闇の総帥 バルタザール   | **Balthazar, Dark Overlord**       | Balthazar | —                           | FIX  |
| `satan`       | 魔王 サタン             | **Satan, Demon Lord**              | Satan     | —                           | FIX  |
| _(skin)_      | ギルドの暗殺者 レダ     | **Leda, Guild Assassin**           | Leda      | `knight` 暗殺者スキン別名義 | FIX  |
| _(skin)_      | 蒼穹の審判者 アストレア | **Astrea, Azure Arbiter**          | Astrea    | `cleric` 審判者スキン別名義 | FIX  |

---

## 3. スキン名（全 38 種）

### スキンカテゴリ

- `summer`（水着）→ **Summer** (`FIX`)
- `school`（学園）→ **School** (`FIX`)
- `high`（高難易度）→ **Awakened** (`FIX`)
- `assassin`（暗殺者）→ **Assassin** (`FIX`)
- `empress`（審判者）→ **Arbiter** (`FIX`)

### 水着スキン（`summer` / Summer）

| キャラID      | 日本語スキン名               | 公式英訳                     | 状態 |
| :------------ | :--------------------------- | :--------------------------- | :--: |
| `android`     | 水陸両用装備                 | **Amphibious Gear**          | FIX  |
| `dragon`      | 真夏の焔竜姫                 | **Midsummer Flame Princess** | FIX  |
| `knight`      | 波打ち際の騎士               | **Shoreline Knight**         | FIX  |
| `cthulhu`     | 深海のサマースイム           | **Abyssal Summer Swim**      | FIX  |
| `elf`         | 水辺の流浪者                 | **Seaside Wanderer**         | FIX  |
| `cleric`      | 背徳のサマーバカンス         | **Sinful Summer Vacation**   | FIX  |
| `devilhunter` | 渚の悪魔狩り                 | **Beachside Devil Hunter**   | FIX  |
| `witch`       | 不機嫌なサマー・グリモワール | **Grumpy Summer Grimoire**   | FIX  |
| `oni`         | 涼み鬼の波打ち肌             | **Wave-Cooled Oni**          | FIX  |
| `priest`      | 墓守の休息                   | **Tombkeeper's Respite**     | FIX  |
| `automata`    | ウェイブライダー             | **Wave Rider**               | FIX  |
| `valkyria`    | 戦乙女の夏季休暇             | **Valkyrie's Summer Leave**  | FIX  |
| `daughter`    | 常夏の魔皇女                 | **Tropical Demon Princess**  | FIX  |

### 学園スキン（`school` / School）

| キャラID      | 日本語スキン名           | 公式英訳                        | 状態 |
| :------------ | :----------------------- | :------------------------------ | :--: |
| `android`     | 献身的な後輩             | **Devoted Underclassman**       | FIX  |
| `dragon`      | 放課後ディストーション   | **After-School Distortion**     | FIX  |
| `knight`      | 必勝の剣道部主将         | **Invincible Kendo Captain**    | FIX  |
| `cthulhu`     | 妖しきオカ研部長         | **Eerie Occult Club President** | FIX  |
| `elf`         | 癒しの飼育委員           | **Gentle Animal Keeper**        | FIX  |
| `cleric`      | 恐怖の特別指導           | **Dreaded Special Detention**   | FIX  |
| `devilhunter` | 孤高のスケバン           | **Lone Delinquent Queen**       | FIX  |
| `witch`       | 気怠げな親友の妹         | **Listless Little Sister**      | FIX  |
| `oni`         | 鬼の風紀委員             | **Oni Prefect**                 | FIX  |
| `priest`      | ミステリアスな留学生     | **Mysterious Exchange Student** | FIX  |
| `automata`    | 喧嘩腰なライバル         | **Combative Rival**             | FIX  |
| `valkyria`    | 陸上部のエース           | **Track Club Ace**              | FIX  |
| `daughter`    | 距離感ゼロのクラスメイト | **No-Boundaries Classmate**     | FIX  |

### 高難易度・専用スキン（`high` / `assassin` / `empress`）

| 種類 / キャラID        | 日本語スキン名       | 公式英訳                         | 備考               | 状態 |
| :--------------------- | :------------------- | :------------------------------- | :----------------- | :--: |
| `high` / `android`     | フルアーマーユニット | **Full Armor Unit**              | —                  | FIX  |
| `high` / `dragon`      | 熱砂の客人           | **Guest of the Burning Sands**   | —                  | FIX  |
| `high` / `knight`      | 暗黒騎士             | **Dark Knight**                  | —                  | FIX  |
| `high` / `cthulhu`     | 魔界の征服者         | **Conqueror of the Demon Realm** | —                  | FIX  |
| `high` / `elf`         | リナ&ヴォイテク      | **Lina & Wojtek**                | —                  | FIX  |
| `high` / `cleric`      | 断罪の執行者         | **Executioner of Condemnation**  | —                  | FIX  |
| `high` / `devilhunter` | ゴーストライダー     | **Ghost Rider**                  | —                  | FIX  |
| `high` / `witch`       | 時空の探索者         | **Spacetime Seeker**             | —                  | FIX  |
| `high` / `oni`         | 紅月ノ狂鬼           | **Crimson Moon Berserker**       | —                  | FIX  |
| `high` / `priest`      | 前世の記憶           | **Memories of a Past Life**      | —                  | FIX  |
| `assassin` / `knight`  | ギルドの暗殺者       | **Guild Assassin**               | キャラ名: `Leda`   | FIX  |
| `empress` / `cleric`   | 蒼穹の審判者         | **Arbiter of the Azure**         | キャラ名: `Astrea` | FIX  |

---

## 4. リーダースキル名（全 32 種）

| ID                      | 日本語名           | SP  | 公式英訳                     | 状態 |
| :---------------------- | :----------------- | :-: | :--------------------------- | :--: |
| `annihilation`          | 殲滅光線           |  4  | **Annihilation Ray**         | FIX  |
| `dragon_summon`         | 竜王の降臨         |  4  | **Dragon Lord's Descent**    | FIX  |
| `holy_march`            | 聖なる進軍         |  5  | **Holy March**               | FIX  |
| `death_target`          | 死の標的           |  5  | **Mark of Death**            | FIX  |
| `abyss_ritual`          | 深淵の儀式         |  3  | **Abyssal Ritual**           | FIX  |
| `targeted_destruction`  | 星墜ちの矢         |  4  | **Starfall Arrow**           | FIX  |
| `god_flame`             | 神炎の審判         |  4  | **Divine Flame Judgment**    | FIX  |
| `astral_order`          | 星界の秩序         |  4  | **Astral Order**             | FIX  |
| `devilhunter_resurrect` | 棺の解放           |  4  | **Unseal the Coffin**        | FIX  |
| `time_stop`             | 因果律の掌握       |  6  | **Grasp of Causality**       | FIX  |
| `seal_lanes`            | 急急如律令         |  5  | **Kyukyu Nyoritsuryo**       | FIX  |
| `tomb_guard`            | 王墓の呪縛         |  3  | **Curse of the Royal Tomb**  | FIX  |
| `void_purge`            | ゼロの理           |  4  | **Law of Zero**              | FIX  |
| `viola_domination`      | 服従の刻印         |  5  | **Brand of Servitude**       | FIX  |
| `warlock_place_daemons` | 魔宴の儀           |  5  | **Rite of the Demon Feast**  | FIX  |
| `satan_avatar`          | 魔王の化身         |  6  | **Avatar of the Demon Lord** | FIX  |
| `iron_march`            | 鉄の行進           |  3  | **Iron March**               | FIX  |
| `valkyria_guard`        | 戦乙女の加護       |  4  | **Valkyrie's Grace**         | FIX  |
| `daemon_call`           | 次元斬             |  5  | **Dimension Slash**          | FIX  |
| `android_high_volley`   | 一斉射撃           |  3  | **Full Salvo**               | FIX  |
| `dragon_high_ritual`    | 焦熱のプレリュード |  3  | **Scorching Prelude**        | FIX  |
| `evil_march`            | 暗黒の軍勢         |  3  | **Dark Legion**              | FIX  |
| `otherworld_gate`       | 異界の扉           |  3  | **Otherworld Gate**          | FIX  |
| `elf_polarbear_combo`   | 連携攻撃           |  2  | **Coordinated Strike**       | FIX  |
| `condemnation`          | ギロチンクロス     |  3  | **Guillotine Cross**         | FIX  |
| `overdrive`             | オーバードライブ   |  3  | **Overdrive**                | FIX  |
| `world_reconstruct`     | 世界の再構築       |  3  | **World Reconstruction**     | FIX  |
| `night_parade`          | 百鬼夜行           |  3  | **Hyakki Yagyo**             | FIX  |
| `death_judgment`        | 死者の審判         |  3  | **Judgment of the Dead**     | FIX  |
| `last_battalion`        | ラスト・バタリオン |  3  | **Last Battalion**           | FIX  |
| `ragnarok`              | ラグナロク         |  4  | **Ragnarok**                 | FIX  |
| `demonic_call`          | 万魔の招来         |  5  | **Pandemonium Call**         | FIX  |

---

## 5. 状態異常（全 5 種）

| ID               | アイコン | 日本語名 | 公式英訳         | 効果概要                             | 状態 |
| :--------------- | :------: | :------- | :--------------- | :----------------------------------- | :--: |
| `valkyria_guard` |    🔆    | 加護     | **Grace**        | 全ダメージ無効・破壊不可             | FIX  |
| `invincible`     |    🌟    | 無敵     | **Invincible**   | 戦闘ダメージを受けない               | FIX  |
| `stun`           |    💫    | スタン   | **Stun**         | 攻撃不可・戦闘ダメージを与えられない | FIX  |
| `cant_attack`    |    —     | 攻撃不能 | **Can't Attack** | 攻撃を行えない                       | FIX  |
| `corrosion`      |    💀    | 腐食     | **Corrosion**    | ターン開始時パワー減少               | FIX  |

---

## 6. 能力（スキル）名（全 116 種）

### A. 戦闘・攻撃・ダメージ系（20 種）

| ID              | アイコン | 日本語名 | 公式英訳          | カード上バッジ短縮 / 備考   | 状態 |
| :-------------- | :------: | :------- | :---------------- | :-------------------------- | :--: |
| `none`          |    —     | 通常     | **Normal**        | —                           | FIX  |
| `quick`         |    🐆    | 速攻     | **Haste**         | —                           | FIX  |
| `deadly`        |    ☠️    | 必殺     | **Deadly**        | —                           | FIX  |
| `double_strike` |    ⚔️    | 連撃     | **Double Strike** | バッジ短縮: **`2x Strike`** | FIX  |
| `pierce`        |    🔱    | 貫通     | **Pierce**        | —                           | FIX  |
| `cleave`        |    🧹    | 一掃     | **Cleave**        | —                           | FIX  |
| `snipe`         |    🎯    | 狙撃     | **Snipe**         | —                           | FIX  |
| `spread`        |    ☄️    | 拡散     | **Spread**        | —                           | FIX  |
| `artillery`     |    💥    | 砲撃     | **Barrage**       | —                           | FIX  |
| `decree`        |    🔔    | 宣告     | **Decree**        | —                           | FIX  |
| `intercept`     |    👁     | 迎撃     | **Intercept**     | —                           | FIX  |
| `berserk`       |    💢    | 狂乱     | **Berserk**       | —                           | FIX  |
| `brutal`        |    🌪️    | 暴虐     | **Brutal**        | —                           | FIX  |
| `explode`       |    💣    | 誘爆     | **Detonate**      | —                           | FIX  |
| `fate`          |    🎲    | 運命     | **Fate**          | —                           | FIX  |
| `absorb`        |    💖    | 吸収     | **Drain**         | —                           | FIX  |
| `heal`          |    💚    | 回復     | **Heal**          | —                           | FIX  |
| `sacrifice`     |    🩸    | 代償     | **Sacrifice**     | —                           | FIX  |
| `contract`      |    📜    | 契約     | **Pact**          | —                           | FIX  |
| `toxic`         |    🧪    | 有毒     | **Venom**         | —                           | FIX  |

### B. 防御・耐久・肩代わり・移動・状態付与系（20 種）

| ID           | アイコン | 日本語名 | 公式英訳      | カード上バッジ短縮 / 備考 | 状態 |
| :----------- | :------: | :------- | :------------ | :------------------------ | :--: |
| `defender`   |    🧱    | 防御     | **Defender**  | —                         | FIX  |
| `sturdy`     |    ⛰     | 頑丈     | **Sturdy**    | —                         | FIX  |
| `guardian`   |    🛡️    | 守護     | **Guardian**  | —                         | FIX  |
| `substitute` |    🪵    | 身替     | **Scapegoat** | —                         | FIX  |
| `reflect`    |    ↩️    | 反射     | **Reflect**   | —                         | FIX  |
| `possession` |    💞    | 憑依     | **Possess**   | —                         | FIX  |
| `immune`     |    🚫    | 無効     | **Immune**    | —                         | FIX  |
| `dodge`      |    🪶    | 回避     | **Dodge**     | —                         | FIX  |
| `stealth`    |    👣    | 潜伏     | **Stealth**   | —                         | FIX  |
| `protection` |    🪽    | 保護     | **Protect**   | —                         | FIX  |
| `phase`      |    🌫️    | 位相     | **Phase**     | —                         | FIX  |
| `bind`       |    🕸️    | 拘束     | **Bind**      | —                         | FIX  |
| `freeze`     |    ❄️    | 凍結     | **Freeze**    | —                         | FIX  |
| `standby`    |    ⏳    | 待機     | **Standby**   | —                         | FIX  |
| `startup`    |    🏍     | 起動     | **Ignite**    | —                         | FIX  |
| `unleash`    |    ⛓️‍💥    | 解放     | **Unleash**   | —                         | FIX  |
| `move`       |    🏃    | 移動     | **Shift**     | —                         | FIX  |
| `teleport`   |    🎩    | 神出     | **Teleport**  | —                         | FIX  |
| `seal`       |    🛑    | 結界     | **Seal**      | —                         | FIX  |
| `dominate`   |    🧠    | 支配     | **Dominate**  | —                         | FIX  |

### C. パワー増減・強化・弱体・変身・無効化系（21 種）

| ID             | アイコン | 日本語名 | 公式英訳       | カード上バッジ短縮 / 備考                           | 状態 |
| :------------- | :------: | :------- | :------------- | :-------------------------------------------------- | :--: |
| `buff`         |    🔼    | 強化     | **Boost**      | —                                                   | FIX  |
| `support`      |    🚩    | 援護     | **Support**    | —                                                   | FIX  |
| `inspire`      |    🎺    | 鼓舞     | **Inspire**    | —                                                   | FIX  |
| `bless`        |    🕯️    | 祝福     | **Bless**      | —                                                   | FIX  |
| `growth`       |    🌱    | 成長     | **Growth**     | —                                                   | FIX  |
| `soul_bind`    |    ⛓️    | 魂縛     | **Soulbind**   | —                                                   | FIX  |
| `retaliate`    |    🔥    | 報復     | **Vengeance**  | —                                                   | FIX  |
| `lone_wolf`    |    🐺    | 単騎     | **Lone Wolf**  | —                                                   | FIX  |
| `hero`         |    🏆    | 英雄     | **Heroic**     | —                                                   | FIX  |
| `adversity`    |    🥀    | 逆境     | **Adversity**  | —                                                   | FIX  |
| `portent`      |    🔪    | 凶兆     | **Portent**    | —                                                   | FIX  |
| `invade`       |    🛸    | 侵略     | **Invade**     | —                                                   | FIX  |
| `replicate`    |    👯    | 複製     | **Replicate**  | —                                                   | FIX  |
| `double_power` |    ⏫    | 倍化     | **Double**     | —                                                   | FIX  |
| `decay`        |    ⏬    | 減衰     | **Decay**      | —                                                   | FIX  |
| `metamorph`    |    ❓    | 変幻     | **Shapeshift** | バッジ短縮: `Shape`（TODO: 内部ID将来リネーム予定） | FIX  |
| `petrify`      |    🗿    | 石化     | **Petrify**    | —                                                   | FIX  |
| `silence`      |    🫧    | 忘却     | **Silence**    | 正面 1 体の全能力無効                               | FIX  |
| `oblivion`     |    ⚪    | 沈黙     | **Oblivion**   | お互いの場全体の能力無効                            | FIX  |
| `grant`        |    🪬    | 付与     | **Grant**      | —                                                   | FIX  |
| `all_forms`    |    🎭    | 万相     | **Omniform**   | —                                                   | FIX  |

### D. 召喚・配置・トークン・合体・装備系（22 種）

| ID                | アイコン | 日本語名   | 公式英訳                  | カード上バッジ短縮 / 備考                                                              | 状態 |
| :---------------- | :------: | :--------- | :------------------------ | :------------------------------------------------------------------------------------- | :--: |
| `summon`          |    📢    | 召喚       | **Summon**                | —                                                                                      | FIX  |
| `assemble`        |    📣    | 召集       | **Assemble**              | —                                                                                      | FIX  |
| `call`            |    📯    | 号令       | **Rally**                 | —                                                                                      | FIX  |
| `invoke`          |    🔯    | 招来       | **Invoke**                | —                                                                                      | FIX  |
| `evolve`          |    🌟    | 進化       | **Evolve**                | 特殊デッキから「覚醒」素材一致カードを召喚                                             | FIX  |
| `trigger`         |    ⚡    | 誘発       | **Trigger**               | —                                                                                      | FIX  |
| `madness`         |    🦠    | 狂気       | **Madness**               | —                                                                                      | FIX  |
| `reanimate`       |    👻    | 反魂       | **Reanimate**             | —                                                                                      | FIX  |
| `forge`           |    ⚒️    | 鍛造       | **Forge**                 | —                                                                                      | FIX  |
| `resurrect`       |    ⚰️    | 復活       | **Resurrect**             | —                                                                                      | FIX  |
| `puppet`          |    🧵    | 傀儡       | **Puppet**                | —                                                                                      | FIX  |
| `clone`           |    👥    | 分身       | **Clone**                 | —                                                                                      | FIX  |
| `split`           |    🐙    | 分裂       | **Split**                 | —                                                                                      | FIX  |
| `servant`         |    ✨    | 使役       | **Servant**               | —                                                                                      | FIX  |
| `ambush`          |    ✨    | 奇襲       | **Ambush**                | —                                                                                      | FIX  |
| `awake`           |    💎    | 変身       | **Transform**             | バッジ短縮: `Transf`（TODO: 内部ID将来リネーム予定）                                   | FIX  |
| `awake_legendary` |    💎    | 変身(伝説) | **Transform (Legendary)** | `legendary` に合わせて統一（バッジ短縮: `Transf(L)` 等、TODO: 内部ID将来リネーム予定） | FIX  |
| `equip`           |    🗡️    | 装備       | **Equip**                 | —                                                                                      | FIX  |
| `arm_self`        |    🦾    | 武装       | **Arm**                   | —                                                                                      | FIX  |
| `dispel`          |    🔓    | 解除       | **Dispel**                | —                                                                                      | FIX  |
| `union`           |    🔗    | 合体       | **Union**                 | —                                                                                      | FIX  |
| `reinforce`       |    🪖    | 増援       | **Reinforce**             | —                                                                                      | FIX  |

### E. 召喚制約・特殊条件・破壊系（13 種）

| ID           | アイコン | 日本語名 | 公式英訳       | カード上バッジ短縮 / 備考                | 状態 |
| :----------- | :------: | :------- | :------------- | :--------------------------------------- | :--: |
| `legendary`  |    👑    | 伝説     | **Legendary**  | レアリティ `Legend` と綺麗に区別         | FIX  |
| `left_wing`  |    🪽    | 左翼     | **Left Wing**  | バッジ短縮: `L.Wing`                     | FIX  |
| `right_wing` |    🪽    | 右翼     | **Right Wing** | バッジ短縮: `R.Wing`                     | FIX  |
| `takeover`   |    🦖    | 生贄     | **Tribute**    | —                                        | FIX  |
| `challenge`  |    🥋    | 挑戦     | **Challenge**  | —                                        | FIX  |
| `apex`       |    ☀️    | 頂点     | **Apex**       | —                                        | FIX  |
| `advent`     |    🏛️    | 降臨     | **Advent**     | —                                        | FIX  |
| `awakening`  |    💎    | 覚醒     | **Awaken**     | 特殊デッキ専用制約＋進化時の素材条件統合 | FIX  |
| `supremacy`  |    🐉    | 覇道     | **Supremacy**  | —                                        | FIX  |
| `crush`      |    🔨    | 粉砕     | **Crush**      | —                                        | FIX  |
| `treason`    |    👑    | 反逆     | **Treason**    | —                                        | FIX  |
| `cull`       |    🫳    | 選別     | **Cull**       | —                                        | FIX  |
| `execute`    |    🪓    | 処刑     | **Execute**    | —                                        | FIX  |

### F. 手札・デッキ・墓地・SP・ターン・常在・虚空連動系（24 種）

| ID             | アイコン | 日本語名 | 公式英訳         | カード上バッジ短縮 / 備考 | 状態 |
| :------------- | :------: | :------- | :--------------- | :------------------------ | :--: |
| `draw`         |    🃏    | 入替     | **Draw**         | —                         | FIX  |
| `explore`      |    🗺️    | 探索     | **Explore**      | —                         | FIX  |
| `salvage`      |    🧲    | 回収     | **Salvage**      | —                         | FIX  |
| `shuffle`      |    🃏    | 攪乱     | **Shuffle**      | —                         | FIX  |
| `samsara`      |    🔄    | 輪廻     | **Samsara**      | —                         | FIX  |
| `morph`        |    🌀    | 変化     | **Morph**        | —                         | FIX  |
| `extort`       |    💰    | 簒奪     | **Extort**       | —                         | FIX  |
| `convert`      |    ⚖     | 対価     | **Convert**      | —                         | FIX  |
| `loss`         |    🕳️    | 喪失     | **Loss**         | —                         | FIX  |
| `burial`       |    ⚱️    | 埋葬     | **Burial**       | —                         | FIX  |
| `recurse`      |    ♻️    | 再帰     | **Recurse**      | —                         | FIX  |
| `charge`       |    🔋    | 充填     | **Charge**       | —                         | FIX  |
| `spend`        |    🪫    | 消費     | **Spend**        | —                         | FIX  |
| `hack`         |    👾    | 改竄     | **Hack**         | —                         | FIX  |
| `leap`         |    ⏭️    | 跳躍     | **Time Leap**    | —                         | FIX  |
| `choice`       |    🌓    | 選択     | **Choice**       | —                         | FIX  |
| `force`        |    🌗    | 命令     | **Force**        | —                         | FIX  |
| `grave_keeper` |    🗝️    | 墓守     | **Gravekeeper**  | —                         | FIX  |
| `miasma`       |    ☣️    | 瘴気     | **Miasma**       | —                         | FIX  |
| `reverse`      |    ↕️    | 反転     | **Reverse**      | —                         | FIX  |
| `watch`        |    👁     | 監視     | **Watch**        | —                         | FIX  |
| `buff_void`    |    🔼    | 強化(虚) | **Void Boost**   | —                         | FIX  |
| `snipe_void`   |    🎯    | 狙撃(虚) | **Void Snipe**   | —                         | FIX  |
| `heal_void`    |    💚    | 回復(虚) | **Void Heal**    | —                         | FIX  |
| `support_void` |    🚩    | 援護(虚) | **Void Support** | —                         | FIX  |

---

## 7. 次ステップ（Batch 2: カード名 362 枚）

Batch 1 が全項目 FIX したため、次はカード 362 枚をレビューしやすい 4 バッチに分割して順次 Fix します。

1. **Batch 2-1**: トークン（24 枚）＋ キーワード対象カード（`傭兵` 4 枚 / `精霊` 6 枚）＋ 初期カード周辺
2. **Batch 2-2**: レアリティ ★4（Legend 58 枚）＆ ★3（Gold 80 枚）
3. **Batch 2-3**: レアリティ ★2（Silver 113 枚）
4. **Batch 2-4**: レアリティ ★1（Bronze 87 枚）
