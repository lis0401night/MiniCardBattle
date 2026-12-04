/**
 * 多言語切替 UI 向けの軽量インライン SVG 国旗アイコンコンポーネント。
 * Windows 環境のブラウザでは Unicode 国旗絵文字（🇯🇵 / 🇺🇸）が
 * アルファベット2文字（JP / US）として描画されてしまうため、
 * 全 OS・全ブラウザで確実に国旗として表示される SVG で描画する。
 *
 * @param {Object} props - コンポーネントプロパティ
 * @param {'ja'|'en'} props.lang - 表示する国旗に対応する言語コード
 * @param {number} [props.width=28] - アイコン幅 (px)
 * @param {number} [props.height=20] - アイコン高さ (px)
 * @param {string} [props.className=''] - 追加CSSクラス名
 * @returns {JSX.Element} インラインSVG国旗要素
 */
export default function FlagIcon({
  lang,
  width = 28,
  height = 20,
  className = '',
}) {
  if (lang === 'en') {
    // 英語（米国・星条旗）: 小サイズでも視認性が高い比率と配色で描画
    return (
      <svg
        className={`flag-icon ${className}`.trim()}
        width={width}
        height={height}
        viewBox="0 0 28 20"
        role="img"
        aria-hidden="true"
      >
        <rect width="28" height="20" fill="#ffffff" />
        <rect y="0" width="28" height="1.54" fill="#b22234" />
        <rect y="3.08" width="28" height="1.54" fill="#b22234" />
        <rect y="6.15" width="28" height="1.54" fill="#b22234" />
        <rect y="9.23" width="28" height="1.54" fill="#b22234" />
        <rect y="12.31" width="28" height="1.54" fill="#b22234" />
        <rect y="15.38" width="28" height="1.54" fill="#b22234" />
        <rect y="18.46" width="28" height="1.54" fill="#b22234" />
        <rect width="12" height="10.77" fill="#3c3b6e" />
        <g fill="#ffffff">
          <circle cx="2.2" cy="2.1" r="0.65" />
          <circle cx="5.2" cy="2.1" r="0.65" />
          <circle cx="8.2" cy="2.1" r="0.65" />
          <circle cx="10.4" cy="2.1" r="0.65" />
          <circle cx="3.7" cy="3.9" r="0.65" />
          <circle cx="6.7" cy="3.9" r="0.65" />
          <circle cx="9.3" cy="3.9" r="0.65" />
          <circle cx="2.2" cy="5.7" r="0.65" />
          <circle cx="5.2" cy="5.7" r="0.65" />
          <circle cx="8.2" cy="5.7" r="0.65" />
          <circle cx="10.4" cy="5.7" r="0.65" />
          <circle cx="3.7" cy="7.5" r="0.65" />
          <circle cx="6.7" cy="7.5" r="0.65" />
          <circle cx="9.3" cy="7.5" r="0.65" />
          <circle cx="2.2" cy="9.2" r="0.65" />
          <circle cx="5.2" cy="9.2" r="0.65" />
          <circle cx="8.2" cy="9.2" r="0.65" />
          <circle cx="10.4" cy="9.2" r="0.65" />
        </g>
      </svg>
    );
  }

  // 日本語（日本国旗・日の丸）
  return (
    <svg
      className={`flag-icon ${className}`.trim()}
      width={width}
      height={height}
      viewBox="0 0 28 20"
      role="img"
      aria-hidden="true"
    >
      <rect width="28" height="20" fill="#ffffff" />
      <circle cx="14" cy="10" r="5.5" fill="#bc002d" />
    </svg>
  );
}
