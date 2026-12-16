function createWatchPlayer(root, { onBack, onEpisodeSelect }) {
  const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
  const button = (action, label, content, className = '') =>
    `<button type="button" class="watch-button ${className}" data-watch="${action}" aria-label="${label}" title="${label}">${content}</button>`;
  const playIcon = '<span class="watch-play-icon" aria-hidden="true"></span><span class="watch-pause-icon" aria-hidden="true"></span>';
  const qualityIcon = '<span class="watch-quality-icon" aria-hidden="true">HD</span>';
  const volumeIcon = `<span class="watch-volume-icon">${icon('volume-2')}</span><span class="watch-muted-icon">${icon('volume-x')}</span>`;

  const tabs = [
    ['source', 'წყარო', 'layers'], ['quality', 'ხარისხი', 'badge-hd'],
    ['audio', 'აუდიო', 'audio-lines'], ['captions', 'ტიტრები', 'captions'],
    ['playback', 'დაკვრა', 'settings'],
  ];
  const skipIcon = direction => `<span class="watch-skip-icon">${icon(direction)}<b>10</b></span>`;

  root.innerHTML = `
    <div class="watch-stage">
      <div class="watch-frame" id="watch-frame"></div>
      <div class="watch-loading" data-watch="loading" hidden>
        <span class="watch-load-status" role="status">ვიდეო იტვირთება…</span>
      </div>
      <div class="watch-surface" data-watch="surface" aria-hidden="true"></div>
      <div class="watch-error" data-watch="error" hidden>
        <p role="status" data-watch="error-text"></p>
        ${button('retry', 'ხელახლა ცდა', 'ხელახლა ცდა', 'watch-text-button')}
      </div>
      <div class="watch-shade" aria-hidden="true"></div>
      <header class="watch-top">
        ${button('back', 'დეტალებზე დაბრუნება', icon('chevron-left'))}
        <div class="watch-top-title"><strong data-watch="title"></strong><span data-watch="position"></span></div>
        <div class="watch-top-tools">
          ${button('share', 'გაზიარება', icon('share-2'))}
          ${button('cast', 'ეკრანზე გადაცემა', icon('cast'))}
          ${button('pip', 'სურათი სურათში', icon('picture-in-picture-2'))}
        </div>
      </header>
      <div class="watch-center">
        ${button('rewind', '10 წამით უკან', skipIcon('rotate-ccw'))}
        ${button('play', 'დაკვრა', playIcon, 'watch-big-play')}
        ${button('forward', '10 წამით წინ', skipIcon('rotate-cw'))}
      </div>
      ${button('lock', 'მართვის ღილაკების ჩაკეტვა', icon('lock-open'), 'watch-lock')}
      <div class="watch-info">
        <p class="watch-eyebrow">თქვენ უყურებთ</p>
        <h1><img data-watch="art" alt="" hidden><span data-watch="heading"></span></h1>
        <p class="watch-season-line" data-watch="season-line"></p>
        <p class="watch-facts" data-watch="facts"></p>
        <p class="watch-blurb" data-watch="blurb"></p>
      </div>
      <div class="watch-footer">
        <div class="watch-timeline">
          <p class="watch-time"><strong data-watch="elapsed">0:00</strong><span data-watch="duration"> / 0:00</span><span data-watch="remaining"></span></p>
          <span class="watch-scrub-time" data-watch="scrub-time" aria-hidden="true" hidden></span>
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
          </div>
          <div class="watch-group watch-tools">
            ${button('quality', 'ვიდეოს ხარისხი', qualityIcon)}
            ${button('sources', 'ვიდეოს წყარო', icon('layers'))}
            ${button('audio', 'აუდიო', icon('audio-lines'))}
            ${button('captions', 'სუბტიტრები', icon('captions'))}
            ${button('settings', 'წყაროს მართვის ღილაკები', icon('settings'))}
            ${button('fullscreen', 'სრულ ეკრანზე', icon('maximize'))}
            ${button('return-controls', 'DocStream-ის მართვაზე დაბრუნება', icon('arrow-left')+'<span>DocStream</span>', 'watch-text-button')}
          </div>
        </div>
      </div>
      <dialog class="watch-dialog" data-watch="source-dialog" aria-label="ვიდეოს წყარო">
        <div class="watch-dialog-head"><h2>ვიდეოს წყარო</h2>${button('close-source', 'დახურვა', icon('x'))}</div>
        <p data-watch="source-label"></p>
        <div class="watch-source-actions">
          ${button('source-player', 'წყაროს ფლეიერზე გადასვლა', 'წყაროს ფლეიერზე გადასვლა', 'watch-text-button')}
          ${button('reload', 'წყაროს ხელახლა ჩატვირთვა', 'ხელახლა ჩატვირთვა', 'watch-text-button')}
          <a data-watch="external" target="_blank" rel="noopener noreferrer">წყაროს გახსნა ${icon('external-link')}</a>
        </div>
      </dialog>
      <dialog class="watch-dialog watch-deck" data-watch="episode-dialog" aria-label="ეპიზოდები">
        <header class="deck-head">
          <div><h2>ეპიზოდები</h2><small data-watch="season-summary"></small></div>
          <div data-watch="season"></div>
          ${button('close-episodes', 'დახურვა', icon('x'))}
        </header>
        <div class="deck-stage">
          <div class="deck-cards" data-watch="episode-list"></div>
          ${button('deck-prev', 'წინა ბარათი', icon('chevron-left'))}
          ${button('deck-next', 'შემდეგი ბარათი', icon('chevron-right'))}
        </div>
        <div class="deck-pages" data-watch="episode-numbers" role="group" aria-label="ეპიზოდის არჩევა"></div>
      </dialog>
      <dialog class="watch-dialog watch-preferences" data-watch="settings-dialog" aria-label="პარამეტრები">
        <header class="pref-head"><span class="pref-mark">${icon('clapperboard')}</span>
          <div><strong data-watch="provider"></strong><small data-watch="pref-title"></small></div>
          ${button('close-settings', 'დახურვა', icon('x'))}
        </header>
        <div class="pref-tabs" role="group" aria-label="პარამეტრების სექცია">
          ${tabs.map(([id,name,symbol]) => `<button type="button" data-pref="${id}" aria-pressed="false">${id === 'quality' ? qualityIcon : icon(symbol)}<span>${name}</span></button>`).join('')}
        </div>
        <div class="pref-body">
          <section data-pane="source"><h3>წყარო</h3><p data-watch="provider-name"></p>
            ${button('reload', 'ხელახლა ჩატვირთვა', 'ხელახლა ჩატვირთვა', 'pref-row')}
            <a class="pref-row" data-watch="pref-external" target="_blank" rel="noopener noreferrer">წყაროს გახსნა ${icon('external-link')}</a>
          </section>
          <section data-pane="quality"><h3>ვიდეოს ხარისხი</h3><p data-watch="quality-note"></p>
            ${button('rumble-quality', 'Rumble-ის ღილაკების ჩვენება', icon('monitor-play')+'<span>Rumble-ის ღილაკების ჩვენება</span>', 'pref-row')}
          </section>
          <section data-pane="audio"><h3>აუდიო</h3><div data-watch="audio-tracks"></div></section>
          <section data-pane="captions"><h3>სუბტიტრები</h3><div data-watch="caption-tracks"></div></section>
          <section data-pane="playback">
            <h3>დაკვრის სიჩქარე</h3>
            <div class="pref-speeds">${[0.5,0.75,1,1.25,1.5,2].map(speed => `<button type="button" data-speed="${speed}">${speed}×</button>`).join('')}</div>
            <label class="pref-row" data-watch="auto-row"><span>შემდეგი ეპიზოდის ავტომატური დაკვრა</span><input data-watch="auto-next" type="checkbox" role="switch"></label>
            <label class="pref-row"><span>კადრის ზომა</span><select data-watch="fit"><option value="contain">მთლიანად</option><option value="cover">ეკრანის შევსება</option></select></label>
            <button type="button" class="pref-row" data-watch="pref-fullscreen">სრული ეკრანი ${icon('maximize')}</button>
            <p data-watch="speed-note"></p>
          </section>
          ${button('native-controls','წყაროს მართვა',icon('monitor-play')+'<span>წყაროს მართვა</span>', 'pref-row')}
        </div>
      </dialog>
    </div>`;

  const element = (name) => root.querySelector(`[data-watch="${name}"]`);
  const elements = (name) => root.querySelectorAll(`[data-watch="${name}"]`);
  const stage = root.firstElementChild;
  const frame = root.querySelector('#watch-frame');
  const center = root.querySelector('.watch-center');
  const timeline = element('seek');
  const scrubTime = element('scrub-time');
  const volumeRange = element('volume');
  const sourceDialog = element('source-dialog');
  const episodeDialog = element('episode-dialog');
  const settingsDialog = element('settings-dialog');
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
    element('native-controls').disabled = !source;
    element('return-controls').hidden = !nativeMode;
    element('source-player').hidden = !iframe;
    element('mute').disabled = !video && !bridgeReady;
    label(element('mute'), muted || volume === 0 ? 'ხმის ჩართვა' : 'ხმის გათიშვა');
    label(element('settings'), 'პარამეტრები');
    element('settings').hidden = false;
    element('cast').hidden = !video?.remote?.prompt;
    element('pref-fullscreen').hidden = !document.fullscreenEnabled && !video?.webkitEnterFullscreen;
    element('pip').hidden = !(video && document.pictureInPictureEnabled && video.requestPictureInPicture);
    stage.toggleAttribute('data-before-play', !!embedId && !started && !nativeMode && !custom);
    stage.toggleAttribute('data-bridge-ready', bridgeReady);
    center.inert = !custom;
    timeline.disabled = !custom || !duration;
    for (const name of ['forward', 'rewind']) element(name).disabled = !custom || !duration;
    if (settingsDialog.open) syncPreferences();
    if (iframe && document.documentElement.classList.contains('tv-mode')) {
      iframe.tabIndex = nativeMode ? 0 : -1;
      iframe.toggleAttribute('data-tv-managed-player', !nativeMode);
    }
    element('fullscreen').hidden = !document.fullscreenEnabled && !video?.webkitEnterFullscreen;
    element('elapsed').textContent = formatTime(position);
    element('duration').textContent = ` / ${formatTime(duration)}`;
    element('remaining').textContent = duration > 0 ? `−${formatTime(Math.max(0, duration - position))}` : '–:––';
    timeline.max = String(duration);
    timeline.value = String(position);
    timeline.setAttribute('aria-valuetext', formatTime(position));
    timeline.style.setProperty('--watch-progress', `${duration > 0 ? Math.min(100, position / duration * 100) : 0}%`);
    volumeRange.value = String(muted ? 0 : volume);
  }

  function syncPreferences() {
    const provider = embedId ? 'Rumble' : source?.hostname || 'DocStream';
    element('provider').textContent = provider;
    element('provider-name').textContent = provider;
    element('pref-title').textContent = movie.heading || movie.title;
    element('rumble-quality').hidden = !embedId || !iframe;
    element('quality-note').textContent = video
      ? video.videoHeight ? `მიმდინარე ვიდეო · ${video.videoHeight}p` : 'იტვირთება ვიდეოს მონაცემები…'
      : embedId ? 'ამავე ეკრანზე გახსენით Rumble-ის ღილაკები და ⚙ მენიუში აირჩიეთ გარჩევადობა.'
      : 'ხარისხის არჩევა შესაძლებელია წყაროს ფლეიერში, თუ ვიდეოს რამდენიმე ხარისხი აქვს.';
    element('speed-note').textContent = video ? '' : 'დაკვრის სიჩქარესა და კადრის ზომას წყაროს ფლეერი მართავს.';
    for (const btn of root.querySelectorAll('[data-speed]')) {
      btn.disabled = !video;
      btn.setAttribute('aria-pressed', String(!!video && Number(btn.dataset.speed) === video.playbackRate));
    }
    element('fit').disabled = !video;
    element('auto-row').hidden = !movie.current;
    element('auto-next').disabled = !video || element('next').hidden;
    const nativeControls = element('native-controls');
    nativeControls.hidden = Boolean(embedId && iframe && !nativeMode && !root.querySelector('[data-pane="quality"]').hidden);
    nativeControls.setAttribute('aria-pressed', String(nativeMode));
    const nativeLabel = nativeMode ? 'DocStream-ის მართვაზე დაბრუნება' : 'წყაროს მართვა';
    nativeControls.querySelector('span').textContent = nativeLabel;
    label(nativeControls, nativeLabel);
  }

  function trackOptions(kind) {
    const audio = kind === 'audio';
    const host = element(audio ? 'audio-tracks' : 'caption-tracks');
    const tracks = Array.from((audio ? video?.audioTracks : video?.textTracks) || [])
      .filter(track => audio || ['subtitles','captions'].includes(track.kind));
    host.replaceChildren();
    if (!tracks.length) {
      host.textContent = video ? (audio ? 'ვიდეოს ძირითადი აუდიო' : 'ვიდეოს სუბტიტრები არ ახლავს.') : 'ხელმისაწვდომ არჩევანს წყაროს ფლეერი აჩვენებს.';
      return;
    }
    const select = document.createElement('select');
    select.setAttribute('aria-label', audio ? 'აუდიო' : 'სუბტიტრები');
    if (!audio) select.add(new Option('გამორთული', '-1'));
    tracks.forEach((track, i) => select.add(new Option(track.label || track.language || String(i+1), String(i), false, audio ? track.enabled : track.mode === 'showing')));
    select.onchange = () => tracks.forEach((track, i) => {
      if (audio) track.enabled = i === Number(select.value);
      else track.mode = i === Number(select.value) ? 'showing' : 'disabled';
    });
    host.append(select);
  }

  function openPreferences(tab) {
    for (const pane of root.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== tab;
    for (const btn of root.querySelectorAll('[data-pref]')) btn.setAttribute('aria-pressed', String(btn.dataset.pref === tab));
    if (tab === 'audio' || tab === 'captions') trackOptions(tab);
    syncPreferences();
    if (!settingsDialog.open) settingsDialog.showModal();
    settingsDialog.querySelector('[aria-pressed="true"][data-pref]')?.focus({preventScroll:true});
  }

  function wake() {
    clearTimeout(idle);
    stage.removeAttribute('data-idle');
    if (playing && customControls()) idle = setTimeout(() => stage.setAttribute('data-idle', ''), 2500);
  }

  function useNativeControls(enabled) {
    nativeMode = enabled;
    if (video) video.controls = enabled;
    settingsDialog.close();
    sourceDialog.close();
    paint();
    wake();
    if (enabled) iframe?.focus({preventScroll:true});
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
    if (method === 'play' && value === false && !started && !initialPlayRejected) {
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
    scrubTime.hidden = true;
    element('fit').value = 'contain';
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
    for (const link of [external, element('pref-external')]) {
      link.hidden = !source;
      if (source) link.href = source.href;
      else link.removeAttribute('href');
    }
    for (const reload of elements('reload')) reload.hidden = !source;
    if (!source) {
      element('source-label').textContent = 'ვიდეო ჯერ არ ატვირთულა.';
      showError('ვიდეო ჯერ არ ატვირთულა.', false);
      paint();
      return;
    }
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
      video.addEventListener('ended', () => {
        if (media === video && element('auto-next').checked && !element('next').hidden) {
          selectAdjacent(1);
          video?.play().catch(() => {});
        }
      });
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

  let deckItems = [];
  let deckIndex = 0;

  // Each neighbour advances by its own width, even in mixed-format seasons.
  function positionDeck() {
    const cards = Array.from(element('episode-list').children);
    if (!episodeDialog.open || !cards[deckIndex]) return;
    const widths = cards.map(card => card.offsetWidth);
    cards[deckIndex].style.setProperty('--shift', '0px');
    for (const direction of [-1, 1]) {
      let edge = widths[deckIndex] * .5;
      for (let i = deckIndex + direction; cards[i]; i += direction) {
        const width = widths[i];
        const center = edge + width * .31;
        cards[i].style.setProperty('--shift', direction * center + 'px');
        edge = center + width * .39;
      }
    }
  }
  new ResizeObserver(positionDeck).observe(element('episode-list'));

  function selectCard(index, focus = false) {
    deckIndex = Math.max(0, Math.min(index, deckItems.length - 1));
    const cards = element('episode-list').children;
    const pages = element('episode-numbers').children;
    for (let i = 0; i < cards.length; i++) {
      const offset = i - deckIndex;
      const distance = Math.abs(offset);
      const card = cards[i];
      card.style.setProperty('--tilt', Math.sign(offset) * -9 + 'deg');
      card.style.setProperty('--depth', String(Math.min(distance, 3)));
      card.style.zIndex = String(4 - Math.min(distance, 3));
      card.inert = distance > 2;
      card.tabIndex = distance === 0 ? 0 : -1;
      card.classList.toggle('selected', distance === 0);
      card.setAttribute('aria-disabled', String(!offset && !deckItems[i].video_url));
      pages[i].setAttribute('aria-pressed', String(!offset));
    }
    positionDeck();
    element('deck-prev').disabled = deckIndex === 0;
    element('deck-next').disabled = deckIndex >= cards.length - 1;
    if (focus) cards[deckIndex]?.focus({preventScroll:true});
    const pager = element('episode-numbers');
    const page = pages[deckIndex];
    if (page) pager.scrollLeft += page.getBoundingClientRect().left + page.offsetWidth / 2
      - pager.getBoundingClientRect().left - pager.clientWidth / 2;
  }

  function drawEpisodes(season) {
    deckItems = movie.items.filter(item => item.season === season);
    const list = element('episode-list');
    const numbers = element('episode-numbers');
    list.replaceChildren(); numbers.replaceChildren();
    element('season-summary').textContent = `სეზონი ${season} · ${deckItems.length} ეპიზოდი`;
    deckItems.forEach((item, i) => {
      const card = document.createElement('button');
      card.type = 'button'; card.className = 'deck-card';
      const number = item.episode || item.number;
      const current = DocStreamEpisodes.key(item) === DocStreamEpisodes.key(movie.current);
      const art = DocStreamEpisodes.imageURL(item.thumbnail_url || item.fallback || movie.backdrop);
      if (art) {
        const img = document.createElement('img');
        img.onload = () => {
          if (!card.isConnected || !img.naturalHeight) return;
          card.style.setProperty('--ratio', String(img.naturalWidth / img.naturalHeight));
          positionDeck();
        };
        img.alt = ''; img.loading = 'lazy'; img.src = art;
        img.onerror = () => img.remove();
        card.append(img);
      }
      const caption = document.createElement('span');
      caption.className = 'deck-caption';
      card.append(caption);
      card.title = item.title;
      const line = (tag, name, text) => {
        const el = document.createElement(tag); el.className = name; el.textContent = text; (name === 'deck-badge' ? card : caption).append(el);
      };
      if (current) line('span', 'deck-badge', '● მიმდინარე');
      line('small', 'deck-meta', [`ეპიზოდი ${number}`, DocStreamEpisodes.duration(item), item.video_url ? '' : 'მალე დაემატება'].filter(Boolean).join(' · '));
      line('strong', 'deck-title', item.title);
      if (item.description) line('span', 'deck-description', item.description);
      if (item.video_url) line('span', 'deck-play', '▶');
      card.onclick = () => {
        if (i !== deckIndex) { selectCard(i, true); return; }
        if (!item.video_url) return;
        episodeDialog.close();
        if (!current) onEpisodeSelect(item);
      };
      list.append(card);
      const page = document.createElement('button');
      page.type = 'button'; page.textContent = String(number); page.setAttribute('aria-label', `ეპიზოდი ${number}`);
      page.onclick = () => selectCard(i, true);
      numbers.append(page);
    });
    selectCard(deckItems.findIndex(item => DocStreamEpisodes.key(item) === DocStreamEpisodes.key(movie.current)));
  }

  function openEpisodes() {
    panelOpener = element('episodes');
    const season = movie.current?.season || movie.items[0]?.season;
    if (!season) return;
    const seasons = element('season');
    // seasons() installs its keyboard listener on the container.
    const fresh = seasons.cloneNode(false);
    seasons.replaceWith(fresh);
    DocStreamEpisodes.seasons(fresh, movie.items, season, drawEpisodes);
    drawEpisodes(season);
    episodeDialog.showModal();
    selectCard(deckIndex, true);
  }
  function deckStep(direction) { selectCard(deckIndex + direction, true); }
  episodeDialog.addEventListener('keydown', event => {
    if (!event.target.closest('.deck-stage,.deck-pages') || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault(); deckStep(event.key === 'ArrowLeft' ? -1 : 1);
  });
  let touchStart;
  const deckStage = root.querySelector('.deck-stage');
  deckStage.addEventListener('touchstart', event => {touchStart = event.touches[0].clientX;}, {passive:true});
  deckStage.addEventListener('touchend', event => {
    const dx = event.changedTouches[0].clientX - touchStart;
    if (Math.abs(dx) > 45) { if (event.cancelable) event.preventDefault(); deckStep(dx < 0 ? 1 : -1); }
  }, {passive:false});
  // The wheel walks the carousel: one card per gesture step, with a short
  // lock so a trackpad's momentum does not skip several episodes at once.
  let wheelDelta = 0;
  let lastWheel = -Infinity;
  let lastStep = -Infinity;
  let lastDirection = 0;
  episodeDialog.addEventListener('wheel', event => {
    if (event.ctrlKey || !episodeDialog.open) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const strip = event.target.closest('.ds-season-selector,.deck-pages');
    if (horizontal && strip && strip.scrollWidth > strip.clientWidth) return;
    const delta = (horizontal ? event.deltaX : event.deltaY)
      * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? deckStage.clientHeight : 1);
    if (!delta) return;
    event.preventDefault();
    const now = performance.now();
    const direction = Math.sign(delta);
    const fresh = now - lastWheel > 120 || direction !== lastDirection;
    lastWheel = now;
    lastDirection = direction;
    if (fresh) wheelDelta = 0;
    else if (now - lastStep < 280 || Math.abs(delta) < 3) return;
    wheelDelta += delta;
    if (Math.abs(wheelDelta) < 18) return;
    wheelDelta = 0;
    lastStep = now;
    deckStep(direction);
  }, {passive:false});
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
    sources: () => openPreferences('source'),
    quality: () => openPreferences('quality'),
    audio: () => openPreferences('audio'),
    captions: () => openPreferences('captions'),
    cast: () => video?.remote?.prompt().catch(() => {}),
    'pref-fullscreen': () => {settingsDialog.close(); fullscreen();},
    pip: async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await video?.requestPictureInPicture();
      } catch { wake(); }
    },
    'close-source': () => sourceDialog.close(),
    'source-player': () => useNativeControls(true),
    episodes: openEpisodes,
    'deck-prev': () => deckStep(-1),
    'deck-next': () => deckStep(1),
    'close-episodes': () => episodeDialog.close(),
    retry: mount,
    reload: () => { sourceDialog.close(); settingsDialog.close(); mount(); },
    previous: () => selectAdjacent(-1),
    next: () => selectAdjacent(1),
    settings: () => openPreferences('playback'),
    'close-settings': () => settingsDialog.close(),
    'rumble-quality': () => useNativeControls(true),
    'return-controls': () => {
      useNativeControls(false);
      element('quality').focus({preventScroll:true});
    },
    'native-controls': () => useNativeControls(!nativeMode),
  };
  for (const btn of root.querySelectorAll('[data-pref]')) btn.onclick = () => openPreferences(btn.dataset.pref);
  for (const btn of root.querySelectorAll('[data-speed]')) btn.onclick = () => {
    if (video) { video.playbackRate = Number(btn.dataset.speed); syncPreferences(); }
  };
  element('fit').onchange = () => { if (video) video.style.objectFit = element('fit').value; };
  for (const [action, run] of Object.entries(actions)) {
    for (const control of elements(action)) control.addEventListener('click', run);
  }

  element('surface').onclick = (event) => {
    if (stage.hasAttribute('data-idle') || event.pointerType === 'touch') wake();
    else togglePlayback();
  };
  element('surface').ondblclick = fullscreen;
  timeline.onpointermove = event => {
    if (!duration || event.pointerType === 'touch') return;
    const bounds = timeline.getBoundingClientRect();
    if (!bounds.width) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    scrubTime.textContent = formatTime(ratio * duration);
    scrubTime.style.left = `clamp(4ch, ${ratio * 100}%, calc(100% - 4ch))`;
    scrubTime.hidden = false;
  };
  timeline.onpointerleave = () => { scrubTime.hidden = true; };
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
    if (episodeDialog.open && ['left','right'].includes(action) && document.activeElement?.closest('.deck-stage,.deck-pages')) {
      deckStep(action === 'left' ? -1 : 1); return true;
    }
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
      element('position').textContent = [movie.position, movie.current?.title].filter(Boolean).join(' · ');
      element('season-line').textContent = movie.position || '';
      element('heading').textContent = movie.heading;
      element('facts').textContent = movie.facts;
      element('blurb').textContent = movie.description || '';
      const art = element('art');
      const titleArt = movie.art && DocStreamEpisodes.imageURL(movie.art);
      art.hidden = !titleArt;
      element('heading').hidden = Boolean(titleArt);
      if (titleArt) {
        art.src = titleArt;
        art.alt = movie.title;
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
