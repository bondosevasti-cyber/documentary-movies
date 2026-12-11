/**
 * Single source of truth for the site's brand identity.
 *
 * Every generated page, sitemap entry and JSON-LD node reads the brand from
 * here, so a future rename only has to be made once. The legacy static pages
 * (about.html, watch_movie.html, …) are hand-written HTML and keep their text
 * inline; they are not generated.
 */
export const BRAND = {
  /** Primary brand name, used in <title>, og:site_name and schema.org. */
  name: 'DocStream',
  /** Georgian brand name, used where the page language is Georgian. */
  nameKa: 'დოკსტრიმი',
  /** Combined identity shown in the header, footer and share previews. */
  combined: 'DocStream — დოკსტრიმი',
  /** Canonical site origin (no trailing slash). Override with SEO_SITE_URL. */
  siteUrl: (process.env.SEO_SITE_URL || 'https://www.docstream.live').replace(/\/+$/, ''),
  /** Homepage <title>. */
  defaultTitle: 'DocStream — დოკსტრიმი | ფილმები და სერიალები ქართულად',
  /** Homepage meta description / Open Graph description. */
  defaultDescription:
    'DocStream — დოკსტრიმი. ფილმების, სერიალების, ანიმაციის, ვიდეოებისა და სტატიების კატალოგი. იხილეთ აღწერები, სეზონები და ხელმისაწვდომი ეპიზოდები.',
  /** Homepage <h1> (rendered visually hidden above the catalog). */
  homeHeading: 'დოკსტრიმი — ფილმები, სერიალები, ანიმაცია და ვიდეოები',
  /** Organization metadata for schema.org. */
  organization: {
    name: 'DocStream',
    alternateName: 'დოკსტრიმი',
  },
  /** Social sharing defaults. */
  social: {
    siteName: 'DocStream',
    locale: 'ka_GE',
    image: '/images/og/docstream-home-1200x630.png',
    imageWidth: 1200,
    imageHeight: 630,
    handle: '',
  },
  /** Official square brand mark (supplied by the owner), used in Organization.logo. */
  logo: '/images/brand/docstream-logo.png',
  logoWidth: 512,
  logoHeight: 512,
  /** Small mark for app/manifest contexts. */
  mark: '/images/brand/docstream-logo.png',
  /** The related dubbing and localization studio. */
  studio: {
    name: 'DocStreamer',
    url: 'https://docstreamer.online/',
  },
  /** Content language. */
  lang: 'ka',
} as const;
