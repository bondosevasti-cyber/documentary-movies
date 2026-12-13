import { useState, type MouseEvent } from 'react';
import { Bookmark, Star } from 'lucide-react';
import { imageAlt, sectionLabels, type CatalogItem } from '../data/catalog';

const kind: Record<CatalogItem['section'], string> = { Movies: 'ფილმი', Videos: 'ვიდეო', Articles: 'სტატია' };

export function MediaCard({ item, saved, onOpen, onToggleSave }: {
  item: CatalogItem;
  saved: boolean;
  onOpen: (item: CatalogItem) => void;
  onToggleSave: (item: CatalogItem) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const visit = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onOpen(item);
  };
  const src = item.backdropUrl || item.thumbnailUrl || item.posterUrl;
  return (
    <article className="media-card">
      <div className="media-card-art">
        <a href={item.href} onClick={visit} aria-label={`${item.title} — ${item.section === 'Articles' ? 'წაკითხვა' : item.section === 'Videos' ? 'ვიდეოს ყურება' : 'დეტალები'}`}>
          {src && <img src={src} alt={imageAlt(item)} loading="lazy" decoding="async" className={loaded ? 'is-loaded' : ''} onLoad={() => setLoaded(true)} />}
          <span className="media-card-hover">
            <strong>{item.title.split('|')[0].trim()}</strong>
            <span>{item.year > 0 ? item.year : sectionLabels[item.section]}{item.rating > 0 ? ` · ★ ${item.rating}` : ''}</span>
          </span>
        </a>
        <button type="button" className="card-save" aria-label={`შენახვა: ${item.title}`} aria-pressed={saved} onClick={() => onToggleSave(item)}>
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
        </button>
        {item.rating > 0 && (
          <span className="card-score" aria-label={`შეფასება ${item.rating.toFixed(1)} 10-დან`}>
            <Star size={10} fill="currentColor" aria-hidden="true" /> {item.rating.toFixed(1)}
          </span>
        )}
      </div>
      <a href={item.href} className="card-title" onClick={visit}>{item.title.split('|')[0].trim()}</a>
      <div className="card-meta">
        <span className="kind">{item.isSeries ? 'სერიალი' : kind[item.section]}</span>
        {item.year > 0 && <span>{item.year}</span>}
      </div>
    </article>
  );
}
