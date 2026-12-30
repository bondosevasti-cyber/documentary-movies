import { privacyOptOut, publicRoute } from './privacy';

/**
 * Google Analytics 4 for the React shell and every static/generated page.
 *
 * Official gtag.js integration with Consent Mode v2. Analytics cookies are
 * off by default: the Google script is not loaded until the visitor accepts
 * the consent prompt. DNT, Global Privacy Control, Smart TV mode, noindex
 * pages and private sections (Watchlist/History) never load it or send events.
 * Page paths use the existing privacy guard, so IDs, slugs, queries and search
 * terms are not sent to Google.
 */
export const GA_MEASUREMENT_ID = 'G-1V1PJVVE5M';
const CONSENT_KEY = 'docstream-analytics-consent';
const BANNER_ID = 'docstream-consent';
const STYLE_ID = 'docstream-consent-style';

type ConsentChoice = 'granted' | 'denied';
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  __docstreamGA4?: boolean;
};

let started = false;
let lastRoute = '';

function readConsent(): ConsentChoice | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch { return null; }
}

function storeConsent(value: ConsentChoice) {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* storage unavailable */ }
}

function isTvMode() {
  return document.documentElement.classList.contains('tv-mode') ||
    /(?:^|[?&])tv=1(?:&|$)/.test(location.search);
}

function permitted() {
  return !privacyOptOut(navigator, window.doNotTrack) && !isTvMode() &&
    publicRoute(location.href) !== null &&
    !document.querySelector('meta[name="robots"][content*="noindex" i]');
}

function disableGa() {
  try { (window as unknown as Record<string, unknown>)[`ga-disable-${GA_MEASUREMENT_ID}`] = true; } catch { /* ignore */ }
}

function track(force = false) {
  if (!started) return;
  const w = window as AnalyticsWindow;
  const route = permitted() ? publicRoute(location.href) : null;
  if (!route) { lastRoute = ''; return; }
  if (!force && route === lastRoute) return;
  lastRoute = route;
  w.gtag?.('event', 'page_view', {
    page_location: new URL(route, location.origin).href,
    page_path: route,
    page_title: document.title,
  });
}

function loadGa() {
  if (started) return;
  started = true;
  const w = window as AnalyticsWindow;
  if (!w.dataLayer) w.dataLayer = [];
  if (!w.gtag) {
    w.gtag = function () { w.dataLayer!.push(arguments); };
  }
  w.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  w.gtag('consent', 'update', { analytics_storage: 'granted' });
  w.gtag('js', new Date());
  w.gtag('config', GA_MEASUREMENT_ID, { send_page_view: false });
  if (!document.querySelector('script[data-docstream-ga4]')) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
    script.dataset.docstreamGa4 = 'true';
    document.head.append(script);
  }
  track(true);
}

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${BANNER_ID}{position:fixed;z-index:60;right:16px;bottom:max(18px,env(safe-area-inset-bottom));box-sizing:border-box;width:min(430px,calc(100vw - 24px));padding:16px 18px;border:1px solid #ffffff2b;border-radius:16px;background:#141219f5;color:#f4f2f7;font:500 13px/1.55 "Noto Sans Georgian",system-ui,sans-serif;box-shadow:0 18px 50px #00000073;backdrop-filter:blur(16px)}
#${BANNER_ID} p{margin:0 0 12px}
#${BANNER_ID} a{color:#ffb066;text-decoration:underline}
#${BANNER_ID} .ds-consent-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}
#${BANNER_ID} button{appearance:none;cursor:pointer;padding:9px 15px;border-radius:999px;border:1px solid #ffffff40;background:transparent;color:#fff;font:inherit;font-weight:700}
#${BANNER_ID} button[data-consent="granted"]{border-color:#ff7a00;background:#ff7a00;color:#17131a}
#${BANNER_ID} button:focus-visible{outline:2px solid #ffb066;outline-offset:2px}
html.tv-mode #${BANNER_ID}{display:none!important}
@media (max-width:880px){#${BANNER_ID}{right:12px;left:12px;width:auto;bottom:calc(68px + env(safe-area-inset-bottom))}}
`;
  document.head.append(style);
}

function hideBanner() {
  document.getElementById(BANNER_ID)?.remove();
}

function showBanner() {
  if (document.getElementById(BANNER_ID) || !permitted()) return;
  ensureStyles();
  const banner = document.createElement('section');
  banner.id = BANNER_ID;
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-modal', 'false');
  banner.setAttribute('aria-label', 'ანალიტიკური ქუქიების თანხმობა');
  banner.innerHTML = '<p>ვიყენებთ Google Analytics-ს, რომ გავიგოთ, როგორ იყენებთ საიტს. ანალიტიკური ქუქიები მხოლოდ თანხმობის შემდეგ ჩაირთვება. <a href="/privacy.html">კონფიდენციალურობა</a>.</p>' +
    '<div class="ds-consent-actions"><button type="button" data-consent="denied">უარი</button><button type="button" data-consent="granted">ვეთანხმები</button></div>';
  banner.querySelectorAll<HTMLButtonElement>('button[data-consent]').forEach(button => {
    button.addEventListener('click', () => decide(button.dataset.consent === 'granted' ? 'granted' : 'denied'));
  });
  document.body.append(banner);
}

function decide(choice: ConsentChoice) {
  storeConsent(choice);
  hideBanner();
  if (choice === 'granted') sync();
  else disableGa();
}

function sync() {
  if (isTvMode() || privacyOptOut(navigator, window.doNotTrack)) { hideBanner(); return; }
  const route = publicRoute(location.href);
  if (route === null) {
    hideBanner();
    if (started) lastRoute = '';
    return;
  }
  const consent = readConsent();
  if (consent === 'granted') {
    hideBanner();
    if (!permitted()) return;
    if (!started) loadGa(); else track();
    return;
  }
  if (consent === 'denied') { hideBanner(); return; }
  if (!permitted()) return;
  showBanner();
  if (started) track();
}

export function startGA4() {
  const w = window as AnalyticsWindow;
  if (w.__docstreamGA4) return;
  w.__docstreamGA4 = true;
  if (privacyOptOut(navigator, window.doNotTrack)) return;
  if (document.querySelector('meta[name="robots"][content*="noindex" i]')) return;

  window.addEventListener('docstream:tv-mode-on', () => {
    hideBanner();
    disableGa();
  });

  sync();
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method];
    history[method] = function (...args: Parameters<History[typeof method]>) {
      const result = original.apply(this, args);
      sync();
      return result;
    };
  }
  window.addEventListener('popstate', sync);
}
