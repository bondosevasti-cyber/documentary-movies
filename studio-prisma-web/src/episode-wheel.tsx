import {createRoot, type Root} from 'react-dom/client';
import {WheelCarousel, type WheelCarouselItem} from './components/ui/wheel-carousel';
interface Episode {season: number; episode: number; title: string; description?: string; duration?: string; video_url?: string; thumbnail_url?: string; fallback?: string; artwork_aspect?: string; href?: string;}
interface Model {autoFocus?: boolean; items: Episode[]; current?: Episode; fallback?: string; progress?: number; onSelect?: (episode: Episode) => void;}
class EpisodeWheel extends HTMLElement {
  episodeModel?: Model;
  private reactRoot?: Root;
  connectedCallback() {
    if (this.reactRoot) return;
    let model = this.episodeModel;
    if (!model) {
      const data = this.querySelector('script[data-wheel-model]');
      if (data) {try {model = JSON.parse(data.textContent || '');} catch {return;}}
    }
    if (!model?.items.length) return;
    const helpers = (window as any).DocStreamEpisodes;
    const identity = (ep?: Episode) => ep ? `${ep.season}:${ep.episode}` : '';
    const items: WheelCarouselItem[] = model.items.map(ep => ({key: identity(ep), label: ep.title, number: ep.episode,
      description: ep.description, duration: ep.duration, available: Boolean(ep.video_url), current: identity(ep) === identity(model.current),
      progress: identity(ep) === identity(model.current) ? model.progress : undefined,
      image: helpers.imageURL(ep.thumbnail_url || ep.fallback || model.fallback), href: ep.href}));
    const activate = (index: number) => {
      const ep = model!.items[index]; if (!ep.video_url) return;
      if (model!.onSelect) model!.onSelect(ep);
      else if (ep.href) location.assign(ep.href + '?play=1');
    };
    this.replaceChildren();
    this.reactRoot = createRoot(this);
    this.reactRoot.render(<WheelCarousel onReady={control => {if (this.hasAttribute('data-wheel-focus-requested')) {this.removeAttribute('data-wheel-focus-requested');control.focus({preventScroll:true});}}} autoFocus={model.autoFocus} items={items} photoAspect={model.items[0].artwork_aspect === '9:16' ? '9/16' : '16/9'} initialIndex={Math.max(0, items.findIndex(item => item.current))} onActivate={activate} />);
  }
  disconnectedCallback() {const root = this.reactRoot; this.reactRoot = undefined; queueMicrotask(() => root?.unmount());}
}
if (!customElements.get('docstream-episode-wheel')) customElements.define('docstream-episode-wheel', EpisodeWheel);
