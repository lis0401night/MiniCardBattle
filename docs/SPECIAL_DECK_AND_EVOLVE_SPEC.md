# 「進化」「覚醒（）」能力および「特殊デッキ」確定仕様メモ

作成日: 2026-12-20
最終更新: 2026-12-26（能力名称・統合改定反映：旧「覚醒（evolve）」→「進化（evolve）」、旧「特殊（special）」＋「素材（material）」→「覚醒（awakening）」へ1つに統合、カード「覚醒の灯」→「進化の灯」）

## 0. スキル名称・内部ID対応および将来のリネーム TODO

| 日本語名       | 英語名（バッジ短縮）                  | 現行内部ID        | 備考 / 将来の内部IDリネーム TODO                  |
| :------------- | :------------------------------------ | :---------------- | :------------------------------------------------ |
| **進化**       | `Evolve`                              | `evolve`          | 内部IDと名称が一致                                |
| **覚醒**       | `Awaken`                              | `awakening`       | 旧 `special` + `material` を統合                  |
| **変身**       | `Transform` (`Transf`)                | `awake`           | TODO: 将来 `transform` 等へリネーム予定           |
| **変身(伝説)** | `Transform (Legendary)` (`Transf(L)`) | `awake_legendary` | TODO: 将来 `transform_legendary` 等へリネーム予定 |
| **変幻**       | `Shapeshift` (`Shape`)                | `metamorph`       | TODO: 将来 `shapeshift` 等へリネーム予定          |

## 1. 新能力定義（正本仕様）

### 1-1. 進化（内部ID: `evolve` / 英語名: `Evolve` / アイコン: `🌟`）

- **区分**: アクティブスキル（召喚時発動、`ACTIVE_SKILLS` / 召喚グループ）
- **効果**:
  - 召喚時、自分の手札と自分の場のカードを望む数（0枚〜任意枚数）捨て、捨てたカード一式が「覚醒（`awakening`）」に書かれた素材条件に**完全一致**するカード1枚を**特殊デッキ**から**召喚**できる。
  - 手札から捨てた枚数と同数の「虚空（パワー0 / `token_void`）」を手札に加える（「招来（`invoke`）」と同様）。
- **召喚扱いとキャンセル**:
  - 「配置」ではなく**「召喚」**として扱い、配置制約（封印・先攻1T中央・伝説・左翼・右翼・生贄・挑戦・頂点）に必ず従う。
  - 召喚されたカードの召喚時オンプレイ能力は発動する。
  - 0枚捨て（スキップ）、対象選択キャンセル、レーン選択キャンセル（特殊デッキ元の位置へ安全復元）を可能にする。
- **進化発動元カード自身の扱い**:
  - 進化持ちカード自身が場に残っている場合、自分の場のカードとして捨てて素材に含められる。

### 1-2. 覚醒（内部ID: `awakening` / 英語名: `Awaken` / アイコン: `💎`）

旧「特殊（`special`）」と旧「素材（`material`）」を1つに統合した能力。

- **区分**: 制約/パッシブスキル（`PASSIVE_SKILLS`, `CONSTRAINT_DISMISS_SKILL_IDS`, `BOARD_NEVER_SHOW_SKILL_IDS`）
- **デッキ分離制約**:
  - 「覚醒（`awakening`）」を持つカードは**特殊デッキ専用**（メインデッキ投入不可）。
  - 「覚醒（`awakening`）」を持たないカードは**メインデッキ専用**（特殊デッキ投入不可）。
- **バッジ表記例**: `覚醒(熱心な教導師)`、`覚醒(光の聖騎士+闇の聖騎士)`、`覚醒(ドラゴン+ドラゴン)` / EN: `Awaken(Dragon+Dragon)`
- **説明文表記例**:
  - 日本語（素材指定あり）:
    ```
    このカードは特殊デッキに入れる。
    「ドラゴン」カード+「ドラゴン」カード
    ```
    （※1行目と2行目の間に改行セグメント `{ type: 'br', value: '\n' }` を挿入）
  - 英語（素材指定あり）:
    ```
    This card is placed in the Special Deck.
    "Dragon" card + "Dragon" card
    ```
  - 汎用（素材未指定時）:
    - JA: `このカードは特殊デッキに入れる。指定されたカードを素材とする。`
    - EN: `This card is placed in the Special Deck. Requires the specified card(s) as material.`
- **一致条件**:
  - 捨てたカード一式と素材スロット一覧の **1対1完全一致（二部マッチングによる全単射判定）**。余分なカードや不足がある場合は不一致。
  - 同一素材の複数指定（例: `['golem', 'golem']`）に対応。
- **対応する拡張条件スキーマ（`materials` 配列要素 / ショートハンド）**:
  - カードID指定: `'golem'` / `{ id: 'golem' }` / `{ targetId: 'golem' }`
  - キーワード指定: `{ keyword: 'mercenary' }` / `{ targetKeyword: 'elemental' }`（`matchesCardKeyword` 経由で「万相」にも対応）
  - OR指定（AまたはB）: `{ anyOf: ['golem', 'rocktitan'] }` / `{ anyOf: [{ id: 'golem' }, { keyword: 'elemental' }] }` / `{ ids: ['a', 'b'] }`
  - スキル持ち指定: `{ skill: 'quick' }` / `{ skills: ['quick', 'deadly'] }` / `{ allSkills: ['quick', 'deadly'] }`
  - パワー条件: `{ minPower: 5 }`（X以上）, `{ maxPower: 3 }`（X以下）, `{ power: 4 }`（ちょうどX）
  - トークン指定: `{ isToken: true }` / `{ isToken: false }`
  - 任意カード: `{ any: true }`
  - 複合AND条件: 1オブジェクト内に複数条件を並記（例: `{ keyword: 'mercenary', minPower: 4 }`）または `{ allOf: [...] }`

## 2. 特殊デッキ仕様

- **名称**: 「特殊デッキ（Special Deck）」のまま維持。
- **枚数制限**: メインデッキ（`DECK_SIZE = 20` 枚固定）とは別に、**0〜10枚**（`SPECIAL_DECK_MAX_SIZE = 10`）まで編成可能。0枚でも対戦可能。
- **同名枚数制限**: メインデッキと同じルール（`MAX_CARD_COPIES = 4`、所持数上限および特級禁止ルール適用）。
- **保存形式（後方互換厳守）**:
  - デッキオブジェクトの `specialCards: string[]` プロパティへ保存（未定義時は `[]` として完全互換）。
  - 防衛戦APIは `special_deck`（最大10枚、0枚可）としてサニタイズ保存・取得。
  - 引継ぎスナップショット検証（`api/transfer_helpers.php`）では未定義・`null` を許容し既存データを誤拒否しない。
- **バトル中のゾーン移動**:
  - 場から破壊・破棄された場合: 通常通り**墓地へ移動**する（直接特殊デッキへ戻ったり消滅したりしない）。
  - デッキへ戻る処理（山札切れリフレッシュ / 「再帰（`recurse`）」 / 「攪乱（`shuffle`）」 / 「万魔の招来（`demonic_call`）」 / 「世界の再構築（`world_reconstruct`）」）では、メインデッキではなく**特殊デッキへ戻る**（忘却等でスキル消去中でもマスタ定義から `isSpecialCard` を安全判定）。
- **バトル画面UI**:
  - プレイヤー・相手エリア双方に特殊デッキ枚数を表示。
  - プレイヤー側は確認ボタンから自分の特殊デッキ一覧モーダルを閲覧可能。

## 3. 追加済み本番カード記録

- `evolve`（進化の灯 / ゴールド / パワー0 / 進化）
- `dragonmother`（ドラゴンの母 / ゴールド / パワー6 / `keywords: ['dragon']` / 覚醒(`dragon`+`dragon`)・伝説・選択1(召集(ドラゴン)/復活(ドラゴン))・狂乱4）
- `chaospaladin`（光と闇の聖騎士 / ゴールド / パワー8 / 覚醒(`lightpaladin`+`darkpaladin`)・守護・潜伏2）
- `jedi`（力の教導師 / ゴールド / パワー4 / 覚醒(`instructor`)・無効・反射）
- `voidultimate`（究極虚無魔獣 / ゴールド / パワー5 / 覚醒(`voidwalker`+`voiddog`)・伝説・強化(虚)2・速攻）
- `powergolem`（パワーゴーレム / ゴールド / パワー7 / `keywords: ['golem']` / 覚醒(`golem`キーワード)・頑丈）
