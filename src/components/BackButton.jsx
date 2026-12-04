import { useI18n } from '../i18n/index.js';
import { playSound, switchScreen } from '../utils/gameUtils.js';
import { SOUNDS } from '../utils/sounds.js';

/**
 * 共通戻るボタンコンポーネント
 *
 * 使い方:
 * - <BackButton to="screen-xxx" />
 *     → コンポーネントがクリック音を鳴らし、screen-xxxに遷移する
 * - <BackButton onClick={handler} />
 *     → handlerを実行する（音の再生はハンドラー側の責任）
 *     ※ goToModeSelect, showEventMenu 等のヘルパーは内部でplaySound済みのため、
 *       このモードでは音の二重再生を防止できる
 *
 * @param {object} props - コンポーネントのプロパティ
 * @param {string} [props.to] - 遷移先の画面ID（クリック音を自動再生）
 * @param {Function} [props.onClick] - カスタムクリックハンドラー（音の再生はハンドラー側の責任）
 * @param {string} [props.label] - ボタンのラベル（省略時は現在言語の「戻る / Back」）
 * @param {Object} [props.style] - 追加のインラインスタイル
 * @param {string} [props.className] - CSSクラス名（デフォルト: 'btn'）
 * @param {boolean} [props.disabled] - 無効状態
 * @returns {import('react').ReactElement} 戻るボタン要素
 */
export default function BackButton({
  to,
  onClick,
  label,
  style,
  className,
  disabled,
}) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t('common:actions.back');

  const handleClick = () => {
    if (disabled) return;
    if (onClick) {
      // カスタムハンドラーに音の制御を委ねる
      onClick();
    } else if (to) {
      // 直接遷移の場合はコンポーネントがクリック音を鳴らす
      playSound?.(SOUNDS?.seClick);
      switchScreen(to);
    }
  };

  return (
    <button
      className={className || 'btn'}
      style={{ background: '#475569', ...style }}
      onClick={handleClick}
      disabled={disabled}
    >
      {resolvedLabel}
    </button>
  );
}
