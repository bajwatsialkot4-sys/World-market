import React from 'react';
import ReactDOM from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import './index.css';
import App from './App';
import { StoreProvider } from './context/StoreContext';
import { ShopperProvider } from './context/ShopperContext';
// @ts-ignore - virtual module handled by vite-plugin-pwa
import { registerSW } from 'virtual:pwa-register';

// Register Service Worker for PWA without blocking confirm() dialogs
const updateSW = registerSW({
  onNeedRefresh() {
    updateSW(true).catch(() => {});
  },
  onOfflineReady() {}
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <HelmetProvider>
      <StoreProvider>
        <ShopperProvider>
          <App />
        </ShopperProvider>
      </StoreProvider>
    </HelmetProvider>
  </React.StrictMode>
);
