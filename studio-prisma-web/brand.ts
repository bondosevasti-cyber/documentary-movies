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
  /**
   * Primary positioning. Used in the homepage title, the about page and the
   * footer. It describes work DocStream does on its own releases, not a claim
   * about individual titles: those need the verified list below.
   */
  positioning: 'კინემატოგრაფიული ხარისხის ქართული გახმოვანება',
  /** Primary slogan. */
  slogan: 'იგრძენი კინო ქართულად.',
  /** Supporting description of the dubbing work. */
  dubbingDescription:
    'კინემატოგრაფიული ხარისხის მრავალხმიანი გახმოვანება, პერსონაჟების ინდივიდუალური ხმები, ემოციური შესრულება და სცენის შესაბამისი ხმოვანი ეფექტები — სრულფასოვანი კინემატოგრაფიული გამოცდილება ქართულ ენაზე.',
  /** What the dubbing process covers, as short factual statements. */
  dubbingPoints: [
    { title: 'მრავალხმიანი გახმოვანება', text: 'თითოეულ პერსონაჟს საკუთარი მსახიობი ახმოვანებს.' },
    { title: 'ინდივიდუალური ხმები', text: 'ხმა ერგება პერსონაჟის ასაკს, ხასიათსა და სცენას.' },
    { title: 'ბუნებრივი ქართული დიალოგი', text: 'დიალოგი ქართულად ბუნებრივად ჟღერს, არა თარგმანის კითხვით.' },
    { title: 'ემოციური შესრულება', text: 'ინტონაცია მიჰყვება სცენის დრამატურგიას.' },
    { title: 'ტელეფონისა და რადიოს ეფექტები', text: 'ხმა მილს, რადიოსა და ჩაწერას ჟღერს ისე, როგორც კადრში.' },
    { title: 'აჩრდილოვანი და ურჩხულის ხმები', text: 'პერსონაჟის ხმა იცვლება ფორმის მიხედვით.' },
    { title: 'რობოტული და ელექტრონული ხმები', text: 'მექანიკური ტემბრი და დამუშავება — სცენის ლოგიკით.' },
    { title: 'ექო და რევერბერაცია', text: 'დარბაზის, გამოქვაბულისა და ღია სივრცის ჟღერადობა.' },
    { title: 'დისტანციის დამუშავება', text: 'მანძილი ბგერაში იგრძნობა, არა მხოლოდ ხმის სიმაღლეში.' },
    { title: 'ხმოვანი დიზაინი', text: 'დიალოგი, მუსიკა და შუალედები ერთმანეთს არ ფარავს.' },
    { title: 'კინემატოგრაფიული მიქსი', text: 'ბალანსი შენარჩუნებულია ყურსასმენსა და ტელევიზორზე.' },
    { title: 'ორიგინალური ატმოსფერო', text: 'ორიგინალის ხმოვანი განწყობა არ იკარგება.' },
  ],
  /**
   * Badges for a single title. A badge is shown only when that title's id is
   * on the verified list (studio/seo/dubbing-verified.json), because the site
   * must not claim a quality level it cannot prove for that release.
   */
  dubbingBadges: {
    cinematic: 'კინემატოგრაფიული გახმოვანება',
    multiVoice: 'მრავალხმიანი გახმოვანება',
    georgianAudio: 'ქართული აუდიო',
  },
  /** Canonical site origin (no trailing slash). Override with SEO_SITE_URL. */
  siteUrl: ((typeof process !== 'undefined' && process.env.SEO_SITE_URL) || 'https://www.docstream.live').replace(/\/+$/, ''),
  /** Homepage <title>. */
  defaultTitle: 'DocStream — კინემატოგრაფიული გახმოვანება ქართულად',
  /** Homepage meta description / Open Graph description (kept under 155 chars). */
  defaultDescription:
    'DocStream: კინემატოგრაფიული ხარისხის ქართული გახმოვანება — მრავალხმიანი დუბლირება, პერსონაჟების ინდივიდუალური ხმები და ფილმების კატალოგი.',
  /** Homepage <h1> (rendered visually hidden above the catalog). */
  homeHeading: 'დოკსტრიმი — კინემატოგრაფიული ხარისხის ქართული გახმოვანება',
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
