import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/index.js';
import {
  claimTransferCode,
  copyTextToClipboard,
  createTransferCode,
  generateClaimRequestId,
  isValidTransferIdFormat,
  isValidTransferPasswordFormat,
  normalizeTransferIdInput,
  normalizeTransferPasswordInput,
  previewTransferCode,
} from '../../services/dataTransfer.js';
import { playSound } from '../../utils/gameUtils.js';
import { SOUNDS } from '../../utils/sounds.js';

/**
 * Unix タイムスタンプ（秒）を現在言語に応じたローカル日時文字列へ整形します。
 *
 * @param {number|null|undefined} unixSeconds - Unix タイムスタンプ（秒）
 * @param {string} lang - 表示言語コード（'ja' | 'en'）
 * @returns {string} 整形済み日時文字列
 */
function formatUnixTimestamp(unixSeconds, lang) {
  const num = Number(unixSeconds);
  if (!Number.isFinite(num) || num <= 0) return '-';
  try {
    const locale = lang === 'en' ? 'en-US' : 'ja-JP';
    return new Date(num * 1000).toLocaleString(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(num * 1000).toISOString();
  }
}

/**
 * サーバーから返却されたエラーコードをユーザー表示用の翻訳メッセージへ解決します。
 *
 * @param {Object|null|undefined} result - API 応答オブジェクト
 * @param {(key: string, options?: Object) => string} t - 翻訳関数
 * @returns {string} エラーメッセージ文字列
 */
function resolveTransferErrorMessage(result, t) {
  const code = result?.errorCode || '';
  switch (code) {
    case 'INVALID_CREDENTIALS':
      if (typeof result?.remainingAttempts === 'number') {
        return t(
          'screens:modals.dataTransfer.errors.invalidCredentialsRemaining',
          { remaining: result.remainingAttempts }
        );
      }
      return t('screens:modals.dataTransfer.errors.invalidCredentials');
    case 'EXPIRED':
      return t('screens:modals.dataTransfer.errors.expired');
    case 'ATTEMPTS_EXCEEDED':
      return t('screens:modals.dataTransfer.errors.attemptsExceeded');
    case 'SAVE_NOT_FOUND':
    case 'CORRUPTED_SAVE':
      return t('screens:modals.dataTransfer.errors.saveNotFound');
    case 'EMPTY_SAVE_DATA':
      return t('screens:modals.dataTransfer.errors.emptySave');
    case 'AUTH_FAILED':
      return t('screens:modals.dataTransfer.errors.authFailed');
    case 'LOCK_FAILED':
    case 'SERVER_ERROR':
    case 'STORAGE_PROTECTION_FAILED':
      return t('screens:modals.dataTransfer.errors.serverBusy');
    case 'NETWORK_ERROR':
      return t('screens:modals.dataTransfer.errors.networkError');
    default: {
      const baseMsg = t('screens:modals.dataTransfer.errors.unknown');
      return /^[A-Z0-9_]{1,40}$/.test(code) ? `${baseMsg} (${code})` : baseMsg;
    }
  }
}

/**
 * ワンタイム引継ぎコード方式（8桁ID＋6桁自動生成パスワード）によるデータ引継ぎモーダルコンポーネント。
 * メニュー選択・コード発行（コピー付き）・コード入力・復元前プレビュー確認の4ステップを提供します。
 *
 * @param {Object} props - コンポーネントプロパティ
 * @param {boolean} props.visible - モーダルを表示するかどうか
 * @param {() => void} props.onClose - モーダルを閉じる際のコールバック
 * @returns {import('react').ReactElement|null} モーダル要素（非表示時は null）
 */
export default function DataTransferModal({ visible, onClose }) {
  const { t, lang } = useI18n();
  const [view, setView] = useState('menu'); // 'menu' | 'issue' | 'input' | 'preview'
  const [isBusy, setIsBusy] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // コード発行状態
  const [issuedCode, setIssuedCode] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState(''); // '' | 'copied' | 'failed'

  // コード入力・プレビュー状態
  const [inputId, setInputId] = useState('');
  const [inputPassword, setInputPassword] = useState('');
  const [previewInfo, setPreviewInfo] = useState(null);

  const modalPanelRef = useRef(null);
  const openerRef = useRef(null);
  const copyTimerRef = useRef(null);
  const claimRequestIdRef = useRef('');

  // モーダル開閉時の状態初期化・起動元フォーカス保持＆復帰・タイマークリーンアップ
  useEffect(() => {
    if (!visible) {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      return undefined;
    }

    openerRef.current =
      document.activeElement &&
      typeof document.activeElement.focus === 'function'
        ? document.activeElement
        : null;

    setView('menu');
    setIsBusy(false);
    setIsRestoring(false);
    setErrorMessage('');
    setIssuedCode(null);
    setCopyFeedback('');
    setInputId('');
    setInputPassword('');
    setPreviewInfo(null);
    claimRequestIdRef.current = '';

    const focusTimer = setTimeout(() => {
      modalPanelRef.current?.focus();
    }, 0);

    return () => {
      clearTimeout(focusTimer);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (
        openerRef.current &&
        openerRef.current.isConnected &&
        typeof openerRef.current.focus === 'function'
      ) {
        openerRef.current.focus();
      }
      openerRef.current = null;
    };
  }, [visible]);

  // モーダル内フォーカストラップ（Tab/Shift+Tab循環）および Escape キー閉鎖
  useEffect(() => {
    if (!visible) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Tab') {
        const panel = modalPanelRef.current;
        if (!panel) return;
        const controls = Array.from(
          panel.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        e.preventDefault();
        // 通信中などで操作可能要素が存在しない場合はパネル内へフォーカスを保持する
        if (controls.length === 0) {
          panel.focus();
          return;
        }

        const index = controls.indexOf(document.activeElement);
        const nextIndex = e.shiftKey
          ? index <= 0
            ? controls.length - 1
            : index - 1
          : index === -1 || index >= controls.length - 1
            ? 0
            : index + 1;
        controls[nextIndex]?.focus();
        return;
      }

      if (e.key === 'Escape' && !isBusy && !isRestoring) {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, isBusy, isRestoring, onClose]);

  if (!visible) return null;

  /**
   * クリックSEを再生し、エラー表示をクリアしてビューを切り替えます。
   *
   * @param {'menu'|'issue'|'input'|'preview'} nextView - 遷移先ビュー名
   * @returns {void}
   */
  const switchView = (nextView) => {
    if (isBusy || isRestoring) return;
    playSound?.(SOUNDS?.seClick);
    setErrorMessage('');
    setCopyFeedback('');
    if (nextView !== 'preview') {
      claimRequestIdRef.current = '';
    }
    setView(nextView);
  };

  /**
   * オーバーレイ背景クリック時にモーダルを閉じます（通信中・復元中・コード発行直後は誤閉じ防止）。
   *
   * @param {React.MouseEvent<HTMLDivElement>} e - クリックイベント
   * @returns {void}
   */
  const handleOverlayClick = (e) => {
    if (e.target !== e.currentTarget) return;
    if (isBusy || isRestoring || (view === 'issue' && issuedCode)) return;
    onClose?.();
  };

  /**
   * サーバーへ最新データを確定保存し、ワンタイム引継ぎコード（8桁ID＋6桁パスワード）を発行します。
   *
   * @returns {Promise<void>}
   */
  const handleIssueCode = async () => {
    if (isBusy || isRestoring) return;
    playSound?.(SOUNDS?.seClick);
    setIsBusy(true);
    setErrorMessage('');
    setCopyFeedback('');

    try {
      const result = await createTransferCode();
      if (result?.transferred) {
        onClose?.();
        return;
      }
      if (result?.success) {
        setIssuedCode({
          transferId: result.transferId,
          password: result.password,
          expiresAt: result.expiresAt,
        });
      } else {
        setErrorMessage(resolveTransferErrorMessage(result, t));
      }
    } catch {
      setErrorMessage(t('screens:modals.dataTransfer.errors.networkError'));
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * 発行済みの引継ぎID・パスワード・有効期限をクリップボードへコピーします。
   *
   * @returns {Promise<void>}
   */
  const handleCopyCredentials = async () => {
    if (!issuedCode) return;
    playSound?.(SOUNDS?.seClick);
    const expiresText = formatUnixTimestamp(issuedCode.expiresAt, lang);
    const copyText = t('screens:modals.dataTransfer.copyTemplate', {
      id: issuedCode.transferId,
      password: issuedCode.password,
      expires: expiresText,
    });
    const copied = await copyTextToClipboard(copyText);
    setCopyFeedback(copied ? 'copied' : 'failed');

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopyFeedback('');
      copyTimerRef.current = null;
    }, 2500);
  };

  /**
   * 入力された引継ぎID・パスワードをサーバーへ照合し、復元前プレビュー画面へ進みます。
   *
   * @param {React.FormEvent<HTMLFormElement>} e - フォーム送信イベント
   * @returns {Promise<void>}
   */
  const handleVerifyCode = async (e) => {
    e.preventDefault();
    if (isBusy || isRestoring) return;
    playSound?.(SOUNDS?.seClick);
    setErrorMessage('');

    const normalizedId = normalizeTransferIdInput(inputId);
    const normalizedPassword = normalizeTransferPasswordInput(inputPassword);

    if (
      !isValidTransferIdFormat(normalizedId) ||
      !isValidTransferPasswordFormat(normalizedPassword)
    ) {
      setErrorMessage(t('screens:modals.dataTransfer.errors.invalidFormat'));
      return;
    }

    setIsBusy(true);
    try {
      const result = await previewTransferCode(
        normalizedId,
        normalizedPassword
      );
      if (result?.success) {
        setPreviewInfo({
          transferId: result.transferId,
          summary: result.summary,
          updatedAt: result.updatedAt,
          expiresAt: result.expiresAt,
        });
        // 応答ロスト時の冪等再試行に使う再試行キーをプレビュー確定単位で新規採番する
        claimRequestIdRef.current = generateClaimRequestId();
        setView('preview');
      } else {
        setErrorMessage(resolveTransferErrorMessage(result, t));
      }
    } catch {
      setErrorMessage(t('screens:modals.dataTransfer.errors.networkError'));
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * プレビュー確認後にワンタイム引継ぎコードを消費し、本端末へデータを復元します。
   * 通信障害で応答が失われた場合は同じ claimRequestId を維持したまま再試行でき、
   * サーバー側で確定済みの結果を安全に再取得します。
   *
   * @returns {Promise<void>}
   */
  const handleClaimTransfer = async () => {
    if (isBusy || isRestoring) return;
    playSound?.(SOUNDS?.seClick);
    setErrorMessage('');
    setIsBusy(true);

    if (!claimRequestIdRef.current) {
      claimRequestIdRef.current = generateClaimRequestId();
    }

    try {
      const result = await claimTransferCode(
        inputId,
        inputPassword,
        (phase) => {
          if (phase === 'writing') {
            setIsRestoring(true);
          }
        },
        claimRequestIdRef.current
      );

      if (!result?.success) {
        setIsRestoring(false);
        setErrorMessage(resolveTransferErrorMessage(result, t));
      }
    } catch {
      setIsRestoring(false);
      setErrorMessage(t('screens:modals.dataTransfer.errors.networkError'));
    } finally {
      setIsBusy(false);
    }
  };

  const isVerifyDisabled =
    isBusy ||
    isRestoring ||
    normalizeTransferIdInput(inputId).length === 0 ||
    normalizeTransferPasswordInput(inputPassword).length === 0;

  return (
    <div
      id="screen-sync-data"
      className="modal-overlay data-transfer-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-transfer-modal-title"
      onClick={handleOverlayClick}
    >
      <div
        ref={modalPanelRef}
        tabIndex={-1}
        className="modal-content data-transfer-panel"
      >
        <h2 id="data-transfer-modal-title" className="data-transfer-title">
          {view === 'issue'
            ? t('screens:modals.dataTransfer.issueTitle')
            : view === 'input'
              ? t('screens:modals.dataTransfer.inputTitle')
              : view === 'preview'
                ? t('screens:modals.dataTransfer.previewTitle')
                : t('screens:modals.syncDataTitle')}
        </h2>

        {errorMessage && (
          <div className="data-transfer-error" role="alert">
            {errorMessage}
          </div>
        )}

        {/* 1. メニュー選択ビュー */}
        {view === 'menu' && (
          <div className="data-transfer-section">
            <p className="data-transfer-note">
              {t('screens:modals.dataTransfer.description')}
            </p>
            <div className="data-transfer-actions">
              <button
                type="button"
                className="btn data-transfer-btn-primary"
                onClick={() => switchView('issue')}
                disabled={isBusy}
              >
                {t('screens:modals.dataTransfer.issueButton')}
              </button>
              <button
                type="button"
                className="btn data-transfer-btn-success"
                onClick={() => switchView('input')}
                disabled={isBusy}
              >
                {t('screens:modals.dataTransfer.enterButton')}
              </button>
              <button
                type="button"
                className="btn data-transfer-btn-secondary"
                onClick={onClose}
                disabled={isBusy}
              >
                {t('common:actions.back')}
              </button>
            </div>
          </div>
        )}

        {/* 2. コード発行・結果表示ビュー */}
        {view === 'issue' && (
          <div className="data-transfer-section">
            {!issuedCode ? (
              <>
                <div className="data-transfer-notice-box">
                  <div className="data-transfer-notice-heading">
                    {t('screens:modals.dataTransfer.issueNotesTitle')}
                  </div>
                  <ul className="data-transfer-notice-list">
                    <li>{t('screens:modals.dataTransfer.issueNoteExpire')}</li>
                    <li>{t('screens:modals.dataTransfer.issueNoteOneTime')}</li>
                    <li>
                      {t('screens:modals.dataTransfer.issueNoteOldDevice')}
                    </li>
                    <li>
                      {t('screens:modals.dataTransfer.issueNoteOverwriteCode')}
                    </li>
                  </ul>
                </div>
                <div className="data-transfer-actions">
                  <button
                    type="button"
                    className="btn data-transfer-btn-primary"
                    onClick={handleIssueCode}
                    disabled={isBusy}
                  >
                    {isBusy
                      ? t('screens:modals.dataTransfer.issuing')
                      : t('screens:modals.dataTransfer.issueSubmit')}
                  </button>
                  <button
                    type="button"
                    className="btn data-transfer-btn-secondary"
                    onClick={() => switchView('menu')}
                    disabled={isBusy}
                  >
                    {t('screens:modals.dataTransfer.backToMenu')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="data-transfer-note">
                  {t('screens:modals.dataTransfer.issuedNotice')}
                </p>
                <div className="data-transfer-credential-card">
                  <div className="data-transfer-credential-row">
                    <span className="data-transfer-credential-label">
                      {t('screens:modals.dataTransfer.transferIdLabel')}
                    </span>
                    <span className="data-transfer-credential-value">
                      {issuedCode.transferId}
                    </span>
                  </div>
                  <div className="data-transfer-credential-row">
                    <span className="data-transfer-credential-label">
                      {t('screens:modals.dataTransfer.passwordLabel')}
                    </span>
                    <span className="data-transfer-credential-value">
                      {issuedCode.password}
                    </span>
                  </div>
                  <div className="data-transfer-credential-expire">
                    {t('screens:modals.dataTransfer.expiresAtLabel')}:{' '}
                    {formatUnixTimestamp(issuedCode.expiresAt, lang)}
                  </div>
                </div>
                {copyFeedback === 'failed' && (
                  <p className="data-transfer-copy-failed">
                    {t('screens:modals.dataTransfer.copyFailed')}
                  </p>
                )}
                <div className="data-transfer-actions">
                  <button
                    type="button"
                    className="btn data-transfer-btn-success"
                    onClick={handleCopyCredentials}
                    disabled={isBusy}
                  >
                    {copyFeedback === 'copied'
                      ? t('screens:modals.dataTransfer.copiedButton')
                      : t('screens:modals.dataTransfer.copyButton')}
                  </button>
                  <button
                    type="button"
                    className="btn data-transfer-btn-outline"
                    onClick={handleIssueCode}
                    disabled={isBusy}
                  >
                    {isBusy
                      ? t('screens:modals.dataTransfer.issuing')
                      : t('screens:modals.dataTransfer.reissueButton')}
                  </button>
                  <button
                    type="button"
                    className="btn data-transfer-btn-secondary"
                    onClick={onClose}
                    disabled={isBusy}
                  >
                    {t('common:actions.close')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* 3. コード入力ビュー */}
        {view === 'input' && (
          <form className="data-transfer-section" onSubmit={handleVerifyCode}>
            <p className="data-transfer-note">
              {t('screens:modals.dataTransfer.inputGuide')}
            </p>
            <div className="data-transfer-field">
              <label
                htmlFor="data-transfer-id-input"
                className="data-transfer-field-label"
              >
                {t('screens:modals.dataTransfer.transferIdLabel')}
              </label>
              <input
                id="data-transfer-id-input"
                type="text"
                className="data-transfer-input"
                value={inputId}
                onChange={(e) => setInputId(e.target.value.toUpperCase())}
                placeholder={t(
                  'screens:modals.dataTransfer.transferIdPlaceholder'
                )}
                maxLength={12}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isBusy}
              />
            </div>
            <div className="data-transfer-field">
              <label
                htmlFor="data-transfer-password-input"
                className="data-transfer-field-label"
              >
                {t('screens:modals.dataTransfer.passwordLabel')}
              </label>
              <input
                id="data-transfer-password-input"
                type="text"
                className="data-transfer-input"
                value={inputPassword}
                onChange={(e) => setInputPassword(e.target.value.toUpperCase())}
                placeholder={t(
                  'screens:modals.dataTransfer.passwordPlaceholder'
                )}
                maxLength={10}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isBusy}
              />
            </div>
            <div className="data-transfer-actions">
              <button
                type="submit"
                className="btn data-transfer-btn-success"
                disabled={isVerifyDisabled}
              >
                {isBusy
                  ? t('screens:modals.dataTransfer.verifying')
                  : t('screens:modals.dataTransfer.verifyButton')}
              </button>
              <button
                type="button"
                className="btn data-transfer-btn-secondary"
                onClick={() => switchView('menu')}
                disabled={isBusy}
              >
                {t('screens:modals.dataTransfer.backToMenu')}
              </button>
            </div>
          </form>
        )}

        {/* 4. 復元前プレビュー確認ビュー */}
        {view === 'preview' && previewInfo && (
          <div className="data-transfer-section">
            <div className="data-transfer-summary-card">
              <div className="data-transfer-summary-row">
                <span className="data-transfer-summary-label">
                  {t('screens:modals.dataTransfer.previewPlayerName')}
                </span>
                <span className="data-transfer-summary-value">
                  {previewInfo.summary?.playerName || '-'}
                </span>
              </div>
              <div className="data-transfer-summary-row">
                <span className="data-transfer-summary-label">
                  {t('screens:modals.dataTransfer.previewCards')}
                </span>
                <span className="data-transfer-summary-value">
                  {t('screens:modals.dataTransfer.previewCardsValue', {
                    species: previewInfo.summary?.cardSpeciesCount ?? 0,
                    total: previewInfo.summary?.totalCardCount ?? 0,
                  })}
                </span>
              </div>
              <div className="data-transfer-summary-row">
                <span className="data-transfer-summary-label">
                  {t('screens:modals.dataTransfer.previewDecks')}
                </span>
                <span className="data-transfer-summary-value">
                  {t('screens:modals.dataTransfer.previewDecksValue', {
                    count: previewInfo.summary?.deckCount ?? 0,
                  })}
                </span>
              </div>
              <div className="data-transfer-summary-row">
                <span className="data-transfer-summary-label">
                  {t('screens:modals.dataTransfer.previewUpdatedAt')}
                </span>
                <span className="data-transfer-summary-value">
                  {formatUnixTimestamp(previewInfo.updatedAt, lang)}
                </span>
              </div>
            </div>

            <div className="data-transfer-warning-box">
              {t('screens:modals.dataTransfer.previewWarning')}
            </div>

            <div className="data-transfer-actions">
              <button
                type="button"
                className="btn data-transfer-btn-danger"
                onClick={handleClaimTransfer}
                disabled={isBusy || isRestoring}
              >
                {isBusy || isRestoring
                  ? t('screens:modals.dataTransfer.claiming')
                  : t('screens:modals.dataTransfer.claimButton')}
              </button>
              <button
                type="button"
                className="btn data-transfer-btn-secondary"
                onClick={() => switchView('input')}
                disabled={isBusy || isRestoring}
              >
                {t('screens:modals.dataTransfer.backToInput')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
