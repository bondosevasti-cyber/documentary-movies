function createWatchPlayer(root, { onBack, onEpisodeSelect }) {
  const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
  const button = (action, label, content, className = '') =>
    `<button type="button" class="watch-button ${className}" data-watch="${action}" aria-label="${label}" title="${label}">${content}</button>`;
  const playIcon = `<span class="watch-play-icon">${icon('play')}</span><span class="watch-pause-icon">${icon('pause')}</span>`;
  const volumeIcon = `<span class="watch-volume-icon">${icon('volume-2')}</span><span class="watch-muted-icon">${icon('volume-x')}</span>`;

  root.innerHTML = `
    <div class="watch-stage">
      <div class="watch-frame" id="watch-frame"></div>
      <div class="watch-loading" data-watch="loading" aria-hidden="true"></div>
      <div class="watch-surface" data-watch="surface" aria-hidden="true"></div>
      <div class="watch-error" data-watch="error" hidden>
        <p role="status" data-watch="error-text"></p>
        ${button('retry', 'ხელახლა ცდა', 'ხელახლა ცდა', 'watch-text-button')}
      </div>
      <div class="watch-shade" aria-hidden="true"></div>
      <header class="watch-top">
        ${button('back', 'დეტალებზე დაბრუნება', icon('chevron-left'))}
        <div class="watch-top-title"><strong data-watch="title"></strong><span data-watch="position"></span></div>
      </header>
      <div class="watch-center">
        ${button('rewind', '10 წამით უკან', icon('rewind'))}
        ${button('play', 'დაკვრა', playIcon, 'watch-big-play')}
        ${button('forward', '10 წამით წინ', icon('fast-forward'))}
      </div>
      ${button('lock', 'მართვის ღილაკების ჩაკეტვა', icon('lock-open'), 'watch-lock')}
      <div class="watch-info">
        <p class="watch-eyebrow">თქვენ უყურებთ</p>
        <h1><img data-watch="art" alt="" hidden><span data-watch="heading"></span></h1>
        <p class="watch-facts" data-watch="facts"></p>
        <p class="watch-blurb" data-watch="blurb"></p>
      </div>
      <div class="watch-footer">
        <div class="watch-timeline">
          <p class="watch-time"><strong data-watch="elapsed">0:00</strong><span data-watch="duration"> / 0:00</span><span data-watch="remaining"></span></p>
          <input data-watch="seek" type="range" min="0" max="0" step="0.1" value="0" aria-label="ვიდეოს დრო">
        </div>
        <div class="watch-toolbar">
          <div class="watch-group watch-transport">
            ${button('play', 'დაკვრა', playIcon)}
            ${button('mute', 'ხმის გათიშვა', volumeIcon)}
            <input data-watch="volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="ხმის სიმაღლე">
            ${button('previous', 'წინა ეპიზოდი', icon('skip-back'))}
            ${button('next', 'შემდეგი ეპიზოდი', icon('skip-forward'))}
          </div>
          <div class="watch-group watch-center-tools">
            ${button('episodes', 'ეპიზოდები — შემდეგი ეპიზოდის არჩევა', `<span class="watch-label">ეპიზოდები</span>${icon('list-video')}`, 'watch-episodes-button')}
            ${button('share', 'გაზიარება', icon('share-2'))}
          </div>
          <div class="watch-group watch-tools">
            ${button('sources', 'ვიდეოს წყარო', icon('server'))}
            ${button('settings', 'წყაროს მართვის ღილაკები', icon('settings'))}
            ${button('fullscreen', 'სრულ ეკრანზე', icon('maximize'))}
          </div>
        </div>
      </div>
      <dialog class="watch-dialog" data-watch="source-dialog" aria-label="ვიდეოს წყარო">
        <div class="watch-dialog-head"><h2>ვიდეოს წყარო</h2>${button('close-source', 'დახურვა', icon('x'))}</div>
        <p data-watch="source-label"></p>
        <div class="watch-source-actions">
          ${button('reload', 'წყაროს ხელახლა ჩატვირთვა', 'ხელახლა ჩატვირთვა', 'watch-text-button')}
          <a data-watch="external" target="_blank" rel="noopener noreferrer">წყაროს გახსნა ${icon('external-link')}</a>
        </div>
      </dialog>
      <dialog class="watch-dialog watch-episode-dialog" data-watch="episode-dialog" aria-label="ეპიზოდები">
        <div class="watch-dialog-head"><h2>ეპიზოდები</h2>${button('close-episodes', 'დახურვა', icon('x'))}</div>
        <div data-watch="season"></div>
        <div class="watch-episode-list" data-watch="episode-list"></div>
      </dialog>
      <dialog class="watch-dialog watch-settings-dialog" data-watch="settings-dialog" aria-label="პარამეტრები">
        <div class="watch-dialog-head"><h2>პარამეტრები</h2>${button('close-settings', 'დახურვა', icon('x'))}</div>
        <div class="watch-settings-block">
          <p class="watch-settings-label">ვიდეოს ხარისხი</p>
          <div class="watch-quality" role="radiogroup" aria-label="ვიდეოს ხარისხი">
            ${['auto', '1080', '720', '480', '360'].map(value => `<button type="button" class="watch-quality-option" data-quality="${value}" role="radio" aria-checked="false">${value === 'auto' ? 'ავტომატური' : `${value}p`}</button>`).join('')}
          </div>
          <p class="watch-settings-note" data-watch="quality-note"></p>
        </div>
        <div class="watch-settings-block">
          <p class="watch-settings-label">წყაროს მართვა</p>
          <button type="button" class="watch-text-button" data-watch="native-controls" aria-pressed="false">წყაროს ღილაკების ჩვენება</button>
          <p class="watch-settings-note">ჩაშენებული პლეერის საკუთარი ღილაკები.</p>
        </div>
      </dialog>
    </div>`;

  const element = (name) => root.querySelector(`[data-watch="${name}"]`);
  const elements = (name) => root.querySelectorAll(`[data-watch="${name}"]`);
  const stage = root.firstElementChild;
  const frame = root.querySelector('#watch-frame');
  const timeline = element('seek');
  const volumeRange = element('volume');
  const sourceDialog = element('source-dialog');
  const episodeDialog = element('episode-dialog');
  const settingsDialog = element('settings-dialog');
  const QUALITY_KEY = 'prisma-quality';
  let quality = 'auto';
  try { quality = localStorage.getItem(QUALITY_KEY) || 'auto'; } catch { /* storage unavailable */ }
  let movie, source, iframe, video, embedId;
  let playing = false;
  let started = false;
  let bridgeReady = false;
  let panelOpener = null;
  let nativeMode = false;
  let locked = false;
  let muted = false;
  let volume = 1;
  let position = 0;
  let duration = 0;
  let seekTime = 0;
  let sourceNumber = 0;
  let initialPlayRejected = false;
  let poll, idle, loadTimeout;

  function formatTime(seconds) {
    const time = Math.floor(seconds);
    const hours = Math.floor(time / 3600);
    const minutes = Math.floor(time / 60) % 60;
    const secs = String(time % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
  }

  function label(control, text) {
    control.setAttribute('aria-label', text);
    control.title = text;
  }

  function customControls() { return Boolean(video || (bridgeReady && (started || (document.documentElement.classList.contains('tv-mode') && !initialPlayRejected)))) && !nativeMode; }

  function paint() {
    const custom = customControls();
    stage.toggleAttribute('data-custom', custom);
    stage.toggleAttribute('data-native', nativeMode);
    stage.toggleAttribute('data-playing', playing);
    stage.toggleAttribute('data-muted', muted || volume === 0);
    stage.toggleAttribute('data-locked', locked);
    stage.toggleAttribute('data-timed', duration > 0);
    for (const control of elements('play')) label(control, playing ? 'პაუზა' : 'დაკვრა');
    label(element('mute'), muted || volume === 0 ? 'ხმის ჩართვა' : 'ხმის გათიშვა');
    label(element('settings'), 'პარამეტრები');
    element('settings').hidden = false;
    paintQuality();
    if (iframe && document.documentElement.classList.contains('tv-mode')) {
      iframe.tabIndex = nativeMode ? 0 : -1;
      iframe.toggleAttribute('data-tv-managed-player', !nativeMode);
    }
    element('fullscreen').hidden = !document.fullscreenEnabled && !video?.webkitEnterFullscreen;
    element('elapsed').textContent = formatTime(position);
    element('duration').textContent = ` / ${formatTime(duration)}`;
    element('remaining').textContent = ` −${formatTime(Math.max(0, duration - position))}`;
    timeline.max = String(duration);
    timeline.value = String(position);
    timeline.setAttribute('aria-valuetext', formatTime(position));
    timeline.style.setProperty('--watch-progress', `${duration > 0 ? Math.min(100, position / duration * 100) : 0}%`);
    volumeRange.value = String(muted ? 0 : volume);
  }

  function paintQuality() {
    for (const option of root.querySelectorAll('[data-quality]')) option.setAttribute('aria-checked', String(option.dataset.quality === quality));
    for (const toggle of elements('native-controls')) toggle.setAttribute('aria-pressed', String(nativeMode));
    const note = element('quality-note');
    if (!note) return;
    if (quality === 'auto') note.textContent = 'ხარისხს ავტომატურად ირჩევს წყარო.';
    else if (video) note.textContent = `არჩეულია ${quality}p.`;
    else note.textContent = `არჩეულია ${quality}p. ჩაშენებულ პლეერზე ხარისხს წყარო მართავს, ამიტომ არჩევანი ინახება და გამოყენდება პირდაპირ ვიდეოზე.`;
  }

  function setQuality(value) {
    quality = value;
    try { localStorage.setItem(QUALITY_KEY, value); } catch { /* storage unavailable */ }
    paintQuality();
  }

  function wake() {
    clearTimeout(idle);
    stage.removeAttribute('data-idle');
    if (playing && customControls()) idle = setTimeout(() => stage.setAttribute('data-idle', ''), 2500);
  }

  function setPlaying(value) {
    if (playing === value) return;
    playing = value;
    started ||= value;
    paint();
    if (value && document.activeElement === iframe && document.documentElement.classList.contains('tv-mode')) element('play').focus({preventScroll:true});
    wake();
  }

  function send(method, value) {
    if (iframe && embedId && bridgeReady) iframe.contentWindow?.postMessage(JSON.stringify({ method, value }), source.origin);
  }

  // Rumble's iframe adapter is enabled by api=1 plus player_id. It omits
  // numeric zero replies, so reset the local clock explicitly when seeking.
  function receive(event) {
    if (!embedId || event.source !== iframe?.contentWindow || event.origin !== source.origin) return;
    let payload;
    try { payload = typeof event.data==='string'?JSON.parse(event.data):event.data; } catch { return; }
    if (!payload || typeof payload!=='object' || payload.player_id !== embedId) return;
    if (payload.event === 'ready') {
      bridgeReady = true;
      paint();
      // TV must be able to start a paused embed without entering the iframe.
      if (customControls() && document.documentElement.classList.contains('tv-mode') && !sourceDialog.open && !episodeDialog.open &&
          [document.body,element('episodes'),element('sources')].includes(document.activeElement)) element('play').focus({preventScroll:true});
      clearInterval(poll);
      const refresh = () => {
        if (document.hidden) return;
        send('getPaused');
        send('getCurrentTime');
        if (!duration) send('getDuration');
        send('getMuted');
        send('getVolume');
      };
      refresh();
      poll = setInterval(refresh, 500);
      return;
    }
    const { method, value } = payload;
    // A ready bridge does not guarantee permission to start an unplayed embed.
    if (method === 'play' && value === false && !started) {
      initialPlayRejected = true;paint();
      element('source-label').textContent='Rumble ამ ვიდეოს პირველ დაკვრას API-დან არ უშვებს. გამოიყენეთ წყაროს Play ღილაკი.';
      sourceDialog.showModal();return;
    }
    if (method === 'getPaused' && typeof value === 'boolean') {
      setPlaying(!value);
      return;
    }
    if (method === 'getDuration' && Number.isFinite(value) && value > 0) duration = value;
    if (method === 'getCurrentTime' && Number.isFinite(value) && value >= 0 && performance.now() >= seekTime) position = value;
    if (method === 'getVolume' && Number.isFinite(value)) volume = Math.min(1, Math.max(0, value));
    if (method === 'getMuted' && typeof value === 'boolean') muted = value;
    paint();
  }

  function showError(message, retry) {
    element('loading').hidden = true;
    element('error-text').textContent = message;
    element('retry').hidden = !retry;
    element('error').hidden = false;
  }

  function resetMedia() {
    clearInterval(poll);
    clearTimeout(loadTimeout);
    clearTimeout(idle);
    frame.replaceChildren();
    iframe = video = source = embedId = null;
    playing = started = bridgeReady = nativeMode = locked = muted = false;
    initialPlayRejected = false;
    position = duration = seekTime = 0;
    volume = 1;
    stage.removeAttribute('data-idle');
  }

  function mount() {
    resetMedia();
    element('error').hidden = true;
    const loading = element('loading');
    loading.hidden = false;
    try {
      const url = movie.source && new URL(movie.source, location.href);
      if (url && /^https?:$/.test(url.protocol)) source = url;
    } catch { /* malformed media URL */ }

    const external = element('external');
    external.hidden = element('reload').hidden = !source;
    if (!source) {
      external.removeAttribute('href');
      element('source-label').textContent = 'ვიდეო ჯერ არ ატვირთულა.';
      showError('ვიდეო ჯერ არ ატვირთულა.', false);
      paint();
      return;
    }
    external.href = source.href;
    const rumble = /(^|\.)rumble\.com$/i.test(source.hostname) && source.pathname.startsWith('/embed/');
    element('source-label').textContent = rumble ? 'Rumble · DocStream' : source.hostname;
    const url = new URL(source);
    const media = document.createElement('video');
    if (/\.(mp4|m4v|webm|ogv)$/i.test(url.pathname) || (/\.m3u8$/i.test(url.pathname) && media.canPlayType('application/vnd.apple.mpegurl'))) {
      video = media;
      video.playsInline = true;
      video.preload = 'metadata';
      if (movie.backdrop) video.poster = movie.backdrop;
      for (const event of ['loadedmetadata', 'timeupdate', 'volumechange', 'play', 'pause', 'ended', 'durationchange']) {
        video.addEventListener(event, () => {
          if (video !== media) return;
          loading.hidden = true;
          duration = Number.isFinite(media.duration) ? media.duration : 0;
          position = media.currentTime;
          volume = media.volume;
          muted = media.muted;
          setPlaying(!media.paused && !media.ended);
          paint();
        });
      }
      video.addEventListener('error', () => { if (video === media) showError('ვიდეოს ჩატვირთვა ვერ მოხერხდა.', true); });
      frame.append(video);
      video.src = url.href;
    } else {
      const player = document.createElement('iframe');
      iframe = player;
      if (rumble) {
        embedId = `prisma-watch-${++sourceNumber}`;
        url.searchParams.set('api', '1');
        url.searchParams.set('player_id', embedId);
        url.searchParams.set('autoplay', '2');
      }
      player.title = movie.heading;
      if (document.documentElement.classList.contains('tv-mode')) {player.tabIndex=-1;player.setAttribute('data-tv-managed-player','');}
      player.allow = 'autoplay; fullscreen; picture-in-picture';
      player.allowFullscreen = true;
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      player.addEventListener('load', () => {
        if (iframe !== player) return;
        clearTimeout(loadTimeout);
        loading.hidden = true;
        element('error').hidden = true;
      });
      player.src = url.href;
      frame.append(player);
      loadTimeout = setTimeout(() => showError('ვიდეოს ჩატვირთვას დიდი დრო სჭირდება.', true), 15000);
    }
    paint();
  }

  function togglePlayback() {
    if (video) {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (bridgeReady) send(playing ? 'pause' : 'play', playing ? undefined : 1);
    else {element('source-label').textContent='დისტანციური მართვის API ჯერ არ არის ხელმისაწვდომი. გამოიყენეთ წყაროს ფლეერი.';sourceDialog.showModal();}
  }

  function seek(seconds) {
    if (!duration) return;
    position = Math.max(0, Math.min(seconds, duration));
    seekTime = performance.now() + 650;
    if (video) video.currentTime = position;
    else {
      send('setCurrentTime', position);
      // The embed starts playback when scrubbing, even if it was paused.
      if (!playing) send('pause');
    }
    paint();
  }

  function setVolume(value) {
    if (video) {
      video.volume = value;
      video.muted = value === 0;
    } else if (value === 0) send('mute');
    else send('setVolume', value);
    muted = value === 0;
    if (value > 0) volume = value;
    paint();
  }

  function toggleMute() {
    if (video) {
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 1;
    } else send(muted ? 'unmute' : 'mute');
  }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.fullscreenEnabled) stage.requestFullscreen().catch(() => {});
    else video?.webkitEnterFullscreen?.();
  }

  // Wide rows with artwork, the same arrangement as the series page.
  function drawEpisodes(season) {
    const list=element('episode-list');
    DocStreamEpisodes.list(list,movie.items.filter(item=>item.season===season),{current:movie.current,fallback:movie.backdrop,
      onSelect:item=>{episodeDialog.close();if(DocStreamEpisodes.key(item)!==DocStreamEpisodes.key(movie.current))onEpisodeSelect(item);}});
  }
  function openEpisodes() {
    if(video){position=video.currentTime;duration=Number.isFinite(video.duration)?video.duration:duration;}
    panelOpener=document.activeElement;
    const season=movie.current?.season || movie.items[0]?.season;
    DocStreamEpisodes.seasons(element('season'),movie.items,season,drawEpisodes);
    drawEpisodes(season);episodeDialog.showModal();
    requestAnimationFrame(()=>{const current=element('episode-list').querySelector('.ds-episode-row[aria-current="true"]')||element('episode-list').querySelector('.ds-episode-row');current?.focus({preventScroll:true});current?.scrollIntoView({block:'nearest',inline:'nearest'});});
  }
  episodeDialog.addEventListener('close',()=>{if(panelOpener?.isConnected)panelOpener.focus({preventScroll:true});else element('episodes').focus({preventScroll:true});});
  function selectAdjacent(direction) {
    const items=movie.items.filter(item=>item.video_url);
    const index=items.findIndex(item=>DocStreamEpisodes.key(item)===DocStreamEpisodes.key(movie.current));
    const episode=items[index+direction];if(episode)onEpisodeSelect(episode);
  }

  function setLocked(value) {
    locked = value;
    element('lock').innerHTML = icon(locked ? 'lock' : 'lock-open');
    element('lock').setAttribute('aria-pressed', String(locked));
    label(element('lock'), locked ? 'მართვის ღილაკების განბლოკვა' : 'მართვის ღილაკების ჩაკეტვა');
    window.lucide?.createIcons();
    paint();
  }

  const actions = {
    back: onBack,
    share: async () => {const url=movie.shareUrl || document.querySelector('link[rel=canonical]')?.href; if(!url)return;try{if(navigator.share)await navigator.share({title:movie.heading,url});else await navigator.clipboard.writeText(url);}catch{}},
    play: togglePlayback,
    mute: toggleMute,
    rewind: () => seek(position - 10),
    forward: () => seek(position + 10),
    lock: () => setLocked(!locked),
    fullscreen,
    sources: () => sourceDialog.showModal(),
    'close-source': () => sourceDialog.close(),
    episodes: openEpisodes,
    'close-episodes': () => episodeDialog.close(),
    retry: mount,
    reload: () => { sourceDialog.close(); mount(); },
    previous: () => selectAdjacent(-1),
    next: () => selectAdjacent(1),
    settings: () => { paintQuality(); settingsDialog.showModal(); },
    'close-settings': () => settingsDialog.close(),
    'native-controls': () => { nativeMode = !nativeMode; paint(); wake(); },
  };
  for (const option of root.querySelectorAll('[data-quality]')) option.addEventListener('click', () => setQuality(option.dataset.quality));
  for (const [action, run] of Object.entries(actions)) {
    for (const control of elements(action)) control.addEventListener('click', run);
  }

  element('surface').onclick = (event) => {
    if (stage.hasAttribute('data-idle') || event.pointerType === 'touch') wake();
    else togglePlayback();
  };
  element('surface').ondblclick = fullscreen;
  timeline.oninput = () => seek(Number(timeline.value));
  volumeRange.oninput = () => setVolume(Number(volumeRange.value));
  stage.addEventListener('pointermove', wake, { passive: true });
  stage.addEventListener('focusin', wake);
  document.addEventListener('fullscreenchange', () => {
    label(element('fullscreen'), document.fullscreenElement ? 'სრული ეკრანიდან გამოსვლა' : 'სრულ ეკრანზე');
    wake();
  });
  addEventListener('message', receive);
  for (const name of ['docstream:tv-mode-on','docstream:tv-mode-off']) addEventListener(name, () => {if (!root.hidden) {paint();wake();}});
  // TV capture handler delegates here BEFORE its global spatial navigation.
  // Cross-origin frame keys cannot bubble to us; keep focus in parent controls
  // unless the viewer deliberately chooses the source's native controls.
  window.__docstreamPlayerRemote = function(action,event) {
    if(root.hidden)return false;
    if(sourceDialog.open || episodeDialog.open || settingsDialog.open){if(action==='back'||action==='escape'){(settingsDialog.open?settingsDialog:episodeDialog.open?episodeDialog:sourceDialog).close();return true;}return false;}
    if(action==='back'||action==='escape'){if(document.fullscreenElement)fullscreen();else if(locked)setLocked(false);else onBack();return true;}
    // Focused controls use spatial navigation; transport arrows belong to the surface.
    const focusedControl=document.activeElement?.closest('button,input,a,select');
    if((action==='up'||action==='down') && !focusedControl){
      const controls=[...stage.querySelectorAll('button,input,a[href]')].filter(el=>!el.disabled&&!el.closest('dialog')&&el.getBoundingClientRect().height>0&&getComputedStyle(el).visibility!=='hidden');
      const index=controls.indexOf(document.activeElement),next=Math.max(0,Math.min(controls.length-1,index+(action==='down'?1:-1)));
      controls[next]?.focus({preventScroll:true});wake();return true;
    }
    if(locked)return true;
    const run={toggle:togglePlayback,play:()=>{if(video ? video.paused : !playing)togglePlayback();},pause:()=>{if(video ? !video.paused : playing)togglePlayback();},seekback:actions.rewind,seekfwd:actions.forward,prev:actions.previous,next:actions.next};
    if(run[action]){run[action]();wake();return true;}
    if((action==='left'||action==='right')&&!focusedControl&&customControls()){(action==='left'?actions.rewind:actions.forward)();wake();return true;}
    if(action==='ok' && !document.activeElement?.closest('button,input,a,select')){togglePlayback();wake();return true;}
    return false;
  };
  addEventListener('keydown', (event) => {
    if (root.hidden || sourceDialog.open || episodeDialog.open || settingsDialog.open || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (locked) setLocked(false);
      else if (!document.fullscreenElement) onBack();
      return;
    }
    if (locked || !customControls() || event.target?.closest?.('button, input, select, a')) return;
    const run = ({
      ' ': togglePlayback, k: togglePlayback, ArrowLeft: actions.rewind, ArrowRight: actions.forward, m: toggleMute, f: fullscreen,
    })[event.key];
    if (typeof run === 'function') { event.preventDefault(); run(); wake(); }
  });

  return {
    show(next) {
      const sameEpisode = Boolean(source) && movie?.source === next.source
        && movie?.current?.season === next.current?.season && movie?.current?.episode === next.current?.episode;
      movie = next;
      element('title').textContent = movie.title;
      element('position').textContent = movie.position;
      element('heading').textContent = movie.heading;
      element('facts').textContent = movie.facts;
      element('blurb').textContent = movie.description || '';
      const art = element('art');
      art.hidden = !movie.art;
      element('heading').hidden = Boolean(movie.art);
      if (movie.art) {
        art.src = movie.art;
        art.alt = movie.heading;
        art.onerror = () => { art.hidden = true; element('heading').hidden = false; };
      }
      element('loading').style.backgroundImage = movie.backdrop ? `url("${String(movie.backdrop).replaceAll('"', '%22')}")` : '';
      const seasons = [...new Set(movie.items.map(episode => episode.season))];
      const playable=movie.items.filter(item=>item.video_url);
      const playableIndex=playable.findIndex(item=>DocStreamEpisodes.key(item)===DocStreamEpisodes.key(movie.current));
      element('episodes').hidden=!seasons.length;
      // The pill states the season and how many episodes it holds, as the
      // reference player does ("Episodes S1: 15").
      element('episodes').querySelector('.watch-label').textContent = seasons.length
        ? `ეპიზოდები S${movie.current?.season || seasons[0]}: ${movie.items.filter(item => item.season === (movie.current?.season || seasons[0])).length}`
        : 'ეპიზოდები';
      element('previous').hidden=playableIndex<1;
      element('next').hidden=playableIndex<0 || playableIndex+1>=playable.length;
      if (!sameEpisode) { mount(); setLocked(false); }
      window.lucide?.createIcons();
      if(!sameEpisode && document.documentElement.classList.contains('tv-mode'))requestAnimationFrame(()=>element(customControls()?'play':seasons.length?'episodes':'sources')?.focus({preventScroll:true}));
    },
    clear() {
      if (sourceDialog.open) sourceDialog.close();
      if (episodeDialog.open) episodeDialog.close();
      if (settingsDialog.open) settingsDialog.close();
      if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
      resetMedia();
    },
  };
}
