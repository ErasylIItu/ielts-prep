// Service worker: offline app shell (cache-first), Wikipedia/Wikinews texts
// (network-first with cache fallback, used in stage 3). Gemini requests are never cached here —
// AI answers are cached in IndexedDB by the app itself.
// Bump VERSION whenever any file changes so users get the update prompt.
const VERSION = 'v1.20.0';
const SHELL = `shell-${VERSION}`;
const TEXTS = 'texts-v1';
// Recorded examiner clips: kept across app versions, downloaded when first played.
// Change the name if the clips are ever re-recorded with another voice.
const VOICE = 'voice-v1';

const ASSETS = [
  './', 'index.html', 'privacy.html', 'manifest.json',
  'css/tokens.css', 'css/app.css',
  'fonts/fonts.css',
  'fonts/inter-latin.woff2', 'fonts/inter-latin-ext.woff2', 'fonts/inter-cyrillic.woff2', 'fonts/inter-cyrillic-ext.woff2',
  'fonts/source-serif-4-latin.woff2', 'fonts/source-serif-4-latin-ext.woff2', 'fonts/source-serif-4-cyrillic.woff2', 'fonts/source-serif-4-cyrillic-ext.woff2',
  'icons/icon.svg', 'icons/apple-touch-icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'js/app.js', 'js/config.js', 'js/db.js', 'js/auth.js', 'js/sync.js', 'js/dates.js', 'js/settings.js', 'js/log.js', 'js/words.js', 'js/srs.js',
  'js/planner.js', 'js/flow.js', 'js/prompts.js', 'js/grammar-topics.js', 'js/i18n.js', 'js/i18n-ru.js',
  'js/ai/gemini.js', 'js/ai/validate.js',
  'js/grammar/state.js',
  'js/ui/components.js', 'js/ui/icons.js', 'js/ui/swipe.js', 'js/ui/exercise.js', 'js/ui/word-form.js', 'js/ui/word-lookup.js',
  'js/screens/today.js', 'js/screens/analytics.js', 'js/screens/settings.js',
  'js/screens/vocab.js', 'js/screens/word-add.js', 'js/screens/word-import.js', 'js/screens/word-detail.js',
  'js/screens/review.js', 'js/screens/practice.js',
  'js/screens/grammar.js', 'js/screens/topic.js', 'js/screens/grammar-review.js', 'js/screens/diagnostic.js', 'js/screens/topic-add.js',
  'js/screens/reading.js', 'js/screens/reading-text.js', 'js/reading/wiki.js', 'js/reading/state.js', 'js/reading/layout.js',
  'js/screens/writing.js', 'js/screens/essay.js', 'js/writing/state.js', 'js/screens/writing-guide.js', 'js/ui/essay-help.js', 'js/ui/access-code.js', 'js/ui/codes-panel.js', 'js/screens/speaking-guide.js', 'js/data/speaking-guide.js', 'js/data/essay-guide.js',
  'js/screens/speaking.js', 'js/screens/speaking-session.js', 'js/screens/speaking-result.js',
  'js/speaking/state.js', 'js/speaking/recorder.js', 'js/speaking/voice.js', 'js/speaking/ui.js',
  'js/data/speaking-topics.js', 'js/data/speaking-phrases.js', 'js/data/examiner-lines.js', 'js/data/examiner-audio.js',
  'js/screens/library.js', 'js/screens/sort.js', 'js/ui/library-sheet.js', 'js/vocab-library.js', 'js/data/wordlist.js', 'js/data/wordlist-extra.js', 'js/data/wordlist-more.js', 'js/data/phrases.js',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' bypasses the browser's HTTP cache (GitHub Pages allows 10 minutes),
  // so a new version never stores stale copies of the files.
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

const isWiki = (url) => /(^|\.)wiki(pedia|news)\.org$/.test(url.hostname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Wikipedia / Wikinews API: network first, fall back to the last saved copy.
  if (isWiki(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(TEXTS);
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        const hit = await cache.match(req);
        if (hit) return hit;
        throw new Error('offline');
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Examiner clips: cache first. Always fetch and store the whole file (audio may ask for byte ranges).
  if (url.pathname.includes('/audio/examiner/')) {
    event.respondWith((async () => {
      const cache = await caches.open(VOICE);
      const hit = await cache.match(url.href);
      if (hit) return hit;
      const res = await fetch(url.href);
      if (res.ok && res.status === 200) cache.put(url.href, res.clone());
      return res;
    })());
    return;
  }

  // Navigations → the cached app shell (hash routing means one HTML file).
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(req); }
      catch { return (await caches.match('index.html')) || (await caches.match('./')); }
    })());
    return;
  }

  // Static assets: cache first, then network (and store).
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') {
      const cache = await caches.open(SHELL);
      cache.put(req, res.clone());
    }
    return res;
  })());
});
