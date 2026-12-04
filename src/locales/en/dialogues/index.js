/**
 * Mini Card Battle - 英語版キャラクター・スキン掛け合い辞書（集約エントリ）
 *
 * 英語モード時のみ `src/i18n/characterDialoguesLoader.js` から動的 `import()` で
 * 遅延ロードされる専用チャンクです（日本語起動時は読み込まれません）。
 * 各キャラクター JSON のキー構造および配列長は正本 `CHARACTERS[id]` と厳密一致しています。
 */
import android from './android.json' with { type: 'json' };
import dragon from './dragon.json' with { type: 'json' };
import knight from './knight.json' with { type: 'json' };
import cthulhu from './cthulhu.json' with { type: 'json' };
import elf from './elf.json' with { type: 'json' };
import cleric from './cleric.json' with { type: 'json' };
import devilhunter from './devilhunter.json' with { type: 'json' };
import witch from './witch.json' with { type: 'json' };
import oni from './oni.json' with { type: 'json' };
import priest from './priest.json' with { type: 'json' };
import automata from './automata.json' with { type: 'json' };
import valkyria from './valkyria.json' with { type: 'json' };
import daughter from './daughter.json' with { type: 'json' };
import voidChar from './void.json' with { type: 'json' };
import succubus from './succubus.json' with { type: 'json' };
import warlock from './warlock.json' with { type: 'json' };
import satan from './satan.json' with { type: 'json' };

/**
 * 全17キャラクター分の英語版掛け合い・前口上・ミラー口上マップ
 * @type {Record<string, Object>}
 */
const CHARACTER_DIALOGUES_EN = {
  android,
  dragon,
  knight,
  cthulhu,
  elf,
  cleric,
  devilhunter,
  witch,
  oni,
  priest,
  automata,
  valkyria,
  daughter,
  void: voidChar,
  succubus,
  warlock,
  satan,
};

export default CHARACTER_DIALOGUES_EN;
