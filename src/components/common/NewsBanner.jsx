import DOMPurify from 'dompurify';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/index.js';
import {
  resolveLocalizedNewsContent,
  resolveLocalizedNewsTitle,
} from '../../i18n/masterAccessors.js';
import {
  playSound,
  resolveAssetUrl,
  switchScreen,
} from '../../utils/gameUtils.js';
import { SOUNDS } from '../../utils/sounds.js';
import { asyncGet } from '../../utils/fetch.js';

// リンクを常に新しいタブ(外部ブラウザ)で開くようにDOMPurifyを設定
DOMPurify.addHook('afterSanitizeAttributes', function (node) {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

const NEWS_API_ENDPOINT = 'api/get_news.php';
const CAROUSEL_INTERVAL_MS = 4000;
const SWIPE_THRESHOLD_PX = 50;
const TAP_THRESHOLD_PX = 20;

const ALLOWED_SHORTCUTS = [
  'screen-title',
  'screen-mode-select',
  'screen-solo-menu',
  'screen-common-exchange',
  'screen-shop-menu',
  'screen-rules',
  'screen-tutorial-select',
  'screen-options',
  'screen-gallery-menu',
  'screen-event-menu',
  'screen-tournament-menu',
  'screen-tournament-resume',
  'screen-tournament-exchange',
  'screen-tournament-rules',
  'screen-tournament-bracket',
  'screen-defense-menu',
  'screen-defense-rules',
  'screen-high-difficulty-menu',
  'screen-high-difficulty',
  'screen-high-difficulty-rules',
  'screen-high-difficulty-exchange',
  'screen-high-difficulty-ranking',
  'screen-card-list',
  'screen-achievements',
  'screen-exchange',
  'screen-challenge-exchange',
  'screen-challenge-unlock',
  'screen-defense-battle-list',
  'screen-dungeon-menu',
  'screen-story-resume',
  'screen-dungeon-rules',
  'screen-deck-list',
  'screen-deck-edit',
  'screen-stage-select',
  'screen-online-menu',
  'screen-online-quick-match',
  'screen-online-quick-matching',
  'screen-online-room-match',
  'screen-online-quick-rules',
  'screen-online-rules',
  'screen-online-search',
  'screen-online-lobby',
  'screen-online-quick-ranking',
  'screen-battle-pass-menu',
  'screen-battle-pass-progress',
  'screen-continue',
  'screen-ending-illust',
];

/**
 * ローカル開発環境（Vite開発サーバー等でPHPが動作しない場合）に表示するテスト用お知らせデータ。
 */
const DEV_FALLBACK_NEWS = [
  {
    id: 1,
    title: 'ローカルテスト表示：お知らせ機能',
    title_en: 'Local Dev Preview: Announcements',
    content:
      '<p>これはローカル環境用の一時的な表示です。</p><br><p><a href="https://example.com/">外部サイトのテストリンク</a></p><br><p>ここから長い文章が続きます。</p><p>テスト用のテキスト1</p><p>テスト用のテキスト2</p><p>テスト用のテキスト3</p><p>テスト用のテキスト4</p><p>テスト用のテキスト5</p><p>スクロールの確認のためのテキストです。</p><p>まだまだ続きます。</p><p>このお知らせ詳細ウィンドウは、本文が長い場合にスクロールできるようになっている必要があります。</p><br><p>【一番下のテキスト】ご確認ありがとうございます。</p>',
    content_en:
      '<p>This is a temporary preview announcement for the local development environment.</p><br><p><a href="https://example.com/">External Test Link</a></p><br><p>Sample scrolling content follows below.</p><p>Sample line 1</p><p>Sample line 2</p><p>Sample line 3</p><p>Sample line 4</p><p>Sample line 5</p><p>This modal scrolls when the announcement body is long.</p><br><p>[End of Preview] Thank you for checking!</p>',
    color1: '#3b82f6',
    color2: '#1d4ed8',
    icon: '✨',
    isActive: true,
    date: '2026/06/12',
  },
];

/**
 * メインメニュー上部のお知らせカルーセルバナーおよび詳細モーダルコンポーネント。
 * 日英二言語フィールド（title_en / content_en）に対応し、英語未入力時は日本語へ安全フォールバックする。
 *
 * @returns {import('react').ReactElement} お知らせバナー要素
 */
export default function NewsBanner() {
  const { t, isEn } = useI18n(['screens', 'common']);
  const [newsItems, setNewsItems] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedNews, setSelectedNews] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // フリック操作用のRef
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  useEffect(() => {
    /**
     * ニュースAPIの応答データを検証し、公開期間内のお知らせを抽出して状態へ反映します。
     *
     * @param {{success?: boolean, news?: Array<object>}|null|undefined} data ニュースAPIからの応答データ
     * @returns {void}
     */
    const handleNewsResponse = (data) => {
      let newsList = null;
      if (
        data &&
        typeof data === 'object' &&
        data.success &&
        Array.isArray(data.news)
      ) {
        newsList = data.news;
      }

      if (newsList && newsList.length > 0) {
        const now = new Date();

        // 【お知らせ配信期間フィルター】ユーザー表示用にisActiveがtrueかつ公開期間内のものだけフィルタ
        // 現在時刻とお知らせの開始日・終了日を比較して表示対象を絞り込む
        const activeNews = newsList.filter((n) => {
          if (!n.isActive) return false;

          if (n.startDate) {
            const start = new Date(n.startDate);
            if (now < start) return false;
          }
          if (n.endDate) {
            const end = new Date(n.endDate);
            if (now > end) return false;
          }

          return true;
        });

        setNewsItems(activeNews);
      } else if (import.meta.env.DEV) {
        // ローカルのViteサーバー環境などでPHPが実行されずレスポンスが得られない場合のフォールバック
        setNewsItems(DEV_FALLBACK_NEWS);
      } else {
        setNewsItems([]);
      }
    };

    /**
     * ニュース取得通信失敗時のエラーハンドリングを行います。
     *
     * @param {Error|unknown} err 発生したエラーオブジェクト
     * @returns {void}
     */
    const handleNewsError = (err) => {
      console.error('Failed to fetch news:', err);
      if (import.meta.env.DEV) {
        setNewsItems(DEV_FALLBACK_NEWS);
      } else {
        setNewsItems([]);
      }
    };

    asyncGet(NEWS_API_ENDPOINT)
      .then(handleNewsResponse)
      .catch(handleNewsError)
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const displayItems = isLoading
    ? [
        {
          id: 'loading',
          title: t('screens:news.checking'),
          icon: '⏳',
          color1: '#1e293b',
          color2: '#0f172a',
          isPlaceholder: true,
        },
      ]
    : newsItems.length === 0
      ? [
          {
            id: 'empty',
            title: t('screens:news.empty'),
            icon: '💤',
            color1: '#1e293b',
            color2: '#0f172a',
            isPlaceholder: true,
          },
        ]
      : newsItems;

  useEffect(() => {
    if (displayItems.length <= 1) return;
    // 【自動スライドタイマー】お知らせバナーを定期的に自動で切り替える
    const timer = setInterval(() => {
      // モーダルが開いている間は自動スライドを停止してユーザーの閲覧を妨げない
      if (!selectedNews) {
        setCurrentIndex((prev) => (prev + 1) % displayItems.length);
      }
    }, CAROUSEL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [displayItems.length, selectedNews]);

  // 【タッチ操作ハンドラー】フリック（スワイプ）によるバナー切り替え処理
  // タッチ開始位置と終了位置を記録してフリック判定に使用
  const handleTouchStart = (e) => {
    touchStartX.current = e.targetTouches[0].clientX;
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  // タッチ終了時にスワイプの移動距離と閾値を比較してバナーを切り替える
  const handleTouchEnd = () => {
    if (displayItems.length <= 1) return;
    const distance = touchStartX.current - touchEndX.current;

    // 左にフリック（次へスライド）
    if (distance > SWIPE_THRESHOLD_PX) {
      setCurrentIndex((prev) => (prev + 1) % displayItems.length);
    }
    // 右にフリック（前へスライド）
    else if (distance < -SWIPE_THRESHOLD_PX) {
      setCurrentIndex(
        (prev) => (prev - 1 + displayItems.length) % displayItems.length
      );
    }
  };

  const handleBannerClick = (item) => {
    if (item.isPlaceholder) return;

    // スワイプ操作と判定される場合はクリックを無効化（誤タップ防止）
    if (Math.abs(touchStartX.current - touchEndX.current) > TAP_THRESHOLD_PX) {
      return;
    }

    try {
      playSound?.(SOUNDS?.seClick);
    } catch {}
    setSelectedNews(item);
  };

  const handleShortcut = (shortcut) => {
    if (!ALLOWED_SHORTCUTS.includes(shortcut)) {
      console.warn('Invalid shortcut screen ID:', shortcut);
      return;
    }
    playSound?.(SOUNDS?.seClick);
    setSelectedNews(null);
    switchScreen(shortcut);
  };

  const closeNewsModal = () => {
    try {
      playSound?.(SOUNDS?.seClick);
    } catch {}
    setSelectedNews(null);
  };

  return (
    <>
      <div
        className="news-banner-container"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="news-banner-track"
          style={{ transform: `translateX(-${currentIndex * 100}%)` }}
        >
          {displayItems.map((item) => (
            <div
              key={item.id}
              className="news-banner-slide"
              onClick={() => handleBannerClick(item)}
              style={
                item.imageUrl
                  ? {
                      backgroundImage: `url(${item.imageUrl})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      cursor: item.isPlaceholder ? 'default' : 'pointer',
                    }
                  : {
                      background: `linear-gradient(135deg, ${item.color1 || '#333'}, ${item.color2 || '#111'})`,
                      cursor: item.isPlaceholder ? 'default' : 'pointer',
                    }
              }
            >
              <div
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  padding: '30px 15px 10px 15px',
                  background:
                    'linear-gradient(to bottom, transparent, rgba(0,0,0,0.8))',
                  display: 'flex',
                  alignItems: 'center',
                  pointerEvents: 'none',
                }}
              >
                <span className="news-banner-icon">{item.icon}</span>
                <span
                  className="news-banner-text"
                  style={{
                    textShadow: '1px 1px 3px black',
                    color: item.isPlaceholder ? '#94a3b8' : '#fff',
                  }}
                >
                  {item.isPlaceholder
                    ? item.title
                    : resolveLocalizedNewsTitle(item, isEn)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {displayItems.length > 1 && (
          <div className="news-banner-indicators">
            {displayItems.map((_, index) => (
              <div
                key={index}
                className={`news-banner-dot ${index === currentIndex ? 'active' : ''}`}
                onClick={() => {
                  playSound?.(SOUNDS?.seClick);
                  setCurrentIndex(index);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* お知らせ詳細ポップアップ */}
      {selectedNews && (
        <div
          onClick={closeNewsModal}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 999999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              padding: '20px',
              overflow: 'hidden',
              maxWidth: '400px',
              width: '90%',
              maxHeight: '80dvh',
              display: 'flex',
              flexDirection: 'column',
              background: '#1e293b',
              border: '2px solid #334155',
              borderRadius: '12px',
            }}
          >
            {/* 上部画像 (設定されている場合のみ、枠の内側に表示) */}
            {selectedNews.imageUrl && (
              <img
                src={resolveAssetUrl(selectedNews.imageUrl)}
                alt="News Banner"
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                  borderRadius: '8px',
                  marginBottom: '15px',
                  flexShrink: 0,
                }}
              />
            )}

            {/* タイトルと日付 (フレックスの縮小を防ぐ) */}
            <div style={{ textAlign: 'left', flexShrink: 0 }}>
              <h3
                style={{
                  margin: '0 0 5px 0',
                  fontSize: '1.2rem',
                  color: '#f8fafc',
                }}
              >
                {resolveLocalizedNewsTitle(selectedNews, isEn)}
              </h3>
              <div
                style={{
                  fontSize: '0.8rem',
                  color: '#94a3b8',
                  marginBottom: '15px',
                }}
              >
                {selectedNews.date}
              </div>
            </div>

            {/* カスタムスクロールバーのスタイル定義 */}
            <style>{`
              .news-content-html::-webkit-scrollbar {
                width: 8px;
              }
              .news-content-html::-webkit-scrollbar-track {
                background: #0f172a; 
                border-radius: 4px;
              }
              .news-content-html::-webkit-scrollbar-thumb {
                background: #475569; 
                border-radius: 4px;
              }
              .news-content-html::-webkit-scrollbar-thumb:hover {
                background: #64748b; 
              }
            `}</style>

            {/* 本文エリア (スクロール可能) */}
            <div
              className="news-content-html"
              style={{
                fontSize: '0.95rem',
                lineHeight: '1.6',
                whiteSpace: 'pre-wrap',
                color: '#e2e8f0',
                textAlign: 'left',
                overflowY: 'auto',
                flexGrow: 1,
                padding: '15px',
                backgroundColor: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '8px',
              }}
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(
                  (() => {
                    const localizedHtml = resolveLocalizedNewsContent(
                      selectedNews,
                      isEn
                    );
                    return typeof localizedHtml === 'string'
                      ? localizedHtml.replace(
                          /src=["'](https?:\/\/[^"']+\/)?assets\/([^"']+)["']/gi,
                          (m, p1, p2) => {
                            const sourceUrl = `${p1 || ''}assets/${p2}`;
                            return `src="${resolveAssetUrl(sourceUrl)}"`;
                          }
                        )
                      : localizedHtml;
                  })()
                ),
              }}
            />

            {/* フッターボタン */}
            <div
              style={{
                marginTop: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                flexShrink: 0,
              }}
            >
              {selectedNews.shortcut && (
                <button
                  className="btn btn-primary"
                  onClick={() => handleShortcut(selectedNews.shortcut)}
                >
                  {t('screens:news.goToPage')}
                </button>
              )}
              <button
                className="btn"
                style={{ backgroundColor: '#475569' }}
                onClick={closeNewsModal}
              >
                {t('common:actions.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
