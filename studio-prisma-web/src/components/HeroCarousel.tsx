import { BRAND } from '../../brand';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bookmark, Calendar, ChevronLeft, ChevronRight, Film, Info, Play, Star, Tv, Video } from 'lucide-react';
import type { CatalogItem } from '../data/catalog';
import { markHeroImageNode, markHeroMediaReady, useHeroMediaReady } from '../lib/hero-priority';

import { MOBILE_HERO_MEDIA } from '../lib/featured';

const slideTime = 9500;
type ImageSize = { width: number; height: number } | null;
// Intrinsic dimensions keep a newly keyed slide from collapsing for one frame,
// even when the title image is already in the HTTP cache.
const titleSizeCache = new Map<string, ImageSize>();

export function HeroCarousel({ items, mobileBackdrops, savedIds, actionLabel, onPlay, onMore, onToggleSave }: {
  items: CatalogItem[];
  mobileBackdrops?: Record<string, string>;
  savedIds: Set<string>;
  actionLabel: string;
  onPlay: (item: CatalogItem) => void;
  onMore: (item: CatalogItem) => void;
  onToggleSave: (item: CatalogItem) => void;
}) {
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(typeof document !== 'undefined' && document.hidden);
  const [reduced, setReduced] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const startTouch = useRef<{ x: number; y: number } | null>(null);
  const [titleSizes, setTitleSizes] = useState(() => new Map(titleSizeCache));
  // Only the active backdrop may compete with the LCP image.
  const mediaReady = useHeroMediaReady();
  // Only the visible title and the one after it need their intrinsic size.
  // Loading a size for every slide wasted bandwidth on images nobody sees yet.
  useEffect(() => {
    if (!mediaReady) return;
    let disposed = false;
    const images: HTMLImageElement[] = [];
    const wanted = new Set([items[index], items[(index + 1) % items.length]]
      .filter(item => item && !item.hideHeroTitle)
      .map(item => item.titleImageUrl)
      .filter(Boolean));
    for (const src of wanted) {
      if (titleSizeCache.has(src)) continue;
      const image = new Image();
      const finish = (size: ImageSize) => {
        titleSizeCache.set(src, size);
        if (!disposed) setTitleSizes(new Map(titleSizeCache));
      };
      image.onload = () => finish({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => finish(null);
      image.src = src;
      images.push(image);
    }
    return () => { disposed = true; for (const image of images) image.onload = image.onerror = null; };
  }, [items, index, mediaReady]);
  const retained = useRef(new Set<string>());
  const count = items.length;
  const current = items[index];
  const paused = hovering || focused || hidden || reduced;
  const titleSize = titleSizes.get(current?.titleImageUrl || '');

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const onPreference = () => setReduced(preference.matches);
    const onVisibility = () => setHidden(document.hidden);
    preference.addEventListener('change', onPreference);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      preference.removeEventListener('change', onPreference);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // If the active backdrop fails (or the network stalls), never leave the rest
  // of the catalog without images forever.
  useEffect(() => {
    const timer = window.setTimeout(markHeroMediaReady, 6000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!current) return null;
  retained.current.add(current.id);
  if (mediaReady && items[(index + 1) % count]) retained.current.add(items[(index + 1) % count].id);
  const go = (next: number) => setIndex((next + count) % count);
  const upcoming = Array.from({ length: Math.min(3, count - 1) }, (_, offset) => {
    const position = (index + offset + 1) % count;
    return { item: items[position], position };
  });

  const backdrop = (item: CatalogItem, position: number, ambient: boolean) => {
    const active = position === index;
    const mobile = mobileBackdrops?.[item.backdropUrl];
    return <picture key={item.id}>
      {mobile && <source media={MOBILE_HERO_MEDIA} srcSet={mobile} />}
      <img className={ambient && active ? 'is-active' : undefined} src={item.backdropUrl} alt=""
        fetchPriority={active ? 'high' : 'low'} decoding="async"
        ref={!ambient && active ? markHeroImageNode : undefined}
        onLoad={!ambient && active ? markHeroMediaReady : undefined} />
    </picture>;
  };

  return (
    <>
      <div className="os-ambient" aria-hidden="true">
        {items.map((item, position) => item.backdropUrl && retained.current.has(item.id) && (
          backdrop(item, position, true)
        ))}
      </div>
      <section className="os-hero" aria-roledescription="კარუსელი" aria-label="რჩეული"
        onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
        onTouchStart={event => {
          const touch = event.touches[0];
          startTouch.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={event => {
          const start = startTouch.current;
          const touch = event.changedTouches[0];
          startTouch.current = null;
          if (!start || !touch) return;
          const deltaX = touch.clientX - start.x;
          if (Math.abs(deltaX) > 42 && Math.abs(deltaX) > Math.abs(touch.clientY - start.y) * 1.5) go(index + (deltaX < 0 ? 1 : -1));
        }}
        onFocus={event => setFocused(event.target.matches(':focus-visible'))} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}>
        <div className="os-hero-media" aria-hidden="true">
          {items.map((item, position) => (
            <div key={item.id} className={`os-hero-slide ${position === index ? 'is-active' : ''}`}>
              {/* The next slide is fetched during the 9.5s it stays off screen, so
                  the crossfade still works without 16 parallel image requests. */}
              {item.backdropUrl && retained.current.has(item.id) && (
                backdrop(item, position, false)
              )}
            </div>
          ))}
          <div className="os-hero-shade" />
        </div>
        <span className="hero-watermark" aria-hidden="true">{BRAND.name.toUpperCase()}</span>
        <div className="os-hero-inner">
          <div className="os-hero-copy">
            <div key={current.id} className="hero-reveal">
              <div className="hero-kicker">
                <span className="hero-brand"><img src={BRAND.logo} width={16} height={16} alt="" aria-hidden="true" /> {BRAND.name}</span>
                <span className="hero-type">
                  {current.isSeries ? <Tv size={12} aria-hidden="true" /> : current.section === 'Videos' ? <Video size={12} aria-hidden="true" /> : <Film size={12} aria-hidden="true" />}
                  {current.isSeries ? 'სერიალი' : current.section === 'Movies' ? 'ფილმი' : current.section === 'Videos' ? 'ვიდეო' : 'სტატია'}
                </span>
                <span className="hero-kicker-facts">{current.topPosition ? `#${current.topPosition} ტრენდული` : 'რჩეული'}</span>
              </div>
              {current.titleImageUrl && !current.hideHeroTitle
                ? <h1 className="hero-logo-slot">{mediaReady && titleSize && <img className="hero-title-image" width={titleSize?.width} height={titleSize?.height} src={current.titleImageUrl} alt="" fetchPriority="high" decoding="async" />}<span className={mediaReady && titleSize ? 'sr-only' : 'hero-title-text'}>{current.title.split('|')[0].trim()}</span></h1>
                : <h1 className={current.hideHeroTitle ? 'sr-only' : ''}>{current.title.split('|')[0].trim()}</h1>}
              <div className="hero-metadata">
                {current.rating > 0 && <span className="hero-score" aria-label={`შეფასება ${current.rating.toFixed(1)} 10-დან`}>
                  <Star size={13} fill="currentColor" aria-hidden="true" /> {current.rating.toFixed(1)}/10
                </span>}
                {current.year > 0 && <span className="pill hero-year"><Calendar size={12} aria-hidden="true" /> {current.year}</span>}
                {current.categories.slice(0, 2).map(category => <span key={category} className="pill">{category}</span>)}
              </div>
              {current.description && <p className="hero-description">{current.description}</p>}
            </div>
            <div className="hero-actions">
              {(!current.comingSoon || current.playable) && <button type="button" className="os-play" onClick={() => onPlay(current)}><Play size={15} fill="currentColor" />{actionLabel}</button>}
              {current.section !== 'Videos' && <button type="button" className="os-info" onClick={() => onMore(current)}><Info size={15} />მეტი ინფორმაცია</button>}
              <button type="button" className="os-icon" aria-label={`შენახვა: ${current.title}`} aria-pressed={savedIds.has(current.id)} onClick={() => onToggleSave(current)}>
                <Bookmark size={15} fill={savedIds.has(current.id) ? 'currentColor' : 'none'} />
              </button>
            </div>
            {count > 1 && (
              <div className={`hero-progress ${paused ? 'is-paused' : ''}`}>
                <div className="hero-steps" style={{ '--slide-time': `${slideTime}ms` } as CSSProperties}>
                  {items.map((item, position) => (
                    <button type="button" key={item.id} className={position < index ? 'is-past' : ''} aria-label={`${position + 1} / ${count}: ${item.title}`}
                      aria-current={position === index ? 'true' : undefined} onClick={() => go(position)}>
                      {position === index && <span onAnimationEnd={() => go(index + 1)} />}
                    </button>
                  ))}
                </div>
                <button type="button" className="hero-nav-arrow hero-arrow" aria-label="წინა სათაური" onClick={() => go(index - 1)}><ChevronLeft size={17} /></button>
                <button type="button" className="hero-nav-arrow hero-arrow" aria-label="შემდეგი სათაური" onClick={() => go(index + 1)}><ChevronRight size={17} /></button>
              </div>
            )}
          </div>
          {upcoming.length > 0 && (
            <div className="hero-upcoming" role="group" aria-label="შემდეგი სათაურები">
              <p className="eyebrow">შემდეგი სათაურები</p>
              <div className="hero-upcoming-track">
                {upcoming.map(({ item, position }) => {
                  const artwork = item.thumbnailUrl || item.backdropUrl;
                  const title = item.title.split('|')[0].trim();
                  return (
                    <button type="button" key={item.id} onClick={() => go(position)} aria-label={`გამოჩენა: ${title}`}>
                      <span className="hero-upcoming-art">
                        {mediaReady && artwork && <picture>
                          <source media="(min-width: 981px)" srcSet={artwork} />
                          <img src={BRAND.logo} alt="" loading="lazy" decoding="async" fetchPriority="low" />
                        </picture>}
                      </span>
                      <span className="hero-upcoming-title">{title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
