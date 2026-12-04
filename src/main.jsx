// URLの末尾スラッシュ補正（PWAでのホーム画面追加時の階層ズレバグ対策）
// 例: /MiniCardBattle のようにスラッシュなしでアクセスされた場合、末尾にスラッシュを付与してリダイレクトします
if (
  typeof window !== 'undefined' &&
  window.location.pathname &&
  !window.location.pathname.endsWith('/') &&
  !window.location.pathname.endsWith('.html')
) {
  window.location.replace(
    window.location.pathname +
      '/' +
      window.location.search +
      window.location.hash
  );
}

import React from 'react';
import ReactDOM from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import i18n from './i18n/index.js';
import './styles/style.css';
import { installGlobalErrorReporter } from './utils/errorReporter.js';

// グローバルエラーレポーターをインストール（index.htmlのインラインスクリプトから利用可能にする）
installGlobalErrorReporter();

// 既存のコンテナ内で React アプリを初期化
const container = document.getElementById('app-container');
if (container) {
  const root = ReactDOM.createRoot(container);
  root.render(
    <React.StrictMode>
      <I18nextProvider i18n={i18n}>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </I18nextProvider>
    </React.StrictMode>
  );
} else {
  console.error("ルート要素 'app-container' が見つかりませんでした");
}

// Service Worker の登録とストレージの永続化
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // 開発サーバー（Vite dev）では SW の Cache-First が /src/*.js の古い版を返し
    // モジュール更新不整合を引き起こすため登録せず、既存の登録済み SW も解除する
    if (import.meta.env.DEV) {
      const appScope = new URL(
        import.meta.env.BASE_URL || './',
        window.location.href
      ).href;
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((reg) => {
            if (reg.scope === appScope) {
              reg.unregister().catch(() => {});
            }
          });
        })
        .catch(() => {});
      return;
    }

    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}service-worker.js`)
      .then((registration) => {
        console.log(
          '[Service Worker] Registered with scope:',
          registration.scope
        );
      })
      .catch((error) => {
        console.error('[Service Worker] Registration failed:', error);
      });
  });
}

if (navigator.storage && navigator.storage.persist) {
  navigator.storage
    .persist()
    .then((persisted) => {
      if (persisted) {
        console.log('[Storage] Persistent storage granted.');
      } else {
        console.log(
          '[Storage] Persistent storage not granted (auto-cleanup active).'
        );
      }
    })
    .catch((err) => {
      console.error('[Storage] Persistent storage request error:', err);
    });
}
