import { useState, type MouseEvent } from 'react';
import { Star } from 'lucide-react';
import { imageAlt, sectionLabels, type CatalogItem } from '../data/catalog';
import { MediaRail } from './MediaRail';

const kind: Record<CatalogItem['section'], string> = { Movies: 'ფილმი', Videos: 'ვიდეო', Articles: 'სტატია' };

export function TopRankRail({ title, items, eyebrow = 'დღეს ტრენდული', onOpen, onSeeAll }: {
  title: string;
  eyebrow?: string;
  items: CatalogItem[];
  onOpen: (item: CatalogItem) => void;
  onSeeAll?: () => void;
}) {
  if (!items.length) return null;
  return (
    <MediaRail title={title} eyebrow={eyebrow} onSeeAll={onSeeAll} ranked>
      {items.map((item, index) => <RankCard key={item.id} item={item} rank={item.topPosition ?? index + 1} onOpen={onOpen} />)}
    </MediaRail>
  );
}

function RankCard({ item, rank, onOpen }: { item: CatalogItem; rank: number; onOpen: (item: CatalogItem) => void }) {
  const [loaded, setLoaded] = useState(false);
  const visit = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onOpen(item);
  };
  const src = item.backdropUrl || item.thumbnailUrl;
  return (
    <article className="rank-card">
      <div className="rank-visual">
        <span className="rank-num" aria-hidden="true">{rank}</span>
        <a href={item.href} className="rank-art" onClick={visit} aria-label={`${rank}. ${item.title}`}>
          <span className="sr-only">{`${rank}. ${item.title.split('|')[0].trim()}`}</span>
          {src && <img src={src} alt={imageAlt(item)} loading="lazy" decoding="async" className={loaded ? 'is-loaded' : ''} onLoad={() => setLoaded(true)} />}
        </a>
      </div>
      <div className="rank-meta">
        <a href={item.href} onClick={visit}>{item.title.split('|')[0].trim()}</a>
        <span className="kind">{item.isSeries ? 'სერიალი' : kind[item.section]}</span>
        {item.year > 0 && <span>{item.year}</span>}
        {item.rating > 0 && <span className="rating"><Star size={11} fill="currentColor" /> {item.rating}</span>}
        <span className="sr-only">{sectionLabels[item.section]}</span>
      </div>
    </article>
  );
}
