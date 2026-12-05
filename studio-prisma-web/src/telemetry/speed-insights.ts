import { injectSpeedInsights, type BeforeSendMiddleware } from '@vercel/speed-insights';
import { privacyOptOut, publicRoute } from './privacy';

declare global {
  interface Window { __docstreamSpeedInsights?: boolean; doNotTrack?: string; }
  interface Navigator { globalPrivacyControl?: boolean; msDoNotTrack?: string; }
}

function optedOut() { return privacyOptOut(navigator, window.doNotTrack); }
function measurable() {
  return !optedOut() && publicRoute(location.href) !== null &&
    !document.querySelector('meta[name="robots"][content*="noindex" i]');
}

const beforeSend: BeforeSendMiddleware = event => {
  if (!measurable()) return null;
  const route = publicRoute(event.url);
  if (!route) return null;
  // No query strings, fragments, IDs, slugs, search terms or URL credentials.
  // The collector's route comes from setRoute below (the SDK only rewrites URL here).
  return { type: 'vital', url: new URL(route, location.origin).href, route };
};

export function startSpeedInsights() {
  if (window.__docstreamSpeedInsights || optedOut()) return;
  window.__docstreamSpeedInsights = true;
  let controller: ReturnType<typeof injectSpeedInsights> = null;
  const updateRoute = () => {
    if (!measurable()) { controller?.setRoute(null); return; }
    if (controller) { controller.setRoute(publicRoute(location.href)); return; }
    controller = injectSpeedInsights({
      framework: 'vite', sampleRate: 0.1, softNavs: true, debug: false,
      route: publicRoute(location.href), beforeSend,
      // Standard, blockable endpoints. No alternate collector or blocker bypass.
      scriptSrc: '/_vercel/speed-insights/script.js',
      endpoint: '/_vercel/speed-insights/vitals',
    });
  };
  updateRoute();
  // Also handle entering a public section after opening a private library view.
  // Preserve native return values, arguments and history behaviour for this SPA.
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method];
    history[method] = function (...args: Parameters<History[typeof method]>) {
      const result = original.apply(this, args);
      updateRoute();
      return result;
    };
  }
  window.addEventListener('popstate', updateRoute);
}

startSpeedInsights();
