import { featuredItems } from './lib/featured';
import { BRAND } from '../brand';
import { useEffect, useMemo, useState } from 'react';
import '../../cinema-shell.css';
import './cinema.css';
import { AppHeader } from './components/AppHeader';
import { CatalogSkeleton } from './components/CatalogSkeleton';
import { DocumentsView } from './components/DocumentsView';
import { GenreRail } from './components/GenreRail';
import { HeroCarousel } from './components/HeroCarousel';
import { MediaCard } from './components/MediaCard';
import { MediaRail } from './components/MediaRail';
import { SearchOverlay } from './components/SearchOverlay';
import { StudioRail } from './components/StudioRail';
import { TopRankRail } from './components/TopRankRail';
import { loadSection, sectionLabels, type CatalogItem, type Section } from './data/catalog';
import type { ActiveNavTab } from './types';

const isSection = (value: string): value is Section => Object.hasOwn(sectionLabels, value);
const RECENT_LIMIT = 12;

function initialTab(): ActiveNavTab {
  const value = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('section') || 'Home';
  return isSection(value) || value === 'Watchlist' || value === 'History' || value === 'TV Series' || value === 'Discover' || value === 'Documents' ? value : 'Home';
}

function readSaved(key: string): CatalogItem[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(item => item && isSection(item.section) && typeof item.href === 'string' && Array.isArray(item.categories)) : [];
  } catch { return []; }
}

export interface InitialCatalog { items: CatalogItem[]; categories: string[]; mobileBackdrops?: Record<string, string> }
export default function CatalogApp({initialCatalog}: {initialCatalog?: InitialCatalog} = {}) {
  const initialMovies = initialCatalog && ['Home','Movies','TV Series','Discover'].includes(initialTab()) ? initialCatalog : undefined;
  const [activeTab, setActiveTab] = useState<ActiveNavTab>(initialTab);
  const [category, setCategory] = useState<string | null>(null);
  const [items, setItems] = useState<CatalogItem[]>(initialMovies?.items || []);
  const [categories, setCategories] = useState<string[]>(initialMovies?.categories || []);
  const [loading, setLoading] = useState(!initialMovies);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [retry, setRetry] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem('prisma-theme') !== 'soft'; } catch { return true; }
  });
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).has('search'));
  const [saved, setSaved] = useState(() => readSaved('prisma-saved'));
  const [history, setHistory] = useState(() => readSaved('prisma-history'));
  const [genre, setGenre] = useState<string | null>(null);
  const home = activeTab === 'Home';
  const documents = activeTab === 'Documents';
  const section = isSection(activeTab) ? activeTab
    : home || activeTab === 'TV Series' || activeTab === 'Discover' ? 'Movies' : null;

  useEffect(() => {
    try { localStorage.setItem('prisma-theme', darkMode ? 'dark' : 'soft'); } catch { /* storage unavailable */ }
    // The shell paints the page background, so the theme class belongs on <body>.
    document.body.classList.toggle('cinema-soft', !darkMode);
    return () => document.body.classList.remove('cinema-soft');
  }, [darkMode]);

  const selectTab = (tab: ActiveNavTab) => {
    setActiveTab(tab);
    setCategory(null);
    const url = new URL(location.href);
    if (tab === 'Home') url.searchParams.delete('section');
    else url.searchParams.set('section', tab);
    url.searchParams.delete('search');
    if (url.href !== location.href) window.history.pushState({}, '', url);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const onPop = () => { setActiveTab(initialTab()); setCategory(null); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setWarning('');
    const snapshot = section === 'Movies' ? initialCatalog : undefined;
    setItems(snapshot?.items || []);
    setCategories(snapshot?.categories || []);
    if (!section) { setLoading(false); return () => controller.abort(); }
    setLoading(!snapshot);
    loadSection(section, controller.signal).then(result => {
      if (!controller.signal.aborted) { setItems(result.items); setCategories(result.categories); setWarning(result.categoryWarning); }
    }).catch(loadError => { if (!controller.signal.aborted) { if (snapshot) setWarning(loadError.message); else setError(loadError.message); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [section, retry, initialCatalog]);

  useEffect(() => {
    if (!category) return;
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [category]);

  useEffect(() => { try { localStorage.setItem('prisma-saved', JSON.stringify(saved)); } catch { /* ignore quota */ } }, [saved]);
  useEffect(() => { try { localStorage.setItem('prisma-history', JSON.stringify(history)); } catch { /* ignore quota */ } }, [history]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSearchOpen(false);
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') { event.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Rows ease into place as they are scrolled to, matching the reference site.
  useEffect(() => {
    const root = document.querySelector('.cinema-content');
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('.content-rail, .catalog-section, .genre-block'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.classList.add('reveal-ready');
    if (reduced || !('IntersectionObserver' in window)) {
      targets.forEach(element => element.classList.add('is-visible'));
      return () => { root.classList.remove('reveal-ready'); };
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -8% 0px' });
    const watch = (element: Element) => {
      if (!element.classList.contains('is-visible')) observer.observe(element);
    };
    targets.forEach(watch);
    // Rows can be replaced as the catalogue re-renders; a replaced row must
    // still be observed or it would stay invisible.
    const mutations = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (!(node instanceof HTMLElement)) return;
        if (node.matches('.content-rail, .catalog-section, .genre-block')) watch(node);
        node.querySelectorAll('.content-rail, .catalog-section, .genre-block').forEach(watch);
      }));
    });
    mutations.observe(root, { childList: true, subtree: true });
    return () => { mutations.disconnect(); observer.disconnect(); root.classList.remove('reveal-ready'); };
  }, [loading, activeTab, category, items.length]);

  const remember = (item: CatalogItem) => {
    const next = [item, ...history.filter(entry => entry.id !== item.id)].slice(0, 50);
    try { localStorage.setItem('prisma-history', JSON.stringify(next)); } catch { /* ignore quota */ }
    setHistory(next);
  };
  const open = (item: CatalogItem) => {
    remember(item);
    if (item.section === 'Articles') location.assign(item.href);
    else location.assign(`${item.href}${item.href.includes('?') ? '&' : '?'}play=1`);
  };
  const visit = (item: CatalogItem) => {
    remember(item);
    location.assign(item.section === 'Videos' ? `${item.href}${item.href.includes('?') ? '&' : '?'}play=1` : item.href);
  };
  const toggleSaved = (item: CatalogItem) => setSaved(prev => prev.some(entry => entry.id === item.id) ? prev.filter(entry => entry.id !== item.id) : [...prev, item]);

  const source = activeTab === 'Watchlist' ? saved
    : activeTab === 'History' ? history
    : activeTab === 'TV Series' ? items.filter(item => item.isSeries)
    : activeTab === 'Movies' ? items.filter(item => !item.isSeries) : items;
  const availableCategories = section === 'Articles' ? categories : [...new Set(source.flatMap(item => item.categories))];
  const filtered = source.filter(item => (!category || item.categories.includes(category))
    && (!['Movies', 'TV Series'].includes(activeTab) || !item.comingSoon));
  const title = isSection(activeTab) ? sectionLabels[activeTab]
    : { Watchlist: 'შენახული', History: 'ისტორია', 'TV Series': 'სერიალები', Discover: 'აღმოაჩინე', Home: 'კატალოგი', Categories: 'კატეგორიები', Documents: 'დოკუმენტები' }[activeTab];
  const savedIds = useMemo(() => new Set(saved.map(item => item.id)), [saved]);
  const fresh = source.filter(item => !item.comingSoon);
  const freshMovies = fresh.filter(item => !item.isSeries);
  const freshSeries = fresh.filter(item => item.isSeries);
  const ranked = source.filter(item => item.topPosition != null && item.topPosition >= 1 && item.topPosition <= 10).sort((a, b) => a.topPosition! - b.topPosition!);
  const topMovies = ranked.filter(item => !item.isSeries).slice(0, 10);
  const topSeries = ranked.filter(item => item.isSeries).slice(0, 10);
  const topRated = fresh.filter(item => item.rating > 0).sort((a, b) => b.rating - a.rating)
    .slice(0, 10).map((item, index) => ({ ...item, topPosition: index + 1 }));
  const browsing = !category && !!section && activeTab !== 'Discover';
  const featured = browsing ? featuredItems(source) : [];
  const comingSoon = source.filter(item => item.comingSoon);
  const recent = home ? history.slice(0, 12) : history.filter(item => item.section === section).slice(0, 12);
  const activeGenre = genre && availableCategories.includes(genre) ? genre : fresh[0]?.categories[0];
  const genreItems = activeGenre ? source.filter(item => item.categories.includes(activeGenre)) : [];
  const card = (item: CatalogItem) => (
    <MediaCard key={item.id} item={item} saved={savedIds.has(item.id)} onOpen={visit} onToggleSave={toggleSaved} />
  );

  return (
    <div className={`cinema-app ${darkMode ? '' : 'cinema-soft'}`}>
      <AppHeader active={activeTab} scrolled={scrolled || !browsing} dark={darkMode} onSelect={selectTab} onSearch={() => setSearchOpen(true)} onToggleTheme={() => setDarkMode(value => !value)} />
      {/* One H1 per page: the hero owns it when a hero is rendered. */}
      {!(browsing && featured.length > 0) && <h1 className="sr-only">{BRAND.homeHeading}</h1>}
      <main>
        {documents ? <div className="cinema-content without-hero"><DocumentsView /></div> : loading ? <CatalogSkeleton /> : error ? (
          <div className="cinema-status" role="alert">{error}<button type="button" onClick={() => setRetry(value => value + 1)}>ხელახლა ცდა</button></div>
        ) : (
          <>
            {browsing && featured.length > 0 && (
              <HeroCarousel
                key={featured.map(item => item.id).join('|')}
                items={featured}
                mobileBackdrops={initialCatalog?.mobileBackdrops}
                savedIds={savedIds}
                actionLabel={activeTab === 'Articles' ? 'წაკითხვა' : 'ყურება'}
                onPlay={open}
                onMore={visit}
                onToggleSave={toggleSaved}
              />
            )}
            <div className={`cinema-content ${browsing && featured.length ? 'with-hero' : 'without-hero'}`}>
              {browsing && recent.length > 0 && <MediaRail eyebrow="განაგრძე" title="ბოლოს გახსნილი" onSeeAll={() => selectTab('History')}>{recent.map(card)}</MediaRail>}
              {browsing && (home || activeTab === 'Movies') && <TopRankRail title="TOP 10 ფილმები" items={topMovies} onOpen={visit} onSeeAll={() => selectTab('Movies')} />}
              {browsing && (home || activeTab === 'TV Series') && <TopRankRail title="TOP 10 სერიალები" items={topSeries} onOpen={visit} onSeeAll={() => selectTab('TV Series')} />}
              {home && !category && <StudioRail items={source} renderCard={card} />}
              {browsing && freshMovies.length > 0 && (
                <MediaRail eyebrow="კატალოგში დამატებული" title={home ? 'ახლად დამატებული ფილმები' : 'ახალი დამატებული'}>{freshMovies.slice(0, RECENT_LIMIT).map(card)}</MediaRail>
              )}
              {browsing && freshSeries.length > 0 && <MediaRail eyebrow="კატალოგში დამატებული" title="ახალი სერიალები">{freshSeries.slice(0, RECENT_LIMIT).map(card)}</MediaRail>}
              {home && !category && freshMovies.length > RECENT_LIMIT && <MediaRail title="ფილმები" onSeeAll={() => selectTab('Movies')}>{freshMovies.slice(RECENT_LIMIT, RECENT_LIMIT * 2).map(card)}</MediaRail>}
              {home && !category && freshSeries.length > RECENT_LIMIT && <MediaRail title="სერიალები" onSeeAll={() => selectTab('TV Series')}>{freshSeries.slice(RECENT_LIMIT, RECENT_LIMIT * 2).map(card)}</MediaRail>}
              {home && !category && <TopRankRail eyebrow="მაყურებლის რჩეული" title="მაღალრეიტინგული" items={topRated} onOpen={visit} onSeeAll={() => selectTab('Discover')} />}
              {browsing && comingSoon.length > 0 && <MediaRail eyebrow="ანონსი" title="მალე დაემატება">{comingSoon.map(card)}</MediaRail>}
              {browsing && activeGenre && (
                <div className="genre-block">
                  <GenreRail categories={availableCategories} items={source} active={activeGenre} onSelect={setGenre} />
                  <MediaRail key={activeGenre} title={activeGenre} onSeeAll={() => setCategory(activeGenre)}>
                    {genreItems.slice(0, 12).map(card)}
                  </MediaRail>
                </div>
              )}
              {(!home || category || !fresh.length) && <section className="catalog-section">
                <div className="catalog-heading">
                  <div>
                    <p className="eyebrow">{category ? 'კატეგორია' : 'კატალოგი'}</p>
                    <h2>{category || title}</h2>
                  </div>
                </div>
                <div className="cinema-categories" aria-label="კატეგორიები">
                  {[null, ...availableCategories].map(value => (
                    <button type="button" key={value ?? '__all'} aria-pressed={category === value} onClick={() => setCategory(value)}>{value ?? 'ყველა'}</button>
                  ))}
                </div>
                {warning && <p role="status">{warning}</p>}
                <div className="catalog-count">{filtered.length} ჩანაწერი</div>
                {filtered.length
                  ? <div className="cinema-grid">{filtered.map(card)}</div>
                  : <p className="cinema-empty" role="status">{category ? 'ამ არჩევანით ჩანაწერი ვერ მოიძებნა.' : 'ამ განყოფილებაში ჯერ ჩანაწერები არ არის.'}</p>}
              </section>}
            </div>
          </>
        )}
      </main>
      <footer className="cinema-footer">
        <div className="footer-panel">
          <div className="footer-top">
            <div className="footer-brand-block">
              <div className="footer-brand"><img src={BRAND.logo} width={24} height={24} alt={`${BRAND.name} — ${BRAND.nameKa}`} loading="lazy" /> {BRAND.combined}</div>
              <p>{BRAND.slogan} {BRAND.positioning}.</p>
            </div>
            <nav><a href="/films/">ფილმები</a><a href="/series/">სერიალები</a><a href="/videos/">ვიდეოები</a><a href="/articles/">სტატიები</a><a href="/about.html">ჩვენ შესახებ</a><a href="/privacy.html">კონფიდენციალურობა</a><a href="/terms.html">სარგებლობის წესები</a></nav>
          </div>
          <div className="footer-disclaimer">
            <span className="footer-disclaimer-mark" aria-hidden="true">i</span>
            <div>
              <strong>როგორ მუშაობს DocStream</strong>
              <p>ვიდეოები ჩაშენებულია გარე პლატფორმებიდან. საიტი ინახავს მხოლოდ აღწერებს, პოსტერებსა და ბმულებს.</p>
            </div>
          </div>
          <p className="footer-note">მრავალხმიანი გახმოვანება, ინდივიდუალური ხმები და კინემატოგრაფიული მიქსი.</p>
        </div>
      </footer>
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} onOpen={visit} />
    </div>
  );
}
