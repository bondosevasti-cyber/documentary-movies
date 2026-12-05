/*!
 * DocStream TV mode — isolated, progressive enhancement for Smart TV browsers.
 *
 * Nothing here runs unless TV mode is active: detection happens first, the
 * television stylesheet is injected only then, and the key handler is bound
 * only for the lifetime of the mode. Desktop and mobile keep their existing
 * interface and their normal keyboard behaviour.
 *
 * Written in ES5 on purpose: Samsung Tizen, LG webOS and older Android TV
 * engines ship browsers that predate ES2017 syntax.
 */
(function () {
  'use strict';
  if (window.__docstreamTv) return;
  window.__docstreamTv = true;

  var html = document.documentElement;
  var STORAGE_KEY = 'docstream-tv-mode';
  var FOCUS_KEY = 'docstream-tv-focus';
  var SESSION_KEY = 'docstream-tv-session';
  var FOCUS_SELECTOR = 'a[href],button,input:not([type="hidden"]),select,textarea,iframe,[tabindex]:not([tabindex="-1"])';
  var active = false;
  var cssLoaded = false;
  var badge = null;
  var toastTimer = 0;
  var lastEnter = { el: null, at: 0 };
  var returning = false;
  var lastOutside = null;

  /* ------------------------------------------------------------ utilities -- */

  function read(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }

  function store(key, value) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch (error) { /* private mode */ }
  }

  function media(query) {
    try { return !!(window.matchMedia && window.matchMedia(query).matches); } catch (error) { return false; }
  }

  function closest(el, selector) {
    while (el && el.nodeType === 1) {
      if (matches(el, selector)) return el;
      el = el.parentNode;
    }
    return null;
  }

  function matches(el, selector) {
    var fn = el.matches || el.msMatchesSelector || el.webkitMatchesSelector;
    try { return fn ? fn.call(el, selector) : false; } catch (error) { return false; }
  }

  /* ------------------------------------------------------------ detection -- */

  /* Televisions, not screen sizes: a 4K desktop must stay desktop. */
  var TV_UA = /(SmartTV|Smart-TV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|AFTB|AFTS|AFTT|AFTM|Android TV|GoogleTV|Google TV|CrKey|Fire TV|FireTV|Roku|AppleTV|Apple TV|Viera|Opera TV|SMART-TV|DLNADOC)/i;

  function platformHint() {
    return !!(window.tizen || window.webOS || window.webOSSystem || window.oipfObjectFactory ||
      window.cehtml || (window.Android && typeof window.Android === 'object'));
  }

  function detectTv() {
    if (TV_UA.test(navigator.userAgent || '')) return 'user-agent';
    if (platformHint()) return 'platform';
    // No hover and no pointer, and no touch support: a remote-control browser.
    if (media('(hover: none)') && media('(pointer: none)') && !('ontouchstart' in window)) return 'pointer-less';
    return '';
  }

  function requestedMode() {
    var search = window.location.search || '';
    if (/(?:^\?|&)tv=1(?:&|$)/.test(search)) return true;
    if (/(?:^\?|&)tv=0(?:&|$)/.test(search)) return false;
    if (read(SESSION_KEY) === '1') return true; // stays on while browsing
    var saved = read(STORAGE_KEY);
    if (saved === 'on') return true;
    if (saved === 'off') return false;
    return !!detectTv();
  }

  /* -------------------------------------------------------------- visibility */

  function visible(el) {
    if (!el || el.disabled) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    var box = el.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) return false;
    var style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    if (parseFloat(style.opacity) === 0) return false;
    return true;
  }

  function hiddenAncestor(el, root) {
    var node = el.parentNode;
    while (node && node !== root && node.nodeType === 1) {
      var style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return true;
      node = node.parentNode;
    }
    return false;
  }

  var OVERLAY_SELECTOR = 'dialog[open],[role="dialog"][aria-modal="true"],[data-tv-modal],#video-player-modal-backdrop,#watch-shell:not([hidden]),.search-overlay:not([aria-hidden="true"])';

  function overlay() {
    var list = document.querySelectorAll(OVERLAY_SELECTOR);
    for (var i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].getBoundingClientRect().height > 0 && visible_or_container(list[i])) return list[i];
    }
    return null;
  }

  function visible_or_container(el) {
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (el.hasAttribute('hidden')) return false;
    return true;
  }

  function focusables(explicitRoot) {
    var root = explicitRoot || overlay() || document.body;
    var nodes = root.querySelectorAll(FOCUS_SELECTOR);
    var out = [];
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (el.hasAttribute('data-tv-managed-player') || (el.tagName==='IFRAME' && closest(el,'#watch-shell') && !closest(el,'[data-native]'))) continue;
      if (el.getAttribute('tabindex') === '-1' && el.tagName !== 'IFRAME') continue;
      if (!visible(el) || hiddenAncestor(el, root)) continue;
      out.push(el);
    }
    return out;
  }

  function box(el) {
    var r = el.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }

  /* ------------------------------------------------------------- scrolling -- */

  function scrollTo(el) {
    var r = el.getBoundingClientRect();
    var margin = Math.min(96, Math.round(window.innerHeight * 0.12));
    if (r.top < margin || r.bottom > window.innerHeight - margin) {
      var y = (window.pageYOffset || 0) + r.top - (window.innerHeight - r.height) / 2;
      if (y < 0) y = 0;
      window.scrollTo(0, y);
    }
    var parent = el.parentNode;
    for (var depth = 0; parent && depth < 6; depth += 1, parent = parent.parentNode) {
      if (parent.nodeType !== 1) break;
      var style = window.getComputedStyle(parent);
      var scrollable = (style.overflowX === 'auto' || style.overflowX === 'scroll') && parent.scrollWidth > parent.clientWidth + 4;
      if (!scrollable) continue;
      var pr = parent.getBoundingClientRect();
      var fresh = el.getBoundingClientRect();
      var pad = 28;
      if (fresh.left < pr.left + pad) parent.scrollLeft += fresh.left - pr.left - pad;
      else if (fresh.right > pr.right - pad) parent.scrollLeft += fresh.right - pr.right + pad;
      break;
    }
  }

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (error) { el.focus(); }
    // Set the ring explicitly: engines that defer :focus (or that lose page
    // focus) would otherwise leave the user without a visible selection.
    clearFocusMark();
    if (el.nodeType === 1) el.setAttribute('data-tv-focus', '');
    scrollTo(el);
  }

  /* --------------------------------------------------------------- spatial -- */

  function move(direction) {
    var items = focusables();
    if (!items.length) return;
    var current = document.activeElement;
    if (!current || current === document.body || items.indexOf(current) === -1) {
      focusEl(items[0]);
      return;
    }
    var from = box(current);
    var best = null;
    var bestScore = Infinity;
    for (var i = 0; i < items.length; i += 1) {
      var candidate = items[i];
      if (candidate === current) continue;
      var to = box(candidate);
      var along, cross;
      if (direction === 'left') { along = from.cx - to.cx; cross = Math.abs(to.cy - from.cy); }
      else if (direction === 'right') { along = to.cx - from.cx; cross = Math.abs(to.cy - from.cy); }
      else if (direction === 'up') { along = from.cy - to.cy; cross = Math.abs(to.cx - from.cx); }
      else { along = to.cy - from.cy; cross = Math.abs(to.cx - from.cx); }
      if (along <= 2) continue;
      var score = along + cross * 2.1;
      if (score < bestScore) { bestScore = score; best = candidate; }
    }
    if (best) focusEl(best);
  }

  /* ------------------------------------------------------------ activation -- */

  function activate() {
    var el = document.activeElement;
    if (!el || el === document.body) { move('down'); return; }
    if (el.tagName === 'IFRAME') {
      toast('ფლეერი აქტიურია — მართეთ შორიდან OK / ისრებით');
      return;
    }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      el.focus();
      return;
    }
    var now = Date.now();
    if (lastEnter.el === el && now - lastEnter.at < 420) return; // no accidental double activation
    lastEnter.el = el;
    lastEnter.at = now;
    try { el.click(); } catch (error) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ back -- */

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
  }

  function exitFullscreen() {
    var fn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
    if (fn) { try { fn.call(document); } catch (error) { /* ignore */ } }
  }

  function closeTopLayer() {
    var layer = overlay();
    if (!layer) return false;
    var close = layer.querySelector('[data-watch="close-episodes"],[data-watch="close-source"],[data-tv-close],#close-player-btn,.search-field button,[aria-label*="დახურვა"],.close-modal,.search-close');
    if (close && visible(close)) { close.click(); return true; }
    var back = layer.querySelector('[data-watch="back"]');
    if (back) { back.click(); return true; }
    return false;
  }

  function goBack() {
    if (fullscreenElement()) { exitFullscreen(); return; }
    if (closeTopLayer()) {
      window.setTimeout(function () { if (lastOutside && document.contains(lastOutside)) focusEl(lastOutside); }, 120);
      return;
    }
    if (active) {
      var explicit = document.querySelector('[data-tv-back]');
      if (explicit) { explicit.click(); return; }
    }
    if (window.history.length > 1) { window.history.back(); return; }
    leave();
  }

  /* ------------------------------------------------------------ media keys -- */

  /* The bundled player exposes real controls with data-watch="play|rewind|
     forward|previous|next|back|fullscreen". For Rumble embeds it drives them
     over the existing embed panel bridge, once its real ready event arrives (?api=1&player_id=...), so these
     are genuine commands, never decorative buttons. */
  function watchControl(name) {
    var shell = document.querySelector('#watch-shell');
    if (!shell || shell.hidden) return null;
    var all = shell.querySelectorAll('[data-watch="' + name + '"]');
    for (var i = 0; i < all.length; i += 1) {
      if (!all[i].hidden && all[i].getBoundingClientRect().height > 0) return all[i];
    }
    return null;
  }

  function pagePlay() {
    var el = document.querySelector('#watch-button,.movie-actions .os-play,.os-play,#play-btn');
    return el && visible(el) ? el : null;
  }

  /* The player exposes its state on the stage as data-playing, so Play and
     Pause can be explicit rather than both being a blind toggle. */
  function isPlaying() {
    var stage = document.querySelector('#watch-shell .watch-stage') || document.querySelector('#watch-shell > *');
    return Boolean(stage && stage.hasAttribute('data-playing'));
  }

  function transport(kind) {
    var names = { toggle: 'play', play: 'play', pause: 'play', stop: 'back', seekback: 'rewind', seekfwd: 'forward', prev: 'previous', next: 'next' };
    var playing = isPlaying();
    if (kind === 'play' && playing) { toast('უკვე უკრავს'); return; }
    if (kind === 'pause' && !playing) { toast('ამჟამად პაუზაზეა'); return; }
    var control = watchControl(names[kind]);
    if (control) { control.click(); return; }
    /* Until the Rumble panel reports playback, the player keeps its transport
       buttons unrendered. Its surface element is still wired to the player's
       own togglePlayback(), which sends the real play/pause command over the
       embed bridge, so that handler is invoked instead of showing a dead
       control. Nothing here fabricates a player command. */
    var shell = document.querySelector('#watch-shell');
    var surface = shell && !shell.hidden ? shell.querySelector('[data-watch="surface"]') : null;
    if (surface && (kind === 'toggle' || kind === 'play' || (kind === 'pause' && playing))) { surface.click(); return; }
    if (kind === 'play' || kind === 'toggle') {
      var play = pagePlay();
      if (play) { play.click(); return; }
    }
    if (surface) {
      toast(kind === 'seekback' || kind === 'seekfwd'
        ? 'გადახვევა ხდება Rumble-ის ფლეერში — დაკვრის დაწყების შემდეგ'
        : 'კონტროლი Rumble-ის ფლეერშია');
      return;
    }
    if (kind === 'seekfwd' || kind === 'seekback' || kind === 'next' || kind === 'prev') {
      var link = document.querySelector(kind === 'seekfwd' || kind === 'next' ? '[data-tv-next]' : '[data-tv-prev]');
      if (link) { link.click(); return; }
    }
    toast('ამ ეკრანზე ფლეერის კონტროლი მიუწვდომელია');
  }

  /* ---------------------------------------------------------------- toast -- */

  function toast(message) {
    var el = document.getElementById('docstream-tv-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'docstream-tv-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'is-visible';
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.className = ''; }, 3200);
  }

  /* --------------------------------------------------------- focus memory -- */

  function keyOf(el) {
    return el.getAttribute('data-tv-id') || el.getAttribute('href') || el.getAttribute('aria-label') ||
      (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function pageKey() {
    return window.location.pathname + window.location.search;
  }

  function memoryAll() {
    try { return JSON.parse(window.sessionStorage.getItem(FOCUS_KEY) || '{}') || {}; } catch (error) { return {}; }
  }

  function remember(el) {
    if (!active || !el || el === document.body) return;
    var all = memoryAll();
    all[pageKey()] = { key: keyOf(el), y: window.pageYOffset || 0 };
    var keys = Object.keys(all);
    while (keys.length > 24) { delete all[keys.shift()]; }
    try { window.sessionStorage.setItem(FOCUS_KEY, JSON.stringify(all)); } catch (error) { /* quota */ }
  }

  function restore() {
    var entry = memoryAll()[pageKey()];
    if (!entry) return false;
    var items = focusables();
    for (var i = 0; i < items.length; i += 1) {
      if (keyOf(items[i]) === entry.key) {
        focusEl(items[i]);
        if (entry.y) window.scrollTo(0, entry.y);
        returning = true;
        return true;
      }
    }
    if (entry.y) window.scrollTo(0, entry.y);
    return false;
  }

  /* Where the selection should land on a fresh page: the page's primary
     action first, so a viewer lands on "Play" rather than the logo. */
  function firstTarget() {
    var order = ['[data-tv-initial]', '#watch-button', '.movie-actions .os-play', '.os-play', '#play-btn', 'main .os-play', 'main button', 'main a[href]'];
    for (var i = 0; i < order.length; i += 1) {
      var el = document.querySelector(order[i]);
      if (el && visible(el)) return el;
    }
    return focusables()[0];
  }

  /* ------------------------------------------------------------- keyboard -- */

  var KEYS = {
    ArrowUp: 'up', Up: 'up', ArrowDown: 'down', Down: 'down',
    ArrowLeft: 'left', Left: 'left', ArrowRight: 'right', Right: 'right',
    Enter: 'ok', Select: 'ok', Accept: 'ok', OK: 'ok', Spacebar: 'ok', ' ': 'ok',
    Escape: 'escape', Esc: 'escape', Back: 'back', BrowserBack: 'back', GoBack: 'back',
    MediaPlayPause: 'toggle', MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop',
    MediaRewind: 'seekback', MediaFastForward: 'seekfwd',
    MediaTrackPrevious: 'prev', MediaTrackNext: 'next'
  };

  /* keyCode fallbacks used by Tizen/WebOS/Fire TV engines. */
  var CODES = {
    37: 'left', 38: 'up', 39: 'right', 40: 'down',
    13: 'ok', 27: 'escape', 461: 'back', 8: 'back', 10009: 'back',
    415: 'play', 19: 'pause', 10252: 'toggle', 179: 'toggle', 178: 'stop', 413: 'stop', 177: 'prev', 176: 'next', 10232: 'prev', 10233: 'next',
    412: 'seekback', 417: 'seekfwd'
  };

  function keyAction(event) {
    var key = event.key || '';
    if (KEYS[key]) return KEYS[key];
    var code = event.keyCode || event.which;
    return CODES[code] || '';
  }

  /* Mirror the active element into an attribute. Some television engines
     apply :focus late or not at all after programmatic focus, so the ring is
     driven by the attribute and the :focus rule stays as a fallback. */
  function markFocus(event) {
    var el = event.target;
    if (el && el.nodeType === 1 && !closest(el, '#watch-shell,[role="dialog"],[data-tv-modal],#video-player-modal-backdrop')) lastOutside = el;
    var old = document.querySelectorAll('[data-tv-focus]');
    for (var i = 0; i < old.length; i += 1) old[i].removeAttribute('data-tv-focus');
    if (el && el.nodeType === 1 && el !== document.body) el.setAttribute('data-tv-focus', '');
  }

  function clearFocusMark() {
    var old = document.querySelectorAll('[data-tv-focus]');
    for (var i = 0; i < old.length; i += 1) old[i].removeAttribute('data-tv-focus');
  }

  function onKeyDown(event) {
    if (!active) return;
    var target = event.target || {};
    var tag = target.tagName || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    var action = keyAction(event);

    if (action && typeof window.__docstreamPlayerRemote === 'function' && window.__docstreamPlayerRemote(action,event)) {event.preventDefault();event.stopPropagation();return;}

    // A season row and its wheel are one remote-navigation unit.
    var seasonButton = closest(target,'.ds-season-selector button');
    var wheelRoot = closest(target,'.ds-wheel');
    var pickerRoot = seasonButton && closest(seasonButton,'section,dialog,main');
    var wheelList = (wheelRoot || pickerRoot) && (wheelRoot || pickerRoot).querySelector('[data-episode-wheel-control]');
    if (seasonButton && (action === 'left' || action === 'right')) {
      var seasonButtons = seasonButton.parentNode.querySelectorAll('button');
      var seasonIndex = Array.prototype.indexOf.call(seasonButtons,seasonButton);
      var nextSeason = seasonButtons[(seasonIndex + (action === 'right' ? 1 : -1) + seasonButtons.length) % seasonButtons.length];
      event.preventDefault(); event.stopPropagation(); focusEl(nextSeason); nextSeason.click(); return;
    }
    if (seasonButton && action === 'down' && pickerRoot && !wheelList) {
      var pendingWheel = pickerRoot.querySelector('docstream-episode-wheel');
      if (pendingWheel) {
        event.preventDefault(); event.stopPropagation(); pendingWheel.setAttribute('data-wheel-focus-requested','');
        focusEl(pendingWheel.querySelector('button,a[href]')); return;
      }
    }
    if (wheelList && ((seasonButton && action === 'down') || (closest(target,'.ds-wheel-actions') && action === 'up'))) {
      event.preventDefault(); event.stopPropagation(); focusEl(wheelList); return;
    }

    if (closest(target,'[data-episode-wheel-control]') && ['up','down','left','right','ok'].indexOf(action)!==-1) return;

    if (typing) {
      if (action === 'escape') { target.blur(); event.preventDefault(); return; }
      /* Down leaves the field for the results, so a remote can reach them
         without a pointer; left/right still move the caret and Enter still
         submits the field. */
      if (action === 'down' && tag === 'INPUT') { event.preventDefault(); move('down'); return; }
      return; // arrows move the caret, Enter submits the field
    }
    if (!action) return;

    // A layer that opened since the last key press owns the selection now.
    var layer = overlay();
    if (layer && !layer.contains(document.activeElement)) {
      var inside = focusables(layer);
      if (inside.length) {
        if (action === 'back' || action === 'escape') { /* handled below */ }
        else { event.preventDefault(); event.stopPropagation(); focusEl(inside[0]); return; }
      }
    }

    event.preventDefault();
    event.stopPropagation();

    if (action === 'up') move('up');
    else if (action === 'down') move('down');
    else if (action === 'left') move('left');
    else if (action === 'right') move('right');
    else if (action === 'ok') activate();
    else if (action === 'back') goBack();
    else if (action === 'escape') { if (overlay()) goBack(); else leave(); }
    else transport(action);
  }

  function onClickCapture(event) {
    var el = closest(event.target, FOCUS_SELECTOR);
    if (el) remember(el);
  }

  /* ------------------------------------------------------------- mode flips -- */

  function injectCss() {
    if (cssLoaded) return;
    cssLoaded = true;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/tv.css?v=16';
    link.id = 'docstream-tv-style';
    document.head.appendChild(link);
  }

  function buildBadge() {
    if (badge) return;
    badge = document.createElement('button');
    badge.type = 'button';
    badge.id = 'docstream-tv-badge';
    badge.setAttribute('aria-label', 'TV რეჟიმიდან გასვლა');
    badge.innerHTML = '<span>TV</span> რეჟიმი — გასვლა';
    badge.addEventListener('click', function () { leave(); });
    document.body.appendChild(badge);
  }

  function enter(source) {
    if (active) return;
    active = true;
    store(SESSION_KEY, '1');
    injectCss();
    buildBadge();
    html.className += (html.className ? ' ' : '') + 'tv-mode';
    html.setAttribute('data-tv', 'on');
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('focusin', markFocus, true);
    window.dispatchEvent(new CustomEvent('docstream:tv-mode-on'));
    toast('TV რეჟიმი ჩართულია (' + source + ') — ისრები, OK, Back');
    window.setTimeout(function () {
      // Do not steal focus from a wheel/player opened while TV mode initializes.
      if (document.activeElement && document.activeElement !== document.body && visible(document.activeElement) && !hiddenAncestor(document.activeElement,document.body)) return;
      if (!restore()) {
        var first = firstTarget();
        if (first) focusEl(first);
      }
    }, 600);
  }

  function leave() {
    if (!active) return;
    active = false;
    store(SESSION_KEY, null);
    html.className = html.className.replace(/\s*\btv-mode\b/, '');
    html.removeAttribute('data-tv');
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('focusin', markFocus, true);
    clearFocusMark();
    if (badge && badge.parentNode) badge.parentNode.removeChild(badge);
    badge = null;
    var liveToast = document.getElementById('docstream-tv-toast');
    if (liveToast && liveToast.parentNode) liveToast.parentNode.removeChild(liveToast);
    var style = document.getElementById('docstream-tv-style');
    if (style && style.parentNode) style.parentNode.removeChild(style);
    cssLoaded = false;
    window.dispatchEvent(new CustomEvent('docstream:tv-mode-off'));
    store(STORAGE_KEY, 'off');
  }

  window.docstreamTv = {
    enter: function () { store(STORAGE_KEY, 'on'); enter('manual'); },
    leave: leave,
    isActive: function () { return active; },
    reset: function () { store(STORAGE_KEY, null); leave(); },
    detect: detectTv
  };

  window.addEventListener('docstream:tv-mode', function () { window.docstreamTv.enter(); });

  /* ------------------------------------------------------------- bootstrap -- */

  function boot() {
    if (requestedMode()) enter(detectTv() || 'manual');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* Restore focus when the browser returns to a page through history. */
  window.addEventListener('popstate', function () {
    window.setTimeout(function () { if (active && !returning) restore(); returning = false; }, 120);
  });
})();
