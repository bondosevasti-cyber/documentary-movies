import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {useEffect, useId, useRef, useState} from 'react';

export interface WheelCarouselItem {
  key: string;
  label: string;
  image: string;
  imageAlt?: string;
  number: number;
  description?: string;
  duration?: string;
  available: boolean;
  current?: boolean;
  progress?: number;
  href?: string;
}
export interface WheelCarouselProps {
  items: WheelCarouselItem[];
  photoAspect?: '9/16' | '16/9';
  initialIndex?: number;
  autoFocus?: boolean;
  onReady?: (control: HTMLDivElement) => void;
  onActivate?: (index: number) => void;
}
const wrap = (n: number, length: number) => ((n % length) + length) % length;

/** Adapted from the supplied wheel: DocStream data/palette, existing motion runtime,
 * explicit playback activation, accessible keyboard controls and season-level aspect. */
export function WheelCarousel({items, photoAspect = '16/9', initialIndex = 0, autoFocus = false, onReady, onActivate}: WheelCarouselProps) {
  const [portraitImages, setPortraitImages] = useState<Record<string, boolean>>({});
  const reduced = useReducedMotion();
  const id = useId();
  const initial = items.length ? wrap(initialIndex, items.length) : 0;
  const [rotation, setRotation] = useState(initial);
  const [selected, setSelected] = useState(initial);
  const position = useRef(initial);
  const frame = useRef<number | null>(null);
  const velocity = useRef(0);
  const drag = useRef<{y: number; start: number; moved: boolean; index?: number} | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const wheel = useRef<HTMLDivElement>(null);
  const count = items.length;
  const active = items[selected];
  const commit = (value: number) => {
    if (!count) return;
    position.current = wrap(value, count);
    setRotation(position.current);
    setSelected(wrap(Math.round(position.current), count));
  };
  const stop = () => {if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; velocity.current = 0;};
  const animate = () => {
    if (frame.current !== null || count < 2) return;
    const tick = () => {
      if (reduced) {commit(Math.round(position.current)); stop(); return;}
      if (Math.abs(velocity.current) > .002) {commit(position.current + velocity.current); velocity.current *= .87;}
      else {
        const delta = Math.round(position.current) - position.current;
        if (Math.abs(delta) < .005) {commit(Math.round(position.current)); stop(); return;}
        commit(position.current + delta * .24);
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };
  const move = (amount: number) => {stop(); commit(Math.round(position.current) + amount);};
  // A wheel gesture selects an episode only; it never starts/reloads playback.
  useEffect(() => {
    const node = wheel.current;
    if (!node || count < 2) return;
    const scroll = (event: WheelEvent) => {
      if (document.documentElement.classList.contains('tv-mode')) return;
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      const delta = Math.max(-1, Math.min(1, event.deltaY * (event.deltaMode === 1 ? .12 : .008)));
      commit(position.current + delta); velocity.current = delta * .15; animate();
    };
    node.addEventListener('wheel', scroll, {passive: false});
    return () => {node.removeEventListener('wheel', scroll); stop();};
  }, [count, reduced]);
  useEffect(() => {
    if (!wheel.current) return;
    if (autoFocus) wheel.current.focus({preventScroll: true});
    onReady?.(wheel.current);
  }, [autoFocus, onReady]);
  if (!active) return <p className="ds-wheel-empty">ეპიზოდები მალე დაემატება.</p>;
  return <div className="ds-wheel" ref={root} data-aspect={photoAspect} data-portrait={Boolean(active.image && portraitImages[active.image])}>
    <div className="ds-wheel-stage">
      <div className="ds-wheel-art-space">
        <div className="ds-wheel-photo" style={{aspectRatio: photoAspect === '9/16' ? '9 / 16' : '16 / 9'}}>
          <AnimatePresence initial={false}>
            {active.image ? <motion.img key={active.image} src={active.image} alt={active.imageAlt || active.label} width={photoAspect === '9/16' ? 900 : 1600} height={photoAspect === '9/16' ? 1600 : 900}
              initial={{opacity: reduced ? 1 : 0}} animate={{opacity: 1}} exit={{opacity: 0}} transition={{duration: reduced ? 0 : .25}} draggable={false}
              onLoad={event => { const image=event.currentTarget; const portrait=image.naturalHeight>image.naturalWidth; setPortraitImages(previous=>previous[active.image]===portrait?previous:{...previous,[active.image]:portrait}); }}
              onError={event => {event.currentTarget.style.visibility = 'hidden';}} /> : <span className="ds-wheel-placeholder">DOCSTREAM</span>}
          </AnimatePresence>
        </div>
      </div>
      <div ref={wheel} className="ds-wheel-list" role="listbox" aria-label="ეპიზოდის არჩევა" aria-describedby={id + '-help'} aria-activedescendant={id + '-item-' + selected} tabIndex={0} data-episode-wheel-control
        onKeyDown={event => {
          const tv = document.documentElement.classList.contains('tv-mode');
          const key = ({Select:'Enter',Accept:'Enter',OK:'Enter',Spacebar:' ',Up:'ArrowUp',Down:'ArrowDown',Left:'ArrowLeft',Right:'ArrowRight'} as Record<string,string>)[event.key] || (!event.key || event.key==='Unidentified'?({32:' ',13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'} as Record<number,string>)[event.keyCode || event.which]:event.key);
          if (tv && ['ArrowLeft', 'ArrowRight'].includes(key)) {
            event.preventDefault(); const target=root.current?.querySelector<HTMLElement>(key === 'ArrowLeft' ? '.ds-wheel-previous:not(:disabled)' : '.ds-wheel-activate:not(:disabled)');
            (target || root.current?.closest('section,main,dialog')?.querySelector<HTMLElement>('.ds-season-selector [aria-pressed=true],.ds-season-selector [aria-current=page]'))?.focus(); return;
          }
          if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End', 'Enter', ' '].includes(key)) {
            event.preventDefault();
            if (key === 'Home' || key === 'End') {stop(); commit(key === 'Home' ? 0 : count - 1);}
            else if (key === 'Enter' || key === ' ') {if (active.available) onActivate?.(selected);}
            else move(['ArrowDown', 'ArrowRight'].includes(key) ? 1 : -1);
          }
        }}
        onPointerDown={event => {if (document.documentElement.classList.contains('tv-mode')) return; if (!event.isPrimary || event.button !== 0 || count < 2) return; stop(); const option=(event.target as Element).closest<HTMLElement>('[data-wheel-index]'); drag.current = {y: event.clientY, start: position.current, moved: false,index:option?Number(option.dataset.wheelIndex):undefined}; event.currentTarget.setPointerCapture(event.pointerId);}}
        onPointerMove={event => {if (!drag.current) return; const distance = event.clientY - drag.current.y; if (Math.abs(distance) > 5) drag.current.moved = true; commit(drag.current.start - distance * .018);}}
        onPointerUp={event => {if (!drag.current) return; const gesture=drag.current;drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); if(!gesture.moved&&gesture.index!==undefined){stop();commit(gesture.index);}else animate();}}
        onPointerCancel={() => {drag.current = null; stop(); commit(Math.round(position.current));}}>
        <span className="ds-wheel-marker" aria-hidden="true" />
        {items.map((item, index) => {
          let offset = index - rotation;
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
          const angle = offset * 14;
          const rad = angle * Math.PI / 180;
          const visible = Math.abs(offset) <= 3.5;
          return <div key={item.key} id={id + '-item-' + index} role="option" aria-selected={index === selected} aria-disabled={!item.available} data-wheel-index={index}
            className={'ds-wheel-option' + (index === selected ? ' is-selected' : '')}
            style={{opacity: visible ? Math.max(.12, Math.cos(Math.min(Math.abs(offset) / 4, 1) * Math.PI / 2)) : 0,
              visibility: visible ? 'visible' : 'hidden', transform: `translate(${-270 * (1 - Math.cos(rad))}px, ${270 * Math.sin(rad)}px) translateY(-50%) rotate(${angle}deg) scale(${1 - Math.min(Math.abs(offset) * .04, .3)})`}}
            onClick={() => {if (document.documentElement.classList.contains('tv-mode')) return; if (drag.current?.moved) return; stop(); commit(index); wheel.current?.focus({preventScroll: true});}}>
            <small>{String(item.number).padStart(2, '0')}</small><span>{item.label}</span>
          </div>;
        })}
      </div>
    </div>
    <div className="ds-wheel-footer">
      <div className="ds-wheel-details" aria-live="polite" aria-atomic="true">
        <span className="ds-wheel-status">{[active.duration, active.current ? 'მიმდინარე ეპიზოდი' : active.available ? 'ხელმისაწვდომია' : 'მალე დაემატება'].filter(Boolean).join(' · ')}</span>
        <strong>{active.label}</strong>{active.description && <p>{active.description}</p>}
        {typeof active.progress === 'number' && active.progress > 0 && <progress value={Math.min(1, active.progress)} max={1} aria-label="ყურების პროგრესი" />}
      </div>
      <div className="ds-wheel-actions">
        <button type="button" className="ds-wheel-previous" onClick={() => move(-1)} disabled={count < 2} aria-label="წინა ეპიზოდის არჩევა">↑</button>
        <span className="ds-wheel-count">{selected + 1} / {count}</span>
        <button type="button" onClick={() => move(1)} disabled={count < 2} aria-label="შემდეგი ეპიზოდის არჩევა">↓</button>
        <button type="button" className="ds-wheel-activate" disabled={!active.available} onClick={() => onActivate?.(selected)}>▶ {active.available ? 'ყურება' : 'მალე'}</button>
      </div>
    </div>
    <p className="ds-wheel-help" id={id + '-help'}>აირჩიე გადახვევით, შეხებით ან ↑ ↓ ღილაკებით · Enter — ყურება</p>
  </div>;
}
