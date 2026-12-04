import ScreenLayout from '../components/common/ScreenLayout.jsx';
import { useEasterEgg } from '../hooks/useEasterEgg.js';
import { tSegments, useI18n } from '../i18n/index.js';
import { playSound, switchScreen } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/**
 * 構造化セグメント配列をインラインテキストおよび強調要素（<b>）として描画する。
 *
 * @param {Array<{type: string, value: string}>} segments - tSegments が生成したセグメント配列
 * @returns {Array<import('react').ReactNode>} 描画用ノード配列
 */
function renderRuleSegments(segments) {
  return segments.map((seg, idx) =>
    seg.type === 'bold' ? (
      <b key={idx}>{seg.value}</b>
    ) : (
      <span key={idx}>{seg.value}</span>
    )
  );
}

/**
 * ソロルール説明画面
 * useEasterEggカスタムフックによりデバッグモード起動処理をスマートに共通化。
 *
 * @returns {import('react').ReactElement} ルール画面
 */
export default function RulesScreen() {
  const { t } = useI18n('rules');

  // 「ルール」タイトルを10回クリックでデバッグバトル画面を起動
  const handleTitleClick = useEasterEgg(() => {
    playSound(SOUNDS?.seClick);
    switchScreen?.('screen-debug-battle');
  });

  const attackSegments = tSegments('rules:solo.attackLine', {
    turnStart: { type: 'bold', value: t('rules:solo.attackTurnStart') },
    attack: { type: 'bold', value: t('rules:solo.attackWord') },
  });

  const deckOutSegments = tSegments('rules:solo.deckOutLine', {
    penalty: { type: 'bold', value: t('rules:solo.deckOutPenalty') },
  });

  return (
    <ScreenLayout
      id="screen-rules"
      title={t('rules:common.title')}
      titleColor="#facc15"
      backgroundImage="background_select.webp"
      onTitleClick={handleTitleClick}
      backTo="screen-solo-menu"
    >
      <div className="rule-box">
        <div className="rule-section">
          <div className="rule-category">{t('rules:solo.deckCategory')}</div>
          <ul>
            <li>{t('rules:solo.deckCopyLimit')}</li>
          </ul>
        </div>
        <div className="rule-section">
          <div className="rule-category">{t('rules:solo.battleCategory')}</div>
          <ul>
            <li>
              {t('rules:solo.summonEachTurn')}
              <span style={{ color: '#94a3b8' }}>
                {t('rules:solo.firstTurnNote')}
              </span>
            </li>
            <li>{t('rules:solo.overwriteDiscard')}</li>
            <li>{renderRuleSegments(attackSegments)}</li>
            <li>{t('rules:solo.combatFront')}</li>
            <li>{t('rules:solo.directAttack')}</li>
            <li>{t('rules:solo.winCondition')}</li>
            <li>{renderRuleSegments(deckOutSegments)}</li>
          </ul>
        </div>
        <div className="rule-section">
          <div className="rule-category">
            {t('rules:solo.leaderSkillCategory')}
          </div>
          <ul>
            <li>
              {t('rules:solo.spGain')}
              <span style={{ color: '#94a3b8' }}>
                {t('rules:solo.spFirstTurnNote')}
              </span>
            </li>
            <li>{t('rules:solo.spActivate')}</li>
          </ul>
        </div>
        <div className="rule-section">
          <div className="rule-category">{t('rules:solo.otherCategory')}</div>
          <ul>
            <li>
              {t('rules:solo.statusDuration')}
              <span style={{ color: '#94a3b8' }}>
                {t('rules:solo.statusSkipNote')}
              </span>
            </li>
            <li>{t('rules:solo.tokenVanish')}</li>
          </ul>
        </div>
      </div>
    </ScreenLayout>
  );
}
