// This module is shared by the browser and the HTML build pass.
const PRIVATE_SEGMENT = /^(?:admin(?:[._-].*)?|api|_.*|internal|private|auth|login|logout|sign-?in|sign-?up|account|profile|settings|billing|dashboard|callback|reset-password|drafts?|preview)(?:\.html)?$/i;
const PRIVATE_SECTIONS = new Set(['Watchlist', 'History']);
const SECTIONS = new Set(['Home', 'Movies', 'Videos', 'Articles', 'TV Series', 'Discover']);
const PUBLIC_FILES = new Set(['/', '/index.html', '/about.html', '/privacy.html', '/terms.html', '/watch_movie.html', '/watch_video.html', '/watch_article.html', '/articles.html']);
const HUBS = new Set(['/films/', '/series/', '/videos/', '/articles/']);

export function publicRoute(input: string): string | null {
  try {
    const url = new URL(input, 'https://docstream.invalid');
    const decoded = decodeURIComponent(url.pathname);
    const pathname = decoded === '/index.html' ? decoded : decoded.replace(/\/index\.html$/, '/');
    const segments = pathname.split('/').filter(Boolean);
    const section = url.searchParams.get('section');
    if (PRIVATE_SECTIONS.has(section || '')) return null;
    if (/^\/series\/[^/]+\/season-\d+\/?$/.test(pathname))return '/series/[slug]/season-[season]/';
    if (/^\/series\/[^/]+\/season-\d+\/episode-\d+\/?$/.test(pathname))
      return '/series/[slug]/season-[season]/episode-[episode]/';
    if (/^\/(film|series|video|article)\/[^/]+\/?$/.test(pathname))
      return `/${segments[0]}/[slug]/`;
    if (segments.some(segment => PRIVATE_SEGMENT.test(segment)) || pathname === '/404.html') return null;
    if ((pathname === '/' || pathname === '/index.html') && section && SECTIONS.has(section))
      return `/catalog/${section === 'TV Series' ? 'series' : section.toLowerCase()}`;
    if (PUBLIC_FILES.has(pathname)) return pathname;
    if (HUBS.has(pathname)) return pathname;
    // Future public pages are measured without transmitting arbitrary path data.
    return '/[public-page]/';
  } catch { return null; }
}

export function privacyOptOut(browser: { doNotTrack?: string | null; msDoNotTrack?: string | null; globalPrivacyControl?: boolean }, windowDnt?: string | null): boolean {
  return browser.globalPrivacyControl === true || [browser.doNotTrack, browser.msDoNotTrack, windowDnt]
    .some(value => value === '1' || value?.toLowerCase() === 'yes');
}
