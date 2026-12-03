(function () {
  var RELOAD_KEY = 'citadel-wire:boot-reload-ts';
  var RELOAD_COOLDOWN_MS = 30000;
  var WATCHDOG_TIMEOUT_MS = 5500;
  var CHUNK_ERROR_RE =
    /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Loading chunk|ChunkLoadError|Unable to preload CSS|Expected a JavaScript|MIME type/i;

  // Apply saved theme class before first paint so iOS PWA never flashes white.
  try {
    var root = document.documentElement;
    var raw = window.localStorage.getItem('nostr:app-config');
    var theme = 'dark';
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && (parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system')) {
        theme = parsed.theme;
      }
    }
    if (theme === 'system') {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
  } catch (e) {
    document.documentElement.classList.add('dark');
  }

  function buildCacheBustedUrl() {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('_cb', String(Date.now()));
      return url.toString();
    } catch (e) {
      return '/?_cb=' + String(Date.now());
    }
  }

  function recentlyReloaded() {
    try {
      var last = parseInt(window.sessionStorage.getItem(RELOAD_KEY) || '0', 10);
      return Number.isFinite(last) && last > 0 && Date.now() - last < RELOAD_COOLDOWN_MS;
    } catch (e) {
      return false;
    }
  }

  function markReloaded() {
    try {
      window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch (e) {
      // Ignore storage failures in private browsing
    }
  }

  function showRecoveryScreen() {
    if (window.__CITADEL_APP_MOUNTED__) return;
    var rootEl = document.getElementById('root');
    if (!rootEl || rootEl.childElementCount > 0) return;

    var isLight = document.documentElement.classList.contains('light');
    var wrapper = document.createElement('div');
    wrapper.setAttribute('data-boot-recovery', '1');
    wrapper.style.cssText =
      'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;' +
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'background:' + (isLight ? '#faf8f5' : '#080b12') + ';' +
      'color:' + (isLight ? '#161a22' : '#eef1f7') + ';';

    var card = document.createElement('div');
    card.style.cssText =
      'max-width:340px;width:100%;text-align:center;padding:28px 22px;border-radius:18px;' +
      'border:1px solid ' + (isLight ? 'rgba(22,26,34,0.12)' : 'rgba(255,255,255,0.12)') + ';' +
      'background:' + (isLight ? '#ffffff' : '#111622') + ';';

    var title = document.createElement('div');
    title.textContent = 'CITADEL WIRE';
    title.style.cssText = 'font-size:15px;font-weight:900;letter-spacing:0.06em;margin-bottom:10px;color:#f59e0b;';

    var msg = document.createElement('p');
    msg.textContent = 'A new version was deployed or your connection was interrupted. Tap below to reload.';
    msg.style.cssText =
      'margin:0 0 18px;font-size:13px;line-height:1.5;' +
      'color:' + (isLight ? '#4b5563' : '#9aa4b8') + ';';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Reload CITADEL WIRE';
    btn.style.cssText =
      'width:100%;padding:11px 16px;border-radius:999px;border:0;cursor:pointer;' +
      'background:#f59e0b;color:#0b0e14;font-size:13px;font-weight:700;';
    btn.addEventListener('click', function () {
      try {
        window.sessionStorage.removeItem(RELOAD_KEY);
      } catch (e) {}
      window.location.replace(buildCacheBustedUrl());
    });

    card.appendChild(title);
    card.appendChild(msg);
    card.appendChild(btn);
    wrapper.appendChild(card);
    rootEl.appendChild(wrapper);
  }

  function recoverBoot(reason, force) {
    if (!force && recentlyReloaded()) {
      showRecoveryScreen();
      return false;
    }
    markReloaded();
    window.location.replace(buildCacheBustedUrl());
    return true;
  }

  window.__CITADEL_RECOVER_BOOT__ = recoverBoot;

  // Catch failed script/CSS asset loads (e.g. stale index.html referencing deleted hashed bundles after deploy)
  window.addEventListener(
    'error',
    function (event) {
      var target = event && event.target;
      if (target && target !== window) {
        var tag = target.tagName;
        var src = target.src || target.href || '';
        if (
          (tag === 'SCRIPT' || (tag === 'LINK' && target.rel === 'stylesheet')) &&
          src &&
          src.indexOf(window.location.origin) === 0
        ) {
          recoverBoot('asset-load-error', false);
          return;
        }
      }

      var message = event && event.message ? String(event.message) : '';
      if (message && CHUNK_ERROR_RE.test(message)) {
        recoverBoot('script-error', false);
      }
    },
    true,
  );

  // Catch Vite preload failures for dynamic route chunks
  window.addEventListener('vite:preloadError', function (event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    recoverBoot('vite-preload-error', false);
  });

  // Catch rejected dynamic imports (Safari: "Importing a module script failed")
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    var text = typeof reason === 'string' ? reason : (reason && reason.message ? String(reason.message) : '');
    if (text && CHUNK_ERROR_RE.test(text)) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      recoverBoot('chunk-rejection', false);
    }
  });

  // Handle iOS standalone PWA bfcache restore when WebKit discarded the DOM
  window.addEventListener('pageshow', function (event) {
    if (event && event.persisted) {
      var rootEl = document.getElementById('root');
      if (!rootEl || rootEl.childElementCount === 0) {
        recoverBoot('bfcache-empty-root', false);
      }
    }
  });

  // Watchdog: if React has not mounted after 5.5s (e.g. Safari silently dropped a 404 HTML module script),
  // auto-recover with a cache-busted reload once, or show a dark Tap-to-Reload card if offline.
  window.setTimeout(function () {
    if (window.__CITADEL_APP_MOUNTED__) return;
    var rootEl = document.getElementById('root');
    if (rootEl && rootEl.childElementCount > 0 && !rootEl.querySelector('[data-boot-recovery]')) {
      return;
    }
    recoverBoot('boot-timeout', false);
  }, WATCHDOG_TIMEOUT_MS);
})();
