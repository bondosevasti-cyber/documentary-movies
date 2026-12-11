import type { CatalogItem } from '../data/catalog';

export const MOBILE_HERO_MEDIA = '(max-width: 730px)';

export function featuredItems(items: CatalogItem[]) {
  const ranked = items.filter(item => item.topPosition != null && item.topPosition >= 1 && item.topPosition <= 10)
    .sort((a, b) => a.topPosition! - b.topPosition!);
  const unranked = items.filter(item => !item.comingSoon && item.topPosition == null);
  return [...ranked, ...unranked].slice(0, 10);
}
