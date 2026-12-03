import { createRoot } from 'react-dom/client';

// Import polyfills first
import './lib/polyfills.ts';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import App from './App.tsx';
import './index.css';

import '@fontsource-variable/inter';

declare global {
  interface Window {
    __CITADEL_APP_MOUNTED__?: boolean;
    __CITADEL_RECOVER_BOOT__?: (reason?: string, force?: boolean) => boolean;
  }
}

// Signal to /boot-guard.js that the main bundle loaded and React is mounting.
window.__CITADEL_APP_MOUNTED__ = true;

// Strip transient cache-busting query param once the fresh bundle has booted.
try {
  const url = new URL(window.location.href);
  if (url.searchParams.has('_cb')) {
    url.searchParams.delete('_cb');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
} catch {
  // Ignore URL parsing errors
}

const rootElement = document.getElementById("root")!;
// Clear any boot-recovery fallback UI before React mounts.
if (rootElement.querySelector('[data-boot-recovery]')) {
  rootElement.replaceChildren();
}

createRoot(rootElement).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
